import { VADSlicer } from '../lib/vad-slicer.js';
import { encodeWAV, arrayBufferToBase64 } from '../lib/wav-encoder.js';

/**
 * AudioSlicer orchestrates VAD slicing and binary packaging of audio chunks.
 */
export class AudioSlicerManager {
  constructor(options = {}) {
    this.sampleRate = options.sampleRate || 16000;
    this.onChunkDispatched = options.onChunkDispatched || (() => {});
    
    this.vad = new VADSlicer({
      sampleRate: this.sampleRate,
      silenceThresholdDb: options.silenceThresholdDb || -40,
      silenceDurationMs: options.silenceDurationMs || 250,
      maxChunkDurationMs: options.maxChunkDurationMs || 2200,
      minChunkDurationMs: options.minChunkDurationMs || 600,
      onChunkReady: (chunk) => this.handleChunkReady(chunk)
    });

    this.chunkSequence = 0;
  }

  setSilenceThreshold(db) {
    this.vad.setSilenceThreshold(db);
  }

  processSamples(samples, mediaTime) {
    this.vad.process(samples, mediaTime);
  }

  handleChunkReady(chunk) {
    this.chunkSequence++;
    const wavBuffer = encodeWAV(chunk.samples, this.sampleRate);
    const wavBase64 = arrayBufferToBase64(wavBuffer);

    const payload = {
      sequence: this.chunkSequence,
      wavBase64: wavBase64,
      startMediaTime: chunk.startMediaTime,
      endMediaTime: chunk.endMediaTime,
      durationMs: chunk.durationMs
    };

    this.onChunkDispatched(payload);
  }

  flush(mediaTime) {
    this.vad.flush(mediaTime);
  }

  reset() {
    this.vad.reset();
    this.chunkSequence = 0;
  }
}
