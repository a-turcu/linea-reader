/**
 * SimAlign Translation Content Script
 * Uses Azure for thought-for-thought, Groq for word-for-word
 * Uses SimAlign API for word alignments on both translations
 */

// Global state
let simalignSourceLanguage = 'Dutch';
let simalignExtensionEnabled = false;

// Store original HTML for elements before sentence wrapping
const simalignOriginalHTML = new WeakMap();
// Store translated sentence spans
const simalignTranslatedSentences = new Set();
// Track processed elements
const simalignProcessedElements = new Set();
// Global link popup element
let simalignLinkPopup = null;
// Track current hovered link for popup
let simalignCurrentHoveredLink = null;

/**
 * Initialize extension on page load
 */
function initializeSimalignExtension() {
  console.log('SimAlign Translator: Extension loaded (inactive)');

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
 * Get text container selectors - simplified to paragraphs and headers only
 */
function getTextContainerSelector() {
  return 'p, h1, h2, h3, h4, h5, h6';
}

/**
 * Check if element has significant child block elements
 */
function hasSignificantChildBlocks(element) {
  const blockTags = ['P', 'DIV', 'ARTICLE', 'SECTION', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE'];
  for (const child of element.children) {
    if (blockTags.includes(child.tagName)) {
      return true;
    }
  }
  return false;
}

/**
 * Enables the extension - wrap sentences and activate
 */
function enableSimalignExtension() {
  simalignExtensionEnabled = true;
  document.body.classList.add('simalign-extension-active');

  // Process paragraphs and headers only
  const textElements = document.querySelectorAll(getTextContainerSelector());

  textElements.forEach(element => {
    if (simalignProcessedElements.has(element)) return;
    if (!element.textContent.trim()) return;
    if (element.textContent.trim().length < 5) return;
    if (hasSignificantChildBlocks(element)) return;

    // Store original HTML before modifying
    simalignOriginalHTML.set(element, element.innerHTML);

    // Wrap sentences
    wrapSentencesInElement(element);
    simalignProcessedElements.add(element);
  });

  console.log('SimAlign Translator: ENABLED');
}

/**
 * Disables the extension - restore original HTML
 */
function disableSimalignExtension() {
  simalignExtensionEnabled = false;
  document.body.classList.remove('simalign-extension-active');

  // Restore all processed elements to original HTML
  simalignProcessedElements.forEach(element => {
    const originalHTML = simalignOriginalHTML.get(element);
    if (originalHTML !== undefined) {
      element.innerHTML = originalHTML;
    }
  });

  simalignProcessedElements.clear();
  simalignTranslatedSentences.clear();
  hideLinkPopup();

  console.log('SimAlign Translator: DISABLED');
}

/**
 * Wrap sentences in an element with clickable spans
 */
function wrapSentencesInElement(element) {
  const text = element.textContent;

  // Find sentence boundaries - split on .!? followed by whitespace and capital letter
  // This avoids splitting on periods inside parentheses like (red.) or abbreviations
  const sentences = [];

  // Pattern: sentence-ending punctuation followed by whitespace and uppercase letter
  // Uses positive lookahead to not consume the capital letter
  // Allows optional opening quotes/punctuation before the capital letter
  const splitPoints = [];
  const splitRegex = /[.!?]+\s+(?=["'"'\u201C\u201D(]*[A-Z\u00C0-\u00DC])/g;
  let splitMatch;

  while ((splitMatch = splitRegex.exec(text)) !== null) {
    splitPoints.push(splitMatch.index + splitMatch[0].length);
  }

  // Build sentences from split points
  let lastEnd = 0;
  splitPoints.forEach(point => {
    const sentenceText = text.substring(lastEnd, point).trim();
    if (sentenceText) {
      sentences.push({
        text: text.substring(lastEnd, point),
        start: lastEnd,
        end: point
      });
    }
    lastEnd = point;
  });

  // Add remaining text as final sentence
  if (lastEnd < text.length) {
    const remaining = text.substring(lastEnd);
    if (remaining.trim()) {
      sentences.push({
        text: remaining,
        start: lastEnd,
        end: text.length
      });
    }
  }

  if (sentences.length === 0) {
    sentences.push({ text: text, start: 0, end: text.length });
  }

  // If only one sentence, wrap the entire element content
  if (sentences.length === 1) {
    const wrapper = document.createElement('span');
    wrapper.className = 'simalign-sentence';
    const sentenceContent = extractContentForRange(element, 0, text.length);
    wrapper.innerHTML = sentenceContent;
    setupSentenceListeners(wrapper);
    element.innerHTML = '';
    element.appendChild(wrapper);
    return;
  }

  // Multiple sentences
  const fragment = document.createDocumentFragment();

  sentences.forEach((sentence, idx) => {
    const wrapper = document.createElement('span');
    wrapper.className = 'simalign-sentence';

    const sentenceContent = extractContentForRange(element, sentence.start, sentence.end);
    wrapper.innerHTML = sentenceContent;

    setupSentenceListeners(wrapper);
    fragment.appendChild(wrapper);

    if (idx < sentences.length - 1) {
      const spaceMatch = text.substring(sentence.end).match(/^\s+/);
      if (spaceMatch) {
        fragment.appendChild(document.createTextNode(spaceMatch[0]));
      }
    }
  });

  element.innerHTML = '';
  element.appendChild(fragment);
}

/**
 * Extract text content for a range, converting links to marked spans
 * Links become <span class="simalign-link-word" data-href="...">text</span>
 */
function extractContentForRange(element, start, end) {
  const result = [];
  let currentPos = 0;

  function walkNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const nodeText = node.textContent;
      const nodeStart = currentPos;
      const nodeEnd = currentPos + nodeText.length;

      if (nodeEnd > start && nodeStart < end) {
        const overlapStart = Math.max(0, start - nodeStart);
        const overlapEnd = Math.min(nodeText.length, end - nodeStart);
        result.push(escapeHtml(nodeText.substring(overlapStart, overlapEnd)));
      }

      currentPos = nodeEnd;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const savedResultLength = result.length;

      for (const child of node.childNodes) {
        walkNode(child);
      }

      // If this is a link and we extracted content from it, wrap in a marked span
      if (node.tagName === 'A' && result.length > savedResultLength) {
        const href = node.href || node.getAttribute('href') || '';
        const extractedContent = result.splice(savedResultLength).join('');
        result.push(`<span class="simalign-link-word" data-href="${escapeHtml(href)}">${extractedContent}</span>`);
      }
    }
  }

  for (const child of element.childNodes) {
    walkNode(child);
  }

  return result.join('');
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Setup all listeners for a sentence span
 */
function setupSentenceListeners(sentenceSpan) {
  // Click handler - translate on click
  sentenceSpan.addEventListener('click', handleSentenceClick);

  // Hover handlers for link popup (on .simalign-link-word elements)
  sentenceSpan.addEventListener('mouseover', (e) => {
    if (!simalignExtensionEnabled) return;
    // Don't show popup on translated sentences
    if (sentenceSpan.classList.contains('simalign-translated')) return;

    const linkWord = e.target.closest('.simalign-link-word');
    if (linkWord && sentenceSpan.contains(linkWord)) {
      const href = linkWord.getAttribute('data-href');
      if (href) {
        simalignCurrentHoveredLink = linkWord;
        showLinkPopup(linkWord, href);
      }
    }
  });

  sentenceSpan.addEventListener('mouseout', (e) => {
    const linkWord = e.target.closest('.simalign-link-word');
    if (linkWord) {
      setTimeout(() => {
        if (simalignLinkPopup &&
            !simalignLinkPopup.matches(':hover') &&
            simalignCurrentHoveredLink === linkWord) {
          hideLinkPopup();
          simalignCurrentHoveredLink = null;
        }
      }, 300);
    }
  });
}

/**
 * Handle sentence click - translate or toggle
 */
async function handleSentenceClick(event) {
  if (!simalignExtensionEnabled) return;

  const sentenceSpan = event.currentTarget;

  // Prevent event bubbling
  event.preventDefault();
  event.stopPropagation();

  // Toggle: if already translated, untranslate
  if (sentenceSpan.classList.contains('simalign-translated')) {
    untranslateSentence(sentenceSpan);
    return;
  }

  const sentenceText = sentenceSpan.textContent.trim();

  if (!sentenceText || sentenceText.length < 5) {
    console.log('SimAlign Translator: Text too short to translate');
    return;
  }

  // Hide link popup when translating
  hideLinkPopup();

  // Store original HTML before translation
  sentenceSpan.setAttribute('data-original-html', sentenceSpan.innerHTML);
  sentenceSpan.classList.add('simalign-loading');

  try {
    console.log('SimAlign Translator: Translating:', sentenceText);

    const result = await translateWithSimAlign(sentenceText, simalignSourceLanguage, 'English');

    console.log('SimAlign Translator: Translation result:', result);

    if (result.errors && result.errors.length > 0) {
      console.warn('Translation errors:', result.errors);
    }

    // Render translation
    if (result.thoughtForThought && result.wordForWord) {
      renderHybridTranslation(sentenceSpan, result);
    } else if (result.thoughtForThought) {
      renderThoughtOnly(sentenceSpan, result);
    } else if (result.wordForWord) {
      renderWordOnly(sentenceSpan, result);
    } else {
      throw new Error('No translations available');
    }

    sentenceSpan.classList.add('simalign-translated');
    simalignTranslatedSentences.add(sentenceSpan);

  } catch (error) {
    console.error('SimAlign Translator: Translation error:', error);

    const originalHTML = sentenceSpan.getAttribute('data-original-html');
    sentenceSpan.innerHTML = originalHTML;

    const errorSpan = document.createElement('span');
    errorSpan.className = 'simalign-error-message';
    errorSpan.textContent = ' [Translation failed]';
    sentenceSpan.appendChild(errorSpan);
  } finally {
    sentenceSpan.classList.remove('simalign-loading');
  }
}

/**
 * Untranslate a sentence - restore original HTML
 */
function untranslateSentence(sentenceSpan) {
  const originalHTML = sentenceSpan.getAttribute('data-original-html');
  if (originalHTML) {
    sentenceSpan.innerHTML = originalHTML;
    sentenceSpan.classList.remove('simalign-translated');
    sentenceSpan.removeAttribute('data-original-html');
    simalignTranslatedSentences.delete(sentenceSpan);
  }
}

/**
 * Render hybrid translation
 */
function renderHybridTranslation(sentenceSpan, result) {
  const originalHTML = sentenceSpan.getAttribute('data-original-html');
  const originalText = sentenceSpan.textContent.trim();

  const sourceTokens = tokenize(originalText);
  const thoughtTokens = tokenize(result.thoughtForThought.translated);
  const wordTokens = tokenize(result.wordForWord.wordForWord);

  const thoughtAlignments = result.thoughtAlignments || [];
  const wordAlignments = result.wordAlignments || [];

  const container = document.createElement('span');
  container.className = 'simalign-translation-container';

  // Original line - segmented for alignment (source role, both alignment sets)
  const originalLine = buildSegmentedLineWithDualAlignments(
    originalText,
    sourceTokens,
    'original',
    thoughtAlignments,
    wordAlignments,
    'source'
  );

  // Thought-for-thought line
  const thoughtLine = buildSegmentedLine(
    result.thoughtForThought.translated,
    thoughtTokens,
    'thought',
    thoughtAlignments,
    'target'
  );

  // Word-for-word line
  const wordLine = buildSegmentedLine(
    result.wordForWord.wordForWord,
    wordTokens,
    'word',
    wordAlignments,
    'target'
  );

  container.appendChild(originalLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(thoughtLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(wordLine);
  container.appendChild(document.createElement('br'));

  // Add hover listeners for word alignment highlighting
  addAlignmentHoverListeners(container);

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Render thought-for-thought only
 */
function renderThoughtOnly(sentenceSpan, result) {
  const originalHTML = sentenceSpan.getAttribute('data-original-html');

  const container = document.createElement('span');
  container.className = 'simalign-translation-container';

  const originalLine = document.createElement('span');
  originalLine.className = 'simalign-original-line';
  originalLine.innerHTML = originalHTML;

  const thoughtLine = document.createElement('span');
  thoughtLine.className = 'simalign-thought-line';
  thoughtLine.textContent = result.thoughtForThought.translated;

  container.appendChild(originalLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(thoughtLine);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Render word-for-word only
 */
function renderWordOnly(sentenceSpan, result) {
  const originalHTML = sentenceSpan.getAttribute('data-original-html');

  const container = document.createElement('span');
  container.className = 'simalign-translation-container';

  const originalLine = document.createElement('span');
  originalLine.className = 'simalign-original-line';
  originalLine.innerHTML = originalHTML;

  const wordLine = document.createElement('span');
  wordLine.className = 'simalign-word-line';
  wordLine.textContent = result.wordForWord.wordForWord;

  container.appendChild(originalLine);
  container.appendChild(document.createElement('br'));
  container.appendChild(wordLine);
  container.appendChild(document.createElement('br'));

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Build segmented line for original text with dual alignments (thought + word)
 */
function buildSegmentedLineWithDualAlignments(text, tokens, type, thoughtAlignments, wordAlignments, role) {
  const line = document.createElement('span');
  line.className = `simalign-${type}-line`;

  const punctuationMap = extractPunctuation(text, tokens);

  if (punctuationMap.beforeFirst) {
    line.appendChild(document.createTextNode(punctuationMap.beforeFirst));
  }

  tokens.forEach((token, idx) => {
    const segment = document.createElement('span');
    segment.className = 'simalign-word-segment';
    segment.textContent = token;

    // Store alignment group IDs for BOTH thought and word alignments
    const groupIds = [];

    if (thoughtAlignments && thoughtAlignments.length > 0) {
      const groups = getGroupIdsForWord(idx, thoughtAlignments, role);
      groupIds.push(...groups.map(g => `thought-${g}`));
    }

    if (wordAlignments && wordAlignments.length > 0) {
      const groups = getGroupIdsForWord(idx, wordAlignments, role);
      groupIds.push(...groups.map(g => `word-${g}`));
    }

    segment.setAttribute('data-groups', JSON.stringify(groupIds));
    segment.setAttribute('data-word-index', idx.toString());
    segment.setAttribute('data-line-type', type);

    line.appendChild(segment);

    const punctEntry = punctuationMap.afterTokens.find(p => p.afterTokenIndex === idx);
    if (punctEntry) {
      line.appendChild(document.createTextNode(punctEntry.punct));
    }

    if (idx < tokens.length - 1) {
      line.appendChild(document.createTextNode(' '));
    }
  });

  return line;
}

/**
 * Build segmented line for translations with alignment data
 */
function buildSegmentedLine(text, tokens, type, alignments, role) {
  const line = document.createElement('span');
  line.className = `simalign-${type}-line`;

  const punctuationMap = extractPunctuation(text, tokens);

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

    // Store alignment group IDs
    const groupIds = [];
    if (alignments && alignments.length > 0) {
      const groups = getGroupIdsForWord(idx, alignments, role);
      groupIds.push(...groups.map(g => `${type}-${g}`));
    }

    segment.setAttribute('data-groups', JSON.stringify(groupIds));
    segment.setAttribute('data-word-index', idx.toString());
    segment.setAttribute('data-line-type', type);

    line.appendChild(segment);

    const punctEntry = punctuationMap.afterTokens.find(p => p.afterTokenIndex === idx);
    if (punctEntry) {
      line.appendChild(document.createTextNode(punctEntry.punct));
    }

    if (idx < tokens.length - 1) {
      const hasNextToken = tokens.slice(idx + 1).some((t) => !(t === 'null' && type === 'word'));
      if (hasNextToken) {
        line.appendChild(document.createTextNode(' '));
      }
    }
  });

  return line;
}

/**
 * Extract punctuation from text
 */
function extractPunctuation(text, tokens) {
  const punctuationMap = { beforeFirst: '', afterTokens: [] };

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
 * Get group IDs for a word based on alignments
 */
function getGroupIdsForWord(wordIdx, alignments, role) {
  const groupIds = [];
  const seenGroupIds = new Set();

  alignments.forEach((group) => {
    if (!group) return;

    const wordsToCheck = role === 'source' ? group.sourceWords : group.targetWords;

    if (wordsToCheck && wordsToCheck.includes(wordIdx)) {
      const gid = group.groupId !== undefined ? group.groupId : 0;
      if (!seenGroupIds.has(gid)) {
        seenGroupIds.add(gid);
        groupIds.push(gid);
      }
    }
  });

  return groupIds;
}

/**
 * Add hover listeners for alignment highlighting
 */
function addAlignmentHoverListeners(container) {
  const segments = container.querySelectorAll('.simalign-word-segment');

  segments.forEach(segment => {
    segment.addEventListener('mouseenter', function(e) {
      e.stopPropagation();
      const groups = JSON.parse(this.getAttribute('data-groups') || '[]');
      if (groups.length > 0) {
        highlightAlignedSegments(container, groups);
      }
    });

    segment.addEventListener('mouseleave', function(e) {
      e.stopPropagation();
      clearAlignmentHighlights(container);
    });
  });
}

/**
 * Highlight segments that share alignment groups
 */
function highlightAlignedSegments(container, groupIds) {
  if (!groupIds || groupIds.length === 0) return;

  const segments = container.querySelectorAll('.simalign-word-segment');

  segments.forEach(seg => {
    const segGroups = JSON.parse(seg.getAttribute('data-groups') || '[]');
    const hasOverlap = groupIds.some(id => segGroups.includes(id));

    if (hasOverlap) {
      seg.classList.add('simalign-highlighted');
    }
  });
}

/**
 * Clear all alignment highlights
 */
function clearAlignmentHighlights(container) {
  const segments = container.querySelectorAll('.simalign-word-segment.simalign-highlighted');
  segments.forEach(seg => {
    seg.classList.remove('simalign-highlighted');
  });
}

/**
 * Handles messages from popup
 */
function handleSimalignMessage(message, sender, sendResponse) {
  if (message.action === 'clearAll') {
    clearAllTranslations();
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
 * Clear all translations
 */
function clearAllTranslations() {
  simalignTranslatedSentences.forEach(sentenceSpan => {
    untranslateSentence(sentenceSpan);
  });
  simalignTranslatedSentences.clear();
  console.log('SimAlign Translator: All translations cleared');
}

/**
 * Create link popup
 */
function ensureLinkPopupExists() {
  if (simalignLinkPopup) return;

  simalignLinkPopup = document.createElement('div');
  simalignLinkPopup.className = 'simalign-link-popup';
  simalignLinkPopup.innerHTML = `
    <a class="simalign-link-popup-url" href="#" target="_blank" rel="noopener noreferrer">
      <span class="simalign-link-popup-icon">🔗</span>
      <span class="simalign-link-popup-text">Open link</span>
    </a>
  `;
  document.body.appendChild(simalignLinkPopup);

  // Keep popup visible when hovering
  simalignLinkPopup.addEventListener('mouseenter', () => {
    simalignLinkPopup.classList.add('simalign-link-popup-visible');
  });

  simalignLinkPopup.addEventListener('mouseleave', () => {
    hideLinkPopup();
    simalignCurrentHoveredLink = null;
  });

  // Prevent clicks from bubbling
  simalignLinkPopup.addEventListener('click', (e) => {
    e.stopPropagation();
  });
}

/**
 * Show link popup at lower right of the link element
 */
function showLinkPopup(element, href) {
  ensureLinkPopupExists();

  const link = simalignLinkPopup.querySelector('.simalign-link-popup-url');
  link.href = href;

  // Always show "Open link" text
  simalignLinkPopup.querySelector('.simalign-link-popup-text').textContent = 'Open link';

  const rect = element.getBoundingClientRect();
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

  // Position popup just below the link, aligned to its start
  simalignLinkPopup.style.top = (rect.bottom + scrollTop + 2) + 'px';
  simalignLinkPopup.style.left = (rect.left + scrollLeft) + 'px';

  simalignLinkPopup.classList.add('simalign-link-popup-visible');
}

/**
 * Hide link popup
 */
function hideLinkPopup() {
  if (simalignLinkPopup) {
    simalignLinkPopup.classList.remove('simalign-link-popup-visible');
  }
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeSimalignExtension);
} else {
  initializeSimalignExtension();
}
