import { initDatabase, closeDatabase, db } from '../db/client.js';

async function main() {
  await initDatabase({ dialect: 'mysql' });
  const tablesRes = await db.query<Record<string, string>>('SHOW TABLES');
  const names = tablesRes.rows.map((r) => Object.values(r)[0]).sort();

  const summary: Array<{ table: string; rows: number }> = [];
  for (const name of names) {
    const cnt = await db.query<{ cnt: string }>(`SELECT COUNT(*) AS cnt FROM \`${name}\``);
    summary.push({ table: name, rows: Number(cnt.rows[0].cnt) });
  }
  console.log('=== MYSQL DATABASE `tour` TABLE ROW COUNTS ===');
  for (const s of summary) {
    console.log(`${s.table.padEnd(28)} ${s.rows}`);
  }

  const users = await db.query<{ email: string; full_name: string; role: string }>(
    `SELECT u.email, u.full_name, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id ORDER BY r.name`
  );
  console.log('\n=== DEMO USERS IN `users` ===');
  console.log(users.rows);

  await closeDatabase();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
