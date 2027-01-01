import { maskContacts } from '@/messaging/contact-mask';

describe('maskContacts', () => {
  it.each([
    'mail me at some.one+x@example.co.uk now',
    'someone (at) example (dot) com',
    'call 01712345678',
    'call 017-1234 5678',
    'call +880 1712-345678',
    'কল করুন ০১৭১২৩৪৫৬৭৮',
    'call +1 (202) 555-0143',
  ])('hides the contact in "%s"', (text) => {
    const masked = maskContacts(text);
    expect(masked).toContain('hidden until');
    expect(masked).not.toMatch(/example|5678|৫৬৭৮|0143/);
  });

  it.each(['Pay 150000 BDT by 2027-01-31', 'Order 12345678901234', 'Size 1920x1080 at 10:30'])(
    'keeps "%s"',
    (text) => expect(maskContacts(text)).toBe(text),
  );

  it('keeps the text around several contacts', () => {
    expect(maskContacts('a 01712345678 b 01812345678 c')).toMatch(/^a \[.*\] b \[.*\] c$/);
  });
});
