/**
 * SimAlign Translation Content Script
 * Uses Azure for thought-for-thought, Groq for word-for-word
 * Uses SimAlign API for word alignments on both translations
 */

// Global state
let simalignSourceLanguage = 'Dutch';
let simalignExtensionEnabled = false;

// Store processed elements and translated sentences
const simalignProcessedElements = new Set();
const simalignTranslatedSentences = new Set();

/**
 * Initialize extension on page load
 */
function initializeSimalignExtension() {
  console.log('SimAlign Translator: Extension loaded (inactive)');

  // Prepare elements without activating them
  prepareSimalignElements();

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener(handleSimalignMessage);

  // Load saved language preference
  chrome.storage.sync.get(['sourceLanguage'], (result) => {
    if (result.sourceLanguage) {
      simalignSourceLanguage = result.sourceLanguage.charAt(0).toUpperCase() + result.sourceLanguage.slice(1);
      console.log('SimAlign Translator: Source language set to', simalignSourceLanguage);
    }
  });
}

/**
 * Prepares elements without activating them
 */
function prepareSimalignElements() {
  const textElements = document.querySelectorAll('p');

  textElements.forEach(element => {
    if (element.hasAttribute('data-simalign-processed') || !element.textContent.trim()) {
      return;
    }

    element.setAttribute('data-simalign-processed', 'true');
    wrapSimalignSentences(element);
    simalignProcessedElements.add(element);
  });
}

/**
 * Enables the extension
 */
function enableSimalignExtension() {
  simalignExtensionEnabled = true;
  document.querySelectorAll('.simalign-sentence').forEach(sentence => {
    sentence.classList.add('simalign-active');
  });
  console.log('SimAlign Translator: ENABLED');
}

/**
 * Disables the extension
 */
function disableSimalignExtension() {
  simalignExtensionEnabled = false;
  document.querySelectorAll('.simalign-sentence').forEach(sentence => {
    sentence.classList.remove('simalign-active');
  });
  console.log('SimAlign Translator: DISABLED');
}

/**
 * Handles messages from popup
 */
function handleSimalignMessage(message, sender, sendResponse) {
  if (message.action === 'clearAll') {
    clearAllSimalignTranslations();
    sendResponse({ success: true });
  } else if (message.action === 'toggle') {
    if (simalignExtensionEnabled) {
      disableSimalignExtension();
    } else {
      enableSimalignExtension();
    }
    chrome.storage.local.set({ extensionEnabled: simalignExtensionEnabled });
    sendResponse({ success: true, enabled: simalignExtensionEnabled });
  } else if (message.action === 'getState') {
    sendResponse({ enabled: simalignExtensionEnabled });
  } else if (message.action === 'languageChanged') {
    const language = message.language;
    simalignSourceLanguage = language.charAt(0).toUpperCase() + language.slice(1);
    console.log('SimAlign Translator: Source language changed to', simalignSourceLanguage);
    sendResponse({ success: true });
  }
  return true;
}

/**
 * Clears all translations from the page
 */
function clearAllSimalignTranslations() {
  simalignTranslatedSentences.forEach(sentenceSpan => {
    untranslateSimalignSentence(sentenceSpan);
  });
  simalignTranslatedSentences.clear();
  console.log('SimAlign Translator: All translations cleared');
}

/**
 * Wrap individual sentences in clickable spans
 */
function wrapSimalignSentences(paragraph) {
  const text = paragraph.textContent;

  if (!text || text.trim().length === 0) {
    return;
  }

  const sentenceRegex = /[^.!?]+[.!?]+(?:\s|$)/g;
  const sentences = text.match(sentenceRegex);

  if (!sentences || sentences.length === 0) {
    const span = document.createElement('span');
    span.className = 'simalign-sentence';
    span.textContent = text;
    span.addEventListener('click', handleSimalignSentenceClick);
    paragraph.innerHTML = '';
    paragraph.appendChild(span);
    return;
  }

  paragraph.innerHTML = '';

  sentences.forEach((sentence, index) => {
    const span = document.createElement('span');
    span.className = 'simalign-sentence';
    span.textContent = sentence;
    span.addEventListener('click', handleSimalignSentenceClick);
    paragraph.appendChild(span);

    if (index < sentences.length - 1) {
      paragraph.appendChild(document.createTextNode(' '));
    }
  });
}

/**
 * Handle sentence click: translate and render
 */
