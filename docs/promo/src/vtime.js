// Virtual clock for frame-exact capture: JS time, timers, rAF and CSS/Web
// animations all advance only when window.__vt.step(ms) is called.
(() => {
  const realNow = performance.now.bind(performance);
  const realDateNow = Date.now;
  const realSetTimeout = window.setTimeout.bind(window);
  const t0Perf = realNow();
  const t0Date = realDateNow();
  let clock = t0Perf;            // virtual performance.now()
  let seq = 1;
  const timers = new Map();      // id -> {at, fn, args, every}
  let rafQ = new Map();          // id -> cb
  const seen = new WeakMap();    // Animation -> virtual time first seen (minus its currentTime)
  let auto = false;              // virtual from the first script on

  performance.now = () => (auto ? realNow() : clock);
  Date.now = () => t0Date + (performance.now() - t0Perf);
  const RealDate = Date;
  // eslint-disable-next-line no-global-assign
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length === 0) super(Date.now()); else super(...a); }
    static now() { return t0Date + (performance.now() - t0Perf); }
  };

  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativeCaf = window.cancelAnimationFrame.bind(window);
  const nativeST = window.setTimeout.bind(window);
  const nativeCT = window.clearTimeout.bind(window);
  const nativeSI = window.setInterval.bind(window);
  const nativeCI = window.clearInterval.bind(window);
  const nativeIds = new Map();

  window.requestAnimationFrame = (cb) => {
    const id = seq++;
    if (auto) nativeIds.set(id, ['raf', nativeRaf((t) => { nativeIds.delete(id); cb(t); })]);
    else rafQ.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafQ.delete(id);
    const n = nativeIds.get(id); if (n) { nativeCaf(n[1]); nativeIds.delete(id); }
  };
  const addTimer = (fn, ms, args, every) => {
    const id = seq++;
    ms = Math.max(0, Number(ms) || 0);
    if (auto) {
      if (every) nativeIds.set(id, ['i', nativeSI(fn, ms, ...args)]);
      else nativeIds.set(id, ['t', nativeST((...a) => { nativeIds.delete(id); typeof fn === 'function' ? fn(...a) : 0; }, ms, ...args)]);
    } else timers.set(id, { at: clock + ms, fn, args, every: every ? Math.max(1, ms) : 0 });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => addTimer(fn, ms, args, true);
  window.clearTimeout = window.clearInterval = (id) => {
    timers.delete(id);
    const n = nativeIds.get(id);
    if (n) { (n[0] === 'i' ? nativeCI : nativeCT)(n[1]); nativeIds.delete(id); }
  };

  // Strip smooth scrolling: the landing's camera already damps toward the target.
  const strip = (o) => (o && typeof o === 'object' ? { ...o, behavior: 'auto' } : o);
  const sTo = window.scrollTo.bind(window);
  window.scrollTo = (a, b) => (typeof a === 'object' ? sTo(strip(a)) : sTo(a, b));
  const sBy = window.scrollBy.bind(window);
  window.scrollBy = (a, b) => (typeof a === 'object' ? sBy(strip(a)) : sBy(a, b));
  const sIV = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) { return sIV.call(this, typeof o === 'object' ? strip(o) : o); };

  function syncAnimations() {
    if (!document.getAnimations) return;
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) {
        const ct = Number(a.currentTime) || 0;
        seen.set(a, clock - ct);
        try { a.pause(); } catch (e) { /* ignore */ }
      }
      try { a.currentTime = clock - seen.get(a); } catch (e) { /* ignore */ }
    }
  }

  function runTimersUntil(target) {
    for (let guard = 0; guard < 10000; guard++) {
      let next = null;
      for (const [id, t] of timers) if (t.at <= target && (!next || t.at < next[1].at)) next = [id, t];
      if (!next) break;
      const [id, t] = next;
      clock = Math.max(clock, t.at);
      if (t.every) t.at += t.every; else timers.delete(id);
      try { typeof t.fn === 'function' ? t.fn(...(t.args || [])) : (0, eval)(t.fn); } catch (e) { console.error(e); }
    }
    clock = target;
  }

  window.__vt = {
    // Switch from real time to the virtual clock (pending native callbacks are moved over).
    freeze() {
      if (!auto) return;
      clock = realNow();
      auto = false;
      for (const [id, n] of nativeIds) {
        if (n[0] === 'raf') { nativeCaf(n[1]); }
      }
      // rAF loops re-register on their next frame; nudge them by one native frame first.
    },
    step(ms) {
      const target = clock + ms;
      runTimersUntil(target);
      const q = rafQ; rafQ = new Map();
      for (const cb of q.values()) { try { cb(clock); } catch (e) { console.error(e); } }
      syncAnimations();
      return clock;
    },
    get now() { return clock; },
    get auto() { return auto; },
    pending() { return { timers: timers.size, raf: rafQ.size }; },
    realSetTimeout,
  };
})();
