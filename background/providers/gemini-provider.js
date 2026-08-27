import { arrayBufferToBase64 } from '../../lib/wav-encoder.js';

/**
 * Google Gemini 2.0 Flash Audio Provider with Dual Source + English Support
 */
export async function translateWithGemini(wavArrayBuffer, apiKey, promptContext = '', includeSourceLanguage = false) {
  if (!apiKey) {
    throw new Error('Gemini API Key is missing. Please set your free Google AI Studio key in the extension settings.');
  }

  const base64Audio = arrayBufferToBase64(wavArrayBuffer);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey.trim()}`;

  let systemPrompt;
  if (includeSourceLanguage) {
    systemPrompt = `You are a real-time speech translation and transcription system. Listen to the provided audio clip. 
1. Transcribe the original speech in its source language.
2. Translate the speech into fluent English.
Output ONLY a JSON object in this exact format:
{"original": "original text in source language", "english": "translated text in English"}
If there is no speech, return {"original": "", "english": ""}. Do not include markdown code blocks or backticks.`;
  } else {
    systemPrompt = "You are a real-time speech translation system. Listen to the audio clip and translate the spoken content directly into fluent English subtitles. Output ONLY the translated English text, nothing else. If there is no speech, output nothing.";
  }

  const contents = [
    {
      role: 'user',
      parts: [
        {
          text: promptContext ? `Previous context: "${promptContext.slice(-150)}"\nProcess audio:` : "Process audio:"
        },
        {
          inlineData: {
            mimeType: 'audio/wav',
            data: base64Audio
          }
        }
      ]
    }
  ];

  const requestBody = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: contents,
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 250
    }
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const errorBody = await response.text();
    let errorMsg = errorBody;
    try {
      const errJson = JSON.parse(errorBody);
      errorMsg = errJson.error?.message || errorBody;
    } catch (e) {}
    throw new Error(`Gemini API Error (${response.status}): ${errorMsg}`);
  }

  const data = await response.json();
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  
  if (includeSourceLanguage) {
    try {
      const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleanJson);
      return {
        text: (parsed.english || '').trim(),
        originalText: (parsed.original || '').trim(),
        segments: []
      };
    } catch (e) {
      // Fallback
      return {
        text: rawText.trim(),
        originalText: rawText.trim(),
        segments: []
      };
    }
  }

  const text = rawText.trim();
  return {
    text: text,
    originalText: null,
    segments: [{ start: 0, end: 0, text: text }]
  };
}
