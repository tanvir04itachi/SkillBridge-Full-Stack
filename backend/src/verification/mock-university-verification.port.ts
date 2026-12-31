export const UNIVERSITY_VERIFICATION_PORT = Symbol('UNIVERSITY_VERIFICATION_PORT');

export interface UniversityVerificationInput {
  studentIdNumber: string;
  universityName: string;
}

export interface UniversityVerificationResult {
  acceptedFormat: boolean;
  reason: string;
}

export interface UniversityVerificationPort {
  verifyStudentId(input: UniversityVerificationInput): Promise<UniversityVerificationResult>;
}
