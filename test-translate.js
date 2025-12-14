#!/usr/bin/env node

/**
 * CLI Test Script for Translation
 *
 * Usage:
 *   node test-translate.js "Ik wil een boterham eten."
 *   node test-translate.js "Het is vandaag mooi weer."
 */

const dotenv = require('dotenv');
const groqTranslationService = require('./server/services/groqTranslationService');

// Load environment variables
dotenv.config();

// Get text from command line argument
const text = process.argv[2];

if (!text) {
  console.error('Error: Please provide text to translate');
  console.error('Usage: node test-translate.js "Your text here"');
  process.exit(1);
}

if (!process.env.GROQ_API_KEY) {
  console.error('Error: GROQ_API_KEY not found in environment variables');
  console.error('Please create a .env file with your GROQ_API_KEY');
  process.exit(1);
}

async function test() {
  console.log('='.repeat(60));
  console.log('Testing Tokenized Translation');
  console.log('='.repeat(60));
  console.log();
  console.log('Input:', text);
  console.log();

  try {
    const result = await groqTranslationService.translate(
      text,
      'Dutch',
      'English',
      process.env.GROQ_API_KEY
    );

    console.log('Tokenization Result:');
    console.log('-'.repeat(60));
    console.log();

    // Display word-by-word alignment
    console.log('Word-by-Word Translation:');
    console.log();

    const maxOriginalLength = Math.max(...result.original.map(w => w.length), 'Original'.length);
    const maxTranslationLength = Math.max(...result.translation.map(w => w.length), 'Translation'.length);

    // Header
    console.log(
      'Original'.padEnd(maxOriginalLength + 2) + '|  ' +
      'Translation'.padEnd(maxTranslationLength)
    );
    console.log('-'.repeat(maxOriginalLength + maxTranslationLength + 5));

    // Rows
    result.original.forEach((word, index) => {
      console.log(
        word.padEnd(maxOriginalLength + 2) + '|  ' +
        (result.translation[index] || '???').padEnd(maxTranslationLength)
      );
    });

    console.log();
    console.log('-'.repeat(60));
    console.log('Full Translation:', result.translation.join(' '));
    console.log('='.repeat(60));

  } catch (error) {
    console.error();
    console.error('Error:', error.message);
    console.error();
    process.exit(1);
  }
}

test();
