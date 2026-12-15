/* SINA AI STUDIO - Godot web boot loader (SINA-authored).
 * Reads its config from <script id="sina-config" type="application/json">,
 * so the page needs no inline script and works under a strict CSP. */
(function () {
  'use strict';
  var status = document.getElementById('sina-status');
  var bar = document.getElementById('sina-progress');
  function show(text) { if (status) status.textContent = text; }
  var cfgNode = document.getElementById('sina-config');
  var cfg = {};
  try { cfg = JSON.parse(cfgNode ? cfgNode.textContent : '{}'); } catch (e) { cfg = {}; }
  if (typeof Engine === 'undefined') { show('Engine failed to load.'); return; }
  if (!Engine.isWebGLAvailable()) { show('WebGL is not available in this browser.'); return; }
  var engine = new Engine({
    executable: cfg.executable || 'godot',
    mainPack: cfg.mainPack || 'index.pck',
    canvasResizePolicy: 2,
    focusCanvas: true,
    persistentPaths: [],
    persistentDrops: false,
    fileSizes: cfg.fileSizes || {},
    args: [],
    experimentalVK: false,
    gdextensionLibs: [],
    serviceWorker: '',
    ensureCrossOriginIsolationHeaders: false
  });
  show('Loading…');
  engine.startGame({
    onProgress: function (current, total) {
      if (bar && total > 0) bar.style.width = Math.round((current / total) * 100) + '%';
    }
  }).then(function () {
    var overlay = document.getElementById('sina-overlay');
    if (overlay) overlay.style.display = 'none';
    window.__SINA_GAME_STARTED__ = true;
  }, function (err) {
    show('Could not start the game: ' + (err && err.message ? err.message : String(err)));
    window.__SINA_GAME_ERROR__ = String(err && err.message ? err.message : err);
  });
})();
