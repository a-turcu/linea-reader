#!/usr/bin/env node

/**
 * CLI Test Script for Semantic Unit Translation
 *
 * Tests the literal, order-preserving translation methodology
 *
 * Usage:
 *   node test-semantic.js "Ik wil een boterham eten."
 *   node test-semantic.js "Lang leek Ajax als een gewond dier..."
 */

const dotenv = require('dotenv');
const semanticUnitService = require('./server/services/semanticUnitService');

// Load environment variables
dotenv.config();

// Get text from command line argument
const text = process.argv[2];

if (!text) {
  console.error('Error: Please provide text to translate');
  console.error('Usage: node test-semantic.js "Your text here"');
  process.exit(1);
}

if (!process.env.GROQ_API_KEY) {
  console.error('Error: GROQ_API_KEY not found in environment variables');
  console.error('Please create a .env file with your GROQ_API_KEY');
  process.exit(1);
}

async function test() {
  console.log('='.repeat(80));
  console.log('Testing Semantic Unit Translation');
  console.log('='.repeat(80));
  console.log();
  console.log('Input:', text);
  console.log();

  try {
    const result = await semanticUnitService.translate(
      text,
      'Dutch',
      'English',
      process.env.GROQ_API_KEY
    );

    console.log('Semantic Unit Translation Result:');
    console.log('-'.repeat(80));
    console.log();

    console.log('Word-by-word alignment:');
    console.log('Original:    ', result.original.join(' | '));
    console.log('Translation: ', result.translation.join(' | '));

    console.log();
    console.log('Interlinear display:');
    console.log();

    for (let i = 0; i < result.original.length; i++) {
      const maxLen = Math.max(result.original[i].length, result.translation[i].length);
      console.log(`${result.original[i].padEnd(maxLen)}`);
      console.log(`${result.translation[i].padEnd(maxLen)}`);
      console.log();
    }

    console.log('-'.repeat(80));
    console.log('='.repeat(80));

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
