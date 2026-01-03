/**
 * SimAlign Translation Content Script
 * Uses Azure for thought-for-thought, Groq for word-for-word
 * Uses SimAlign API for word alignments on both translations
 */

// Global state
let simalignSourceLanguage = 'Dutch';
let simalignExtensionEnabled = false;
let simalignGlobalTranslationType = 'azure'; // Global translation type (default)
let simalignOverlayElement = null; // Reference to injected overlay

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
// Global cursor tooltip element
let simalignCursorTooltip = null;
// Tooltip auto-hide timer
let simalignTooltipTimer = null;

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

  // Load saved translation type preference (but don't auto-enable extension)
  chrome.storage.local.get(['currentTranslationType'], (result) => {
    simalignGlobalTranslationType = result.currentTranslationType || 'azure';
    console.log('SimAlign Translator: Translation type set to', simalignGlobalTranslationType);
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

  // Context menu handler - prevent default on translated sentences and allow untranslating
  sentenceSpan.addEventListener('contextmenu', (e) => {
    if (!simalignExtensionEnabled) return;
    if (sentenceSpan.classList.contains('simalign-translated')) {
      e.preventDefault();
      e.stopPropagation();
      untranslateSentence(sentenceSpan);
    }
  });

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

  // Cursor tooltip handlers for translated sentences
  sentenceSpan.addEventListener('mouseenter', (e) => {
    if (!simalignExtensionEnabled) return;
    if (!sentenceSpan.classList.contains('simalign-translated')) return;

    // Check what's actually under the cursor (pointer-events:none passes through)
    const elementUnderCursor = document.elementFromPoint(e.clientX, e.clientY);
    if (isOverTranslation(elementUnderCursor)) return;

    const viewMode = sentenceSpan.getAttribute('data-view-mode');
    if (viewMode === 'simple') {
      showCursorTooltip('+word');
    } else if (viewMode === 'aligned') {
      showCursorTooltip('-word');
    }
  });

  sentenceSpan.addEventListener('mousemove', (e) => {
    if (!simalignExtensionEnabled) return;
    if (!sentenceSpan.classList.contains('simalign-translated')) return;

    // Check what's actually under the cursor
    const elementUnderCursor = document.elementFromPoint(e.clientX, e.clientY);
    if (isOverTranslation(elementUnderCursor)) {
      hideCursorTooltip();
      return;
    }

    // Show tooltip if not already visible
    const viewMode = sentenceSpan.getAttribute('data-view-mode');
    if (viewMode === 'simple') {
      showCursorTooltip('+word');
    } else if (viewMode === 'aligned') {
      showCursorTooltip('-word');
    }

    updateCursorTooltipPosition(e.clientX, e.clientY);
  });

  sentenceSpan.addEventListener('mouseleave', (e) => {
    if (!simalignExtensionEnabled) return;
    hideCursorTooltip();
  });
}

/**
 * Handle sentence click - state machine for two-stage translation
 */
async function handleSentenceClick(event) {
  if (!simalignExtensionEnabled) return;

  const sentenceSpan = event.currentTarget;

  // Only respond to clicks on original text, not translations
  // Note: pointer-events:none on translations means clicks pass through,
  // but we check event.target to see what was actually clicked
  if (sentenceSpan.classList.contains('simalign-translated')) {
    // For translated sentences, check if click target is a translation element
    // Use elementFromPoint to check what's actually under the click
    const clickedElement = document.elementFromPoint(event.clientX, event.clientY);
    if (isOverTranslation(clickedElement)) {
      return; // Don't handle clicks on translation elements
    }
  }

  // Prevent event bubbling
  event.preventDefault();
  event.stopPropagation();

  // Hide cursor tooltip during click
  hideCursorTooltip();

  // Prevent rapid clicking
  if (sentenceSpan.classList.contains('simalign-loading')) {
    return;
  }

  // Get current view mode
  const currentViewMode = sentenceSpan.viewMode || null;

  // State machine for view transitions
  if (currentViewMode === null || currentViewMode === undefined) {
    // First click: null → simple
    await handleFirstClick(sentenceSpan);
  } else if (currentViewMode === 'simple') {
    // Second click: simple → aligned
    handleSecondClick(sentenceSpan);
  } else if (currentViewMode === 'aligned') {
    // Third+ click: aligned → simple (toggle back to hide word-for-word)
    toggleToSimpleView(sentenceSpan);
  }
}

/**
 * Cycle between translation types (Azure <-> Groq)
 * Now cycles ALL sentences globally
 */
function cycleTranslationType(sentenceSpan) {
  // Clicking any translated sentence now cycles ALL sentences globally
  cycleAllTranslations();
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

    // Clean up new properties
    delete sentenceSpan.viewMode;
    delete sentenceSpan.translationData;

    simalignTranslatedSentences.delete(sentenceSpan);
  }
}

