let learningModeActive = false;
let sidebarIframe = null;
let selectedWord = null;

function createSidebar() {
  if (sidebarIframe) return;
  
  sidebarIframe = document.createElement('iframe');
  sidebarIframe.id = 'dutch-learner-sidebar';
  sidebarIframe.src = chrome.runtime.getURL('sidebar/sidebar.html');
  sidebarIframe.style.cssText = `
    position: fixed;
    top: 0;
    right: -400px;
    width: 400px;
    height: 100vh;
    border: none;
    z-index: 10000;
    background: white;
    box-shadow: -2px 0 10px rgba(0,0,0,0.1);
    transition: right 0.3s ease;
  `;
  
  document.body.appendChild(sidebarIframe);
}

function toggleSidebar(show = null) {
  if (!sidebarIframe) createSidebar();
  
  const isShown = sidebarIframe.style.right === '0px';
  const shouldShow = show !== null ? show : !isShown;
  
  sidebarIframe.style.right = shouldShow ? '0px' : '-400px';
  
  if (shouldShow && selectedWord) {
    setTimeout(() => {
      sidebarIframe.contentWindow.postMessage({
        type: 'LOAD_WORD',
        word: selectedWord.text,
        context: selectedWord.context,
        sentence: selectedWord.sentence
      }, '*');
    }, 300);
  }
}

function isLikelyDutchWord(word) {
  const dutchPatterns = [
    /ij/i,
    /oe/i, 
    /aa/i,
    /ee/i,
    /oo/i,
    /uu/i,
    /ch/i,
    /sch/i,
    /ng/i,
    /lijk$/i,
    /heid$/i,
    /tie$/i
  ];
  
  if (word.length < 2) return false;
  
  return dutchPatterns.some(pattern => pattern.test(word)) || 
         word.length > 6;
}

function getWordContext(element) {
  const sentence = element.closest('p, div, span, li, td, th, h1, h2, h3, h4, h5, h6');
  const sentenceText = sentence ? sentence.textContent.trim() : '';
  
  let context = '';
  const walker = document.createTreeWalker(
    sentence || element.parentElement,
    NodeFilter.SHOW_TEXT,
    null,
    false
  );
  
  const texts = [];
  let node;
  while (node = walker.nextNode()) {
    if (node.textContent.trim()) {
      texts.push(node.textContent.trim());
    }
  }
  
  context = texts.join(' ').slice(0, 200);
  
  return {
    sentence: sentenceText,
    context: context
  };
}

function highlightWord(element, word) {
  if (element.classList.contains('dutch-learner-highlighted')) return;
  
  element.classList.add('dutch-learner-highlighted');
  element.setAttribute('data-dutch-word', word);
  
  const contextInfo = getWordContext(element);
  
  selectedWord = {
    text: word,
    element: element,
    sentence: contextInfo.sentence,
    context: contextInfo.context
  };
}

function handleWordClick(event) {
  if (!learningModeActive) return;
  
  event.preventDefault();
  event.stopPropagation();
  
  const target = event.target;
  const text = target.textContent || target.innerText;
  
  if (!text) return;
  
  const words = text.split(/\s+/).filter(word => 
    word.length > 1 && /^[a-zA-ZàáâãäåæçèéêëìíîïñòóôõöøùúûüýÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłŃńŅņŇňŊŋŌōŎŏŐőŒœŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽž]+$/.test(word)
  );
  
  if (words.length === 1) {
    const word = words[0].toLowerCase().replace(/[.,!?;:]$/, '');
    if (isLikelyDutchWord(word)) {
      highlightWord(target, word);
      toggleSidebar(true);
    }
  } else if (words.length > 1) {
    const range = document.createRange();
    const selection = window.getSelection();
    
    if (selection.rangeCount > 0) {
      const selectedText = selection.toString().trim();
      if (selectedText) {
        const word = selectedText.toLowerCase().replace(/[.,!?;:]$/, '');
        if (isLikelyDutchWord(word)) {
          highlightWord(target, word);
          toggleSidebar(true);
        }
      }
    }
  }
}

function toggleLearningMode() {
  learningModeActive = !learningModeActive;
  
  if (learningModeActive) {
    document.body.style.cursor = 'crosshair';
    document.body.classList.add('dutch-learning-active');
    document.addEventListener('click', handleWordClick, true);
    createSidebar();
  } else {
    document.body.style.cursor = '';
    document.body.classList.remove('dutch-learning-active');
    document.removeEventListener('click', handleWordClick, true);
    toggleSidebar(false);
    
    document.querySelectorAll('.dutch-learner-highlighted').forEach(el => {
      el.classList.remove('dutch-learner-highlighted');
      el.removeAttribute('data-dutch-word');
    });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'toggleLearningMode') {
    toggleLearningMode();
    sendResponse({active: learningModeActive});
  }
});

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key === 'D') {
    event.preventDefault();
    toggleLearningMode();
  }
});

window.addEventListener('message', (event) => {
  if (event.data.type === 'WORD_LEARNED') {
    if (selectedWord && selectedWord.element) {
      selectedWord.element.classList.add('dutch-learner-known');
      selectedWord.element.classList.remove('dutch-learner-highlighted');
    }
  } else if (event.data.type === 'CLOSE_SIDEBAR') {
    toggleSidebar(false);
  }
});