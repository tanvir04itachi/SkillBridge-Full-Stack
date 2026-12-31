import { Transform } from 'class-transformer';

/** Trims text before validation, so blank values fail minimum-length rules. */
export function Trim(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}