/**
 * Render original text with aligned view formatting (word containers, underlines) but no subtitles
 * @param {HTMLElement} sentenceSpan - The sentence span element
 * @param {string[]} sourceTokens - Source language tokens
 * @param {Object} azureData - Azure translation data with targetTokens and alignmentGroups
 * @returns {HTMLElement} - Container with formatted original text
 */
function renderOriginalWithAlignedFormatting(sentenceSpan, sourceTokens, azureData) {
  const { alignmentGroups } = azureData;

  const container = document.createElement('span');
  container.className = 'simalign-translation-container';

  // Reconstruct original text from source tokens for punctuation extraction
  const originalText = sentenceSpan.translationData ? sentenceSpan.translationData.original : sourceTokens.join(' ');
  const punctMap = extractPunctuation(originalText, sourceTokens);

  if (punctMap.beforeFirst) {
    container.appendChild(document.createTextNode(punctMap.beforeFirst));
  }

  let i = 0;
  while (i < sourceTokens.length) {
    const group = alignmentGroups[i];

    // Check if we have a consecutive group starting at i
    let isConsecutiveGroupStart = false;
    if (group && group.sourceWords && group.sourceWords.length > 1) {
       const indices = group.sourceWords;
       if (checkConsecutive(indices) && indices[0] === i) {
           isConsecutiveGroupStart = true;
       }
    }

    if (isConsecutiveGroupStart) {
        // RENDER CONSECUTIVE GROUP
        const indices = group.sourceWords;
        const groupContainer = document.createElement('span');
        groupContainer.className = 'simalign-group-container-simple';

        // Wrapper for words to keep them horizontal
        const wordsWrapper = document.createElement('span');
        wordsWrapper.className = 'simalign-group-words-wrapper';

        // Add words and punctuation
        indices.forEach((idx, groupIdx) => {
           const wordSpan = document.createElement('span');
           wordSpan.textContent = sourceTokens[idx];
           wordSpan.className = 'simalign-original-word';
           wordSpan.setAttribute('data-source-idx', idx);

           // Add hover handlers for thought translation alignment
           addSourceWordHoverHandlers(wordSpan, idx);

           wordsWrapper.appendChild(wordSpan);

           const p = punctMap.afterTokens.find(p => p.afterTokenIndex === idx);
           if (p) {
               wordsWrapper.appendChild(document.createTextNode(p.punct));
           }

           if (groupIdx < indices.length - 1) {
               wordsWrapper.appendChild(document.createTextNode(' '));
           }
        });

        groupContainer.appendChild(wordsWrapper);
        container.appendChild(groupContainer);

        // Advance i to end of group
        i = indices[indices.length - 1] + 1;

    } else {
        // RENDER INDIVIDUAL WORD (or part of non-consecutive group)
        const wordContainer = document.createElement('span');
        wordContainer.className = 'simalign-word-container-simple';

        const wordSpan = document.createElement('span');
        wordSpan.textContent = sourceTokens[i];
        wordSpan.className = 'simalign-original-word';
        wordSpan.setAttribute('data-source-idx', i);

        // Add hover handlers for thought translation alignment
        addSourceWordHoverHandlers(wordSpan, i);

        if (group) {
            // Word has alignment - wrap in underline wrapper for visual clarity
            const wordWrapper = document.createElement('span');
            wordWrapper.className = 'simalign-group-words-wrapper';
            wordWrapper.appendChild(wordSpan);
            wordContainer.appendChild(wordWrapper);
        } else {
            // No alignment - just add word without wrapper
            wordContainer.appendChild(wordSpan);
        }

        container.appendChild(wordContainer);

        const p = punctMap.afterTokens.find(p => p.afterTokenIndex === i);
        if (p) {
            container.appendChild(document.createTextNode(p.punct));
        }

        i++;
    }

    if (i < sourceTokens.length) {
        container.appendChild(document.createTextNode(' '));
    }
  }

  return container;
}

/**
 * Render simple two-line translation view
 * Shows original sentence with aligned formatting and Azure translation with alignment highlighting
 * @param {HTMLElement} sentenceSpan - The sentence span element
 * @param {string} originalText - Original sentence text
 * @param {string} translatedText - Azure translation text (unused, kept for compatibility)
 * @param {string[]} sourceTokens - Source language tokens
 * @param {Object} azureData - Azure translation data with targetTokens and alignmentGroups
 */
