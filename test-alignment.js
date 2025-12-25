#!/usr/bin/env node

/**
 * CLI Test Script for Thought-for-Thought Translation Alignment
 *
 * Tests the LLM's ability to align words between an original sentence
 * and its thought-for-thought (natural, idiomatic) translation.
 *
 * Usage:
 *   node test-alignment.js "Ik kom morgen terug." "I'll come back tomorrow."
 *   node test-alignment.js "Hij heeft de kat uit de boom gekeken." "He waited to see which way the wind blows."
 *   node test-alignment.js "Het regent pijpenstelen." "It's raining cats and dogs."
 */

const dotenv = require('dotenv');
const alignmentService = require('./server/services/alignmentService');

// Load environment variables
dotenv.config();

// Get text from command line arguments
const originalText = process.argv[2];
const translatedText = process.argv[3];

if (!originalText || !translatedText) {
  console.error('Error: Please provide both original and translated text');
  console.error('Usage: node test-alignment.js "Original text" "Translated text"');
  console.error('');
  console.error('Examples:');
  console.error('  node test-alignment.js "Ik kom morgen terug." "I\'ll come back tomorrow."');
  console.error('  node test-alignment.js "Het regent pijpenstelen." "It\'s raining cats and dogs."');
  process.exit(1);
}

if (!process.env.GROQ_API_KEY) {
  console.error('Error: GROQ_API_KEY not found in environment variables');
  console.error('Please create a .env file with your GROQ_API_KEY');
  process.exit(1);
}

async function test() {
  console.log('='.repeat(70));
  console.log('Testing Thought-for-Thought Translation Alignment');
  console.log('='.repeat(70));
  console.log();
  console.log('Original (Dutch):', originalText);
  console.log('Translation (English):', translatedText);
  console.log();

  try {
    const result = await alignmentService.align(
      originalText,
      translatedText,
      'Dutch',
      'English',
      process.env.GROQ_API_KEY
    );

    console.log('Alignment Result:');
    console.log('-'.repeat(70));
    console.log();

    // Display word-by-word alignment
    const alignmentEntries = Object.entries(result.alignments);

    // Calculate column widths for nice formatting
    const maxOriginalLength = Math.max(
      ...alignmentEntries.map(([key]) => key.length),
      'Original'.length
    );
    const maxTranslationLength = Math.max(
      ...alignmentEntries.map(([, value]) => {
        if (value === null) return 4; // "null"
        if (Array.isArray(value)) return value.join(', ').length;
        return value.length;
      }),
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
      let displayTranslation;
      if (translation === null) {
        displayTranslation = '(no direct match)';
      } else if (Array.isArray(translation)) {
        displayTranslation = translation.join(', ');
      } else {
        displayTranslation = translation;
      }

      console.log(
        original.padEnd(maxOriginalLength + 2) + '→  ' +
        displayTranslation
      );
    });

    console.log();
    console.log('-'.repeat(70));
    console.log();

    // Summary statistics
    console.log('Alignment Summary:');
    console.log(`  Total aligned pairs: ${alignmentEntries.length}`);
    console.log(`  Multi-word source units: ${alignmentEntries.filter(([key]) => key.includes('+')).length}`);
    console.log(`  Multi-word target units: ${alignmentEntries.filter(([, value]) => {
      if (Array.isArray(value)) return true;
      if (typeof value === 'string') return value.includes('+');
      return false;
    }).length}`);
    console.log(`  Null alignments: ${alignmentEntries.filter(([, value]) => value === null).length}`);
    console.log(`  Repeated words tracked: ${alignmentEntries.filter(([key]) => /_\d+$/.test(key)).length}`);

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
