// 用户视频只提供门帘纹理和运动；机身、灰墙、座椅始终来自首页静图。
const SOURCE = { x: 920, y: 52, w: 532, h: 1020 };
const TARGET = { x: 714, y: 398, w: 407, h: 780, imageW: 1483, imageH: 1551 };

export function createCurtainVideo(machine) {
  const windowEl = document.createElement('div');
  windowEl.className = 'curtain-video-window';
  windowEl.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  const video = document.createElement('video');
  video.className = 'curtain-video-source';
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.tabIndex = -1;
  video.disablePictureInPicture = true;
  video.src = './assets/booth/curtain-door.mp4';
  windowEl.append(canvas, video);
  machine.append(windowEl);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = machine.querySelector(':scope > img');
  const abort = new AbortController();
  let disposed = false, running = false, callback = 0, raf = 0;
  let startupTimer = 0, finishTimer = 0, stallTimer = 0, resolvePlay = null;

  function size() {
    const box = image.getBoundingClientRect(), parent = machine.getBoundingClientRect();
    const width = box.width * TARGET.w / TARGET.imageW;
    const height = box.height * TARGET.h / TARGET.imageH;
    windowEl.style.left = `${box.left - parent.left + box.width * TARGET.x / TARGET.imageW}px`;
    windowEl.style.top = `${box.top - parent.top + box.height * TARGET.y / TARGET.imageH}px`;
    windowEl.style.width = `${width}px`;
    windowEl.style.height = `${height}px`;
    const resolution = Math.min(width * Math.min(window.devicePixelRatio || 1, 1.5), 384);
    canvas.width = Math.max(1, Math.round(resolution));
    canvas.height = Math.max(1, Math.round(resolution * TARGET.h / TARGET.w));
    if (video.readyState >= 2 && running) draw();
  }

  function draw() {
    if (disposed || video.readyState < 2) return false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, SOURCE.x, SOURCE.y, SOURCE.w, SOURCE.h, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height), data = frame.data;
    // 按红色优势取帘布，去掉门框与灰墙；帘布内的暗褶皱仍保持不透明。
    for (let y = 0; y < canvas.height; y++) {
      let left = canvas.width, right = -1;
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        if (data[i] - Math.max(data[i+1] * 1.28, data[i+2] * 1.18) > 9 && data[i] > 18) {
          left = Math.min(left, x); right = x;
        }
      }
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        const red = data[i] - Math.max(data[i+1] * 1.28, data[i+2] * 1.18);
        const darkFold = x > left && x < right && Math.max(data[i], data[i+1], data[i+2]) < 48;
        data[i+3] = darkFold ? 255 : Math.round(255 * Math.max(0, Math.min(1, (red - 3) / 7)));
      }
    }
    ctx.putImageData(frame, 0, 0);
    windowEl.classList.add('visible');
    return true;
  }

  function cancelFrames() {
    if (callback && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(callback);
    cancelAnimationFrame(raf);
    callback = raf = 0;
  }
  function complete(success) {
    if (!resolvePlay) return;
    if (success) draw();
    running = false;
    cancelFrames();
    clearTimeout(startupTimer); clearTimeout(finishTimer); clearTimeout(stallTimer);
    video.pause();
    if (!success) windowEl.classList.remove('visible');
    const resolve = resolvePlay; resolvePlay = null;
    resolve(success);
  }
  function schedule() {
    if (!running || disposed) return;
    const frame = () => {
      callback = raf = 0;
      if (!running || disposed) return;
      try { draw(); schedule(); }
      catch (error) { console.warn('[curtain-video] 帧处理失败，使用原动画', error); complete(false); }
    };
    if (video.requestVideoFrameCallback) callback = video.requestVideoFrameCallback(frame);
    else raf = requestAnimationFrame(frame);
  }
  video.addEventListener('playing', () => {
    if (!running) return;
    clearTimeout(startupTimer); clearTimeout(stallTimer);
    if (!finishTimer) finishTimer = setTimeout(() => complete(false),
      (Number.isFinite(video.duration) ? video.duration * 1000 : 6000) + 3500);
  }, { signal: abort.signal });
  video.addEventListener('waiting', () => {
    if (running) {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => complete(false), 3000);
    }
  }, { signal: abort.signal });
  video.addEventListener('ended', () => complete(true), { signal: abort.signal });
  video.addEventListener('error', () => complete(false), { signal: abort.signal });
  const ro = new ResizeObserver(size);
  ro.observe(image); ro.observe(machine);
  image.addEventListener('load', size, { signal: abort.signal });
  size();

  return {
    play() {
      if (disposed || running) return Promise.resolve(false);
      running = true;
      return new Promise(resolve => {
        resolvePlay = resolve;
        startupTimer = setTimeout(() => complete(false), 4000);
        schedule();
        // 静音内联播放直接发生在 START 点击事件内，兼容移动端播放策略。
        video.play().catch(() => complete(false));
      });
    },
    destroy() {
      disposed = true;
      complete(false);
      cancelFrames();
      clearTimeout(startupTimer); clearTimeout(finishTimer); clearTimeout(stallTimer);
      ro.disconnect(); abort.abort();
      video.pause(); video.removeAttribute('src'); video.load();
      windowEl.remove();
    },
  };
}
