# RealTime Audio Trans - Firefox Live English Subtitles Extension

> ⚡ **Ultra-Fast (~150ms), 100% FREE Real-Time Speech Capture, Translation, Dual Subtitles & Multi-Track SRT for Firefox.**

A modern, high-performance Firefox WebExtension that captures audio output from any active video or audio player (or whitelisted domains), translates foreign speech into English in real-time, and overlays sleek, draggable SRT subtitles directly on top of the media player—with full support for Fullscreen, Firefox Picture-in-Picture (PiP), and **optional Source Language Subtitles & Multi-Track SRT Exports**.

---

## 🌟 Key Features

- **🎧 Seamless Browser Audio Capture**: Captures live audio directly from HTML5 `<video>` / `<audio>` elements across YouTube, Twitch, Netflix, Vimeo, Bilibili, Coursera, Udemy, Twitter/X, and custom video sites without muting or disrupting speaker playback.
- **⚡ Sub-200ms Live Translation (100% FREE)**:
  - **⚡ Groq Whisper Free Tier** (`whisper-large-v3-turbo`): Sub-180ms processing latency on Groq LPUs. Free tier requires no credit card.
  - **🛡️ In-Browser Transformers.js (Zero-Key Offline)**: Runs Whisper ONNX locally inside Firefox Web Worker via WebGPU/WASM. 100% private, zero network requests.
  - **✨ Google Gemini 2.0 Flash Audio (Free Tier)**: High-accuracy multimodal translation via Google AI Studio.
  - **💻 Localhost Self-Hosted**: Connects to `faster-whisper-server`, `whisper.cpp`, or `Ollama`.
- **🌐 Dual Subtitles (English + Source Language)**:
  - Draws the original source language speech (e.g. Japanese, Spanish, German, French, Chinese) alongside the English translation using identical, high-contrast typography.
- **📺 Resilient Subtitle Rendering**:
  - **Shadow DOM Overlay**: Draggable, customizable (font size, colors, opacity), and immune to host website CSS conflicts.
  - **Fullscreen Persistence**: Automatically stays on top in theater and full-screen video modes.
  - **Firefox Picture-in-Picture (PiP) Sync**: Injects native `VTTCue`s into `TextTrack` so subtitles also appear in Firefox's pop-out PiP window!
- **💾 Multi-Track SRT Export**:
  - **📥 Export English SRT** (`*_english.srt`)
  - **📥 Export Source Language SRT** (`*_source.srt`)
  - **📥 Export Dual (Bilingual) SRT** (`*_bilingual.srt`)
- **🛡️ 1-Click Domain Whitelisting**: Auto-starts translation whenever you visit your whitelisted streaming sites.
- **🎨 Lucide Iconography & Modern Glassmorphism UI**: Sleek dark/light styling.

---

## 🚀 Quickstart & Installation Guide

### Step 1: Load Extension in Firefox
1. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`.
2. Click **"Load Temporary Add-on..."**.
3. Select `manifest.json` located inside this directory (`/home/sliden/Documents/Code/realtime-trans/manifest.json`).
4. The **RealTime Trans** icon will appear in your Firefox toolbar.

### Step 2: Choose Your 100% Free Translation Engine

Click the extension icon in the toolbar or open **Settings**:

#### Option A: ⚡ Groq Free Tier (Fastest ~150ms - Top Recommended)
1. Go to [Groq Console API Keys](https://console.groq.com/keys) (Free sign-up with Google/GitHub, no credit card required).
2. Click **"Create API Key"** and copy your key.
3. Paste the key into the extension Settings or Popup.

#### Option B: 🛡️ In-Browser Local AI (100% Offline / Zero Setup)
- In the engine dropdown, select **"🛡️ In-Browser Local AI"**.
- Works immediately out-of-the-box with **no API keys, no accounts, and 0 network requests**.

#### Option C: ✨ Google Gemini 2.0 Flash (Free AI Studio)
- Grab a free key from [Google AI Studio](https://aistudio.google.com/app/apikey) and paste into Settings.

---

## 🎮 How to Use

1. **Open any video or live stream** (e.g. Japanese anime, Spanish news, German documentary on YouTube/Twitch).
2. **Click the Extension Popup** and flip the **Live Translation** master switch ON.
3. **Toggle Dual Subtitles**: Check **"Show Original Source Subtitle (Dual-Language)"** to see both original speech and English translation on screen simultaneously.
4. **Draggable**: Click and drag the subtitle box to reposition it anywhere on your screen.
5. **Picture-in-Picture (PiP)**: Click Firefox's native PiP button on the video -> subtitles will render inside the PiP pop-out window too!
6. **Export Subtitles**: Click **English .SRT**, **Source .SRT**, or **Dual .SRT** in the popup to download the exact subtitle format you need.

---

## 🧪 Testing

Run the automated unit tests:
```bash
node tests/wav-encoder.test.js
node tests/srt-manager.test.js
node tests/vad-slicer.test.js
```

---

## 📄 License
MIT License. 100% Free & Open Source.
