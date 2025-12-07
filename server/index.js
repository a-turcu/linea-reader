const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const groqTranslationService = require('./services/groqTranslationService');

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
    if (!process.env.GROQ_API_KEY) {
      return res.status(500).json({
        error: 'Server configuration error: Missing Groq API key.'
      });
    }

    // Translate using Groq (returns aligned word arrays)
    const result = await groqTranslationService.translate(
      text,
      'Dutch',
      'English',
      process.env.GROQ_API_KEY
    );

    // Return the result with aligned words
    res.json({
      original: text,
      translated: result.translation.join(' '),
      aligned: result.original.map((originalWord, index) => ({
        original: originalWord,
        translation: result.translation[index]
      }))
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
