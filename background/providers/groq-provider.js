/**
 * Groq Whisper Cloud Translation & Transcription Provider
 * Supports ultra-fast English translation and original source language transcription.
 */
export async function translateWithGroq(wavArrayBuffer, apiKey, promptContext = '', model = 'whisper-large-v3-turbo', includeSourceLanguage = false) {
  if (!apiKey) {
    throw new Error('Groq API Key is missing. Please set your free Groq API key in the extension settings or popup.');
  }

  const createFormData = (taskEndpoint) => {
    const blob = new Blob([wavArrayBuffer], { type: 'audio/wav' });
    const formData = new FormData();
    formData.append('file', blob, 'audio.wav');
    formData.append('model', model);
    formData.append('response_format', 'verbose_json');
    formData.append('temperature', '0.0');
    if (promptContext && promptContext.trim().length > 0) {
      formData.append('prompt', promptContext.trim().slice(-200));
    }
    return formData;
  };

  const fetchGroq = async (endpoint, formData) => {
    let attempts = 0;
    const maxAttempts = 2;
    while (attempts < maxAttempts) {
      attempts++;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey.trim()}`
          },
          body: formData
        });

        if (res.status === 429 && attempts < maxAttempts) {
          await new Promise(r => setTimeout(r, 400));
          continue;
        }

        if (!res.ok) {
          const errorBody = await res.text();
          let parsedMsg = errorBody;
          try {
            const errJson = JSON.parse(errorBody);
            parsedMsg = errJson.error?.message || errorBody;
          } catch (e) {}
          throw new Error(`Groq API Error (${res.status}): ${parsedMsg}`);
        }

        return await res.json();
      } catch (netErr) {
        if (attempts >= maxAttempts) throw netErr;
        await new Promise(r => setTimeout(r, 300));
      }
    }
  };

  // If source language requested, query both translations and transcriptions concurrently
  if (includeSourceLanguage) {
    const [transData, origData] = await Promise.all([
      fetchGroq('https://api.groq.com/openai/v1/audio/translations', createFormData('translations')),
      fetchGroq('https://api.groq.com/openai/v1/audio/transcriptions', createFormData('transcriptions')).catch(err => {
        console.warn('[GroqProvider] Source transcription failed, continuing with translation only:', err);
        return null;
      })
    ]);

    const englishText = (transData?.text || '').trim();
    const originalText = (origData?.text || '').trim();
    const detectedLanguage = origData?.language || 'auto';

    return {
      text: englishText,
      originalText: originalText || englishText,
      language: detectedLanguage,
      segments: transData?.segments || []
    };
  }

  // Standard English translation only
  const data = await fetchGroq('https://api.groq.com/openai/v1/audio/translations', createFormData('translations'));
  const text = (data.text || '').trim();
  const segments = (data.segments || []).map(s => ({
    start: s.start,
    end: s.end,
    text: (s.text || '').trim()
  }));

  return {
    text: text,
    originalText: null,
    language: 'en',
    segments: segments,
    duration: data.duration
  };
}
