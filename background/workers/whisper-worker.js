/**
 * In-Browser Whisper Web Worker (WebGPU / WASM)
 * Powered by @huggingface/transformers
 * Runs 100% locally and offline without sending audio data over the network.
 */

let pipelineInstance = null;
let isInitializing = false;

async function getTranscriber() {
  if (pipelineInstance) return pipelineInstance;
  if (isInitializing) {
    while (isInitializing) {
      await new Promise(r => setTimeout(r, 100));
    }
    return pipelineInstance;
  }

  isInitializing = true;
  self.postMessage({ type: 'STATUS', status: 'loading_model', message: 'Loading In-Browser Whisper model...' });

  try {
    // Dynamically import transformers.js from CDN for browser extensions
    const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3');
    
    // Configure environment
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    // Attempt WebGPU first, then automatically falls back to WASM
    pipelineInstance = await pipeline(
      'automatic-speech-recognition',
      'onnx-community/whisper-tiny',
      {
        device: 'webgpu', // Gracefully falls back to 'wasm' if WebGPU is not supported
        dtype: 'fp32'
      }
    );

    self.postMessage({ type: 'STATUS', status: 'ready', message: 'Model loaded and ready.' });
  } catch (err) {
    console.warn('[WhisperWorker] WebGPU init failed, attempting WASM fallback...', err);
    try {
      const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3');
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      pipelineInstance = await pipeline(
        'automatic-speech-recognition',
        'onnx-community/whisper-tiny',
        {
          device: 'wasm',
          dtype: 'q8'
        }
      );
      self.postMessage({ type: 'STATUS', status: 'ready', message: 'Model loaded (WASM).' });
    } catch (fallbackErr) {
      self.postMessage({ type: 'STATUS', status: 'error', error: fallbackErr.message });
      throw fallbackErr;
    }
  } finally {
    isInitializing = false;
  }

  return pipelineInstance;
}

self.onmessage = async (e) => {
  const { id, type, audioData, sampleRate = 16000 } = e.data;

  if (type === 'INIT') {
    try {
      await getTranscriber();
      self.postMessage({ id, type: 'INIT_COMPLETE', success: true });
    } catch (err) {
      self.postMessage({ id, type: 'INIT_COMPLETE', success: false, error: err.message });
    }
    return;
  }

  if (type === 'TRANSLATE_AUDIO') {
    try {
      const transcriber = await getTranscriber();
      const float32Samples = new Float32Array(audioData);

      const output = await transcriber(float32Samples, {
        task: 'translate',
        sampling_rate: sampleRate,
        chunk_length_s: 30,
        return_timestamps: false
      });

      const text = (output.text || '').trim();
      self.postMessage({
        id,
        type: 'TRANSLATION_RESULT',
        success: true,
        text: text
      });
    } catch (err) {
      self.postMessage({
        id,
        type: 'TRANSLATION_RESULT',
        success: false,
        error: err.message
      });
    }
  }
};
