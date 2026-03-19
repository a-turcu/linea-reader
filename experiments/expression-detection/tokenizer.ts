/**
 * Unicode-aware word tokenizer (copied from webapp).
 */
export function tokenize(text: string): string[] {
  const raw = text.match(/[\p{L}\p{N}_'-]+/gu) || [];
  return raw
    .map(t => {
      const stripped = t.replace(/^['"]+|['"]+$/g, '');
      if (!stripped) return null;
      return stripped.length >= 2 ? stripped : t;
    })
    .filter((t): t is string => t !== null);
}
