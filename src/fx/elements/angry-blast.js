// 爆炸纹样 (ANGRY)：直接使用上传的 PNG 素材（assets/angry/blast-*.png，
// 原始红色像素风，不换色、不重绘）。
//
// 人物是爆炸中心，拳头只是触发器。每颗纹样摆在人物周围 8 个罗盘方向之一，
// 朝向 = 「人物中心 -> 图案位置」的方向，用离散变换表实现（禁止任意角度旋转）：
//   素材固有朝向为画布右上（↗）。
//   上=逆时针45° / 右上=原始 / 右=顺时针45° / 右下=垂直镜像（↗->↘）/
//   下=顺时针135° / 左下=水平+垂直镜像（↗->↙） / 左=逆时针135° / 左上=水平镜像（↗->↖）
// 绘制时关闭平滑（最近邻采样），旋转后仍保持像素硬边。
//
// 节奏：原 130ms 原地放大，复用原版双正弦短震，再在固定中心清晰停留；
// 总时长约 2.2s，最后 24% 淡出。没有径向位移、外飞或惯性漂移。

import { FxElement } from "../element.js";
import { easeOutCubic, smoothstep } from "../../animation/easing.js";
import { rand, pick } from "../../core/math.js";
import { getAssetSprite } from "../asset-library.js";
import { CONFIG } from "../../config.js";

const BLAST_ASSETS = ["blast-1", "blast-2", "blast-3", "blast-4"];
const CONTENT_BOUNDS = new WeakMap();

// 原 PNG 含透明边距；按实际可见像素计算尺寸，不用素材外框或中心间距代替。
function contentBounds(sprite) {
  if (!sprite) return { left: -0.5, right: 0.5, top: -0.5, bottom: 0.5 };
  if (CONTENT_BOUNDS.has(sprite)) return CONTENT_BOUNDS.get(sprite);
  const { width, height } = sprite;
  const pixels = sprite.getContext("2d").getImageData(0, 0, width, height).data;
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!pixels[(y * width + x) * 4 + 3]) continue;
    left = Math.min(left, x); right = Math.max(right, x + 1);
    top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  const side = Math.max(width, height);
  const bounds = { left: (left - width / 2) / side, right: (right - width / 2) / side,
    top: (top - height / 2) / side, bottom: (bottom - height / 2) / side };
  CONTENT_BOUNDS.set(sprite, bounds);
  return bounds;
}


// 8 个罗盘方向的离散变换（索引即 controller 传入的 dirIndex，0=上顺时针到 7=左上）
const DIR_TRANSFORMS = [
  { theta: -90, rot: -Math.PI / 4, flipH: false, flipV: false },  // 上
  { theta: -45, rot: 0, flipH: false, flipV: false },             // 右上（素材原始方向）
  { theta: 0, rot: Math.PI / 4, flipH: false, flipV: false },     // 右
  { theta: 45, rot: 0, flipH: false, flipV: true },               // 右下（垂直镜像）
  { theta: 90, rot: Math.PI * 0.75, flipH: false, flipV: false }, // 下
  { theta: 135, rot: 0, flipH: true, flipV: true },               // 左下（水平+垂直镜像）
  { theta: 180, rot: -Math.PI * 0.75, flipH: false, flipV: false },// 左
  { theta: -135, rot: 0, flipH: true, flipV: false },             // 左上（水平镜像）
];

export class AngryBlastElement extends FxElement {
  /**
   * @param {object} opts
   * @param {number} opts.dirIndex 罗盘方向索引 0-7（0=上，顺时针到 7=左上）
   */
  constructor(opts = {}) {
    const c = CONFIG.angryFx;
    const duration = opts.duration ?? c.durationMs + rand(-c.durationJitterMs, c.durationJitterMs);
    super({
      ...opts,
      size: (opts.size ?? rand(...c.size)) * c.sizeScale,
      duration,
      fadeIn: 0,
      fadeOut: 1 - c.fadeStartRatio,
      mood: "ANGRY",
    });

    this.assetId = pick(BLAST_ASSETS);
    this.dirIndex = ((opts.dirIndex ?? 1) % 8 + 8) % 8;
    this.base = { ...this.pos }; // 摆放位置固定，不追随拳头
    this.delayMs = Math.max(0, opts.delayMs ?? 0);
    this.burstMs = c.burstMs;
    this.shakeEnd = this.burstMs + rand(...c.shakeMs);
    this.shakeAmplitude = c.shakeAmplitude;
    this.shakeFadeMs = c.shakeFadeMs;
    this.shakeStartRatio = c.shakeStartRatio;
    this.shakeSecondary = c.shakeSecondary;
    this.shakeFrequencyX = [...c.shakeFrequencyX];
    this.shakeFrequencyY = [...c.shakeFrequencyY];
    this.p1 = rand(10);
    this.p2 = rand(10);
    this.fadeInMs = c.fadeInMs;
    this.fadeStart = duration * c.fadeStartRatio;
    this.fadeShrink = c.fadeShrink;
  }

