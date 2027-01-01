const normalise = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u200b-\u200d]+/g, ' ');

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Finds prohibited phrases in a text. Whole words are matched, so "OTP" does not match "laptop".
 * A match only sends the job to a moderator, because honest jobs can use the same words.
 */
export function findProhibitedPhrases(text: string, phrases: string[]): string[] {
  const content = normalise(text);
  return phrases.filter((phrase) => {
    const wanted = normalise(phrase).trim();
    return (
      wanted.length > 0 &&
      new RegExp(`(?<![\\p{L}\\p{N}])${escape(wanted)}(?![\\p{L}\\p{N}\\p{M}])`, 'u').test(content)
    );
  });
}
