export function truncateContext(sentence: string, targetWord: string): string {
  if (!sentence || !targetWord) return sentence;

  const words = sentence.split(/\s+/);
  if (words.length <= 10) return sentence;

  const stripPunctuation = (w: string) => w.replace(/[^\p{L}]/gu, '');
  const targetNorm = stripPunctuation(targetWord).toLowerCase();
  const targetIdx = words.findIndex(w => stripPunctuation(w).toLowerCase() === targetNorm);

  if (targetIdx === -1) return sentence;

  const before = Math.min(targetIdx, 5);
  const after = Math.min(words.length - 1 - targetIdx, 5);

  const start = targetIdx - before;
  const end = targetIdx + after + 1;

  const truncated = words.slice(start, end);

  let result = truncated.join(' ');
  if (start > 0) result = '… ' + result;
  if (end < words.length) result = result + ' …';

  return result;
}
