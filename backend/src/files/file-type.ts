import { extname } from 'node:path';

export interface FileType {
  mimeType: string;
  extension: string;
}

interface Signature extends FileType {
  bytes: number[];
  offset?: number;
}

const DOCUMENTS: Signature[] = [
  { mimeType: 'image/jpeg', extension: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  {
    mimeType: 'image/png',
    extension: 'png',
    bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { mimeType: 'application/pdf', extension: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
];

const MEDIA: Signature[] = [
  { mimeType: 'image/gif', extension: 'gif', bytes: [0x47, 0x49, 0x46, 0x38] },
  { mimeType: 'image/webp', extension: 'webp', bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 },
  { mimeType: 'video/mp4', extension: 'mp4', bytes: [0x66, 0x74, 0x79, 0x70], offset: 4 },
  { mimeType: 'audio/mpeg', extension: 'mp3', bytes: [0x49, 0x44, 0x33] },
];

const OFFICE_PREFIX = 'application/vnd.openxmlformats-officedocument.';
/** Office files are ZIP containers, so the main part inside identifies them. */
const OFFICE = [
  { part: 'word/document.xml', extension: 'docx', mimeType: 'wordprocessingml.document' },
  { part: 'xl/workbook.xml', extension: 'xlsx', mimeType: 'spreadsheetml.sheet' },
  { part: 'ppt/presentation.xml', extension: 'pptx', mimeType: 'presentationml.presentation' },
];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.csv']);

const startsWith = (content: Buffer, bytes: number[], offset = 0): boolean =>
  bytes.every((byte, index) => content[offset + index] === byte);

function match(content: Buffer, signatures: Signature[]): FileType | null {
  const found = signatures.find(({ bytes, offset }) => startsWith(content, bytes, offset));
  return found ? { mimeType: found.mimeType, extension: found.extension } : null;
}

/** Identifies an identity document or certificate from its leading bytes. */
export function detectFileType(content: Buffer): FileType | null {
  return match(content, DOCUMENTS);
}

/** Identifies any accepted upload from its content. Everything not recognised is refused. */
export function detectUploadType(content: Buffer, originalName: string): FileType | null {
  return (
    match(content, [...DOCUMENTS, ...MEDIA]) ??
    detectOffice(content) ??
    detectText(content, originalName)
  );
}

function detectOffice(content: Buffer): FileType | null {
  if (!startsWith(content, ZIP) || !content.includes('[Content_Types].xml')) return null;
  // Macros are programs, so documents that contain them are refused.
  if (content.includes('vbaProject')) return null;
  const type = OFFICE.find(({ part }) => content.includes(part));
  return type ? { mimeType: OFFICE_PREFIX + type.mimeType, extension: type.extension } : null;
}

function detectText(content: Buffer, originalName: string): FileType | null {
  if (
    !TEXT_EXTENSIONS.has(extname(originalName).toLowerCase()) ||
    startsWith(content, [0x23, 0x21])
  )
    return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(content);
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) return null;
    return { mimeType: 'text/plain', extension: 'txt' };
  } catch {
    return null;
  }
}
