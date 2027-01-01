// Loaded when a form is sent, see use-checked-form.ts.
import { minLength, object } from 'zod/mini';

import { key, required, text, upTo } from '@/lib/forms/rules';

export const rejectionSchema = object({
  reason: text(required, minLength(10, key('reasonShort')), upTo(500)),
});
