// Booth 网站的可配置情绪清单：增删情绪、改文案只动这个文件。
// 颜色沿用根 src/config.js 的 CONFIG.colors，与互动原型保持同一套色彩。
// label = 界面显示名（相机按键刻字用 SURPRISE），id/en = 内部标识（SURPRISED），
// 与 src/controller/mood-state.js 的 MOOD_META 对齐，不影响已有互动逻辑。
// 注意：这里的清单只控制「拍摄页的情绪按钮」；后续接入互动特效时，
// 情绪 id 需与 src/controller/mood-state.js 的 MOOD_META 对齐。

import { CONFIG } from "../config.js";

export const MOOD_OPTIONS = [
  { id: "HAPPY",     en: "HAPPY",     label: "HAPPY",     zh: "开心", color: CONFIG.colors.happy,     enabled: true },
  { id: "SAD",       en: "SAD",       label: "SAD",       zh: "悲伤", color: CONFIG.colors.sad,       enabled: true },
  { id: "ANGRY",     en: "ANGRY",     label: "ANGRY",     zh: "愤怒", color: CONFIG.colors.angry,     enabled: true },
  { id: "SURPRISED", en: "SURPRISED", label: "SURPRISE",  zh: "惊讶", color: CONFIG.colors.surprised, enabled: true },
  // 后续放开更多情绪（如 CONFUSED）时，把 enabled 改 true 即可：
  { id: "CONFUSED",  en: "CONFUSED",  label: "CONFUSED",  zh: "困惑", color: CONFIG.colors.confused,  enabled: false },
];

export const DEFAULT_MOOD = "HAPPY";

export const enabledMoods = () => MOOD_OPTIONS.filter((m) => m.enabled);

export function getMood(id) {
  return MOOD_OPTIONS.find((m) => m.id === id) || null;
}
