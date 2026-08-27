/**
 * Audio Capture Engine for HTML5 Media Elements & System Audio Loopback
 * Supports DOM video capture (YouTube/Twitch) and System Loopback/Mic capture (Netflix/DRM).
 */
export class AudioCapture {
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
      console.log('[AudioCapture] System Loopback/Mic capture attached.');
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
