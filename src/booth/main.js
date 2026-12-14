// MOOD BOOTH 网站入口：注册四个页面，订阅 AppState 渲染当前页。
// 页面模块统一约定：mount(root) 返回可选的清理函数（卸载时调用）。

import { AppState } from "./app-state.js";
import { PhotoStore } from "./photo-store.js";
import { introPage } from "./pages/intro.js";
import { capturePage } from "./pages/capture.js";
import { developPage } from "./pages/develop.js";
import { resultPage } from "./pages/result.js";

// 开发验收钩子：?devstrip=1 预填 4 张占位帧（合成器会明确标注 PLACEHOLDER），
// 供无摄像头环境下走通 DEVELOP / RESULT 的排版与动画验收；正常流程不受影响。
if (new URLSearchParams(location.search).has("devstrip")) {
  for (let i = 0; i < PhotoStore.FRAME_TOTAL; i++) {
    PhotoStore.add({ mood: "PLACEHOLDER", moodColor: "#9aa0a7", dataUrl: null });
  }
}

const PAGES = {
  INTRO: introPage,
  CAPTURE: capturePage,
  DEVELOP: developPage,
  RESULT: resultPage,
};

const app = document.getElementById("app");
let cleanup = null;

function render() {
  cleanup?.();
  cleanup = null;
  app.innerHTML = "";
  const page = PAGES[AppState.current];
  cleanup = page.mount(app) || null;
  document.body.dataset.page = AppState.current;
  document.title = `MOOD BOOTH — ${AppState.current}`;
}

AppState.subscribe(render);
render();
