// 本轮拍摄的照片集合（顺序 = 出片顺序）。
// 照片对象：{ id, mood, moodColor, dataUrl, ts }
//   dataUrl 为 null 时表示「占位帧」（摄像头不可用时仍可走通全流程，出片时明确标注 PLACEHOLDER）。

let seq = 0;
let photos = [];
const listeners = new Set();

function notify(event) {
  for (const fn of listeners) fn(event, photos);
}

export const PhotoStore = {
  FRAME_TOTAL: 4,

  get photos() { return photos; },
  get count() { return photos.length; },
  get isComplete() { return photos.length >= this.FRAME_TOTAL; },
  get remaining() { return Math.max(0, this.FRAME_TOTAL - photos.length); },

  /** 追加一张（dataUrl 可为 null = 占位帧） */
  add({ mood, moodColor, dataUrl }) {
    if (this.isComplete) return null;
    const photo = { id: ++seq, mood, moodColor, dataUrl, ts: Date.now() };
    photos.push(photo);
    notify("add");
    return photo;
  },

  /** 丢弃最后一帧（RESULT 页 RETAKE 用：保留其他已拍照片） */
  removeLast() {
    const removed = photos.pop();
    notify("remove");
    return removed;
  },

  /** 清空本轮（START AGAIN 用） */
  clear() {
    photos = [];
    notify("clear");
  },

  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
