/**
 * Background Service Worker for SimAlign API calls
 * Handles API requests from content scripts to avoid mixed content issues
 */

const SIMALIGN_API_URL = 'http://localhost:8000/align';

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'simalignAlign') {
    handleAlignRequest(message.data)
      .then(result => sendResponse({ success: true, data: result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  }
});

/**
 * Make alignment request to simalign server
 */
async function handleAlignRequest(data) {
  const response = await fetch(SIMALIGN_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    throw new Error(`SimAlign API error: ${response.status} ${response.statusText}`);
  }

  return await response.json();
}
