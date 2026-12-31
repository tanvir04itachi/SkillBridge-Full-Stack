import { Injectable } from '@nestjs/common';

import {
  UniversityVerificationInput,
  UniversityVerificationPort,
  UniversityVerificationResult,
} from '@/verification/mock-university-verification.port';

@Injectable()
export class MockUniversityVerificationAdapter implements UniversityVerificationPort {
  async verifyStudentId(input: UniversityVerificationInput): Promise<UniversityVerificationResult> {
    const acceptedFormat = /^DEMO-[A-Z0-9-]+$/i.test(input.studentIdNumber.trim());
    return {
      acceptedFormat,
      reason: acceptedFormat
        ? `Demo student ID format accepted for ${input.universityName}.`
        : 'Use a demo student ID beginning with DEMO-.',
    };
  }
}
