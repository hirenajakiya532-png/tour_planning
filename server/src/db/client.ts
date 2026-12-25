import fs from 'node:fs';
import path from 'node:path';
import { Pool as PgPool, type PoolClient as PgPoolClient } from 'pg';
import mysql from 'mysql2/promise';
import { PGlite } from '@electric-sql/pglite';
import { env, resolveDbMode } from '../config/env.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

type ActiveDialect = 'mysql' | 'postgres' | 'embedded-pglite';

let activeDialect: ActiveDialect = resolveDbMode();
let mysqlPool: mysql.Pool | null = null;
let pgPool: PgPool | null = null;
let pglite: PGlite | null = null;
let initialized = false;
let txQueue: Promise<unknown> = Promise.resolve();

export function getActiveDialect(): ActiveDialect {
  return activeDialect;
}

export function isMysql(): boolean {
  return activeDialect === 'mysql';
}

export async function initDatabase(options?: { memory?: boolean; dialect?: ActiveDialect }): Promise<void> {
  if (initialized) return;

  activeDialect = options?.memory ? 'embedded-pglite' : options?.dialect || resolveDbMode();

  if (activeDialect === 'mysql') {
    mysqlPool = mysql.createPool({
      host: env.MYSQL_HOST,
      port: env.MYSQL_PORT,
      user: env.MYSQL_USER,
      password: env.MYSQL_PASSWORD,
      database: env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 15,
      multipleStatements: true,
      timezone: 'Z',
      dateStrings: false,
      ...(env.MYSQL_SSL === 'true'
        ? {
            ssl: {
              minVersion: 'TLSv1.2',
              rejectUnauthorized: env.MYSQL_SSL_REJECT_UNAUTHORIZED !== 'false',
            },
          }
        : {}),
    });
    await mysqlPool.query('SELECT 1');
  } else if (activeDialect === 'postgres') {
    pgPool = new PgPool({
      connectionString: env.DATABASE_URL,
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    await pgPool.query('SELECT 1');
  } else {
    if (options?.memory || env.NODE_ENV === 'test') {
      pglite = new PGlite();
    } else {
      const dataDir = path.resolve(process.cwd(), env.PGLITE_DATA_DIR);
      fs.mkdirSync(dataDir, { recursive: true });
      pglite = new PGlite(dataDir);
    }
    await pglite.waitReady;
  }

  initialized = true;
}

export async function closeDatabase(): Promise<void> {
  if (mysqlPool) {
    await mysqlPool.end();
    mysqlPool = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pglite) {
    await pglite.close();
    pglite = null;
  }
  initialized = false;
}

const JSON_COLUMNS = new Set(['amenities', 'photos', 'highlights', 'inclusions', 'metadata']);
const BOOL_COLUMNS = new Set(['is_active', 'email_verified', 'is_popular', 'accepts_tables', 'is_veg', 'is_available', 'is_trending', 'is_public', 'is_frozen', 'is_read', 'is_current']);

function normalizeRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'bigint') {
      out[k] = Number(v);
    } else if (activeDialect === 'mysql' && JSON_COLUMNS.has(k) && typeof v === 'string') {
      try {
        out[k] = JSON.parse(v);
      } catch {
        out[k] = v;
      }
    } else if (activeDialect === 'mysql' && BOOL_COLUMNS.has(k) && (v === 0 || v === 1)) {
      out[k] = v === 1;
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

function toMysqlParam(val: unknown): unknown {
  if (val === undefined) return null;
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?$/.test(val)) {
    return val.replace('T', ' ').replace(/Z$/, '');
  }
  if (val instanceof Date) {
    return val.toISOString().replace('T', ' ').replace(/Z$/, '');
  }
  return val;
}

/**
 * Translates portable PostgreSQL-style queries ($1, $2, ::casts, ILIKE, ON CONFLICT DO NOTHING)
 * into clean parameterized MySQL/MariaDB SQL.
 */
function translateSqlForMysql(text: string, params: unknown[]): { sql: string; values: unknown[] } {
  let sql = text
    // Replace Postgres casts
    .replace(/::jsonb|::date|::text|::boolean/gi, '')
    // ILIKE -> LIKE (utf8mb4_unicode_ci collation is case-insensitive)
    .replace(/\bILIKE\b/gi, 'LIKE')
    // Handle `INSERT INTO ... ON CONFLICT ... DO NOTHING`
    .replace(/ON\s+CONFLICT\s*(\([^)]*\))?\s*DO\s+NOTHING/gi, '');

  if (/ON\s+CONFLICT\s*(\([^)]*\))?\s*DO\s+NOTHING/i.test(text)) {
    sql = sql.replace(/^\s*INSERT\s+INTO\b/i, 'INSERT IGNORE INTO');
  }

  // Handle Postgres `SELECT ... FOR UPDATE` works natively in InnoDB.
  // Replace `$N` placeholders with `?`, expanding reused indices.
  const values: unknown[] = [];
  sql = sql.replace(/\$(\d+)/g, (_m, idxStr) => {
    const idx = Number(idxStr) - 1;
    values.push(toMysqlParam(params[idx]));
    return '?';
  });

  // In MariaDB/MySQL, empty INSERT JSON defaults need explicit '{}' or '[]' (handled by callers).
  return { sql, values };
}

