/**
 * Hybrid Azure + Groq Translation Content Script
 * Renders inline translations with hover-based alignment highlighting
 */

// Global state
let sourceLanguage = 'Dutch';
let extensionEnabled = false; // Start DISABLED

// Store processed elements and translated sentences
const processedElements = new Set();
const translatedSentences = new Set();

/**
 * Initialize extension on page load
 */
function initializeExtension() {
  console.log('Hybrid Azure Translator: Extension loaded (inactive)');

  // Prepare elements without activating them
  prepareElements();

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener(handleMessage);

  // Load saved language preference
  chrome.storage.sync.get(['sourceLanguage'], (result) => {
    if (result.sourceLanguage) {
      sourceLanguage = result.sourceLanguage.charAt(0).toUpperCase() + result.sourceLanguage.slice(1);
      console.log('Hybrid Azure Translator: Source language set to', sourceLanguage);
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
    if (element.hasAttribute('data-hybrid-processed') || !element.textContent.trim()) {
      return;
    }

    // Mark as processed
    element.setAttribute('data-hybrid-processed', 'true');

    // Split paragraph into sentences and wrap each one
    wrapSentences(element);

    // Store reference
    processedElements.add(element);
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

  console.log('Hybrid Azure Translator: ENABLED');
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

  console.log('Hybrid Azure Translator: DISABLED');
}

/**
 * Handles messages from popup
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
    console.log('Hybrid Azure Translator: Source language changed to', sourceLanguage);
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

  console.log('Hybrid Azure Translator: All translations cleared');
}

/**
 * Wrap individual sentences in clickable spans
 */
function wrapSentences(paragraph) {
  const text = paragraph.textContent;

  if (!text || text.trim().length === 0) {
    return;
  }

  // Sentence detection regex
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

  // Clear paragraph and rebuild with wrapped sentences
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
 * Handle sentence click: translate and render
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

  const sentenceText = sentenceSpan.textContent.trim();

  if (!sentenceText || sentenceText.length < 5) {
    console.log('Hybrid Azure Translator: Text too short to translate');
    return;
  }

  // Show loading state
  sentenceSpan.classList.add('interlinear-loading');

  const originalText = sentenceSpan.textContent;

  try {
    console.log('Hybrid Azure Translator: Translating:', sentenceText);

    // Call dual translation service
    const result = await translateDual(sentenceText, sourceLanguage, 'English');

    console.log('Hybrid Azure Translator: Translation result:', result);

    // Check for errors
    if (result.errors && result.errors.length > 0) {
      console.warn('Translation errors:', result.errors);
    }

    // Render based on available translations
    if (result.thoughtForThought && result.wordForWord) {
      renderHybridTranslation(sentenceSpan, result, originalText);
    } else if (result.thoughtForThought) {
      renderThoughtOnly(sentenceSpan, result, originalText);
    } else if (result.wordForWord) {
      renderWordOnly(sentenceSpan, result, originalText);
    } else {
      throw new Error('No translations available');
    }

    // Mark as translated
    sentenceSpan.classList.add('interlinear-translated');
    translatedSentences.add(sentenceSpan);

  } catch (error) {
    console.error('Hybrid Azure Translator: Translation error:', error);

    // Show error message below sentence
    const errorSpan = document.createElement('span');
    errorSpan.className = 'hybrid-error-message';
    errorSpan.textContent = 'Translation failed: ' + error.message;

    sentenceSpan.innerHTML = originalText;
    sentenceSpan.appendChild(document.createElement('br'));
    sentenceSpan.appendChild(errorSpan);
  } finally {
    // Remove loading state
    sentenceSpan.classList.remove('interlinear-loading');
  }
}

/**
 * Render full hybrid translation with both thought-for-thought and word-for-word
 */
function renderHybridTranslation(sentenceSpan, result, originalText) {
  // Save original for untranslate
  sentenceSpan.setAttribute('data-hybrid-original', originalText);

  // Parse alignments using Azure's native character-based alignment
  const thoughtAlignments = parseAzureAlignmentToWordLevel(
    originalText,
    result.thoughtForThought.translated,
    result.thoughtForThought.alignment?.proj || ''
  );

  const sourceTokens = tokenize(originalText);
  const wordTokens = tokenize(result.wordForWord.wordForWord);

  // Parse word-for-word alignments if available, otherwise fall back to index-based
  let wordAlignments;
  if (result.wordForWord.alignments && Object.keys(result.wordForWord.alignments).length > 0) {
    wordAlignments = parseWordForWordAlignment(
      originalText,
      result.wordForWord.wordForWord,
      result.wordForWord.alignments
    );
  } else {
    wordAlignments = createIndexBasedAlignment(sourceTokens, wordTokens);
  }

  // Build three segmented lines
  const container = document.createElement('span');
  container.className = 'hybrid-translation-inline';

  // Original line (with both alignment sets)
  const originalLine = buildSegmentedLine(
    originalText,
    sourceTokens,
    'original',
    thoughtAlignments,
    wordAlignments,
    'source'
  );

  // Thought-for-thought line
  const thoughtTokens = tokenize(result.thoughtForThought.translated);
  const thoughtLine = buildSegmentedLine(
    result.thoughtForThought.translated,
    thoughtTokens,
    'thought',
    thoughtAlignments,
    null,
    'target'
  );

  // Word-for-word line
  // Use wordAlignments as SECONDARY to match the original line's secondary grouping
  const wordLine = buildSegmentedLine(
    result.wordForWord.wordForWord,
    wordTokens,
    'word',
    null,
    wordAlignments,  // Pass as secondary to match original line
    'target'
  );

  // Assemble with line breaks
  container.appendChild(originalLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(thoughtLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(wordLine);
  container.appendChild(document.createElement('br'));

  // Add hover listeners
  addAlignmentHoverListeners(container);

  // Debug: Log all segments and their groups
  console.log('=== ORIGINAL LINE SEGMENTS DEBUG ===');
  const originalSegments = originalLine.querySelectorAll('.hybrid-word-segment');
  originalSegments.forEach((seg, idx) => {
    const groups = seg.getAttribute('data-groups');
    const wordIdx = seg.getAttribute('data-word-index');
    const text = seg.textContent;
    console.log(`Segment ${idx}: "${text}" (word-index=${wordIdx}, groups=${groups})`);
  });

  console.log('=== WORD-FOR-WORD SEGMENTS DEBUG ===');
  const wordSegments = wordLine.querySelectorAll('.hybrid-word-segment');
  wordSegments.forEach((seg, idx) => {
    const groups = seg.getAttribute('data-groups');
    const wordIdx = seg.getAttribute('data-word-index');
    const text = seg.textContent;
    console.log(`Segment ${idx}: "${text}" (word-index=${wordIdx}, groups=${groups})`);
  });

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Render thought-for-thought only (Azure succeeded, Groq failed)
 */
function renderThoughtOnly(sentenceSpan, result, originalText) {
  sentenceSpan.setAttribute('data-hybrid-original', originalText);

  const container = document.createElement('span');
  container.className = 'hybrid-translation-inline';

  const originalSpan = document.createElement('span');
  originalSpan.className = 'hybrid-original-text';
  originalSpan.textContent = originalText;

  const thoughtSpan = document.createElement('span');
  thoughtSpan.className = 'hybrid-thought-text';
  thoughtSpan.textContent = result.thoughtForThought.translated;

  container.appendChild(originalSpan);
  container.appendChild(document.createElement('br'));
  container.appendChild(thoughtSpan);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Render word-for-word only (Groq succeeded, Azure failed)
 */
function renderWordOnly(sentenceSpan, result, originalText) {
  sentenceSpan.setAttribute('data-hybrid-original', originalText);

  const container = document.createElement('span');
  container.className = 'hybrid-translation-inline';

  const originalSpan = document.createElement('span');
  originalSpan.className = 'hybrid-original-text';
  originalSpan.textContent = originalText;

  const wordSpan = document.createElement('span');
  wordSpan.className = 'hybrid-word-text';
  wordSpan.textContent = result.wordForWord.wordForWord;

  container.appendChild(originalSpan);
  container.appendChild(document.createElement('br'));
  container.appendChild(wordSpan);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Extracts punctuation positions from text
 * Returns object with beforeFirst (string) and afterTokens (array)
 *
 * @param {string} text - Original text with punctuation
 * @param {Array<string>} tokens - Tokenized words (without punctuation)
 * @returns {Object} - {beforeFirst: string, afterTokens: Array<{afterTokenIndex, punct}>}
 */
function extractPunctuation(text, tokens) {
  const punctuationMap = {
    beforeFirst: '',
    afterTokens: []
  };

  if (tokens.length === 0) return punctuationMap;

  let searchPos = 0;

  // Check for punctuation before first token (e.g., opening quotes)
  const firstTokenPos = text.indexOf(tokens[0]);
  if (firstTokenPos > 0) {
    const beforeFirst = text.substring(0, firstTokenPos).replace(/\s+/g, '');
    if (beforeFirst) {
      punctuationMap.beforeFirst = beforeFirst;
    }
  }

  tokens.forEach((token, idx) => {
    // Find this token in the text
    const tokenPos = text.indexOf(token, searchPos);
    if (tokenPos === -1) return;

    const tokenEnd = tokenPos + token.length;

    // Check what comes after the token (before next token or end of text)
    const nextTokenPos = idx < tokens.length - 1 ? text.indexOf(tokens[idx + 1], tokenEnd) : text.length;
    const afterToken = text.substring(tokenEnd, nextTokenPos);

    // Extract punctuation (excluding spaces)
    const punct = afterToken.replace(/\s+/g, '');
    if (punct) {
      punctuationMap.afterTokens.push({ afterTokenIndex: idx, punct });
    }

    searchPos = tokenEnd;
  });

  return punctuationMap;
}

/**
 * Build segmented line with alignment data and punctuation
 *
 * @param {string} text - The text to segment
 * @param {Array<string>} tokens - Word tokens
 * @param {string} type - Line type: 'original', 'thought', or 'word'
 * @param {Array} primaryAlignments - Primary alignment groups for this line
 * @param {Array} secondaryAlignments - Secondary alignment groups (for original line only)
 * @param {string} role - 'source' or 'target' - determines which side of alignment to use
 * @returns {HTMLElement} - Span element with segmented words
 */
function buildSegmentedLine(text, tokens, type, primaryAlignments, secondaryAlignments = null, role = 'source') {
  const line = document.createElement('span');
  line.className = `hybrid-${type}-text`;

  // Extract punctuation positions
  const punctuationMap = extractPunctuation(text, tokens);

  // Add punctuation before first token (e.g., opening quotes)
  if (punctuationMap.beforeFirst) {
    line.appendChild(document.createTextNode(punctuationMap.beforeFirst));
  }

  let lastRenderedIdx = -1;

  tokens.forEach((token, idx) => {
    // Skip null tokens (when LLM returns "null" as a word for missing alignments)
    if (token === 'null' && type === 'word') {
      return;
    }

    const segment = document.createElement('span');
    segment.className = 'hybrid-word-segment';
    segment.textContent = token;

    // Debug: Log segments with special characters
    if (/[^\x00-\x7F]/.test(token)) {
      console.log(`Building ${type} segment ${idx}: "${token}" (${token.length} chars, codes: ${[...token].map(c => c.charCodeAt(0)).join(', ')})`);
    }

    // Collect alignment group IDs
    const groupIds = [];

    // Get groups from primary alignments
    if (primaryAlignments && primaryAlignments.length > 0) {
      const primaryGroups = getGroupIdsForWord(idx, primaryAlignments, role);
      groupIds.push(...primaryGroups.map(g => `primary-${g}`));
    }

    // Get groups from secondary alignments (for original line showing word-for-word)
    if (secondaryAlignments && secondaryAlignments.length > 0) {
      const secondaryGroups = getGroupIdsForWord(idx, secondaryAlignments, role);
      groupIds.push(...secondaryGroups.map(g => `secondary-${g}`));
    }

    // Attach data attributes
    segment.setAttribute('data-groups', JSON.stringify(groupIds));
    segment.setAttribute('data-word-index', idx);
    segment.setAttribute('data-line-type', type);

    line.appendChild(segment);

    // Add punctuation after this token if it exists
    const punctEntry = punctuationMap.afterTokens.find(p => p.afterTokenIndex === idx);
    if (punctEntry) {
      line.appendChild(document.createTextNode(punctEntry.punct));
    }

    // Add space between words (but not after last word or if punctuation was added)
    if (idx < tokens.length - 1 && !punctEntry) {
      // Check if there's a next non-null token
      const hasNextToken = tokens.slice(idx + 1).some((t, nextIdx) =>
        !(t === 'null' && type === 'word')
      );
      if (hasNextToken) {
        line.appendChild(document.createTextNode(' '));
      }
    } else if (idx < tokens.length - 1 && punctEntry) {
      // Add space after punctuation (e.g., "word, " not "word,")
      const hasNextToken = tokens.slice(idx + 1).some((t, nextIdx) =>
        !(t === 'null' && type === 'word')
      );
      if (hasNextToken) {
        line.appendChild(document.createTextNode(' '));
      }
    }

    lastRenderedIdx = idx;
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
  const segments = container.querySelectorAll('.hybrid-word-segment');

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

  const segments = container.querySelectorAll('.hybrid-word-segment');

  segments.forEach(seg => {
    const segGroups = JSON.parse(seg.getAttribute('data-groups') || '[]');
    const hasOverlap = groupIds.some(id => segGroups.includes(id));

    if (hasOverlap) {
      seg.classList.add('highlighted');

      // Set color from first matching group
      const matchingGroup = groupIds.find(id => segGroups.includes(id));
      const color = getGroupColor(matchingGroup);
      seg.style.setProperty('--highlight-color', color);
    }
  });
}

/**
 * Clear all highlights
 */
function clearHighlights(container) {
  const segments = container.querySelectorAll('.hybrid-word-segment.highlighted');
  segments.forEach(seg => {
    seg.classList.remove('highlighted');
    seg.style.removeProperty('--highlight-color');
  });
}

/**
 * Get color for alignment group
 *
 * @param {string} groupId - Group ID in format "primary-0" or "secondary-2"
 * @returns {string} - CSS color value
 */
function getGroupColor(groupId) {
  // Extract numeric index from groupId
  const match = groupId.match(/(\d+)$/);
  if (!match) return 'rgba(139, 107, 183, 0.2)'; // default fallback

  const groupIndex = parseInt(match[1], 10);

  // Color palette (matches CSS variables)
  const colors = [
    '#FFE5B4', // Peach
    '#B4E5FF', // Light Blue
    '#C7FFB4', // Light Green
    '#FFB4E5', // Light Pink
    '#E5B4FF', // Light Purple
    '#B4FFE5', // Mint
    '#FFD4B4', // Coral
    '#D4B4FF'  // Lavender
  ];

  return colors[groupIndex % colors.length];
}

/**
 * Untranslate sentence: restore original text
 */
function untranslateSentence(sentenceSpan) {
  const original = sentenceSpan.getAttribute('data-hybrid-original');

  if (original) {
    sentenceSpan.textContent = original;
    sentenceSpan.removeAttribute('data-hybrid-original');
    sentenceSpan.classList.remove('interlinear-translated');
    translatedSentences.delete(sentenceSpan);
  }
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeExtension);
} else {
  initializeExtension();
}
