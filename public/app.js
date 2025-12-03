/**
 * Frontend JavaScript for Interlinear Reader
 */

// DOM elements
const dutchInput = document.getElementById('dutch-input');
const translateBtn = document.getElementById('translate-btn');
const outputSection = document.getElementById('output-section');
const loadingDiv = document.getElementById('loading');
const errorDiv = document.getElementById('error');
const interlinearDisplay = document.getElementById('interlinear-display');

// API endpoint
const API_URL = '/api/translate';

/**
 * Calls the backend API to translate text
 */
async function translateText(text) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ text })
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || 'Translation failed');
  }

  return await response.json();
}

/**
 * Renders the interlinear translation display
 */
function renderInterlinear(alignedWords) {
  interlinearDisplay.innerHTML = '';

  const fragment = document.createDocumentFragment();

  alignedWords.forEach(pair => {
    const wordPair = document.createElement('div');
    wordPair.className = 'word-pair';

    const originalSpan = document.createElement('span');
    originalSpan.className = 'original';
    originalSpan.textContent = pair.original;

    const translationSpan = document.createElement('span');
    translationSpan.className = 'translation';
    translationSpan.textContent = pair.translation;

    wordPair.appendChild(originalSpan);
    wordPair.appendChild(translationSpan);

    fragment.appendChild(wordPair);
  });

  interlinearDisplay.appendChild(fragment);
}

/**
 * Shows error message
 */
function showError(message) {
  errorDiv.textContent = message;
  errorDiv.style.display = 'block';
  interlinearDisplay.innerHTML = '';
}

/**
 * Hides error message
 */
function hideError() {
  errorDiv.style.display = 'none';
  errorDiv.textContent = '';
}

/**
 * Shows loading state
 */
function showLoading() {
  loadingDiv.style.display = 'block';
  interlinearDisplay.innerHTML = '';
  hideError();
}

/**
 * Hides loading state
 */
function hideLoading() {
  loadingDiv.style.display = 'none';
}

/**
 * Main translation handler
 */
async function handleTranslate() {
  const text = dutchInput.value.trim();

  // Validate input
  if (!text) {
    showError('Please enter some Dutch text to translate.');
    return;
  }

  try {
    // Show loading state
    outputSection.style.display = 'block';
    showLoading();

    // Call API
    const result = await translateText(text);

    // Hide loading
    hideLoading();

    // Render interlinear display
    renderInterlinear(result.aligned);

  } catch (error) {
    hideLoading();
    showError(error.message);
    console.error('Translation error:', error);
  }
}

// Event listeners
translateBtn.addEventListener('click', handleTranslate);

// Allow Enter key to trigger translation (with Ctrl/Cmd)
dutchInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    handleTranslate();
  }
});

// Auto-focus on input field
dutchInput.focus();