async function handleSimalignSentenceClick(event) {
  if (!simalignExtensionEnabled) return;

  const sentenceSpan = event.currentTarget;
  event.stopPropagation();

  // Toggle: if already translated, untranslate
  if (sentenceSpan.classList.contains('simalign-translated')) {
    untranslateSimalignSentence(sentenceSpan);
    return;
  }

  const sentenceText = sentenceSpan.textContent.trim();

  if (!sentenceText || sentenceText.length < 5) {
    console.log('SimAlign Translator: Text too short to translate');
    return;
  }

  sentenceSpan.classList.add('simalign-loading');
  const originalText = sentenceSpan.textContent;

  try {
    console.log('SimAlign Translator: Translating:', sentenceText);

    // Call simalign translation service
    const result = await translateWithSimAlign(sentenceText, simalignSourceLanguage, 'English');

    console.log('SimAlign Translator: Translation result:', result);

    if (result.errors && result.errors.length > 0) {
      console.warn('Translation errors:', result.errors);
    }

    // Render based on available translations
    if (result.thoughtForThought && result.wordForWord) {
      renderSimalignHybridTranslation(sentenceSpan, result, originalText);
    } else if (result.thoughtForThought) {
      renderSimalignThoughtOnly(sentenceSpan, result, originalText);
    } else if (result.wordForWord) {
      renderSimalignWordOnly(sentenceSpan, result, originalText);
    } else {
      throw new Error('No translations available');
    }

    sentenceSpan.classList.add('simalign-translated');
    simalignTranslatedSentences.add(sentenceSpan);

  } catch (error) {
    console.error('SimAlign Translator: Translation error:', error);

    const errorSpan = document.createElement('span');
    errorSpan.className = 'simalign-error-message';
    errorSpan.textContent = 'Translation failed: ' + error.message;

    sentenceSpan.innerHTML = originalText;
    sentenceSpan.appendChild(document.createElement('br'));
    sentenceSpan.appendChild(errorSpan);
  } finally {
    sentenceSpan.classList.remove('simalign-loading');
  }
}

/**
 * Render full hybrid translation with both thought-for-thought and word-for-word
 */
