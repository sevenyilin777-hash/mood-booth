// DOM 照片条预览。正式出片与结果展示使用 strip-composer.js 生成的 PNG。

import { getCaptureDate, stripDateText } from "../strip-composer.js";

function pad2(n) { return String(n).padStart(2, "0"); }

/**
 * @param {Array} photos photo-store 照片数组
 * @param {"light"|"dark"} theme light = 白色相纸（出片），dark = 黑色相纸边框（结果）
 */
export function stripHTML(photos, theme = "light", date = getCaptureDate(photos)) {
  const frames = photos
    .map((p, i) => {
      const inner = p.dataUrl
        ? `<img src="${p.dataUrl}" alt="FRAME ${i + 1}" draggable="false" />`
        : `<div class="ph"><span>PLACEHOLDER</span><em>占位素材 · FRAME ${pad2(i + 1)}</em></div>`;
      return `<div class="frame">${inner}</div>`;
    })
    .join("");
  const dots = photos
    .map((p) => `<i style="background:${p.moodColor || "#9aa0a7"}" title="${p.mood || ""}"></i>`)
    .join("");
  return `
  <div class="pstrip ${theme}">
    ${frames}
    <div class="strip-foot">
      <div class="b">MOOD&nbsp;BOOTH</div>
      <div class="dots">${dots}</div>
      <div class="date">${stripDateText(date)}</div>
    </div>
  </div>`;
}
