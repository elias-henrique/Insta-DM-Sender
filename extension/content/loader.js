/**
 * Content-script entry point.
 *
 * Manifest V3 content scripts cannot be ES modules, so this small classic script
 * loads the real, module-based application with a dynamic import.
 */
(async () => {
  if (globalThis.__igdsLoaded) return;
  globalThis.__igdsLoaded = true;

  try {
    const { start } = await import(chrome.runtime.getURL("content/main.js"));
    await start();
  } catch (error) {
    console.error("[IGDS] Failed to start:", error);
  }
})();
