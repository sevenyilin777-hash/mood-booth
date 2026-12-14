import { CAMERA_FILTER, applyCameraLook } from "./camera-look.js";

// 只在显示帧中合成。快门不推进动画、不读取新视频帧、不重新绘制元素。
export function createCaptureSurface({ stage, video, film, layers, isFilterEnabled }) {
  const canvas = document.createElement("canvas");
  canvas.className = "capture-surface";
  canvas.setAttribute("aria-hidden", "true");
  stage.append(canvas);
  stage.classList.add("has-capture-surface");
  const ctx = canvas.getContext("2d");
  let raf = 0;
  let ready = false;

  function render() {
    raf = requestAnimationFrame(render);
    const rect = stage.getBoundingClientRect();
    if (video.readyState < 2 || !video.videoWidth || !rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const filtered = isFilterEnabled();
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    if (filtered && "filter" in ctx) ctx.filter = CAMERA_FILTER;
    ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.restore();
    if (filtered) {
      if (!("filter" in ctx)) applyCameraLook(ctx, width, height);
      ctx.drawImage(film, 0, 0, width, height);
    }
    // 与原 DOM 叠放顺序相同。位图已保存元素的变换、透明度与层级。
    for (const layer of [layers.fxBack, layers.person, layers.fxMain]) {
      if (layer?.width && layer?.height) ctx.drawImage(layer, 0, 0, width, height);
    }
    ready = true;
  }
  raf = requestAnimationFrame(render);

  return {
    snapshot() {
      // 同步生成独立、无损的数据；UI 闪光与提示从未绘入此画布。
      return ready ? canvas.toDataURL("image/png") : null;
    },
    destroy() {
      cancelAnimationFrame(raf);
      canvas.remove();
      stage.classList.remove("has-capture-surface");
    },
  };
}
