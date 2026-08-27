/**
 * Options Controller with Dual Language and Multi-Track Subtitle Settings
 */
document.addEventListener('DOMContentLoaded', async () => {
  const inputGroqKey = document.getElementById('inputGroqKey');
  const inputGeminiKey = document.getElementById('inputGeminiKey');
  const inputLocalUrl = document.getElementById('inputLocalUrl');
  const checkAutoStart = document.getElementById('checkAutoStart');
  const inputNewDomain = document.getElementById('inputNewDomain');
  const btnAddDomain = document.getElementById('btnAddDomain');
  const whitelistTagsContainer = document.getElementById('whitelistTagsContainer');

  const rangeFontSize = document.getElementById('rangeFontSize');
  const valFontSize = document.getElementById('valFontSize');
  const colorText = document.getElementById('colorText');
  const rangeOpacity = document.getElementById('rangeOpacity');
  const valOpacity = document.getElementById('valOpacity');
  const checkDualLanguage = document.getElementById('checkDualLanguage');
  const rangeVADThreshold = document.getElementById('rangeVADThreshold');
  const valVADThreshold = document.getElementById('valVADThreshold');

  const previewSubtitlePill = document.getElementById('previewSubtitlePill');
  const previewOriginal = document.getElementById('previewOriginal');
  const previewTranslated = document.getElementById('previewTranslated');

  const btnSaveSettings = document.getElementById('btnSaveSettings');
  const btnResetDefaults = document.getElementById('btnResetDefaults');
  const toastMessage = document.getElementById('toastMessage');

  let currentSettings = {};
  let whitelist = [];

  // Load Settings
  async function load() {
    const res = await browser.runtime.sendMessage({ type: 'GET_SETTINGS' });
    if (res && res.settings) {
      currentSettings = res.settings;

      inputGroqKey.value = currentSettings.groqApiKey || '';
      inputGeminiKey.value = currentSettings.geminiApiKey || '';
      inputLocalUrl.value = currentSettings.localhostUrl || 'http://localhost:8000/v1/audio/translations';
      checkAutoStart.checked = currentSettings.autoStartOnWhitelist ?? true;
      whitelist = [...(currentSettings.whitelistDomains || [])];
      renderWhitelistTags();

      const style = currentSettings.subtitleStyle || {};
      rangeFontSize.value = style.fontSizePx || 22;
      valFontSize.textContent = `${rangeFontSize.value}px`;

      colorText.value = style.fontColor || '#FFFFFF';

      const currentBg = style.backgroundColor || 'rgba(0, 0, 0, 0.78)';
      const alphaMatch = currentBg.match(/rgba?\(.+,\s*([0-9.]+)\)/);
      const alpha = alphaMatch ? Math.round(parseFloat(alphaMatch[1]) * 100) : 78;
      rangeOpacity.value = alpha;
      valOpacity.textContent = `${alpha}%`;

      checkDualLanguage.checked = !!(currentSettings.enableSourceLanguage || style.dualLanguage);

      rangeVADThreshold.value = currentSettings.vadSilenceThresholdDb ?? -40;
      valVADThreshold.textContent = `${rangeVADThreshold.value} dB`;

      updatePreview();
    }
  }

  function renderWhitelistTags() {
    whitelistTagsContainer.innerHTML = '';
    whitelist.forEach((domain, idx) => {
      const tag = document.createElement('div');
      tag.className = 'whitelist-tag';
      tag.innerHTML = `
        <span>${domain}</span>
        <button type="button" data-idx="${idx}" title="Remove domain">&times;</button>
      `;
      whitelistTagsContainer.appendChild(tag);
    });

    whitelistTagsContainer.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const i = parseInt(e.currentTarget.getAttribute('data-idx'), 10);
        whitelist.splice(i, 1);
        renderWhitelistTags();
      });
    });
  }

  function addDomain() {
    const raw = inputNewDomain.value.trim().toLowerCase();
    if (!raw) return;
    const clean = raw.replace(/^https?:\/\//, '').split('/')[0];
    if (clean && !whitelist.includes(clean)) {
      whitelist.push(clean);
      renderWhitelistTags();
      inputNewDomain.value = '';
    }
  }

  btnAddDomain.addEventListener('click', addDomain);
  inputNewDomain.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addDomain();
    }
  });

  function updatePreview() {
    const fontSize = rangeFontSize.value;
    valFontSize.textContent = `${fontSize}px`;

    const opacity = rangeOpacity.value;
    valOpacity.textContent = `${opacity}%`;

    const textColor = colorText.value;
    const isDual = checkDualLanguage.checked;

    previewSubtitlePill.style.fontSize = `${fontSize}px`;
    previewSubtitlePill.style.color = textColor;
    previewSubtitlePill.style.backgroundColor = `rgba(0, 0, 0, ${opacity / 100})`;

    previewOriginal.style.display = isDual ? 'block' : 'none';
  }

  rangeFontSize.addEventListener('input', updatePreview);
  colorText.addEventListener('input', updatePreview);
  rangeOpacity.addEventListener('input', updatePreview);
  checkDualLanguage.addEventListener('change', updatePreview);

  rangeVADThreshold.addEventListener('input', () => {
    valVADThreshold.textContent = `${rangeVADThreshold.value} dB`;
  });

  // Save Settings
  btnSaveSettings.addEventListener('click', async () => {
    const updated = {
      groqApiKey: inputGroqKey.value.trim(),
      geminiApiKey: inputGeminiKey.value.trim(),
      localhostUrl: inputLocalUrl.value.trim(),
      enableSourceLanguage: checkDualLanguage.checked,
      autoStartOnWhitelist: checkAutoStart.checked,
      whitelistDomains: whitelist,
      vadSilenceThresholdDb: parseInt(rangeVADThreshold.value, 10),
      subtitleStyle: {
        fontSizePx: parseInt(rangeFontSize.value, 10),
        fontColor: colorText.value,
        backgroundColor: `rgba(0, 0, 0, ${rangeOpacity.value / 100})`,
        textShadow: true,
        dualLanguage: checkDualLanguage.checked
      }
    };

    await browser.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      settings: updated
    });

    const tabs = await browser.tabs.query({});
    tabs.forEach(tab => {
      if (tab.id) {
        browser.tabs.sendMessage(tab.id, {
          type: 'UPDATE_SETTINGS',
          settings: updated
        }).catch(() => {});
      }
    });

    toastMessage.style.display = 'block';
    setTimeout(() => {
      toastMessage.style.display = 'none';
    }, 2500);
  });

  btnResetDefaults.addEventListener('click', () => {
    if (confirm('Reset all settings to default values?')) {
      browser.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: {
          activeEngine: 'groq',
          enableSourceLanguage: false,
          autoStartOnWhitelist: true,
          whitelistDomains: ['youtube.com', 'twitch.tv', 'vimeo.com', 'bilibili.com', 'netflix.com', 'coursera.org', 'x.com'],
          vadSilenceThresholdDb: -40,
          subtitleStyle: {
            fontSizePx: 22,
            fontColor: '#FFFFFF',
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
            textShadow: true,
            dualLanguage: false
          }
        }
      }).then(load);
    }
  });

  document.querySelectorAll('.nav-item').forEach(link => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      link.classList.add('active');
    });
  });

  await load();
});
