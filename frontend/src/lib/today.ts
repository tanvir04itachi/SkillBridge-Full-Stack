/** The day in Bangladesh, such as "2027-01-31". */
export const dayOf = (moment: Date): string =>
  moment.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

export const today = (): string => dayOf(new Date());

/** The last second of a day in Bangladesh. */
export const endOfDay = (day: string): string => `${day}T23:59:59+06:00`;
