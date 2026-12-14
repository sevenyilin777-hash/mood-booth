// 拍摄页 CAPTURE v2：上传的相机 PNG 作为交互界面视觉主体。
// 一个相对定位容器（.camera-unit）按素材百分比坐标承载全部元素：
//   机身图（装饰，不拦截点击）→ 屏幕内满幅视频 → 四个按键热区 → 快门热区。
// 交互逻辑与布局解耦（与 v1 相同的模块边界，未改这些模块）：
//   - 摄像头生命周期 → camera-manager.js
//   - 照片数据        → photo-store.js
//   - 情绪互动特效    → fx/mood-fx-slot.js（复用原型动作识别与特效）
// 右侧四格照片条预览已按需求隐藏；照片数据、进度与合成链路完整保留。

import { AppState } from "../app-state.js";
import { PhotoStore } from "../photo-store.js";
import { enabledMoods, DEFAULT_MOOD } from "../mood-config.js";
import { CameraManager } from "../camera-manager.js";
import { createFilmTexture } from "../camera-look.js";
import { createCaptureSurface } from "../capture-surface.js";
import { MoodFxSlot } from "../fx/mood-fx-slot.js";
import { mountCaptureGuide } from "../ui/capture-guide.js";
import { topbarHTML, bindTopbar } from "../ui/topbar.js";

const pad2 = (n) => String(n).padStart(2, "0");

// ---- 素材几何（% 相对 camera-body.png 1345×933；来自像素测量，随容器等比缩放）----
const GEO = {
  screen: { left: 16.803, top: 7.824, width: 77.398, height: 74.491 },
  // id 与 mood-config / mood-state 对齐；按键刻字顺序 HAPPY SAD ANGRY SURPRISE
  keys: [
    { id: "HAPPY",     left: 2.974, top: 14.898, width: 9.442, height: 11.254 },
    { id: "SAD",       left: 2.974, top: 31.726, width: 9.442, height: 10.718 },
    { id: "ANGRY",     left: 2.974, top: 47.91,  width: 9.442, height: 10.825 },
    { id: "SURPRISED", left: 2.974, top: 64.309, width: 9.442, height: 10.611 },
  ],
  // 圆形快门：直径按容器宽度 %；纵向位置换算成容器高度 %
  shutter: { cx: 49.963, cy: 91.426, d: 6.543 },
  aspect: 1345 / 933,
};

// 模块级保存：离开再回到拍摄页时，保留上次的情绪选择
let currentMoodId = DEFAULT_MOOD;
let filterEnabled = true;

let shutterCooldown = false;
let fxSlot = null;
const disposers = [];

