#!/usr/bin/env node

/**
 * CLI Test Script for Two-Step Translation
 *
 * Tests the new two-step translation method that:
 * 1. Translates naturally for best quality
 * 2. Aligns and groups words by semantic meaning
 *
 * Usage:
 *   node test-two-step.js "Ik wil een boterham eten."
 *   node test-two-step.js "Ik kom morgen terug."
 *   node test-two-step.js "Dat is het eiereten niet."
 */

const dotenv = require('dotenv');
const twoStepTranslationService = require('./server/services/twoStepTranslationService');

// Load environment variables
dotenv.config();

// Get text from command line argument
const text = process.argv[2];

if (!text) {
  console.error('Error: Please provide text to translate');
  console.error('Usage: node test-two-step.js "Your text here"');
  process.exit(1);
}

if (!process.env.GROQ_API_KEY) {
  console.error('Error: GROQ_API_KEY not found in environment variables');
  console.error('Please create a .env file with your GROQ_API_KEY');
  process.exit(1);
}

async function test() {
  console.log('='.repeat(70));
  console.log('Testing Two-Step Translation & Alignment');
  console.log('='.repeat(70));
  console.log();
  console.log('Input:', text);
  console.log();

  try {
    const result = await twoStepTranslationService.translate(
      text,
      'Dutch',
      'English',
      process.env.GROQ_API_KEY
    );

    // console.log('Two-Step Translation Result:');
    // console.log('-'.repeat(70));
    // console.log();

    // // Display full translation first
    // console.log('Full Translation (Step 1 - Natural Quality):');
    // console.log('  "' + result.fullTranslation + '"');
    // console.log();

    // // Display word-by-word alignment from dictionary
    // console.log('Word-by-Word Alignment (Step 2 - Semantic Grouping):');
    // console.log();

    // const alignmentEntries = Object.entries(result.alignments);

    // const maxOriginalLength = Math.max(
    //   ...alignmentEntries.map(([key]) => key.length),
    //   'Original'.length
    // );
    // const maxTranslationLength = Math.max(
    //   ...alignmentEntries.map(([, value]) => value.length),
    //   'Translation'.length
    // );

    // Header
    // console.log(
    //   'Original'.padEnd(maxOriginalLength + 2) + '→  ' +
    //   'Translation'.padEnd(maxTranslationLength)
    // );
    // console.log('-'.repeat(maxOriginalLength + maxTranslationLength + 5));

    // // Rows - show aligned pairs
    // alignmentEntries.forEach(([original, translation]) => {
    //   console.log(
    //     original.padEnd(maxOriginalLength + 2) + '→  ' +
    //     translation.padEnd(maxTranslationLength)
    //   );
    // });

    // console.log();
    // console.log('-'.repeat(70));
    // console.log();

    // // Summary statistics
    // console.log('Alignment Summary:');
    // console.log(`  Total aligned pairs: ${alignmentEntries.length}`);
    // console.log(`  Grouped original units: ${alignmentEntries.filter(([key]) => key.includes('+')).length}`);
    // console.log(`  Grouped translation units: ${alignmentEntries.filter(([, value]) => value.includes('+')).length}`);

    // console.log();
    // console.log('='.repeat(70));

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
