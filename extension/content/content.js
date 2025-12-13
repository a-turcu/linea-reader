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

  // Check if already translated
  if (element.classList.contains('interlinear-translated')) {
    return; // Don't translate again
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

    // Render translation
    renderTranslation(element, result);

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
 * Renders translation below the sentence
 * @param {HTMLElement} element - The sentence element
 * @param {Object} result - Translation result with original and translation arrays
 */
function renderTranslation(element, result) {
  // Check if translation already exists
  const existingTranslation = element.nextElementSibling;
  if (existingTranslation && existingTranslation.classList.contains('interlinear-translation')) {
    existingTranslation.remove();
  }

  // Create translation container
  const container = document.createElement('div');
  container.className = 'interlinear-translation';

  // Create words container
  const wordsDiv = document.createElement('div');
  wordsDiv.className = 'interlinear-words';

  // Build word pairs
  const maxLength = Math.max(result.original.length, result.translation.length);

  for (let i = 0; i < maxLength; i++) {
    const originalWord = result.original[i] || '';
    const translatedWord = result.translation[i] || '';

    const wordPair = document.createElement('div');
    wordPair.className = 'word-pair';

    const originalDiv = document.createElement('div');
    originalDiv.className = 'original-word';
    originalDiv.textContent = originalWord;

    const translatedDiv = document.createElement('div');
    translatedDiv.className = 'translated-word';
    translatedDiv.textContent = translatedWord;

    wordPair.appendChild(originalDiv);
    wordPair.appendChild(translatedDiv);
    wordsDiv.appendChild(wordPair);
  }

  container.appendChild(wordsDiv);

  // Insert after the sentence element (key for pushing content down)
  element.parentNode.insertBefore(container, element.nextSibling);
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
  // Remove all translation containers
  const translations = document.querySelectorAll('.interlinear-translation, .interlinear-error');
  translations.forEach(el => el.remove());

  // Remove translated class from elements
  translatedSentences.forEach(element => {
    element.classList.remove('interlinear-translated');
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
