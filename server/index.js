const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const translationService = require('./services/translationService');
const wordAlignment = require('./services/wordAlignment');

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
    if (!process.env.GOOGLE_TRANSLATE_API_KEY) {
      return res.status(500).json({
        error: 'Server configuration error: Missing API key.'
      });
    }

    // Step 1: Translate the full sentence using Google Translate
    const translatedText = await translationService.translate(
      text,
      process.env.GOOGLE_TRANSLATE_API_KEY
    );

    // Step 2: Align words using length-based algorithm
    const alignedWords = wordAlignment.alignByLength(text, translatedText);

    // Return the result
    res.json({
      original: text,
      translated: translatedText,
      aligned: alignedWords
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
