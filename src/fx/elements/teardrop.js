// 水滴 (SAD)：直接使用上传的 PNG 素材（assets/sad/drop-*.png，不换色、不重绘）。
//
// 生命周期：眨眼 -> 在对应眼睛位置生成（尺寸/旋转/漂移在生成瞬间随机并立即锁定）
//   -> 受重力下落（轻微水平漂移，不改尺寸）
//   -> 落到屏幕底部或其他水滴上：圆形碰撞、不穿透、不明显重叠，
//      沿边缘自然滑落寻找支撑点 -> 速度渐停 -> 停稳（settled）
//   -> 形成不规则的多层小球堆；持续保留，直到手动清除。
// 手掌实际划过时发出短暂局部速度扰动：沿手速方向推开、两侧稍散开，
// 近处先响应、外圈略延迟；所有水滴始终使用同一套重力、碰撞与边界。
// 没有掌心吸附、位置目标、回位弹簧或手势后的空中悬停。
//
// 堆积物理（世界步进器）：所有存活水滴进入同一个小型二维求解器——
//   每个物理子步里：重力积分 -> 成对圆形碰撞（位置修正按质量分配：停稳的水滴
//   默认静止；受拨动/接触冲量后唤醒，两颗活动水滴各承担一半；法向消除相对速度，
//   切向保留 => 沿边缘自然滑落）-> 地面约束 -> 「有支撑 + 低速度持续 0.75s」
//   即停稳。固定小步长积分，快速下落也不会穿透堆顶。

import { FxElement } from "../element.js";
import { rand, pick } from "../../core/math.js";
import { getAssetSprite } from "../asset-library.js";
import { CONFIG } from "../../config.js";

const DROP_ASSETS = ["drop-1", "drop-2"];
const ALL = new Set();       // 所有存活的水滴，进入同一个世界求解器
const SUBSTEP = 0.01;        // 物理积分步长上限（s）：防高速穿透
const GRAVITY = 950;
const VMAX = 560;
const FLOOR_FRICTION = 4;    // 地面接触摩擦（/s）
const EDGE_FRICTION = 2.5;   // 沿其他水滴边缘滑动的摩擦（/s）
const SETTLE_SPEED = 26;     // 低于该速度且有支撑，持续一段时间即停稳
const SETTLE_TIME = 0.75;
const FLOOR_LANE_GAP = 8;     // 底部水滴列之间留出的空隙
const FLOOR_ROLL_ACCEL = 420;
const FLOOR_ROLL_DAMPING = 1.4;
let lastStepNow = -1;        // 每渲染帧只步进一次世界（由首个更新的水滴触发）
const HAND_TRACKS = new Map();
const PULSES = [];          // 仅记录实际移动的手掌线段；不生成额外视觉元素
let pulseSequence = 0;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

