/**
 * Popup Controller with Audio Source Switcher (DOM vs System Loopback for DRM)
 */
document.addEventListener('DOMContentLoaded', async () => {
  const toggleActive = document.getElementById('toggleActive');
  const statusIndicator = document.getElementById('statusIndicator');
  const mediaStatusText = document.getElementById('mediaStatusText');
  const currentDomainText = document.getElementById('currentDomainText');
  const btnToggleWhitelist = document.getElementById('btnToggleWhitelist');
  const checkDualSubtitles = document.getElementById('checkDualSubtitles');
  const selectEngine = document.getElementById('selectEngine');
  const apiKeyPrompt = document.getElementById('apiKeyPrompt');
  const linkOpenOptions = document.getElementById('linkOpenOptions');
  const btnOptions = document.getElementById('btnOptions');
  const liveFeedContainer = document.getElementById('liveFeedContainer');
  const btnClearFeed = document.getElementById('btnClearFeed');

  const drmNotice = document.getElementById('drmNotice');
  const btnSwitchToLoopback = document.getElementById('btnSwitchToLoopback');
  const radioMediaElement = document.getElementById('radioMediaElement');
  const radioLoopback = document.getElementById('radioLoopback');

  const btnExportEnglish = document.getElementById('btnExportEnglish');
  const btnExportOriginal = document.getElementById('btnExportOriginal');
  const btnExportDual = document.getElementById('btnExportDual');

  let currentSettings = null;
  let activeTab = null;
  let currentDomain = '';
  let isWhitelisted = false;

  // 1. Get current active tab
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  activeTab = tabs[0];

  if (activeTab && activeTab.url) {
    try {
      const url = new URL(activeTab.url);
      currentDomain = url.hostname;
      currentDomainText.textContent = currentDomain || 'Local File / Other';
    } catch (e) {
      currentDomainText.textContent = 'Unknown Page';
    }
  }

  // 2. Fetch extension settings
  async function loadSettings() {
    const res = await browser.runtime.sendMessage({ type: 'GET_SETTINGS' });
    if (res && res.settings) {
      currentSettings = res.settings;
      selectEngine.value = currentSettings.activeEngine || 'groq';
      checkDualSubtitles.checked = !!(currentSettings.enableSourceLanguage || currentSettings.subtitleStyle?.dualLanguage);

      if (currentSettings.audioSourceMode === 'loopback') {
        radioLoopback.checked = true;
      } else {
        radioMediaElement.checked = true;
      }

      checkApiKeyPrompt();
      updateWhitelistButton();
    }
  }

  function checkApiKeyPrompt() {
    if (!currentSettings) return;
    const engine = selectEngine.value;
    if (engine === 'groq' && (!currentSettings.groqApiKey || currentSettings.groqApiKey.trim() === '')) {
      apiKeyPrompt.style.display = 'flex';
      apiKeyPrompt.querySelector('span').textContent = 'Free API key needed for Groq (~150ms speed).';
    } else if (engine === 'gemini' && (!currentSettings.geminiApiKey || currentSettings.geminiApiKey.trim() === '')) {
      apiKeyPrompt.style.display = 'flex';
      apiKeyPrompt.querySelector('span').textContent = 'Free API key needed for Gemini.';
    } else {
      apiKeyPrompt.style.display = 'none';
    }
  }

  function updateWhitelistButton() {
    if (!currentSettings || !currentDomain) return;
    const domains = currentSettings.whitelistDomains || [];
    isWhitelisted = domains.some(d => currentDomain === d || currentDomain.endsWith('.' + d));

    if (isWhitelisted) {
      btnToggleWhitelist.textContent = 'Whitelisted ✓';
      btnToggleWhitelist.style.borderColor = '#10B981';
      btnToggleWhitelist.style.color = '#34D399';
    } else {
      btnToggleWhitelist.textContent = '+ Whitelist';
      btnToggleWhitelist.style.borderColor = '';
      btnToggleWhitelist.style.color = '';
    }
  }

  // 3. Query Active Tab Status
  async function updateTabStatus() {
    if (!activeTab || !activeTab.id) return;

    try {
      const res = await browser.tabs.sendMessage(activeTab.id, { type: 'GET_STATUS' });
      if (res && res.success) {
        toggleActive.checked = res.isActive;
        if (res.isActive) {
          statusIndicator.textContent = res.isLoopback ? 'Loopback Active' : 'Translating';
          statusIndicator.className = 'badge badge-active';
        } else {
          statusIndicator.textContent = 'Offline';
          statusIndicator.className = 'badge badge-inactive';
        }

        // Handle DRM Notice
        if (res.hasDrm && !res.isLoopback) {
          drmNotice.style.display = 'flex';
        } else {
          drmNotice.style.display = 'none';
        }

        if (res.isLoopback) {
          mediaStatusText.textContent = 'Capturing system loopback/mic audio';
          mediaStatusText.style.color = '#34D399';
        } else if (res.hasMedia) {
          if (res.mediaInfo && !res.mediaInfo.paused) {
            mediaStatusText.textContent = 'HTML5 video playing (Audio live)';
            mediaStatusText.style.color = '#34D399';
          } else {
            mediaStatusText.textContent = 'HTML5 video detected (Paused)';
            mediaStatusText.style.color = '#F8FAFC';
          }
        } else {
          mediaStatusText.textContent = 'No HTML5 video element on page';
          mediaStatusText.style.color = '#94A3B8';
        }
      }
    } catch (e) {
      mediaStatusText.textContent = 'Page ready for video playback';
    }
  }

  // 4. Update Live Feed
  async function refreshLiveFeed() {
    const res = await browser.runtime.sendMessage({ type: 'GET_LIVE_FEED' });
    if (res && res.success && res.subtitles) {
      if (res.subtitles.length === 0) {
        liveFeedContainer.innerHTML = '<div class="feed-empty">Subtitles will stream here in real time as audio plays...</div>';
      } else {
        liveFeedContainer.innerHTML = '';
        res.subtitles.slice(-8).forEach(cue => {
          const item = document.createElement('div');
          item.className = 'feed-item';

          const textSpan = document.createElement('div');
          textSpan.className = 'feed-text';
          if (cue.originalText && cue.originalText !== cue.text) {
            textSpan.innerHTML = `<span style="opacity:0.75; font-size:0.9em; display:block; color:#A5B4FC;">${cue.originalText}</span><span>${cue.text}</span>`;
          } else {
            textSpan.textContent = cue.text || cue.originalText;
          }

          const timeSpan = document.createElement('span');
          timeSpan.className = 'feed-time';
          const totalSec = Math.floor(cue.start);
          const m = Math.floor(totalSec / 60);
          const s = totalSec % 60;
          timeSpan.textContent = `${m}:${String(s).padStart(2, '0')}`;

          item.appendChild(textSpan);
          item.appendChild(timeSpan);
          liveFeedContainer.appendChild(item);
        });
        liveFeedContainer.scrollTop = liveFeedContainer.scrollHeight;
      }
    }
  }

  // Event Handlers
  toggleActive.addEventListener('change', async () => {
    const enabled = toggleActive.checked;
    if (activeTab && activeTab.id) {
      try {
        await browser.tabs.sendMessage(activeTab.id, {
          type: 'TOGGLE_CAPTURE',
          enabled: enabled
        });
      } catch (e) {}
    }
    updateTabStatus();
  });

  async function setAudioSource(mode) {
    if (currentSettings) {
      currentSettings.audioSourceMode = mode;
      await browser.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: { audioSourceMode: mode }
      });
      if (activeTab && activeTab.id) {
        browser.tabs.sendMessage(activeTab.id, {
          type: 'SET_AUDIO_SOURCE',
          sourceMode: mode
        }).catch(() => {});
      }
      updateTabStatus();
    }
  }

  radioMediaElement.addEventListener('change', () => {
    if (radioMediaElement.checked) setAudioSource('mediaElement');
  });

  radioLoopback.addEventListener('change', () => {
    if (radioLoopback.checked) setAudioSource('loopback');
  });

  btnSwitchToLoopback.addEventListener('click', () => {
    radioLoopback.checked = true;
    setAudioSource('loopback');
  });

  checkDualSubtitles.addEventListener('change', async () => {
    const isDual = checkDualSubtitles.checked;
    if (currentSettings) {
      currentSettings.enableSourceLanguage = isDual;
      if (!currentSettings.subtitleStyle) currentSettings.subtitleStyle = {};
      currentSettings.subtitleStyle.dualLanguage = isDual;

      await browser.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: currentSettings
      });

      if (activeTab && activeTab.id) {
        browser.tabs.sendMessage(activeTab.id, {
          type: 'UPDATE_SETTINGS',
          settings: currentSettings
        }).catch(() => {});
      }
    }
  });

  btnToggleWhitelist.addEventListener('click', async () => {
    if (!currentSettings || !currentDomain) return;
    let domains = currentSettings.whitelistDomains || [];

    if (isWhitelisted) {
      domains = domains.filter(d => d !== currentDomain && !currentDomain.endsWith('.' + d));
    } else {
      domains.push(currentDomain);
    }

    currentSettings.whitelistDomains = domains;
    await browser.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      settings: { whitelistDomains: domains }
    });

    updateWhitelistButton();
  });

  selectEngine.addEventListener('change', async () => {
    const selected = selectEngine.value;
    if (currentSettings) {
      currentSettings.activeEngine = selected;
      await browser.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: { activeEngine: selected }
      });
      checkApiKeyPrompt();
    }
  });

  async function triggerExport(exportType, label) {
    if (activeTab && activeTab.id) {
      try {
        const res = await browser.tabs.sendMessage(activeTab.id, { type: exportType });
        if (!res || !res.success) {
          alert(`No ${label} subtitles recorded for current video yet.`);
        }
      } catch (e) {
        alert('Could not export SRT on this page.');
      }
    }
  }

  btnExportEnglish.addEventListener('click', () => triggerExport('EXPORT_ENGLISH_SRT', 'English'));
  btnExportOriginal.addEventListener('click', () => triggerExport('EXPORT_ORIGINAL_SRT', 'Source Language'));
  btnExportDual.addEventListener('click', () => triggerExport('EXPORT_DUAL_SRT', 'Dual Language'));

  btnClearFeed.addEventListener('click', async () => {
    await browser.runtime.sendMessage({ type: 'CLEAR_LIVE_FEED' });
    refreshLiveFeed();
  });

  function openOptions() {
    browser.runtime.openOptionsPage();
  }

  btnOptions.addEventListener('click', openOptions);
  linkOpenOptions.addEventListener('click', (e) => {
    e.preventDefault();
    openOptions();
  });

  await loadSettings();
  await updateTabStatus();
  await refreshLiveFeed();

  setInterval(refreshLiveFeed, 1200);
});
