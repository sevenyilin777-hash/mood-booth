const {chromium}=require('playwright');const assert=require('node:assert/strict');const {createHash}=require('node:crypto');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1440,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let receipt;page.on('response',async r=>{if(r.url().endsWith('/api/photos')&&r.status()===201)receipt=await r.json();});
 await page.goto('http://127.0.0.1:8879/booth.html');
 const original=await page.evaluate(async()=>{
  const {PhotoStore}=await import('/src/booth/photo-store.js');const {composeStrip,cacheStripUrl}=await import('/src/booth/strip-composer.js');
  for(const [i,mood] of ['HAPPY','SAD','ANGRY','SURPRISE'].entries()){const c=document.createElement('canvas');c.width=c.height=440;const x=c.getContext('2d');x.fillStyle=['#c5b9ad','#b5bec7','#bd9a96','#c0b6cb'][i];x.fillRect(0,0,440,440);x.fillStyle='#fafafa';x.font='50px sans-serif';x.fillText('TEST '+(i+1),100,230);PhotoStore.add({mood,moodColor:'#aaa',dataUrl:c.toDataURL()});}
  const canvas=await composeStrip(PhotoStore.photos);const url=canvas.toDataURL();cacheStripUrl(PhotoStore.photos,url);(await import('/src/booth/app-state.js')).AppState.go('RESULT');return url;
 });
 await page.locator('.result-qr canvas:not([hidden])').waitFor({timeout:90000});await page.waitForTimeout(300);
 assert(receipt);const pickup=await browser.newPage({viewport:{width:390,height:844}});
 const response=await pickup.goto(receipt.url);assert.equal(response.status(),200);assert.match(await pickup.content(),/长按照片/);
 const imageUrl=receipt.url.replace('/p/','/image/')+'.png';const image=await pickup.goto(imageUrl);assert.equal(image.status(),200);
 const expected=Buffer.from(original.split(',')[1],'base64');assert.equal(createHash('sha256').update(await image.body()).digest('hex'),createHash('sha256').update(expected).digest('hex'));
 await pickup.goto(receipt.url);
 const placement=await page.evaluate(()=>{const qr=document.querySelector('.result-qr').getBoundingClientRect(),notes=document.querySelector('.result-notes').getBoundingClientRect(),p=document.querySelector('.result-notes>.result-description').getBoundingClientRect();return qr.left>=notes.left-1&&qr.right<=notes.right+1&&qr.top>p.bottom;});assert(placement);
 const decode=await page.evaluate(async()=>{if(!('BarcodeDetector'in window))return null;const d=new BarcodeDetector({formats:['qr_code']});return (await d.detect(document.querySelector('.result-qr canvas')))[0]?.rawValue;});
 if(decode)assert.equal(decode,receipt.url);await page.locator('.result-qr canvas').screenshot({path:'/tmp/mood-pickup-qr.png'});
 await page.screenshot({path:'gui-test-screenshots/result-qr-desktop.png'});
 const download=page.waitForEvent('download');await page.locator('[data-action="download"]').click();assert.match((await download).suggestedFilename(),/mood-booth-strip/);
 await page.evaluate(async()=>{const {AppState}=await import('/src/booth/app-state.js');AppState.go('INTRO');AppState.go('RESULT');});await page.locator('.result-qr canvas:not([hidden])').waitFor();
 for(const viewport of [{width:1280,height:900},{width:375,height:812}]){await page.setViewportSize(viewport);await page.waitForTimeout(350);assert(await page.evaluate(()=>{const r=document.querySelector('.result-qr').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth;}));await page.screenshot({path:`gui-test-screenshots/result-qr-${viewport.width}.png`});}
 await pickup.locator('img').waitFor();await pickup.screenshot({path:'gui-test-screenshots/phone-photo-pickup.png'});
 await page.route('**/api/upload-session',r=>r.abort());await page.evaluate(async()=>{const {PhotoStore}=await import('/src/booth/photo-store.js');const {cacheStripUrl}=await import('/src/booth/strip-composer.js');cacheStripUrl(PhotoStore.photos,document.querySelector('.pstrip-img').src+'#new-test');const {AppState}=await import('/src/booth/app-state.js');AppState.go('INTRO');AppState.go('RESULT');});await page.waitForFunction(()=>document.querySelector('.result-qr-retry')&&!document.querySelector('.result-qr-retry').hidden);assert(await page.locator('[data-action="download"]').isEnabled());
 assert.deepEqual(errors,[]);
 const removed=await page.evaluate(async r=>(await fetch(r.url,{method:'DELETE',headers:{'X-Delete-Token':r.deleteToken}})).status,receipt);assert.equal(removed,200);
 console.log(JSON.stringify({publicPickup:true,pngBytesIdentical:true,qrPlacement:true,qrDecoded:decode||'requires native decode check',download:true,reentry:true,offlineFallback:true,viewports:[1440,1280,375],errors}));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
