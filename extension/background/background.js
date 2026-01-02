/**
 * Background Service Worker for API calls
 * Handles API requests from content scripts to avoid mixed content issues
 */

const API_BASE_URL = 'http://localhost:8000';

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  let handler;

  switch (message.action) {
    case 'simalignAlign':
      handler = handleAlignRequest(message.data);
      break;
    case 'translateAzure':
      handler = handleAzureRequest(message.data);
      break;
    case 'translateGroq':
      handler = handleGroqRequest(message.data);
      break;
    default:
      return false;
  }

  handler
    .then(result => sendResponse({ success: true, data: result }))
    .catch(error => sendResponse({ success: false, error: error.message }));

  return true; // Keep channel open for async response
});

/**
 * Make alignment request to simalign server
 */
async function handleAlignRequest(data) {
  const response = await fetch(`${API_BASE_URL}/align`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    throw new Error(`SimAlign API error: ${response.status} ${response.statusText}`);
  }

  return await response.json();
}

/**
 * Make Azure translation request via proxy
 */
async function handleAzureRequest(data) {
  const response = await fetch(`${API_BASE_URL}/translate/azure`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || `Azure proxy error: ${response.status}`);
  }

  return await response.json();
}

/**
 * Make Groq translation request via proxy
 */
async function handleGroqRequest(data) {
  const response = await fetch(`${API_BASE_URL}/translate/groq`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || `Groq proxy error: ${response.status}`);
  }

  return await response.json();
}

/**
 * Extension icon click handler - toggles extension on/off
 */
chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.sendMessage(tab.id, { action: 'toggleExtension' }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('Toggle failed:', chrome.runtime.lastError);
      return;
    }
  });
});

/**
 * Keyboard shortcut handler
 */
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'cycle-translation-type') {
    chrome.tabs.sendMessage(tab.id, { action: 'cycleTranslationType' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Cycle failed:', chrome.runtime.lastError);
      }
    });
  }
});
