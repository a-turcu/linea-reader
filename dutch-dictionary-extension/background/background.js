chrome.runtime.onInstalled.addListener(async () => {
  console.log('Dutch Learner Extension installed');
  
  await chrome.storage.local.set({
    wordsLearned: 0,
    knownWords: [],
    learningSessions: [],
    extensionEnabled: true,
    difficulty: 'intermediate'
  });
});

chrome.action.onClicked.addListener(async (tab) => {
  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'toggleLearningMode'
    });
    
    const isActive = response?.active ?? false;
    
    chrome.action.setBadgeText({
      text: isActive ? 'ON' : '',
      tabId: tab.id
    });
    
    chrome.action.setBadgeBackgroundColor({
      color: isActive ? '#4CAF50' : '#757575',
      tabId: tab.id
    });
    
  } catch (error) {
    console.warn('Could not toggle learning mode:', error);
    
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content-scripts/content.js']
      });
      
      setTimeout(() => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'toggleLearningMode'
        });
      }, 100);
      
    } catch (injectError) {
      console.error('Failed to inject content script:', injectError);
    }
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'toggle-learning-mode') {
    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'toggleLearningMode'
      });
      
      const isActive = response?.active ?? false;
      
      chrome.action.setBadgeText({
        text: isActive ? 'ON' : '',
        tabId: tab.id
      });
      
      chrome.action.setBadgeBackgroundColor({
        color: isActive ? '#4CAF50' : '#757575',
        tabId: tab.id
      });
      
    } catch (error) {
      console.warn('Could not toggle learning mode via command:', error);
    }
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    
    if (tab.url && (tab.url.startsWith('http') || tab.url.startsWith('https'))) {
      chrome.action.setBadgeText({
        text: '',
        tabId: tab.id
      });
    }
  } catch (error) {
    console.warn('Error handling tab activation:', error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'saveWord') {
    handleSaveWord(message.word, message.translation, message.context);
    sendResponse({ success: true });
  } else if (message.action === 'getKnownWords') {
    getKnownWords().then(words => sendResponse({ words }));
    return true;
  } else if (message.action === 'updateProgress') {
    updateLearningProgress(message.data);
    sendResponse({ success: true });
  }
});

async function handleSaveWord(word, translation, context) {
  try {
    const result = await chrome.storage.local.get(['knownWords', 'learningSessions']);
    const knownWords = result.knownWords || [];
    const sessions = result.learningSessions || [];
    
    if (!knownWords.includes(word.toLowerCase())) {
      knownWords.push(word.toLowerCase());
    }
    
    const session = {
      word: word,
      translation: translation,
      context: context,
      timestamp: Date.now(),
      difficulty: 'learned'
    };
    
    sessions.push(session);
    
    await chrome.storage.local.set({
      knownWords: knownWords,
      learningSessions: sessions
    });
    
    console.log(`Word "${word}" saved successfully`);
    
  } catch (error) {
    console.error('Error saving word:', error);
  }
}

async function getKnownWords() {
  try {
    const result = await chrome.storage.local.get(['knownWords']);
    return result.knownWords || [];
  } catch (error) {
    console.error('Error getting known words:', error);
    return [];
  }
}

async function updateLearningProgress(data) {
  try {
    const result = await chrome.storage.local.get(['wordsLearned']);
    const currentCount = result.wordsLearned || 0;
    
    await chrome.storage.local.set({
      wordsLearned: currentCount + (data.increment || 1)
    });
    
    console.log('Learning progress updated');
    
  } catch (error) {
    console.error('Error updating progress:', error);
  }
}

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'local' && changes.wordsLearned) {
    console.log('Words learned count updated:', changes.wordsLearned.newValue);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url && 
      (tab.url.startsWith('http') || tab.url.startsWith('https'))) {
    
    chrome.action.setBadgeText({
      text: '',
      tabId: tabId
    });
  }
});