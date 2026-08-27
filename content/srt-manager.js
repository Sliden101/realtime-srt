/**
 * SRT / WebVTT Subtitle Manager & Multi-Track Exporter
 * Maintains full session transcript history and formats millisecond-accurate subtitle files
 * for English, Original Source Language, and Dual (Bilingual) tracks.
 */
export class SRTManager {
  constructor() {
    this.cues = [];
  }

  addCue(startSec, endSec, text, originalText = null) {
    if ((!text || text.trim().length === 0) && (!originalText || originalText.trim().length === 0)) {
      return null;
    }

    const cue = {
      index: this.cues.length + 1,
      startSec: Math.max(0, startSec),
      endSec: Math.max(startSec + 1.5, endSec),
      text: (text || '').trim(),
      originalText: (originalText || '').trim() || null
    };

    this.cues.push(cue);
    return cue;
  }

  formatTimecode(seconds, isVTT = false) {
    const totalMs = Math.round(seconds * 1000);
    const hrs = Math.floor(totalMs / 3600000);
    const mins = Math.floor((totalMs % 3600000) / 60000);
    const secs = Math.floor((totalMs % 60000) / 1000);
    const ms = totalMs % 1000;

    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const separator = isVTT ? '.' : ',';

    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}${separator}${pad(ms, 3)}`;
  }

  generateEnglishSRT() {
    const valid = this.cues.filter(c => c.text && c.text.length > 0);
    if (valid.length === 0) return '';
    return valid.map((cue, i) => {
      const startStr = this.formatTimecode(cue.startSec, false);
      const endStr = this.formatTimecode(cue.endSec, false);
      return `${i + 1}\n${startStr} --> ${endStr}\n${cue.text}\n`;
    }).join('\n');
  }

  generateOriginalSRT() {
    const valid = this.cues.filter(c => c.originalText && c.originalText.length > 0);
    if (valid.length === 0) return '';
    return valid.map((cue, i) => {
      const startStr = this.formatTimecode(cue.startSec, false);
      const endStr = this.formatTimecode(cue.endSec, false);
      return `${i + 1}\n${startStr} --> ${endStr}\n${cue.originalText}\n`;
    }).join('\n');
  }

  generateDualSRT() {
    if (this.cues.length === 0) return '';
    return this.cues.map((cue, i) => {
      const startStr = this.formatTimecode(cue.startSec, false);
      const endStr = this.formatTimecode(cue.endSec, false);
      let content = '';
      if (cue.originalText && cue.text && cue.originalText !== cue.text) {
        content = `${cue.originalText}\n${cue.text}`;
      } else {
        content = cue.text || cue.originalText || '';
      }
      return `${i + 1}\n${startStr} --> ${endStr}\n${content}\n`;
    }).join('\n');
  }

  downloadFile(content, filename) {
    if (!content || content.trim().length === 0) {
      alert('No subtitles recorded for this track yet.');
      return false;
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  }

  exportEnglishSRTFile(filename = 'subtitles_english.srt') {
    return this.downloadFile(this.generateEnglishSRT(), filename);
  }

  exportOriginalSRTFile(filename = 'subtitles_source.srt') {
    return this.downloadFile(this.generateOriginalSRT(), filename);
  }

  exportDualSRTFile(filename = 'subtitles_bilingual.srt') {
    return this.downloadFile(this.generateDualSRT(), filename);
  }

  clear() {
    this.cues = [];
  }
}
