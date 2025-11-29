class DictionaryAPIManager {
  constructor() {
    this.apiKeys = {};
    this.loadAPIKeys();
  }
  
  async loadAPIKeys() {
    try {
      // Load secure API keys from the encoded file
      if (window.SecureAPIKeys) {
        const secureKeys = new window.SecureAPIKeys();
        this.apiKeys = secureKeys.getKeys();
        console.log('Secure API keys loaded successfully');
      }
      
      // Also check for any user-provided keys in storage (optional override)
      const result = await chrome.storage.local.get(['userApiKeys']);
      if (result.userApiKeys) {
        this.apiKeys = { ...this.apiKeys, ...result.userApiKeys };
      }
    } catch (error) {
      console.error('Error loading API keys:', error);
      // Fallback to empty keys if loading fails
      this.apiKeys = {};
    }
  }
  
  async saveAPIKeys(keys) {
    try {
      this.apiKeys = { ...this.apiKeys, ...keys };
      await chrome.storage.local.set({ apiKeys: this.apiKeys });
    } catch (error) {
      console.error('Error saving API keys:', error);
    }
  }
  
  // RapidAPI linguatools Dictionary API
  async fetchFromLinguatools(word) {
    const apiKey = this.apiKeys.rapidapi;
    if (!apiKey) {
      throw new Error('RapidAPI key not configured');
    }
    
    try {
      const response = await fetch(`https://linguatools-english-to-dutch.p.rapidapi.com/translate?text=${encodeURIComponent(word)}`, {
        method: 'GET',
        headers: {
          'X-RapidAPI-Key': apiKey,
          'X-RapidAPI-Host': 'linguatools-english-to-dutch.p.rapidapi.com'
        }
      });
      
      if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
      }
      
      const data = await response.json();
      
      return {
        translation: data.translation || 'unknown',
        definition: this.generateDutchDefinition(word, data.translation),
        synonyms: data.synonyms || [],
        examples: this.generateExamples(word)
      };
      
    } catch (error) {
      console.error('Linguatools API error:', error);
      throw error;
    }
  }
  
  // Free Dictionary API (supports some Dutch)
  async fetchFromFreeDictionary(word) {
    try {
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/nl/${encodeURIComponent(word)}`);
      
      if (!response.ok) {
        throw new Error(`Dictionary API request failed: ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data && data[0]) {
        const entry = data[0];
        const meaning = entry.meanings && entry.meanings[0];
        const definition = meaning && meaning.definitions && meaning.definitions[0];
        
        return {
          translation: 'unknown', // This API doesn't provide translations
          definition: definition ? definition.definition : `Nederlandse betekenis van "${word}"`,
          synonyms: definition && definition.synonyms ? definition.synonyms.slice(0, 3) : [],
          examples: definition && definition.example ? [definition.example] : this.generateExamples(word)
        };
      }
      
      throw new Error('No definition found');
      
    } catch (error) {
      console.error('Free Dictionary API error:', error);
      throw error;
    }
  }
  
  // MyMemory Translation API (free tier available)
  async fetchFromMyMemory(word) {
    try {
      const response = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=nl|en`
      );
      
      if (!response.ok) {
        throw new Error(`MyMemory API request failed: ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data.responseData && data.responseData.translatedText) {
        const translation = data.responseData.translatedText.toLowerCase();
        
        return {
          translation: translation,
          definition: this.generateDutchDefinition(word, translation),
          synonyms: this.generateSynonyms(word),
          examples: this.generateExamples(word)
        };
      }
      
      throw new Error('No translation found');
      
    } catch (error) {
      console.error('MyMemory API error:', error);
      throw error;
    }
  }
  
  // LibreTranslate API (self-hosted option)
  async fetchFromLibreTranslate(word) {
    const apiKey = this.apiKeys.libretranslate;
    const baseUrl = this.apiKeys.libretranslateUrl || 'https://libretranslate.de';
    
    try {
      const response = await fetch(`${baseUrl}/translate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: word,
          source: 'nl',
          target: 'en',
          format: 'text',
          api_key: apiKey || undefined
        })
      });
      
      if (!response.ok) {
        throw new Error(`LibreTranslate API request failed: ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data.translatedText) {
        const translation = data.translatedText.toLowerCase();
        
        return {
          translation: translation,
          definition: this.generateDutchDefinition(word, translation),
          synonyms: this.generateSynonyms(word),
          examples: this.generateExamples(word)
        };
      }
      
      throw new Error('No translation found');
      
    } catch (error) {
      console.error('LibreTranslate API error:', error);
      throw error;
    }
  }
  
  // Fallback: Enhanced mock data
  generateDutchDefinition(word, translation) {
    const definitionTemplates = [
      `Een Nederlands woord dat "${translation}" betekent.`,
      `Dit woord betekent "${translation}" in het Engels.`,
      `Nederlandse term voor "${translation}".`,
      `In het Nederlands gebruikt om "${translation}" aan te duiden.`
    ];
    
    return definitionTemplates[Math.floor(Math.random() * definitionTemplates.length)];
  }
  
  generateSynonyms(word) {
    // Basic synonym generation - in real implementation, this could use a thesaurus API
    const synonymMaps = {
      'huis': ['woning', 'verblijf', 'onderkomen'],
      'boek': ['werk', 'publicatie', 'uitgave'],
      'water': ['H2O', 'vocht', 'vloeistof'],
      'dag': ['etmaal', 'periode'],
      'koffie': ['koffiedrank'],
      'brood': ['baksel', 'tarweproduct'],
      'auto': ['voertuig', 'wagen'],
      'fiets': ['rijwiel', 'tweewieler'],
      'school': ['onderwijsinstelling', 'leerschool'],
      'werk': ['job', 'baan', 'functie']
    };
    
    return synonymMaps[word.toLowerCase()] || ['synoniem', 'alternatief woord'];
  }
  
  generateExamples(word) {
    const exampleTemplates = [
      `Ik zie de ${word} elke dag.`,
      `De ${word} is heel belangrijk.`,
      `We hebben een nieuwe ${word} gekocht.`,
      `Deze ${word} is anders dan de vorige.`,
      `Kun je de ${word} aan mij geven?`
    ];
    
    return [
      exampleTemplates[Math.floor(Math.random() * exampleTemplates.length)],
      `Het woord "${word}" wordt vaak gebruikt in Nederlandse zinnen.`,
      `Bijvoorbeeld: "${word}" speelt een rol in het dagelijks leven.`
    ];
  }
  
  // Main fetch method with fallbacks
  async fetchWordData(word) {
    const apis = [
      () => this.fetchFromMyMemory(word),          // Free, no key required
      () => this.fetchFromFreeDictionary(word),    // Free, no key required  
      () => this.fetchFromLibreTranslate(word),    // Free/Paid options
      () => this.fetchFromLinguatools(word),       // Requires RapidAPI key
    ];
    
    for (const apiCall of apis) {
      try {
        const result = await apiCall();
        if (result && result.translation !== 'unknown') {
          console.log('Successfully fetched from API');
          return result;
        }
      } catch (error) {
        console.warn('API call failed, trying next:', error.message);
        continue;
      }
    }
    
    // Final fallback to enhanced mock data
    console.log('All APIs failed, using enhanced mock data');
    return this.createEnhancedMockData(word);
  }
  
  createEnhancedMockData(word) {
    const mockData = {
      'huis': { translation: 'house', definition: 'Een gebouw waarin mensen wonen en leven.', synonyms: ['woning', 'verblijf', 'onderkomen'] },
      'boek': { translation: 'book', definition: 'Een verzameling geschreven of gedrukte pagina\'s die zijn samengebonden.', synonyms: ['werk', 'publicatie', 'uitgave'] },
      'water': { translation: 'water', definition: 'Een kleurloze, geurloze vloeistof die essentieel is voor het leven.', synonyms: ['H2O', 'vocht'] },
      'keuken': { translation: 'kitchen', definition: 'Een ruimte in het huis waar eten wordt bereid.', synonyms: ['kookruimte'] },
      'woonkamer': { translation: 'living room', definition: 'De hoofdruimte in een huis waar de familie samenkomt.', synonyms: ['zitkamer', 'salon'] },
      'tuin': { translation: 'garden', definition: 'Een stuk grond bij het huis waar planten groeien.', synonyms: ['hof'] },
      'fiets': { translation: 'bicycle', definition: 'Een voertuig met twee wielen dat je met je benen voortbeweegt.', synonyms: ['rijwiel', 'tweewieler'] },
      'school': { translation: 'school', definition: 'Een gebouw waar kinderen onderwijs krijgen.', synonyms: ['onderwijsinstelling'] },
      'dag': { translation: 'day', definition: 'Een periode van 24 uur van middernacht tot middernacht.', synonyms: ['etmaal'] },
      'koffie': { translation: 'coffee', definition: 'Een warme drank gemaakt van koffiebonen.', synonyms: ['koffiedrank'] }
    };
    
    const data = mockData[word.toLowerCase()];
    if (data) {
      return {
        ...data,
        examples: this.generateExamples(word)
      };
    }
    
    return {
      translation: 'unknown',
      definition: this.generateDutchDefinition(word, 'onbekend'),
      synonyms: this.generateSynonyms(word),
      examples: this.generateExamples(word)
    };
  }
}