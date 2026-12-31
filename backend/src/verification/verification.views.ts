import { UserStatus } from '@/common/enums/user-status.enum';
import { VerificationStatus } from '@/common/enums/verification-status.enum';
import { VerificationRequest } from '@/database/entities/verification-request.entity';

export interface VerificationView {
  id: string;
  userId: string;
  universityId: string;
  universityName: string | null;
  studentIdNumber: string;
  graduationDate: string | null;
  domainMatch: boolean;
  status: VerificationStatus;
  rejectionReason: string | null;
  attemptNumber: number;
  submittedAt: Date;
  reviewedAt: Date | null;
}

export interface StaffVerificationView extends VerificationView {
  hasDocument: boolean;
  reviewedById: string | null;
  student: { id: string; fullName: string; email: string; status: UserStatus } | null;
}

export function toVerificationView(request: VerificationRequest): VerificationView {
  return {
    id: request.id,
    userId: request.userId,
    universityId: request.universityId,
    universityName: request.university?.name ?? null,
    studentIdNumber: request.studentIdNumber,
    graduationDate: request.graduationDate,
    domainMatch: request.domainMatch,
    status: request.status,
    rejectionReason: request.rejectionReason,
    attemptNumber: request.attemptNumber,
    submittedAt: request.submittedAt,
    reviewedAt: request.reviewedAt,
  };
}

/** Lists fields explicitly, so account secrets on the user record are never returned. */
export function toStaffVerificationView(request: VerificationRequest): StaffVerificationView {
  const { user, documentFile } = request;
  return {
    ...toVerificationView(request),
    hasDocument: Boolean(documentFile && !documentFile.deletedAt),
    reviewedById: request.reviewedById,
    student: user
      ? { id: user.id, fullName: user.fullName, email: user.email, status: user.status }
      : null,
  };
}