function smooth01(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

// 每段真实手掌运动只采样一次，冻结经过时的局部距离和散开方向。
function scheduleRipples(drop, bounds) {
  const c = CONFIG.tearInteraction;
  const radius = (bounds.right - bounds.left) * c.radiusRatio + drop.size;
  for (const pulse of PULSES) {
    if (pulse.id <= drop.lastPulseId) continue;
    const dx = pulse.to.x - pulse.from.x;
    const dy = pulse.to.y - pulse.from.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 ? clamp(((drop.pos.x - pulse.from.x) * dx + (drop.pos.y - pulse.from.y) * dy) / length2, 0, 1) : 0;
    const x = drop.pos.x - pulse.from.x - dx * t;
    const y = drop.pos.y - pulse.from.y - dy * t;
    const distance = Math.hypot(x, y);
    if (distance >= radius) continue;
    const proximity = smooth01(1 - distance / radius);
    const nx = -pulse.vy / pulse.speed;
    const ny = pulse.vx / pulse.speed;
    const side = Math.sign(x * nx + y * ny) || (drop.rotation < 0 ? -1 : 1);
    const strength = c.impulseGain * pulse.dt * pulse.gate * proximity;
    drop.ripples.push({
      at: pulse.at + c.propagationMs * distance / radius,
      x: (pulse.vx + nx * pulse.speed * c.spread * side) * strength,
      y: (pulse.vy + ny * pulse.speed * c.spread * side) * strength,
      applied: 0,
    });
  }
  drop.lastPulseId = pulseSequence;
}

// 用平滑包络的积分差推进速度：采样/显示帧率不同也不会重复施加同一段力。
function applyRipples(drop, now) {
  const c = CONFIG.tearInteraction;
  for (const ripple of drop.ripples) {
    const progress = smooth01((now - ripple.at) / c.pulseMs);
    const fraction = Math.max(0, progress - ripple.applied);
    if (fraction > 0) {
      wake(drop);
      drop.disturbance = Math.min(1, drop.disturbance + Math.hypot(ripple.x, ripple.y) * fraction / c.inertiaScale);
      drop.vel.x = clamp(drop.vel.x + ripple.x * fraction, -c.maxKickSpeed, c.maxKickSpeed);
      drop.vel.y = clamp(drop.vel.y + ripple.y * fraction, -c.maxLiftSpeed, VMAX);
      ripple.applied = progress;
    }
  }
  drop.ripples = drop.ripples.filter((ripple) => ripple.applied < 1);
}

function wake(drop) {
  drop.state = "fall";
  drop.stirred = true;
  drop.supportTimer = 0;
}

/** 推进整个水滴世界的物理（帧守卫：同一帧的多次调用只算一次） */
function stepWorld(dt, now, scene) {
  if (now === lastStepNow) return;
  lastStepNow = now;

  for (const d of ALL) if (d.done || d.dead) ALL.delete(d);
  const H = scene?.frame?.h ?? 720;
  const W = scene?.frame?.w ?? 1280;
  const bounds = scene?.frame?.sadBounds ?? { left: 0, top: 0, right: W, bottom: H };

  // 给每颗新水滴分配当前最空的底部位置。水滴仍从眼睛处垂直下落，
  // 接触地面或堆积物后才沿底部滚向目标，避免持续在同一位置叠高。
  const unassigned = [...ALL].filter((d) => d.targetX == null && !d.done && !d.dead);
  for (const d of unassigned) {
    const gap = d.size * 2 + FLOOR_LANE_GAP;
    const laneCount = Math.max(1, Math.floor((W - d.size * 2) / gap) + 1);
    let bestX = d.size;
    let bestLoad = Infinity;
    let bestDistance = Infinity;
    for (let lane = 0; lane < laneCount; lane++) {
      const x = laneCount === 1 ? W / 2 : d.size + lane * (W - d.size * 2) / (laneCount - 1);
      const load = [...ALL].filter((other) => other !== d &&
        (other.stirred ? Math.abs(other.pos.x - x) < gap * 0.55 :
        (other.targetX != null && Math.abs(other.targetX - x) < gap * 0.55 ||
         other.state === "settled" && Math.abs(other.pos.x - x) < gap * 0.55))).length;
      const distance = Math.abs(d.pos.x - x);
      if (load < bestLoad || load === bestLoad && distance < bestDistance) {
        bestLoad = load;
        bestDistance = distance;
        bestX = x;
      }
    }
    d.targetX = bestX;
  }

  for (const d of ALL) scheduleRipples(d, bounds);
  PULSES.length = 0; // 此帧所有水滴已接收局部波动，延迟队列由各水滴独立保存。
  let rest = Math.min(dt, 0.1);
  let time = now - rest * 1000;
  while (rest > 0) {
    const h = Math.min(SUBSTEP, rest);
    rest -= h;
    time += h * 1000;
    const arr = [...ALL];

    // 下层被拨走后，上层失去支撑的水滴也应受重力落下。
    if (arr.some((d) => d.stirred)) {
      for (const d of arr) {
        if (d.state !== "settled" || d.pos.y >= H - d.size - 2) continue;
        const hasSupport = arr.some((other) => other !== d &&
          other.pos.y - d.pos.y > (d.size + other.size) * 0.35 &&
          Math.hypot(other.pos.x - d.pos.x, other.pos.y - d.pos.y) <= d.size + other.size + 3);
        if (!hasSupport) wake(d);
      }
    }

    // 1) 重力积分（停稳的水滴不动）
    for (const d of arr) {
      applyRipples(d, time);
      d.previousX = d.pos.x;
      if (d.state === "settled") continue;
      d.supported = false;
      d.vel.y = Math.min(d.vel.y + GRAVITY * h, VMAX);
      // 接触堆积物或底边后，重力带动水滴沿底部滚向更空的位置。
      // 空中阶段不施加横向牵引，保持自然下滴。
      const onFloor = d.pos.y >= H - d.size - 2;
      const onPile = arr.some((other) => other !== d && other.state === "settled" &&
        Math.hypot(other.pos.x - d.pos.x, other.pos.y - d.pos.y) <= d.size + other.size + 2);
      if (!d.stirred && (onFloor || onPile) && d.targetX != null) {
        const error = d.targetX - d.pos.x;
        const acceleration = Math.max(-FLOOR_ROLL_ACCEL, Math.min(FLOOR_ROLL_ACCEL, error * 3));
        d.vel.x = (d.vel.x + acceleration * h) * Math.exp(-h * FLOOR_ROLL_DAMPING);
        d.vel.x = Math.max(-260, Math.min(260, d.vel.x));
      }
      // 只消散被拨动后的横向惯性；原始垂直重力和下落上限不变。
      if (d.stirred) d.vel.x *= Math.exp(-h * CONFIG.tearInteraction.inertiaDamping * d.disturbance);
      d.pos.x += d.vel.x * h;
      d.pos.y += d.vel.y * h;
    }

    // 2) 成对圆形碰撞：位置修正按质量分配 + 法向冲量（保留切向滑动）
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i];
        const b = arr[j];
        let wa = a.state === "settled" ? 0 : 1;
        let wb = b.state === "settled" ? 0 : 1;
        if (wa + wb === 0) continue;
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const need = a.size + b.size;
        const d2 = dx * dx + dy * dy;
        if (d2 >= need * need) continue;
        const d = Math.sqrt(d2);
        const nx = d > 0.001 ? dx / d : 1;
        const ny = d > 0.001 ? dy / d : 0; // 法线方向：a -> b
        const impact = (a.vel.x - b.vel.x) * nx + (a.vel.y - b.vel.y) * ny;
        // 推力只经实际接触传给相邻小球，远处没有接触的水滴保持原状。
        if (impact > 15) {
          if (wa && a.stirred && !wb) { wake(b); wb = 1; }
          if (wb && b.stirred && !wa) { wake(a); wa = 1; }
        }
        const corr = (need - d) / (wa + wb);
        if (wa) { a.pos.x -= nx * corr * wa; a.pos.y -= ny * corr * wa; }
        if (wb) { b.pos.x += nx * corr * wb; b.pos.y += ny * corr * wb; }
        const vn = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny;
        if (vn < 0) { // 互相接近：消除法向相对速度（微小弹性）
          const imp = -(1.05) * vn / (wa + wb);
          if (wa) { a.vel.x -= imp * nx * wa; a.vel.y -= imp * ny * wa; }
          if (wb) { b.vel.x += imp * nx * wb; b.vel.y += imp * ny * wb; }
        }
        if (wa) a.vel.x *= Math.exp(-h * EDGE_FRICTION); // 接触摩擦
        if (wb) b.vel.x *= Math.exp(-h * EDGE_FRICTION);
        if (wa && ny > 0.35) a.supported = true;  // 对方在 a 下方：a 有支撑
        if (wb && ny < -0.35) b.supported = true; // 对方在 b 下方：b 有支撑
      }
    }

    // 3) 地面 / 边界约束 + 停稳判定
    for (const d of arr) {
      if (d.state === "settled") continue;
      if (d.stirred) {
        d.vel.x = clamp(d.vel.x, -CONFIG.tearInteraction.maxKickSpeed, CONFIG.tearInteraction.maxKickSpeed);
        d.vel.y = clamp(d.vel.y, -CONFIG.tearInteraction.maxLiftSpeed, VMAX);
      }
      if (d.pos.y >= H - d.size) {
        d.pos.y = H - d.size;
        if (d.vel.y > 0) d.vel.y = 0;
        d.vel.x *= Math.exp(-h * (d.stirred ? CONFIG.tearInteraction.rollingFriction : FLOOR_FRICTION));
        d.supported = true;
      }
      // 拨动后的边界对齐预览 cover 裁切；保留原边缘反弹，已在裁切外的水滴不瞬移。
      const minX = d.stirred ? Math.min(bounds.left + d.size, d.previousX) : d.size;
      const maxX = d.stirred ? Math.max(bounds.right - d.size, d.previousX) : W - d.size;
      if (d.pos.x < minX || d.pos.x > maxX) {
        const outward = d.pos.x < minX ? d.vel.x < 0 : d.vel.x > 0;
        d.pos.x = clamp(d.pos.x, minX, maxX);
        if (outward) d.vel.x *= -0.18;
      }
      if (d.stirred && d.pos.y < d.size) {
        d.pos.y = d.size;
        if (d.vel.y < 0) d.vel.y *= -0.18;
      }

      const reachedLane = d.stirred || d.targetX == null || Math.abs(d.pos.x - d.targetX) < d.size * 0.65;
      if (d.supported && reachedLane && Math.hypot(d.vel.x, d.vel.y) < (d.stirred ? 8 : SETTLE_SPEED)) {
        d.supportTimer += h;
        if (d.supportTimer >= SETTLE_TIME) {
          d.vel.x = 0;
          d.vel.y = 0;
          d.state = "settled";
        }
      } else {
        d.supportTimer = 0;
      }
    }
  }
}

