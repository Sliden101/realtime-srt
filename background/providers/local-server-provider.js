/**
 * Local / Self-Hosted Server Translation Provider (faster-whisper, whisper.cpp, Ollama)
 * Standard OpenAI-compatible audio translation endpoint.
 */
export async function translateWithLocalServer(wavArrayBuffer, serverUrl = 'http://localhost:8000/v1/audio/translations', promptContext = '') {
  const endpoint = (serverUrl && serverUrl.trim()) || 'http://localhost:8000/v1/audio/translations';

  const blob = new Blob([wavArrayBuffer], { type: 'audio/wav' });
  const formData = new FormData();
  formData.append('file', blob, 'audio.wav');
  formData.append('model', 'whisper-large-v3');
  formData.append('response_format', 'verbose_json');

  if (promptContext && promptContext.trim().length > 0) {
    formData.append('prompt', promptContext.trim().slice(-200));
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Local Server Error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  const text = (data.text || '').trim();
  const segments = (data.segments || []).map(s => ({
    start: s.start,
    end: s.end,
    text: (s.text || '').trim()
  }));

  return {
    text: text,
    segments: segments
  };
}
