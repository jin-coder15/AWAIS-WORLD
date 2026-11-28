import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { ConfigStore } from '../server/configStore';

async function main() {
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');
  const backup = !args.includes('--no-backup');

  const migrationDbUrl = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
  if (!migrationDbUrl) {
    console.error('Error: DATABASE_URL (or DATABASE_URL_UNPOOLED) is required to migrate into Neon PostgreSQL.');
    process.exit(1);
  }

  const store = new ConfigStore({
    databaseUrl: migrationDbUrl,
    allowLocalFileFallback: false,
  });

  try {
    await store.ensureReady();
    const localPath = path.resolve(process.cwd(), '.awais-platform-config.json');

    if (fs.existsSync(localPath)) {
      if (backup) {
        const backupPath = path.resolve(
          process.cwd(),
          `.awais-platform-config.backup.${Date.now()}.json`
        );
        fs.copyFileSync(localPath, backupPath);
        console.log(`Created backup: ${path.basename(backupPath)}`);
      }
      const res = await store.importLocalJsonIntoPostgres(localPath, { overwrite });
      console.log('Migration completed:', res);
    } else {
      console.log('Database schema initialized (no .awais-platform-config.json file found to import).');
    }
  } finally {
    await store.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
