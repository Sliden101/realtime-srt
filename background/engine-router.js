import { translateWithGroq } from './providers/groq-provider.js';
import { translateWithGemini } from './providers/gemini-provider.js';
import { translateWithLocalServer } from './providers/local-server-provider.js';
import { LocalWorkerProvider } from './providers/local-worker-provider.js';

/**
 * EngineRouter manages translation requests, rolling context chaining, and engine switching.
 */
export class EngineRouter {
  constructor() {
    this.localWorkerProvider = new LocalWorkerProvider();
    this.rollingPromptContext = '';
    this.maxContextWords = 15;
  }

  async translate(wavArrayBuffer, settings) {
    const engine = settings.activeEngine || 'groq';
    const includeSourceLanguage = !!(settings.enableSourceLanguage || settings.subtitleStyle?.dualLanguage);
    let result = null;

    try {
      if (engine === 'groq') {
        result = await translateWithGroq(
          wavArrayBuffer,
          settings.groqApiKey,
          this.rollingPromptContext,
          'whisper-large-v3-turbo',
          includeSourceLanguage
        );
      } else if (engine === 'transformers') {
        result = await this.localWorkerProvider.translate(wavArrayBuffer);
      } else if (engine === 'gemini') {
        result = await translateWithGemini(
          wavArrayBuffer,
          settings.geminiApiKey,
          this.rollingPromptContext,
          includeSourceLanguage
        );
      } else if (engine === 'localhost') {
        result = await translateWithLocalServer(
          wavArrayBuffer,
          settings.localhostUrl,
          this.rollingPromptContext
        );
      } else {
        throw new Error(`Unknown translation engine: ${engine}`);
      }

      // Update rolling context for grammatical sentence continuity
      if (result && result.text && result.text.length > 0) {
        this.updateContext(result.text);
      }

      return result;
    } catch (err) {
      console.error(`[EngineRouter] Translation failed using engine '${engine}':`, err);
      throw err;
    }
  }

  updateContext(newText) {
    const combined = (this.rollingPromptContext + ' ' + newText).trim();
    const words = combined.split(/\s+/);
    if (words.length > this.maxContextWords) {
      this.rollingPromptContext = words.slice(-this.maxContextWords).join(' ');
    } else {
      this.rollingPromptContext = combined;
    }
  }

  resetContext() {
    this.rollingPromptContext = '';
  }
}
