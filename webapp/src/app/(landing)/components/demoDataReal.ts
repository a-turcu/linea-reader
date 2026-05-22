import type { GroupResponse } from '@/types/group';
import type { ChainResponse } from '@/types/chain';
import nlGroup from './data/nl-group.json';
import itGroup from './data/it-group.json';
import frGroup from './data/fr-group.json';
import deGroup from './data/de-group.json';
import esGroup from './data/es-group.json';
import nlChains from './data/nl-chains.json';
import itChains from './data/it-chains.json';
import frChains from './data/fr-chains.json';
import deChains from './data/de-chains.json';
import esChains from './data/es-chains.json';

type ChainsMap = Record<string, ChainResponse>;

const GROUP_DATA: Record<string, GroupResponse> = {
  nl: nlGroup as unknown as GroupResponse,
  it: itGroup as unknown as GroupResponse,
  fr: frGroup as unknown as GroupResponse,
  de: deGroup as unknown as GroupResponse,
  es: esGroup as unknown as GroupResponse,
};

const CHAIN_DATA: Record<string, ChainsMap> = {
  nl: nlChains as unknown as ChainsMap,
  it: itChains as unknown as ChainsMap,
  fr: frChains as unknown as ChainsMap,
  de: deChains as unknown as ChainsMap,
  es: esChains as unknown as ChainsMap,
};

export function getDemoGroupData(langCode: string): GroupResponse {
  return GROUP_DATA[langCode] ?? { tokens: [], groups: [] };
}

export function getDemoChain(
  wordIdx: number,
  surface: string,
  langCode: string,
): ChainResponse {
  const chains = CHAIN_DATA[langCode];
  if (!chains) return createFallbackChain(surface);

  const chain = chains[surface];
  if (chain) return chain;

  return createFallbackChain(surface);
}

function createFallbackChain(surface: string): ChainResponse {
  return {
    lemma: surface.toLowerCase(),
    pos: 'word',
    definition: '',
    example: '',
    clozeEn: '',
    l1: surface,
    usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: '' },
    costUsd: 0,
    latencyMs: 0,
    violations: [],
    retried: false,
  };
}
