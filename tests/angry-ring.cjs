const {chromium}=require('playwright');const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();await page.goto('http://127.0.0.1:8879/booth.html');
 const r=await page.evaluate(async()=>{
  const {CONFIG}=await import('/src/config.js');const {FistShakeDetector}=await import('/src/gestures/detectors/fist-shake-detector.js');const {InteractionController}=await import('/src/controller/interaction-controller.js');const {FxLayer}=await import('/src/fx/fx-layer.js');const {analyzeHand}=await import('/src/tracking/scene.js');await(await import('/src/fx/asset-library.js')).loadAssetLibrary();
  const saved=Math.random;let seed=75;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  try{
   const detector=new FistShakeDetector();let now=0,x=200;const events=[];
   const input=(speed,n)=>{for(let i=0;i<n;i++){now+=1000/60;x+=speed/60;events.push(...detector.update({scene:{hands:[{id:0,fist:true,palm:{x,y:360}}]},now,dt:1/60}));}};
   input(0,5);input(450,120);const sustained=events.length;
   now+=1000/60;detector.update({scene:{hands:[]},now,dt:1/60});input(450,5);const afterDropout=events.length;
   input(0,20);input(450,15);const afterSecond=events.length;
   const quiet=new FistShakeDetector();let jitter=0;for(let i=0;i<180;i++)jitter+=quiet.update({scene:{hands:[{id:0,fist:true,palm:{x:640+(i%2)*.3,y:360}}]},now:i*1000/60,dt:1/60}).length;
   const fx=new FxLayer(),ctl=new InteractionController(fx),scene={frame:{w:1280,h:720,angryBounds:{left:100,right:1180,top:0,bottom:720}},hands:[]};
   const fire=(p,t,id=0)=>ctl.update({events:[{type:'fist-shake',handId:id,pos:p}],states:{}},scene,t,scene.frame,'ANGRY');
   const inspect=(elements,p)=>{
    const centers=elements.map(e=>{const b=e.getPlacementBounds();return{x:(b.left+b.right)/2,y:(b.top+b.bottom)/2};});
    let hole=Infinity,maxOverlap=0;
    for(const e of elements){const b=e.getPlacementBounds();hole=Math.min(hole,Math.hypot(Math.max(b.left,Math.min(p.x,b.right))-p.x,Math.max(b.top,Math.min(p.y,b.bottom))-p.y));}
    for(let i=0;i<elements.length;i++)for(let j=i+1;j<elements.length;j++){
     const a=elements[i].getPlacementBounds(),b=elements[j].getPlacementBounds();const area=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));maxOverlap=Math.max(maxOverlap,area/Math.min((a.right-a.left)*(a.bottom-a.top),(b.right-b.left)*(b.bottom-b.top)));
    }
    return{count:elements.length,maxRadius:Math.max(...centers.map(c=>Math.hypot(c.x-p.x,c.y-p.y))),hole,maxOverlap,slots:elements.map(e=>e.ringSlot),size:elements.map(e=>e.size)};
   };
   const locations=[];const preview=document.createElement('canvas');preview.width=1280;preview.height=720;const pc=preview.getContext('2d');pc.fillStyle='#777';pc.fillRect(0,0,1280,720);
   for(const [i,p] of [{x:220,y:360},{x:640,y:360},{x:1060,y:360}].entries()){
    fx.clear();ctl.resetMoodState();const hand=analyzeHand(Array.from({length:21},()=>({x:1-p.x/1280,y:p.y/720,z:0})),1280,720);fire(hand.palm,0,i%2);const first=fx.elements.slice();const state=first.map(e=>({base:{...e.base},asset:e.assetId,size:e.size}));
    const single=inspect(first,p);
    for(const e of first){const base={...e.base};for(const age of [100,200,430,700,1500]){e.age=age;e.onUpdate(.016,age);if(Math.abs(e.pos.x-base.x)>5.761||Math.abs(e.pos.y-base.y)>5.761)throw Error('ring drift');}e.age=0;e.onUpdate(0,0);}
    fx.update(.35,scene,350);fire(hand.palm,350,i%2);
    const refreshed=first.every((e,k)=>fx.elements.includes(e)&&e.base.x===state[k].base.x&&e.base.y===state[k].base.y&&e.assetId===state[k].asset&&e.size===state[k].size&&e.alpha()===1);
    const countBeforeIdChange=fx.elements.length;fire(hand.palm,700,9);const idStable=first.every(e=>fx.elements.includes(e))&&fx.elements.length<=7;
    locations.push({p,single,refreshed,idStable,after:countBeforeIdChange,remaining:first.map(e=>e.duration-e.age)});
   }
   fx.clear();ctl.resetMoodState();fire({x:220,y:360},0,0);const left=fx.elements.slice();const bases=left.map(e=>({...e.base}));fire({x:1060,y:360},0,1);const right=fx.elements.filter(e=>!left.includes(e));const twoHands={left:left.length,right:right.length,unchanged:left.every((e,i)=>e.base.x===bases[i].x&&e.base.y===bases[i].y)};
   fx.update(.2,scene,200);const layer=document.createElement('canvas');layer.width=1280;layer.height=720;fx.draw(layer.getContext('2d'));pc.drawImage(layer,0,0);pc.strokeStyle='white';for(const x of [220,1060]){pc.beginPath();pc.arc(x,360,48,0,Math.PI*2);pc.stroke();}
   const {createCaptureSurface}=await import('/src/booth/capture-surface.js');const {createFilmTexture}=await import('/src/booth/camera-look.js');
   const stage=document.createElement('div');stage.style.cssText='position:fixed;top:0;width:800px;height:450px';document.body.append(stage);const video=document.createElement('canvas');video.width=1280;video.height=720;Object.assign(video,{videoWidth:1280,videoHeight:720,readyState:2});video.getContext('2d').fillRect(0,0,1280,720);
   const surface=createCaptureSurface({stage,video,film:createFilmTexture(),layers:{fxMain:layer},isFilterEnabled:()=>true});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const state=fx.elements.map(e=>[e.pos.x,e.pos.y,e.age,e.scale,e.alpha()]);const displayed=stage.querySelector('.capture-surface').toDataURL('image/png');const shot=surface.snapshot();const exact=shot===displayed&&JSON.stringify(state)===JSON.stringify(fx.elements.map(e=>[e.pos.x,e.pos.y,e.age,e.scale,e.alpha()]));surface.destroy();stage.remove();
   let peak=fx.elements.length;for(let i=1;i<30;i++){fx.update(.31,scene,i*310);fire({x:220+(i%5)*170,y:300+(i%2)*100},i*310,i%2);peak=Math.max(peak,fx.elements.length);}
   fx.update(3,scene,15000);return{limits:{radius:CONFIG.angryFx.ringRadius[1],hole:CONFIG.angryFx.ringHole},sustained,afterDropout,afterSecond,jitter,locations,twoHands,exact,peak,cleaned:fx.elements.length===0,preview:preview.toDataURL('image/png')};
  }finally{Math.random=saved;}
 });
 fs.writeFileSync('gui-test-screenshots/angry-reference-ring-20261122.png',Buffer.from(r.preview.split(',')[1],'base64'));delete r.preview;console.log(JSON.stringify(r,null,2));
 assert.equal(r.sustained,1);assert.equal(r.afterSecond,2);assert.equal(r.afterDropout,1);assert.equal(r.jitter,0);
 for(const c of r.locations){assert(c.single.count>=5&&c.single.count<=7,'ring count');assert(c.single.maxRadius<=r.limits.radius+.001&&c.single.hole>=r.limits.hole-.01&&c.single.maxOverlap<=.181);assert(c.refreshed&&c.idStable&&c.after<=7&&c.after>=c.single.count);}
 assert(r.twoHands.left>=5&&r.twoHands.right>=5&&r.twoHands.unchanged);assert(r.exact&&r.peak<=28&&r.cleaned);
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