function renderSimpleTranslation(sentenceSpan, originalText, translatedText, sourceTokens, azureData) {
  const container = document.createElement('div');
  container.className = 'simalign-simple-translation-container';

  // Original line - with aligned view formatting (word containers, underlines) but no subtitles
  const originalFormatted = renderOriginalWithAlignedFormatting(sentenceSpan, sourceTokens, azureData);

  // Translation line - use the same function that creates hoverable words
  const translationLine = renderThoughtTranslationWithAlignment(sourceTokens, azureData);
  translationLine.classList.remove('simalign-thought-translation');
  translationLine.classList.add('simalign-simple-translated');

  container.appendChild(originalFormatted);
  container.appendChild(translationLine);

  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

/**
 * Handle first click - fetch translations and show simple view
 * @param {HTMLElement} sentenceSpan - The sentence span element
 */
async function handleFirstClick(sentenceSpan) {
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
    console.log('SimAlign Translator: Fetching translations (simple view):', sentenceText);

    // Fetch BOTH translations (for instant second click)
    const result = await translateWithSimAlign(sentenceText, simalignSourceLanguage, 'English');

    console.log('SimAlign Translator: Translation result:', result);

    // Store translation data for later use
    sentenceSpan.translationData = result;
    sentenceSpan.viewMode = 'simple';
    sentenceSpan.setAttribute('data-view-mode', 'simple');

    // Render simple view (original + Azure translation with alignment highlighting)
    renderSimpleTranslation(
      sentenceSpan,
      result.original,
      result.translations.azure.translated,
      result.sourceTokens,
      result.translations.azure
    );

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
 * Render thought translation with alignment highlighting on hover
 * @param {string[]} sourceTokens - Source language tokens
 * @param {Object} azureData - Azure translation data with targetTokens and alignmentGroups
 * @returns {HTMLElement} - Thought translation div with hoverable words
 */
function renderThoughtTranslationWithAlignment(sourceTokens, azureData) {
  const container = document.createElement('div');
  container.className = 'simalign-thought-translation';

  const { targetTokens, alignmentGroups } = azureData;

  // Create spans for each target word
  targetTokens.forEach((word, targetIdx) => {
    const wordSpan = document.createElement('span');
    wordSpan.className = 'simalign-thought-word';
    wordSpan.textContent = word;
    wordSpan.setAttribute('data-target-idx', targetIdx);

    // Add hover handlers for alignment highlighting
    wordSpan.addEventListener('mouseenter', (e) => {
      const sentenceSpan = e.target.closest('.simalign-sentence');
      highlightAlignedWords(sourceTokens, alignmentGroups, targetIdx, 'target', sentenceSpan);
    });

    wordSpan.addEventListener('mouseleave', (e) => {
      const sentenceSpan = e.target.closest('.simalign-sentence');
      clearAlignmentHighlights(sentenceSpan);
    });

    container.appendChild(wordSpan);

    // Add space after each word except the last
    if (targetIdx < targetTokens.length - 1) {
      container.appendChild(document.createTextNode(' '));
    }
  });

  return container;
}

/**
 * Highlight aligned words when hovering over source or target
 * @param {string[]} sourceTokens - Source tokens
 * @param {Array} alignmentGroups - Alignment groups
 * @param {number} hoveredIdx - Index of hovered word
 * @param {string} type - 'source' or 'target'
 * @param {HTMLElement} sentenceSpan - The sentence container to scope the highlighting
 */
function highlightAlignedWords(sourceTokens, alignmentGroups, hoveredIdx, type, sentenceSpan) {
  if (!sentenceSpan) return;

  // Clear any existing highlights first
  clearAlignmentHighlights(sentenceSpan);

  if (type === 'target') {
    // Find source words aligned to this target word
    const sourceIndices = [];
    alignmentGroups.forEach(group => {
      if (group && group.targetWords && group.targetWords.includes(hoveredIdx)) {
        sourceIndices.push(...group.sourceWords);
      }
    });

    // Highlight source words (only within this sentence)
    const sourceWords = sentenceSpan.querySelectorAll(`.simalign-original-word`);
    sourceIndices.forEach(sourceIdx => {
      if (sourceWords[sourceIdx]) {
        sourceWords[sourceIdx].classList.add('simalign-alignment-highlight');
      }
    });

    // Highlight the hovered target word (only within this sentence)
    const thoughtWords = sentenceSpan.querySelectorAll('.simalign-thought-word');
    thoughtWords.forEach(word => {
      if (parseInt(word.getAttribute('data-target-idx')) === hoveredIdx) {
        word.classList.add('simalign-alignment-highlight');
      }
    });
  } else if (type === 'source') {
    // Find target words aligned to this source word
    const group = alignmentGroups[hoveredIdx];
    if (group && group.targetWords) {
      // Highlight target words in thought translation (only within this sentence)
      const thoughtWords = sentenceSpan.querySelectorAll('.simalign-thought-word');
      group.targetWords.forEach(targetIdx => {
        thoughtWords.forEach(word => {
          if (parseInt(word.getAttribute('data-target-idx')) === targetIdx) {
            word.classList.add('simalign-alignment-highlight');
          }
        });
      });

      // Highlight all source words in this group (only within this sentence)
      if (group.sourceWords) {
        const sourceWords = sentenceSpan.querySelectorAll(`.simalign-original-word`);
        group.sourceWords.forEach(sourceIdx => {
          if (sourceWords[sourceIdx]) {
            sourceWords[sourceIdx].classList.add('simalign-alignment-highlight');
          }
        });
      }
    }
  }
}

/**
 * Clear all alignment highlights within a sentence
 * @param {HTMLElement} sentenceSpan - The sentence container to scope the clearing
 */
function clearAlignmentHighlights(sentenceSpan) {
  if (!sentenceSpan) return;

  sentenceSpan.querySelectorAll('.simalign-alignment-highlight').forEach(el => {
    el.classList.remove('simalign-alignment-highlight');
  });
}

/**
 * Add hover handlers to a source word for thought translation alignment
 * @param {HTMLElement} wordSpan - The word span element
 * @param {number} sourceIdx - Source word index
 */
function addSourceWordHoverHandlers(wordSpan, sourceIdx) {
  wordSpan.addEventListener('mouseenter', () => {
    // Get the sentence span to access alignment data
    const sentenceSpan = wordSpan.closest('.simalign-sentence');
    if (sentenceSpan && sentenceSpan.translationData) {
      const sourceTokens = sentenceSpan.translationData.sourceTokens;
      const azureData = sentenceSpan.translationData.translations.azure;
      highlightAlignedWords(sourceTokens, azureData.alignmentGroups, sourceIdx, 'source', sentenceSpan);
    }
  });

  wordSpan.addEventListener('mouseleave', () => {
    const sentenceSpan = wordSpan.closest('.simalign-sentence');
    clearAlignmentHighlights(sentenceSpan);
  });
}

/**
 * Handle second click - add aligned view while keeping thought-for-thought translation
 * @param {HTMLElement} sentenceSpan - The sentence span element
 */
function handleSecondClick(sentenceSpan) {
  // Transition from simple to aligned view
  if (!sentenceSpan.translationData) {
    console.error('No translation data available');
    return;
  }

  // Update view mode
  sentenceSpan.viewMode = 'aligned';
  sentenceSpan.setAttribute('data-view-mode', 'aligned');

  // Create container for combined view
  const combinedContainer = document.createElement('div');
  combinedContainer.className = 'simalign-combined-translation-container';

  // Create a temporary container for the aligned view
  const tempSpan = document.createElement('span');
  // Copy translation data so renderSubtitleTranslation can access it
  tempSpan.translationData = sentenceSpan.translationData;
  const translationData = sentenceSpan.translationData.translations[simalignGlobalTranslationType];

  renderSubtitleTranslation(
    tempSpan,
    sentenceSpan.translationData.sourceTokens,
    translationData,
    simalignGlobalTranslationType
  );

  // Extract all children from tempSpan and add to combined container
  while (tempSpan.firstChild) {
    combinedContainer.appendChild(tempSpan.firstChild);
  }

  // Add thought-for-thought translation (Azure) at the bottom with alignment highlighting
  const thoughtTranslation = renderThoughtTranslationWithAlignment(
    sentenceSpan.translationData.sourceTokens,
    sentenceSpan.translationData.translations.azure
  );
  combinedContainer.appendChild(thoughtTranslation);

  // Replace sentence content with combined view
  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(combinedContainer);

  console.log('SimAlign Translator: Switched to aligned view with thought-for-thought');
}

/**
 * Toggle from aligned view back to simple view (hide word-for-word)
 * @param {HTMLElement} sentenceSpan - The sentence span element
 */
function toggleToSimpleView(sentenceSpan) {
  if (!sentenceSpan.translationData) {
    console.error('No translation data available');
    return;
  }

  // Update view mode back to simple
  sentenceSpan.viewMode = 'simple';
  sentenceSpan.setAttribute('data-view-mode', 'simple');

  // Re-render simple view (original + thought-for-thought translation with alignment highlighting)
  renderSimpleTranslation(
    sentenceSpan,
    sentenceSpan.translationData.original,
    sentenceSpan.translationData.translations.azure.translated,
    sentenceSpan.translationData.sourceTokens,
    sentenceSpan.translationData.translations.azure
  );

  console.log('SimAlign Translator: Toggled back to simple view');
}

/**
 * Measure text width using a temporary element
 * @param {string} text - The text to measure
 * @param {string} className - CSS class to apply for accurate measurement
 * @returns {number} Width in pixels
 */
function measureTextWidth(text, className) {
  const measureEl = document.createElement('span');
  measureEl.className = className;
  measureEl.style.visibility = 'hidden';
  measureEl.style.position = 'absolute';
  measureEl.style.whiteSpace = 'nowrap';
  measureEl.textContent = text;
  document.body.appendChild(measureEl);
  const width = measureEl.offsetWidth;
  document.body.removeChild(measureEl);
  return width;
}

/**
 * Precompute max widths for all word/group containers across both translation types
 * @param {string[]} sourceTokens - Source language tokens
 * @param {Object} azureData - Azure translation data with targetTokens and alignmentGroups
 * @param {Object} groqData - Groq translation data with targetTokens and alignmentGroups
 * @returns {number[]} Array of max widths for each source token position
 */
function precomputeMaxWidths(sourceTokens, azureData, groqData) {
  const maxWidths = new Array(sourceTokens.length).fill(0);

  // Process each word/group position
  let i = 0;
  while (i < sourceTokens.length) {
    const azureGroup = azureData.alignmentGroups[i];
    const groqGroup = groqData.alignmentGroups[i];

    // Check if this is a consecutive group starting at i
    let groupLength = 1;
    if (azureGroup && azureGroup.sourceWords && azureGroup.sourceWords.length > 1) {
      const indices = azureGroup.sourceWords;
      if (checkConsecutive(indices) && indices[0] === i) {
        groupLength = indices.length;
      }
    } else if (groqGroup && groqGroup.sourceWords && groqGroup.sourceWords.length > 1) {
      const indices = groqGroup.sourceWords;
      if (checkConsecutive(indices) && indices[0] === i) {
        groupLength = indices.length;
      }
    }

    // Measure both translation widths for this position
    const azureText = azureGroup && azureGroup.targetWords
      ? azureGroup.targetWords.map(ti => azureData.targetTokens[ti]).join(' ')
      : '-';
    const groqText = groqGroup && groqGroup.targetWords
      ? groqGroup.targetWords.map(ti => groqData.targetTokens[ti]).join(' ')
      : '-';

    const azureWidth = measureTextWidth(azureText, 'simalign-subtitle');
    const groqWidth = measureTextWidth(groqText, 'simalign-subtitle');
    const maxWidth = Math.max(azureWidth, groqWidth);

    // Apply max width to all positions in this group
    for (let j = 0; j < groupLength; j++) {
      maxWidths[i + j] = maxWidth;
    }

    i += groupLength;
  }

  return maxWidths;
}

/**
 * Render subtitle style translation
 * @param {HTMLElement} sentenceSpan - The sentence span element
 * @param {string[]} sourceTokens - Source language tokens
 * @param {Object} translationData - Translation data with targetTokens and alignmentGroups
 * @param {string} translationType - Type of translation ('azure' or 'groq')
 */
function renderSubtitleTranslation(sentenceSpan, sourceTokens, translationData, translationType) {
  const { targetTokens, alignmentGroups } = translationData;

  // Precompute max widths across both translation types to prevent layout shift
  const allTranslations = sentenceSpan.translationData.translations;
  const maxWidths = precomputeMaxWidths(
    sourceTokens,
    allTranslations.azure,
    allTranslations.groq
  );

  const container = document.createElement('span');
  container.className = 'simalign-translation-container';

  // Reconstruct original text from source tokens for punctuation extraction
  const originalText = sentenceSpan.translationData ? sentenceSpan.translationData.original : sourceTokens.join(' ');
  const punctMap = extractPunctuation(originalText, sourceTokens);

  // DISABLED: Identify all groups and assign colors
  // const groupColors = new Map();
  // let colorIndex = 0;
  // const seenGroupIds = new Set();

  // alignmentGroups.forEach(group => {
  //   if (group && group.sourceWords && group.sourceWords.length > 1) {
  //     if (!seenGroupIds.has(group.groupId)) {
  //       groupColors.set(group.groupId, colorIndex % 5);
  //       colorIndex++;
  //       seenGroupIds.add(group.groupId);
  //     }
  //   }
  // });

  if (punctMap.beforeFirst) {
    container.appendChild(document.createTextNode(punctMap.beforeFirst));
  }

  let i = 0;
  while (i < sourceTokens.length) {
    const group = alignmentGroups[i];
    
    // Check if we have a consecutive group starting at i
    let isConsecutiveGroupStart = false;
    if (group && group.sourceWords && group.sourceWords.length > 1) {
       const indices = group.sourceWords;
       if (checkConsecutive(indices) && indices[0] === i) {
           isConsecutiveGroupStart = true;
       }
    }

    if (isConsecutiveGroupStart) {
        // RENDER CONSECUTIVE GROUP
        const indices = group.sourceWords;
        const groupContainer = document.createElement('span');
        groupContainer.className = 'simalign-group-container';

        // Apply precomputed max width to prevent layout shift
        if (maxWidths[i] > 0) {
          groupContainer.style.minWidth = maxWidths[i] + 'px';
        }

        // Wrapper for words to keep them horizontal
        const wordsWrapper = document.createElement('span');
        wordsWrapper.className = 'simalign-group-words-wrapper';

        // DISABLED: Apply color to consecutive groups
        // if (group.sourceWords.length > 1) {
        //     const colorIdx = groupColors.get(group.groupId);
        //     if (colorIdx !== undefined) {
        //         wordsWrapper.classList.add(`simalign-group-color-${colorIdx}`);
        //     }
        // }
        
        // Add words and punctuation
        indices.forEach((idx, groupIdx) => {
           const wordSpan = document.createElement('span');
           wordSpan.textContent = sourceTokens[idx];
           wordSpan.className = 'simalign-original-word';
           wordSpan.setAttribute('data-source-idx', idx);

           // Add hover handlers for thought translation alignment
           addSourceWordHoverHandlers(wordSpan, idx);

           wordsWrapper.appendChild(wordSpan);
           
           const p = punctMap.afterTokens.find(p => p.afterTokenIndex === idx);
           if (p) {
               wordsWrapper.appendChild(document.createTextNode(p.punct));
           }
           
           if (groupIdx < indices.length - 1) {
               wordsWrapper.appendChild(document.createTextNode(' '));
           }
        });
        
        groupContainer.appendChild(wordsWrapper);
        
        // Translation Subtitle
        const translationText = group.targetWords.map(ti => targetTokens[ti]).join(' ');
        const subtitle = document.createElement('span');
        subtitle.className = 'simalign-subtitle centered';
        subtitle.textContent = translationText;
        groupContainer.appendChild(subtitle);
        
        container.appendChild(groupContainer);
        
        // Advance i to end of group
        i = indices[indices.length - 1] + 1;

    } else {
        // RENDER INDIVIDUAL WORD (or part of non-consecutive group)
        const wordContainer = document.createElement('span');
        wordContainer.className = 'simalign-word-container';

        // Apply precomputed max width to prevent layout shift
        if (maxWidths[i] > 0) {
          wordContainer.style.minWidth = maxWidths[i] + 'px';
        }

        const wordSpan = document.createElement('span');
        wordSpan.textContent = sourceTokens[i];
        wordSpan.className = 'simalign-original-word';
        wordSpan.setAttribute('data-source-idx', i);

        // Add hover handlers for thought translation alignment
        addSourceWordHoverHandlers(wordSpan, i);

        if (group) {
            // Word has alignment - wrap in underline wrapper for visual clarity
            const wordWrapper = document.createElement('span');
            wordWrapper.className = 'simalign-group-words-wrapper';

            // DISABLED: Check if this is a group and apply color
            // if (group.sourceWords.length > 1) {
            //     const colorIdx = groupColors.get(group.groupId);
            //     if (colorIdx !== undefined) {
            //         wordWrapper.classList.add(`simalign-group-color-${colorIdx}`);
            //     }
            // }

            wordWrapper.appendChild(wordSpan);
            wordContainer.appendChild(wordWrapper);

            // It has an alignment (either 1-to-1, or non-consecutive)
            const translationText = group.targetWords.map(ti => targetTokens[ti]).join(' ');
            const subtitle = document.createElement('span');

            if (group.sourceWords.length === 1) {
                 subtitle.className = 'simalign-subtitle centered';
                 subtitle.textContent = translationText;
            } else {
                 // Non-consecutive group
                 subtitle.className = 'simalign-subtitle centered';
                 subtitle.textContent = translationText;
            }
            wordContainer.appendChild(subtitle);
        } else {
            // No alignment - show dash to indicate no correspondent
            wordContainer.appendChild(wordSpan);

            const subtitle = document.createElement('span');
            subtitle.className = 'simalign-subtitle centered simalign-dash';
            subtitle.textContent = '-';
            wordContainer.appendChild(subtitle);
        }

        container.appendChild(wordContainer);
        
        const p = punctMap.afterTokens.find(p => p.afterTokenIndex === i);
        if (p) {
            container.appendChild(document.createTextNode(p.punct));
        }
        
        i++;
    }

    if (i < sourceTokens.length) {
        container.appendChild(document.createTextNode(' '));
    }
  }
  
  sentenceSpan.innerHTML = '';
  sentenceSpan.appendChild(container);
}

function checkConsecutive(indices) {
    for (let k = 0; k < indices.length - 1; k++) {
        if (indices[k+1] !== indices[k] + 1) return false;
    }
    return true;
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
 * Handles messages from popup
 */
function handleSimalignMessage(message, sender, sendResponse) {
  // Handle extension toggle from icon click
  if (message.action === 'toggleExtension') {
    if (simalignExtensionEnabled) {
      disableSimalignExtension();
      hideOverlay();
    } else {
      enableSimalignExtension();
      showOverlay();
    }
    sendResponse({ success: true, enabled: simalignExtensionEnabled });
    return true;
  }

  // Handle global translation type cycling
  if (message.action === 'cycleTranslationType') {
    cycleAllTranslations();
    sendResponse({ success: true });
    return true;
  }

  // EXISTING handlers below
  if (message.action === 'clearAll') {
    clearAllTranslations();
    sendResponse({ success: true });
  } else if (message.action === 'toggle') {
    // Keep for backwards compatibility with old popup
    if (simalignExtensionEnabled) {
      disableSimalignExtension();
      hideOverlay();
    } else {
      enableSimalignExtension();
      showOverlay();
    }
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
 * Create on-page overlay with language selector and translation type indicator
 */
function createOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'simalign-overlay';

  overlay.innerHTML = `
    <div class="simalign-overlay-header">
      <span>Interlinear Reader</span>
      <button class="simalign-overlay-close">×</button>
    </div>
    <div class="simalign-overlay-language">
      <label>Source:</label>
      <select class="simalign-overlay-language-select">
        <option value="dutch">Dutch</option>
        <option value="italian">Italian</option>
      </select>
    </div>
    <div class="simalign-overlay-type">
      <span class="simalign-overlay-type-label">Type:</span>
      <span class="simalign-overlay-type-badge">Thought-for-Thought</span>
      <button class="simalign-overlay-cycle-btn">↻</button>
    </div>
  `;

  return overlay;
}

/**
 * Show the on-page overlay
 */
function showOverlay() {
  if (!simalignOverlayElement) {
    simalignOverlayElement = createOverlay();
    document.body.appendChild(simalignOverlayElement);
    attachOverlayListeners();
  }

  // Load saved language and set select value
  chrome.storage.sync.get(['sourceLanguage'], (result) => {
    const languageSelect = simalignOverlayElement.querySelector('.simalign-overlay-language-select');
    if (languageSelect) {
      languageSelect.value = result.sourceLanguage || 'dutch';
    }
  });

  updateOverlayTypeDisplay();
}

/**
 * Hide and remove the on-page overlay
 */
function hideOverlay() {
  if (simalignOverlayElement) {
    simalignOverlayElement.remove();
    simalignOverlayElement = null;
  }
}

/**
 * Attach event listeners to overlay elements
 */
function attachOverlayListeners() {
  // Close button - turns extension OFF
  const closeBtn = simalignOverlayElement.querySelector('.simalign-overlay-close');
  closeBtn.addEventListener('click', () => {
    disableSimalignExtension();
    hideOverlay();
  });

  // Language selector
  const languageSelect = simalignOverlayElement.querySelector('.simalign-overlay-language-select');
  languageSelect.addEventListener('change', (e) => {
    const newLang = e.target.value;
    simalignSourceLanguage = newLang.charAt(0).toUpperCase() + newLang.slice(1);
    chrome.storage.sync.set({ sourceLanguage: newLang });
  });

  // Cycle button
  const cycleBtn = simalignOverlayElement.querySelector('.simalign-overlay-cycle-btn');
  cycleBtn.addEventListener('click', () => {
    cycleAllTranslations();
  });
}

/**
 * Update the translation type badge in the overlay
 */
function updateOverlayTypeDisplay() {
  if (!simalignOverlayElement) return;

  const badge = simalignOverlayElement.querySelector('.simalign-overlay-type-badge');
  if (badge) {
    badge.textContent = simalignGlobalTranslationType === 'azure'
      ? 'Thought-for-Thought'
      : 'Word-for-Word';
  }
}

/**
 * Cycle all translated sentences to the next translation type globally
 */
function cycleAllTranslations() {
  // Toggle global type
  simalignGlobalTranslationType =
    simalignGlobalTranslationType === 'azure' ? 'groq' : 'azure';

  // Save to storage
  chrome.storage.local.set({ currentTranslationType: simalignGlobalTranslationType });

  // Update overlay display
  updateOverlayTypeDisplay();

  // Re-render all translated sentences that are in ALIGNED mode
  simalignTranslatedSentences.forEach(sentenceSpan => {
    if (!sentenceSpan.translationData) return;

    // Only update sentences in aligned view
    if (sentenceSpan.viewMode === 'aligned') {
      sentenceSpan.currentTranslationType = simalignGlobalTranslationType;

      // Re-create the combined view with updated translation type
      const combinedContainer = document.createElement('div');
      combinedContainer.className = 'simalign-combined-translation-container';

      // Create temporary container for aligned view with selected translation type
      const tempSpan = document.createElement('span');
      // Copy translation data so renderSubtitleTranslation can access it
      tempSpan.translationData = sentenceSpan.translationData;
      const translationData = sentenceSpan.translationData.translations[simalignGlobalTranslationType];

      renderSubtitleTranslation(
        tempSpan,
        sentenceSpan.translationData.sourceTokens,
        translationData,
        simalignGlobalTranslationType
      );

      // Extract all children from tempSpan and add to combined container
      while (tempSpan.firstChild) {
        combinedContainer.appendChild(tempSpan.firstChild);
      }

      // Add thought-for-thought translation (always Azure) at the bottom with alignment highlighting
      const thoughtTranslation = renderThoughtTranslationWithAlignment(
        sentenceSpan.translationData.sourceTokens,
        sentenceSpan.translationData.translations.azure
      );
      combinedContainer.appendChild(thoughtTranslation);

      // Replace sentence content with updated combined view
      sentenceSpan.innerHTML = '';
      sentenceSpan.appendChild(combinedContainer);
    }
    // Simple view sentences remain unchanged (they only show Azure)
  });

  console.log('SimAlign Translator: Cycled all translations to:', simalignGlobalTranslationType);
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

/**
 * Check if element is a translation element (should not show tooltip/be clickable)
 */
function isOverTranslation(element) {
  // Check if element or any parent is a translation element
  return element.closest('.simalign-simple-translated, .simalign-thought-translation') !== null;
}

/**
 * Create cursor tooltip element
 */
function ensureCursorTooltipExists() {
  if (simalignCursorTooltip) return;

  simalignCursorTooltip = document.createElement('div');
  simalignCursorTooltip.className = 'simalign-cursor-tooltip';
  document.body.appendChild(simalignCursorTooltip);
}

/**
 * Show cursor tooltip with text
 */
function showCursorTooltip(text) {
  ensureCursorTooltipExists();
  simalignCursorTooltip.textContent = text;
  simalignCursorTooltip.classList.add('visible');

  // Clear any existing timer
  if (simalignTooltipTimer) {
    clearTimeout(simalignTooltipTimer);
  }

  // Auto-hide after 1.5 seconds
  simalignTooltipTimer = setTimeout(() => {
    hideCursorTooltip();
  }, 1500);
}

/**
 * Update cursor tooltip position
 */
function updateCursorTooltipPosition(x, y) {
  if (!simalignCursorTooltip) return;

  // Position tooltip offset from cursor (slightly below and to the right)
  simalignCursorTooltip.style.left = (x + 12) + 'px';
  simalignCursorTooltip.style.top = (y + 12) + 'px';
}

/**
 * Hide cursor tooltip
 */
function hideCursorTooltip() {
  if (simalignCursorTooltip) {
    simalignCursorTooltip.classList.remove('visible');
  }

  // Clear timer if tooltip is manually hidden
  if (simalignTooltipTimer) {
    clearTimeout(simalignTooltipTimer);
    simalignTooltipTimer = null;
  }
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeSimalignExtension);
} else {
  initializeSimalignExtension();
}
