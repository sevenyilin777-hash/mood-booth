// 摄像头管理（app 级单例）：状态机 idle → starting → live / error。
// 取流复用现有 src/core/webcam.js 封装，不重复造轮子。
// 拍摄页挂载时 attach(videoEl) + start()，卸载时 detach()（释放摄像头指示灯）。

import { Webcam } from "../core/webcam.js";

// getUserMedia 可能永久 pending（权限弹窗被忽略、系统授权卡住等），
// 超过该时长仍未就绪则降级为 error 状态，保证页面不会永远停在「连接中」。
const START_TIMEOUT_MS = 10000;

let webcam = null;
let videoEl = null;
let status = "idle"; // idle | starting | live | error
let error = "";
const listeners = new Set();

function notify() { for (const fn of listeners) fn(); }

function friendlyError(e) {
  const name = e?.name || "";
  if (!navigator.mediaDevices?.getUserMedia) {
    return "当前环境不支持摄像头（需要 Chrome / Edge / Safari，并通过 localhost 访问）。";
  }
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "摄像头权限被拒绝。点击浏览器地址栏的摄像头图标允许访问，然后重试。";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "未找到可用摄像头。请检查设备连接后重试。";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "摄像头被其他应用占用。关闭占用程序后重试。";
  }
  if (name === "CameraTimeoutError") {
    return "摄像头连接超时。若权限弹窗仍打开，请先允许访问，再点击重试。";
  }
  return `摄像头启动失败：${e?.message || name || "未知错误"}`;
}

export const CameraManager = {
  get status() { return status; },
  get error() { return error; },
  get isLive() { return status === "live"; },

  /** 拍摄页挂载后绑定 <video> 元素（每次进入页面元素都是新建的） */
  attach(el) {
    videoEl = el;
    if (webcam && webcam.stream) videoEl.srcObject = webcam.stream;
  },

  detach() {
    videoEl = null;
    this.stop();
  },

  async start() {
    if (!videoEl) return false;
    status = "starting";
    error = "";
    notify();
    let timerId = 0;
    try {
      webcam = new Webcam(videoEl);
      const startPromise = webcam.start();
      startPromise.catch(() => {}); // 超时胜出后迟到的拒绝不算未处理异常
      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          const err = new Error("camera start timeout");
          err.name = "CameraTimeoutError";
          reject(err);
        }, START_TIMEOUT_MS);
      });
      await Promise.race([startPromise, timeoutPromise]);
      clearTimeout(timerId);
      status = "live";
      notify();
      return true;
    } catch (e) {
      clearTimeout(timerId);
      webcam?.stop();
      webcam = null;
      status = "error";
      error = friendlyError(e);
      notify();
      return false;
    }
  },

  stop() {
    webcam?.stop();
    webcam = null;
    if (videoEl) videoEl.srcObject = null;
    status = "idle";
    error = "";
    notify();
  },

  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