export class TeardropElement extends FxElement {
  /** 平滑手掌轨迹，只为实际运动发出局部拨动；停手/丢失后不发新力。 */
  static updateHandInput(hands, now, enabled) {
    if (!enabled) {
      HAND_TRACKS.clear();
      PULSES.length = 0;
      for (const drop of ALL) drop.ripples.length = 0;
      return;
    }

    const seenIds = new Set();
    for (const hand of hands) {
      const id = hand.id ?? 0;
      const palm = hand.palm;
      if (!palm) continue;
      seenIds.add(id);
      let track = HAND_TRACKS.get(id);
      if (!track || !track.seen || now - track.lastSeen > CONFIG.tearInteraction.releaseMs) {
        track = { id, raw: { ...palm }, pos: { ...palm }, previous: { ...palm }, velocity: { x: 0, y: 0 }, delta: { x: 0, y: 0 }, lastSeen: now, lastUpdate: now, seen: true };
        HAND_TRACKS.set(id, track);
        continue;
      }

      const dt = clamp((now - track.lastUpdate) / 1000, 0.0001, 0.1);
      const rawSpeed = Math.hypot(palm.x - track.raw.x, palm.y - track.raw.y) / dt;
      track.raw = { ...palm };
      const alpha = 1 - Math.exp(-dt / (CONFIG.tearInteraction.smoothingMs / 1000));
      const prev = { ...track.pos };
      track.pos.x += (palm.x - track.pos.x) * alpha;
      track.pos.y += (palm.y - track.pos.y) * alpha;
      track.delta = { x: track.pos.x - prev.x, y: track.pos.y - prev.y };
      const maxDelta = CONFIG.tearInteraction.maxHandSpeed * dt;
      const deltaLength = Math.hypot(track.delta.x, track.delta.y);
      if (deltaLength > maxDelta) {
        const scale = maxDelta / deltaLength;
        track.delta.x *= scale;
        track.delta.y *= scale;
        track.pos.x = prev.x + track.delta.x;
        track.pos.y = prev.y + track.delta.y;
      }
      track.previous = prev;
      const velocityBlend = 1 - Math.exp(-dt / (CONFIG.tearInteraction.velocitySmoothingMs / 1000));
      track.velocity.x += (track.delta.x / dt - track.velocity.x) * velocityBlend;
      track.velocity.y += (track.delta.y / dt - track.velocity.y) * velocityBlend;
      const c = CONFIG.tearInteraction;
      const speed = Math.hypot(track.velocity.x, track.velocity.y);
      const gate = smooth01((speed - c.minHandSpeed) / c.speedFade) * smooth01((rawSpeed - c.minHandSpeed) / c.speedFade);
      if (ALL.size && gate > 0 && Math.hypot(track.delta.x, track.delta.y) > 0.001) {
        PULSES.push({ id: ++pulseSequence, from: { ...prev }, to: { ...track.pos },
          vx: track.velocity.x, vy: track.velocity.y, speed, gate, dt, at: now });
      }
      track.lastSeen = now;
      track.lastUpdate = now;
      track.seen = true;
    }

    for (const [id, track] of HAND_TRACKS) {
      if (seenIds.has(id)) continue;
      const decay = Math.exp(-clamp((now - track.lastUpdate) / 1000, 0, 0.1) / 0.12);
      track.delta = { x: 0, y: 0 };
      track.previous = { ...track.pos };
      track.velocity.x *= decay;
      track.velocity.y *= decay;
      track.lastUpdate = now;
      track.seen = false;
      if (now - track.lastSeen > CONFIG.tearInteraction.releaseMs) HAND_TRACKS.delete(id);
    }
  }

