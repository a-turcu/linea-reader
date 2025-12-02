class DutchLearnerPopup {
  constructor() {
    this.isLearningModeActive = false;
    this.currentTab = null;
    
    this.initializeElements();
    this.setupEventListeners();
    this.loadInitialData();
  }
  
  initializeElements() {
    this.elements = {
      toggleBtn: document.getElementById('toggle-learning-btn'),
      statusIndicator: document.getElementById('status-indicator'),
      statusText: document.querySelector('.status-text'),
      wordsToday: document.getElementById('words-today'),
      totalWords: document.getElementById('total-words'),
      viewWordsBtn: document.getElementById('view-words-btn'),
      exportBtn: document.getElementById('export-btn'),
      settingsBtn: document.getElementById('settings-btn'),
      helpBtn: document.getElementById('help-btn'),
      feedbackLink: document.getElementById('feedback-link'),
      aboutLink: document.getElementById('about-link'),
      
      // Settings Modal
      settingsModal: document.getElementById('settings-modal'),
      closeSettingsBtn: document.getElementById('close-settings-btn'),
      difficultySelect: document.getElementById('difficulty-select'),
      autoHighlightCheckbox: document.getElementById('auto-highlight-checkbox'),
      pronunciationCheckbox: document.getElementById('pronunciation-checkbox'),
      dailyGoalInput: document.getElementById('daily-goal-input'),
      saveSettingsBtn: document.getElementById('save-settings-btn'),
      cancelSettingsBtn: document.getElementById('cancel-settings-btn'),
      
      // Words Modal
      wordsModal: document.getElementById('words-modal'),
      closeWordsBtn: document.getElementById('close-words-btn'),
      wordsList: document.getElementById('words-list')
    };
  }
  
  setupEventListeners() {
    this.elements.toggleBtn.addEventListener('click', () => {
      this.toggleLearningMode();
    });
    
    this.elements.viewWordsBtn.addEventListener('click', () => {
      this.showWordsModal();
    });
    
    this.elements.exportBtn.addEventListener('click', () => {
      this.exportProgress();
    });
    
    this.elements.settingsBtn.addEventListener('click', () => {
      this.showSettingsModal();
    });
    
    this.elements.helpBtn.addEventListener('click', () => {
      this.showHelp();
    });
    
    this.elements.feedbackLink.addEventListener('click', (e) => {
      e.preventDefault();
      this.openFeedback();
    });
    
    this.elements.aboutLink.addEventListener('click', (e) => {
      e.preventDefault();
      this.showAbout();
    });
    
    // Settings Modal Events
    this.elements.closeSettingsBtn.addEventListener('click', () => {
      this.hideSettingsModal();
    });
    
    this.elements.saveSettingsBtn.addEventListener('click', () => {
      this.saveSettings();
    });
    
    this.elements.cancelSettingsBtn.addEventListener('click', () => {
      this.hideSettingsModal();
    });
    
    // Words Modal Events
    this.elements.closeWordsBtn.addEventListener('click', () => {
      this.hideWordsModal();
    });
    
    // Close modals on outside click
    this.elements.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.elements.settingsModal) {
        this.hideSettingsModal();
      }
    });
    
    this.elements.wordsModal.addEventListener('click', (e) => {
      if (e.target === this.elements.wordsModal) {
        this.hideWordsModal();
      }
    });
  }
  
  async loadInitialData() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      this.currentTab = tab;
      
      await this.updateStats();
      await this.loadSettings();
      await this.checkLearningModeStatus();
      
    } catch (error) {
      console.error('Error loading initial data:', error);
    }
  }
  
  async updateStats() {
    try {
      const result = await chrome.storage.local.get(['wordsLearned', 'learningSessions']);
      const wordsLearned = result.wordsLearned || 0;
      const sessions = result.learningSessions || [];
      
      const today = new Date().toDateString();
      const wordsToday = sessions.filter(session => 
        new Date(session.timestamp).toDateString() === today
      ).length;
      
      this.elements.wordsToday.textContent = wordsToday;
      this.elements.totalWords.textContent = wordsLearned;
      
    } catch (error) {
      console.error('Error updating stats:', error);
    }
  }
  
  async loadSettings() {
    try {
      const result = await chrome.storage.local.get([
        'difficulty', 'autoHighlight', 'showPronunciation', 'dailyGoal'
      ]);
      
      this.elements.difficultySelect.value = result.difficulty || 'intermediate';
      this.elements.autoHighlightCheckbox.checked = result.autoHighlight || false;
      this.elements.pronunciationCheckbox.checked = result.showPronunciation || false;
      this.elements.dailyGoalInput.value = result.dailyGoal || 10;
      
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }
  
  async checkLearningModeStatus() {
    try {
      if (!this.currentTab || !this.currentTab.id) return;
      
      const response = await chrome.tabs.sendMessage(this.currentTab.id, {
        action: 'getLearningModeStatus'
      });
      
      this.updateLearningModeUI(response?.active || false);
      
    } catch (error) {
      this.updateLearningModeUI(false);
    }
  }
  
  async toggleLearningMode() {
    try {
      if (!this.currentTab || !this.currentTab.id) return;
      
      const response = await chrome.tabs.sendMessage(this.currentTab.id, {
        action: 'toggleLearningMode'
      });
      
      this.updateLearningModeUI(response?.active || false);
      
    } catch (error) {
      console.error('Error toggling learning mode:', error);
    }
  }
  
  updateLearningModeUI(isActive) {
    this.isLearningModeActive = isActive;
    
    if (isActive) {
      this.elements.toggleBtn.textContent = 'Stop Learning Mode';
      this.elements.toggleBtn.classList.add('active');
      this.elements.statusIndicator.classList.remove('offline');
      this.elements.statusIndicator.classList.add('online');
      this.elements.statusText.textContent = 'Active';
    } else {
      this.elements.toggleBtn.textContent = 'Start Learning Mode';
      this.elements.toggleBtn.classList.remove('active');
      this.elements.statusIndicator.classList.remove('online');
      this.elements.statusIndicator.classList.add('offline');
      this.elements.statusText.textContent = 'Inactive';
    }
  }
  
  showSettingsModal() {
    this.elements.settingsModal.style.display = 'flex';
  }
  
  hideSettingsModal() {
    this.elements.settingsModal.style.display = 'none';
  }
  
  async saveSettings() {
    try {
      const settings = {
        difficulty: this.elements.difficultySelect.value,
        autoHighlight: this.elements.autoHighlightCheckbox.checked,
        showPronunciation: this.elements.pronunciationCheckbox.checked,
        dailyGoal: parseInt(this.elements.dailyGoalInput.value)
      };
      
      await chrome.storage.local.set(settings);
      this.hideSettingsModal();
      
      console.log('Settings saved:', settings);
      
    } catch (error) {
      console.error('Error saving settings:', error);
    }
  }
  
  async showWordsModal() {
    this.elements.wordsModal.style.display = 'flex';
    this.elements.wordsList.innerHTML = '<p class="loading-text">Loading your learned words...</p>';
    
    try {
      const result = await chrome.storage.local.get(['learningSessions']);
      const sessions = result.learningSessions || [];
      
      if (sessions.length === 0) {
        this.elements.wordsList.innerHTML = '<p class="loading-text">No words learned yet. Start learning!</p>';
        return;
      }
      
      const wordMap = new Map();
      sessions.forEach(session => {
        if (!wordMap.has(session.word)) {
          wordMap.set(session.word, {
            word: session.word,
            translation: session.translation,
            timestamp: session.timestamp
          });
        }
      });
      
      const words = Array.from(wordMap.values())
        .sort((a, b) => b.timestamp - a.timestamp);
      
      this.renderWordsList(words);
      
    } catch (error) {
      console.error('Error loading words:', error);
      this.elements.wordsList.innerHTML = '<p class="loading-text">Error loading words.</p>';
    }
  }
  
  renderWordsList(words) {
    const html = words.map(word => `
      <div class="word-item">
        <div class="word-info">
          <div class="word-dutch">${word.word}</div>
          <div class="word-english">${word.translation}</div>
        </div>
      </div>
    `).join('');
    
    this.elements.wordsList.innerHTML = html || '<p class="loading-text">No words learned yet.</p>';
  }
  
  hideWordsModal() {
    this.elements.wordsModal.style.display = 'none';
  }
  
  async exportProgress() {
    try {
      const result = await chrome.storage.local.get(['learningSessions', 'wordsLearned']);
      const sessions = result.learningSessions || [];
      const wordsLearned = result.wordsLearned || 0;
      
      const exportData = {
        exportDate: new Date().toISOString(),
        totalWordsLearned: wordsLearned,
        sessions: sessions
      };
      
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { 
        type: 'application/json' 
      });
      
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dutch-learner-progress-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      
      URL.revokeObjectURL(url);
      
    } catch (error) {
      console.error('Error exporting progress:', error);
    }
  }
  
  showHelp() {
    const helpUrl = 'https://github.com/dutch-learner-extension/help';
    chrome.tabs.create({ url: helpUrl });
  }
  
  openFeedback() {
    const feedbackUrl = 'mailto:feedback@dutchlearner.extension';
    chrome.tabs.create({ url: feedbackUrl });
  }
  
  showAbout() {
    alert(`Dutch Learner Extension v1.0.0

Learn Dutch vocabulary through productive struggle exercises while reading web content.

Created for language learners who want to improve their Dutch vocabulary naturally through reading.`);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new DutchLearnerPopup();
});