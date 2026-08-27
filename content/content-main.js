import { MediaDetector } from './media-detector.js';
import { AudioCapture } from './audio-capture.js';
import { AudioSlicerManager } from './audio-slicer.js';
import { SubtitleOverlay } from './subtitle-overlay.js';
import { TrackInjector } from './track-injector.js';
import { SRTManager } from './srt-manager.js';

/**
 * Content Script Master Coordinator
 */
class RealtimeTransContent {
  constructor() {
    this.settings = null;
    this.isActive = false;
    this.mediaDetector = null;
    this.audioCapture = null;
    this.audioSlicer = null;
    this.overlay = null;
    this.trackInjector = null;
    this.srtManager = null;
    this.init();
  }

  async init() {
    // 1. Fetch initial settings from background store
    const res = await browser.runtime.sendMessage({ type: 'GET_SETTINGS' }).catch(() => null);
    this.settings = (res && res.settings) ? res.settings : {};

    // 2. Initialize Subsystems
    this.srtManager = new SRTManager();
    this.overlay = new SubtitleOverlay(this.settings.subtitleStyle || {});

    this.audioSlicer = new AudioSlicerManager({
      sampleRate: 16000,
      silenceThresholdDb: this.settings.vadSilenceThresholdDb ?? -40,
      silenceDurationMs: this.settings.vadSilenceDurationMs ?? 250,
      maxChunkDurationMs: this.settings.maxChunkDurationMs ?? 2200,
      onChunkDispatched: (chunk) => this.handleChunkDispatched(chunk)
    });

    this.audioCapture = new AudioCapture({
      targetSampleRate: 16000,
      onAudioProcess: (samples, mediaTime) => {
        if (this.isActive && this.audioSlicer) {
          this.audioSlicer.processSamples(samples, mediaTime);
        }
      }
    });

    this.mediaDetector = new MediaDetector({
      onMediaFound: (mediaEl) => this.handleMediaFound(mediaEl),
      onMediaPlay: (mediaEl) => this.handleMediaPlay(mediaEl),
      onMediaPause: (mediaEl) => this.handleMediaPause(mediaEl)
    });

    // 3. Check domain whitelist for auto-activation
    this.checkAutoStart();

    // 4. Setup message listener from popup/background
    this.setupMessageListener();

    console.log('[RealtimeTrans] Content script initialized on', window.location.hostname);
  }

  checkAutoStart() {
    if (!this.settings) return;
    const isWhitelisted = this.mediaDetector.isDomainWhitelisted(this.settings.whitelistDomains || []);
    if (isWhitelisted && this.settings.autoStartOnWhitelist) {
      console.log('[RealtimeTrans] Whitelisted domain detected. Auto-activating translation...');
      this.start();
    }
  }

  handleMediaFound(mediaEl) {
    if (this.isActive && !this.trackInjector) {
      this.trackInjector = new TrackInjector(mediaEl);
    }
  }

  handleMediaPlay(mediaEl) {
    if (this.isActive) {
      this.audioCapture.attach(mediaEl);
      if (!this.trackInjector) {
        this.trackInjector = new TrackInjector(mediaEl);
      }
    }
  }

  handleMediaPause(mediaEl) {
    if (this.isActive && this.audioSlicer) {
      this.audioSlicer.flush(mediaEl.currentTime);
    }
  }

  start() {
    this.isActive = true;
    const activeMedia = this.mediaDetector.getActiveMedia();
    if (activeMedia) {
      this.audioCapture.attach(activeMedia);
      this.trackInjector = new TrackInjector(activeMedia);
    }
    this.overlay.showCue("Real-Time Translation Active");
    console.log('[RealtimeTrans] Translation activated.');
  }

  stop() {
    this.isActive = false;
    if (this.audioCapture) {
      this.audioCapture.pause();
    }
    if (this.audioSlicer) {
      this.audioSlicer.reset();
    }
    console.log('[RealtimeTrans] Translation stopped.');
  }

  handleChunkDispatched(chunk) {
    if (!this.isActive) return;

    // Send WAV chunk to background router
    browser.runtime.sendMessage({
      type: 'TRANSLATE_AUDIO_CHUNK',
      wavBase64: chunk.wavBase64,
      startMediaTime: chunk.startMediaTime,
      endMediaTime: chunk.endMediaTime,
      sequence: chunk.sequence
    }).catch(err => {
      console.warn('[RealtimeTrans] Failed to send audio chunk to background:', err);
    });
  }

  renderCue(cue) {
    if (!cue || !cue.text) return;

    // 1. Render on Shadow DOM overlay
    this.overlay.showCue(cue.text, cue.originalText);

    // 2. Inject into native TextTrack (for Firefox PiP)
    if (this.trackInjector) {
      this.trackInjector.addCue(cue.start, cue.end, cue.text);
    }

    // 3. Accumulate in SRT manager
    if (this.srtManager) {
      this.srtManager.addCue(cue.start, cue.end, cue.text, cue.originalText);
    }
  }

  setupMessageListener() {
    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
      switch (message.type) {
        case 'RENDER_SUBTITLE_CUE':
          this.renderCue(message.cue);
          sendResponse({ success: true });
          break;

        case 'TOGGLE_CAPTURE':
          if (message.enabled) {
            this.start();
          } else {
            this.stop();
          }
          sendResponse({ success: true, isActive: this.isActive });
          break;

        case 'GET_STATUS': {
          const media = this.mediaDetector ? this.mediaDetector.getActiveMedia() : null;
          sendResponse({
            success: true,
            isActive: this.isActive,
            hasMedia: !!media,
            isWhitelisted: this.mediaDetector ? this.mediaDetector.isDomainWhitelisted(this.settings?.whitelistDomains || []) : false,
            domain: window.location.hostname,
            mediaInfo: media ? {
              paused: media.paused,
              currentTime: media.currentTime,
              duration: media.duration
            } : null
          });
          break;
        }

        case 'EXPORT_SRT': {
          if (this.srtManager) {
            const pageTitle = (document.title || 'subtitles').replace(/[^a-z0-9]/gi, '_').toLowerCase();
            const success = this.srtManager.exportSRTFile(`${pageTitle}_english.srt`);
            sendResponse({ success });
          } else {
            sendResponse({ success: false });
          }
          break;
        }

        case 'UPDATE_SETTINGS': {
          this.settings = message.settings;
          if (this.overlay && this.settings.subtitleStyle) {
            this.overlay.updateStyleOptions(this.settings.subtitleStyle);
          }
          if (this.audioSlicer && this.settings.vadSilenceThresholdDb !== undefined) {
            this.audioSlicer.setSilenceThreshold(this.settings.vadSilenceThresholdDb);
          }
          sendResponse({ success: true });
          break;
        }

        default:
          sendResponse({ success: false, error: 'Unknown message' });
      }
      return true;
    });
  }
}

// Instantiate content script coordinator
new RealtimeTransContent();
