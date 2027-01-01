import { ConflictException } from '@nestjs/common';

export type JobStatus =
  'DRAFT' | 'OPEN' | 'BIDDING_CLOSED' | 'AWARDED' | 'CLOSED' | 'EXPIRED' | 'CANCELLED';
export type BidStatus = 'ACTIVE' | 'STANDBY' | 'AWARDED' | 'REJECTED' | 'WITHDRAWN';
export type ContractStatus =
  | 'AWAITING_ESCROW'
  | 'IN_PROGRESS'
  | 'OVERDUE'
  | 'IN_REVIEW'
  | 'COMPLETED'
  | 'DISPUTED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PART_REFUNDED';
export type EscrowStatus =
  'PENDING' | 'FUNDED' | 'HELD' | 'RELEASED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type EndReason =
  | 'APPROVED'
  | 'AUTO_APPROVED'
  | 'UNFUNDED'
  | 'CANCELLED_BEFORE_FUNDING'
  | 'MISSED_DEADLINE'
  | 'MUTUAL_CANCELLATION'
  | 'STUDENT_WITHDREW'
  | 'DISPUTE_RESOLVED';

/** Contracts that count toward a student's limit (FR-34). */
export const ACTIVE_CONTRACT_STATUSES: ContractStatus[] = [
  'AWAITING_ESCROW',
  'IN_PROGRESS',
  'OVERDUE',
  'IN_REVIEW',
  'DISPUTED',
];
/** Funded contracts on which work can still be ended or disputed. */
export const WORKING_STATUSES: ContractStatus[] = ['IN_PROGRESS', 'OVERDUE', 'IN_REVIEW'];

/** Every permitted change of state, from SRS Appendix B. */
const TRANSITIONS = {
  job: {
    DRAFT: ['OPEN', 'CANCELLED'],
    OPEN: ['BIDDING_CLOSED', 'AWARDED', 'EXPIRED', 'CANCELLED'],
    BIDDING_CLOSED: ['AWARDED', 'EXPIRED', 'CANCELLED'],
    AWARDED: ['OPEN', 'EXPIRED', 'CLOSED'],
    CLOSED: [],
    EXPIRED: [],
    CANCELLED: [],
  } satisfies Record<JobStatus, JobStatus[]>,
  bid: {
    ACTIVE: ['AWARDED', 'STANDBY', 'REJECTED', 'WITHDRAWN'],
    STANDBY: ['ACTIVE', 'REJECTED', 'WITHDRAWN'],
    AWARDED: ['ACTIVE', 'WITHDRAWN', 'REJECTED'],
    REJECTED: [],
    WITHDRAWN: [],
  } satisfies Record<BidStatus, BidStatus[]>,
  contract: {
    AWAITING_ESCROW: ['IN_PROGRESS', 'CANCELLED'],
    IN_PROGRESS: ['OVERDUE', 'IN_REVIEW', 'REFUNDED', 'DISPUTED'],
    OVERDUE: ['IN_PROGRESS', 'IN_REVIEW', 'REFUNDED', 'DISPUTED'],
    IN_REVIEW: ['IN_PROGRESS', 'COMPLETED', 'REFUNDED', 'DISPUTED'],
    DISPUTED: ['COMPLETED', 'REFUNDED', 'PART_REFUNDED'],
    COMPLETED: [],
    CANCELLED: [],
    REFUNDED: [],
    PART_REFUNDED: [],
  } satisfies Record<ContractStatus, ContractStatus[]>,
  escrow: {
    PENDING: ['FUNDED'],
    FUNDED: ['RELEASED', 'REFUNDED', 'HELD'],
    HELD: ['RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED'],
    RELEASED: [],
    REFUNDED: [],
    PARTIALLY_REFUNDED: [],
  } satisfies Record<EscrowStatus, EscrowStatus[]>,
};

export type StateMachine = keyof typeof TRANSITIONS;

export function canMove(machine: StateMachine, from: string, to: string): boolean {
  const table = TRANSITIONS[machine] as Record<string, string[]>;
  return table[from]?.includes(to) ?? false;
}

/** Refuses any transition that the state tables do not list, naming both states. */
export function assertMove(machine: StateMachine, from: string, to: string): void {
  if (!canMove(machine, from, to)) {
    throw new ConflictException(
      `This ${machine} is ${from} and cannot become ${to}. Refresh to see its current state.`,
    );
  }
}
