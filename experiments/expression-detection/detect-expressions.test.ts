import { parseDetectionOutput, parseBatchedOutput } from './detect-expressions';

// Test single-sentence parsing
const singleOutput = `[1,4] bel...op (separable verb: opbellen)
[6,7,8] in de war (collocation: confused)`;

const groups = parseDetectionOutput(singleOutput);
console.assert(groups.length === 2, `Expected 2 groups, got ${groups.length}`);
console.assert(JSON.stringify(groups[0].indices) === '[1,4]', `Wrong indices: ${groups[0].indices}`);
console.assert(groups[0].text === 'bel...op', `Wrong text: ${groups[0].text}`);
console.assert(groups[1].indices.length === 3, `Wrong second group size`);

// Test NONE output
const noneGroups = parseDetectionOutput('NONE');
console.assert(noneGroups.length === 0, 'NONE should return empty array');

// Test batched parsing
const batchedOutput = `Sentence 1:
[1,4] bel...op (separable verb: opbellen)
Sentence 2:
NONE
Sentence 3:
[0,1,2] Non vedo l'ora (idiom: can't wait)`;

const batched = parseBatchedOutput(batchedOutput, 3);
console.assert(batched.length === 3, `Expected 3 results, got ${batched.length}`);
console.assert(batched[0].length === 1, `Sentence 1 should have 1 expression`);
console.assert(batched[1].length === 0, `Sentence 2 should have 0 expressions`);
console.assert(batched[2].length === 1, `Sentence 3 should have 1 expression`);

console.log('All parser tests passed!');
