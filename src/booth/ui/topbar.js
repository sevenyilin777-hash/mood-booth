// 共用顶栏：品牌 + 流程步骤指示 + 返回按钮（非 INTRO 页显示）。

import { PAGE_ORDER } from "../app-state.js";

export function topbarHTML(active, { tag = "SESSION N°001", chinese = false } = {}) {
  const labels = { INTRO: "首页", CAPTURE: "拍摄", DEVELOP: "出片", RESULT: "照片" };
  const steps = PAGE_ORDER
    .map((p, i) => `<span class="${p === active ? "on" : ""}">${String(i + 1).padStart(2, "0")}&nbsp;${chinese ? labels[p] : p}</span>`)
    .join("");
  const back = active !== "INTRO"
    ? `<button class="topbar-back" data-action="back" type="button">←&nbsp;${chinese ? "返回" : "BACK"}</button>`
    : "";
  return `
  <header class="topbar">
    <div class="topbar-left">
      ${back}
      <span class="topbar-brand">MOOD&nbsp;BOOTH</span>
    </div>
    <nav class="topbar-steps">${steps}</nav>
    <span class="topbar-tag">${tag}</span>
  </header>`;
}

/** 给挂载后的根元素绑定返回按钮 */
export function bindTopbar(root, onBack) {
  root.querySelector("[data-action='back']")?.addEventListener("click", onBack);
}
