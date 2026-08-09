/**
 * Unicode-aware word tokenizer.
 * Port of Python: re.findall(r"[\w'-]+", text, re.UNICODE)
 * Strips leading/trailing quotes but preserves short contractions ('s, 't, 'n).
 */
export function tokenize(text: string): string[] {
  const raw = text.match(/[\p{L}\p{N}_'-]+/gu) || [];
  return raw
    .map(t => {
      const stripped = t.replace(/^['"]+|['"]+$/g, '');
      if (!stripped) return null;
      // Preserve short tokens in original form (contractions: 's, 't, 'n)
      return stripped.length >= 2 ? stripped : t;
    })
    .filter((t): t is string => t !== null);
}
