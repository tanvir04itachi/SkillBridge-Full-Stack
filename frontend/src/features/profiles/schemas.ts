// Loaded when a form is sent, see use-checked-form.ts.
import { enum as oneOf, minLength, object, refine, string } from 'zod/mini';

import { key, required, text, upTo } from '@/lib/forms/rules';

const address = text(
  upTo(500),
  refine((value) => value === '' || /^https?:\/\/[^\s/.]+\.\S+$/i.test(value), key('url')),
);

/** The same limits as in the backend (FR-07, FR-08). */
export const studentSchema = object({
  fullName: text(required, minLength(2, key('tooShort')), upTo(160)),
  universityId: string(),
  graduationDate: string(),
  programme: text(upTo(160)),
  batch: text(upTo(40)),
  biography: text(upTo(1000)),
  portfolioUrl: address,
  availabilityStatus: oneOf(['AVAILABLE', 'LIMITED', 'UNAVAILABLE']),
});

export const clientSchema = object({
  organizationName: text(required, minLength(2, key('tooShort')), upTo(200)),
  organizationType: text(upTo(80)),
  website: address,
  contactPerson: text(upTo(160)),
  biography: text(upTo(1000)),
});
