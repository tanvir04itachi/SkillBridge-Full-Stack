import { Column, ColumnOptions, ColumnType, CreateDateColumn, PrimaryColumn } from 'typeorm';

const snakeCase = (key: string | symbol): string =>
  String(key).replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** Column decorators that take the database name from the property name. */
const column =
  (type: ColumnType, options: ColumnOptions = {}): PropertyDecorator =>
  (target, key) =>
    Column({ name: snakeCase(key), type, ...options })(target, key);

export const SerialId = (prefix: string, sequence: string): PropertyDecorator =>
  PrimaryColumn({
    type: 'varchar',
    length: 20,
    default: () => `skillbridge_next_id('${prefix}', 'skillbridge_${sequence}_seq'::regclass)`,
  });

export const KeyColumn =
  (length = 20): PropertyDecorator =>
  (target, key) =>
    PrimaryColumn({ name: snakeCase(key), type: 'varchar', length })(target, key);

/** Text without its own length rule here; lengths are enforced by DTOs and the migrations. */
export const Text = (options?: ColumnOptions) => column('text', options);
export const Int = (options?: ColumnOptions) => column('integer', options);
export const Bool = (options?: ColumnOptions) => column('boolean', options);
export const Json = (options?: ColumnOptions) => column('jsonb', options);
export const DateOnly = (options?: ColumnOptions) => column('date', options);
export const Timestamp = (options?: ColumnOptions) => column('timestamptz', options);
export const Decimal = (options?: ColumnOptions) =>
  column('numeric', { transformer: { from: toNumber, to: (value: unknown) => value }, ...options });
/** An amount in poisha. */
export const Money = (options?: ColumnOptions) =>
  column('bigint', { transformer: { from: toNumber, to: (value: unknown) => value }, ...options });

export const CreatedAt = (): PropertyDecorator =>
  CreateDateColumn({ name: 'created_at', type: 'timestamptz' });

function toNumber(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}
