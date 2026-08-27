/**
 * Content Script ES Module Dynamic Loader
 * Enables standard ES module imports in Firefox content script sandbox.
 */
(async () => {
  try {
    const src = browser.runtime.getURL('content/content-main.js');
    await import(src);
  } catch (err) {
    console.error('[RealtimeTrans] Failed to dynamically load content script module:', err);
  }
})();
