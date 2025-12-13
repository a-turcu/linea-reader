/**
 * Sentence Detector Utility
 * Detects sentence boundaries in webpage content
 */

/**
 * Detects sentences in the given root element
 *
 * @param {HTMLElement} rootElement - The root element to search for sentences (default: document.body)
 * @returns {Array<{text: string, element: HTMLElement, nodes: Text[]}>} - Array of sentence objects
 */
function detectSentences(rootElement = document.body) {
  const sentences = [];

  // Elements to skip (scripts, styles, etc.)
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'SVG', 'CODE', 'PRE']);

  // Walk through all text nodes in the DOM
  const walker = document.createTreeWalker(
    rootElement,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: function(node) {
        // Skip empty text nodes and nodes in excluded elements
        if (!node.textContent.trim()) {
          return NodeFilter.FILTER_REJECT;
        }

        // Check if any parent is a skipped tag
        let parent = node.parentElement;
        while (parent) {
          if (skipTags.has(parent.tagName)) {
            return NodeFilter.FILTER_REJECT;
          }
          parent = parent.parentElement;
        }

        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  let currentText = '';
  let currentNodes = [];
  let currentElement = null;

  // Collect all text nodes
  const textNodes = [];
  let node;
  while (node = walker.nextNode()) {
    textNodes.push(node);
  }

  // Process text nodes and detect sentence boundaries
  textNodes.forEach((textNode, index) => {
    const text = textNode.textContent;
    const element = textNode.parentElement;

    // Split text by sentence boundaries (., !, ?)
    // This is a simple regex - may need refinement for edge cases
    const parts = text.split(/([.!?]+\s+|[.!?]+$)/);

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];

      if (!part.trim()) continue;

      currentText += part;
      currentNodes.push(textNode);
      currentElement = element;

      // Check if this part ends a sentence
      if (/[.!?]+\s*$/.test(part)) {
        const sentenceText = currentText.trim();

        // Only add if sentence is substantial (more than just punctuation)
        if (sentenceText.length > 3 && /\w/.test(sentenceText)) {
          sentences.push({
            text: sentenceText,
            element: currentElement,
            nodes: [...currentNodes]
          });
        }

        // Reset for next sentence
        currentText = '';
        currentNodes = [];
        currentElement = null;
      }
    }
  });

  // Handle any remaining text as a potential sentence
  if (currentText.trim().length > 3 && /\w/.test(currentText.trim())) {
    sentences.push({
      text: currentText.trim(),
      element: currentElement,
      nodes: currentNodes
    });
  }

  return sentences;
}

/**
 * Wraps a sentence in a clickable span element
 *
 * @param {Object} sentence - Sentence object from detectSentences
 * @returns {HTMLElement} - The span element wrapping the sentence
 */
function wrapSentence(sentence) {
  const { text, element, nodes } = sentence;

  // Create span wrapper
  const span = document.createElement('span');
  span.className = 'interlinear-sentence';
  span.setAttribute('data-sentence', text);

  // Find the first and last text node
  if (nodes.length === 0) return null;

  const firstNode = nodes[0];
  const lastNode = nodes[nodes.length - 1];

  // Create a range to select the sentence
  const range = document.createRange();

  // For simplicity, we'll wrap the entire parent element's text if it matches
  // This is a basic implementation - could be refined for complex cases
  if (element && element.textContent.includes(text)) {
    // Create text node with the sentence
    const sentenceNode = document.createTextNode(text);
    span.appendChild(sentenceNode);

    // Replace the first occurrence of this sentence in the element
    const elementText = element.innerHTML;
    const escapedText = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Only wrap if we can find exact match to avoid breaking HTML
    if (element.textContent.trim() === text) {
      // Simple case: element contains only this sentence
      element.innerHTML = '';
      element.appendChild(span);
      return span;
    }
  }

  return null;
}
