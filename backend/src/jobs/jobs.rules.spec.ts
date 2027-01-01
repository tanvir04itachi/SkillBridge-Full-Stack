import { findProhibitedPhrases } from '@/jobs/content-screen';
import { MatchJob, MatchStudent, scoreMatch, skillOverlap } from '@/jobs/match-score';
import { DEFAULT_SETTINGS } from '@/platform/settings';

describe('prohibited content', () => {
  const find = (text: string) => findProhibitedPhrases(text, DEFAULT_SETTINGS.prohibitedPhrases);

  it('finds phrases in any case, spacing or language', () => {
    expect(find('Please TAKE  my\nExam tomorrow')).toEqual(['take my exam']);
    expect(find('অ্যাসাইনমেন্ট করে দিন')).toHaveLength(1);
    expect(find('Share your otp')).toEqual(['share your OTP']);
  });

  it('matches whole words only', () => {
    expect(find('Repair a laptop and adopt a design')).toEqual([]);
  });

  it('treats special characters as plain text', () => {
    expect(findProhibitedPhrases('a+b (c)', ['a+b (c)', '.*'])).toEqual(['a+b (c)']);
  });
});

describe('approved prohibited list', () => {
  const find = (text: string) => findProhibitedPhrases(text, DEFAULT_SETTINGS.prohibitedPhrases);

  it.each([
    'Build an OTP login page',
    'Remove malware from my website',
    'Create an event form that shows the registration fee',
  ])('lets an honest job through: %s', (text) => expect(find(text)).toEqual([]));

  it.each([
    'Please share your OTP with me',
    'Create malware for a phone',
    'You must pay a registration fee first',
  ])('sends a harmful job to a moderator: %s', (text) => expect(find(text)).toHaveLength(1));
});

describe('match score', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  const job: MatchJob = {
    skills: [
      { skillId: 'SKL-01', weight: 3 },
      { skillId: 'SKL-02', weight: 1 },
    ],
    budgetMinPoisha: 1000,
    budgetMaxPoisha: 2000,
  };
  const student: MatchStudent = {
    skillIds: ['SKL-01', 'SKL-02'],
    ratingAverage: 5,
    ratingCount: 3,
    availabilityStatus: 'AVAILABLE',
    lastActiveAt: now,
    typicalBidPoisha: 1500,
  };

  it('gives a perfect student the full score and two reasons', () => {
    const { score, reasons } = scoreMatch(job, student, now);
    expect(score).toBe(1);
    expect(reasons.map((reason) => reason.factor)).toEqual(['skills', 'rating']);
  });

  it('uses the weights of the requirements for each factor', () => {
    const score = (change: Partial<MatchStudent>) =>
      scoreMatch(job, { ...student, ...change }, now).score;
    expect(score({ skillIds: [] })).toBeCloseTo(0.6);
    expect(score({ ratingCount: 2, ratingAverage: 1 })).toBeCloseTo(0.94);
    expect(score({ typicalBidPoisha: null })).toBeCloseTo(0.925);
    expect(score({ typicalBidPoisha: 4000 })).toBeCloseTo(0.925);
    expect(score({ availabilityStatus: 'LIMITED' })).toBeCloseTo(0.925);
    expect(score({ availabilityStatus: 'UNAVAILABLE' })).toBeCloseTo(0.85);
    expect(score({ lastActiveAt: null })).toBeCloseTo(0.9);
  });

  it('weighs shared skills against all skills', () => {
    expect(skillOverlap(job, ['SKL-01', 'SKL-09'])).toBeCloseTo(3 / 5);
    expect(skillOverlap({ ...job, skills: [] }, [])).toBe(0);
  });
});
