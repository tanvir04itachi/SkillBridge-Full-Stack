// Loaded when a form is sent, see use-checked-form.ts.
import { custom, minLength, object, refine, regex, string } from 'zod/mini';

import { key, required, text, upTo } from '@/lib/forms/rules';

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

const today = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const fileOf = (files: FileList | undefined): File | undefined => files?.[0];

/** The same rules as in the backend, which also looks at the content of the file (FR-03.2). */
export const verificationSchema = object({
  universityId: text(required),
  studentIdNumber: text(required, regex(/^DEMO-[A-Z0-9-]+$/i, key('studentId')), upTo(100)),
  graduationDate: string().check(
    required,
    refine((value) => value > today(), key('futureDate')),
  ),
  document: custom<FileList>().check(
    refine((files) => Boolean(fileOf(files)?.size), key('document')),
    refine((files) => {
      const file = fileOf(files);
      return !file || TYPES.includes(file.type);
    }, key('documentType')),
    refine((files) => (fileOf(files)?.size ?? 0) <= MAX_BYTES, key('documentSize')),
  ),
});

export const rejectionSchema = object({
  reason: text(required, minLength(5, key('reasonShort')), upTo(1000)),
});
