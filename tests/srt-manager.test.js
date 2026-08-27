import assert from 'node:assert';
import { SRTManager } from '../content/srt-manager.js';

console.log('Testing SRT Manager with Multi-Track Support...');

const srt = new SRTManager();

// Test 1: Timecode formatting
assert.strictEqual(srt.formatTimecode(0, false), '00:00:00,000');
assert.strictEqual(srt.formatTimecode(1.5, false), '00:00:01,500');
assert.strictEqual(srt.formatTimecode(65.45, false), '00:01:05,450');
assert.strictEqual(srt.formatTimecode(3661.123, false), '01:01:01,123');

// VTT format
assert.strictEqual(srt.formatTimecode(1.5, true), '00:00:01.500');

// Test 2: Adding cues with original and translated text
srt.addCue(1.2, 4.5, 'Welcome to the live translation demo.', 'ライブ翻訳デモへようこそ。');
srt.addCue(4.8, 8.1, 'This extension translates speech in real time.', 'この拡張機能は音声をリアルタイムで翻訳します。');

assert.strictEqual(srt.cues.length, 2);

// Test 3: Generate English SRT only
const englishSRT = srt.generateEnglishSRT();
assert.ok(englishSRT.includes('1\n00:00:01,200 --> 00:00:04,500\nWelcome to the live translation demo.'));
assert.ok(englishSRT.includes('2\n00:00:04,800 --> 00:00:08,100\nThis extension translates speech in real time.'));
assert.ok(!englishSRT.includes('ようこそ'), 'English SRT must not include raw Japanese when separate');

// Test 4: Generate Original Source Language SRT only
const originalSRT = srt.generateOriginalSRT();
assert.ok(originalSRT.includes('1\n00:00:01,200 --> 00:00:04,500\nライブ翻訳デモへようこそ。'));
assert.ok(originalSRT.includes('2\n00:00:04,800 --> 00:00:08,100\nこの拡張機能は音声をリアルタイムで翻訳します。'));
assert.ok(!originalSRT.includes('Welcome to the live'), 'Original SRT must not include English translation');

// Test 5: Generate Dual Bilingual SRT (both source + English)
const dualSRT = srt.generateDualSRT();
assert.ok(dualSRT.includes('ライブ翻訳デモへようこそ。\nWelcome to the live translation demo.'));
assert.ok(dualSRT.includes('この拡張機能は音声をリアルタイムで翻訳します。\nThis extension translates speech in real time.'));

console.log('✓ SRT Manager multi-track tests passed successfully!');
