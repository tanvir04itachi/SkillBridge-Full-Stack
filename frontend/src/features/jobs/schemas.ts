// Loaded when a form is sent, see use-checked-form.ts.
import { minLength, object, refine } from 'zod/mini';

import { key, required, text, upTo } from '@/lib/forms/rules';
import { parseMoney } from '@/lib/money';
import { today } from '@/lib/today';

const money = text(
  required,
  refine((value) => parseMoney(value) !== null, key('money')),
);

/** The same limits as in the backend (FR-11). */
export const describeSchema = object({
  title: text(required, minLength(10, key('titleShort')), upTo(120)),
  description: text(required, minLength(50, key('descriptionShort')), upTo(5000)),
});

export const skillsSchema = object({ categoryId: text(required) });

export const budgetSchema = object({
  budgetMin: money,
  budgetMax: money,
  deadline: text(
    required,
    refine((day) => day > today(), key('futureDate')),
  ),
}).check(
  refine(
    ({ budgetMin, budgetMax }) => (parseMoney(budgetMax) ?? 0) >= (parseMoney(budgetMin) ?? 0),
    { message: key('budgetOrder'), path: ['budgetMax'] },
  ),
);
