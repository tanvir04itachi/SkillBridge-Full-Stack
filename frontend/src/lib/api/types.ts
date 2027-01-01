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
