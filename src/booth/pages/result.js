// RESULT 仅展示 DEVELOP 已缓存的成片，不重新合成。
import { mountResultQR } from "../ui/result-qr.js";
import { AppState } from "../app-state.js";
import { PhotoStore } from "../photo-store.js";
import { getCachedStripUrl, clearCachedStrip } from "../strip-composer.js";
import { resetCaptureSession } from "./capture.js";
import { topbarHTML, bindTopbar } from "../ui/topbar.js";

export const resultPage = {
  mount(root) {
    const photos = [...PhotoStore.photos];
    const url = getCachedStripUrl(photos);
    const firstTime = photos.find(p => Number.isFinite(p.ts) && p.ts > 0)?.ts;
    const date = firstTime ? new Date(firstTime).toLocaleDateString("zh-CN", {
      year: "numeric", month: "long", day: "numeric",
    }) : "拍摄日期未记录";

    root.innerHTML = `
    <section class="page result">
      ${topbarHTML("RESULT", { chinese: true, tag: "本次拍摄" })}
      <div class="result-main">
        <aside class="result-side result-theme">
          <p class="result-eyebrow">你的情绪肖像</p>
          <h1>四种心情，<br>都是你。</h1>
          <p class="result-description"><span>每一种情绪，</span><span>都值得被看见。</span></p>
        </aside>
        <div class="result-strip-wrap">
          ${url ? '<img class="pstrip-img" alt="你的 MOOD BOOTH 四格照片条" draggable="false">' : '<p class="result-missing">还没有出片，请返回出片页准备照片。</p>'}
        </div>
        <aside class="result-side result-notes">
          <h2 class="result-eyebrow">本次心情记录</h2>
          <ol class="result-mood-list"></ol>
          <p class="result-date"></p>
          <p class="result-description"><span>把这一刻的自己，</span><span>留在这里。</span></p>
          ${url ? '<section class="result-qr" aria-label="扫码保存本次四格照片"></section>' : ""}
        </aside>
        <div class="result-actions">
          <button class="btn btn-primary" data-action="download" type="button" ${url ? "" : "disabled"}>保存照片</button>
          <div class="result-secondary">
            <button class="btn btn-ghost" data-action="retake" type="button">重新拍摄</button>
            <button class="btn btn-ghost" data-action="again" type="button">返回首页</button>
          </div>
        </div>
      </div>
      <dialog class="result-retake" aria-labelledby="retake-title">
        <h2 id="retake-title">重新拍摄？</h2>
        <p>开始新一轮拍摄前，可以先保存当前照片。</p>
        <button class="btn btn-primary" data-action="save-old" type="button" ${url ? "" : "disabled"}>保存照片</button>
        <div class="result-secondary">
          <button class="btn btn-ghost" data-action="confirm-retake" type="button">开始重新拍摄</button>
          <button class="btn btn-ghost" data-action="cancel-retake" type="button">保留当前照片</button>
        </div>
      </dialog>
    </section>`;

    if (url) root.querySelector(".pstrip-img").src = url;
    root.querySelector(".result-date").textContent = `拍摄日期：${date}`;
    const list = root.querySelector(".result-mood-list");
    for (let i = 0; i < PhotoStore.FRAME_TOTAL; i++) {
      const mood = photos[i]?.mood;
      const label = typeof mood === "string" && mood.trim() && mood !== "PLACEHOLDER"
        ? (mood === "SURPRISED" ? "SURPRISE" : mood) : "未记录";
      const li = document.createElement("li");
      li.textContent = `${String(i + 1).padStart(2, "0")} / ${label}`;
      list.append(li);
    }

    // 下载直接引用当前展示的同一 dataURL，绝不重新合成。
    function download() {
      if (!url) return;
      const a = document.createElement("a");
      a.href = url;
      a.download = `mood-booth-strip-${firstTime || "session"}.png`;
      a.click();
    }
    const disposeQR = mountResultQR(root.querySelector(".result-qr"), url);
    const dialog = root.querySelector("dialog");
    const beginSession = (page) => {
      dialog.close();
      PhotoStore.clear();
      clearCachedStrip();
      resetCaptureSession();
      AppState.go(page);
    };
    const retake = () => { if (!dialog.open) dialog.showModal(); };
    root.querySelector("[data-action='download']").addEventListener("click", download);
    root.querySelector("[data-action='save-old']").addEventListener("click", download);
    root.querySelector("[data-action='retake']").addEventListener("click", retake);
    root.querySelector("[data-action='cancel-retake']").addEventListener("click", () => dialog.close());
    root.querySelector("[data-action='confirm-retake']").addEventListener("click", () => beginSession("CAPTURE"));
    root.querySelector("[data-action='again']").addEventListener("click", () => beginSession("INTRO"));
    bindTopbar(root, url ? retake : () => AppState.go("DEVELOP"));
    return () => { disposeQR();dialog.close(); };
  },
};
