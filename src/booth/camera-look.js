// 实时预览与快门共用：中性黑白、深黑位与细胶片颗粒。
export const CAMERA_FILTER = "grayscale(1) contrast(1.22) brightness(0.94)";

// Safari 不支持部分版本的 CanvasRenderingContext2D.filter。
// 直接写入像素，保证成片与下载文件真正带有色调，而非仅显示 CSS。
export function applyCameraLook(ctx, width, height) {
  const image = ctx.getImageData(0, 0, width, height);
  const p = image.data;
  for (let i = 0; i < p.length; i += 4) {
    const gray = p[i] * 0.2126 + p[i + 1] * 0.7152 + p[i + 2] * 0.0722;
    // 与预览 grayscale → contrast(1.22) → brightness(.94) 对齐。
    const contrasted = Math.max(0, Math.min(255, (gray - 127.5) * 1.22 + 127.5));
    const tone = contrasted * 0.94;
    p[i] = p[i + 1] = p[i + 2] = tone;
  }
  ctx.putImageData(image, 0, 0);
}

export function createFilmTexture() {
  const canvas = document.createElement("canvas");
  canvas.className = "camera-film";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = canvas.height = 720;
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(720, 720);
  // 固定噪声避免预览闪烁；拍照裁切同一张纹理。
  let seed = 42;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const light = seed >>> 31;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = light ? 255 : 0;
    // 轻量黑白颗粒：提高可见度，最大不透明度约 9%。
    pixels.data[i + 3] = (seed >>> 24) % 24;
  }
  ctx.putImageData(pixels, 0, 0);
  const vignette = ctx.createRadialGradient(360, 330, 140, 360, 360, 510);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.18)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, 720, 720);
  return canvas;
}
