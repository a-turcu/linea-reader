/**
 * Content Script - Main Extension Logic
 * Handles sentence detection, click events, and translation rendering
 */

// Track translated sentences
const translatedSentences = new Set();

// Extension enabled state
let extensionEnabled = false;

/**
 * Initialize extension on page load
 */
function initializeExtension() {
  console.log('Interlinear Translator: Extension loaded');

  // Make sentences clickable on the page
  makeSentencesClickable();

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener(handleMessage);
}

/**
 * Makes sentences on the page clickable
 */
function makeSentencesClickable() {
  // Find all paragraph-like elements
  const textElements = document.querySelectorAll('p, div, article, section, li, td, th, blockquote, dd, dt');

  textElements.forEach(element => {
    // Skip if already processed or empty
    if (element.hasAttribute('data-interlinear-processed') || !element.textContent.trim()) {
      return;
    }

    // Mark as processed
    element.setAttribute('data-interlinear-processed', 'true');

    // Make the element clickable for sentence selection
    element.addEventListener('click', handleElementClick);
    element.style.cursor = 'pointer';
  });

  extensionEnabled = true;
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

    // Call translation service
    const result = await translate(sentenceText, 'Dutch', 'English');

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
 * Renders translation in-place within the paragraph element
 * @param {HTMLElement} element - The paragraph element
 * @param {Object} result - Translation result with original and translation arrays
 */
function renderTranslationInPlace(element, result) {
  // 1. Save original text to data attribute (for untranslate)
  element.setAttribute('data-interlinear-original', element.textContent.trim());

  // 2. Extract punctuation from original text
  const punctuationMap = extractPunctuation(element.textContent.trim(), result.original);

  // 3. Build new HTML with word containers
  const fragments = [];
  for (let i = 0; i < result.original.length; i++) {
    const originalWord = result.original[i] || '';
    const translatedWord = result.translation[i] || '';

    if (!originalWord && !translatedWord) continue;

    const container = createWordContainer(originalWord, translatedWord);
    fragments.push(container);

    // Add punctuation if it follows this word
    if (punctuationMap[i]) {
      fragments.push(createPunctuationSpan(punctuationMap[i]));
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
    extensionEnabled = !extensionEnabled;
    sendResponse({ success: true, enabled: extensionEnabled });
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
