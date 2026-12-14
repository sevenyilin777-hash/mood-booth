// 只控制待机 .pixel-float；鼠标感应与点击离场继续使用各自的外层 transform。
const random = (min, max) => min + Math.random() * (max - min);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const smoother = t => t * t * t * (t * (t * 6 - 15) + 10);
const bezier = (a, b, c, d, t) => (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d;

export function createOrganicDrift({ layer, states, motion }) {
  const abort = new AbortController();
  const particles = states.map(state => ({
    ...state,
    rangeX: random(16, 25), rangeY: random(20, 32),
    dx: 0, dy: 0, segment: null, pause: random(.1, .8),
  }));
  let raf = 0, previous = 0, dirty = true, stopped = false, disposed = false;

  function textRect(node) {
    if (node.matches('button, .topbar')) return node.getBoundingClientRect();
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), rects = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      rects.push(...range.getClientRects());
    }
    return rects.length ? {
      left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)),
      top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)),
    } : node.getBoundingClientRect();
  }

  function measure() {
    const nodes = [...document.querySelectorAll(
      '.intro-title, .intro-sub, .intro-en, .intro-cta .btn, .intro-cta .note, .intro .topbar')];
    const obstacles = nodes.map(node => {
      const r = textRect(node);
      const margin = node.matches('.intro-title') ? 56 : node.matches('.topbar') ? 18 : 32;
      return { left: r.left - margin, right: r.right + margin,
        top: r.top - margin, bottom: r.bottom + margin };
    });
    const image = document.querySelector('.intro-machine-visual > img');
    if (image) {
      const r = image.getBoundingClientRect();
      obstacles.push({ left: r.left + r.width * .16 - 12, right: r.left + r.width * .843 + 12,
        top: r.top + r.height * .062 - 12, bottom: r.top + r.height * .186 + 12 });
    }
    for (const p of particles) {
      // item 不参与待机位移，永远是原始锚点，不以浮动后的坐标生成下一段。
      const r = p.item.getBoundingClientRect(), a = Math.abs((p.spec.angle || 0) * Math.PI / 180);
      const halfW = (r.width * Math.cos(a) + r.height * Math.sin(a)) / 2 + 14;
      const halfH = (r.height * Math.cos(a) + r.width * Math.sin(a)) / 2 + 14;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      let clearance = Infinity;
      for (const box of obstacles) {
        const qx = clamp(x, box.left - halfW, box.right + halfW);
        const qy = clamp(y, box.top - halfH, box.bottom + halfH);
        clearance = Math.min(clearance, Math.hypot(x - qx, y - qy));
      }
      // 靠近文字的图案缩小幅度；整个控制点矩形都在文字安全区外。
      const scale = clamp((clearance - 2) / Math.hypot(p.rangeX, p.rangeY), 0, 1);
      p.rx = Math.min(p.rangeX * scale, Math.max(0, x - halfW - 6), Math.max(0, innerWidth - halfW - 6 - x));
      p.ry = Math.min(p.rangeY * scale, Math.max(0, y - halfH - 6), Math.max(0, innerHeight - halfH - 6 - y));
      p.dx = clamp(p.dx, -p.rx, p.rx); p.dy = clamp(p.dy, -p.ry, p.ry);
      p.segment = null;
      p.float.style.transform = `translate(${p.dx.toFixed(3)}px,${p.dy.toFixed(3)}px)`;
    }
    dirty = false;
  }

  function nextSegment(p) {
    const angle = random(0, Math.PI * 2), distance = random(.35, 1);
    const end = { x: Math.cos(angle) * p.rx * distance, y: Math.sin(angle) * p.ry * distance };
    p.segment = {
      from: { x: p.dx, y: p.dy }, end,
      c1: { x: clamp(p.dx + random(-.6, .6) * p.rx, -p.rx, p.rx),
        y: clamp(p.dy + random(-.6, .6) * p.ry, -p.ry, p.ry) },
      c2: { x: clamp(end.x + random(-.6, .6) * p.rx, -p.rx, p.rx),
        y: clamp(end.y + random(-.6, .6) * p.ry, -p.ry, p.ry) },
      duration: random(2.8, 5), elapsed: 0,
    };
  }

  function tick(now) {
    raf = 0;
    if (stopped || disposed || motion.matches || document.hidden) return;
    const dt = Math.min(.04, previous ? (now - previous) / 1000 : 0);
    previous = now;
    if (dirty) measure();
    for (const p of particles) {
      if (p.pause > 0) { p.pause -= dt; continue; }
      if (!p.segment) nextSegment(p);
      const s = p.segment;
      s.elapsed = Math.min(s.duration, s.elapsed + dt);
      const t = smoother(s.elapsed / s.duration);
      // 贝塞尔控制点全部限制在锚点附近，曲线不超出范围，也不会累计漂移。
      p.dx = bezier(s.from.x, s.c1.x, s.c2.x, s.end.x, t);
      p.dy = bezier(s.from.y, s.c1.y, s.c2.y, s.end.y, t);
      p.float.style.transform = `translate(${p.dx.toFixed(3)}px,${p.dy.toFixed(3)}px)`;
      if (s.elapsed >= s.duration) { p.segment = null; p.pause = random(.15, .7); }
    }
    raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (!raf && !stopped && !disposed && !motion.matches && !document.hidden) {
      previous = 0; raf = requestAnimationFrame(tick);
    }
  }
  function invalidate() { dirty = true; wake(); }
  const ro = new ResizeObserver(invalidate);
  ro.observe(layer);
  for (const p of particles) ro.observe(p.item);
  for (const node of document.querySelectorAll('.intro-copy, .intro .topbar')) ro.observe(node);
  window.addEventListener('resize', invalidate, { signal: abort.signal });
  window.addEventListener('scroll', invalidate, { signal: abort.signal, capture: true, passive: true });
  document.addEventListener('animationend', e => {
    if (e.animationName === 'pageIn') invalidate();
  }, { signal: abort.signal });
  document.fonts?.ready.then(() => { if (!disposed) invalidate(); });
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf); raf = 0; previous = 0;
    if (!document.hidden) invalidate();
  }, { signal: abort.signal });
  motion.addEventListener('change', () => {
    cancelAnimationFrame(raf); raf = 0; previous = 0;
    if (motion.matches) {
      for (const p of particles) {
        p.dx = p.dy = 0; p.segment = null; p.float.style.transform = 'none';
      }
    } else invalidate();
  }, { signal: abort.signal });
  wake();
  return {
    // 保持点击瞬间的微浮动偏移，继续播放原有外层离场动画。
    stop() { stopped = true; cancelAnimationFrame(raf); raf = 0; },
    destroy() { disposed = true; cancelAnimationFrame(raf); ro.disconnect(); abort.abort(); },
  };
}