function normalizeMysqlError(err: unknown): unknown {
  const e = err as { code?: string };
  if (e?.code === 'ER_DUP_ENTRY') {
    return Object.assign(err as Error, { code: '23505' });
  }
  if (e?.code === 'ER_NO_REFERENCED_ROW_2') {
    return Object.assign(err as Error, { code: '23503' });
  }
  return err;
}

export const db: DbExecutor = {
  async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
    if (!initialized) await initDatabase();

    if (activeDialect === 'mysql') {
      const { sql, values } = translateSqlForMysql(text, params);
      try {
        const [res] = await mysqlPool!.query(sql, values);
        if (Array.isArray(res)) {
          return {
            rows: (res as Record<string, unknown>[]).map((r) => normalizeRow<T>(r)),
            rowCount: res.length,
          };
        }
        const header = res as mysql.ResultSetHeader;
        return { rows: [], rowCount: header.affectedRows ?? 0 };
      } catch (err) {
        throw normalizeMysqlError(err);
      }
    }

    if (pgPool) {
      const res = await pgPool.query(text, params);
      return {
        rows: res.rows.map((r) => normalizeRow<T>(r as Record<string, unknown>)),
        rowCount: res.rowCount ?? res.rows.length,
      };
    }

    const res = await pglite!.query(text, params);
    return {
      rows: (res.rows as Record<string, unknown>[]).map((r) => normalizeRow<T>(r)),
      rowCount: res.rows.length > 0 ? res.rows.length : (res.affectedRows ?? 0),
    };
  },

  async exec(sql: string): Promise<void> {
    if (!initialized) await initDatabase();
    if (activeDialect === 'mysql') {
      await mysqlPool!.query(sql);
      return;
    }
    if (pgPool) {
      await pgPool.query(sql);
      return;
    }
    await pglite!.exec(sql);
  },
};

function wrapPgClient(client: PgPoolClient): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await client.query(text, params);
      return {
        rows: res.rows.map((r) => normalizeRow<T>(r as Record<string, unknown>)),
        rowCount: res.rowCount ?? res.rows.length,
      };
    },
    async exec(sql: string): Promise<void> {
      await client.query(sql);
    },
  };
}

function wrapMysqlConn(conn: mysql.PoolConnection): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const { sql, values } = translateSqlForMysql(text, params);
      try {
        const [res] = await conn.query(sql, values);
        if (Array.isArray(res)) {
          return {
            rows: (res as Record<string, unknown>[]).map((r) => normalizeRow<T>(r)),
            rowCount: res.length,
          };
        }
        const header = res as mysql.ResultSetHeader;
        return { rows: [], rowCount: header.affectedRows ?? 0 };
      } catch (err) {
        throw normalizeMysqlError(err);
      }
    },
    async exec(sql: string): Promise<void> {
      await conn.query(sql);
    },
  };
}

/**
 * Runs a callback inside a real ACID transaction (MySQL InnoDB, PostgreSQL, or PGlite).
 */
export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  if (!initialized) await initDatabase();

  if (activeDialect === 'mysql') {
    const conn = await mysqlPool!.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(wrapMysqlConn(conn));
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(wrapPgClient(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const run = async (): Promise<T> => {
    await pglite!.exec('BEGIN');
    try {
      const result = await fn({
        async query<R = Record<string, unknown>>(text: string, params: unknown[] = []) {
          const res = await pglite!.query(text, params);
          return {
            rows: (res.rows as Record<string, unknown>[]).map((r) => normalizeRow<R>(r)),
            rowCount: res.rows.length > 0 ? res.rows.length : (res.affectedRows ?? 0),
          };
        },
        async exec(sql: string) {
          await pglite!.exec(sql);
        },
      });
      await pglite!.exec('COMMIT');
      return result;
    } catch (err) {
      await pglite!.exec('ROLLBACK');
      throw err;
    }
  };

  const next = txQueue.then(run, run);
  txQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function getDatabaseInfo() {
  if (activeDialect === 'mysql') {
    return {
      mode: 'mysql',
      database: env.MYSQL_DATABASE,
      host: `${env.MYSQL_HOST}:${env.MYSQL_PORT}`,
      engine: 'MySQL / MariaDB InnoDB (ACID, FK constraints, row locks, triggers)',
      initialized,
    };
  }
  return {
    mode: activeDialect,
    engine: 'PostgreSQL 16 (ACID, triggers, JSONB, transactions)',
    initialized,
  };
}
