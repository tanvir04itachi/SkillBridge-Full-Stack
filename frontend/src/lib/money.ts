const format = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });

/** 125000 poisha becomes "৳ 1,250.00", the same in both languages (UI-07). */
export const formatMoney = (poisha: number): string => `৳\u00a0${format.format(poisha / 100)}`;
