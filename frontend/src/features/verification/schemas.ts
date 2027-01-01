// Loaded when a form is sent, see use-checked-form.ts.
import { object, refine, regex, string } from 'zod/mini';

import { documentRule } from '@/lib/forms/document-rule';
import { key, required, text, upTo } from '@/lib/forms/rules';
import { today } from '@/lib/today';

export const verificationSchema = object({
  universityId: text(required),
  studentIdNumber: text(required, regex(/^DEMO-[A-Z0-9-]+$/i, key('studentId')), upTo(100)),
  graduationDate: string().check(
    required,
    refine((value) => value > today(), key('futureDate')),
  ),
  document: documentRule,
});
