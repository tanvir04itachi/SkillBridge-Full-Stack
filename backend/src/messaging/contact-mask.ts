const BANGLA_ZERO = '০'.charCodeAt(0);
const MASK = '[hidden until the contract is funded]';

const EMAIL =
  /[\p{L}\p{N}._%+-]+\s*(?:@|\(at\)|\[at\])\s*[\p{L}\p{N}-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[\p{L}\p{N}-]+)+/giu;
/** Bangladeshi mobile numbers, with or without the country code, and spaced or dashed digits. */
const LOCAL_PHONE = /(?<!\d)(?:\+?88[\s.-]*)?0[\s.-]*1(?:[\s.-]*\d){9}(?!\d)/g;
const INTERNATIONAL_PHONE = /\+\d(?:[\s.()-]*\d){7,14}(?!\d)/g;

/** Hides e-mail addresses and phone numbers (FR-30.5). Dates and amounts stay readable. */
export function maskContacts(text: string): string {
  const masked = text.replace(EMAIL, MASK);
  // Matching runs on a copy with ASCII digits. Both texts have the same length.
  const ascii = masked.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - BANGLA_ZERO));
  const ranges = [LOCAL_PHONE, INTERNATIONAL_PHONE]
    .flatMap((pattern) =>
      [...ascii.matchAll(pattern)].map((match) => ({
        start: match.index,
        end: match.index + match[0].length,
      })),
    )
    .sort((a, b) => a.start - b.start);

  let result = '';
  let position = 0;
  for (const { start, end } of ranges) {
    if (start < position) continue;
    result += masked.slice(position, start) + MASK;
    position = end;
  }
  return result + masked.slice(position);
}
