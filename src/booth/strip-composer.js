// 照片条合成：把 4 张照片（或占位帧）排进相纸，输出 canvas / PNG。
// DOM 端的展示用 ui/photo-strip.js，本模块只负责「最终合成与下载」，
// 两边共享 photo-store 的数据结构。
// 主题：light = 白色相纸（DEVELOP 出片动画用 DOM 呈现，此处备用）
//       dark  = 黑色相纸边框（RESULT 展示 + PNG 下载）

const SCALE = 2; // 2x 导出，视网膜屏清晰

export const STRIP_LAYOUT = {
  width: 520,        // 逻辑宽
  frame: 440,        // 单格边长（正方形）
  gutter: 12,        // 格间距（细窄）
  padSide: 40,       // 左右相纸边
  padTop: 44,
  footer: 168,       // 底部品牌区高度
  padBottom: 44,
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function pad2(n) { return String(n).padStart(2, "0"); }

export function getCaptureDate(photos) {
  const firstCapture = photos.find(photo => Number.isFinite(photo?.ts) && photo.ts > 0);
  return firstCapture ? new Date(firstCapture.ts) : new Date();
}

export function stripDateText(d = new Date()) {
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

/** 画一个占位帧（明确标注，避免与真实照片混淆） */
function paintPlaceholder(ctx, x, y, size, index, dark) {
  ctx.save();
  ctx.fillStyle = dark ? "#1a1b1f" : "#f2f3f4";
  ctx.fillRect(x, y, size, size);
  // 斜纹
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)";
  ctx.lineWidth = 10;
  for (let i = -size; i < size * 2; i += 34) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + size);
    ctx.lineTo(x + i + size, y);
    ctx.stroke();
  }
  ctx.fillStyle = dark ? "#7d8288" : "#9aa0a7";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${Math.round(size * 0.1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.fillText("PLACEHOLDER", x + size / 2, y + size / 2 - size * 0.04);
  ctx.font = `${Math.round(size * 0.075)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.fillText(`占位素材 · FRAME ${pad2(index + 1)}`, x + size / 2, y + size / 2 + size * 0.08);
  ctx.restore();
}

/** 与四格预览一致，居中裁成正方形并铺满相纸。 */
function paintCover(ctx, img, x, y, w, h) {
  const side = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2,
    side, side, x, y, w, h);
}

/**
 * 合成照片条。
 * @param {Array} photos photo-store 的照片数组（dataUrl 可为 null → 占位帧）
 * @param {{theme?: "light"|"dark", date?: Date}} opts
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function composeStrip(photos, { theme = "dark", date = getCaptureDate(photos) } = {}) {
  const dark = theme === "dark";
  const L = STRIP_LAYOUT;
  const frames = Math.max(1, photos.length);
  const totalH = L.padTop + frames * L.frame + (frames - 1) * L.gutter + L.footer + L.padBottom;

  const canvas = document.createElement("canvas");
  canvas.width = L.width * SCALE;
  canvas.height = totalH * SCALE;
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  // 相纸底
  ctx.fillStyle = dark ? "#0b0b0d" : "#ffffff";
  ctx.fillRect(0, 0, L.width, totalH);
  if (dark) {
    ctx.strokeStyle = "#1d1d21";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, L.width - 1, totalH - 1);
  }

  // 照片帧（真实照片中心正方形裁切；缺失 → 占位帧）
  const fx = (L.width - L.frame) / 2;
  for (let i = 0; i < frames; i++) {
    const p = photos[i];
    const y = L.padTop + i * (L.frame + L.gutter);
    if (p?.dataUrl) {
      try {
        const img = await loadImage(p.dataUrl);
        paintCover(ctx, img, fx, y, L.frame, L.frame);
      } catch {
        paintPlaceholder(ctx, fx, y, L.frame, i, dark);
      }
    } else {
      paintPlaceholder(ctx, fx, y, L.frame, i, dark);
    }
  }

  // 底部品牌区
  const footY = L.padTop + frames * L.frame + (frames - 1) * L.gutter;
  const ink = dark ? "#ffffff" : "#0b0b0c";
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = `700 30px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "9px";
  ctx.fillText("MOOD BOOTH", L.width / 2, footY + 78);

  // 情绪色点
  const dotR = 4.5;
  const gap = 26;
  let dx = L.width / 2 - (photos.length - 1) * gap / 2;
  for (const p of photos) {
    ctx.beginPath();
    ctx.fillStyle = p?.moodColor || "#9aa0a7";
    ctx.arc(dx, footY + 112, dotR, 0, Math.PI * 2);
    ctx.fill();
    dx += gap;
  }

  ctx.globalAlpha = 0.65;
  ctx.fillStyle = ink;
  ctx.font = `500 11px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "3px";
  ctx.fillText(stripDateText(date), L.width / 2, footY + 139);
  ctx.globalAlpha = 1;

  return canvas;
}

/** 合成并触发 PNG 下载 */
export async function downloadStrip(photos, opts) {
  // 正常流程直接下载 DEVELOP 缓存的 PNG，避免时间/再次解码造成成片差异。
  let url = getCachedStripUrl(photos);
  if (!url) {
    const canvas = await composeStrip(photos, opts);
    url = canvas.toDataURL("image/png");
    cacheStripUrl(photos, url);
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = `mood-booth-strip-${Date.now()}.png`;
  a.click();
}

// ---- 成片缓存：DEVELOP 出片动画与 RESULT 展示复用同一张合成位图 ----
let cachedStrip = null; // { key, url }

function stripKey(photos) {
  return photos.map((p) => p.id).join("-");
}

/** DEVELOP 合成完成后调用，供 RESULT 复用同一份成片 */
export function cacheStripUrl(photos, url) {
  cachedStrip = { key: stripKey(photos), url };
}

/** 照片未变化时返回缓存的成片 dataURL，否则 null */
export function getCachedStripUrl(photos) {
  return cachedStrip && cachedStrip.key === stripKey(photos) ? cachedStrip.url : null;
}

/** 结束或重新开始会话时释放旧成片缓存。 */
export function clearCachedStrip() { cachedStrip = null; }