export const capturePage = {
  mount(root) {
    fxSlot = null;
    let captureTimer = null;
    let mounted = true;
    let fxStatus = "loading";

    const geo = GEO;
    const shutterTopPct =
      geo.shutter.cy - (geo.shutter.d / 2) * geo.aspect; // 直径%按宽度 → 换算为高度%
    const shutterHPct = geo.shutter.d * geo.aspect;
    const filterDiameter = 3.6;
    const filterHeight = filterDiameter * geo.aspect;

    const keyButtons = geo.keys.map((k) => {
      const mood = enabledMoods().find((m) => m.id === k.id);
      if (!mood) return "";
      return `<button class="key-btn ${k.id === currentMoodId ? "on" : ""}"
        data-mood="${mood.id}" aria-pressed="${k.id === currentMoodId}"
        aria-label="${mood.label} ${mood.zh}" type="button"><span>${mood.label}</span></button>`;
    }).join("");

    root.innerHTML = `
    <section class="page capture">
      ${topbarHTML("CAPTURE")}
      <div class="capture-stage">
        <div class="capture-heading">
          <h1>这一刻，你是什么心情？</h1>
          <p>选择一种情绪，用动作让它出现在画面里。</p>
        </div>
        <div class="camera-unit">
          <img class="camera-body" src="./assets/booth/camera-body.png" alt="" draggable="false" />
          <div class="cam-screen">
            <div class="cam-video-box">
              <video playsinline muted autoplay></video>
              <span class="screen-chip frame"></span>
              <span class="screen-chip mood"><i class="dot"></i><span class="txt"></span></span>
              <span class="screen-hint"></span>
              <div class="cam-overlay" hidden>
                <div class="ov-t t"></div>
                <div class="ov-d d"></div>
                <div class="ov-row row"></div>
              </div>
              <div class="cam-flash"></div>
            </div>
          </div>
          <div class="camera-controls">
            <div class="mood-keys" role="group" aria-label="情绪选择">${keyButtons}</div>
            <div class="utility-keys" role="group" aria-label="照片与特效操作">
              <button class="key-btn delete-btn" data-action="delete" aria-label="DELETE 删除最近一张照片" title="删除最近一张照片" type="button"><span>DELETE</span></button>
              <button class="key-btn reset-btn" data-action="reset" aria-label="RESET 重置互动特效" title="重置互动特效" type="button"><span>RESET</span></button>
            </div>
          </div>
          <button class="filter-toggle" style="top:${geo.shutter.cy - filterHeight / 2}%;width:${filterDiameter}%;height:${filterHeight}%" data-action="filter" type="button" aria-pressed="true" aria-label="滤镜已开启，点击关闭" title="关闭滤镜"><span class="filter-icon" aria-hidden="true"></span></button>
          <button class="shutter-btn" aria-label="TAKE PHOTO 拍照" type="button"
                  style="left:calc(${geo.shutter.cx}% - ${geo.shutter.d / 2}%);top:${shutterTopPct}%;width:${geo.shutter.d}%;height:${shutterHPct}%"></button>
        </div>
        <div class="capture-foot">
          <button class="btn btn-primary develop-cta" data-action="develop" type="button" hidden>
            DEVELOP&nbsp;PHOTO&nbsp;STRIP&nbsp;&nbsp;→
          </button>
        </div>
      </div>
    </section>`;

    const els = {
      stage: root.querySelector(".cam-video-box"),
      video: root.querySelector("video"),
      frameChip: root.querySelector(".screen-chip.frame"),
      moodChip: root.querySelector(".screen-chip.mood"),
      moodDot: root.querySelector(".screen-chip.mood .dot"),
      moodTxt: root.querySelector(".screen-chip.mood .txt"),
      hint: root.querySelector(".screen-hint"),
      overlay: root.querySelector(".cam-overlay"),
      ovTitle: root.querySelector(".cam-overlay .t"),
      ovDesc: root.querySelector(".cam-overlay .d"),
      ovRow: root.querySelector(".cam-overlay .row"),
      flash: root.querySelector(".cam-flash"),
      shutter: root.querySelector(".shutter-btn"),
      delete: root.querySelector(".delete-btn"),
      develop: root.querySelector("[data-action='develop']"),
    };

    const film = createFilmTexture();
    els.video.after(film);
    const filterButton = root.querySelector("[data-action='filter']");
    function syncFilter() {
      filterButton.setAttribute("aria-pressed", String(filterEnabled));
      filterButton.setAttribute("aria-label", `滤镜已${filterEnabled ? "开启，点击关闭" : "关闭，点击开启"}`);
      filterButton.title = filterEnabled ? "关闭滤镜" : "开启滤镜";
    }
    filterButton.addEventListener("click", () => {
      filterEnabled = !filterEnabled;
      syncFilter();
    });
    syncFilter();

    // ---- 情绪互动：摄像头就绪后启动，模型状态不阻塞普通拍照 ----
    fxSlot = MoodFxSlot.create({
      stage: els.stage,
      video: els.video,
      onStatus(status) {
        if (!mounted) return;
        fxStatus = status;
        syncShutterState();
      },
    });
    fxSlot.setMood(currentMoodId);
    const surface = createCaptureSurface({
      stage: els.stage, video: els.video, film, layers: fxSlot.canvases,
      isFilterEnabled: () => filterEnabled,
    });

    // ---- 摄像头 ----
    CameraManager.attach(els.video);
    CameraManager.start();
    disposers.push(CameraManager.subscribe(syncCameraUI));

    // ---- 渲染 ----
    syncMoodChip();
    syncCounter();
    syncCameraUI();

    bindTopbar(root, () => AppState.go("INTRO"));
    els.develop.addEventListener("click", () => {
      if (PhotoStore.isComplete) AppState.go("DEVELOP");
    });
    els.shutter.addEventListener("click", capture);
    els.delete.addEventListener("click", () => {
      if (!PhotoStore.count) return;
      // 删除时取消快门冷却，允许立即补拍。
      clearTimeout(captureTimer);
      shutterCooldown = false;
      PhotoStore.removeLast();
      syncCounter();
    });
    root.querySelector("[data-action='reset']").addEventListener("click", () => {
      fxSlot?.reset();
      if (fxStatus === "error" && CameraManager.isLive) fxSlot?.start();
    });
    const onKey = (e) => {
      if (e.code === "Space" && !e.repeat && e.target === document.body) {
        e.preventDefault();
        capture();
      }
    };
    window.addEventListener("keydown", onKey);
    disposers.push(() => window.removeEventListener("keydown", onKey));

    // ---- 情绪选择（透明热区叠加在按键刻字上）----
    root.querySelectorAll("[data-mood]").forEach((btn) =>
      btn.addEventListener("click", () => selectMood(btn.dataset.mood))
    );

    function selectMood(id) {
      if (currentMoodId === id) return;
      currentMoodId = id;
      root.querySelectorAll("[data-mood]").forEach((btn) => {
        const on = btn.dataset.mood === id;
        btn.classList.toggle("on", on);
        btn.setAttribute("aria-pressed", String(on));
      });
      syncMoodChip();
      fxSlot?.setMood(id);
      syncShutterState();
    }

    function syncMoodChip() {
      const m = enabledMoods().find((x) => x.id === currentMoodId);
      if (!m) return;
      els.moodDot.style.background = m.color;
      els.moodTxt.textContent = m.label;
    }

    // ---- 进度（屏幕内小字）与出片入口 ----
    function syncCounter() {
      const total = PhotoStore.FRAME_TOTAL;
      const done = PhotoStore.isComplete;
      const text = done
        ? `COMPLETE ${pad2(total)} / ${pad2(total)}`
        : `FRAME ${pad2(PhotoStore.count + 1)} / ${pad2(total)}`;
      els.frameChip.textContent = text;
      els.develop.hidden = !done;
      els.delete.disabled = PhotoStore.count === 0;
      syncShutterState();
    }

    // ---- 摄像头状态 → 屏幕内遮罩 / 快门可用性 ----
    function syncCameraUI() {
      const st = CameraManager.status;
      if (st === "live") {
        els.overlay.hidden = true;
        if (fxStatus !== "error") fxSlot?.start();
      } else {
        els.overlay.hidden = false;
        els.ovTitle.classList.toggle("pulse", st === "starting");
        if (st === "starting") {
          els.ovTitle.textContent = "CONNECTING CAMERA…";
          els.ovDesc.textContent = "请允许浏览器使用摄像头（页面需通过 localhost 访问）。";
          els.ovRow.innerHTML = "";
        } else if (st === "error") {
          els.ovTitle.textContent = "CAMERA UNAVAILABLE";
          els.ovDesc.innerHTML = CameraManager.error;
          els.ovRow.innerHTML =
            `<button class="btn" data-action="retry" type="button">RETRY&nbsp;CAMERA</button>`;
          els.ovRow.querySelector("[data-action='retry']")
            .addEventListener("click", () => CameraManager.start());
        }
      }
      syncShutterState();
    }

    function syncShutterState() {
      const st = CameraManager.status;
      const complete = PhotoStore.isComplete;
      els.shutter.classList.toggle("cooldown", shutterCooldown);
      if (complete) {
        els.shutter.disabled = true;
        els.hint.textContent = "STRIP COMPLETE — DEVELOP TO CONTINUE";
      } else if (shutterCooldown) {
        els.shutter.disabled = true;
        els.hint.textContent = "CAPTURING…";
      } else if (st === "starting") {
        els.shutter.disabled = true;
        els.hint.textContent = "WAITING FOR CAMERA…";
      } else if (st === "error") {
        els.shutter.disabled = true;
        els.hint.textContent = "CAMERA OFF — CHECK PERMISSION & RETRY";
      } else {
        els.shutter.disabled = false;
        const actions = {
          HAPPY: "张开手掌，生成花朵与星星",
          SAD: "眨眨眼，让水滴落下；挥手可拨动水滴",
          ANGRY: "握紧拳头并挥动，触发爆炸",
          SURPRISED: "张大嘴巴或靠近镜头，触发烟花",
        };
        els.hint.textContent = fxStatus === "loading"
          ? "正在加载情绪特效… 仍可拍照"
          : fxStatus === "error"
            ? "特效暂不可用 · 点击 RESET 重试 · 仍可拍照"
            : `${actions[currentMoodId]} · 按快门 / 空格拍照`;
      }
    }

    // ---- 拍摄 ----
    function capture() {
      if (shutterCooldown || PhotoStore.isComplete) return;
      if (CameraManager.status !== "live") return; // 摄像头未就绪禁拍
      const dataUrl = surface.snapshot();
      if (!dataUrl) return; // 视频帧未就绪，视为未拍

      const mood = enabledMoods().find((x) => x.id === currentMoodId);
      const saved = PhotoStore.add({ mood: mood.en, moodColor: mood.color, dataUrl });
      if (!saved) return;

      els.flash.classList.remove("go");
      void els.flash.offsetWidth; // 重触发闪屏动画
      els.flash.classList.add("go");

      shutterCooldown = true;
      syncShutterState();
      captureTimer = setTimeout(() => {
        shutterCooldown = false;
        if (!mounted) return;
        syncShutterState();
      }, 900);

      syncCounter();
    }

    const guide = mountCaptureGuide(root);

    // ---- 卸载清理 ----
    return () => {
      guide.destroy();
      mounted = false;
      clearTimeout(captureTimer);
      shutterCooldown = false;
      for (const dispose of disposers.splice(0)) dispose();
      surface.destroy();
      fxSlot?.destroy();
      CameraManager.detach(); // 离开拍摄页即释放摄像头
    };
  },
};

/** 新一轮会话恢复默认选择；不改拍摄页视觉或互动实现。 */
export function resetCaptureSession() {
  currentMoodId = DEFAULT_MOOD;
  filterEnabled = true;
  shutterCooldown = false;
}
