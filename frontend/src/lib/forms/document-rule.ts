import { custom, refine } from 'zod/mini';

import { key } from './rules';

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const fileOf = (files: FileList | undefined): File | undefined => files?.[0];

/** The same rules as in the backend, which also looks at the content of the file (FR-03.2). */
export const documentRule = custom<FileList>().check(
  refine((files) => Boolean(fileOf(files)?.size), key('document')),
  refine((files) => {
    const file = fileOf(files);
    return !file || TYPES.includes(file.type);
  }, key('documentType')),
  refine((files) => (fileOf(files)?.size ?? 0) <= MAX_BYTES, key('documentSize')),
);
