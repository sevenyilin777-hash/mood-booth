// Gesture: 握拳挥动 (ANGRY)
// 拳头状态下检测手掌的明显快速晃动/挥动：平滑速度超过阈值视为一次有效挥动。
// 普通握拳不触发；一次持续高速动作只触发一次，低速重新准备后才允许下一拳。

import { CONFIG } from "../../config.js";

export class FistShakeDetector {
  constructor() {
    this.last = new Map();     // id -> { x, y, t }（上一帧拳位置）
    this.speed = new Map();    // id -> 平滑速度（px/s）
    this.ready = new Map(); // 触发后必须经历低速，持续高速只算一次
    this.quietSince = new Map();
    this.lastFire = new Map(); // id -> ts（冷却）
  }

  update(ctx) {
    const { scene, now, dt } = ctx;
    const events = [];

    const ids = new Set(scene.hands.filter(h => h.fist && h.palm).map(h => h.id));
    for (const id of this.last.keys()) if (!ids.has(id)) {
      this.last.delete(id); this.speed.delete(id); this.quietSince.delete(id);
    }
    for (const hand of scene.hands) {
      if (!hand.fist || !hand.palm) {
        this.speed.delete(hand.id);
        this.last.delete(hand.id);
        this.ready.delete(hand.id); this.quietSince.delete(hand.id);
        continue;
      }
      const prev = this.last.get(hand.id);
      this.last.set(hand.id, { x: hand.palm.x, y: hand.palm.y, t: now });

      // 位置断层（手刚出现/丢失重现）不算速度
      let raw = 0;
      if (prev && now - prev.t > 0 && now - prev.t < 150) {
        raw = Math.hypot(hand.palm.x - prev.x, hand.palm.y - prev.y) / ((now - prev.t) / 1000);
      }
      if (prev && now - prev.t >= 150) {
        this.quietSince.delete(hand.id);
      }
      const c = CONFIG.angry;
      const elapsed = prev ? (now - prev.t) / 1000 : dt;
      const sp = prev && now - prev.t < 150 ? (this.speed.get(hand.id) ?? 0) : 0;
      const sv = sp + (raw - sp) * (1 - Math.exp(-Math.max(0, elapsed) / (c.smoothingMs / 1000)));
      this.speed.set(hand.id, sv);
      const signal = Math.max(sv, raw * c.peakRetention);
      if (!this.ready.has(hand.id)) this.ready.set(hand.id, true);
      if (signal <= c.rearmSpeed) {
        if (!this.quietSince.has(hand.id)) this.quietSince.set(hand.id, now);
        if (now - this.quietSince.get(hand.id) >= c.rearmMs) this.ready.set(hand.id, true);
      } else this.quietSince.delete(hand.id);
      const lastFire = this.lastFire.get(hand.id) ?? -Infinity;
      if (this.ready.get(hand.id) && signal >= c.shakeSpeed && now - lastFire >= c.cooldownMs) {
        this.ready.set(hand.id, false);
        this.lastFire.set(hand.id, now);
        events.push({ type: "fist-shake", handId: hand.id, pos: { ...hand.palm } });
      }
    }
    return events;
  }
}
