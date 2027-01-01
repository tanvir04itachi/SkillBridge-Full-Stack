import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { Trim } from '@/common/utils/trim';

interface FieldOptions {
  optional?: boolean;
  /** Also accepts null, which clears a stored value. */
  nullable?: boolean;
  example?: unknown;
  description?: string;
}

/** Highest amount accepted anywhere: BDT 10,00,000. */
export const MAX_AMOUNT_POISHA = 100_000_000;

function field(
  options: FieldOptions,
  schema: Record<string, unknown>,
  ...rules: PropertyDecorator[]
): PropertyDecorator {
  const { optional = false, nullable = false, example, description } = options;
  return applyDecorators(
    ApiProperty({ required: !optional, nullable, example, description, ...schema } as never),
    ValidateIf(
      (_object, value: unknown) =>
        !(optional && value === undefined) && !(nullable && value === null),
    ),
    ...rules,
  );
}

export function StringField(
  options: FieldOptions & { min?: number; max: number; pattern?: RegExp; message?: string },
): PropertyDecorator {
  const { min = 1, max, pattern, message } = options;
  return field(
    options,
    { type: String, minLength: min, maxLength: max },
    Trim(),
    IsString(),
    MinLength(min),
    MaxLength(max),
    ...(pattern ? [Matches(pattern, { message })] : []),
  );
}

export function IdField(prefix: string, options: FieldOptions = {}): PropertyDecorator {
  return StringField({
    max: 20,
    pattern: new RegExp(`^(${prefix})-\\d+$`),
    message: `$property must look like ${prefix.split('|')[0]}-01`,
    example: `${prefix.split('|')[0]}-01`,
    ...options,
  });
}

export function UrlField(options: FieldOptions = {}): PropertyDecorator {
  return field(
    options,
    { type: String, maxLength: 500 },
    Trim(),
    IsUrl({ protocols: ['https', 'http'], require_protocol: true }),
    MaxLength(500),
  );
}

export function IntField(
  options: FieldOptions & { min: number; max: number; query?: boolean },
): PropertyDecorator {
  const { min, max, query } = options;
  return field(
    options,
    { type: Number, minimum: min, maximum: max },
    ...(query ? [Type(() => Number)] : []),
    IsInt(),
    Min(min),
    Max(max),
  );
}

export function NumberField(
  options: FieldOptions & { min: number; max: number; query?: boolean },
): PropertyDecorator {
  const { min, max, query } = options;
  return field(
    options,
    { type: Number, minimum: min, maximum: max },
    ...(query ? [Type(() => Number)] : []),
    IsNumber({ maxDecimalPlaces: 2 }),
    Min(min),
    Max(max),
  );
}

export function AmountField(options: FieldOptions & { query?: boolean } = {}): PropertyDecorator {
  return IntField({
    min: 1,
    max: MAX_AMOUNT_POISHA,
    description: 'Amount in poisha (100 poisha = BDT 1).',
    example: 100000,
    ...options,
  });
}

export function BoolField(options: FieldOptions = {}): PropertyDecorator {
  return field(options, { type: Boolean }, IsBoolean());
}

/** Accepts only `true`, for confirmations that must be explicit. */
export function ConfirmField(description: string): PropertyDecorator {
  return field(
    { description, example: true },
    { type: Boolean },
    Equals(true, { message: `$property must be true. ${description}` }),
  );
}

export function EnumField(
  values: readonly string[],
  options: FieldOptions = {},
): PropertyDecorator {
  return field(options, { type: String, enum: values }, IsIn(values));
}

/** An exact moment with a time zone, such as 2027-01-31T18:00:00+06:00. */
export function DateTimeField(options: FieldOptions = {}): PropertyDecorator {
  return field(
    { example: '2027-01-31T18:00:00+06:00', ...options },
    { type: String, format: 'date-time' },
    Matches(/T.*(Z|[+-]\d{2}:?\d{2})$/, {
      message: '$property must include a time and time zone, such as 2027-01-31T18:00:00+06:00',
    }),
    IsISO8601({ strict: true }),
  );
}

export function DateField(options: FieldOptions = {}): PropertyDecorator {
  return field(
    { example: '2027-12-31', ...options },
    { type: String, format: 'date' },
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be a date such as 2027-12-31' }),
    IsISO8601({ strict: true }),
  );
}

export function StringListField(
  options: FieldOptions & { maxItems: number; maxLength: number },
): PropertyDecorator {
  return field(
    options,
    { type: [String] },
    Transform(({ value }: { value: unknown }) =>
      Array.isArray(value)
        ? value.map((item: unknown) => (typeof item === 'string' ? item.trim() : item))
        : value,
    ),
    IsArray(),
    ArrayMaxSize(options.maxItems),
    ArrayUnique(),
    IsString({ each: true }),
    MinLength(1, { each: true }),
    MaxLength(options.maxLength, { each: true }),
  );
}

export function ObjectListField(
  type: () => new () => object,
  options: FieldOptions & { min: number; max: number; uniqueBy: string },
): PropertyDecorator {
  return field(
    options,
    { type: [type()] },
    IsArray(),
    ArrayMinSize(options.min),
    ArrayMaxSize(options.max),
    ArrayUnique((item: Record<string, unknown> | null) => item?.[options.uniqueBy]),
    ValidateNested({ each: true }),
    Type(type),
  );
}
