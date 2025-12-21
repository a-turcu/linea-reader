const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const openaiTranslationService = require('./services/openaiTranslationService');

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// API endpoint for translation
app.post('/api/translate', async (req, res) => {
  try {
    const { text } = req.body;

    // Validate input
    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({
        error: 'Invalid input. Please provide Dutch text to translate.'
      });
    }

    // Check for API key
    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: 'Server configuration error: Missing OpenAI API key.'
      });
    }

    // Translate using OpenAI GPT-5 Nano translation service (returns grouped alignments)
    const result = await openaiTranslationService.translate(
      text,
      'Dutch',
      'English',
      process.env.OPENAI_API_KEY
    );

    // Convert alignments object to array format
    // Each entry represents a word or phrase group
    const aligned = Object.entries(result.alignments).map(([source, target]) => ({
      original: source.replace(/\+/g, ' '),  // Convert "als+een" to "als een"
      translation: target.replace(/\+/g, ' '),  // Convert "like+a" to "like a"
      wordCount: source.split('+').length  // Number of source words in this group
    }));

    // Return the result with grouped alignments
    res.json({
      original: text,
      translated: result.fullTranslation,
      aligned: aligned
    });

  } catch (error) {
    console.error('Translation error:', error);
    res.status(500).json({
      error: 'Translation failed. Please try again later.',
      details: error.message
    });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Interlinear Reader server running on http://localhost:${PORT}`);
  console.log(`📝 API endpoint: http://localhost:${PORT}/api/translate`);
});