  constructor(opts) {
    super({
      size: rand(30, 40),          // 半高（= 物理半径），生成时随机一次并锁定，差异较小
      duration: Infinity,          // 下落与堆积均不自动过期
      fadeIn: 0,
      fadeOut: 0,                  // 永久保留，不随时间淡出
      mood: "SAD",
      ...opts,
    });

    this.permanent = true; // 不参与图层数量上限淘汰
    this.assetId = pick(DROP_ASSETS);
    ALL.add(this); // 加入世界（消失后惰性清除）
    this.rotation = rand(-0.22, 0.22); // 少量随机旋转，生成后固定
    this.vel = { x: rand(-24, 24), y: 20 };
    this.stirred = false; // 被手/相邻滚动水滴拨动后，不再牵回原来的底部列
    this.state = "fall";               // fall -> settled
    this.supported = false;
    this.supportTimer = 0;
    // 从既有生成属性派生个体差异，不增加随机调用或改变后续水滴分布。
    const variation = Math.sin(this.pos.x * 0.17 + this.pos.y * 0.31 + this.size * 1.7);
    this.floatPhase = variation * Math.PI;
    this.responsiveness = 1 + variation * CONFIG.tearInteraction.responseVariation;
    this.motionTime = 0;
    this.lastPulseId = pulseSequence;
    this.ripples = [];
    this.disturbance = 0;
  }