  refresh(now) {
    // 复用图案/位置/尺寸；立即恢复清晰短震，保留约 2.2s 的剩余生命。
    this.age = this.burstMs;
    this.duration = this.burstMs + CONFIG.angryFx.durationMs + rand(-CONFIG.angryFx.durationJitterMs, CONFIG.angryFx.durationJitterMs);
    this.fadeStart = this.duration * CONFIG.angryFx.fadeStartRatio;
    this.delayMs = 0;
    this.done = this.dead = false;
    this.onUpdate(0, now);
  }

  alpha() {
    if (this.age <= this.delayMs) return 0;
    return smoothstep(0, this.fadeInMs, this.age - this.delayMs) * super.alpha();
  }

  onUpdate(dt, now = this.age) {
    const t = Math.max(0, this.age - this.delayMs);
    const k = easeOutCubic(Math.min(1, t / this.burstMs));
    let ox = 0, oy = 0;
    // 复用最初版本的幅度、频率与末段收敛，只删除原径向外冲偏移。
    if (t >= this.burstMs * this.shakeStartRatio && t < this.shakeEnd) {
      const amp = Math.min(1, (this.shakeEnd - t) / this.shakeFadeMs) * this.shakeAmplitude;
      ox = (Math.sin(now * this.shakeFrequencyX[0] + this.p1)
        + Math.sin(now * this.shakeFrequencyX[1] + this.p2) * this.shakeSecondary) * amp;
      oy = (Math.cos(now * this.shakeFrequencyY[0] + this.p2)
        + Math.sin(now * this.shakeFrequencyY[1] + this.p1) * this.shakeSecondary) * amp;
    }
    this.pos.x = this.base.x + ox;
    this.pos.y = this.base.y + oy;
    const fadeP = Math.max(0, Math.min(1, (this.age - this.fadeStart) / (this.duration - this.fadeStart)));
    this.scale = (0.35 + 0.65 * k) * (1 - this.fadeShrink * fadeP);
  }

  // 按最大展开尺寸、素材透明边距、离散旋转/翻转及完整震动范围预留空间。
  // 包括尚未展开/错峰等待的图案，避免稍后放大时再次相互覆盖。
  getPlacementBounds(position = this.base) {
    const b = contentBounds(getAssetSprite(this.assetId));
    const t = DIR_TRANSFORMS[this.dirIndex];
    const angle = t.rot + this.rotation;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const xs = [], ys = [];
    for (const x of [b.left, b.right]) for (const y of [b.top, b.bottom]) {
      const dx = x * this.size * 2 * (t.flipH ? -1 : 1);
      const dy = y * this.size * 2 * (t.flipV ? -1 : 1);
      xs.push(position.x + dx * cos - dy * sin);
      ys.push(position.y + dx * sin + dy * cos);
    }
    const pad = this.shakeAmplitude * (1 + this.shakeSecondary) + 1;
    return { left: Math.min(...xs) - pad, right: Math.max(...xs) + pad,
      top: Math.min(...ys) - pad, bottom: Math.max(...ys) + pad };
  }

  paint(ctx) {
    const sprite = getAssetSprite(this.assetId);
    if (!sprite) return; // 素材库未就绪
    const t = DIR_TRANSFORMS[this.dirIndex];
    ctx.imageSmoothingEnabled = false; // 离散旋转也保持像素硬边
    ctx.rotate(t.rot);
    if (t.flipH || t.flipV) ctx.scale(t.flipH ? -1 : 1, t.flipV ? -1 : 1);
    const s = this.size * 2;
    const scale = s / Math.max(sprite.width, sprite.height);
    ctx.drawImage(sprite, -sprite.width * scale / 2, -sprite.height * scale / 2,
      sprite.width * scale, sprite.height * scale);
  }
}
