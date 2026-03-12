/**
 * Multi-provider LLM client for alignment experiments.
 * Supports Groq, OpenAI, Google Gemini, and DeepSeek.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ── Load env ──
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

// ── Model registry ──

export interface ModelDef {
  provider: 'groq' | 'openai' | 'google' | 'deepseek' | 'mistral' | 'together';
  modelId: string;
  envKey: string;
  baseUrl: string;
  pricing: { input: number; output: number }; // per million tokens
  disableThinking?: boolean; // for models with thinking mode (Qwen3, Gemini Flash)
}

export const MODELS = {
  // ── Groq ──
  'gpt-oss-120b': {
    provider: 'groq',
    modelId: 'openai/gpt-oss-120b',
    envKey: 'GROQ_API_KEY',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    pricing: { input: 0.15, output: 0.60 },
  },
  'qwen3-32b': {
    provider: 'groq',
    modelId: 'qwen/qwen3-32b',
    envKey: 'GROQ_API_KEY',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    pricing: { input: 0.29, output: 0.59 },
    disableThinking: true,
  },
  // ── OpenAI ──
  'gpt-5-mini': {
    provider: 'openai',
    modelId: 'gpt-5-mini',
    envKey: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    pricing: { input: 0.25, output: 2.00 },
  },
  'gpt-4.1-nano': {
    provider: 'openai',
    modelId: 'gpt-4.1-nano',
    envKey: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    pricing: { input: 0.10, output: 0.40 },
  },
  'gpt-4.1-mini': {
    provider: 'openai',
    modelId: 'gpt-4.1-mini',
    envKey: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    pricing: { input: 0.40, output: 1.60 },
  },
  // ── Google ──
  'gemini-2.5-flash-lite': {
    provider: 'google',
    modelId: 'gemini-2.5-flash-lite',
    envKey: 'GOOGLE_AI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/chat/completions',
    pricing: { input: 0.10, output: 0.40 },
  },
  'gemini-2.5-flash': {
    provider: 'google',
    modelId: 'gemini-2.5-flash',
    envKey: 'GOOGLE_AI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/chat/completions',
    pricing: { input: 0.30, output: 2.50 },
    disableThinking: true,
  },
  // ── DeepSeek ──
  'deepseek-v3': {
    provider: 'deepseek',
    modelId: 'deepseek-chat',
    envKey: 'DEEPSEEK_API_KEY',
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    pricing: { input: 0.28, output: 0.42 },
  },
  'deepseek-reasoner': {
    provider: 'deepseek',
    modelId: 'deepseek-reasoner',
    envKey: 'DEEPSEEK_API_KEY',
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    pricing: { input: 0.55, output: 2.19 },
  },
  // ── Mistral ──
  'mistral-large-3': {
    provider: 'mistral',
    modelId: 'mistral-large-latest',
    envKey: 'MISTRAL_API_KEY',
    baseUrl: 'https://api.mistral.ai/v1/chat/completions',
    pricing: { input: 0.50, output: 1.50 },
  },
  // ── Together AI ──
  'qwen3-235b': {
    provider: 'together',
    modelId: 'Qwen/Qwen3-235B-A22B-Instruct-2507-tput',
    envKey: 'TOGETHER_API_KEY',
    baseUrl: 'https://api.together.ai/v1/chat/completions',
    pricing: { input: 0.20, output: 0.60 },
    disableThinking: true,
  },
  'qwen3.5-397b': {
    provider: 'together',
    modelId: 'Qwen/Qwen3.5-397B-A17B',
    envKey: 'TOGETHER_API_KEY',
    baseUrl: 'https://api.together.ai/v1/chat/completions',
    pricing: { input: 0.60, output: 3.60 },
    disableThinking: true,
  },
} as const satisfies Record<string, ModelDef>;

export type ModelKey = keyof typeof MODELS;
export const ALL_MODEL_KEYS = Object.keys(MODELS) as ModelKey[];

export interface LLMResponse {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  model: ModelKey,
): Promise<LLMResponse> {
  const def = MODELS[model];
  const apiKey = process.env[def.envKey];
  if (!apiKey) {
    throw new Error(`${def.envKey} not found in environment. Add it to server/.env`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  // Google Gemini uses key param or Bearer token
  if (def.provider === 'google') {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-goog-api-key'] = apiKey;
  } else {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  // For Qwen3 with thinking disabled, append /no_think to user prompt
  let effectiveUserPrompt = userPrompt;
  if (def.disableThinking && (def.provider === 'groq' || def.provider === 'together')) {
    effectiveUserPrompt = userPrompt + '\n/no_think';
  }

  const noTemperature = def.modelId.startsWith('gpt-5');
  const body: Record<string, unknown> = {
    model: def.modelId,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: effectiveUserPrompt },
    ],
    ...(noTemperature ? {} : { temperature: 0.0 }),
  };

  // Mistral uses max_tokens; others use max_completion_tokens
  if (def.provider === 'mistral') {
    body.max_tokens = 4096;
  } else {
    body.max_completion_tokens = 4096;
  }

  // Gemini 2.5 Flash: disable thinking via OpenAI-compatible reasoning_effort
  if (def.disableThinking && def.provider === 'google') {
    (body as any).reasoning_effort = 'none';
  }

  const resp = await fetch(def.baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`${def.provider} API error ${resp.status} (${def.modelId}): ${err}`);
  }

  const data = await resp.json();
  let content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`${def.provider} API returned empty content (${def.modelId})`);
  }

  // Strip <think>...</think> tags from models like Qwen3
  content = content.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();

  const usage = data.usage ?? {};

  return {
    content,
    usage: {
      prompt_tokens: usage.prompt_tokens ?? 0,
      completion_tokens: usage.completion_tokens ?? 0,
      total_tokens: usage.total_tokens ?? 0,
    },
  };
}
