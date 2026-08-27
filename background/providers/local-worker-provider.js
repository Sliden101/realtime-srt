/**
 * Local Worker Provider Bridge
 * Manages the In-Browser Transformers.js Web Worker thread.
 */
export class LocalWorkerProvider {
  constructor() {
    this.worker = null;
    this.pendingRequests = new Map();
    this.requestId = 0;
    this.isReady = false;
    this.initPromise = null;
  }

  init() {
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      try {
        const workerUrl = browser.runtime.getURL('background/workers/whisper-worker.js');
        this.worker = new Worker(workerUrl, { type: 'module' });

        this.worker.onmessage = (e) => {
          const { id, type, success, text, error, status, message } = e.data;

          if (type === 'STATUS') {
            console.log('[LocalWorkerStatus]', status, message);
            return;
          }

          if (type === 'INIT_COMPLETE') {
            this.isReady = success;
            if (success) resolve();
            else reject(new Error(error || 'Worker init failed'));
            return;
          }

          if (this.pendingRequests.has(id)) {
            const { resolve: reqResolve, reject: reqReject } = this.pendingRequests.get(id);
            this.pendingRequests.delete(id);
            if (success) {
              reqResolve({
                text: text || '',
                segments: [{ start: 0, end: 0, text: text || '' }]
              });
            } else {
              reqReject(new Error(error || 'Worker translation error'));
            }
          }
        };

        this.worker.onerror = (err) => {
          console.error('[WhisperWorker Error]', err);
          reject(err);
        };

        this.worker.postMessage({ type: 'INIT' });
      } catch (err) {
        reject(err);
      }
    });

    return this.initPromise;
  }

  async translate(wavArrayBuffer) {
    if (!this.worker) {
      await this.init();
    }

    // Extract Float32 samples from 16-bit PCM WAV ArrayBuffer (offset 44)
    const view = new DataView(wavArrayBuffer);
    const pcmByteLength = wavArrayBuffer.byteLength - 44;
    const numSamples = pcmByteLength / 2;
    const float32Samples = new Float32Array(numSamples);

    for (let i = 0; i < numSamples; i++) {
      const int16 = view.getInt16(44 + i * 2, true);
      float32Samples[i] = int16 < 0 ? int16 / 32768 : int16 / 32767;
    }

    const id = ++this.requestId;
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      this.worker.postMessage({
        id,
        type: 'TRANSLATE_AUDIO',
        audioData: float32Samples.buffer,
        sampleRate: 16000
      }, [float32Samples.buffer]);
    });
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.isReady = false;
      this.initPromise = null;
    }
  }
}
