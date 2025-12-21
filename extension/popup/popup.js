/**
 * Popup Script
 * Handles popup interactions and communication with content script
 */

// DOM elements
const toggleBtn = document.getElementById('toggle-btn');
const clearAllBtn = document.getElementById('clear-all-btn');
const statusMessage = document.getElementById('status-message');
const sourceLanguageSelect = document.getElementById('source-language');

/**
 * Initialize popup
 */
async function initializePopup() {
  // Add click handlers
  toggleBtn.addEventListener('click', handleToggle);
  clearAllBtn.addEventListener('click', handleClearAll);

  // Add language selector handler
  sourceLanguageSelect.addEventListener('change', handleLanguageChange);

  // Load saved language preference
  await loadLanguagePreference();

  // Get current state and update UI
  await updateToggleState();
}

/**
 * Updates toggle button to reflect current state
 */
async function updateToggleState() {
  try {
    // Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab) {
      setToggleUI(false);
      return;
    }

    // Query content script for current state
    chrome.tabs.sendMessage(
      tab.id,
      { action: 'getState' },
      (response) => {
        if (chrome.runtime.lastError) {
          // Content script not loaded yet, default to inactive
          setToggleUI(false);
        } else if (response) {
          setToggleUI(response.enabled);
          updateBadge(response.enabled);
        }
      }
    );
  } catch (error) {
    console.error('Error getting state:', error);
    setToggleUI(false);
  }
}

/**
 * Sets the toggle button UI based on enabled state
 * @param {boolean} enabled - Whether extension is enabled
 */
function setToggleUI(enabled) {
  const statusSpan = toggleBtn.querySelector('.toggle-status');
  const labelSpan = toggleBtn.querySelector('.toggle-label');

  if (enabled) {
    toggleBtn.classList.remove('btn-inactive');
    toggleBtn.classList.add('btn-active');
    statusSpan.textContent = 'Active';
    labelSpan.textContent = 'Click to deactivate';
  } else {
    toggleBtn.classList.remove('btn-active');
    toggleBtn.classList.add('btn-inactive');
    statusSpan.textContent = 'Inactive';
    labelSpan.textContent = 'Click to activate';
  }
}

/**
 * Updates the extension badge
 * @param {boolean} enabled - Whether extension is enabled
 */
function updateBadge(enabled) {
  if (enabled) {
    chrome.action.setBadgeText({ text: 'ON' });
    chrome.action.setBadgeBackgroundColor({ color: '#8b6bb7' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

/**
 * Handles toggle button click
 */
async function handleToggle() {
  try {
    // Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab) {
      showStatus('No active tab found', 'error');
      return;
    }

    // Send toggle message to content script
    chrome.tabs.sendMessage(
      tab.id,
      { action: 'toggle' },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error:', chrome.runtime.lastError);
          showStatus('Error: Extension not loaded on this page', 'error');
        } else if (response && response.success) {
          // Update UI
          setToggleUI(response.enabled);
          updateBadge(response.enabled);

          // Show status message
          const message = response.enabled ? 'Extension activated!' : 'Extension deactivated';
          showStatus(message, 'success');
        } else {
          showStatus('Failed to toggle extension', 'error');
        }
      }
    );
  } catch (error) {
    console.error('Error toggling extension:', error);
    showStatus('Error: ' + error.message, 'error');
  }
}

/**
 * Handles click on "Clear All" button
 */
async function handleClearAll() {
  try {
    // Disable button during operation
    clearAllBtn.disabled = true;
    clearAllBtn.textContent = 'Clearing...';

    // Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab) {
      showStatus('No active tab found', 'error');
      return;
    }

    // Send message to content script
    chrome.tabs.sendMessage(
      tab.id,
      { action: 'clearAll' },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error:', chrome.runtime.lastError);
          showStatus('Error: Extension not loaded on this page', 'error');
        } else if (response && response.success) {
          showStatus('All translations cleared!', 'success');
        } else {
          showStatus('Failed to clear translations', 'error');
        }

        // Re-enable button
        resetClearButton();
      }
    );
  } catch (error) {
    console.error('Error clearing translations:', error);
    showStatus('Error: ' + error.message, 'error');
    resetClearButton();
  }
}

/**
 * Shows status message
 * @param {string} message - Message to display
 * @param {string} type - Type of message ('success' or 'error')
 */
function showStatus(message, type = 'success') {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;
  statusMessage.style.display = 'block';

  // Auto-hide after 3 seconds
  setTimeout(() => {
    statusMessage.style.display = 'none';
  }, 3000);
}

/**
 * Resets clear button to original state
 */
function resetClearButton() {
  clearAllBtn.disabled = false;
  clearAllBtn.textContent = '';
  clearAllBtn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M2 4h12M5.5 4V3a1 1 0 011-1h3a1 1 0 011 1v1m2 0v9a2 2 0 01-2 2h-5a2 2 0 01-2-2V4h9z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    Clear All Translations
  `;
}

/**
 * Loads the saved language preference from storage
 */
async function loadLanguagePreference() {
  try {
    const result = await chrome.storage.sync.get(['sourceLanguage']);
    const savedLanguage = result.sourceLanguage || 'dutch';
    sourceLanguageSelect.value = savedLanguage;
  } catch (error) {
    console.error('Error loading language preference:', error);
    sourceLanguageSelect.value = 'dutch';
  }
}

/**
 * Handles language selection change
 */
async function handleLanguageChange() {
  try {
    const selectedLanguage = sourceLanguageSelect.value;

    // Save to storage
    await chrome.storage.sync.set({ sourceLanguage: selectedLanguage });

    // Show confirmation
    const languageName = selectedLanguage.charAt(0).toUpperCase() + selectedLanguage.slice(1);
    showStatus(`Language changed to ${languageName}`, 'success');

    // Notify content script of language change
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      chrome.tabs.sendMessage(
        tab.id,
        { action: 'languageChanged', language: selectedLanguage },
        (response) => {
          if (chrome.runtime.lastError) {
            console.log('Content script not ready yet, language will be applied on next page load');
          }
        }
      );
    }
  } catch (error) {
    console.error('Error saving language preference:', error);
    showStatus('Error: Failed to save language preference', 'error');
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializePopup);
} else {
  initializePopup();
}
