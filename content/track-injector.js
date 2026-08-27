/**
 * Native TextTrack & VTTCue Injector (Dual Track Support for PiP)
 */
export class TrackInjector {
  constructor(mediaElement) {
    this.mediaElement = mediaElement;
    this.englishTrack = null;
    this.sourceTrack = null;
    this.initTracks();
  }

  initTracks() {
    if (!this.mediaElement || typeof this.mediaElement.addTextTrack !== 'function') return;

    try {
      for (let i = 0; i < this.mediaElement.textTracks.length; i++) {
        const t = this.mediaElement.textTracks[i];
        if (t.label === 'English (AI Live)') this.englishTrack = t;
        if (t.label === 'Original Audio (AI)') this.sourceTrack = t;
      }

      if (!this.englishTrack) {
        this.englishTrack = this.mediaElement.addTextTrack('subtitles', 'English (AI Live)', 'en');
        this.englishTrack.mode = 'showing';
      }

      if (!this.sourceTrack) {
        this.sourceTrack = this.mediaElement.addTextTrack('subtitles', 'Original Audio (AI)', 'auto');
        this.sourceTrack.mode = 'hidden';
      }
    } catch (err) {
      console.warn('[TrackInjector] Error initializing text tracks:', err);
    }
  }

  addCue(startSec, endSec, englishText, originalText = null) {
    if (typeof VTTCue === 'undefined') return;

    const start = Math.max(0, startSec);
    const end = Math.max(start + 2.5, endSec);

    try {
      if (this.englishTrack && englishText && englishText.trim().length > 0) {
        const cueEn = new VTTCue(start, end, englishText.trim());
        cueEn.id = `en-${Date.now()}`;
        cueEn.align = 'center';
        cueEn.line = -2;
        this.englishTrack.addCue(cueEn);
      }

      if (this.sourceTrack && originalText && originalText.trim().length > 0) {
        const cueOrig = new VTTCue(start, end, originalText.trim());
        cueOrig.id = `orig-${Date.now()}`;
        cueOrig.align = 'center';
        cueOrig.line = -3;
        this.sourceTrack.addCue(cueOrig);
      }
    } catch (err) {
      console.warn('[TrackInjector] Error adding VTTCue:', err);
    }
  }

  detach() {
    if (this.englishTrack) this.englishTrack.mode = 'disabled';
    if (this.sourceTrack) this.sourceTrack.mode = 'disabled';
    this.englishTrack = null;
    this.sourceTrack = null;
    this.mediaElement = null;
  }
}
