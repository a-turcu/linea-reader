#!/usr/bin/env node
const dotenv = require('dotenv');
const dualTranslationService = require('./server/services/dualTranslationService');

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
  console.log('Testing Dual Translation');
  console.log('='.repeat(70));
  console.log();
  console.log('Input:', text);
  console.log();

  try {
    const result = await dualTranslationService.translate(
      text,
      'Dutch',
      'English',
      process.env.GROQ_API_KEY
    );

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
