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
