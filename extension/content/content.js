/**
 * Content Script - Main Extension Logic
 * Handles sentence detection, click events, and translation rendering
 */

// Track translated sentences
const translatedSentences = new Set();

// Extension enabled state (starts DISABLED)
let extensionEnabled = false;

// Store processed elements for enable/disable toggling
const processedElements = new Set();

// Current source language (default to Dutch)
let sourceLanguage = 'Dutch';

/**
 * Initialize extension on page load
 */
function initializeExtension() {
  console.log('Interlinear Translator: Extension loaded (inactive)');

  // Find and prepare all clickable elements (but don't activate them yet)
  prepareElements();

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener(handleMessage);

  // Load saved language preference
  chrome.storage.sync.get(['sourceLanguage'], (result) => {
    if (result.sourceLanguage) {
      // Capitalize first letter for use in translation service
      sourceLanguage = result.sourceLanguage.charAt(0).toUpperCase() + result.sourceLanguage.slice(1);
      console.log('Interlinear Translator: Source language set to', sourceLanguage);
    }
  });
}

/**
 * Prepares elements without activating them
 */
function prepareElements() {
  // Find only paragraph elements (actual text content)
  const textElements = document.querySelectorAll('p');

  textElements.forEach(element => {
    // Skip if already processed or empty
    if (element.hasAttribute('data-interlinear-processed') || !element.textContent.trim()) {
      return;
    }

    // Mark as processed
    element.setAttribute('data-interlinear-processed', 'true');

    // Add click handler (but it will check extensionEnabled before acting)
    element.addEventListener('click', handleElementClick);

    // Store reference
    processedElements.add(element);
  });
}

/**
 * Enables the extension (adds visual cues)
 */
function enableExtension() {
  extensionEnabled = true;

  // Add active class to all processed elements
  processedElements.forEach(element => {
    element.classList.add('interlinear-active');
  });

  console.log('Interlinear Translator: ENABLED');
}

/**
 * Disables the extension (removes visual cues)
 */
function disableExtension() {
  extensionEnabled = false;

  // Remove active class from all processed elements
  processedElements.forEach(element => {
    element.classList.remove('interlinear-active');
  });

  console.log('Interlinear Translator: DISABLED');
}

/**
 * Handles clicks on text elements
 * @param {MouseEvent} event
 */
async function handleElementClick(event) {
  if (!extensionEnabled) return;

  const element = event.currentTarget;

  // TOGGLE: If already translated, untranslate
  if (element.classList.contains('interlinear-translated')) {
    untranslateParagraph(element);
    return;
  }

  // Extract the sentence text
  const sentenceText = element.textContent.trim();

  if (!sentenceText || sentenceText.length < 5) {
    console.log('Interlinear Translator: Text too short to translate');
    return;
  }

  // Prevent default behavior
  event.stopPropagation();

  // Show loading state
  element.classList.add('interlinear-loading');

  try {
    console.log('Interlinear Translator: Translating:', sentenceText);

    // Call translation service with current source language
    const result = await translate(sentenceText, sourceLanguage, 'English');

    console.log('Interlinear Translator: Translation result:', result);

    // Render translation in-place
    renderTranslationInPlace(element, result);

    // Mark as translated
    element.classList.add('interlinear-translated');
    translatedSentences.add(element);

  } catch (error) {
    console.error('Interlinear Translator: Translation error:', error);

    // Show error message
    showError(element, error.message);
  } finally {
    // Remove loading state
    element.classList.remove('interlinear-loading');
  }
}

/**
 * Normalizes a word for matching by stripping punctuation and converting to lowercase
 * @param {string} word - The word to normalize
 * @returns {string} - Normalized word
 */
