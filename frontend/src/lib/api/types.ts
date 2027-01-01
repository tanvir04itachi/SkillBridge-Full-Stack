export type Role = 'STUDENT' | 'CLIENT' | 'MODERATOR' | 'ADMIN';
export type UserStatus =
  | 'PENDING_EMAIL'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'ALUMNI'
  | 'ARCHIVED'
  | 'DELETED';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: UserStatus;
  organizationName: string | null;
}

export interface SessionResponse {
  accessToken: string;
  user: User;
}

export interface DeviceSession {
  id: string;
  current: boolean;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

/** One part of a longer list. */
export interface Page<Row> {
  data: Row[];
  meta: { nextCursor: string | null; hasMore: boolean };
}

export interface University {
  id: string;
  name: string;
}

export interface VerificationRequest {
  id: string;
  universityId: string;
  universityName: string | null;
  studentIdNumber: string;
  graduationDate: string | null;
  domainMatch: boolean;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  attemptNumber: number;
  submittedAt: string;
  reviewedAt: string | null;
}

/** What moderators and administrators see. */
export interface StaffVerificationRequest extends VerificationRequest {
  hasDocument: boolean;
  student: { id: string; fullName: string; email: string; status: UserStatus } | null;
}

export interface SimulatedEmail {
  id: string;
  recipientEmail: string;
  subject: string;
  body: string;
  sentAt: string;
}

export type SkillLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type Availability = 'AVAILABLE' | 'LIMITED' | 'UNAVAILABLE';
type ReviewState = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface StudentSkill {
  skillId: string;
  name: string;
  level: SkillLevel;
  evidenceSource: 'SELF_DECLARED' | 'QUIZ_ASSESSED' | 'CERTIFICATE_BACKED' | 'CONTRACT_PROVEN';
}

export interface CertificateState {
  skillId: string;
  status: ReviewState;
  rejectionReason: string | null;
}

export interface SkillProposal {
  id: string;
  name: string;
  status: ReviewState;
  rejectionReason: string | null;
}

/** The own profile of a student. */
export interface StudentProfile {
  universityId: string | null;
  graduationDate: string | null;
  programme: string | null;
  batch: string | null;
  biography: string | null;
  portfolioUrl: string | null;
  availabilityStatus: Availability;
  isHidden: boolean;
  skills: StudentSkill[];
  certificates: CertificateState[];
  proposals: SkillProposal[];
}

export interface ClientProfile {
  organizationName: string;
  organizationType: string | null;
  website: string | null;
  contactPerson: string | null;
  biography: string | null;
  isHidden: boolean;
}

export interface Review {
  id: string;
  rating: number;
  comment: string | null;
  response: string | null;
  publishedAt: string;
  reviewerName: string;
}

export interface PublicStudent {
  id: string;
  displayName: string;
  universityName: string | null;
  programme: string | null;
  batch: string | null;
  biography: string | null;
  portfolioUrl: string | null;
  availabilityStatus: Availability;
  /** The database sends averages as text. */
  ratingAverage: string | number;
  ratingCount: number;
  completedContractCount: number;
  withdrawnContractCount: number;
  missedDeadlineCount: number;
  isAlumni: boolean;
  isVerifiedStudent: boolean;
  isOnStudyBreak: boolean;
  skills: StudentSkill[];
  portfolio: { contractId: string; title: string; completedAt: string }[];
  reviews: Review[];
}

export interface PublicClient {
  id: string;
  organizationName: string;
  organizationType: string | null;
  website: string | null;
  biography: string | null;
  ratingAverage: string | number;
  ratingCount: number;
  completedContractCount: number;
  totalContracts: string | number;
  disputeRatePercent: string | number;
  reviews: Review[];
}

export interface SkillCategory {
  id: string;
  name: string;
  skills: { id: string; name: string }[];
}

export interface StaffSkillCategory {
  id: string;
  name: string;
  isActive: boolean;
  skills: { id: string; name: string; isActive: boolean }[];
}

interface PendingItem {
  id: string;
  studentId: string;
  studentName: string;
  createdAt: string;
}
export interface PendingProposal extends PendingItem {
  name: string;
  categoryId: string;
}
export interface PendingCertificate extends PendingItem {
  skillName: string;
  fileId: string;
}

export type JobStatus =
  'DRAFT' | 'OPEN' | 'BIDDING_CLOSED' | 'AWARDED' | 'CLOSED' | 'EXPIRED' | 'CANCELLED';

export interface JobSkill {
  skillId: string;
  name: string;
  /** Importance, from 1 to 5. */
  weight: number;
}

export interface JobFile {
  fileId: string;
  name: string;
  sizeBytes: number;
}

/** Only a published job has all of the values that can be null here. */
export interface Job {
  id: string;
  clientId: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  budgetMinPoisha: number | null;
  budgetMaxPoisha: number | null;
  deadlineAt: string | null;
  status: JobStatus;
  publishedAt: string | null;
  skills: JobSkill[];
  attachments: JobFile[];
  bidCount: string | number;
  client: {
    id: string;
    organizationName: string;
    ratingAverage: string | number;
    ratingCount: number;
  };
  /** Only the owner and staff receive these two. */
  moderationStatus?: ReviewState | null;
  isHidden?: boolean;
  /** Only in lists that are sorted by match score. */
  matchScore?: number;
  matchReasons?: { factor: 'skills' | 'rating' | 'budget' | 'availability' | 'recency' }[];
}
