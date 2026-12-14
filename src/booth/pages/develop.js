// DEVELOP：原始银色面板 + 槽口裁切 + 整张黑边成片向下送出。
// 合成和素材解码完成后等待 600ms，单次送纸 7s；卸载取消所有异步回调。

import { AppState } from "../app-state.js";
import { PhotoStore } from "../photo-store.js";
import { composeStrip, cacheStripUrl, getCachedStripUrl } from "../strip-composer.js";
import { topbarHTML } from "../ui/topbar.js";

// 素材尺寸 764×208；黑槽 y=88…119。纸张从槽腔 y=101 处出现，
// 宽 330px（面板的 43.2%）；整个场景统一缩放，裁切线和纸张不会错位。
const LAYERS = {
  backing: { left: 7.461, top: 6.197, width: 84.948, height: 2.183 },
  clip: { left: 28.403, top: 7.113, width: 43.194, height: 92.887 },
};
const FEED_MS = 7000;           // 出片时长
const READY_DELAY_MS = 600;     // 合成就绪后的停顿
const absPos = (l) => `left:${l.left}%;top:${l.top}%;width:${l.width}%;height:${l.height}%`;

export const developPage = {
  mount(root) {
    const timers = [];
    const later = (fn, ms) => {
      const id = setTimeout(fn, ms);
      timers.push(id);
      return id;
    };
    let done = false;
    let disposed = false;
    let started = false;
    let preparing = false;
    const rafs = [];

    // ---- 防御：不足四张不出片，提供返回拍摄入口 ----
    if (!PhotoStore.isComplete) {
      root.innerHTML = `
      <section class="page develop">
        ${topbarHTML("DEVELOP")}
        <div class="develop-stage">
          <div class="slot-scene" style="aspect-ratio:764 / 1420">
            <img class="slot-plate" src="./assets/booth/slot-plate.png" alt="" draggable="false" />
          </div>
          <div class="develop-caption"><span class="txt">还差几个瞬间，请先拍满四张照片。</span></div>
          <div class="develop-actions">
            <button class="btn" data-action="back" type="button">返回拍摄</button>
          </div>
        </div>
      </section>`;
      root.querySelector("[data-action='back']").addEventListener("click", () => AppState.go("CAPTURE"));
      return;
    }

    root.innerHTML = `
    <section class="page develop">
      ${topbarHTML("DEVELOP")}
      <div class="develop-stage">
        <div class="develop-heading">
          <p>让心情，慢慢显影。</p>
          <h1>你的情绪，正在出片</h1>
        </div>
        <div class="slot-scene" style="aspect-ratio:764 / 1420">
          <img class="slot-backing" style="${absPos(LAYERS.backing)}" src="./assets/booth/slot-backing.png" alt="" draggable="false" />
          <img class="slot-plate" src="./assets/booth/slot-plate.png" alt="MOOD BOOTH 银色出片口" draggable="false" />
          <div class="strip-clip" style="${absPos(LAYERS.clip)}">
            <img class="strip-move" alt="你的 MOOD BOOTH 照片条" draggable="false" />
          </div>
          <div class="slot-contact" aria-hidden="true"></div>
        </div>
        <div class="develop-caption" role="status" aria-live="polite"><span class="txt">稍等片刻，四个瞬间即将相遇。</span></div>
        <div class="develop-actions"></div>
      </div>
    </section>`;

    const caption = root.querySelector(".develop-caption .txt");
    const actions = root.querySelector(".develop-actions");
    const strip = root.querySelector(".strip-move");

    const setCaption = (t) => { caption.textContent = t; };

    // ---- 出片动画 ----
    function startFeed() {
      if (disposed || started) return;
      started = true;
      setCaption("稍等片刻，四个瞬间即将相遇。");
      // 两步 rAF 确保初始 transform 先落地，transition 才会触发
      rafs.push(requestAnimationFrame(() => {
        rafs.push(requestAnimationFrame(() => {
          if (disposed) return;
          strip.classList.add("feed");
          later(onFeedEnd, FEED_MS + 100); // 从实际启动帧计时
        }));
      }));
      strip.addEventListener("transitionend", onTransitionEnd);
    }

    function onTransitionEnd(event) {
      if (event.target === strip && event.propertyName === "transform") onFeedEnd();
    }

    function onFeedEnd() {
      if (disposed || done) return;
      strip.classList.add("feed");
      done = true;
      root.querySelector(".develop-heading h1").textContent = "此刻的心情，已为你留住。";
      setCaption("照片已准备好，去看看吧。");
      const btn = document.createElement("button");
      btn.className = "btn btn-primary";
      btn.type = "button";
      btn.innerHTML = "查看照片";
      btn.addEventListener("click", () => AppState.go("RESULT"));
      actions.replaceChildren(btn);
    }

    // ---- 后台合成 + 解码，就绪后停顿 0.6s 再出片 ----
    async function prepare() {
      if (disposed || preparing || started) return;
      preparing = true;
      actions.replaceChildren();
      setCaption("稍等片刻，四个瞬间即将相遇。");
      try {
        const photos = PhotoStore.photos;
        const images = [...root.querySelectorAll(".slot-plate, .slot-backing")];
        // 若素材此前加载失败，重试时重新发起请求。
        for (const img of images) {
          if (img.complete && !img.naturalWidth) img.src = img.getAttribute("src");
        }
        let url = getCachedStripUrl(photos);
        if (!url) {
          const canvas = await composeStrip(photos, { theme: "dark" });
          url = canvas.toDataURL("image/png");
          cacheStripUrl(photos, url);
        }
        if (disposed) return;
        strip.src = url;
        await Promise.all([
          strip.decode(),
          root.querySelector(".slot-plate").decode(),
          root.querySelector(".slot-backing").decode(),
        ]);
        if (disposed) return;
        later(startFeed, READY_DELAY_MS);
      } catch (err) {
        if (disposed) return;
        console.error("[develop] compose failed:", err);
        setCaption("出片暂未完成，请重试。");
        const retry = document.createElement("button");
        retry.className = "btn";
        retry.type = "button";
        retry.textContent = "重新出片";
        retry.addEventListener("click", prepare);
        actions.replaceChildren(retry);
      } finally {
        preparing = false;
      }
    }

    prepare();

    // ---- 离开页面：清理计时器（过渡随 DOM 移除自动终止）----
    return () => {
      disposed = true;
      for (const id of timers) clearTimeout(id);
      for (const id of rafs) cancelAnimationFrame(id);
      strip.removeEventListener("transitionend", onTransitionEnd);
    };
  },
};
