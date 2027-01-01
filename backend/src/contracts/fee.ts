/** Platform fee on an amount, rounded down to a whole poisha (FR-20.1). */
export function calculateFee(amountPoisha: number, feePercent: number): number {
  const hundredths = BigInt(Math.round(feePercent * 100));
  return Number((BigInt(amountPoisha) * hundredths) / 10_000n);
}