  dispose() {
    ALL.delete(this); // 手动清除时同步移除碰撞体，避免留下隐形支撑
  }

  onUpdate(dt, now, scene) {
    this.motionTime += dt;
    stepWorld(dt, now, scene);            // 帧守卫：每帧推进一次整个水滴世界
  }

  paint(ctx) {
    // 直接引用上传的 PNG 素材（原始颜色，不换色、不重绘）
    const sprite = getAssetSprite(this.assetId);
    if (!sprite) return; // 素材库未就绪
    const scale = (this.size * 2) / Math.max(sprite.width, sprite.height);
    const dw = sprite.width * scale;
    const dh = sprite.height * scale;
    // 沿用落稳后的微浮动；下落与被拨动的水滴直接绘制物理位置。
    if (this.state === "settled") {
      const c = CONFIG.tearInteraction;
      const quiet = 1 / (1 + Math.hypot(this.vel.x, this.vel.y) / 20);
      const amplitude = c.idleAmplitude * (0.75 + (this.floatPhase / Math.PI + 1) * 0.125) * quiet;
      const phase = this.motionTime * Math.PI * 2 / (c.idlePeriod * this.responsiveness) + this.floatPhase;
      ctx.translate(Math.sin(phase) * amplitude, Math.sin(phase * 0.83 + this.floatPhase) * amplitude);
    }
    ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
  }
}
