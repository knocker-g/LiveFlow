// PREPARED ONLY. Watch page top-frame Console; change label only to A, B or A2.
void (() => {
  'use strict';
  const label = 'A';
  const out = { version: 'G15_DOM_MOTION_V1', observer: 'OBSERVER_AFFECTED', label,
    status: 'NOT_OBSERVABLE', reason: 'CONTEXT', documentId: 'NOT_OBSERVABLE',
    visibleCandidates: 0, paired: 0, movingLeft: 0, animationAdvancing: 0,
    capped: false, humanPaintVisibility: 'NOT_OBSERVABLE' };
  const emit = () => console.log(JSON.stringify(out));
  try {
    if (!['A','B','A2'].includes(label) || window !== window.top ||
        location.protocol !== 'https:' || location.hostname !== 'www.youtube.com' ||
        location.pathname !== '/watch') return emit();
    if (document.visibilityState !== 'visible') { out.reason = 'HIDDEN'; return emit(); }
    const roots = document.querySelectorAll('#liveflow-overlay-root');
    const surfaces = document.querySelectorAll('#liveflow-danmaku-surface');
    if (roots.length !== 1 || surfaces.length !== 1 || surfaces[0].parentElement !== roots[0]) {
      out.reason = 'ROOT_ABSENT_OR_AMBIGUOUS'; return emit();
    }
    const root = roots[0], surface = surfaces[0], start = performance.now();
    const bounds = surface.getBoundingClientRect();
    const visible = node => {
      let l = 0, t = 0, r = innerWidth, b = innerHeight;
      for (let p = node; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) <= 0) return false;
        if (p === surface || p === root || /hidden|clip|scroll|auto/.test(s.overflowX + s.overflowY)) {
          const q = p.getBoundingClientRect(); l = Math.max(l,q.left); t = Math.max(t,q.top);
          r = Math.min(r,q.right); b = Math.min(b,q.bottom);
        }
      }
      const q = node.getBoundingClientRect();
      return q.width > 0 && q.height > 0 && q.right > l && q.left < r && q.bottom > t && q.top < b;
    };
    const nodes = surface.querySelectorAll(':scope > .liveflow-danmaku');
    out.capped = nodes.length > 128;
    const rows = [];
    for (let i = 0; i < Math.min(nodes.length,128); i++) {
      const node = nodes[i], glyph = node.querySelector('.liveflow-danmaku-message');
      if (!glyph || !visible(glyph)) continue;
      const a = node.getAnimations().filter(x => x.effect?.target === node);
      if (a.length !== 1 || a[0].playState !== 'running' || !Number.isFinite(a[0].currentTime)) continue;
      rows.push({node,glyph,animation:a[0],time:a[0].currentTime,x:glyph.getBoundingClientRect().left-bounds.left});
    }
    out.visibleCandidates = rows.length;
    if (!rows.length) { out.reason = 'NO_VISIBLE_ANIMATED_GLYPH'; return emit(); }
    // One delayed observation, one rAF. No loop/listener/hook/Product call.
    setTimeout(() => requestAnimationFrame(() => {
      try {
        const elapsed = performance.now() - start;
        if (elapsed > 2000 || elapsed < 900) { out.reason = 'SAMPLE_WINDOW_MISSED'; return emit(); }
        if (!root.isConnected || !surface.isConnected || document.visibilityState !== 'visible') {
          out.reason = 'LIFECYCLE_CHANGED'; return emit();
        }
        const now = surface.getBoundingClientRect();
        if (Math.abs(now.left-bounds.left)>1 || Math.abs(now.top-bounds.top)>1 ||
            Math.abs(now.width-bounds.width)>1 || Math.abs(now.height-bounds.height)>1) {
          out.reason = 'SURFACE_CHANGED'; return emit();
        }
        for (const row of rows) {
          if (performance.now()-start>2000) { out.reason='SAMPLE_WINDOW_MISSED'; return emit(); }
          if (!row.node.isConnected || row.node.parentElement !== surface || !visible(row.glyph)) continue;
          out.paired++;
          const x = row.glyph.getBoundingClientRect().left-now.left;
          const advancing = row.animation.playState === 'running' && row.animation.currentTime > row.time;
          if (advancing) out.animationAdvancing++;
          if (advancing && x < row.x-1) out.movingLeft++;
        }
        out.status = out.movingLeft ? 'DOM_MOTION_OBSERVED' : 'NOT_OBSERVABLE';
        out.reason = out.movingLeft ? 'PAIRED_GLYPH_LEFTWARD' : 'NO_PAIRED_MOTION'; emit();
      } catch (_) { out.status='NOT_OBSERVABLE'; out.reason='READ_FAILED'; emit(); }
    }), 1000);
  } catch (_) { out.reason='READ_FAILED'; emit(); }
})();
