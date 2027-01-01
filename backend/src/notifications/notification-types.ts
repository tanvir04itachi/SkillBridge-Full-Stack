export const NOTIFICATION_CATEGORIES = [
  'ACCOUNT',
  'BIDS',
  'CONTRACTS',
  'PAYMENTS',
  'MESSAGES',
  'DISPUTES',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

interface NotificationType {
  category: NotificationCategory;
  /** Default text for e-mail and for clients without their own translation. */
  title: string;
  /** Whether the event is also sent by e-mail, unless the user turned the category off. */
  email?: boolean;
}

/** Every event that reaches a user (FR-32). `{name}` is filled from the event data. */
export const NOTIFICATION_TYPES: Record<string, NotificationType> = {
  'verification.approved': { category: 'ACCOUNT', title: 'Your student verification was approved' },
  'verification.rejected': {
    category: 'ACCOUNT',
    title: 'Your student verification needs attention',
  },
  'verification.required': {
    category: 'ACCOUNT',
    title: 'Please verify your student status again: {reason}',
    email: true,
  },
  'skill.reviewed': { category: 'ACCOUNT', title: 'Your {subject} "{name}" was {decision}' },
  'content.removed': {
    category: 'ACCOUNT',
    title: 'Your content was removed: {reason}',
    email: true,
  },
  'account.warned': {
    category: 'ACCOUNT',
    title: 'Warning from SkillBridge: {reason}',
    email: true,
  },
  'account.suspended': {
    category: 'ACCOUNT',
    title: 'Your account was suspended: {reason}',
    email: true,
  },
  'account.reinstated': {
    category: 'ACCOUNT',
    title: 'Your account is active again',
    email: true,
  },
  'study-mode.ended': { category: 'ACCOUNT', title: 'Your study break has ended' },
  'alumni.expiring': {
    category: 'ACCOUNT',
    title: 'Your alumni access ends on {expiresOn}',
    email: true,
  },
  'alumni.expired': { category: 'ACCOUNT', title: 'Your alumni access has ended', email: true },
  'job.invitation': {
    category: 'BIDS',
    title: 'You are invited to bid on "{jobTitle}"',
    email: true,
  },
  'job.published': { category: 'BIDS', title: 'Your job "{jobTitle}" is now public' },
  'job.refused': {
    category: 'BIDS',
    title: 'Your job "{jobTitle}" was not published: {reason}',
    email: true,
  },
  'job.expired': { category: 'BIDS', title: 'Your job "{jobTitle}" expired without an award' },
  'bid.received': { category: 'BIDS', title: 'New bid on "{jobTitle}"', email: true },
  'bid.awarded': { category: 'BIDS', title: 'You won "{jobTitle}"', email: true },
  'bid.standby': { category: 'BIDS', title: 'Your bid on "{jobTitle}" is on standby' },
  'bid.active': { category: 'BIDS', title: '"{jobTitle}" is open again and your bid is active' },
  'bid.rejected': { category: 'BIDS', title: 'Your bid on "{jobTitle}" was not selected' },
  'escrow.funded': {
    category: 'PAYMENTS',
    title: 'Payment for "{jobTitle}" is held safely. Work can begin',
    email: true,
  },
  'payment.failed': { category: 'PAYMENTS', title: 'Payment for "{jobTitle}" failed: {reason}' },
  'payment.released': {
    category: 'PAYMENTS',
    title: 'Payment for "{jobTitle}" was released',
    email: true,
  },
  'payment.refunded': {
    category: 'PAYMENTS',
    title: 'Payment for "{jobTitle}" was refunded',
    email: true,
  },
  'withdrawal.approved': {
    category: 'PAYMENTS',
    title: 'Your withdrawal was approved',
    email: true,
  },
  'withdrawal.rejected': {
    category: 'PAYMENTS',
    title: 'Your withdrawal was rejected: {reason}',
    email: true,
  },
  'work.submitted': {
    category: 'CONTRACTS',
    title: 'Work was submitted for "{jobTitle}"',
    email: true,
  },
  'work.review-reminder': {
    category: 'CONTRACTS',
    title: 'Review the work for "{jobTitle}" before it is approved automatically',
    email: true,
  },
  'work.approved': {
    category: 'CONTRACTS',
    title: 'Work for "{jobTitle}" was approved',
    email: true,
  },
  'revision.requested': {
    category: 'CONTRACTS',
    title: 'Changes were requested for "{jobTitle}"',
    email: true,
  },
  'deadline.approaching': {
    category: 'CONTRACTS',
    title: 'The deadline for "{jobTitle}" is near',
    email: true,
  },
  'contract.overdue': { category: 'CONTRACTS', title: '"{jobTitle}" is overdue', email: true },
  'contract.cancelled': { category: 'CONTRACTS', title: '"{jobTitle}" was cancelled', email: true },
  'cancellation.requested': {
    category: 'CONTRACTS',
    title: 'The client asked to cancel "{jobTitle}"',
    email: true,
  },
  'cancellation.declined': {
    category: 'CONTRACTS',
    title: 'The student declined to cancel "{jobTitle}"',
  },
  'extension.requested': {
    category: 'CONTRACTS',
    title: 'More time was requested for "{jobTitle}"',
    email: true,
  },
  'extension.approved': {
    category: 'CONTRACTS',
    title: 'Your extension for "{jobTitle}" was approved',
  },
  'extension.rejected': {
    category: 'CONTRACTS',
    title: 'Your extension for "{jobTitle}" was rejected',
  },
  'review.invitation': { category: 'CONTRACTS', title: 'Leave a review for "{jobTitle}"' },
  'review.published': { category: 'CONTRACTS', title: 'A review about you was published' },
  'message.received': { category: 'MESSAGES', title: 'You have a new message' },
  'dispute.raised': {
    category: 'DISPUTES',
    title: 'A dispute was opened for "{jobTitle}"',
    email: true,
  },
  'dispute.message': { category: 'DISPUTES', title: 'New message in the dispute for "{jobTitle}"' },
  'dispute.ready': { category: 'DISPUTES', title: 'Dispute {disputeId} is ready for a decision' },
  'dispute.escalated': {
    category: 'DISPUTES',
    title: 'Dispute {disputeId} is past its 7-day target',
    email: true,
  },
  'dispute.resolved': {
    category: 'DISPUTES',
    title: 'The dispute for "{jobTitle}" was resolved',
    email: true,
  },
};

export function renderTitle(type: string, data: Record<string, unknown>): string {
  const template = NOTIFICATION_TYPES[type]?.title ?? type;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => String(data[name] ?? ''));
}
