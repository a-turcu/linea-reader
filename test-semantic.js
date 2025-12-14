/**
 * Test script for Semantic Unit Translation Service
 * Tests the literal, order-preserving translation methodology
 */

require('dotenv').config();
const { translate } = require('./server/services/semanticUnitService');

// Test sentences that demonstrate different aspects of the methodology
const testSentences = [
  // Simple sentence
  "Lang leek Ajax als een gewond dier richting de Klassieker te strompelen, waar een hongerig Feyenoord op ze stond te wachten. Maar na een paar veelbewogen weken in Amsterdam én Rotterdam ligt dat nu toch weer net wat anders."
];

async function runTests() {
  console.log('='.repeat(80));
  console.log('SEMANTIC UNIT TRANSLATION SERVICE TEST');
  console.log('Testing literal, order-preserving translation methodology');
  console.log('='.repeat(80));
  console.log();

  for (const sentence of testSentences) {
    console.log(`Input: "${sentence}"`);
    console.log('-'.repeat(80));

    try {
      const result = await translate(sentence, 'Dutch', 'English');

      console.log('\nWord-by-word alignment:');
      console.log('Original:    ', result.original.join(' | '));
      console.log('Translation: ', result.translation.join(' | '));

      console.log('\nInterlinear display:');
      for (let i = 0; i < result.original.length; i++) {
        const maxLen = Math.max(result.original[i].length, result.translation[i].length);
        console.log(`${result.original[i].padEnd(maxLen)}`);
        console.log(`${result.translation[i].padEnd(maxLen)}`);
        console.log();
      }

    } catch (error) {
      console.error('ERROR:', error.message);
    }

    console.log('='.repeat(80));
    console.log();
  }

}

// Run tests
runTests().catch(console.error);
