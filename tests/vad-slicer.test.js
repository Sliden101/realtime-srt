import assert from 'node:assert';
import { VADSlicer } from '../lib/vad-slicer.js';

console.log('Testing VAD Slicer...');

let dispatchedChunks = [];
const slicer = new VADSlicer({
  sampleRate: 16000,
  silenceThresholdDb: -40,
  silenceDurationMs: 250,
  maxChunkDurationMs: 2000,
  minChunkDurationMs: 300,
  onChunkReady: (chunk) => {
    dispatchedChunks.push(chunk);
  }
});

// Generate 0.5s of speech (-10dB tone)
const sampleRate = 16000;
const speechSamples = new Float32Array(Math.floor(sampleRate * 0.5));
for (let i = 0; i < speechSamples.length; i++) {
  speechSamples[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
}

// Generate 0.3s of silence (0.0)
const silenceSamples = new Float32Array(Math.floor(sampleRate * 0.3));

// Process in 4096-sample blocks
slicer.process(speechSamples.subarray(0, 4000), 1.0);
slicer.process(speechSamples.subarray(4000), 1.25);

// Feed silence -> should trigger silence flush at >= 250ms
slicer.process(silenceSamples, 1.55);

assert.strictEqual(dispatchedChunks.length, 1, 'Should have dispatched 1 speech chunk');
const chunk = dispatchedChunks[0];
assert.ok(chunk.samples.length > 0, 'Chunk contains samples');
assert.ok(chunk.durationMs >= 300, 'Chunk duration meets minimum');

console.log('✓ VAD Slicer tests passed successfully!');
