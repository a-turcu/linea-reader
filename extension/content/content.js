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

    // Split paragraph into sentences and wrap each one
    wrapSentences(element);

    // Store reference
    processedElements.add(element);
  });
}

/**
 * Splits paragraph text into sentences and wraps each in a clickable span
 * @param {HTMLElement} paragraph - The paragraph element
 */
function wrapSentences(paragraph) {
  const text = paragraph.textContent;

  // Simple sentence detection: split on . ! ? followed by space or end
  // This regex keeps the punctuation with the sentence
  const sentenceRegex = /[^.!?]+[.!?]+(?:\s|$)/g;
  const sentences = text.match(sentenceRegex);

  if (!sentences || sentences.length === 0) {
    // If no sentences detected, treat entire paragraph as one sentence
    const span = document.createElement('span');
    span.className = 'interlinear-sentence';
    span.textContent = text;
    span.addEventListener('click', handleSentenceClick);

    paragraph.innerHTML = '';
    paragraph.appendChild(span);
    return;
  }

  // Clear paragraph and add wrapped sentences
  paragraph.innerHTML = '';

  sentences.forEach((sentence, index) => {
    const span = document.createElement('span');
    span.className = 'interlinear-sentence';
    span.textContent = sentence;
    span.addEventListener('click', handleSentenceClick);

    paragraph.appendChild(span);

    // Add space between sentences if not the last one
    if (index < sentences.length - 1) {
      paragraph.appendChild(document.createTextNode(' '));
    }
  });
}

/**
 * Enables the extension (adds visual cues)
 */
function enableExtension() {
  extensionEnabled = true;

  // Add active class to all sentence spans
  document.querySelectorAll('.interlinear-sentence').forEach(sentence => {
    sentence.classList.add('interlinear-active');
  });

  console.log('Interlinear Translator: ENABLED');
}

/**
 * Disables the extension (removes visual cues)
 */
function disableExtension() {
  extensionEnabled = false;

  // Remove active class from all sentence spans
  document.querySelectorAll('.interlinear-sentence').forEach(sentence => {
    sentence.classList.remove('interlinear-active');
  });

  console.log('Interlinear Translator: DISABLED');
}

/**
 * Handles clicks on sentence spans
 * @param {MouseEvent} event
 */
async function handleSentenceClick(event) {
  if (!extensionEnabled) return;

  const sentenceSpan = event.currentTarget;

  // Prevent event from bubbling
  event.stopPropagation();

  // TOGGLE: If already translated, untranslate
  if (sentenceSpan.classList.contains('interlinear-translated')) {
    untranslateSentence(sentenceSpan);
    return;
  }

  // Extract the sentence text
  const sentenceText = sentenceSpan.textContent.trim();

  if (!sentenceText || sentenceText.length < 5) {
    console.log('Interlinear Translator: Text too short to translate');
    return;
  }

  // Show loading state
  sentenceSpan.classList.add('interlinear-loading');

  try {
    console.log('Interlinear Translator: Translating:', sentenceText);

    // Call translation service with current source language
    const result = await translate(sentenceText, sourceLanguage, 'English');

    console.log('Interlinear Translator: Translation result:', result);

    // Render translation in-place
    renderTranslationInPlace(sentenceSpan, result, sentenceText);

    // Mark as translated
    sentenceSpan.classList.add('interlinear-translated');
    translatedSentences.add(sentenceSpan);

  } catch (error) {
    console.error('Interlinear Translator: Translation error:', error);

    // Show error message
    showError(sentenceSpan, error.message);
  } finally {
    // Remove loading state
    sentenceSpan.classList.remove('interlinear-loading');
  }
}

/**
 * Renders translation inline below the sentence
 * Creates a 3-row display: original text, thought-for-thought, word-for-word
 * @param {HTMLElement} sentenceSpan - The sentence span element
 * @param {Object} result - Translation result with thoughtForThought and wordForWord
 * @param {string} originalText - The original sentence text
 */
function renderTranslationInPlace(sentenceSpan, result, originalText) {
  // Save original text to data attribute (for untranslate)
  sentenceSpan.setAttribute('data-interlinear-original', originalText);

  // Create inline container for original + translations
  const container = document.createElement('span');
  container.className = 'dual-translation-inline';

  // Original text (inline)
  const originalSpan = document.createElement('span');
  originalSpan.className = 'original-text-inline';
  originalSpan.textContent = originalText;

  // Line break
  const br1 = document.createElement('br');

  // Thought-for-thought translation
  const thoughtSpan = document.createElement('span');
  thoughtSpan.className = 'thought-translation-inline';
  thoughtSpan.textContent = '💭 ' + result.thoughtForThought;

  // Line break
  const br2 = document.createElement('br');

  // Word-for-word translation
  const wordSpan = document.createElement('span');
  wordSpan.className = 'word-translation-inline';
  wordSpan.textContent = '📖 ' + result.wordForWord;

  // Line break after word-for-word translation (sentence separator)
  const br3 = document.createElement('br');

  // Build container
  container.appendChild(originalSpan);
  container.appendChild(br1);
  container.appendChild(thoughtSpan);
  container.appendChild(br2);
  container.appendChild(wordSpan);
  container.appendChild(br3);

  // Replace sentence span content
  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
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
 * Restores sentence to original untranslated state
 * @param {HTMLElement} sentenceSpan - The translated sentence span
 */
function untranslateSentence(sentenceSpan) {
  const originalText = sentenceSpan.getAttribute('data-interlinear-original');

  if (originalText) {
    sentenceSpan.textContent = originalText;
    sentenceSpan.classList.remove('interlinear-translated');
    translatedSentences.delete(sentenceSpan);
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
  // Restore all translated sentences
  translatedSentences.forEach(sentenceSpan => {
    untranslateSentence(sentenceSpan);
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
