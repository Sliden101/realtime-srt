/**
 * Shadow DOM Draggable Subtitle Overlay
 * Draws English subtitles and optional Source Language subtitles with identical, high-contrast typography.
 */
export class SubtitleOverlay {
  constructor(styleOptions = {}) {
    this.styleOptions = {
      fontSizePx: 22,
      fontColor: '#FFFFFF',
      backgroundColor: 'rgba(0, 0, 0, 0.78)',
      textShadow: true,
      dualLanguage: false,
      ...styleOptions
    };

    this.host = document.createElement('div');
    this.host.id = 'realtime-trans-overlay-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    this.container = document.createElement('div');
    this.container.className = 'subtitles-container';

    // Subtitle Stack
    this.textWrapper = document.createElement('div');
    this.textWrapper.className = 'subtitles-stack';

    // Source language box
    this.originalPill = document.createElement('div');
    this.originalPill.className = 'subtitle-box source-box';
    this.originalPill.style.display = 'none';

    // English translated box
    this.translatedPill = document.createElement('div');
    this.translatedPill.className = 'subtitle-box translated-box';

    this.textWrapper.appendChild(this.originalPill);
    this.textWrapper.appendChild(this.translatedPill);
    this.container.appendChild(this.textWrapper);

    this.styleElement = document.createElement('style');
    this.updateStyles();

    this.shadow.appendChild(this.styleElement);
    this.shadow.appendChild(this.container);

    this.fadeTimeout = null;
    this.initDragPhysics();
    this.initFullscreenWatcher();
    this.mount();
  }

  mount() {
    const fsEl = document.fullscreenElement || document.mozFullScreenElement;
    if (fsEl) {
      fsEl.appendChild(this.host);
    } else {
      (document.body || document.documentElement).appendChild(this.host);
    }
  }

  updateStyleOptions(newOptions) {
    this.styleOptions = { ...this.styleOptions, ...newOptions };
    this.updateStyles();
  }

  updateStyles() {
    const { fontSizePx, fontColor, backgroundColor, textShadow, dualLanguage } = this.styleOptions;
    
    this.styleElement.textContent = `
      :host {
        all: initial;
        pointer-events: none;
      }
      .subtitles-container {
        position: fixed;
        bottom: 12%;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483647;
        pointer-events: auto;
        cursor: grab;
        user-select: none;
        max-width: 88%;
        text-align: center;
        transition: transform 0.15s ease-out;
      }
      .subtitles-container:active {
        cursor: grabbing;
      }
      .subtitles-stack {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        transition: opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      }
      .subtitles-stack.faded {
        opacity: 0;
        transform: translateY(8px);
        pointer-events: none;
      }
      .subtitle-box {
        display: inline-block;
        background: ${backgroundColor || 'rgba(0, 0, 0, 0.78)'};
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        color: ${fontColor || '#FFFFFF'};
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        font-size: ${fontSizePx || 22}px;
        font-weight: 600;
        line-height: 1.35;
        padding: 8px 18px;
        border-radius: 8px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.1);
        text-shadow: ${textShadow ? '0 2px 4px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.9)' : 'none'};
        word-wrap: break-word;
        max-width: 100%;
      }
      .source-box {
        font-size: ${(fontSizePx || 22) * 0.92}px;
        color: #E2E8F0;
        border-left: 3px solid #6366F1;
      }
      .translated-box {
        border-left: 3px solid #10B981;
      }
    `;

    if (this.originalPill) {
      this.originalPill.style.display = dualLanguage ? 'inline-block' : 'none';
    }
  }

  showCue(text, originalText = null) {
    if (!text && !originalText) return;

    if (text && text.trim().length > 0) {
      this.translatedPill.textContent = text.trim();
      this.translatedPill.style.display = 'inline-block';
    } else {
      this.translatedPill.style.display = 'none';
    }

    if (originalText && originalText.trim().length > 0 && (this.styleOptions.dualLanguage || originalText !== text)) {
      this.originalPill.textContent = originalText.trim();
      this.originalPill.style.display = this.styleOptions.dualLanguage ? 'inline-block' : 'none';
    } else {
      this.originalPill.style.display = 'none';
    }

    this.textWrapper.classList.remove('faded');

    clearTimeout(this.fadeTimeout);
    this.fadeTimeout = setTimeout(() => {
      this.textWrapper.classList.add('faded');
    }, 4500);
  }

  initFullscreenWatcher() {
    const onFs = () => {
      const fsEl = document.fullscreenElement || document.mozFullScreenElement;
      if (fsEl) {
        fsEl.appendChild(this.host);
      } else {
        (document.body || document.documentElement).appendChild(this.host);
      }
    };

    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('mozfullscreenchange', onFs);
  }

  initDragPhysics() {
    let isDragging = false;
    let startX = 0, startY = 0;
    let initialLeft = 0, initialTop = 0;

    this.container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = this.container.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      this.container.style.left = `${initialLeft + dx + (this.container.offsetWidth / 2)}px`;
      this.container.style.top = `${initialTop + dy}px`;
      this.container.style.bottom = 'auto';
      this.container.style.transform = 'translateX(-50%)';
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
    });
  }

  destroy() {
    clearTimeout(this.fadeTimeout);
    if (this.host && this.host.parentNode) {
      this.host.parentNode.removeChild(this.host);
    }
  }
}
