import { calculateFee } from '@/contracts/fee';
import { assertMove, canMove } from '@/contracts/states';
import { settlementFor } from '@/trust/disputes.service';

describe('platform fee', () => {
  it('is rounded down to a whole poisha', () => {
    expect(calculateFee(100_000, 10)).toBe(10_000);
    expect(calculateFee(99, 10)).toBe(9);
    expect(calculateFee(10_001, 7.25)).toBe(725);
    expect(calculateFee(100_000_000, 0)).toBe(0);
  });
});

describe('state tables', () => {
  it.each([
    ['job', 'DRAFT', 'OPEN'],
    ['job', 'AWARDED', 'OPEN'],
    ['bid', 'STANDBY', 'ACTIVE'],
    ['contract', 'AWAITING_ESCROW', 'IN_PROGRESS'],
    ['contract', 'DISPUTED', 'PART_REFUNDED'],
    ['escrow', 'HELD', 'PARTIALLY_REFUNDED'],
  ] as const)('allows %s %s to %s', (machine, from, to) => {
    expect(canMove(machine, from, to)).toBe(true);
  });

  it.each([
    ['job', 'CLOSED', 'OPEN'],
    ['bid', 'WITHDRAWN', 'ACTIVE'],
    ['contract', 'AWAITING_ESCROW', 'COMPLETED'],
    ['contract', 'IN_PROGRESS', 'COMPLETED'],
    ['escrow', 'PENDING', 'RELEASED'],
    ['escrow', 'RELEASED', 'REFUNDED'],
  ] as const)('refuses %s %s to %s', (machine, from, to) => {
    expect(() => assertMove(machine, from, to)).toThrow(new RegExp(`${from}.*${to}`));
  });
});

describe('dispute settlement', () => {
  const rationale = 'Long enough reason.';

  it('always covers the whole escrow', () => {
    expect(settlementFor(100, { outcome: 'RELEASE_FULL', rationale })).toEqual({
      releasedPoisha: 100,
      refundedPoisha: 0,
    });
    expect(settlementFor(100, { outcome: 'REFUND_FULL', rationale })).toEqual({
      releasedPoisha: 0,
      refundedPoisha: 100,
    });
    const split = {
      outcome: 'SPLIT' as const,
      releasedAmountPoisha: 60,
      refundedAmountPoisha: 40,
      workOwner: 'CLIENT' as const,
      rationale,
    };
    expect(settlementFor(100, split)).toEqual({ releasedPoisha: 60, refundedPoisha: 40 });
    expect(() => settlementFor(101, split)).toThrow(/add up/);
    expect(() => settlementFor(100, { ...split, workOwner: undefined })).toThrow(/workOwner/);
    expect(() =>
      settlementFor(100, { outcome: 'RELEASE_FULL', releasedAmountPoisha: 50, rationale }),
    ).toThrow(/do not match/);
  });
});
