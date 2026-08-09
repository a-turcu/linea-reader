export function resolveGroqApiKey(request: Request): string {
  const header = request.headers.get('x-groq-api-key');
  if (header && header.trim()) return header.trim();
  return process.env.GROQ_API_KEY ?? '';
}