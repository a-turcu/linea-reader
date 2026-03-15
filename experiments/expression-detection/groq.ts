import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load GROQ_API_KEY from server/.env
function loadEnv() {
  const paths = [
    '/home/alex/projects/reader/server/.env',
    resolve(process.cwd(), 'server/.env'),
  ];
  for (const p of paths) {
    try {
      const content = readFileSync(p, 'utf-8');
      for (const line of content.split('\n')) {
        const clean = line.replace(/\r$/, '');
        const match = clean.match(/^(\w+)=(.+)$/);
        if (match && !process.env[match[1]]) {
          process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
        }
      }
      return;
    } catch { /* try next */ }
  }
}
loadEnv();

const GROQ_MODELS = {
  'llama-3.3-70b': 'llama-3.3-70b-versatile',
  'gpt-oss-120b': 'openai/gpt-oss-120b',
  'qwen3-32b': 'qwen/qwen3-32b',
  'kimi-k2': 'moonshotai/kimi-k2-instruct-0905',
} as const;

export type ModelKey = keyof typeof GROQ_MODELS;
export type ReasoningEffort = 'low' | 'medium' | 'high' | 'none';

export interface GroqResponse {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    reasoning_tokens?: number;
  };
}

export async function callGroq(
  systemPrompt: string,
  userPrompt: string,
  model: ModelKey = 'llama-3.3-70b',
  reasoningEffort: ReasoningEffort = 'none',
): Promise<GroqResponse> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not found. Ensure server/.env exists.');
  }

  const modelId = GROQ_MODELS[model];

  const body: Record<string, unknown> = {
    model: modelId,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.0,
    max_completion_tokens: 4096,
  };

  if (reasoningEffort !== 'none') {
    body.reasoning_effort = reasoningEffort;
  }

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status} (${modelId}): ${err}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Groq API returned empty content');
  }

  const usage = data.usage ?? {};

  return {
    content,
    usage: {
      prompt_tokens: usage.prompt_tokens ?? 0,
      completion_tokens: usage.completion_tokens ?? 0,
      total_tokens: usage.total_tokens ?? 0,
      reasoning_tokens: usage.completion_tokens_details?.reasoning_tokens ?? undefined,
    },
  };
}
