import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { CreateVerificationRequestDto } from '@/verification/dto/create-verification-request.dto';
import { RejectVerificationDto } from '@/verification/dto/reject-verification.dto';

describe('Verification input', () => {
  const valid = {
    universityId: 'UNI-01',
    studentIdNumber: 'DEMO-0001',
    graduationDate: '2999-12-31',
  };
  const failures = (input: object) =>
    validateSync(plainToInstance(CreateVerificationRequestDto, input)).map((e) => e.property);

  it('accepts complete details', () => expect(failures(valid)).toEqual([]));

  it.each(['2999-02-30', '31/12/2999', '2999-12-31T00:00:00Z', undefined])(
    'refuses the graduation date %s',
    (graduationDate) => expect(failures({ ...valid, graduationDate })).toEqual(['graduationDate']),
  );

  it.each(['', '          '])('requires a real rejection reason, not "%s"', (reason) => {
    const errors = validateSync(plainToInstance(RejectVerificationDto, { reason }));
    expect(errors.map((e) => e.property)).toEqual(['reason']);
  });
});
