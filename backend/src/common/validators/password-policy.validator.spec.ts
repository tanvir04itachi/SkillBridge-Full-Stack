import { findPasswordProblem } from '@/common/validators/password-policy.validator';

describe('Password policy', () => {
  it.each(['DemoPass!123', 'lowercase-and-1', 'UPPER-ONLY-99', 'MixedCaseText1'])(
    'accepts %s',
    (password) => expect(findPasswordProblem(password)).toBeNull(),
  );

  it.each([
    ['Short!1', 'at least 10'],
    ['onlylowercase1', 'at least three of'],
    [`Aa1!${'x'.repeat(69)}`, '72 bytes'],
    [undefined, 'at least 10'],
  ])('refuses %s', (password, reason) => expect(findPasswordProblem(password)).toContain(reason));

  it.each(['Password123!', '2024-Welcome', 'Qwertyuiop1'])(
    'refuses the common password %s even with padding',
    (password) => expect(findPasswordProblem(password)).toContain('too common'),
  );
});
