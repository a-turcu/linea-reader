import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load API keys from server/.env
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

// --- Provider definitions ---

interface ProviderConfig {
  baseUrl: string;
  apiKeyEnv: string;
  modelId: string;
  apiFormat: 'openai' | 'anthropic';
}

const PROVIDERS: Record<string, ProviderConfig> = {
  // Groq models
  'gpt-oss-120b': {
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKeyEnv: 'GROQ_API_KEY',
    modelId: 'openai/gpt-oss-120b',
    apiFormat: 'openai',
  },
  'llama-3.3-70b': {
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKeyEnv: 'GROQ_API_KEY',
    modelId: 'llama-3.3-70b-versatile',
    apiFormat: 'openai',
  },
  'qwen3-32b': {
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKeyEnv: 'GROQ_API_KEY',
    modelId: 'qwen/qwen3-32b',
    apiFormat: 'openai',
  },
  'kimi-k2': {
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKeyEnv: 'GROQ_API_KEY',
    modelId: 'moonshotai/kimi-k2-instruct-0905',
    apiFormat: 'openai',
  },
  // OpenAI models
  'gpt-4.1-mini': {
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnv: 'OPENAI_API_KEY',
    modelId: 'gpt-4.1-mini',
    apiFormat: 'openai',
  },
  'gpt-4.1': {
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnv: 'OPENAI_API_KEY',
    modelId: 'gpt-4.1',
    apiFormat: 'openai',
  },
  'gpt-5.4': {
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnv: 'OPENAI_API_KEY',
    modelId: 'gpt-5.4',
    apiFormat: 'openai',
  },
  // Google Gemini models (OpenAI-compatible endpoint)
  'gemini-2.5-flash': {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiKeyEnv: 'GOOGLE_AI_API_KEY',
    modelId: 'gemini-2.5-flash',
    apiFormat: 'openai',
  },
  'gemini-2.5-pro': {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiKeyEnv: 'GOOGLE_AI_API_KEY',
    modelId: 'gemini-2.5-pro',
    apiFormat: 'openai',
  },
  // OpenRouter models
  'minimax-m2.5': {
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    modelId: 'minimax/minimax-m2.5',
    apiFormat: 'openai',
  },
  // Anthropic models
  'sonnet-4.5': {
    baseUrl: 'https://api.anthropic.com/v1',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    modelId: 'claude-sonnet-4-5-20250929',
    apiFormat: 'anthropic',
  },
  'sonnet-4.6': {
    baseUrl: 'https://api.anthropic.com/v1',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    modelId: 'claude-sonnet-4-6',
    apiFormat: 'anthropic',
  },
  'haiku-4.5': {
    baseUrl: 'https://api.anthropic.com/v1',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    modelId: 'claude-haiku-4-5-20251001',
    apiFormat: 'anthropic',
  },
};

export type ModelKey = keyof typeof PROVIDERS;
export type ReasoningEffort = 'low' | 'medium' | 'high' | 'none';

export interface LLMResponse {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

async function callOpenAI(
  provider: ProviderConfig,
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  reasoningEffort: ReasoningEffort,
): Promise<LLMResponse> {
  const body: Record<string, unknown> = {
    model: provider.modelId,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    max_completion_tokens: 4096,
  };

  // GPT-5+ models don't support temperature=0
  const isGpt5Plus = provider.modelId.startsWith('gpt-5');
  if (!isGpt5Plus) {
    body.temperature = 0.0;
  }

  if (reasoningEffort !== 'none') {
    body.reasoning_effort = reasoningEffort;
  }

  const resp = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`LLM API error ${resp.status} (${provider.modelId}): ${err}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`LLM API returned empty content (${provider.modelId})`);
  }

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

async function callAnthropic(
  provider: ProviderConfig,
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<LLMResponse> {
  const body: Record<string, unknown> = {
    model: provider.modelId,
    system: systemPrompt,
    messages: [
      { role: 'user', content: userPrompt },
    ],
    max_tokens: 4096,
    temperature: 0.0,
  };

  const resp = await fetch(`${provider.baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`LLM API error ${resp.status} (${provider.modelId}): ${err}`);
  }

  const data = await resp.json();
  const textBlock = data.content?.find((b: any) => b.type === 'text');
  const content = textBlock?.text;
  if (!content) {
    throw new Error(`LLM API returned empty content (${provider.modelId})`);
  }

  const usage = data.usage ?? {};
  return {
    content,
    usage: {
      prompt_tokens: usage.input_tokens ?? 0,
      completion_tokens: usage.output_tokens ?? 0,
      total_tokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
    },
  };
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  model: ModelKey = 'gpt-oss-120b',
  reasoningEffort: ReasoningEffort = 'none',
): Promise<LLMResponse> {
  const provider = PROVIDERS[model];
  if (!provider) {
    throw new Error(`Unknown model: ${model}. Available: ${Object.keys(PROVIDERS).join(', ')}`);
  }

  const apiKey = process.env[provider.apiKeyEnv];
  if (!apiKey) {
    throw new Error(`${provider.apiKeyEnv} not found. Ensure server/.env exists.`);
  }

  if (provider.apiFormat === 'anthropic') {
    return callAnthropic(provider, apiKey, systemPrompt, userPrompt);
  }
  return callOpenAI(provider, apiKey, systemPrompt, userPrompt, reasoningEffort);
}

export function listModels(): string[] {
  return Object.keys(PROVIDERS);
}
