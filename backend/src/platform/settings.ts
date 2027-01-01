export interface Settings {
  platformFeePercent: number;
  minJobBudgetPoisha: number;
  minWithdrawalPoisha: number;
  autoApprovalDays: number;
  maxRevisions: number;
  fundingWindowHours: number;
  overdueGraceHours: number;
  disputeResponseDays: number;
  studentContractCap: number;
  alumniContractCap: number;
  maxOpenJobs: number;
  maxLiveBids: number;
  prohibitedPhrases: string[];
}

export type NumericSetting = Exclude<keyof Settings, 'prohibitedPhrases'>;

/** Approved list from SRS Appendix F. Administrators can replace it at any time. */
const PROHIBITED_PHRASES = [
  'do my assignment',
  'write my thesis',
  'complete my coursework',
  'take my exam',
  'quiz answers',
  'proxy exam',
  'অ্যাসাইনমেন্ট করে দিন',
  'থিসিস লিখে দিন',
  'fake certificate',
  'edit transcript',
  'fake ID card',
  'hack account',
  'buy reviews',
  'fake followers',
  'share your OTP',
  'share your password',
  'pay outside',
  'direct bKash',
  'advance fee',
  'pay a registration fee',
  'gambling',
  'create malware',
];

export const DEFAULT_SETTINGS: Settings = {
  platformFeePercent: 10,
  minJobBudgetPoisha: 10_000,
  minWithdrawalPoisha: 10_000,
  autoApprovalDays: 7,
  maxRevisions: 3,
  fundingWindowHours: 72,
  overdueGraceHours: 48,
  disputeResponseDays: 3,
  studentContractCap: 3,
  alumniContractCap: 1,
  maxOpenJobs: 10,
  maxLiveBids: 15,
  prohibitedPhrases: PROHIBITED_PHRASES,
};

/** Permitted range of every numeric setting. */
export const SETTING_LIMITS: Record<NumericSetting, { min: number; max: number }> = {
  platformFeePercent: { min: 0, max: 50 },
  minJobBudgetPoisha: { min: 100, max: 10_000_000 },
  minWithdrawalPoisha: { min: 100, max: 10_000_000 },
  autoApprovalDays: { min: 1, max: 30 },
  maxRevisions: { min: 0, max: 10 },
  fundingWindowHours: { min: 1, max: 336 },
  overdueGraceHours: { min: 0, max: 336 },
  disputeResponseDays: { min: 1, max: 14 },
  studentContractCap: { min: 1, max: 20 },
  alumniContractCap: { min: 1, max: 20 },
  maxOpenJobs: { min: 1, max: 100 },
  maxLiveBids: { min: 1, max: 100 },
};
