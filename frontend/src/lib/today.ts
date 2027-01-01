/** The date in Bangladesh, such as "2027-01-31". */
export const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
