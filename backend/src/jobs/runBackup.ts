import 'dotenv/config';
import { pool } from '../../../src/db';
import { createDatabaseBackup } from '../services/backupService';

createDatabaseBackup()
  .then((res) => {
    console.log('Backup created:', res);
    return pool.end();
  })
  .catch(async (err) => {
    console.error('Backup failed:', err);
    await pool.end();
    process.exit(1);
  });
