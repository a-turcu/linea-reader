// import type { VocabEntry } from '@/types/vocabulary';
// 
// const BASE_STABILITY_MS = 86400000;
// 
// export function computeFamiliarity(entry: VocabEntry): number {
//   return Math.min(100, Math.max(0, entry.lookupCount * 5));
// }
// 
// export function computeRetention(entry: VocabEntry, now: number): number {
//   if (entry.lookupCount === 0) return 0;
// 
//   const familiarity = computeFamiliarity(entry);
//   const S = BASE_STABILITY_MS * Math.pow(1 + familiarity / 10, 1.5);
//   const elapsed = Math.max(0, now - entry.lastSeen);
//   const R = Math.exp(-elapsed / S);
//   return Math.min(R, 1.0);
// }
// 
// export type DisplayLevel = 1 | 2 | 3 | 4 | 5;
// 
// export const LEVEL_LABELS: Record<DisplayLevel, string> = {
//   1: 'New',
//   2: 'Seen',
//   3: 'Learning',
//   4: 'Familiar',
//   5: 'Known',
// };
// 
// export function computeDisplayLevel(entry: VocabEntry, now: number): DisplayLevel {
//   const fam = computeFamiliarity(entry);
//   const R = computeRetention(entry, now);
// 
//   if (fam < 5 && entry.lookupCount === 0) return 1;
//   if (fam < 20) return 2;
//   if (fam < 40 || R < 0.4) return 3;
//   if (fam < 60 || R < 0.7) return 4;
//   return 5;
// }
