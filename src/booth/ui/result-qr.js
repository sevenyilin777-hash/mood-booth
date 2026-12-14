import qrcode from '../../../vendor/qrcode/qrcode.js';

// Netlify 上的二维码与拍摄网页使用同一域名。原取片服务继续供本地开发使用。
const netlifyHost = 'candid-phoenix-8eacfc.netlify.app';
const useNetlifyPickup = location.hostname === netlifyHost || location.hostname.endsWith(`--${netlifyHost}`);
export const PHOTO_PICKUP_ORIGIN = useNetlifyPickup
  ? location.origin
  : 'https://mood-booth-photo-pickup.sevenyilin777.chatgpt.site';
let currentShare = null;
async function requestShare(source) {
  const signal = AbortSignal.timeout(90000);
  const ticketResponse = await fetch(`${PHOTO_PICKUP_ORIGIN}/api/upload-session`, { method:'POST', signal });
  if (!ticketResponse.ok) throw new Error('取片服务暂时不可用');
  const { ticket } = await ticketResponse.json();
  const blob = await (await fetch(source)).blob();
  const uploadHeaders = { 'Content-Type': 'image/png', 'X-Upload-Ticket': ticket };
  const partSize = 3 * 1024 * 1024;
  const partCount = useNetlifyPickup && blob.size > partSize ? Math.ceil(blob.size / partSize) : 0;
  if (partCount > 7) throw new Error('照片过大');
  for (let part = 0; part < partCount; part++) {
    const uploaded = await fetch(`${PHOTO_PICKUP_ORIGIN}/api/photos`, {
      method: 'POST',
      headers: { ...uploadHeaders, 'X-Upload-Part': String(part) },
      body: blob.slice(part * partSize, (part + 1) * partSize),
      signal,
    });
    if (!uploaded.ok) throw new Error('生成失败，请重试');
  }
  if (partCount) uploadHeaders['X-Upload-Parts'] = String(partCount);
  const response = await fetch(`${PHOTO_PICKUP_ORIGIN}/api/photos`, {
    method: 'POST', headers: uploadHeaders, body: partCount ? null : blob, signal,
  });
  if (!response.ok) throw new Error('生成失败，请重试');
  const data = await response.json();
  const link = new URL(data.url);
  if (link.origin !== PHOTO_PICKUP_ORIGIN || !link.pathname.startsWith('/p/') || !Number.isFinite(data.expiresAt)) throw new Error('取片链接无效');
  return { url:data.url, expiresAt:data.expiresAt };
}
function shareFor(source) {
  if (currentShare?.source === source && (!currentShare.data || currentShare.data.expiresAt > Date.now())) return currentShare.promise;
  const record = { source, data:null };
  record.promise = requestShare(source).then(data => { record.data=data;return data; }, error => { if(currentShare===record)currentShare=null;throw error; });
  currentShare=record;
  return record.promise;
}
function drawQR(canvas,text) {
  const qr=qrcode(0,'M');qr.addData(text);qr.make();
  const count=qr.getModuleCount(),scale=4,quiet=4;
  canvas.width=canvas.height=(count+quiet*2)*scale;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#17191b';
  for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x))ctx.fillRect((x+quiet)*scale,(y+quiet)*scale,scale,scale);
}
export function mountResultQR(host,source) {
  if(!host || !source)return ()=>{};
  host.innerHTML='<p class="result-qr-title">扫码保存照片</p><canvas hidden role="img" aria-label="手机扫码领取本次四格照片"></canvas><p class="result-qr-status" aria-live="polite">正在生成取片二维码…</p><button class="result-qr-retry" type="button" hidden>重新生成</button>';
  const canvas=host.querySelector('canvas'),status=host.querySelector('.result-qr-status'),retry=host.querySelector('button');
  let disposed=false,timer;
  async function generate() {
    retry.hidden=true;canvas.hidden=true;status.textContent='正在生成取片二维码…';
    try {
      const data=await shareFor(source);if(disposed)return;
      drawQR(canvas,data.url);canvas.hidden=false;status.textContent='手机扫码 · 长按保存\n链接 24 小时有效';
      timer=setTimeout(()=>{if(disposed)return;canvas.hidden=true;status.textContent='二维码已过期，请重新生成';retry.hidden=false;},Math.max(0,data.expiresAt-Date.now()));
    } catch {if(!disposed){status.textContent='二维码暂不可用，仍可点击“保存照片”';retry.hidden=false;}}
  }
  retry.addEventListener('click',generate);generate();
  return ()=>{disposed=true;clearTimeout(timer);};
}
