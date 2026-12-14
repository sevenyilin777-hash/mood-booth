// Serve the repository on :8879. Requires Playwright and Chrome.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:8879/booth.html');
 const baselineSource=process.env.SAD_BASELINE?fs.readFileSync(process.env.SAD_BASELINE,'utf8'):null;
 const results=await page.evaluate(async baselineSource=>{
  const {TeardropElement:Drop}=await import('/src/fx/elements/teardrop.js');
  const {CONFIG}=await import('/src/config.js');
  await (await import('/src/fx/asset-library.js')).loadAssetLibrary();
  let Baseline;
  if(baselineSource){
   const source=baselineSource.replace(/from "([^"]+)"/g,(_,specifier)=>'from "'+new URL(specifier,location.origin+'/src/fx/elements/teardrop.js').href+'"');
   Baseline=(await import('data:text/javascript;base64,'+btoa(unescape(encodeURIComponent(source))))).TeardropElement;
  }
  const scene={frame:{w:1280,h:3000}};let clock=10000;
  const sample=d=>({x:d.pos.x,y:d.pos.y,vx:d.vel.x,vy:d.vel.y,queued:d.ripples.length});
  function create(x=500,y=250,size=35){const d=new Drop({pos:{x,y},size});d.vel={x:0,y:20};return d;}
  function reset(){Drop.updateHandInput([],clock,false);clock+=1000;}
  function run(fps,speed,mode='leave'){
   reset();const d=create();const steps=[];
   function advance(seconds,palm){
    const count=Math.round(seconds*fps),dt=seconds/count;
    for(let i=1;i<=count;i++){
     clock+=dt*1000;const p=palm?.(i/count);
     Drop.updateHandInput(p?[{id:0,palm:p}]:[],clock,true);d.update(dt,scene,clock);
     steps.push(sample(d));
    }
   }
   Drop.updateHandInput([{id:0,palm:{x:430,y:400}}],clock,true);
   advance(.5,t=>({x:430+speed*.5*t,y:400}));const swipe=sample(d);
   advance(.5,mode==='stop'?()=>({x:430+speed*.5,y:400}):null);const decay=sample(d);
   advance(1,mode==='stop'?()=>({x:430+speed*.5,y:400}):null);const end=sample(d);
   const identity={size:d.size,asset:d.assetId,permanent:d.permanent};d.dispose();
   return {fps,speed,swipe,decay,end,steps,identity};
  }
  const slow=run(60,100),fast=run(60,600),stopped=run(60,600,'stop');
  const frameRates=[15,30,60,120].map(fps=>{const r=run(fps,600);return {fps,swipe:r.swipe,end:r.end};});
  reset();const staticDrop=create();
  for(let i=0;i<60;i++){clock+=1000/60;Drop.updateHandInput([{id:0,palm:{x:500,y:250}}],clock,true);staticDrop.update(1/60,scene,clock);}
  const stationary={...sample(staticDrop),stirred:staticDrop.stirred};staticDrop.dispose();
  reset();const jitterDrop=create();
  for(let i=0;i<120;i++){clock+=1000/120;Drop.updateHandInput([{id:0,palm:{x:500+(i%2)*.1,y:250}}],clock,true);jitterDrop.update(1/120,scene,clock);}
  const jitter={...sample(jitterDrop),stirred:jitterDrop.stirred};jitterDrop.dispose();
  // One short hand segment: central water responds before the surrounding water.
  reset();const near=create(500,350),above=create(500,220),below=create(500,480),remote=create(1050,350);
  const waveDrops=[near,above,below,remote];const onset=[null,null,null,null];
  Drop.updateHandInput([{id:0,palm:{x:480,y:350}}],clock,true);
  clock+=1000/30;Drop.updateHandInput([{id:0,palm:{x:510,y:350}}],clock,true);
  const start=clock;
  for(let i=0;i<80;i++){
   clock+=1000/240;
   for(const d of waveDrops)d.update(1/240,scene,clock);
   waveDrops.forEach((d,j)=>{if(onset[j]===null&&Math.abs(d.vel.x)>1e-6)onset[j]=clock-start;});
  }
  const propagation={onset,above:sample(above),below:sample(below),remote:sample(remote),queuesEmpty:waveDrops.every(d=>d.ripples.length===0)};
  for(const d of waveDrops)d.dispose();
  // No-hand trajectory must match the former untouched fall, including floor settling.
  reset();const naturalScene={frame:{w:1280,h:720}};const natural=create(640,200);natural.vel.x=12;
  let baseline,maxNaturalDelta=0;
  if(Baseline){Baseline.updateHandInput([],clock,false);baseline=new Baseline({pos:{x:640,y:200},size:35});baseline.vel={x:12,y:20};}
  let naturalAtHalfSecond;
  for(let i=0;i<600;i++){
   clock+=1000/60;Drop.updateHandInput([],clock,true);natural.update(1/60,naturalScene,clock);
   if(i===29)naturalAtHalfSecond=sample(natural);
   if(baseline){baseline.update(1/60,naturalScene,clock);maxNaturalDelta=Math.max(maxNaturalDelta,Math.hypot(natural.pos.x-baseline.pos.x,natural.pos.y-baseline.pos.y));}
  }
  const naturalResult={atHalfSecond:naturalAtHalfSecond,end:sample(natural),state:natural.state,baselineCompared:!!baseline,maxNaturalDelta};
  natural.dispose();baseline?.dispose();
  // Long boundary run: no extra births, loss, or unbounded impulse accumulation.
  reset();naturalScene.frame.sadBounds={left:100,right:1180,top:0,bottom:720};const pile=Array.from({length:8},(_,i)=>create(240+i*100,200+i*20,30+i));
  let maxXSpeed=0;
  for(let i=0;i<1800;i++){
   clock+=1000/60;const palm=i<90?{x:400+i*7,y:600}:null;
   Drop.updateHandInput(palm?[{id:0,palm}]:[],clock,true);
   for(const d of pile){d.update(1/60,naturalScene,clock);maxXSpeed=Math.max(maxXSpeed,Math.abs(d.vel.x));}
  }
  const boundary={count:pile.length,retained:pile.every(d=>!d.done&&!d.dead&&d.permanent),inside:pile.every(d=>d.pos.x>=(d.stirred?100:0)+d.size-.01&&d.pos.x<=(d.stirred?1180:1280)-d.size+.01&&d.pos.y<=720-d.size+.01),settled:pile.every(d=>d.state==='settled'),maxXSpeed,queuesEmpty:pile.every(d=>d.ripples.length===0)};
  for(const d of pile)d.dispose();
  reset();const disabled=create();for(let i=0;i<60;i++){clock+=1000/60;Drop.updateHandInput([{id:0,palm:{x:450+i*4,y:400}}],clock,false);disabled.update(1/60,scene,clock);}
  const modeIsolated=!disabled.stirred&&disabled.vel.x===0;disabled.dispose();
  // Same motion / loss of recognition: reacquisition is not a large swept hand segment.
  reset();const reacquired=create();Drop.updateHandInput([{id:0,palm:{x:1100,y:250}}],clock,true);clock+=20;Drop.updateHandInput([],clock,true);clock+=20;Drop.updateHandInput([{id:0,palm:{x:500,y:250}}],clock,true);reacquired.update(.02,scene,clock);
  const noReacquireImpulse=!reacquired.stirred&&reacquired.ripples.length===0;reacquired.dispose();
  return {slow:{...slow,steps:undefined},fast:{...fast,steps:undefined},frameRates,stationary,jitter,propagation,natural:naturalResult,boundary,modeIsolated,noReacquireImpulse,
   stopVsLeave:Math.max(...fast.steps.map((s,i)=>Math.hypot(s.x-stopped.steps[i].x,s.y-stopped.steps[i].y)))};
 },baselineSource);
 const freeze=await page.evaluate(async()=>{
  const {TeardropElement:Drop}=await import('/src/fx/elements/teardrop.js');
  const {createCaptureSurface}=await import('/src/booth/capture-surface.js');
  const {createFilmTexture}=await import('/src/booth/camera-look.js');
  const stage=document.createElement('div');stage.style.cssText='position:fixed;top:0;left:0;width:800px;height:450px';document.body.append(stage);
  const video=document.createElement('canvas');video.width=1280;video.height=720;
  Object.assign(video,{videoWidth:1280,videoHeight:720,readyState:2});
  const bg=video.getContext('2d');bg.fillStyle='#b3976e';bg.fillRect(0,0,1280,720);
  const layer=document.createElement('canvas');layer.width=1280;layer.height=720;
  const surface=createCaptureSurface({stage,video,film:createFilmTexture(),layers:{fxMain:layer},isFilterEnabled:()=>true});
  const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  await tick();const baseline=stage.querySelector('.capture-surface').toDataURL('image/png');
  const d=new Drop({pos:{x:640,y:420},size:35});d.state='settled';d.vel={x:0,y:0};
  const scene={frame:{w:1280,h:720}};let time=500000;
  Drop.updateHandInput([],time,false);
  for(let i=0;i<15;i++){time+=1000/60;Drop.updateHandInput([{id:0,palm:{x:640+i*2,y:420}}],time,true);d.update(1/60,scene,time);}
  d.draw(layer.getContext('2d'));await tick();
  const shown=stage.querySelector('.capture-surface').toDataURL('image/png');
  const disturbedAtShutter=d.stirred&&d.ripples.length>0&&d.vel.y>0;
  const before={...d.pos};const saved=surface.snapshot();
  const unchanged=before.x===d.pos.x&&before.y===d.pos.y;
  for(let i=0;i<120;i++){time+=1000/60;Drop.updateHandInput([],time,true);d.update(1/60,scene,time);}
  layer.getContext('2d').clearRect(0,0,1280,720);d.draw(layer.getContext('2d'));await tick();
  const moved=surface.snapshot()!==saved;
  const image=new Image();image.src=saved;await image.decode();
  const stable=image.src===saved&&image.width===800&&image.height===450;
  d.dispose();surface.destroy();stage.remove();Drop.updateHandInput([],time,false);
  return {disturbedAtShutter,hasVisibleDrop:shown!==baseline,exact:shown===saved,unchanged,moved,stable};
 });
 const lifecycle=await page.evaluate(async()=>{
  const {MoodFxSlot}=await import('/src/booth/fx/mood-fx-slot.js');
  const {Tracker}=await import('/src/tracking/tracker.js');
  const {GestureRecognizer}=await import('/src/gestures/recognizer.js');
  const {FxLayer}=await import('/src/fx/fx-layer.js');
  const saved={init:Tracker.prototype.init,detect:Tracker.prototype.detect,recognize:GestureRecognizer.prototype.update,spawn:FxLayer.prototype.spawn};
  const stage=document.createElement('div');stage.style.cssText='position:fixed;top:0;left:0;width:800px;height:450px';document.body.append(stage);
  const video={readyState:2,videoWidth:1280,currentTime:0};
  const scene={frame:{w:1280,h:720},hands:[]};
  let blink=true,world,slot;const drops=[];const statuses=[];
  Tracker.prototype.init=async function(){};
  Tracker.prototype.detect=()=>scene;
  GestureRecognizer.prototype.update=()=>{const events=blink?[{type:'blink',pos:{x:640,y:300}}]:[];blink=false;return {events,states:{}};};
  FxLayer.prototype.spawn=function(d){world=this;drops.push(d);return saved.spawn.call(this,d);};
  const tick=async()=>{video.currentTime+=1/60;await new Promise(r=>requestAnimationFrame(r));};
  try{
   slot=MoodFxSlot.create({stage,video,onStatus:s=>statuses.push(s)});slot.setMood('SAD');await slot.start();await tick();
   const d=drops[0];d.pos={x:640,y:420};d.vel={x:0,y:0};d.state='settled';
   for(let i=0;i<35;i++){scene.hands=[{id:0,palm:{x:640+i*3,y:420}}];await tick();}
   scene.hands=[];
   for(let i=0;i<150;i++)await tick();
   const held={...d.pos};
   for(let i=0;i<30;i++)await tick();
   const retained=Math.hypot(d.pos.x-held.x,d.pos.y-held.y)<.01&&d.pos.y>650;
   // No new video detections for longer than releaseMs also must not reset the layout.
   await new Promise(r=>setTimeout(r,300));
   const staleRetained=Math.hypot(d.pos.x-held.x,d.pos.y-held.y)<.01;
   slot.reset();
   const cleared=world.elements.length===0;
   blink=true;await tick();
   const fresh=drops.at(-1);
   const resetFresh=fresh!==d&&!fresh.stirred&&fresh.ripples.length===0&&Math.abs(fresh.pos.x-640)<5&&fresh.pos.y<340;
   slot.destroy();slot=null;blink=true;
   slot=MoodFxSlot.create({stage,video,onStatus:s=>statuses.push(s)});slot.setMood('SAD');await slot.start();await tick();
   const next=drops.at(-1);
   const newRound=next!==fresh&&!next.stirred&&next.ripples.length===0&&world.elements.length===1&&Math.abs(next.pos.x-640)<5&&next.pos.y<340;
   return {retained,staleRetained,cleared,resetFresh,newRound,noErrors:!statuses.includes('error')};
  }finally{
   slot?.destroy();stage.remove();Tracker.prototype.init=saved.init;Tracker.prototype.detect=saved.detect;GestureRecognizer.prototype.update=saved.recognize;FxLayer.prototype.spawn=saved.spawn;
  }
 });
 console.log(JSON.stringify({...results,freeze,lifecycle},null,2));
 assert(results.natural.maxNaturalDelta<1e-8,'untouched fall changed');
 assert(results.natural.atHalfSecond.vy>480&&results.natural.atHalfSecond.vy<510,'gravity changed');
 assert.equal(results.natural.state,'settled');
 assert(results.slow.swipe.x>500,'slow swipe produces no response');
 assert(results.fast.swipe.x-results.slow.swipe.x>5,'fast swipe is not stronger');
 assert(results.fast.end.vy>500&&results.fast.end.y>results.fast.swipe.y+500,'water suspended after swipe');
 assert(results.fast.end.x>500&&Math.abs(results.fast.end.vx)<Math.abs(results.fast.decay.vx)*.15,'inertia failed to decay');
 assert(results.stopVsLeave<1e-8,'stationary hand still applies a force');
 assert(!results.stationary.stirred&&results.stationary.vx===0,'stationary attraction');
 assert(!results.jitter.stirred&&results.jitter.vx===0,'tracking jitter creates force');
 const p=results.propagation;
 assert(p.onset[0]!==null&&p.onset[1]>p.onset[0]+20&&p.onset[2]>p.onset[0]+20,'wave propagation delay');
 assert(p.below.vy>p.above.vy,'lateral spreading absent');
 assert(p.remote.vx===0&&p.onset[3]===null&&p.queuesEmpty,'nonlocal or endless force');
 assert(Object.values(results.boundary).every(v=>typeof v==='boolean'?v:true)&&results.boundary.count===8&&results.boundary.maxXSpeed<=320.01,'boundary lifecycle');
 assert(results.modeIsolated&&results.noReacquireImpulse,'mode gating or re-detection jump');
 for(const run of results.frameRates){const ref=results.frameRates.find(x=>x.fps===60);assert(Math.abs(run.end.x-ref.end.x)<15,'frame rate drift');}
 assert(Object.values(freeze).every(Boolean),'photo freeze');
 assert(Object.values(lifecycle).every(Boolean),'reset lifecycle');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
