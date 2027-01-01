import { ConfigService } from '@nestjs/config';
import { DataSource, IsNull } from 'typeorm';

import { StoredFile } from '@/database/entities/stored-file.entity';
import { LocalStorageAdapter } from '@/files/local-storage.adapter';

/** Filled by migrations, so these tables keep their rows. */
const KEPT_TABLES = ['migrations', 'system_accounts'];

/** Empties every application table, restarts the readable IDs and removes uploaded files. */
export async function resetDemoData(dataSource: DataSource): Promise<void> {
  const storage = new LocalStorageAdapter(
    new ConfigService({ uploads: { directory: process.env.UPLOAD_DIR ?? './uploads' } }),
  );
  const files = await dataSource.getRepository(StoredFile).find({ where: { deletedAt: IsNull() } });
  await dataSource.transaction(async (manager) => {
    const tables: { name: string }[] = await manager.query(
      `SELECT quote_ident(tablename) AS name FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> ALL($1)`,
      [KEPT_TABLES],
    );
    const sequences: { name: string }[] = await manager.query(
      `SELECT quote_ident(sequencename) AS name FROM pg_sequences
       WHERE schemaname = 'public' AND sequencename LIKE 'skillbridge\\_%\\_seq'`,
    );
    await manager.query(`TRUNCATE TABLE ${tables.map((table) => table.name).join(', ')}`);
    for (const { name } of sequences) {
      await manager.query(`ALTER SEQUENCE ${name} RESTART WITH 1`);
    }
  });
  for (const file of files) await storage.delete(file.storageKey);
  console.log('Existing SkillBridge application data deleted and ID sequences reset.');
}
