const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8879/booth.html');
 await page.evaluate(async()=>{
  const {MoodFxSlot}=await import('/src/booth/fx/mood-fx-slot.js');const create=MoodFxSlot.create;
  window.guideResetCount=0;MoodFxSlot.create=(...args)=>{const slot=create(...args),reset=slot.reset;slot.reset=(...a)=>{window.guideResetCount++;return reset(...a);};return slot;};
  (await import('/src/booth/app-state.js')).AppState.go('CAPTURE');
 });
 const dialog=page.locator('.booth-guide');await dialog.waitFor({state:'visible'});await page.waitForTimeout(650);await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
 const geometry=()=>page.evaluate(()=>Object.fromEntries(['.camera-unit','.cam-video-box','.mood-keys','.shutter-btn','.delete-btn','.reset-btn','.filter-toggle','.capture-heading','.topbar'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return[s,[r.x,r.y,r.width,r.height,c.position,c.transform,c.zIndex,c.fontSize,c.color,c.padding]];})));
 const baseline=await geometry();const positions=[];
 const check=async(step)=>{
  await page.waitForTimeout(80);await page.screenshot({path:`gui-test-screenshots/guide-external-${(await page.viewportSize()).width}-step${step}.png`});
  const result=await page.evaluate(step=>{
   const selectors={1:['.mood-keys'],2:['[data-action="filter"]','[data-action="reset"]'],3:['.shutter-btn','.delete-btn']}[step];
   const marks=[...document.querySelectorAll('.booth-guide-mark')];const card=document.querySelector('.booth-guide-card').getBoundingClientRect();
   const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
   const original=[...document.querySelectorAll('.topbar,.capture-heading h1,.capture-heading p,.develop-cta:not([hidden])')].flatMap(e=>{if(e.matches('h1,p')){const r=document.createRange();r.selectNodeContents(e);return [...r.getClientRects()];}return [e.getBoundingClientRect()];});
   const labels=[...document.querySelectorAll('.booth-guide-mark')];
   const camera=document.querySelector('.camera-unit').getBoundingClientRect();
   const segmentHits=(a,b,r)=>{let lo=0,hi=1;for(const [axis,min,max] of [[0,r.left+.5,r.right-.5],[1,r.top+.5,r.bottom-.5]]){const d=b[axis]-a[axis];if(Math.abs(d)<.001){if(a[axis]<=min||a[axis]>=max)return false;}else{const t1=(min-a[axis])/d,t2=(max-a[axis])/d;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));}}return lo<hi;};
   const endpoints=e=>[[+e.getAttribute('x1'),+e.getAttribute('y1')],[+e.getAttribute('x2'),+e.getAttribute('y2')]];

   const overlay=document.querySelector('.booth-guide'),withGuide=document.documentElement.scrollWidth;
   overlay.style.display='none';const withoutGuide=document.documentElement.scrollWidth;overlay.style.display='';
   return {viewport:[innerWidth,innerHeight],card:[card.x,card.y,card.width,card.height],controls:selectors.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,r.x,r.y,r.width,r.height];}),step:document.querySelector('.booth-guide').dataset.step,targets:marks.length,labelRects:marks.map(e=>({text:e.textContent,hidden:e.hidden,rect:e.getBoundingClientRect().toJSON()})),
    aligned:selectors.every((s,i)=>{const r=document.querySelector(s).getBoundingClientRect();const [x,y]=endpoints(document.querySelectorAll('.booth-guide-line')[i])[1];return x>=r.left-1&&x<=r.right+1&&y>=r.top-1&&y<=r.bottom+1;}),
    straight:[...document.querySelectorAll('.booth-guide-line')].every(e=>e.tagName==='line'),
    desktopLayout:innerWidth<=880||(card.left>=camera.right&&marks.every((e,i)=>{const r=e.getBoundingClientRect(),line=document.querySelectorAll('.booth-guide-line')[i],a=endpoints(line);return r.right<=camera.left-60&&(step!==3||i===0||Math.abs(a[0][1]-a[1][1])<.1); })),
    labelStyle:[...document.querySelectorAll('.booth-guide-label')].every(e=>{const c=getComputedStyle(e);return innerWidth<=880?c.fontSize==='11px'&&c.borderTopWidth==='0px':c.fontSize==='14px'&&c.borderTopColor==='rgb(255, 255, 255)';}),
    external:[...document.querySelectorAll('.booth-guide-label')].every(e=>overlap(e.getBoundingClientRect(),document.querySelector('.camera-unit').getBoundingClientRect())<1),
    originalUncovered:[card,...labels.map(e=>e.getBoundingClientRect())].every(r=>original.every(o=>overlap(r,o)<1)),
    spacious:labels.every(e=>{const r=e.getBoundingClientRect();return !e.hidden&&(r.right<=camera.left-(innerWidth<600?11:31)||r.left>=camera.right+(innerWidth<600?11:31)||r.bottom<=camera.top-(innerWidth<600?11:31)||r.top>=camera.bottom+(innerWidth<600?11:31));}),
    wiresClear:[...document.querySelectorAll('.booth-guide-line')].every(e=>{const points=endpoints(e);const avoid=[...(innerWidth>880?[]:original),document.querySelector('.cam-video-box').getBoundingClientRect()];return points.slice(1).every((b,i)=>avoid.every(r=>!segmentHits(points[i],b,r)));}),
    noAddedHorizontalOverflow:withGuide<=Math.max(innerWidth,withoutGuide),
    buttonsInside:[...document.querySelectorAll('.booth-guide-card button')].every(e=>{const r=e.getBoundingClientRect();return r.left>=card.left&&r.right<=card.right&&r.top>=card.top&&r.bottom<=card.bottom;}),
    cardExternal:overlap(card,document.querySelector('.camera-unit').getBoundingClientRect())<1,
    groupLabel:step!==1||(marks.length===1&&marks[0].textContent==='情绪选择按键'),
    labelsInside:[...document.querySelectorAll('.booth-guide-label')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1;}),
    avoidsControls:selectors.every((s,i)=>marks[i].classList.contains('booth-guide-mark-quiet')||overlap(card,document.querySelector(s).getBoundingClientRect())<1),
    labelsClear:[...document.querySelectorAll('.booth-guide-label')].every((e,i,all)=>{const a=e.getBoundingClientRect();return overlap(a,card)<1&&all.slice(i+1).every(b=>overlap(a,b.getBoundingClientRect())<1);}),
    cardInside:card.left>=0&&card.right<=innerWidth+1&&card.top>=0&&card.bottom<=innerHeight+1};
  },step);positions.push(result);assert.equal(result.step,String(step));assert(result.desktopLayout&&result.labelStyle&&result.straight&&result.aligned&&result.labelsInside&&result.cardInside&&result.avoidsControls&&result.labelsClear&&result.external&&result.cardExternal&&result.groupLabel&&result.buttonsInside&&result.originalUncovered&&result.spacious&&result.wiresClear&&result.noAddedHorizontalOverflow,JSON.stringify(result));
 };
 await check(1);await page.locator('[data-guide="next"]').click();await check(2);await page.locator('[data-guide="previous"]').click();await check(1);
 await page.locator('[data-guide="next"]').click();await page.locator('[data-guide="next"]').click();await check(3);
 await page.screenshot({path:'gui-test-screenshots/capture-guide-desktop-step3.png'});
 await page.locator('[data-guide="next"]').click();assert(!await dialog.isVisible());assert.deepEqual(await geometry(),baseline);
 await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
 const firstShot=await page.evaluate(async()=>{const surface=document.querySelector('.capture-surface');const expected=surface.toDataURL('image/png');document.querySelector('.shutter-btn').click();const store=(await import('/src/booth/photo-store.js')).PhotoStore;return store.count===1&&store.photos[0].dataUrl===expected;});assert(firstShot);
 await page.locator('.booth-guide-help').click();await check(1);
 const blocked=await page.evaluate(async()=>{
  const store=(await import('/src/booth/photo-store.js')).PhotoStore;const count=store.count,photo=store.photos[0].dataUrl;
  const mood=document.querySelector('[data-mood].on').dataset.mood,filter=document.querySelector('.filter-toggle').getAttribute('aria-pressed'),resets=window.guideResetCount;
  for(const s of ['[data-mood="ANGRY"]','.filter-toggle','.reset-btn','.delete-btn','.shutter-btn'])document.querySelector(s).click();
  document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true,cancelable:true}));
  return store.count===count&&store.photos[0].dataUrl===photo&&document.querySelector('[data-mood].on').dataset.mood===mood&&document.querySelector('.filter-toggle').getAttribute('aria-pressed')===filter&&window.guideResetCount===resets;
 });assert(blocked);
 for(const viewport of [{width:375,height:812},{width:812,height:375},{width:1440,height:900}]){
  await page.setViewportSize(viewport);await page.waitForTimeout(150);await check(1);
  await page.locator('[data-guide="next"]').click();await check(2);await page.locator('[data-guide="next"]').click();await check(3);
  await page.screenshot({path:`gui-test-screenshots/capture-guide-${viewport.width}-step3.png`});
  await page.locator('[data-guide="skip"]').click();await page.locator('.booth-guide-help').click();
 }
 await page.locator('[data-guide="skip"]').click();
 await page.locator('[data-mood="ANGRY"]').click();await page.locator('.filter-toggle').click();await page.locator('.reset-btn').click();await page.locator('.delete-btn').click();
 const restored=await page.evaluate(async()=>({count:(await import('/src/booth/photo-store.js')).PhotoStore.count,mood:document.querySelector('[data-mood].on').dataset.mood,filter:document.querySelector('.filter-toggle').getAttribute('aria-pressed'),resets:window.guideResetCount,open:document.querySelector('.booth-guide').open}));
 assert(restored.count===0&&restored.mood==='ANGRY'&&restored.filter==='false'&&restored.resets===1&&!restored.open);
 // 出片入口出现后也应作为真实界面的一部分被避让。
 for(let i=0;i<4;i++){
  await page.locator('.shutter-btn').click();await page.waitForTimeout(950);
  const state=await page.evaluate(async()=>({count:(await import('/src/booth/photo-store.js')).PhotoStore.count,disabled:document.querySelector('.shutter-btn').disabled,hint:document.querySelector('.screen-hint').textContent}));
  assert.equal(state.count,i+1,JSON.stringify(state));
 }
 await page.locator('.develop-cta').waitFor({state:'visible'});await page.waitForTimeout(450);
 await page.setViewportSize({width:375,height:812});await page.locator('.booth-guide-help').click();
 await check(1);await page.locator('[data-guide="next"]').click();await check(2);await page.locator('[data-guide="next"]').click();await check(3);
 await page.locator('[data-guide="skip"]').click();await page.evaluate(async()=>(await import('/src/booth/photo-store.js')).PhotoStore.clear());
 await page.locator('.booth-guide-help').click();await page.evaluate(async()=>(await import('/src/booth/app-state.js')).AppState.go('INTRO'));assert.equal(await page.locator('.booth-guide-help').count(),0);assert.equal(await dialog.count(),0);
 await page.evaluate(async()=>(await import('/src/booth/app-state.js')).AppState.go('CAPTURE'));await dialog.waitFor({state:'visible'});await page.waitForTimeout(650);await check(1);
 await page.keyboard.press('Escape');assert(!await dialog.isVisible());assert.equal(await page.locator('.booth-guide-help').count(),1);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({firstShot,blocked,restored,geometryUnchanged:true,reentry:true,positions,errors},null,2));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
