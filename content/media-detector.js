/**
 * Media Element Detector & DOM Observer
 * Automatically detects playing HTML5 video/audio elements and verifies whitelist status.
 */
export class MediaDetector {
  constructor(options = {}) {
    this.onMediaFound = options.onMediaFound || (() => {});
    this.onMediaPlay = options.onMediaPlay || (() => {});
    this.onMediaPause = options.onMediaPause || (() => {});
    this.activeMedia = null;
    this.knownElements = new Set();
    this.observer = null;

    this.initObserver();
    this.scan();
  }

  scan() {
    const mediaElements = Array.from(document.querySelectorAll('video, audio'));
    mediaElements.forEach(el => this.registerElement(el));

    // Also check open shadow roots if accessible
    document.querySelectorAll('*').forEach(el => {
      if (el.shadowRoot) {
        const shadowMedia = el.shadowRoot.querySelectorAll('video, audio');
        shadowMedia.forEach(m => this.registerElement(m));
      }
    });

    // Auto-select first playing element or first video
    const playing = mediaElements.find(m => !m.paused && m.currentTime > 0);
    if (playing) {
      this.setActiveMedia(playing);
    } else if (mediaElements.length > 0 && !this.activeMedia) {
      this.setActiveMedia(mediaElements[0]);
    }
  }

  registerElement(mediaEl) {
    if (this.knownElements.has(mediaEl)) return;
    this.knownElements.add(mediaEl);

    mediaEl.addEventListener('play', () => {
      this.setActiveMedia(mediaEl);
      this.onMediaPlay(mediaEl);
    });

    mediaEl.addEventListener('playing', () => {
      this.setActiveMedia(mediaEl);
      this.onMediaPlay(mediaEl);
    });

    mediaEl.addEventListener('pause', () => {
      if (this.activeMedia === mediaEl) {
        this.onMediaPause(mediaEl);
      }
    });

    this.onMediaFound(mediaEl);
  }

  setActiveMedia(mediaEl) {
    if (this.activeMedia === mediaEl) return;
    this.activeMedia = mediaEl;
  }

  getActiveMedia() {
    // Re-verify active media
    if (this.activeMedia && document.contains(this.activeMedia)) {
      return this.activeMedia;
    }
    const playing = Array.from(document.querySelectorAll('video, audio')).find(m => !m.paused);
    if (playing) {
      this.activeMedia = playing;
      return playing;
    }
    return document.querySelector('video') || document.querySelector('audio');
  }

  isDomainWhitelisted(whitelistDomains = []) {
    const currentHost = window.location.hostname.toLowerCase();
    return whitelistDomains.some(domain => {
      const cleanDomain = domain.toLowerCase().trim();
      return currentHost === cleanDomain || currentHost.endsWith('.' + cleanDomain);
    });
  }

  initObserver() {
    this.observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) { // ELEMENT_NODE
            if (node.tagName === 'VIDEO' || node.tagName === 'AUDIO') {
              this.registerElement(node);
            } else if (node.querySelectorAll) {
              const children = node.querySelectorAll('video, audio');
              children.forEach(c => this.registerElement(c));
            }
          }
        }
      }
    });

    this.observer.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true
    });
  }

  destroy() {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    this.knownElements.clear();
    this.activeMedia = null;
  }
}
