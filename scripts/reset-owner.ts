import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

async function main() {
  const args = process.argv.slice(2);
  if (!args.includes('--confirm')) {
    console.error(
      'Refusing to reset Owner account without --confirm.\nUsage: npm run db:reset-owner -- --confirm'
    );
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    const useSsl = !dbUrl.includes('sslmode=disable') && !dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1');
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
    try {
      const res = await pool.query(`DELETE FROM staff_accounts WHERE role = 'owner' RETURNING username`);
      if (res.rowCount && res.rowCount > 0) {
        console.log(`Cleared database Owner account (${res.rows[0].username}). You can now re-claim Owner from /owner.`);
      } else {
        console.log('No database Owner account existed in staff_accounts.');
      }
    } finally {
      await pool.end();
    }
    return;
  }

  const localPath = path.resolve(process.cwd(), '.awais-platform-config.json');
  if (fs.existsSync(localPath)) {
    const raw = fs.readFileSync(localPath, 'utf-8');
    const parsed = JSON.parse(raw);
    parsed.ownerAccount = null;
    fs.writeFileSync(localPath, JSON.stringify(parsed, null, 2), { encoding: 'utf-8', mode: 0o600 });
    console.log('Cleared local Owner account in .awais-platform-config.json.');
  } else {
    console.log('No DATABASE_URL or local config file found; nothing to clear.');
  }
}

main().catch((err) => {
  console.error('Failed to reset Owner account:', err);
  process.exit(1);
});
