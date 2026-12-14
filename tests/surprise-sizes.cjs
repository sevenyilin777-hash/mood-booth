const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();await page.goto('http://127.0.0.1:8879/booth.html');
const r=await page.evaluate(async()=>{
 const {CONFIG}=await import('/src/config.js');const {FxLayer}=await import('/src/fx/fx-layer.js');const {InteractionController}=await import('/src/controller/interaction-controller.js');const {PixelFireworkElement:Firework}=await import('/src/fx/elements/pixel-firework.js');const {loadAssetLibrary,FW_ASSET_IDS}=await import('/src/fx/asset-library.js');await loadAssetLibrary();
 const saved=Math.random;let seed=103;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 try{
 const fx=new FxLayer(),ctl=new InteractionController(fx);ctl.frame={w:1280,h:720};const counts={large:0,medium:0,small:0},assets={};const arrangements=new Set();let overlaps=0,outside=0,incorrectSize=0;const shots=[];
 for(let run=0;run<200;run++){
  fx.clear();ctl.resetMoodState();ctl.fireFireworkShow(10000+run*10000);
  arrangements.add(fx.elements.map(e=>e.sizeTier).join(','));
  const windows=fx.elements.map(e=>({e,from:e.delay+CONFIG.surpriseFx.riseMs[0],until:e.delay+CONFIG.surpriseFx.riseMs[1]+CONFIG.surpriseFx.revealMs[1]+CONFIG.surpriseFx.holdMs[1]+e.extraHoldMs+CONFIG.surpriseFx.fadeMs[1],radius:e.size+Math.max(2,Math.round(e.size*.025))}));
  for(const {e,radius} of windows){counts[e.sizeTier]++;(assets[e.assetId]??=new Set()).add(e.sizeTier);
   const tier=CONFIG.surpriseFx.sizeTiers.find(t=>t.id===e.sizeTier);if(e.sizeMultiplier<tier.scale[0]||e.sizeMultiplier>tier.scale[1]||Math.abs(e.size-e.baseSize*e.sizeMultiplier)>1e-8)incorrectSize++;
   if(e.target.x-radius<0||e.target.x+radius>1280||e.target.y-radius<0||e.target.y+radius>720||e.target.y>720*.56+1e-8)outside++;
   if(e.sizeTier==='large'&&(e.extraHoldMs<200||e.extraHoldMs>400))throw Error('large hold');
   if(e.sizeTier!=='large'&&e.extraHoldMs!==0)throw Error('nonlarge hold changed');
  }
  for(let a=0;a<windows.length;a++)for(let b=a+1;b<windows.length;b++){const x=windows[a],y=windows[b];if(x.from<y.until&&y.from<x.until&&Math.hypot(x.e.target.x-y.e.target.x,x.e.target.y-y.e.target.y)<=x.radius+y.radius+7.999)overlaps++;}
  if(run<3)shots.push(fx.elements.map(e=>({tier:e.sizeTier,size:Math.round(e.size),asset:e.assetId})));
 }
 // Repeated triggers while old fireworks are alive must keep temporal spacing and the cap.
 fx.clear();ctl.resetMoodState();let temporalOverlaps=0,peak=0;
 for(let frame=0;frame<1320;frame++){
  const now=200000+frame*1000/60;fx.update(1/60,{},now);
  if(frame<660&&frame%66===0)ctl.fireFireworkShow(now);
  peak=Math.max(peak,fx.elements.length);
  const visible=fx.elements.filter(e=>e.delay<=0&&e.phase!=='rise'&&!e.done);
  for(let a=0;a<visible.length;a++)for(let b=a+1;b<visible.length;b++){
   const x=visible[a],y=visible[b];const rx=x.size+Math.max(2,Math.round(x.size*.025)),ry=y.size+Math.max(2,Math.round(y.size*.025));
   if(Math.hypot(x.target.x-y.target.x,x.target.y-y.target.y)<rx+ry+7.9)temporalOverlaps++;
  }
 }
 const continuous={peak,temporalOverlaps,cleaned:fx.elements.length===0};
 // Extending the hold must not alter the original rise/reveal/fade timings.
 seed=10;const normal=new Firework({size:80});seed=10;const large=new Firework({size:128,extraHoldMs:300,sizeTier:'large'});
 const timings={riseUnchanged:normal.riseMs===large.riseMs,revealUnchanged:normal.revealMs===large.revealMs,fadeUnchanged:normal.fadeMs===large.fadeMs,holdDelta:large.holdMs-normal.holdMs,durationDelta:large.duration-normal.duration};
 // Actual reveal pixels at three sizes and the common preview/snapshot compositor.
 const {createCaptureSurface}=await import('/src/booth/capture-surface.js');const {createFilmTexture}=await import('/src/booth/camera-look.js');
 const stage=document.createElement('div');stage.style.cssText='position:fixed;top:0;width:800px;height:450px';document.body.append(stage);
 const video=document.createElement('canvas');video.width=1280;video.height=720;Object.assign(video,{readyState:2,videoWidth:1280,videoHeight:720});video.getContext('2d').fillRect(0,0,1280,720);
 const layer=document.createElement('canvas');layer.width=1280;layer.height=720;const ctx=layer.getContext('2d');
 const surface=createCaptureSurface({stage,video,film:createFilmTexture(),layers:{fxMain:layer},isFilterEnabled:()=>true});
 const selected=[new Firework({target:{x:250,y:250},size:128}),new Firework({target:{x:640,y:250},size:88}),new Firework({target:{x:1030,y:250},size:65})];
 let nearest=true;for(const e of selected){for(let i=0;i<150;i++)e.update(1/60,{},i*1000/60);e.draw(ctx);nearest&&=!ctx.imageSmoothingEnabled;}
 // draw() restores Canvas state, so check paint() sampling separately.
 nearest=selected.every(e=>{ctx.save();e.paint(ctx);const value=!ctx.imageSmoothingEnabled;ctx.restore();return value;});
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const state=selected.map(e=>[e.pos.x,e.pos.y,e.size,e.age,e.phase,e.revealed]);const shown=stage.querySelector('.capture-surface').toDataURL('image/png');const photo=surface.snapshot();
 const exact=photo===shown&&JSON.stringify(state)===JSON.stringify(selected.map(e=>[e.pos.x,e.pos.y,e.size,e.age,e.phase,e.revealed]));
 for(const e of selected)e.update(3,{},6000);const stable=photo===shown;surface.destroy();stage.remove();
 const total=Object.values(counts).reduce((a,b)=>a+b,0);return{continuous,counts,ratios:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,v/total])),combinations:arrangements.size,assets:Object.fromEntries(Object.entries(assets).map(([k,v])=>[k,[...v]])),overlaps,outside,incorrectSize,timings,nearest,exact,stable,shots};
 }finally{Math.random=saved;}
});console.log(JSON.stringify(r,null,2));assert(r.combinations>150&&r.incorrectSize===0&&r.outside===0&&r.overlaps===0);assert(Object.values(r.assets).every(t=>t.length===3));assert(Math.abs(r.ratios.large-.2)<.06&&Math.abs(r.ratios.medium-.5)<.06&&Math.abs(r.ratios.small-.3)<.06);assert(Object.values(r.timings).slice(0,3).every(Boolean)&&Math.abs(r.timings.holdDelta-300)<1e-8&&Math.abs(r.timings.durationDelta-300)<1e-8);assert(r.exact&&r.stable&&r.nearest);assert(r.continuous.peak<=28&&r.continuous.temporalOverlaps===0&&r.continuous.cleaned);await browser.close();})().catch(e=>{console.error(e);process.exit(1)});