function renderSimalignHybridTranslation(sentenceSpan, result, originalText) {
  sentenceSpan.setAttribute('data-simalign-original', originalText);

  const sourceTokens = tokenize(originalText);
  const thoughtTokens = tokenize(result.thoughtForThought.translated);
  const wordTokens = tokenize(result.wordForWord.wordForWord);

  // Use simalign alignments
  const thoughtAlignments = result.thoughtAlignments || [];
  const wordAlignments = result.wordAlignments || [];

  // Build three segmented lines
  const container = document.createElement('span');
  container.className = 'simalign-translation-inline';

  // Original line (with both alignment sets)
  const originalLine = buildSimalignSegmentedLine(
    originalText,
    sourceTokens,
    'original',
    thoughtAlignments,
    wordAlignments,
    'source'
  );

  // Thought-for-thought line
  const thoughtLine = buildSimalignSegmentedLine(
    result.thoughtForThought.translated,
    thoughtTokens,
    'thought',
    thoughtAlignments,
    null,
    'target'
  );

  // Word-for-word line
  const wordLine = buildSimalignSegmentedLine(
    result.wordForWord.wordForWord,
    wordTokens,
    'word',
    null,
    wordAlignments,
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
  addSimalignHoverListeners(container);

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Render thought-for-thought only
 */
function renderSimalignThoughtOnly(sentenceSpan, result, originalText) {
  sentenceSpan.setAttribute('data-simalign-original', originalText);

  const container = document.createElement('span');
  container.className = 'simalign-translation-inline';

  const originalSpan = document.createElement('span');
  originalSpan.className = 'simalign-original-text';
  originalSpan.textContent = originalText;

  const thoughtSpan = document.createElement('span');
  thoughtSpan.className = 'simalign-thought-text';
  thoughtSpan.textContent = result.thoughtForThought.translated;

  container.appendChild(originalSpan);
  container.appendChild(document.createElement('br'));
  container.appendChild(thoughtSpan);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Render word-for-word only
 */
function renderSimalignWordOnly(sentenceSpan, result, originalText) {
  sentenceSpan.setAttribute('data-simalign-original', originalText);

  const container = document.createElement('span');
  container.className = 'simalign-translation-inline';

  const originalSpan = document.createElement('span');
  originalSpan.className = 'simalign-original-text';
  originalSpan.textContent = originalText;

  const wordSpan = document.createElement('span');
  wordSpan.className = 'simalign-word-text';
  wordSpan.textContent = result.wordForWord.wordForWord;

  container.appendChild(originalSpan);
  container.appendChild(document.createElement('br'));
  container.appendChild(wordSpan);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Extract punctuation positions from text
 */
function extractSimalignPunctuation(text, tokens) {
  const punctuationMap = {
    beforeFirst: '',
    afterTokens: []
  };

  if (tokens.length === 0) return punctuationMap;

  let searchPos = 0;

  const firstTokenPos = text.indexOf(tokens[0]);
  if (firstTokenPos > 0) {
    const beforeFirst = text.substring(0, firstTokenPos).replace(/\s+/g, '');
    if (beforeFirst) {
      punctuationMap.beforeFirst = beforeFirst;
    }
  }

  tokens.forEach((token, idx) => {
    const tokenPos = text.indexOf(token, searchPos);
    if (tokenPos === -1) return;

    const tokenEnd = tokenPos + token.length;
    const nextTokenPos = idx < tokens.length - 1 ? text.indexOf(tokens[idx + 1], tokenEnd) : text.length;
    const afterToken = text.substring(tokenEnd, nextTokenPos);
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
 */
function buildSimalignSegmentedLine(text, tokens, type, primaryAlignments, secondaryAlignments = null, role = 'source') {
  const line = document.createElement('span');
  line.className = `simalign-${type}-text`;

  const punctuationMap = extractSimalignPunctuation(text, tokens);

  if (punctuationMap.beforeFirst) {
    line.appendChild(document.createTextNode(punctuationMap.beforeFirst));
  }

  tokens.forEach((token, idx) => {
    if (token === 'null' && type === 'word') {
      return;
    }

    const segment = document.createElement('span');
    segment.className = 'simalign-word-segment';
    segment.textContent = token;

    const groupIds = [];

    if (primaryAlignments && primaryAlignments.length > 0) {
      const primaryGroups = getSimalignGroupIdsForWord(idx, primaryAlignments, role);
      groupIds.push(...primaryGroups.map(g => `primary-${g}`));
    }

    if (secondaryAlignments && secondaryAlignments.length > 0) {
      const secondaryGroups = getSimalignGroupIdsForWord(idx, secondaryAlignments, role);
      groupIds.push(...secondaryGroups.map(g => `secondary-${g}`));
    }

    segment.setAttribute('data-groups', JSON.stringify(groupIds));
    segment.setAttribute('data-word-index', idx);
    segment.setAttribute('data-line-type', type);

    line.appendChild(segment);

    const punctEntry = punctuationMap.afterTokens.find(p => p.afterTokenIndex === idx);
    if (punctEntry) {
      line.appendChild(document.createTextNode(punctEntry.punct));
    }

    if (idx < tokens.length - 1 && !punctEntry) {
      const hasNextToken = tokens.slice(idx + 1).some((t) => !(t === 'null' && type === 'word'));
      if (hasNextToken) {
        line.appendChild(document.createTextNode(' '));
      }
    } else if (idx < tokens.length - 1 && punctEntry) {
      const hasNextToken = tokens.slice(idx + 1).some((t) => !(t === 'null' && type === 'word'));
      if (hasNextToken) {
        line.appendChild(document.createTextNode(' '));
      }
    }
  });

  return line;
}

/**
 * Get alignment group IDs for a specific word index
 */
function getSimalignGroupIdsForWord(wordIdx, alignments, role) {
  const groupIds = [];

  alignments.forEach((group, groupIdx) => {
    if (!group) return;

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
function addSimalignHoverListeners(container) {
  const segments = container.querySelectorAll('.simalign-word-segment');

  segments.forEach(segment => {
    segment.addEventListener('mouseenter', (e) => {
      const groups = JSON.parse(e.target.getAttribute('data-groups') || '[]');
      highlightSimalignSegments(container, groups);
    });

    segment.addEventListener('mouseleave', () => {
      clearSimalignHighlights(container);
    });
  });
}

/**
 * Highlight all segments that share alignment groups
 */
function highlightSimalignSegments(container, groupIds) {
  if (!groupIds || groupIds.length === 0) return;

  const segments = container.querySelectorAll('.simalign-word-segment');

  segments.forEach(seg => {
    const segGroups = JSON.parse(seg.getAttribute('data-groups') || '[]');
    const hasOverlap = groupIds.some(id => segGroups.includes(id));

    if (hasOverlap) {
      seg.classList.add('highlighted');

      const matchingGroup = groupIds.find(id => segGroups.includes(id));
      const color = getSimalignGroupColor(matchingGroup);
      seg.style.setProperty('--highlight-color', color);
    }
  });
}

/**
 * Clear all highlights
 */
function clearSimalignHighlights(container) {
  const segments = container.querySelectorAll('.simalign-word-segment.highlighted');
  segments.forEach(seg => {
    seg.classList.remove('highlighted');
    seg.style.removeProperty('--highlight-color');
  });
}

/**
 * Get color for alignment group
 */
function getSimalignGroupColor(groupId) {
  const match = groupId.match(/(\d+)$/);
  if (!match) return 'rgba(139, 107, 183, 0.2)';

  const groupIndex = parseInt(match[1], 10);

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
function untranslateSimalignSentence(sentenceSpan) {
  const original = sentenceSpan.getAttribute('data-simalign-original');

  if (original) {
    sentenceSpan.textContent = original;
    sentenceSpan.removeAttribute('data-simalign-original');
    sentenceSpan.classList.remove('simalign-translated');
    simalignTranslatedSentences.delete(sentenceSpan);
  }
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeSimalignExtension);
} else {
  initializeSimalignExtension();
}
