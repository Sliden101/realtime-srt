/**
 * Ultra-fast In-Memory RIFF WAV Encoder
 * Converts Float32Array PCM samples to 16-bit Mono 16kHz WAV ArrayBuffer
 */
export function encodeWAV(samples, sampleRate = 16000) {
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

  // 1. RIFF Header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true); // ChunkSize: 4 + (8 + SubChunk1Size) + (8 + SubChunk2Size)
  writeString(8, 'WAVE');

  // 2. "fmt " Subchunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);             // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true);              // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);    // NumChannels (1 = Mono)
  view.setUint32(24, sampleRate, true);     // SampleRate (16000)
  view.setUint32(28, byteRate, true);       // ByteRate
  view.setUint16(32, blockAlign, true);     // BlockAlign (2)
  view.setUint16(34, bitsPerSample, true);  // BitsPerSample (16)

  // 3. "data" Subchunk
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // 4. PCM 16-bit Audio Data
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return buffer;
}

/**
 * Helper to convert Float32Array into a base64 Data URL or ArrayBuffer for messaging
 */
export function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
