const STORAGE_KEY = 'linea-groq-api-key';

export function getApiKey(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(STORAGE_KEY) ?? '';
}

export function setApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  if (key) {
    localStorage.setItem(STORAGE_KEY, key);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

export function apiKeyHeaders(): Record<string, string> {
  const key = getApiKey();
  return key ? { 'x-groq-api-key': key } : {};
}