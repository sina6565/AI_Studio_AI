/*
 * SINA AI STUDIO: paints the hero poster (a still rendered from the 3D scene)
 * before the app's JavaScript has loaded, so the landing has its largest
 * image on screen at once. It sits outside #root, so React keeps it; the
 * landing cross-fades from it to the live scene once WebGL has drawn. Kept as a plain same-origin file because the
 * server's Content-Security-Policy does not allow inline scripts.
 * Must stay in sync with src/components/cinematic/poster.ts.
 */
(function () {
  try {
    var root = document.getElementById('boot-poster');
    if (!root) return;
    if (location.pathname !== '/') {
      root.parentNode.removeChild(root);
      return;
    }
    var q = null;
    try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { q = null; }
    var stored = null;
    try { stored = localStorage.getItem('language'); } catch (e) { stored = null; }
    var lang = String(q || stored || 'en').trim().toLowerCase().split(/[-_]/)[0];
    var fa = lang === 'fa' || lang === 'per' || lang === 'fas';
    var narrow = window.matchMedia && window.matchMedia('(max-width: 899px)').matches;
    var src = narrow
      ? '/brand/poster/cosmos-portrait.webp'
      : fa ? '/brand/poster/cosmos-wide-fa.webp' : '/brand/poster/cosmos-wide-en.webp';
    var img = document.createElement('img');
    img.alt = '';
    img.setAttribute('fetchpriority', 'high');
    img.decoding = 'async';
    img.src = src;
    root.appendChild(img);
  } catch (e) {
    /* the app still renders its own poster */
  }
})();
