// 首页 INTRO：银色金属机器（assets/booth/machine-home.png，原图裁切、白底无缝融合）
// + 品牌文字 + START SESSION 入口。机器是首屏视觉主体：底部贴齐屏幕底边、
// 整体右移（列宽 1fr / 0.55fr），让左侧文案与右侧机器的视觉重量平衡。
// START：仅播放像素离场，机身与红帘始终保持静图；结束后进入 CAPTURE。

import { AppState } from "../app-state.js";
import { topbarHTML } from "../ui/topbar.js";
import { createIntroPixels } from "../fx/intro-pixels.js";

export const introPage = {
  mount(root) {
    root.innerHTML = `
    <section class="page intro">
      ${topbarHTML("INTRO", { tag: "EST. 2026 — EMOTIONAL PHOTO SERVICE" })}
      <div class="intro-main">
        <div class="intro-copy">
          <p class="intro-en">A PORTRAIT<br>OF MY MOODS</p>
          <h1 class="intro-title" aria-label="情绪照相亭"><span>情绪</span><span>照相亭</span></h1>
          <p class="intro-sub">让此刻的心情，有形可见。</p>
          <div class="intro-cta">
            <button class="btn btn-primary btn-lg" data-action="start" type="button">
              开始拍摄
              <span aria-hidden="true">→</span>
            </button>
            <span class="note">CAMERA&nbsp;READY</span>
          </div>
        </div>
        <div class="intro-machine-visual">
          <img src="./assets/booth/machine-home.png" alt="Silver MOOD BOOTH photo booth machine" draggable="false" />
        </div>
        <div class="intro-machine"></div>
      </div>
    </section>`;

    const pixels = createIntroPixels(root.querySelector(".intro-machine"));
    const startBtn = root.querySelector("[data-action='start']");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const abort = new AbortController();
    const timers = [];
    const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
    let closing = false, disposed = false;
    const go = () => {
      if (disposed || !closing) return;
      closing = false;
      AppState.go("CAPTURE");
    };
    startBtn.addEventListener("click", () => {
      if (closing || disposed) return;
      closing = true;
      startBtn.disabled = true;
      if (reduced.matches) { go(); return; }
      pixels.pop();
      later(go, 850); // 等待像素离场完成。
    }, {signal:abort.signal});
    reduced.addEventListener("change", () => {
      if (reduced.matches && closing) go();
    }, {signal:abort.signal});
    return () => {
      disposed = true;
      for (const timer of timers) clearTimeout(timer);
      abort.abort();
      pixels.destroy();
    };
  },
};
