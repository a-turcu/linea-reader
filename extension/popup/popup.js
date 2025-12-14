/**
 * Popup Script
 * Handles popup interactions and communication with content script
 */

// DOM elements
const clearAllBtn = document.getElementById('clear-all-btn');
const statusMessage = document.getElementById('status-message');

/**
 * Initialize popup
 */
function initializePopup() {
  // Add click handler for clear all button
  clearAllBtn.addEventListener('click', handleClearAll);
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
  clearAllBtn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M2 4h12M5.5 4V3a1 1 0 011-1h3a1 1 0 011 1v1m2 0v9a2 2 0 01-2 2h-5a2 2 0 01-2-2V4h9z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    Clear All Translations
  `;
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializePopup);
} else {
  initializePopup();
}
