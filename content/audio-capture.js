/**
 * Audio Capture Engine for HTML5 Media Elements in Firefox
 * Uses mozCaptureStream / captureStream and Web Audio graph to extract audio without muting playback.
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
  }

  attach(mediaElement) {
    if (!mediaElement) return false;
    if (this.mediaElement === mediaElement && this.isCapturing) return true;

    this.detach();
    this.mediaElement = mediaElement;

    try {
      // 1. Obtain MediaStream from element
      if (typeof mediaElement.mozCaptureStream === 'function') {
        this.mediaStream = mediaElement.mozCaptureStream();
      } else if (typeof mediaElement.captureStream === 'function') {
        this.mediaStream = mediaElement.captureStream();
      }

      if (!this.mediaStream || this.mediaStream.getAudioTracks().length === 0) {
        console.warn('[AudioCapture] No audio track found in media stream. Falling back to createMediaElementSource.');
        return this.attachViaElementSource(mediaElement);
      }

      // 2. Setup Web Audio Graph
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContextClass();

      this.sourceNode = this.audioCtx.createMediaStreamSource(this.mediaStream);
      this.setupProcessor();
      this.isCapturing = true;
      console.log('[AudioCapture] Successfully attached to media element via MediaStream.');
      return true;
    } catch (err) {
      console.warn('[AudioCapture] captureStream failed:', err, 'Trying createMediaElementSource...');
      return this.attachViaElementSource(mediaElement);
    }
  }

  attachViaElementSource(mediaElement) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }
      this.sourceNode = this.audioCtx.createMediaElementSource(mediaElement);
      
      // When using createMediaElementSource, we MUST route to audioCtx.destination so user can hear it!
      const gainNode = this.audioCtx.createGain();
      gainNode.gain.value = 1.0;
      this.sourceNode.connect(gainNode);
      gainNode.connect(this.audioCtx.destination);

      this.setupProcessor();
      this.isCapturing = true;
      console.log('[AudioCapture] Attached via createMediaElementSource.');
      return true;
    } catch (err) {
      console.error('[AudioCapture] Failed to capture audio from media element:', err);
      return false;
    }
  }

  setupProcessor() {
    const bufferSize = 4096;
    this.processorNode = this.audioCtx.createScriptProcessor(bufferSize, 1, 1);

    const nativeSampleRate = this.audioCtx.sampleRate;
    const targetRate = this.targetSampleRate;

    this.processorNode.onaudioprocess = (e) => {
      if (!this.isCapturing || (this.mediaElement && this.mediaElement.paused)) return;

      const inputData = e.inputBuffer.getChannelData(0);
      let resampledData;

      if (nativeSampleRate === targetRate) {
        resampledData = new Float32Array(inputData);
      } else {
        // Downsample to 16,000 Hz
        resampledData = this.downsample(inputData, nativeSampleRate, targetRate);
      }

      const currentTime = this.mediaElement ? this.mediaElement.currentTime : 0;
      this.onAudioProcess(resampledData, currentTime);
    };

    this.sourceNode.connect(this.processorNode);
    // Connect to a dummy gain to keep processor running without altering speaker output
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

  resume() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    this.isCapturing = true;
  }

  pause() {
    this.isCapturing = false;
  }

  detach() {
    this.isCapturing = false;
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      try {
        this.audioCtx.close();
      } catch (e) {}
      this.audioCtx = null;
    }
    this.mediaStream = null;
    this.mediaElement = null;
  }
}
