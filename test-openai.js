#!/usr/bin/env node

/**
 * CLI Test Script for OpenAI GPT-5 Nano Translation
 *
 * Tests the OpenAI translation service that uses GPT-5 Nano model
 *
 * Usage:
 *   node test-openai.js "Ik wil een boterham eten."
 */

const dotenv = require('dotenv');
const openaiTranslationService = require('./server/services/openaiTranslationService');

// Load environment variables
dotenv.config();

// Get text from command line argument
const text = process.argv[2];

if (!text) {
  console.error('Error: Please provide text to translate');
  console.error('Usage: node test-openai.js "Your text here"');
  process.exit(1);
}

if (!process.env.OPENAI_API_KEY) {
  console.error('Error: OPENAI_API_KEY not found in environment variables');
  console.error('Please create a .env file with your OPENAI_API_KEY');
  process.exit(1);
}

async function test() {
  console.log('='.repeat(70));
  console.log('Testing OpenAI GPT-5 Nano Translation');
  console.log('='.repeat(70));
  console.log();
  console.log('Input:', text);
  console.log();

  try {
    const result = await openaiTranslationService.translate(
      text,
      'Dutch',
      'English',
      process.env.OPENAI_API_KEY
    );

    console.log('Translation Result:');
    console.log('-'.repeat(70));
    console.log();

    // Display full translation
    console.log('Full Translation:');
    console.log('  "' + result.fullTranslation + '"');
    console.log();

    // Display word-by-word alignment
    console.log('Word-by-Word Alignment:');
    console.log();

    const alignmentEntries = Object.entries(result.alignments);

    const maxOriginalLength = Math.max(
      ...alignmentEntries.map(([key]) => key.length),
      'Original'.length
    );
    const maxTranslationLength = Math.max(
      ...alignmentEntries.map(([, value]) => value.length),
      'Translation'.length
    );

    // Header
    console.log(
      'Original'.padEnd(maxOriginalLength + 2) + '→  ' +
      'Translation'.padEnd(maxTranslationLength)
    );
    console.log('-'.repeat(maxOriginalLength + maxTranslationLength + 5));

    // Rows - show aligned pairs
    alignmentEntries.forEach(([original, translation]) => {
      console.log(
        original.padEnd(maxOriginalLength + 2) + '→  ' +
        translation.padEnd(maxTranslationLength)
      );
    });

    console.log();
    console.log('-'.repeat(70));
    console.log();

    // Summary statistics
    console.log('Alignment Summary:');
    console.log(`  Total aligned pairs: ${alignmentEntries.length}`);
    console.log(`  Grouped original units: ${alignmentEntries.filter(([key]) => key.includes('+')).length}`);
    console.log(`  Grouped translation units: ${alignmentEntries.filter(([, value]) => value.includes('+')).length}`);

    console.log();
    console.log('='.repeat(70));

  } catch (error) {
    console.error();
    console.error('Error:', error.message);
    console.error();
    if (process.env.DEBUG) {
      console.error('Stack trace:');
      console.error(error.stack);
      console.error();
    }
    process.exit(1);
  }
}

test();
