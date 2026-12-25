import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase, closeDatabase, isMysql } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function applyMysqlTriggers() {
  const triggerDefs = [
    {
      name: 'trg_audit_logs_no_update',
      sql: `CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Table audit_logs is append-only and cannot be updated'`,
    },
    {
      name: 'trg_audit_logs_no_delete',
      sql: `CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Table audit_logs is append-only and cannot be deleted'`,
    },
    {
      name: 'trg_wallet_tx_no_update',
      sql: `CREATE TRIGGER trg_wallet_tx_no_update BEFORE UPDATE ON wallet_transactions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Table wallet_transactions is append-only and cannot be updated'`,
    },
    {
      name: 'trg_wallet_tx_no_delete',
      sql: `CREATE TRIGGER trg_wallet_tx_no_delete BEFORE DELETE ON wallet_transactions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Table wallet_transactions is append-only and cannot be deleted'`,
    },
  ];

  for (const trg of triggerDefs) {
    await db.query(`DROP TRIGGER IF EXISTS ${trg.name}`);
    await db.query(trg.sql);
  }
}

export async function runMigrations(): Promise<void> {
  await initDatabase();

  if (isMysql()) {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name VARCHAR(160) PRIMARY KEY,
        applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const mysqlDir = path.resolve(__dirname, '../../prisma/mysql');
    if (fs.existsSync(mysqlDir)) {
      const files = fs
        .readdirSync(mysqlDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      for (const fileName of files) {
        const existing = await db.query('SELECT name FROM _migrations WHERE name = $1', [fileName]);
        if (existing.rowCount > 0) continue;

        const sql = fs.readFileSync(path.join(mysqlDir, fileName), 'utf8');
        await db.exec(sql);
        await db.query('INSERT INTO _migrations (name) VALUES ($1)', [fileName]);
        console.log(`[DB:MYSQL] Applied migration: ${fileName}`);
      }
    }

    await applyMysqlTriggers();

    // Ensure partner contact columns exist on pre-existing MySQL databases
    const colCheck = await db.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = 'hotels' AND column_name = 'contact_phone'`
    );
    if (Number(colCheck.rows[0]?.cnt || 0) === 0) {
      await db.query(`ALTER TABLE hotels ADD COLUMN contact_phone VARCHAR(30) NULL`);
    }
    const colCheck2 = await db.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = 'hotels' AND column_name = 'contact_email'`
    );
    if (Number(colCheck2.rows[0]?.cnt || 0) === 0) {
      await db.query(`ALTER TABLE hotels ADD COLUMN contact_email VARCHAR(255) NULL`);
    }
    await db.query(
      `UPDATE hotels SET contact_phone = '9876500002', contact_email = 'hotel@tourify.demo' WHERE contact_phone IS NULL`
    );

    await db.exec(`
      CREATE TABLE IF NOT EXISTS hotel_food_menu (
        id CHAR(36) PRIMARY KEY,
        hotel_id CHAR(36) NOT NULL,
        item_name VARCHAR(140) NOT NULL,
        category VARCHAR(60) NOT NULL DEFAULT 'Main Course',
        price_paise BIGINT NOT NULL DEFAULT 0,
        is_veg TINYINT(1) NOT NULL DEFAULT 1,
        image_url TEXT NULL,
        is_available TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        KEY idx_hfm_hotel (hotel_id),
        CONSTRAINT fk_hfm_hotel FOREIGN KEY (hotel_id) REFERENCES hotels(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    return;
  }

  // PostgreSQL / PGlite path
  await db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name VARCHAR(160) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const migrationsDir = path.resolve(__dirname, '../../prisma/migrations');
  if (!fs.existsSync(migrationsDir)) return;

  const entries = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const dirName of entries) {
    const existing = await db.query('SELECT name FROM _migrations WHERE name = $1', [dirName]);
    if (existing.rowCount > 0) continue;

    const sqlPath = path.join(migrationsDir, dirName, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;

    const sql = fs.readFileSync(sqlPath, 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO _migrations (name) VALUES ($1)', [dirName]);
    console.log(`[DB:PG] Applied migration: ${dirName}`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  runMigrations()
    .then(async () => {
      console.log('[DB] Migrations complete.');
      await closeDatabase();
    })
    .catch(async (err) => {
      console.error('[DB] Migration failed:', err);
      await closeDatabase();
      process.exit(1);
    });
}
