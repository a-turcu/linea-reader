/**
 * Content Script - Word-for-Word Translation Only
 * Simplified version that only shows word-for-word translation below original text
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
  console.log('Interlinear Translator (Word-for-Word): Extension loaded (inactive)');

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
    const result = await translateWordForWord(sentenceText, sourceLanguage, 'English');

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
 * Renders word-for-word translation below the sentence with alignment highlighting
 * @param {HTMLElement} sentenceSpan - The sentence span element
 * @param {Object} result - Translation result with wordForWord and alignments
 * @param {string} originalText - The original sentence text
 */
function renderTranslationInPlace(sentenceSpan, result, originalText) {
  // Save original text to data attribute (for untranslate)
  sentenceSpan.setAttribute('data-interlinear-original', originalText);

  // If no alignments, render simple version
  if (!result.alignments || Object.keys(result.alignments).length === 0) {
    renderSimpleTranslation(sentenceSpan, result, originalText);
    return;
  }

  // Parse alignments
  const alignmentGroups = parseWordForWordAlignment(
    originalText,
    result.wordForWord,
    result.alignments
  );

  // Tokenize both texts
  const sourceTokens = tokenize(originalText);
  const targetTokens = tokenize(result.wordForWord);

  // Create inline container
  const container = document.createElement('span');
  container.className = 'wfw-translation-inline';

  // Build segmented original line
  const originalLine = buildSegmentedLine(
    originalText,
    sourceTokens,
    'original',
    alignmentGroups,
    'source'
  );

  // Build segmented translation line
  const translationLine = buildSegmentedLine(
    result.wordForWord,
    targetTokens,
    'translation',
    alignmentGroups,
    'target'
  );

  // Assemble with line breaks
  container.appendChild(originalLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(translationLine);
  container.appendChild(document.createElement('br'));

  // Add hover listeners
  addAlignmentHoverListeners(container);

  // Replace sentence span content
  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Renders simple translation without alignment highlighting (fallback)
 * @param {HTMLElement} sentenceSpan - The sentence span element
 * @param {Object} result - Translation result
 * @param {string} originalText - The original sentence text
 */
function renderSimpleTranslation(sentenceSpan, result, originalText) {
  const container = document.createElement('span');
  container.className = 'wfw-translation-inline';

  const originalSpan = document.createElement('span');
  originalSpan.className = 'wfw-original-text';
  originalSpan.textContent = originalText;

  const translationSpan = document.createElement('span');
  translationSpan.className = 'wfw-translation-text';
  translationSpan.textContent = result.wordForWord;

  container.appendChild(originalSpan);
  container.appendChild(document.createElement('br'));
  container.appendChild(translationSpan);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Build segmented line with alignment data
 *
 * @param {string} text - The text to segment
 * @param {Array<string>} tokens - Word tokens
 * @param {string} type - Line type: 'original' or 'translation'
 * @param {Array} alignments - Alignment groups
 * @param {string} role - 'source' or 'target' - determines which side of alignment to use
 * @returns {HTMLElement} - Span element with segmented words
 */
function buildSegmentedLine(text, tokens, type, alignments, role) {
  const line = document.createElement('span');
  line.className = `wfw-${type}-text`;

  let renderedCount = 0;

  tokens.forEach((token, idx) => {
    // Skip null tokens (when LLM returns "null" as a word for missing alignments)
    if (token === 'null' && type === 'translation') {
      return;
    }

    const segment = document.createElement('span');
    segment.className = 'wfw-word-segment';
    segment.textContent = token;

    // Get alignment group IDs for this word
    const groupIds = getGroupIdsForWord(idx, alignments, role);

    // Attach data attributes
    segment.setAttribute('data-groups', JSON.stringify(groupIds));
    segment.setAttribute('data-word-index', idx);
    segment.setAttribute('data-line-type', type);

    line.appendChild(segment);

    // Add space between words (but not after last word)
    renderedCount++;
    if (renderedCount < tokens.length) {
      // Check if next token will be rendered
      const hasNextToken = tokens.slice(idx + 1).some((t, nextIdx) =>
        !(t === 'null' && type === 'translation')
      );
      if (hasNextToken) {
        line.appendChild(document.createTextNode(' '));
      }
    }
  });

  return line;
}

/**
 * Get alignment group IDs for a specific word index
 *
 * @param {number} wordIdx - The word index to find groups for
 * @param {Array} alignments - Array of alignment groups
 * @param {string} role - 'source' or 'target'
 * @returns {Array<number>} - Array of group indices
 */
function getGroupIdsForWord(wordIdx, alignments, role) {
  const groupIds = [];

  alignments.forEach((group, groupIdx) => {
    const wordsToCheck = role === 'source' ? group.sourceWords : group.targetWords;

    if (wordsToCheck && wordsToCheck.includes(wordIdx)) {
      groupIds.push(groupIdx);
    }
  });

  return groupIds;
}

/**
 * Add hover event listeners for alignment highlighting
 */
function addAlignmentHoverListeners(container) {
  const segments = container.querySelectorAll('.wfw-word-segment');

  segments.forEach(segment => {
    segment.addEventListener('mouseenter', (e) => {
      const groups = JSON.parse(e.target.getAttribute('data-groups') || '[]');
      highlightAlignedSegments(container, groups);
    });

    segment.addEventListener('mouseleave', () => {
      clearHighlights(container);
    });
  });
}

/**
 * Highlight all segments that share alignment groups
 */
function highlightAlignedSegments(container, groupIds) {
  if (!groupIds || groupIds.length === 0) return;

  const segments = container.querySelectorAll('.wfw-word-segment');

  segments.forEach(seg => {
    const segGroups = JSON.parse(seg.getAttribute('data-groups') || '[]');
    const hasOverlap = groupIds.some(id => segGroups.includes(id));

    if (hasOverlap) {
      seg.classList.add('highlighted');

      // Set color from first matching group
      const matchingGroup = groupIds.find(id => segGroups.includes(id));
      const color = getWfwGroupColor(matchingGroup);
      seg.style.setProperty('--highlight-color', color);
    }
  });
}

/**
 * Clear all highlights
 */
function clearHighlights(container) {
  const segments = container.querySelectorAll('.wfw-word-segment.highlighted');
  segments.forEach(seg => {
    seg.classList.remove('highlighted');
    seg.style.removeProperty('--highlight-color');
  });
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
