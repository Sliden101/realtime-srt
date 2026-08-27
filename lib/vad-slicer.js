/**
 * High-Speed RMS Energy Voice Activity Detection (VAD) & Utterance Slicer
 * Features a circular pre-roll ring buffer (300ms) to ensure leading phonemes are preserved.
 */
export class VADSlicer {
  constructor(options = {}) {
    this.sampleRate = options.sampleRate || 16000;
    this.silenceThresholdDb = options.silenceThresholdDb !== undefined ? options.silenceThresholdDb : -40;
    this.silenceDurationMs = options.silenceDurationMs || 250;
    this.maxChunkDurationMs = options.maxChunkDurationMs || 2200;
    this.minChunkDurationMs = options.minChunkDurationMs || 600;
    this.onChunkReady = options.onChunkReady || (() => {});

    // Circular pre-roll buffer (300ms)
    this.preRollDurationMs = 300;
    this.preRollSize = Math.floor((this.sampleRate * this.preRollDurationMs) / 1000);
    this.preRollBuffer = new Float32Array(this.preRollSize);
    this.preRollIndex = 0;
    this.hasPreRollData = false;

    // Active speech tracking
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

    // Calculate RMS dB of the incoming sample block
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
        // Approximate start media time taking pre-roll into account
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

        // If silence duration exceeded, finalize utterance
        if (this.consecutiveSilenceMs >= this.silenceDurationMs) {
          this.flush(currentMediaTime);
        }
      } else {
        // Feed circular pre-roll buffer when not speaking
        for (let i = 0; i < samples.length; i++) {
          this.preRollBuffer[this.preRollIndex] = samples[i];
          this.preRollIndex = (this.preRollIndex + 1) % this.preRollSize;
        }
        this.hasPreRollData = true;
      }
    }

    // Force flush if max duration reached (to prevent buffering indefinitely during non-stop talking)
    const currentDurationMs = (this.currentChunkSamples / this.sampleRate) * 1000;
    if (currentDurationMs >= this.maxChunkDurationMs) {
      this.flush(currentMediaTime);
    }
  }

  flush(currentMediaTime = 0) {
    const durationMs = (this.currentChunkSamples / this.sampleRate) * 1000;
    if (durationMs < this.minChunkDurationMs) {
      // Discard noise bursts shorter than minimum duration
      this.resetChunk();
      return;
    }

    // Combine Pre-roll + Current chunk
    const totalSamples = this.preRollSize + this.currentChunkSamples;
    const combined = new Float32Array(totalSamples);

    let ptr = 0;
    if (this.hasPreRollData) {
      // Unroll ring buffer
      for (let i = this.preRollIndex; i < this.preRollSize; i++) combined[ptr++] = this.preRollBuffer[i];
      for (let i = 0; i < this.preRollIndex; i++) combined[ptr++] = this.preRollBuffer[i];
    }

    // Append speech blocks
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
      console.error('[VADSlicer] Error in onChunkReady callback:', err);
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
