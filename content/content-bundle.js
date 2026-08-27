/**
 * RealTime Audio Trans - Self-Contained Content Script Bundle
 * Supports HTML5 Video Capture, System Loopback Audio (for DRM), Dual Subtitles, and Multi-Track SRT.
 */
(() => {
  if (window.__REALTIME_TRANS_INJECTED__) return;
  window.__REALTIME_TRANS_INJECTED__ = true;

  /* ==========================================================================
     1. WAV ENCODER
     ========================================================================== */
  function encodeWAV(samples, sampleRate = 16000) {
    const numChannels = 1;
    const bitsPerSample = 16;
    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = samples.length * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    function writeString(offset, str) {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    }

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');

    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);

    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }

    return buffer;
  }

  function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  /* ==========================================================================
     2. VAD SLICER & PRE-ROLL BUFFER
     ========================================================================== */
  class VADSlicer {
    constructor(options = {}) {
      this.sampleRate = options.sampleRate || 16000;
      this.silenceThresholdDb = options.silenceThresholdDb !== undefined ? options.silenceThresholdDb : -40;
      this.silenceDurationMs = options.silenceDurationMs || 250;
      this.maxChunkDurationMs = options.maxChunkDurationMs || 2200;
      this.minChunkDurationMs = options.minChunkDurationMs || 500;
      this.onChunkReady = options.onChunkReady || (() => {});

      this.preRollDurationMs = 300;
      this.preRollSize = Math.floor((this.sampleRate * this.preRollDurationMs) / 1000);
      this.preRollBuffer = new Float32Array(this.preRollSize);
      this.preRollIndex = 0;
      this.hasPreRollData = false;

      this.currentChunkBlocks = [];
      this.currentChunkSamples = 0;
      this.consecutiveSilenceMs = 0;
      this.isSpeaking = false;
      this.chunkStartMediaTime = 0;
    }

    setSilenceThreshold(db) {
      this.silenceThresholdDb = db;
    }

    process(samples, currentMediaTime = 0) {
      if (!samples || samples.length === 0) return;

      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        sum += samples[i] * samples[i];
      }
      const rms = Math.sqrt(sum / samples.length);
      const db = 20 * Math.log10(rms + 1e-9);
      const isSpeech = db > this.silenceThresholdDb;
      const blockDurationMs = (samples.length / this.sampleRate) * 1000;

      if (isSpeech) {
        if (!this.isSpeaking) {
          this.isSpeaking = true;
          this.chunkStartMediaTime = Math.max(0, currentMediaTime - (this.preRollDurationMs / 1000));
        }
        this.consecutiveSilenceMs = 0;
        this.currentChunkBlocks.push(new Float32Array(samples));
        this.currentChunkSamples += samples.length;
      } else {
        if (this.isSpeaking) {
          this.consecutiveSilenceMs += blockDurationMs;
          this.currentChunkBlocks.push(new Float32Array(samples));
          this.currentChunkSamples += samples.length;

          if (this.consecutiveSilenceMs >= this.silenceDurationMs) {
            this.flush(currentMediaTime);
          }
        } else {
          for (let i = 0; i < samples.length; i++) {
            this.preRollBuffer[this.preRollIndex] = samples[i];
            this.preRollIndex = (this.preRollIndex + 1) % this.preRollSize;
          }
          this.hasPreRollData = true;
        }
      }

      const currentDurationMs = (this.currentChunkSamples / this.sampleRate) * 1000;
      if (currentDurationMs >= this.maxChunkDurationMs) {
        this.flush(currentMediaTime);
      }
    }

    flush(currentMediaTime = 0) {
      const durationMs = (this.currentChunkSamples / this.sampleRate) * 1000;
      if (durationMs < this.minChunkDurationMs) {
        this.resetChunk();
        return;
      }

      const totalSamples = this.preRollSize + this.currentChunkSamples;
      const combined = new Float32Array(totalSamples);

      let ptr = 0;
      if (this.hasPreRollData) {
        for (let i = this.preRollIndex; i < this.preRollSize; i++) combined[ptr++] = this.preRollBuffer[i];
        for (let i = 0; i < this.preRollIndex; i++) combined[ptr++] = this.preRollBuffer[i];
      }

      for (const block of this.currentChunkBlocks) {
        combined.set(block, ptr);
        ptr += block.length;
      }

      const payload = {
        samples: combined.subarray(0, ptr),
        startMediaTime: this.chunkStartMediaTime,
        endMediaTime: currentMediaTime || (this.chunkStartMediaTime + (durationMs / 1000)),
        durationMs: durationMs
      };

      try {
        this.onChunkReady(payload);
      } catch (err) {
        console.error('[VADSlicer] Error in onChunkReady:', err);
      }

      this.resetChunk();
    }

    resetChunk() {
      this.currentChunkBlocks = [];
      this.currentChunkSamples = 0;
      this.isSpeaking = false;
      this.consecutiveSilenceMs = 0;
    }

    reset() {
      this.resetChunk();
      this.preRollBuffer.fill(0);
      this.preRollIndex = 0;
      this.hasPreRollData = false;
    }
  }

  /* ==========================================================================
     3. AUDIO CAPTURE ENGINE (DOM + SYSTEM LOOPBACK)
     ========================================================================== */
  class AudioCapture {
    constructor(options = {}) {
      this.targetSampleRate = options.targetSampleRate || 16000;
      this.onAudioProcess = options.onAudioProcess || (() => {});
      this.audioCtx = null;
      this.sourceNode = null;
      this.processorNode = null;
      this.mediaElement = null;
      this.isCapturing = false;
      this.mediaStream = null;
      this.isLoopback = false;
    }

    attach(mediaElement) {
      if (!mediaElement) return false;
      if (this.mediaElement === mediaElement && this.isCapturing && !this.isLoopback) {
        this.ensureAudioContextActive();
        return true;
      }

      this.detach();
      this.mediaElement = mediaElement;
      this.isLoopback = false;

      try {
        if (typeof mediaElement.mozCaptureStream === 'function') {
          this.mediaStream = mediaElement.mozCaptureStream();
        } else if (typeof mediaElement.captureStream === 'function') {
          this.mediaStream = mediaElement.captureStream();
        }

        if (!this.mediaStream || this.mediaStream.getAudioTracks().length === 0) {
          return this.attachViaElementSource(mediaElement);
        }

        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioContextClass();
        this.ensureAudioContextActive();

        this.sourceNode = this.audioCtx.createMediaStreamSource(this.mediaStream);
        this.setupProcessor();
        this.isCapturing = true;
        this.bindMediaEventListeners();
        return true;
      } catch (err) {
        return this.attachViaElementSource(mediaElement);
      }
    }

    attachViaElementSource(mediaElement) {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!this.audioCtx) {
          this.audioCtx = new AudioContextClass();
        }
        this.ensureAudioContextActive();

        this.sourceNode = this.audioCtx.createMediaElementSource(mediaElement);
        const gainNode = this.audioCtx.createGain();
        gainNode.gain.value = 1.0;
        this.sourceNode.connect(gainNode);
        gainNode.connect(this.audioCtx.destination);

        this.setupProcessor();
        this.isCapturing = true;
        this.bindMediaEventListeners();
        return true;
      } catch (err) {
        console.error('[AudioCapture] Failed to attach audio source:', err);
        return false;
      }
    }

    async attachLoopback() {
      this.detach();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 1
          }
        });

        this.mediaStream = stream;
        this.isLoopback = true;

        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioContextClass();
        this.ensureAudioContextActive();

        this.sourceNode = this.audioCtx.createMediaStreamSource(this.mediaStream);
        this.setupProcessor();
        this.isCapturing = true;
        return true;
      } catch (err) {
        console.warn('[AudioCapture] Loopback capture failed or permission denied:', err);
        return false;
      }
    }

    bindMediaEventListeners() {
      if (!this.mediaElement) return;
      const onPlay = () => this.ensureAudioContextActive();
      this.mediaElement.addEventListener('play', onPlay);
      this.mediaElement.addEventListener('playing', onPlay);
      this.mediaElement.addEventListener('timeupdate', onPlay, { once: true });
    }

    ensureAudioContextActive() {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    }

    setupProcessor() {
      const bufferSize = 4096;
      this.processorNode = this.audioCtx.createScriptProcessor(bufferSize, 1, 1);

      const nativeSampleRate = this.audioCtx.sampleRate;
      const targetRate = this.targetSampleRate;

      this.processorNode.onaudioprocess = (e) => {
        if (!this.isCapturing) return;
        if (!this.isLoopback && this.mediaElement && this.mediaElement.paused) return;

        const inputData = e.inputBuffer.getChannelData(0);
        let resampledData;

        if (nativeSampleRate === targetRate) {
          resampledData = new Float32Array(inputData);
        } else {
          resampledData = this.downsample(inputData, nativeSampleRate, targetRate);
        }

        const currentTime = this.mediaElement ? this.mediaElement.currentTime : (Date.now() / 1000);
        this.onAudioProcess(resampledData, currentTime);
      };

      this.sourceNode.connect(this.processorNode);
      const dummyGain = this.audioCtx.createGain();
      dummyGain.gain.value = 0;
      this.processorNode.connect(dummyGain);
      dummyGain.connect(this.audioCtx.destination);
    }

    downsample(buffer, fromRate, toRate) {
      if (fromRate === toRate) return buffer;
      const ratio = fromRate / toRate;
      const newLength = Math.round(buffer.length / ratio);
      const result = new Float32Array(newLength);
      let offsetResult = 0;
      let offsetBuffer = 0;

      while (offsetResult < result.length) {
        const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
        let accum = 0;
        let count = 0;
        for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
          accum += buffer[i];
          count++;
        }
        result[offsetResult] = count > 0 ? accum / count : 0;
        offsetResult++;
        offsetBuffer = nextOffsetBuffer;
      }
      return result;
    }

    pause() {
      this.isCapturing = false;
    }

    detach() {
      this.isCapturing = false;
      this.isLoopback = false;
      if (this.processorNode) {
        this.processorNode.disconnect();
        this.processorNode.onaudioprocess = null;
        this.processorNode = null;
      }
      if (this.sourceNode) {
        this.sourceNode.disconnect();
        this.sourceNode = null;
      }
      if (this.mediaStream) {
        this.mediaStream.getTracks().forEach(t => t.stop());
        this.mediaStream = null;
      }
      if (this.audioCtx && this.audioCtx.state !== 'closed') {
        try {
          this.audioCtx.close();
        } catch (e) {}
        this.audioCtx = null;
      }
      this.mediaElement = null;
    }
  }

  /* ==========================================================================
     4. SHADOW DOM DUAL SUBTITLE OVERLAY
     ========================================================================== */
  class SubtitleOverlay {
    constructor(styleOptions = {}) {
      this.styleOptions = {
        fontSizePx: 22,
        fontColor: '#FFFFFF',
        backgroundColor: 'rgba(0, 0, 0, 0.78)',
        textShadow: true,
        dualLanguage: false,
        ...styleOptions
      };

      this.host = document.createElement('div');
      this.host.id = 'realtime-trans-overlay-host';
      this.shadow = this.host.attachShadow({ mode: 'open' });

      this.container = document.createElement('div');
      this.container.className = 'subtitles-container';

      this.textWrapper = document.createElement('div');
      this.textWrapper.className = 'subtitles-stack';

      this.originalPill = document.createElement('div');
      this.originalPill.className = 'subtitle-box source-box';
      this.originalPill.style.display = 'none';

      this.translatedPill = document.createElement('div');
      this.translatedPill.className = 'subtitle-box translated-box';

      this.textWrapper.appendChild(this.originalPill);
      this.textWrapper.appendChild(this.translatedPill);
      this.container.appendChild(this.textWrapper);

      this.styleElement = document.createElement('style');
      this.updateStyles();

      this.shadow.appendChild(this.styleElement);
      this.shadow.appendChild(this.container);

      this.fadeTimeout = null;
      this.initDragPhysics();
      this.initFullscreenWatcher();
      this.mount();
    }

    mount() {
      const fsEl = document.fullscreenElement || document.mozFullScreenElement;
      if (fsEl) {
        fsEl.appendChild(this.host);
      } else {
        (document.body || document.documentElement).appendChild(this.host);
      }
    }

    updateStyleOptions(newOptions) {
      this.styleOptions = { ...this.styleOptions, ...newOptions };
      this.updateStyles();
    }

    updateStyles() {
      const { fontSizePx, fontColor, backgroundColor, textShadow, dualLanguage } = this.styleOptions;
      
      this.styleElement.textContent = `
        :host {
          all: initial;
          pointer-events: none;
        }
        .subtitles-container {
          position: fixed;
          bottom: 12%;
          left: 50%;
          transform: translateX(-50%);
          z-index: 2147483647;
          pointer-events: auto;
          cursor: grab;
          user-select: none;
          max-width: 88%;
          text-align: center;
          transition: transform 0.15s ease-out;
        }
        .subtitles-container:active {
          cursor: grabbing;
        }
        .subtitles-stack {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          transition: opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .subtitles-stack.faded {
          opacity: 0;
          transform: translateY(8px);
          pointer-events: none;
        }
        .subtitle-box {
          display: inline-block;
          background: ${backgroundColor || 'rgba(0, 0, 0, 0.78)'};
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          color: ${fontColor || '#FFFFFF'};
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          font-size: ${fontSizePx || 22}px;
          font-weight: 600;
          line-height: 1.35;
          padding: 8px 18px;
          border-radius: 8px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.1);
          text-shadow: ${textShadow ? '0 2px 4px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.9)' : 'none'};
          word-wrap: break-word;
          max-width: 100%;
        }
        .source-box {
          font-size: ${(fontSizePx || 22) * 0.92}px;
          color: #E2E8F0;
          border-left: 3px solid #6366F1;
        }
        .translated-box {
          border-left: 3px solid #10B981;
        }
      `;

      if (this.originalPill) {
        this.originalPill.style.display = dualLanguage ? 'inline-block' : 'none';
      }
    }

    showCue(text, originalText = null) {
      if (!text && !originalText) return;

      if (text && text.trim().length > 0) {
        this.translatedPill.textContent = text.trim();
        this.translatedPill.style.display = 'inline-block';
      } else {
        this.translatedPill.style.display = 'none';
      }

      if (originalText && originalText.trim().length > 0 && (this.styleOptions.dualLanguage || originalText !== text)) {
        this.originalPill.textContent = originalText.trim();
        this.originalPill.style.display = this.styleOptions.dualLanguage ? 'inline-block' : 'none';
      } else {
        this.originalPill.style.display = 'none';
      }

      this.textWrapper.classList.remove('faded');

      clearTimeout(this.fadeTimeout);
      this.fadeTimeout = setTimeout(() => {
        this.textWrapper.classList.add('faded');
      }, 4500);
    }

    initFullscreenWatcher() {
      const onFs = () => {
        const fsEl = document.fullscreenElement || document.mozFullScreenElement;
        if (fsEl) {
          fsEl.appendChild(this.host);
        } else {
          (document.body || document.documentElement).appendChild(this.host);
        }
      };

      document.addEventListener('fullscreenchange', onFs);
      document.addEventListener('mozfullscreenchange', onFs);
    }

    initDragPhysics() {
      let isDragging = false;
      let startX = 0, startY = 0;
      let initialLeft = 0, initialTop = 0;

      this.container.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = this.container.getBoundingClientRect();
        initialLeft = rect.left;
        initialTop = rect.top;
        e.preventDefault();
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        this.container.style.left = `${initialLeft + dx + (this.container.offsetWidth / 2)}px`;
        this.container.style.top = `${initialTop + dy}px`;
        this.container.style.bottom = 'auto';
        this.container.style.transform = 'translateX(-50%)';
      });

      window.addEventListener('mouseup', () => {
        isDragging = false;
      });
    }
  }

  /* ==========================================================================
     5. NATIVE TEXTTRACK & PIP INJECTOR
     ========================================================================== */
  class TrackInjector {
    constructor(mediaElement) {
      this.mediaElement = mediaElement;
      this.englishTrack = null;
      this.sourceTrack = null;
      this.initTracks();
    }

    initTracks() {
      if (!this.mediaElement || typeof this.mediaElement.addTextTrack !== 'function') return;

      try {
        for (let i = 0; i < this.mediaElement.textTracks.length; i++) {
          const t = this.mediaElement.textTracks[i];
          if (t.label === 'English (AI Live)') this.englishTrack = t;
          if (t.label === 'Original Audio (AI)') this.sourceTrack = t;
        }

        if (!this.englishTrack) {
          this.englishTrack = this.mediaElement.addTextTrack('subtitles', 'English (AI Live)', 'en');
          this.englishTrack.mode = 'showing';
        }

        if (!this.sourceTrack) {
          this.sourceTrack = this.mediaElement.addTextTrack('subtitles', 'Original Audio (AI)', 'auto');
          this.sourceTrack.mode = 'hidden';
        }
      } catch (err) {
        console.warn('[TrackInjector] Error initializing text tracks:', err);
      }
    }

    addCue(startSec, endSec, englishText, originalText = null) {
      if (typeof VTTCue === 'undefined') return;

      const start = Math.max(0, startSec);
      const end = Math.max(start + 2.5, endSec);

      try {
        if (this.englishTrack && englishText && englishText.trim().length > 0) {
          const cueEn = new VTTCue(start, end, englishText.trim());
          cueEn.id = `en-${Date.now()}`;
          cueEn.align = 'center';
          cueEn.line = -2;
          this.englishTrack.addCue(cueEn);
        }

        if (this.sourceTrack && originalText && originalText.trim().length > 0) {
          const cueOrig = new VTTCue(start, end, originalText.trim());
          cueOrig.id = `orig-${Date.now()}`;
          cueOrig.align = 'center';
          cueOrig.line = -3;
          this.sourceTrack.addCue(cueOrig);
        }
      } catch (err) {
        console.warn('[TrackInjector] Error adding VTTCue:', err);
      }
    }
  }

  /* ==========================================================================
     6. MULTI-TRACK SRT / WEBVTT MANAGER & EXPORTER
     ========================================================================== */
  class SRTManager {
    constructor() {
      this.cues = [];
    }

    addCue(startSec, endSec, text, originalText = null) {
      if ((!text || text.trim().length === 0) && (!originalText || originalText.trim().length === 0)) {
        return null;
      }

      const cue = {
        index: this.cues.length + 1,
        startSec: Math.max(0, startSec),
        endSec: Math.max(startSec + 1.5, endSec),
        text: (text || '').trim(),
        originalText: (originalText || '').trim() || null
      };

      this.cues.push(cue);
      return cue;
    }

    formatTimecode(seconds, isVTT = false) {
      const totalMs = Math.round(seconds * 1000);
      const hrs = Math.floor(totalMs / 3600000);
      const mins = Math.floor((totalMs % 3600000) / 60000);
      const secs = Math.floor((totalMs % 60000) / 1000);
      const ms = totalMs % 1000;

      const pad = (n, len = 2) => String(n).padStart(len, '0');
      const separator = isVTT ? '.' : ',';

      return `${pad(hrs)}:${pad(mins)}:${pad(secs)}${separator}${pad(ms, 3)}`;
    }

    generateEnglishSRT() {
      const valid = this.cues.filter(c => c.text && c.text.length > 0);
      if (valid.length === 0) return '';
      return valid.map((cue, i) => {
        const startStr = this.formatTimecode(cue.startSec, false);
        const endStr = this.formatTimecode(cue.endSec, false);
        return `${i + 1}\n${startStr} --> ${endStr}\n${cue.text}\n`;
      }).join('\n');
    }

    generateOriginalSRT() {
      const valid = this.cues.filter(c => c.originalText && c.originalText.length > 0);
      if (valid.length === 0) return '';
      return valid.map((cue, i) => {
        const startStr = this.formatTimecode(cue.startSec, false);
        const endStr = this.formatTimecode(cue.endSec, false);
        return `${i + 1}\n${startStr} --> ${endStr}\n${cue.originalText}\n`;
      }).join('\n');
    }

    generateDualSRT() {
      if (this.cues.length === 0) return '';
      return this.cues.map((cue, i) => {
        const startStr = this.formatTimecode(cue.startSec, false);
        const endStr = this.formatTimecode(cue.endSec, false);
        let content = '';
        if (cue.originalText && cue.text && cue.originalText !== cue.text) {
          content = `${cue.originalText}\n${cue.text}`;
        } else {
          content = cue.text || cue.originalText || '';
        }
        return `${i + 1}\n${startStr} --> ${endStr}\n${content}\n`;
      }).join('\n');
    }

    downloadFile(content, filename) {
      if (!content || content.trim().length === 0) {
        alert('No subtitles recorded for this track yet.');
        return false;
      }
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return true;
    }

    exportEnglishSRTFile(filename = 'subtitles_english.srt') {
      return this.downloadFile(this.generateEnglishSRT(), filename);
    }

    exportOriginalSRTFile(filename = 'subtitles_source.srt') {
      return this.downloadFile(this.generateOriginalSRT(), filename);
    }

    exportDualSRTFile(filename = 'subtitles_bilingual.srt') {
      return this.downloadFile(this.generateDualSRT(), filename);
    }
  }

  /* ==========================================================================
     7. MEDIA DETECTOR & DOM OBSERVER
     ========================================================================== */
  class MediaDetector {
    constructor(options = {}) {
      this.onMediaFound = options.onMediaFound || (() => {});
      this.onMediaPlay = options.onMediaPlay || (() => {});
      this.onMediaPause = options.onMediaPause || (() => {});
      this.activeMedia = null;
      this.knownElements = new Set();

      this.initObserver();
      this.scan();
    }

    scan() {
      const mediaElements = Array.from(document.querySelectorAll('video, audio'));
      mediaElements.forEach(el => this.registerElement(el));

      const playing = mediaElements.find(m => !m.paused && m.currentTime > 0);
      if (playing) {
        this.setActiveMedia(playing);
      } else if (mediaElements.length > 0 && !this.activeMedia) {
        this.setActiveMedia(mediaElements[0]);
      }
    }

    registerElement(mediaEl) {
      if (this.knownElements.has(mediaEl)) return;
      this.knownElements.add(mediaEl);

      mediaEl.addEventListener('play', () => {
        this.setActiveMedia(mediaEl);
        this.onMediaPlay(mediaEl);
      });

      mediaEl.addEventListener('playing', () => {
        this.setActiveMedia(mediaEl);
        this.onMediaPlay(mediaEl);
      });

      mediaEl.addEventListener('pause', () => {
        if (this.activeMedia === mediaEl) {
          this.onMediaPause(mediaEl);
        }
      });

      this.onMediaFound(mediaEl);
    }

    setActiveMedia(mediaEl) {
      this.activeMedia = mediaEl;
    }

    getActiveMedia() {
      if (this.activeMedia && document.contains(this.activeMedia)) {
        return this.activeMedia;
      }
      const playing = Array.from(document.querySelectorAll('video, audio')).find(m => !m.paused);
      if (playing) {
        this.activeMedia = playing;
        return playing;
      }
      return document.querySelector('video') || document.querySelector('audio');
    }

    hasDrmKeys() {
      const media = this.getActiveMedia();
      if (!media) return false;
      return !!(media.mediaKeys || media.webkitMediaKeys);
    }

    isDomainWhitelisted(whitelistDomains = []) {
      const currentHost = window.location.hostname.toLowerCase();
      return whitelistDomains.some(domain => {
        const clean = domain.toLowerCase().trim();
        return currentHost === clean || currentHost.endsWith('.' + clean);
      });
    }

    initObserver() {
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === 1) {
              if (node.tagName === 'VIDEO' || node.tagName === 'AUDIO') {
                this.registerElement(node);
              } else if (node.querySelectorAll) {
                const children = node.querySelectorAll('video, audio');
                children.forEach(c => this.registerElement(c));
              }
            }
          }
        }
      });

      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true
      });
    }
  }

  /* ==========================================================================
     8. MASTER CONTENT COORDINATOR
     ========================================================================== */
  class RealtimeTransCoordinator {
    constructor() {
      this.settings = null;
      this.isActive = false;
      this.audioSourceMode = 'mediaElement'; // 'mediaElement' | 'loopback'
      this.mediaDetector = null;
      this.audioCapture = null;
      this.vad = null;
      this.overlay = null;
      this.trackInjector = null;
      this.srtManager = null;
      this.chunkSequence = 0;

      this.init();
    }

    async init() {
      const res = await browser.runtime.sendMessage({ type: 'GET_SETTINGS' }).catch(() => null);
      this.settings = (res && res.settings) ? res.settings : {};
      this.audioSourceMode = this.settings.audioSourceMode || 'mediaElement';

      this.srtManager = new SRTManager();
      this.overlay = new SubtitleOverlay(this.settings.subtitleStyle || {});

      this.vad = new VADSlicer({
        sampleRate: 16000,
        silenceThresholdDb: this.settings.vadSilenceThresholdDb ?? -40,
        silenceDurationMs: this.settings.vadSilenceDurationMs ?? 250,
        maxChunkDurationMs: this.settings.maxChunkDurationMs ?? 2200,
        onChunkReady: (chunk) => this.handleChunkReady(chunk)
      });

      this.audioCapture = new AudioCapture({
        targetSampleRate: 16000,
        onAudioProcess: (samples, mediaTime) => {
          if (this.isActive && this.vad) {
            this.vad.process(samples, mediaTime);
          }
        }
      });

      this.mediaDetector = new MediaDetector({
        onMediaFound: (el) => this.handleMediaFound(el),
        onMediaPlay: (el) => this.handleMediaPlay(el),
        onMediaPause: (el) => this.handleMediaPause(el)
      });

      this.checkAutoStart();
      this.setupMessageListener();
    }

    checkAutoStart() {
      if (!this.settings) return;
      const isWhitelisted = this.mediaDetector.isDomainWhitelisted(this.settings.whitelistDomains || []);
      if (isWhitelisted && this.settings.autoStartOnWhitelist) {
        this.start();
      }
    }

    handleMediaFound(mediaEl) {
      if (this.isActive && !this.trackInjector && this.audioSourceMode === 'mediaElement') {
        this.trackInjector = new TrackInjector(mediaEl);
      }
    }

    handleMediaPlay(mediaEl) {
      if (this.isActive && this.audioSourceMode === 'mediaElement') {
        this.audioCapture.attach(mediaEl);
        if (!this.trackInjector) {
          this.trackInjector = new TrackInjector(mediaEl);
        }
      }
    }

    handleMediaPause(mediaEl) {
      if (this.isActive && this.vad && this.audioSourceMode === 'mediaElement') {
        this.vad.flush(mediaEl.currentTime);
      }
    }

    async start() {
      this.isActive = true;
      if (this.audioSourceMode === 'loopback') {
        const success = await this.audioCapture.attachLoopback();
        if (success) {
          this.overlay.showCue("🎙️ System Audio Loopback Active");
        } else {
          this.overlay.showCue("Microphone / Loopback permission required");
        }
      } else {
        const activeMedia = this.mediaDetector.getActiveMedia();
        if (activeMedia) {
          this.audioCapture.attach(activeMedia);
          this.trackInjector = new TrackInjector(activeMedia);
        }
        this.overlay.showCue("Real-Time Translation Active");
      }
    }

    stop() {
      this.isActive = false;
      if (this.audioCapture) {
        this.audioCapture.pause();
      }
      if (this.vad) {
        this.vad.reset();
      }
    }

    handleChunkReady(chunk) {
      if (!this.isActive) return;
      this.chunkSequence++;

      const wavBuffer = encodeWAV(chunk.samples, 16000);
      const wavBase64 = arrayBufferToBase64(wavBuffer);

      browser.runtime.sendMessage({
        type: 'TRANSLATE_AUDIO_CHUNK',
        wavBase64: wavBase64,
        startMediaTime: chunk.startMediaTime,
        endMediaTime: chunk.endMediaTime,
        sequence: this.chunkSequence
      }).catch(() => {});
    }

    renderCue(cue) {
      if (!cue || (!cue.text && !cue.originalText)) return;
      this.overlay.showCue(cue.text, cue.originalText);
      if (this.trackInjector) {
        this.trackInjector.addCue(cue.start, cue.end, cue.text, cue.originalText);
      }
      if (this.srtManager) {
        this.srtManager.addCue(cue.start, cue.end, cue.text, cue.originalText);
      }
    }

    setupMessageListener() {
      browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const pageTitle = (document.title || 'subtitles').replace(/[^a-z0-9]/gi, '_').toLowerCase();

        switch (message.type) {
          case 'RENDER_SUBTITLE_CUE':
            this.renderCue(message.cue);
            sendResponse({ success: true });
            break;

          case 'TOGGLE_CAPTURE':
            if (message.enabled) this.start();
            else this.stop();
            sendResponse({ success: true, isActive: this.isActive });
            break;

          case 'SET_AUDIO_SOURCE':
            this.audioSourceMode = message.sourceMode;
            if (this.isActive) {
              this.start();
            }
            sendResponse({ success: true, sourceMode: this.audioSourceMode });
            break;

          case 'GET_STATUS': {
            const media = this.mediaDetector ? this.mediaDetector.getActiveMedia() : null;
            const hasDrm = this.mediaDetector ? this.mediaDetector.hasDrmKeys() : false;
            sendResponse({
              success: true,
              isActive: this.isActive,
              hasMedia: !!media,
              hasDrm: hasDrm,
              isLoopback: this.audioCapture ? this.audioCapture.isLoopback : false,
              sourceMode: this.audioSourceMode,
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

          case 'EXPORT_ENGLISH_SRT': {
            const success = this.srtManager ? this.srtManager.exportEnglishSRTFile(`${pageTitle}_english.srt`) : false;
            sendResponse({ success });
            break;
          }

          case 'EXPORT_ORIGINAL_SRT': {
            const success = this.srtManager ? this.srtManager.exportOriginalSRTFile(`${pageTitle}_source.srt`) : false;
            sendResponse({ success });
            break;
          }

          case 'EXPORT_DUAL_SRT': {
            const success = this.srtManager ? this.srtManager.exportDualSRTFile(`${pageTitle}_bilingual.srt`) : false;
            sendResponse({ success });
            break;
          }

          case 'UPDATE_SETTINGS': {
            this.settings = message.settings;
            if (this.settings.audioSourceMode) {
              this.audioSourceMode = this.settings.audioSourceMode;
            }
            if (this.overlay && this.settings.subtitleStyle) {
              this.overlay.updateStyleOptions(this.settings.subtitleStyle);
            }
            if (this.vad && this.settings.vadSilenceThresholdDb !== undefined) {
              this.vad.setSilenceThreshold(this.settings.vadSilenceThresholdDb);
            }
            sendResponse({ success: true });
            break;
          }

          default:
            sendResponse({ success: false });
        }
        return true;
      });
    }
  }

  new RealtimeTransCoordinator();
})();
