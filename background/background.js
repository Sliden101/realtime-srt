import { EngineRouter } from './engine-router.js';

// Default Settings Schema
const DEFAULT_SETTINGS = {
  activeEngine: 'groq', // 'groq' | 'transformers' | 'gemini' | 'localhost'
  groqApiKey: '',
  geminiApiKey: '',
  localhostUrl: 'http://localhost:8000/v1/audio/translations',
  targetLanguage: 'en',
  enableSourceLanguage: false,
  autoStartOnWhitelist: true,
  whitelistDomains: [
    'youtube.com',
    'twitch.tv',
    'vimeo.com',
    'bilibili.com',
    'netflix.com',
    'coursera.org',
    'udemy.com',
    'x.com',
    'twitter.com'
  ],
  vadSilenceThresholdDb: -40,
  vadSilenceDurationMs: 250,
  maxChunkDurationMs: 2200,
  subtitleStyle: {
    fontSizePx: 22,
    fontColor: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    textShadow: true,
    dualLanguage: false
  }
};

const router = new EngineRouter();
let currentLiveSubtitles = [];

// Initialize default settings on install
browser.runtime.onInstalled.addListener(async () => {
  const existing = await browser.storage.local.get('settings');
  if (!existing.settings) {
    await browser.storage.local.set({ settings: DEFAULT_SETTINGS });
    console.log('[Background] Default settings initialized.');
  }
});

// Helper to get merged settings
async function getSettings() {
  const data = await browser.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
}

// Handle messages from content scripts and popup UI
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handleAsync = async () => {
    switch (message.type) {
      case 'GET_SETTINGS': {
        const settings = await getSettings();
        return { success: true, settings };
      }

      case 'SAVE_SETTINGS': {
        const current = await getSettings();
        const updated = { ...current, ...message.settings };
        await browser.storage.local.set({ settings: updated });
        return { success: true, settings: updated };
      }

      case 'TRANSLATE_AUDIO_CHUNK': {
        try {
          const settings = await getSettings();
          const { wavBase64, startMediaTime, endMediaTime, sequence } = message;

          const binaryStr = atob(wavBase64);
          const len = binaryStr.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }

          const result = await router.translate(bytes.buffer, settings);
          const translatedText = (result && result.text) ? result.text.trim() : '';
          const originalText = (result && result.originalText) ? result.originalText.trim() : null;

          if (translatedText.length > 0 || (originalText && originalText.length > 0)) {
            const cue = {
              id: sequence,
              start: startMediaTime,
              end: endMediaTime,
              text: translatedText,
              originalText: originalText,
              language: result.language || 'auto',
              timestamp: Date.now()
            };

            currentLiveSubtitles.push(cue);
            if (currentLiveSubtitles.length > 50) {
              currentLiveSubtitles.shift();
            }

            if (sender.tab && sender.tab.id) {
              browser.tabs.sendMessage(sender.tab.id, {
                type: 'RENDER_SUBTITLE_CUE',
                cue: cue
              }).catch(() => {});
            }

            return { success: true, cue: cue };
          }

          return { success: true, cue: null };
        } catch (err) {
          console.error('[Background] Chunk translation error:', err);
          return { success: false, error: err.message };
        }
      }

      case 'GET_LIVE_FEED': {
        return { success: true, subtitles: currentLiveSubtitles.slice(-10) };
      }

      case 'CLEAR_LIVE_FEED': {
        currentLiveSubtitles = [];
        router.resetContext();
        return { success: true };
      }

      default:
        return { success: false, error: `Unknown message type: ${message.type}` };
    }
  };

  handleAsync().then(sendResponse);
  return true;
});