function normalizeWordForMatching(word) {
  return word
    .replace(/[.,!?;:'")\]]+$/g, '')  // Remove trailing punctuation
    .replace(/^[.,!?;:'"(\[]+/g, '')  // Remove leading punctuation
    .toLowerCase();
}

/**
 * Renders translation in-place within the paragraph element
 * @param {HTMLElement} element - The paragraph element
 * @param {Object} result - Translation result with fullTranslation and alignments object
 */
function renderTranslationInPlace(element, result) {
  // 1. Save original text to data attribute (for untranslate)
  const originalText = element.textContent.trim();
  element.setAttribute('data-interlinear-original', originalText);

  // 2. Split original text into words while preserving positions
  // Use unicode-aware regex to handle accented characters like "én" and hyphens like "interim-trainer"
  const words = originalText.match(/[\p{L}\p{N}'-]+/gu) || [];

  // 3. Track word occurrences for position markers
  const wordOccurrences = {};
  words.forEach(word => {
    const normalizedWord = word.toLowerCase();
    wordOccurrences[normalizedWord] = (wordOccurrences[normalizedWord] || 0) + 1;
  });

  // Track which occurrence we're at for each word
  const wordOccurrenceIndex = {};

  // 4. Build fragments by matching words with alignments
  const fragments = [];
  let wordIndex = 0;
  let textPosition = 0;

  while (wordIndex < words.length) {
    let matched = false;

    // Try to match progressively longer phrases (start with longest possible)
    // Increased max from 5 to 15 to handle longer phrase groups
    for (let phraseLength = Math.min(15, words.length - wordIndex); phraseLength >= 1; phraseLength--) {
      const phraseWords = words.slice(wordIndex, wordIndex + phraseLength);
      const phraseKey = phraseWords.join(' ');  // Use space, not +

      let translation = null;
      // Normalize phrase key: replace +, strip leading/trailing punctuation
      const normalizedPhraseKey = phraseKey
        .replace(/\+/g, ' ')
        .replace(/[.,!?;:'")\]]+$/g, '')  // Remove trailing punctuation
        .replace(/^[.,!?;:'"(\[]+/g, '')  // Remove leading punctuation
        .trim();

      // For single words, try position marker first (more specific)
      if (phraseLength === 1) {
        const word = phraseWords[0];
        const normalizedWord = normalizeWordForMatching(word);

        // Get current occurrence index for this word
        if (!wordOccurrenceIndex[normalizedWord]) {
          wordOccurrenceIndex[normalizedWord] = 1;
        }

        // Try position marker matching first (e.g., "het_2")
        // Use word without punctuation for the key (reconstruct from normalized)
        const wordWithoutPunct = word
          .replace(/[.,!?;:'")\]]+$/g, '')
          .replace(/^[.,!?;:'"(\[]+/g, '');
        const positionMarkerKey = `${wordWithoutPunct}_${wordOccurrenceIndex[normalizedWord]}`;

        for (const [key, value] of Object.entries(result.alignments)) {
          // Normalize: replace + with spaces, strip trailing/leading punctuation
          const normalizedKey = key.replace(/\+/g, ' ')
            .replace(/[.,!?;:'")\]]+$/g, '')  // Remove trailing punctuation
            .replace(/^[.,!?;:'"(\[]+/g, '')   // Remove leading punctuation
            .trim();

          // Try exact match with position marker
          if (normalizedKey === positionMarkerKey) {
            translation = value;
            wordOccurrenceIndex[normalizedWord]++;
            break;
          }

          // Try case-insensitive match with position marker
          if (normalizedKey.toLowerCase() === positionMarkerKey.toLowerCase()) {
            translation = value;
            wordOccurrenceIndex[normalizedWord]++;
            break;
          }
        }
      }

      // If no translation found yet, try direct match (without position marker)
      if (!translation) {
        for (const [key, value] of Object.entries(result.alignments)) {
          // Normalize: replace + with spaces, strip trailing/leading punctuation
          let normalizedKey = key.replace(/\+/g, ' ')
            .replace(/[.,!?;:'")\]]+$/g, '')  // Remove trailing punctuation
            .replace(/^[.,!?;:'"(\[]+/g, '')   // Remove leading punctuation
            .trim();

          // Strip position markers (_1, _2, etc.) for fallback matching
          const keyWithoutPosition = normalizedKey.replace(/_\d+$/, '');

          // Check if key is truncated (ends with "...")
          const isTruncated = keyWithoutPosition.endsWith('...');
          const finalKey = isTruncated ? keyWithoutPosition.slice(0, -3) : keyWithoutPosition;

          // Try exact match
          if (finalKey === normalizedPhraseKey) {
            translation = value;
            // Increment occurrence index for single words even on direct match
            if (phraseLength === 1) {
              const normalizedWord = normalizeWordForMatching(phraseWords[0]);
              if (wordOccurrenceIndex[normalizedWord]) {
                wordOccurrenceIndex[normalizedWord]++;
              }
            }
            break;
          }

          // Try case-insensitive match
          if (finalKey.toLowerCase() === normalizedPhraseKey.toLowerCase()) {
            translation = value;
            // Increment occurrence index for single words even on direct match
            if (phraseLength === 1) {
              const normalizedWord = normalizeWordForMatching(phraseWords[0]);
              if (wordOccurrenceIndex[normalizedWord]) {
                wordOccurrenceIndex[normalizedWord]++;
              }
            }
            break;
          }

          // Try prefix match for truncated keys
          if (phraseLength === 1 && isTruncated) {
            const keyLower = finalKey.toLowerCase();
            const phraseLower = normalizedPhraseKey.toLowerCase();

            // Prefix match (for truncated keys like "gepas..." matching "gepasseerd")
            if (phraseLower.startsWith(keyLower)) {
              translation = value;
              const normalizedWord = normalizeWordForMatching(phraseWords[0]);
              if (wordOccurrenceIndex[normalizedWord]) {
                wordOccurrenceIndex[normalizedWord]++;
              }
              break;
            }
          }
        }
      }

      // FUZZY MATCHING FALLBACK - for LLM transcription errors
      // Only try fuzzy matching if we haven't found a translation yet
      if (!translation) {
        let bestMatch = null;
        let bestSimilarity = 0;
        const SIMILARITY_THRESHOLD = 0.75; // 75% similar

        for (const [key, value] of Object.entries(result.alignments)) {
          // Normalize the key (strip punctuation, position markers, and + symbols)
          let normalizedKey = key.replace(/\+/g, ' ')
            .replace(/[.,!?;:'")\]]+$/g, '')
            .replace(/^[.,!?;:'"(\[]+/g, '')
            .replace(/_\d+$/, '')
            .trim();

          // CRITICAL: Only fuzzy match phrases with the same word count
          // This prevents false matches like "werkgever Ik" matching "werkgever"
          const keyWordCount = normalizedKey.split(/\s+/).length;
          if (keyWordCount !== phraseLength) {
            continue; // Skip if word counts don't match
          }

          // Calculate similarity
          const similarity = similarityRatio(normalizedKey, normalizedPhraseKey);

          // Track best match
          if (similarity > bestSimilarity && similarity >= SIMILARITY_THRESHOLD) {
            bestSimilarity = similarity;
            bestMatch = value;
          }
        }

        // Use best fuzzy match if found
        if (bestMatch) {
          translation = bestMatch;
          console.log(`Interlinear Translator: Fuzzy match found for "${normalizedPhraseKey}" (${(bestSimilarity * 100).toFixed(1)}% similar)`);

          // Increment occurrence index for single words
          if (phraseLength === 1) {
            const normalizedWord = normalizeWordForMatching(phraseWords[0]);
            if (wordOccurrenceIndex[normalizedWord]) {
              wordOccurrenceIndex[normalizedWord]++;
            }
          }
        }
      }

      if (translation) {
        // Found a match! Create container for this phrase
        const originalPhrase = phraseWords.join(' ');
        const translationText = translation.replace(/\+/g, ' ');

        const container = createWordContainer(originalPhrase, translationText);
        fragments.push(container);

        // Check for punctuation after the last word in this phrase
        const lastWord = phraseWords[phraseWords.length - 1];
        const lastWordPos = originalText.indexOf(lastWord, textPosition);
        const afterWordPos = lastWordPos + lastWord.length;
        const nextChar = originalText[afterWordPos];

        if (nextChar && /[.,!?;:'")\]]/.test(nextChar)) {
          fragments.push(createPunctuationSpan(nextChar));
          textPosition = afterWordPos + 1;
        } else {
          textPosition = afterWordPos;
        }

        wordIndex += phraseLength;
        matched = true;
        break;
      }
    }

    // If no match found, show error placeholder
    if (!matched) {
      const word = words[wordIndex];
      console.warn(`Interlinear Translator: No translation found for word "${word}"`);

      // Show with error indicator
      const container = createWordContainer(word, '[?]');
      container.style.opacity = '0.6';
      fragments.push(container);

      // Check for punctuation
      const wordPos = originalText.indexOf(word, textPosition);
      const afterWordPos = wordPos + word.length;
      const nextChar = originalText[afterWordPos];

      if (nextChar && /[.,!?;:'")\]]/.test(nextChar)) {
        fragments.push(createPunctuationSpan(nextChar));
        textPosition = afterWordPos + 1;
      } else {
        textPosition = afterWordPos;
      }

      wordIndex++;
    }
  }

  // 4. Replace paragraph innerHTML
  element.innerHTML = '';
  fragments.forEach((frag, index) => {
    element.appendChild(frag);
    // Add HTML comment between word-containers to prevent whitespace
    if (index < fragments.length - 1 && frag.className === 'word-container') {
      element.appendChild(document.createComment(''));
    }
  });

  // 5. Measure and adjust spacing (after DOM insertion)
  requestAnimationFrame(() => adjustWordSpacing(element));
}

/**
 * Shows error message
 * @param {HTMLElement} element - The sentence element
 * @param {string} message - Error message
 */
function showError(element, message) {
  const errorDiv = document.createElement('div');
  errorDiv.className = 'interlinear-error';
  errorDiv.textContent = `Translation error: ${message}`;

  element.parentNode.insertBefore(errorDiv, element.nextSibling);

  // Auto-remove after 5 seconds
  setTimeout(() => {
    errorDiv.remove();
  }, 5000);
}

/**
 * Calculates Levenshtein distance between two strings (edit distance)
 * @param {string} a - First string
 * @param {string} b - Second string
 * @returns {number} - Edit distance
 */
function levenshteinDistance(a, b) {
  const matrix = [];

  // Initialize matrix
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  // Fill matrix
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Calculates similarity ratio between two strings (0-1)
 * @param {string} a - First string
 * @param {string} b - Second string
 * @returns {number} - Similarity ratio (1 = identical, 0 = completely different)
 */
function similarityRatio(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  const distance = levenshteinDistance(a.toLowerCase(), b.toLowerCase());
  return 1.0 - (distance / maxLen);
}

/**
 * Creates a word container with original and translated word
 * @param {string} originalWord - The original word
 * @param {string} translatedWord - The translated word
 * @returns {HTMLElement} - The word container element
 */
function createWordContainer(originalWord, translatedWord) {
  const container = document.createElement('span');
  container.className = 'word-container';

  const originalSpan = document.createElement('span');
  originalSpan.className = 'original-word';
  originalSpan.textContent = originalWord;

  const translatedSpan = document.createElement('span');
  translatedSpan.className = 'translated-word';
  translatedSpan.textContent = translatedWord;

  container.appendChild(originalSpan);
  container.appendChild(translatedSpan);

  return container;
}

/**
 * Creates a punctuation span
 * @param {string} punctuation - The punctuation character
 * @returns {HTMLElement} - The punctuation span element
 */
function createPunctuationSpan(punctuation) {
  const span = document.createElement('span');
  span.className = 'punctuation';
  span.textContent = punctuation;
  return span;
}

/**
 * Extracts punctuation from original text and maps it to word positions
 * @param {string} originalText - The original full text
 * @param {Array} tokenizedWords - Array of tokenized words (without punctuation)
 * @returns {Object} - Map of word index to punctuation that follows it
 */
function extractPunctuation(originalText, tokenizedWords) {
  const punctuationMap = {};
  let textPos = 0;

  tokenizedWords.forEach((word, index) => {
    const wordPos = originalText.indexOf(word, textPos);
    if (wordPos !== -1) {
      const afterWordPos = wordPos + word.length;
      const nextChar = originalText[afterWordPos];

      // Check if next char is punctuation
      if (nextChar && /[.,!?;:'")\]]/.test(nextChar)) {
        punctuationMap[index] = nextChar;
        textPos = afterWordPos + 1;
      } else {
        textPos = afterWordPos;
      }
    }
  });

  return punctuationMap;
}

/**
 * Adjusts spacing between word containers when translation is wider
 * @param {HTMLElement} element - The paragraph element
 */
function adjustWordSpacing(element) {
  const wordContainers = element.querySelectorAll('.word-container');

  wordContainers.forEach(container => {
    const originalSpan = container.querySelector('.original-word');
    const translatedSpan = container.querySelector('.translated-word');

    const originalWidth = originalSpan.offsetWidth;
    const translatedWidth = translatedSpan.offsetWidth;

    // Calculate minimum width needed (use the wider of the two)
    const minWidth = Math.max(originalWidth, translatedWidth);

    // Set minimum width on the container to ensure both fit
    container.style.minWidth = `${minWidth}px`;

    // Add extra right margin if translation is significantly wider
    if (translatedWidth > originalWidth + 10) {
      const extraSpace = Math.min(translatedWidth - originalWidth, 20); // Cap at 20px
      container.style.marginRight = `${8 + extraSpace}px`; // Base 8px + extra
    }
  });
}

/**
 * Restores paragraph to original untranslated state
 * @param {HTMLElement} element - The translated paragraph
 */
function untranslateParagraph(element) {
  const originalText = element.getAttribute('data-interlinear-original');

  if (originalText) {
    element.textContent = originalText;
    element.classList.remove('interlinear-translated');
    translatedSentences.delete(element);
  }
}

/**
 * Handles messages from popup
 * @param {Object} message
 * @param {Object} sender
 * @param {Function} sendResponse
 */
function handleMessage(message, sender, sendResponse) {
  if (message.action === 'clearAll') {
    clearAllTranslations();
    sendResponse({ success: true });
  } else if (message.action === 'toggle') {
    // Toggle the extension state
    if (extensionEnabled) {
      disableExtension();
    } else {
      enableExtension();
    }

    // Save state to storage
    chrome.storage.local.set({ extensionEnabled: extensionEnabled });

    sendResponse({ success: true, enabled: extensionEnabled });
  } else if (message.action === 'getState') {
    // Return current state
    sendResponse({ enabled: extensionEnabled });
  } else if (message.action === 'languageChanged') {
    // Update source language
    const language = message.language;
    sourceLanguage = language.charAt(0).toUpperCase() + language.slice(1);
    console.log('Interlinear Translator: Source language changed to', sourceLanguage);
    sendResponse({ success: true });
  }

  return true; // Keep message channel open for async response
}

/**
 * Clears all translations from the page
 */
function clearAllTranslations() {
  // Restore all translated elements
  translatedSentences.forEach(element => {
    untranslateParagraph(element);
  });

  // Clear the set
  translatedSentences.clear();

  console.log('Interlinear Translator: All translations cleared');
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeExtension);
} else {
  initializeExtension();
}
