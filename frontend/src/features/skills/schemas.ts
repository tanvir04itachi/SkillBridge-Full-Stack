// Loaded when a form is sent, see use-checked-form.ts.
import { enum as oneOf, minLength, object, string } from 'zod/mini';

import { documentRule } from '@/lib/forms/document-rule';
import { key, required, text, upTo } from '@/lib/forms/rules';

const name = text(required, minLength(2, key('tooShort')), upTo(80));

/** The category of a skill must be chosen. A category itself has none. */
export const skillSchema = object({ name, categoryId: text(required) });
export const categorySchema = object({ name, categoryId: string() });
export const ownSkillSchema = object({
  skillId: text(required),
  level: oneOf(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
});
export const certificateSchema = object({ document: documentRule });
