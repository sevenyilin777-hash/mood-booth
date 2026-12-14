import { createOrganicDrift } from "./organic-drift.js";

// 首页拼贴：相对于 1396×1652 机身图定位，三层 transform 分离漂浮/感应/转场。
// 复用互动素材；仅在首页画布换色，保留原素材与透明像素边缘。
// 参考新构图：左侧红花/绿星/蓝色几何，右侧蓝星/粉花/水滴。
// 两侧以大花为主、星芒为底，小号散点沿花簇边缘分布；保持机身中央留白。
// 围绕当前机身错落分布，使用二十四个原素材；中央与招牌处留白。
const MOTIFS = [
  { id: 'red-flower', src: 'happy/flower-5p', x: 7.2, y: 62.5, w: 24.61, angle: -8, color: '#ff334b', dir: [-1,-1], period: 4.6, float: 4, z: 3 },
  { id: 'green-spark', src: 'happy/star-chunky', x: 37, y: 71.5, w: 13.91, color: '#59c900', dir: [-1,1], period: 4.1, float: 3, drift: 2, z: 2 },
  { id: 'left-blue', src: 'happy/star-diamond', x: 8, y: 75.5, w: 24.61, color: '#0088ff', dir: [-1,1], period: 3.7, float: 5, drift: 3, z: 1 },
  { id: 'small-pink', src: 'happy/flower-small', x: -2.35, y: 72.5, w: 10.7, angle: 6, color: '#ed20ed', dir: [-1,1], period: 3.6, float: 3, drift: 2, z: 3 },
  { id: 'orange-rays', src: 'surprised/fw-01', x: 48, y: 74.5, w: 11.77, dir: [0,1], color: '#ff8a00', period: 4.7, float: 3, drift: -2, z: 3 },
  { id: 'right-blue', src: 'happy/star-diamond', color: '#8d37ff', x: 99.23, y: 56.5, w: 23.54, dir: [1,-1], period: 4.3, float: 3, drift: -2, z: 2 },
  { id: 'right-pink-flower', src: 'happy/flower-4p', x: 94.19, y: 74.5, w: 24.61, angle: -6, color: '#f52c96', dir: [1,1], period: 4.9, float: 5, drift: 2, z: 3 },
  { id: 'blue-drop', src: 'sad/drop-2', x: 118.84, y: 80.5, w: 6.27, color: '#00a9f2', dir: [1,1], period: 4.1, float: 4, drift: 2, z: 2 },
  { id: 'violet-firework', src: 'surprised/fw-08', x: 12.79, y: 40.5, w: 8.35, dir: [-1,-1], color: '#a53bff', period: 4.4, float: 3, drift: -2, z: 2 },
  { id: 'left-teardrop', src: 'sad/drop-1', x: 59, y: 80, w: 5.56, color: '#0063ef', dir: [-1,1], period: 4.5, float: 4, drift: 2, z: 3 },
  { id: 'lower-pink-flower', src: 'happy/flower-small', color: '#ff4568', x: 114.69, y: 86.5, w: 9.63, angle: -6, dir: [0,1], period: 4.2, float: 3, drift: 1, z: 3 },
  { id: 'mint-firework', src: 'surprised/fw-05', x: 95.61, y: 85.5, w: 11.77, dir: [1,1], color: '#00b893', period: 4.8, float: 4, drift: -2, z: 2 },
  { id: 'lavender-flower', src: 'happy/flower-4p', x: -8.66, y: 78.5, w: 20.33, color: '#b13cff', angle: 8, dir: [-1,1], period: 4.7, float: 4, drift: -1, z: 3 },
  { id: 'apricot-flower', src: 'happy/flower-5p', x: 32, y: 83, w: 17.12, color: '#ff9e00', angle: 10, dir: [-1,1], period: 4.3, float: 3, drift: 2, z: 3 },
  { id: 'mint-small-flower', src: 'happy/flower-small', x: 50, y: 87, w: 9.63, color: '#00b7a3', angle: 0, dir: [0,1], period: 4.6, float: 3, z: 4 },
  { id: 'gold-diamond', src: 'happy/star-diamond', x: 38.72, y: 63.5, w: 8.56, color: '#ffc400', dir: [-1,1], period: 4.1, float: 4, drift: -2, z: 2 },
  { id: 'tiny-blue-star', src: 'happy/star-chunky', x: -7.17, y: 64.5, w: 6.96, color: '#00c0e8', dir: [-1,-1], period: 3.9, float: 3, drift: 1, z: 2 },
  { id: 'ice-firework', src: 'surprised/fw-08', x: 113.79, y: 44.5, w: 8.35, color: '#00a6bd', dir: [-1,-1], period: 4.5, float: 3, drift: -1, z: 2 },
  { id: 'gold-underlay', src: 'surprised/fw-05', x: -10.66, y: 76.5, w: 20.33, color: '#ffca00', dir: [-1,1], period: 4.9, float: 4, z: 1 },
  { id: 'violet-rays', src: 'surprised/fw-01', x: 114.72, y: 70.5, w: 8.56, color: '#d622ff', dir: [1,-1], period: 4.2, float: 3, drift: 1, z: 2 },
  { id: 'fuchsia-flower', src: 'happy/flower-4p', x: 58, y: 36, w: 12, color: '#ff19c3', angle: 8, dir: [1,-1], period: 4.4, float: 4, z: 3 },
  { id: 'lime-flower', src: 'happy/flower-5p', x: 76, y: 52, w: 11, color: '#b4d800', angle: -10, dir: [1,-1], period: 4.7, float: 3, z: 3 },
  { id: 'tangerine-star', src: 'happy/star-diamond', x: 15, y: 28, w: 8, color: '#ff6200', dir: [-1,-1], period: 4.2, float: 4, z: 2 },
  { id: 'electric-firework', src: 'surprised/fw-09', x: 93, y: 24, w: 10, color: '#2a55ff', dir: [1,-1], period: 4.6, float: 3, z: 2 },
];

