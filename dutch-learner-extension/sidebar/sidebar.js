class DutchLearnerSidebar {
  constructor() {
    this.currentWord = null;
    this.currentTranslation = null;
    this.wordsLearned = 0;
    this.apiManager = new DictionaryAPIManager();
    
    this.initializeElements();
    this.setupEventListeners();
    this.loadProgress();
  }
  
  initializeElements() {
    this.elements = {
      closeBtn: document.getElementById('close-btn'),
      selectedWord: document.getElementById('selected-word'),
      contextText: document.getElementById('context-text'),
      exerciseSection: document.getElementById('exercise-section'),
      loadingSection: document.getElementById('loading-section'),
      errorSection: document.getElementById('error-section'),
      definitionText: document.getElementById('definition-text'),
      synonymsText: document.getElementById('synonyms-text'),
      examplesText: document.getElementById('examples-text'),
      translationInput: document.getElementById('translation-input'),
      submitBtn: document.getElementById('submit-btn'),
      revealBtn: document.getElementById('reveal-btn'),
      resultSection: document.getElementById('result-section'),
      resultMessage: document.getElementById('result-message'),
      correctTranslation: document.getElementById('correct-translation'),
      markLearnedBtn: document.getElementById('mark-learned-btn'),
      tryAgainBtn: document.getElementById('try-again-btn'),
      retryBtn: document.getElementById('retry-btn'),
      wordsLearnedSpan: document.getElementById('words-learned')
    };
  }
  
  setupEventListeners() {
    this.elements.closeBtn.addEventListener('click', () => {
      window.parent.postMessage({ type: 'CLOSE_SIDEBAR' }, '*');
    });
    
    this.elements.submitBtn.addEventListener('click', () => {
      this.submitTranslation();
    });
    
    this.elements.revealBtn.addEventListener('click', () => {
      this.revealAnswer();
    });
    
    this.elements.markLearnedBtn.addEventListener('click', () => {
      this.markWordAsLearned();
    });
    
    this.elements.tryAgainBtn.addEventListener('click', () => {
      this.resetExercise();
    });
    
    this.elements.retryBtn.addEventListener('click', () => {
      if (this.currentWord) {
        this.loadWord(this.currentWord);
      }
    });
    
    this.elements.translationInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        this.submitTranslation();
      }
    });
    
    window.addEventListener('message', (event) => {
      if (event.data.type === 'LOAD_WORD') {
        this.loadWord(event.data.word, event.data.context, event.data.sentence);
      }
    });
  }
  
  async loadWord(word, context = '', sentence = '') {
    this.currentWord = word;
    this.showSection('loading');
    
    this.elements.selectedWord.textContent = word;
    this.elements.contextText.textContent = context || sentence || 'No context available';
    
    try {
      const wordData = await this.fetchWordData(word);
      this.displayWordData(wordData);
      this.showSection('exercise');
      this.elements.translationInput.focus();
    } catch (error) {
      console.error('Error loading word:', error);
      this.showError('Failed to load word information. Please try again.');
    }
  }
  
  async fetchWordData(word) {
    return await this.apiManager.fetchWordData(word);
  }
  
  
  displayWordData(data) {
    this.currentTranslation = data.translation.toLowerCase();
    
    this.elements.definitionText.textContent = data.definition;
    this.elements.synonymsText.textContent = data.synonyms.join(', ');
    this.elements.examplesText.innerHTML = data.examples
      .map(example => `<p>• ${example}</p>`)
      .join('');
  }
  
  submitTranslation() {
    const userInput = this.elements.translationInput.value.trim().toLowerCase();
    
    if (!userInput) {
      this.elements.translationInput.focus();
      return;
    }
    
    const isCorrect = userInput === this.currentTranslation;
    
    this.elements.resultSection.className = isCorrect ? 'correct' : 'incorrect';
    this.elements.resultMessage.textContent = isCorrect 
      ? '✅ Correct! Well done!' 
      : '❌ Not quite right.';
    this.elements.correctTranslation.textContent = `Correct translation: ${this.currentTranslation}`;
    
    this.showSection('result');
    
    if (isCorrect) {
      this.elements.markLearnedBtn.style.display = 'inline-block';
    }
  }
  
  revealAnswer() {
    this.elements.resultSection.className = 'incorrect';
    this.elements.resultMessage.textContent = '💡 Answer revealed';
    this.elements.correctTranslation.textContent = `Translation: ${this.currentTranslation}`;
    this.showSection('result');
  }
  
  markWordAsLearned() {
    this.wordsLearned++;
    this.saveProgress();
    this.updateProgressDisplay();
    
    window.parent.postMessage({ type: 'WORD_LEARNED' }, '*');
    
    this.elements.resultMessage.textContent = '🎉 Word marked as learned!';
    setTimeout(() => {
      window.parent.postMessage({ type: 'CLOSE_SIDEBAR' }, '*');
    }, 1500);
  }
  
  resetExercise() {
    this.elements.translationInput.value = '';
    this.showSection('exercise');
    this.elements.translationInput.focus();
  }
  
  showSection(section) {
    const sections = ['loading', 'exercise', 'result', 'error'];
    sections.forEach(s => {
      const element = document.getElementById(`${s}-section`);
      if (element) {
        element.style.display = s === section ? 'block' : 'none';
      }
    });
    
    if (section === 'exercise') {
      this.elements.submitBtn.style.display = 'inline-block';
      this.elements.revealBtn.style.display = 'inline-block';
    }
  }
  
  showError(message) {
    document.getElementById('error-text').textContent = message;
    this.showSection('error');
  }
  
  loadProgress() {
    chrome.storage.local.get(['wordsLearned'], (result) => {
      this.wordsLearned = result.wordsLearned || 0;
      this.updateProgressDisplay();
    });
  }
  
  saveProgress() {
    chrome.storage.local.set({ wordsLearned: this.wordsLearned });
  }
  
  updateProgressDisplay() {
    this.elements.wordsLearnedSpan.textContent = this.wordsLearned;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new DutchLearnerSidebar();
});