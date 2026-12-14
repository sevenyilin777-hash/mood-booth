// 拍摄页复用原型的追踪、动作识别与特效；摄像头仍由 CameraManager 管理。
import { Tracker } from "../../tracking/tracker.js";
import { GestureRecognizer } from "../../gestures/recognizer.js";
import { InteractionController } from "../../controller/interaction-controller.js";
import { FxLayer } from "../../fx/fx-layer.js";
import { loadAssetLibrary } from "../../fx/asset-library.js";

export const MoodFxSlot = {
  create({ stage, video, onStatus = () => {} }) {
    const canvases = {};
    for (const [key, className] of [["fxBack", "fx-back"], ["person", "fx-person"], ["fxMain", "fx-main"]]) {
      const canvas = document.createElement("canvas");
      canvas.className = className;
      stage.append(canvas);
      canvases[key] = canvas;
    }
    const fx = new FxLayer();
    const controller = new InteractionController(fx);
    let recognizer = new GestureRecognizer();
    let tracker = null;
    let activeMood = null;
    let running = false;
    let destroyed = false;
    let generation = 0;
    let pending = null;
    let raf = 0;
    let last = 0;
    let lastVideoTime = -1;
    let scene = null;

    function clearCanvases() {
      for (const canvas of Object.values(canvases)) {
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    function reset() {
      fx.clear();
      controller.resetMoodState();
      recognizer = new GestureRecognizer();
      scene = null;
      lastVideoTime = -1;
      clearCanvases();
    }
    function closeTracker(instance) {
      for (const key of ["face", "hand", "pose", "segmenter"]) {
        instance?.[key]?.close();
        if (instance) instance[key] = null;
      }
    }
    function syncSize() {
      const dpr = window.devicePixelRatio || 1;
      for (const canvas of Object.values(canvases)) {
        canvas.width = Math.max(1, Math.round(stage.clientWidth * dpr));
        canvas.height = Math.max(1, Math.round(stage.clientHeight * dpr));
      }
    }
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);

    function loop(now) {
      if (!running || destroyed) return;
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || !video.videoWidth) return;
      // SAD 用真实经过时间推进子步，低至 10 FPS 仍保持运动速度；其余情绪保留原步长。
      const dt = Math.min(activeMood === "SAD" ? 0.1 : 0.05, last ? (now - last) / 1000 : 1 / 30);
      last = now;
      try {
        // 同一视频帧只识别一次；动画仍按显示帧率更新。
        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          scene = tracker.detect(video, now);
          if (scene && activeMood === "ANGRY" && stage.clientWidth && stage.clientHeight) {
            // 只供 ANGRY 新图案寻找可见空位；须在消费挥拳事件前提供 cover 边界。
            const scale = Math.max(stage.clientWidth / scene.frame.w, stage.clientHeight / scene.frame.h);
            const w = stage.clientWidth / scale, h = stage.clientHeight / scale;
            scene.frame.angryBounds = { left: (scene.frame.w - w) / 2, right: (scene.frame.w + w) / 2,
              top: (scene.frame.h - h) / 2, bottom: (scene.frame.h + h) / 2 };
          }
          if (scene) controller.update(recognizer.update(scene, now), scene, now, scene.frame, activeMood);
        }
        if (!scene) return;
        if (activeMood === "SAD") {
          // cover 裁切后的真实可见区域，仅供 SAD 的柔和边界使用。
          const scale = Math.max(stage.clientWidth / scene.frame.w, stage.clientHeight / scene.frame.h);
          const visibleW = stage.clientWidth / scale;
          const visibleH = stage.clientHeight / scale;
          scene.frame.sadBounds = {
            left: (scene.frame.w - visibleW) / 2, right: (scene.frame.w + visibleW) / 2,
            top: (scene.frame.h - visibleH) / 2, bottom: (scene.frame.h + visibleH) / 2,
          };
        }
        fx.update(dt, scene, now);
        clearCanvases();
        const main = canvases.fxMain.getContext("2d");
        const back = canvases.fxBack.getContext("2d");
        // 识别坐标已镜像；采用与视频 object-fit: cover 完全一致的缩放与居中裁剪。
        const { w, h } = scene.frame;
        const scale = Math.max(canvases.fxMain.width / w, canvases.fxMain.height / h);
        const x = (canvases.fxMain.width - w * scale) / 2;
        const y = (canvases.fxMain.height - h * scale) / 2;
        for (const ctx of [main, back]) {
          ctx.save();
          ctx.setTransform(scale, 0, 0, scale, x, y);
        }
        try { fx.draw(main, back); }
        finally { main.restore(); back.restore(); }
      } catch (error) {
        slot.stop();
        onStatus("error");
        console.error("[booth-fx] 互动特效运行失败", error);
      }
    }

    const slot = {
      get activeMood() { return activeMood; },
      get isRunning() { return running; },
      get canvases() { return canvases; },
      setMood(mood) {
        if (activeMood === mood) return;
        activeMood = mood;
        reset();
      },
      reset,
      async start() {
        if (destroyed || running) return;
        if (pending) return pending;
        const token = ++generation;
        const instance = new Tracker();
        instance.segmentationEnabled = false;
        onStatus("loading");
        pending = (async () => {
          try {
            await Promise.all([loadAssetLibrary(), instance.init()]);
            if (destroyed || token !== generation) {
              closeTracker(instance);
              return;
            }
            tracker = instance;
            running = true;
            last = 0;
            onStatus("ready");
            raf = requestAnimationFrame(loop);
          } catch (error) {
            closeTracker(instance);
            if (!destroyed && token === generation) {
              onStatus("error");
              console.error("[booth-fx] 识别模型加载失败", error);
            }
          } finally { pending = null; }
        })();
        return pending;
      },
      stop() {
        ++generation;
        running = false;
        cancelAnimationFrame(raf);
        closeTracker(tracker);
        tracker = null;
        reset();
      },
      destroy() {
        destroyed = true;
        this.stop();
        ro.disconnect();
        for (const canvas of Object.values(canvases)) canvas.remove();
      },
    };
    return slot;
  },
};
