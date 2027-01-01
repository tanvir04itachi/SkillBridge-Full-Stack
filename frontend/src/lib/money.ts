const format = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });

/** 125000 poisha becomes "৳ 1,250.00", the same in both languages (UI-07). */
export const formatMoney = (poisha: number): string => `৳\u00a0${format.format(poisha / 100)}`;

/** The backend accepts at most ৳ 1,000,000. */
const MAX_POISHA = 100_000_000;
const BANGLA_ZERO = '০'.charCodeAt(0);

/** Reads typed taka, such as "1,250.50" or "১২৫০", as poisha. Gives null when it is no amount. */
export function parseMoney(text: string): number | null {
  const plain = text
    .replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - BANGLA_ZERO))
    .replace(/[,\s৳]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const poisha = Math.round(Number(plain) * 100);
  return poisha > 0 && poisha <= MAX_POISHA ? poisha : null;
}

/** 125050 poisha becomes "1250.50", for a text field. */
export const toTaka = (poisha: number | null): string =>
  poisha === null ? '' : String(poisha / 100).replace(/\.(\d)$/, '.$10');
