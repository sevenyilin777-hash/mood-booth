// Run with NODE_PATH pointing to a Playwright installation; serve project on :8879.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const page = await browser.newPage({viewport:process.env.MOBILE?{width:375,height:812}:{width:1280,height:900},deviceScaleFactor:process.env.MOBILE?2:1.25});
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8879/booth.html');
 await page.evaluate(async()=> (await import('/src/booth/app-state.js')).AppState.go('CAPTURE'));
 await page.locator(".booth-guide[open]").waitFor({state:"visible"});
 await page.locator('[data-guide="skip"]').click();
 await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
 const results=[];
 for (const [index,mood] of ['HAPPY','SAD','ANGRY','SURPRISED'].entries()) {
  await page.locator(`[data-mood="${mood}"]`).click();
  if (index % 2) await page.locator('.filter-toggle').click();
  const result = await page.evaluate(async({index,mood})=>{
   const {loadAssetLibrary}=await import('/src/fx/asset-library.js'); await loadAssetLibrary();
   const modules=['pixel-motif','teardrop','angry-blast','pixel-firework'];
   const names=['PixelMotifElement','TeardropElement','AngryBlastElement','PixelFireworkElement'];
   const C=(await import(`/src/fx/elements/${modules[index]}.js`))[names[index]];
   const layer=document.querySelector('.fx-main'); const ctx=layer.getContext('2d');
   const element=new C({pos:{x:layer.width/2,y:layer.height/2},size:65,start:{x:layer.width/2,y:layer.height*.9},target:{x:layer.width/2,y:layer.height/2}});
   if(index===3) { for(let t=0;t<1600;t+=16) element.update(.016,{},t); }
   element.age=index===3?element.age:1000; element.rotation=.37; element.scale=.8;
   ctx.clearRect(0,0,layer.width,layer.height); element.draw(ctx);
   const visible=ctx.getImageData(0,0,layer.width,layer.height).data.some((v,i)=>i%4===3&&v>0);
   // Wait for the same compositor used by the live page, then click in one JS task.
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const canvas=document.querySelector('.capture-surface');
   const expected=canvas.toDataURL('image/png');
   document.querySelector('.shutter-btn').click();
   const {PhotoStore}=await import('/src/booth/photo-store.js');
   const saved=PhotoStore.photos[index];
   const equal=saved?.dataUrl===expected;
   window.savedShots??=[];window.savedShots.push(saved?.dataUrl);
   layer.getContext('2d').clearRect(0,0,layer.width,layer.height);
   const stable=PhotoStore.photos.every((p,i)=>p.dataUrl===window.savedShots[i]);
   element.dispose?.();
   return {mood,visible,equal,stable,width:canvas.width,height:canvas.height};
  },{index,mood});
  results.push(result); assert(result.visible&&result.equal&&result.stable,JSON.stringify(result));
  if(index<3) await page.waitForTimeout(950);
 }
 await page.waitForTimeout(1100);
 const completion=await page.evaluate(async()=>{
  const {AppState}=await import('/src/booth/app-state.js');
  const button=document.querySelector('[data-action="develop"]');
  const heading=document.querySelector('.capture-heading').getBoundingClientRect();
  const camera=document.querySelector('.camera-unit').getBoundingClientRect();
  const rect=button.getBoundingClientRect();
  return {page:AppState.current,visible:!button.hidden,noOverlap:camera.bottom<=heading.top&&heading.bottom<=rect.top,inViewport:rect.bottom<=innerHeight};
 });
 assert.equal(completion.page,'CAPTURE'); assert(completion.visible&&completion.noOverlap&&completion.inViewport,JSON.stringify(completion));
 // Deleting the fourth photo hides the action and leaves the page ready to retake.
 await page.locator('.delete-btn').click();
 assert(await page.locator('[data-action="develop"]').isHidden());
 await page.locator('.shutter-btn').click();
 await page.waitForTimeout(1100);
 assert(await page.locator('[data-action="develop"]').isVisible());
 await page.locator('[data-action="develop"]').click();
 assert.equal(await page.evaluate(async()=>(await import('/src/booth/app-state.js')).AppState.current),'DEVELOP');
 const strip=await page.evaluate(async()=>{
  const {PhotoStore}=await import('/src/booth/photo-store.js');
  const {composeStrip}=await import('/src/booth/strip-composer.js');
  const c=await composeStrip(PhotoStore.photos);
  const img=new Image(); img.src=PhotoStore.photos[0].dataUrl; await img.decode();
  const expected=document.createElement('canvas'); expected.width=1040; expected.height=4104;
  const side=Math.min(img.width,img.height);
  const ec=expected.getContext('2d'); ec.scale(2,2); ec.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,40,44,440,440);
  const actual=c.getContext('2d').getImageData(80,88,880,880).data;
  const pixels=expected.getContext('2d').getImageData(80,88,880,880).data;
  const squareCrop=actual.every((v,i)=>v===pixels[i]);
  const {stripHTML}=await import('/src/booth/ui/photo-strip.js');
  const holder=document.createElement('div');holder.innerHTML=stripHTML(PhotoStore.photos);document.body.append(holder);
  const displayCover=getComputedStyle(holder.querySelector('.frame img')).objectFit==='cover';holder.remove();
  return {count:PhotoStore.count,width:c.width,height:c.height,squareCrop,displayCover};
 });
 assert.equal(strip.count,4); assert(strip.squareCrop&&strip.displayCover); assert.deepEqual(errors,[]);
 console.log(JSON.stringify({results,completion,strip,errors},null,2));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
