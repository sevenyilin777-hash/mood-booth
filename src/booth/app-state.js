// Booth 页面状态机：INTRO → CAPTURE → DEVELOP → RESULT。
// 只负责「当前在哪个页面」；照片数据在 photo-store.js，摄像头在 camera-manager.js，
// 三者互不引用，页面组件通过订阅获取变化。

export const PAGE_ORDER = ["INTRO", "CAPTURE", "DEVELOP", "RESULT"];

let current = "INTRO";
const listeners = new Set();

export const AppState = {
  get current() { return current; },
  get index() { return PAGE_ORDER.indexOf(current); },
  /** 页面跳转；重复跳转为 no-op 并返回 false */
  go(page) {
    if (!PAGE_ORDER.includes(page) || page === current) return false;
    current = page;
    for (const fn of listeners) fn(current);
    return true;
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