export function createIntroPixels(machine) {
  const layer = document.createElement('div');
  layer.className = 'intro-pixels';
  layer.setAttribute('aria-hidden', 'true');
  machine.append(layer);
  const abort = new AbortController();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let disposed = false, popping = false, raf = 0, previous = 0;
  let pointer = null;
  const animations = [];
  const states = MOTIFS.map((spec, i) => {
    const item = document.createElement('div');
    item.className = 'intro-pixel';
    item.dataset.motif = spec.id;
    item.style.cssText = `left:${spec.x}%;top:${spec.y}%;width:${spec.w}%;z-index:${spec.z};--period:${spec.period}s;--phase:${-i * .47}s;--float:${spec.float * 4}px;--drift:${(spec.drift || 0) * 2.5}px;--angle:${spec.angle || 0}deg`;
    const sense = document.createElement('div');
    sense.className = 'pixel-sense';
    const float = document.createElement('div');
    float.className = 'pixel-float';
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.className = 'pixel-art';
    img.src = `./assets/${spec.src}.png`;
    float.append(img); sense.append(float); item.append(sense); layer.append(item);
    if (spec.color || spec.crop) {
      img.decode().then(() => {
        if (disposed) return;
        const [x,y,w,h] = spec.crop || [0,0,img.naturalWidth,img.naturalHeight];
        const canvas = document.createElement('canvas');
        canvas.className = 'pixel-art'; canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img,x,y,w,h,0,0,w,h);
        if (spec.color) {
          // 花芯与星星的浅色细节保留，避免换色后成为一整块剪影。
          const original = spec.src.startsWith('happy/') ? ctx.getImageData(0,0,w,h) : null;
          ctx.globalCompositeOperation = 'source-in';
          ctx.fillStyle = spec.color; ctx.fillRect(0,0,w,h);
          if (original) {
            const tinted = ctx.getImageData(0,0,w,h);
            for (let i = 0; i < original.data.length; i += 4) {
              const [r,g,b] = original.data.subarray(i, i + 3);
              if (Math.min(r,g,b) > 220 && Math.max(r,g,b) - Math.min(r,g,b) < 24) {
                tinted.data[i] = r; tinted.data[i+1] = g; tinted.data[i+2] = b;
              }
            }
            ctx.putImageData(tinted,0,0);
          }
        }
        img.replaceWith(canvas);
      }).catch(() => { if (!disposed && spec.color) img.style.visibility = 'hidden'; });
    }
    return {spec,item,sense,float,x:0,y:0,vx:0,vy:0};
  });

  const organic = createOrganicDrift({ layer, states, motion });

  function tick(now) {
    if (disposed || popping || motion.matches) { raf = 0; return; }
    const dt = Math.min(.032, previous ? (now-previous)/1000 : 1/60);
    previous = now;
    let unsettled = false;
    for (const s of states) {
      let tx = 0, ty = 0;
      if (pointer) {
        const r = s.float.getBoundingClientRect();
        const dx = r.left+r.width/2-pointer.x, dy = r.top+r.height/2-pointer.y;
        const d = Math.hypot(dx,dy), radius = Math.min(150,Math.max(90,r.width));
        if (d < radius && d > .01) {
          const push = 12*(1-d/radius);
          tx = dx/d*push; ty = dy/d*push;
        }
      }
      s.vx += ((tx-s.x)*110-s.vx*17)*dt;
      s.vy += ((ty-s.y)*110-s.vy*17)*dt;
      s.x += s.vx*dt; s.y += s.vy*dt;
      s.sense.style.transform = `translate(${s.x.toFixed(3)}px,${s.y.toFixed(3)}px)`;
      if (Math.abs(tx-s.x)+Math.abs(ty-s.y)+Math.abs(s.vx)+Math.abs(s.vy) > .04) unsettled = true;
    }
    raf = unsettled ? requestAnimationFrame(tick) : 0;
    if (!raf) previous = 0;
  }
  function wake() { if (!raf && !popping && !motion.matches) raf = requestAnimationFrame(tick); }
  const leave = () => { pointer = null; wake(); };
  window.addEventListener('pointermove', e => {
    if (popping || motion.matches || e.pointerType === 'touch') return;
    pointer = {x:e.clientX,y:e.clientY}; wake();
  }, {signal:abort.signal,passive:true});
  document.documentElement.addEventListener('pointerleave',leave,{signal:abort.signal});
  window.addEventListener('blur',leave,{signal:abort.signal});
  window.addEventListener('resize',leave,{signal:abort.signal});
  motion.addEventListener('change',() => {
    pointer = null;
    if (motion.matches) {
      cancelAnimationFrame(raf); raf = 0;
      for (const s of states) { s.x=s.y=s.vx=s.vy=0; s.sense.style.transform='none'; }
    }
  },{signal:abort.signal});

  return {
    pop() {
      if (disposed || popping || motion.matches) return;
      popping = true;
      organic.stop();
      cancelAnimationFrame(raf); raf=0;
      layer.classList.add('is-popping');
      for (const [i,s] of states.entries()) {
        const r = s.float.getBoundingClientRect(), [dx,dy] = s.spec.dir;
        const x = dx < 0 ? -r.right-60 : dx > 0 ? innerWidth-r.left+60 : 0;
        const y = dy < 0 ? -r.bottom-60 : innerHeight-r.top+60;
        const scale = s.spec.id === 'orange-rays' ? 1.06 : 1.025;
        animations.push(s.item.animate([
          {transform:'translate(0,0) scale(1)',opacity:1,offset:0},
          {transform:'translate(0,6px) scale(.98, .96)',opacity:1,offset:.17,easing:'cubic-bezier(.18,.7,.3,1)'},
          {transform:`translate(${x*.18}px,${y*.18}px) scale(${scale})`,opacity:1,offset:.43},
          {transform:`translate(${x*.78}px,${y*.78}px) scale(1)`,opacity:1,offset:.82},
          {transform:`translate(${x}px,${y}px) scale(1)`,opacity:0,offset:1},
        ],{duration:700,delay:(i%3)*35,fill:'forwards',easing:'cubic-bezier(.45,0,.7,1)'}));
      }
    },
    destroy() {
      disposed=true; organic.destroy(); abort.abort(); cancelAnimationFrame(raf);
      for (const animation of animations) animation.cancel();
      layer.remove();
    },
  };
}
