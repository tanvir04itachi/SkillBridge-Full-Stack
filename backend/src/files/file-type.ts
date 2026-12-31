export interface FileType {
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  extension: string;
}

const SIGNATURES: Array<FileType & { bytes: number[] }> = [
  { mimeType: 'image/jpeg', extension: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  {
    mimeType: 'image/png',
    extension: 'png',
    bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { mimeType: 'application/pdf', extension: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
];

/** Identifies a file from its leading bytes; the client-supplied name and type are not trusted. */
export function detectFileType(content: Buffer): FileType | null {
  const match = SIGNATURES.find(({ bytes }) => bytes.every((byte, i) => content[i] === byte));
  return match ? { mimeType: match.mimeType, extension: match.extension } : null;
}
