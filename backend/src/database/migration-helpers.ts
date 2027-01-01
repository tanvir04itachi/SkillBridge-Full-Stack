import { QueryRunner } from 'typeorm';

/** Column definition of a readable ID such as JOB-01. */
export function serialId(prefix: string, sequence: string): string {
  return `varchar(20) PRIMARY KEY
          DEFAULT skillbridge_next_id('${prefix}', 'skillbridge_${sequence}_seq'::regclass)`;
}

/** Drops tables in reverse order of creation, with the sequence each one uses. */
export async function dropTables(
  queryRunner: QueryRunner,
  tables: Record<string, string | null>,
): Promise<void> {
  for (const [table, sequence] of Object.entries(tables).reverse()) {
    await queryRunner.query(`DROP TABLE "${table}"`);
    if (sequence) await queryRunner.query(`DROP SEQUENCE "skillbridge_${sequence}_seq"`);
  }
}
