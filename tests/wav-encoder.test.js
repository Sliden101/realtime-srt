import assert from 'node:assert';
import { encodeWAV, arrayBufferToBase64 } from '../lib/wav-encoder.js';

console.log('Testing WAV Encoder...');

// Test 1: Validate WAV Header structure
const sampleRate = 16000;
const testSamples = new Float32Array([0.0, 0.5, -0.5, 1.0, -1.0, 0.25, -0.25, 0.0]);
const wavBuffer = encodeWAV(testSamples, sampleRate);

assert.strictEqual(wavBuffer.byteLength, 44 + testSamples.length * 2, 'Total byte length should be 44 header + PCM data');

const view = new DataView(wavBuffer);
const readString = (offset, len) => {
  let s = '';
  for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
  return s;
};

// Check RIFF header
assert.strictEqual(readString(0, 4), 'RIFF', 'Magic RIFF tag');
assert.strictEqual(view.getUint32(4, true), 36 + testSamples.length * 2, 'Chunk size');
assert.strictEqual(readString(8, 4), 'WAVE', 'WAVE format tag');

// Check fmt subchunk
assert.strictEqual(readString(12, 4), 'fmt ', 'fmt subchunk tag');
assert.strictEqual(view.getUint32(16, true), 16, 'Subchunk1Size is 16 for PCM');
assert.strictEqual(view.getUint16(20, true), 1, 'AudioFormat 1 (PCM)');
assert.strictEqual(view.getUint16(22, true), 1, 'NumChannels 1 (Mono)');
assert.strictEqual(view.getUint32(24, true), 16000, 'SampleRate 16000');
assert.strictEqual(view.getUint32(28, true), 32000, 'ByteRate (16000 * 1 * 2)');
assert.strictEqual(view.getUint16(32, true), 2, 'BlockAlign 2');
assert.strictEqual(view.getUint16(34, true), 16, 'BitsPerSample 16');

// Check data subchunk
assert.strictEqual(readString(36, 4), 'data', 'data subchunk tag');
assert.strictEqual(view.getUint32(40, true), testSamples.length * 2, 'Data size');

// Check Int16 PCM samples conversion
assert.strictEqual(view.getInt16(44, true), 0, 'Sample 0 should be 0');
assert.ok(Math.abs(view.getInt16(46, true) - 16383) <= 1, 'Sample 0.5 should convert to ~16383');
assert.strictEqual(view.getInt16(50, true), 32767, 'Sample 1.0 clamped to 32767');
assert.strictEqual(view.getInt16(52, true), -32768, 'Sample -1.0 clamped to -32768');

// Test 2: Base64 conversion
const b64 = arrayBufferToBase64(wavBuffer);
assert.ok(typeof b64 === 'string' && b64.length > 0, 'Base64 string produced');

console.log('✓ WAV Encoder tests passed successfully!');
