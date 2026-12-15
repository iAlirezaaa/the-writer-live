/* Actual public-site WebGL QA, served exclusively from this checkout.
 * npm install --no-save playwright@1.62.1; npx playwright install chromium
 * node tests/civita_city_browser.cjs
 * CIVITA_QA_PROFILE=smoke captures the initial desktop/mobile town for iteration.
 * CIVITA_QA_DEVICE=desktop|mobile isolates one device in a CI matrix runner.
 * CIVITA_CHROMIUM_EXECUTABLE may select an installed test-container Chromium.
 * No author API, external network, replacement geometry, or mocked WebGL is used.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),prefix='/the-writer-live/',origin='https://ialirezaaa.github.io';
const dir=path.resolve(process.env.CIVITA_QA_ARTIFACTS||path.join(root,'civita-browser-artifacts'));
const smoke=process.env.CIVITA_QA_PROFILE==='smoke';
const device=process.env.CIVITA_QA_DEVICE||'all';
const shard=process.env.CIVITA_QA_SHARD||'full';
const desktopViews={full:['piazza','palazzo','arcangeli','gate','bridge','southwest','east','home','north','vescovile','building','groundfloor','cellar','overview'],west:['piazza','palazzo','arcangeli','gate'],'west-landscape':['bridge','southwest','cliffs'],'west-recovery':[],east:['east','home','north','vescovile'],interior:['building','groundfloor','cellar','overview'],tours:[]};
assert.ok(Object.hasOwn(desktopViews,shard),'Unknown CIVITA_QA_SHARD');
assert.ok(shard==='full'||device==='desktop','Shards apply only to desktop');
assert.ok(['all','desktop','mobile'].includes(device),'Unknown CIVITA_QA_DEVICE');
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.u16':'application/octet-stream','.gz':'application/octet-stream'};
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
// MAYOR-233: matching camera position/target alone does not prove an equal lens.
function assertCaptureProjection(q){
 const p=q?.cameraProjection;
 assert.ok(p&&['fovDeg','effectiveFovDeg','aspect','zoom','near','far','filmGauge','filmOffset'].every(k=>Number.isFinite(p[k])),'Actual render must record finite camera projection');
 assert.ok(p.fovDeg>0&&p.fovDeg<180&&p.effectiveFovDeg>0&&p.effectiveFovDeg<180&&p.aspect>0&&p.zoom>0&&p.near>0&&p.far>p.near&&p.filmGauge>0);
 assert.ok(Array.isArray(p.matrix)&&p.matrix.length===16&&p.matrix.every(Number.isFinite),'Actual projection matrix');
 assert.ok(Array.isArray(p.quaternion)&&p.quaternion.length===4&&p.quaternion.every(Number.isFinite)&&Math.abs(Math.hypot(...p.quaternion)-1)<1e-5,'Actual camera orientation');
 return p;
}


// These reproducible inspection sectors are NOT surveyed district boundaries.
// Reporting the surrounding 1.8 km survey as a complete village was misleading.
function sector(x,z){
 if(x< -115||x>185||z< -105||z>70)return 'outsideInspectionEnvelope';
 if(x>=100)return 'east';
 if(x< -30)return 'west';
 if(z< -30)return 'north';
 return 'core';
}
// Stable derived source IDs and actual instanced bounds; not a canopy/species survey.
async function vegetationInventory(page){
 const bytes=await fs.readFile(path.join(root,'web/data/civita-dbt.json')),data=JSON.parse(bytes);
 const sha256=crypto.createHash('sha256').update(bytes).digest('hex'),rows=[],buckets=new Map(),duplicates=new Map();
 const key=(x,z)=>Math.round(x*100)+','+Math.round(z*100);
 for(const [kind,points] of [['ALBERO',data.trees_measured||[]],['BOSCO-procedural',data.trees_scattered||[]]])for(const [row,p] of points.entries()){
  const [x,z,y]=p;assert.ok([x,z,y].every(Number.isFinite));
  const fingerprint=kind+':'+[x,z,y].join(','),ordinal=duplicates.get(fingerprint)||0;duplicates.set(fingerprint,ordinal+1);
  const id=kind+'-'+crypto.createHash('sha256').update(fingerprint+':'+ordinal).digest('hex').slice(0,20);
  const item={id,sourceKind:kind,sourceRow:row,sourcePosition:[x,y,z],sector:sector(x,z),confidence:kind==='ALBERO'?'mapped point; dimensions/species unmeasured':'procedural position; not a surveyed tree',species:null};
  rows.push(item);const k=key(x,z);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(item);
 }
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 const batches=await page.evaluate(()=>window.__civitaQAControl.vegetationGeometry());assert.equal(batches.length,3);
 const [trunk,main,side]=batches.map(b=>{
  const m=new Map(b.instances.map(i=>[i.index,i]));assert.equal(m.size,b.instances.length);
  for(const i of m.values())assert.ok([...i.center,...i.min,...i.max].every(Number.isFinite)&&i.min.every((v,k)=>v<=i.max[k]));
  return m;
 });
 assert.ok(trunk.size>0);assert.equal(main.size,trunk.size);assert.equal(side.size,trunk.size);
 const rendered=[],matched=new Set();
 for(const [index,t] of trunk){
  const c=main.get(index),s=side.get(index);assert.ok(c&&s);
  const [x,,z]=t.center;assert.ok(Math.hypot(x-c.center[0],z-c.center[2])<.005);
  const hits=[];
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const r of buckets.get((Math.round(x*100)+dx)+','+(Math.round(z*100)+dz))||[])if(Math.hypot(x-r.sourcePosition[0],z-r.sourcePosition[2])<.005)hits.push(r);
  assert.ok(hits.length>0,'rendered root has a source XY');for(const r of hits)matched.add(r.id);
  const min=t.min.map((v,k)=>Math.min(v,c.min[k],s.min[k])),max=t.max.map((v,k)=>Math.max(v,c.max[k],s.max[k]));
  rendered.push({index,sourceIds:hits.map(r=>r.id),sourceMatch:hits.length===1?'unique':'ambiguous XY',rootXZ:[x,z],localBounds:{min,max},renderedHeight:max[1]-min[1],crownWidthXZ:[Math.max(c.max[0],s.max[0])-Math.min(c.min[0],s.min[0]),Math.max(c.max[2],s.max[2])-Math.min(c.min[2],s.min[2])],trunk:t,mainCrown:c,sideCrown:s});
 }
 return {schema:1,sha256,source:data.source,coordinateSystem:'Civita local metres; conservative local-space AABBs',limitation:'IDs derived from source rows, not official feature IDs. Species, measured canopy dimensions, exact terrain contact and photo fidelity unverified.',sourceRows:rows,rendered,unmatchedSourceIds:rows.filter(r=>!matched.has(r.id)).map(r=>r.id)};
}

async function sourceCensus(){
 const bytes=await fs.readFile(path.join(root,'web/data/civita-dbt.json')),data=JSON.parse(bytes);
 const sectors=Object.fromEntries(['core','west','north','east','outsideInspectionEnvelope'].map(k=>[k,{sourceVolumes:0,measuredTrees:0,interpretiveScatteredTrees:0}]));
 for(const v of data.volumes){
  const x=v.ring.reduce((s,p)=>s+p[0],0)/v.ring.length,z=v.ring.reduce((s,p)=>s+p[1],0)/v.ring.length;
  sectors[sector(x,z)].sourceVolumes++;
 }
 for(const p of data.trees_measured||[])sectors[sector(p[0],p[1])].measuredTrees++;
 for(const p of data.trees_scattered||[])sectors[sector(p[0],p[1])].interpretiveScatteredTrees++;
 return {source:data.source,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),sectors,
  classification:'Volume ring vertex mean / tree source position. Inspection envelope X [-115,185], Z [-105,70] metres; east X>=100; west X<-30; remaining north Z<-30; remaining core. These are QA sectors, not legal/municipal boundaries.',
  limitation:'Source counts describe retained input, not visible buildings, geographic completeness, facade accuracy, or visual acceptance.'};
}

(async()=>{
 await fs.mkdir(dir,{recursive:true});
 // Fail before launching Chromium when an entrypoint and the navigation registry drift.
 try{
 const registry=await fs.readFile(path.join(root,'web/observer-ui.js'),'utf8');
 const groups=registry.slice(registry.indexOf('const SCENE_GROUPS='),registry.indexOf('const HINT_KEY='));
 const grouped=[...groups.matchAll(/ids:\[([^\]]+)\]/g)].flatMap(m=>[...m[1].matchAll(/"([^"]+)"/g)].map(x=>x[1]));
 for(const entry of ['index.html','web/index.html']){
  let html;try{html=await fs.readFile(path.join(root,entry),'utf8');}catch(e){if(entry==='index.html'&&e.code==='ENOENT')continue;throw e;}
  const actual=[...html.matchAll(/<button\b[^>]*data-view="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(actual).size,actual.length,entry+' duplicate view ID');
  assert.deepEqual([...actual].sort(),[...grouped].sort(),entry+' observer view parity');
 }
 }catch(e){
  await fs.writeFile(path.join(dir,'preflight-error.json'),JSON.stringify({phase:'navigation-parity',error:String(e),stack:e.stack},null,2));
  throw e;
 }


 const report={schema:2,profile:smoke?'smoke':'full',device,shard,startedAt:new Date().toISOString(),sourceCoverage:await sourceCensus(),sessions:[],failures:[]};
 if(!smoke&&device==='desktop'&&shard==='east'){
  // Fixture failures are regressions; network/source failures are optional evidence, not a runtime dependency.
  report.referenceFixtureCheck=require('./civita_mindearth_window.cjs').selfTest();
  report.referenceHoldoutFixtureCheck=require('./civita_reference_holdout.cjs').selfTest();
 }
 async function captureReferences(){
  // Optional source evidence is not a city runtime dependency.
  if(!smoke&&device==='desktop'&&shard==='east'){
   try{report.ageaReference=await require('./civita_agea_reference_probe.cjs').captureAgea(dir);}
   catch(e){report.ageaReference={status:'unavailable',error:String(e.message||e)};}
   // The north crop does not reach Giardino del Poeta. Obtain an independent bounded east crop, even when AGEA north succeeds.
   if(!report.mindearthEastReference){
    try{report.mindearthEastReference=await require('./civita_mindearth_window.cjs').captureMindEarth(dir,'east');}
    catch(e){report.mindearthEastReference={status:'unavailable',error:String(e.message||e)};}
   }
   if(report.ageaReference?.status!=='pixel-screened-candidate'){
    try{report.mindearthReference=await require('./civita_mindearth_window.cjs').captureMindEarth(dir);}
    catch(e){report.mindearthReference={status:'unavailable',error:String(e.message||e)};}
   }
  }
 }
 async function persist(){
  await fs.writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2));
  const cards=report.sessions.flatMap(s=>s.captures.map(c=>'<figure><a href="'+escapeHTML(c.file)+'"><img src="'+escapeHTML(c.file)+'" alt="'+escapeHTML(s.name+' '+c.label)+'" loading="lazy"></a><figcaption><strong>'+escapeHTML(s.name+' / '+c.label)+'</strong><br>Actual WebGL frame '+c.state.frame+'; '+c.state.triangles.toLocaleString('en-US')+' main-color-pass triangles; '+c.state.drawCalls+' main-color-pass draw calls (shadow passes excluded).<br>'+escapeHTML(c.captureMethod==='canvas-fallback'?'Canvas-only export after page screenshot timeout; UI not included.':c.captureMethod==='cdp-page-screenshot'?'Chromium full-viewport surface capture including UI (retry).':'Page screenshot including UI.')+' Paused after rendering for capture. This is visual evidence for review, not automatic fidelity approval.</figcaption></figure>')).join('');
  await fs.writeFile(path.join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><title>Civita actual rendered QA</title><style>body{font:16px system-ui;background:#1a2025;color:#eef0ed;margin:32px}a{color:#bee2df}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:24px}figure{margin:0;background:#263039;padding:12px}img{width:100%;height:auto}figcaption{padding:12px 2px;line-height:1.6}pre{white-space:pre-wrap}</style><h1>Civita actual rendered QA</h1><p>Checkout assets; real Chromium WebGL; no external requests or mocked geometry. Software-renderer timing is not a phone performance measurement.</p><p><a href="report.json">Full source, runtime, timing and interaction report</a></p><p>Profile: '+report.profile+'. Captures: '+report.sessions.reduce((n,s)=>n+s.captures.length,0)+'. Failures: '+report.failures.length+'.</p><main>'+cards+'</main><h2>Failures</h2><pre>'+escapeHTML(JSON.stringify(report.failures,null,2))+'</pre>');
 }
 // Capture once, independently of all screenshot/report persistence; failures remain recorded.
 await captureReferences();await persist();
 const launch={headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']};
 if(process.env.CIVITA_CHROMIUM_EXECUTABLE)launch.executablePath=process.env.CIVITA_CHROMIUM_EXECUTABLE;
 let browser;
 try{browser=await chromium.launch(launch);report.browserVersion=browser.version();}
 catch(e){report.failures.push({phase:'browser-launch',error:String(e)});await persist();throw e;}
 try{
  for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
   if(device!=='all'&&name!==device)continue;
   const session={name,viewport,captures:[],captureFailures:[],interactions:[],errors:[],missingAssets:[]};report.sessions.push(session);
   const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:name==='mobile',hasTouch:name==='mobile'}),page=await context.newPage();
   page.setDefaultTimeout(45000);
   page.on('pageerror',e=>session.errors.push(String(e.message)));
   page.on('console',m=>{if(/THREE.WebGLProgram|shader error|WebGL.*INVALID|WebGLRenderer.*Context Lost/i.test(m.text()))session.errors.push(m.text());});
   let injectArchitectureFailure=false;
   // MAYOR-301: actual checkout WebGL must recover after one transient failure.
   // Keep other shards as unmodified baseline; desktop east and mobile cover distinct assets.
   const surveyOutageTarget=!smoke?(name==='mobile'?'web/data/civita-dem-inner.u16':shard==='east'?'web/data/civita-dbt.json':null):null;
   const surveyOutage={target:surveyOutageTarget,attempts:0,injected:0,recovered:false,requests:[]};
   session.surveyOutage=surveyOutage;
   let surveyOutageArmed=Boolean(surveyOutageTarget);
   // Routing disables Chromium's HTTP cache; wire headers do not prove Request.cache.
   // Test-only marker at the actual same-origin fetch call boundary.
   if(surveyOutageTarget)await page.addInitScript(({target})=>{
    const fetchOriginal=window.fetch;
    window.fetch=function(input,init){
     const url=new URL(input instanceof Request?input.url:input,location.href);
     if(url.origin===location.origin&&url.pathname.endsWith('/'+target)&&['default','reload'].includes(init?.cache)){
      const headers=new Headers(init.headers??(input instanceof Request?input.headers:undefined));
      headers.set('x-civita-qa-fetch-cache',init.cache);
      return fetchOriginal.call(this,input,{...init,headers});
     }
     return fetchOriginal.call(this,input,init);
    };
   },{target:surveyOutageTarget});
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(!['GET','HEAD'].includes(route.request().method())||u.origin!==origin||!u.pathname.startsWith(prefix))return route.abort();
    let rel;try{rel=decodeURIComponent(u.pathname.slice(prefix.length));}catch{return route.abort();}
    if(!rel||rel.endsWith('/'))rel+='index.html';
    const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep))return route.abort();
    if(surveyOutageArmed&&rel===surveyOutageTarget){
     surveyOutage.attempts++;
     const headers=route.request().headers();
     const fetchCache=headers['x-civita-qa-fetch-cache']||null;
     const inject=fetchCache==='default'&&surveyOutage.injected===0;
     surveyOutage.requests.push({fetchCache,injected:inject,cacheControl:headers['cache-control']||'',pragma:headers.pragma||''});
     if(inject){surveyOutage.injected++;return route.fulfill({status:503,body:'CIVITA_TEST_TRANSIENT_SURVEY_OUTAGE'});}
    }
    if(injectArchitectureFailure&&rel==='web/data/civita-walks.json')return route.abort();
    let body;
    try{body=await fs.readFile(file);}
    catch(e){session.missingAssets.push(rel);return route.fulfill({status:404,body:'not found'});}
    // MAYOR-441: retain the real validated garden payload until the measured city and home are ready.
    if(!smoke&&!injectArchitectureFailure&&name==='desktop'&&shard==='west-recovery'&&rel==='web/civita-gardens.js'){
     const source=body.toString('utf8'),marker="onStatus({attempt,reason:'ready',retrying:false});return source;";
     if(source.split(marker).length!==2)throw Error('Garden defer injection marker drift');
     body=Buffer.from(source.replace(marker,`onStatus({attempt,reason:'ready',retrying:false});
       await new Promise((resolve,reject)=>{const started=performance.now(),timer=setInterval(()=>{
        const q=window.__civitaQA?.();
        if(q?.writerPlacementReady&&q.buildings>450&&q.paving?.pavingCells>0&&q.details?.trees>0){
         clearInterval(timer);window.__civitaDeferredGardenEvidence={buildings:q.buildings,trees:q.details.trees,pavingCells:q.paving.pavingCells,writerPlacementReady:q.writerPlacementReady,gardenStatus:q.gardenStatus,gardenSources:q.gardens?.gardenSources??0};resolve();
        }else if(performance.now()-started>120000){clearInterval(timer);reject(Error('Measured city blocked by deferred garden'));}
       },100);});return source;`));
    }
    if(injectArchitectureFailure&&rel==='web/civita-buildings.js'){
     const source=body.toString('utf8');
     // Match the exported declaration, not its evolving options list.
     const markers=source.match(/^export function buildCivitaBuildings\([^\r\n]*\)\s*\{/gm)||[];
     if(markers.length!==1){
      session.errors.push('Architecture failure injection: expected exactly one function declaration, got '+markers.length);
      return route.fulfill({status:500,body:'architecture injection failed'});
     }
     body=Buffer.from(source.replace(markers[0],markers[0]+"throw new Error('CIVITA_TEST_INJECTED_ARCHITECTURE_FAILURE');"));
    }
    return await route.fulfill({status:200,contentType:mime[path.extname(file)]||'application/octet-stream',body});
   });
   const state=()=>page.evaluate(()=>window.__civitaQA());
   const viewportState=()=>page.evaluate(()=>{
    const scene=document.querySelector('.scene'),stage=document.querySelector('#stage'),canvas=stage?.querySelector('canvas');
    const rect=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
    return {width:innerWidth,height:innerHeight,documentScrollWidth:document.documentElement.scrollWidth,windowScrollX:scrollX,windowScrollY:scrollY,sceneScrollLeft:scene?.scrollLeft??null,sceneScrollTop:scene?.scrollTop??null,sceneRect:rect(scene),stageRect:rect(stage),canvasRect:rect(canvas)};
   });
   async function attempt(phase,work){
    try{return await work();}
    catch(e){
     report.failures.push({name,phase,error:String(e),state:await state().catch(()=>null),layout:await viewportState().catch(()=>null)});
     console.error('CIVITA-QA-FAIL',JSON.stringify({name,phase,error:String(e)}));await persist();
     if(page.isClosed())throw e;
     return null;
    }
   }
   function assertViewport(layout){
    assert.ok(Math.abs(layout.sceneScrollLeft)<1&&Math.abs(layout.sceneScrollTop)<1,'Outer scene must not scroll toward its hidden sheet');
    for(const key of ['stageRect','canvasRect']){
     const r=layout[key];assert.ok(r&&Math.abs(r.x)<2&&Math.abs(r.y)<2&&Math.abs(r.width-layout.width)<2&&Math.abs(r.height-layout.height)<2,key+' must fill the viewport without black bands or clipping');
    }
   }
   const captureSession=require('./civita_capture_order.cjs').createCaptureSession();
   async function capture(label){
    // Stop only the scheduler. All pixels still come from the real app renderer.
    await page.evaluate(async()=>{await window.__civitaQAControl.pause();});
    try{
     let q=await state();assert.equal(q.paused,true,'Capture must park the actual render loop');
     assert.ok(q.frame>1&&q.triangles>1000,'The real city must have rendered');
     let arcangeliVisibility=null;
     if(label==='arcangeli'){
      arcangeliVisibility=await page.evaluate(()=>window.__civitaQAControl.arcangeliVisibility());
      session.interactions.push({type:'arcangeli-frontal-visibility',visibility:arcangeliVisibility});
      console.log('CIVITA-ARCANGELI-FRONTAL-VISIBILITY',JSON.stringify({device:name,visibility:arcangeliVisibility}));
     }

     let pavingVisibility=null,gateSurfaceHits=null;
     if(label==='piazza'){
      pavingVisibility=await page.evaluate(()=>window.__civitaQAControl.pavingVisibility());
      assert.ok(pavingVisibility&&pavingVisibility.meshRestored,'Actual plaza paving visibility diagnostic restored the real scene');
      assert.equal(pavingVisibility.pixels,5760);
      assert.ok(Number.isFinite(pavingVisibility.meanAbsoluteRgbDelta)&&pavingVisibility.changed>=0&&pavingVisibility.changed<=5760);
      q=await state();
      console.log('CIVITA-PAVING-VISIBILITY',JSON.stringify({device:name,...pavingVisibility}));
     }
     const firstProjection=assertCaptureProjection(q);
     const layout=await viewportState();
     session.captureAttempt={label,state:q,layout};await persist();
     let file=name+'-'+label+'.png',captureMethod='page-screenshot',fullPageScreenshotError=null;
     const validatePNG=png=>{
      assert.ok(png.length>10000&&png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'Full UI capture produced a nontrivial PNG');
      assert.equal(png.readUInt32BE(16),viewport.width);assert.equal(png.readUInt32BE(20),viewport.height);return png;
     };
     const shot=await captureSession({
      'page-screenshot':async()=>validatePNG(await page.screenshot({timeout:['cellar','building','overview','groundfloor'].includes(label)?90000:60000,animations:'disabled',caret:'hide'})),
      'cdp-page-screenshot':async()=>{
       let cdp,timer;
       try{
        cdp=await context.newCDPSession(page);
        const image=await Promise.race([
         cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false}),
         new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('CDP full-page capture timed out')),75000);})
        ]);
        return validatePNG(Buffer.from(image.data,'base64'));
       }finally{clearTimeout(timer);if(cdp)await cdp.detach().catch(()=>{});}
      }
     },()=>page.evaluate(()=>window.__civitaQAControl.pause()));
     fullPageScreenshotError=shot.failures.length?shot.failures.map(f=>f.method+': '+f.error).join(' | '):null;
     if(shot.method){
      captureMethod=shot.method;await fs.writeFile(path.join(dir,file),shot.png);q=await state();
      if(shot.failures.length)console.log('CIVITA-CAPTURE-FULL-UI-RECOVERED',JSON.stringify({name,label,captureMethod,failures:shot.failures}));
     }else{
      captureMethod='canvas-fallback';file=name+'-'+label+'-canvas.png';
      const failure={name,view:label,phase:'full-page-screenshot',error:fullPageScreenshotError};
      report.failures.push(failure);session.captureFailures.push(failure);await persist();
      const url=await page.evaluate(()=>{window.__civitaQAControl.pause();return document.querySelector('#stage canvas').toDataURL('image/png');});
      assert.ok(url.startsWith('data:image/png;base64,'),'Real canvas PNG export');
      await fs.writeFile(path.join(dir,file),Buffer.from(url.slice(url.indexOf(',')+1),'base64'));q=await state();
     }
     if(label==='cellar'){
      assert.ok(Math.abs(q.camera[1]-q.target[1])<.25,'Cellar camera must not aim predominantly at the ceiling');
      assert.ok(distance(q.camera,q.target)>3.2&&distance(q.camera,q.target)<3.8,'Cellar camera frames the existing arch with room around the jambs');
     }
     if(name==='mobile' && label==='piazza') assert.ok(distance(q.target,[10.44,3.4,-7.575])<.1,'Portrait piazza must target the combined church frontage');
     if(label==='gate'){
       gateSurfaceHits=await page.evaluate(()=>window.__civitaQAControl.gateSurfaceHits());
       assert.ok(gateSurfaceHits?.view==='gate'&&gateSurfaceHits.testedMeshes.length>0&&gateSurfaceHits.hits.length===20,'Gate must report actual selected-mesh screen rays');
       assert.ok(gateSurfaceHits.hits.every(h=>h.point===null||h.point.length===3&&h.point.every(Number.isFinite)),'Gate hit coordinates must be finite');
       console.log('CIVITA-GATE-SURFACE-HITS',JSON.stringify({device:name,...gateSurfaceHits}));
     }
     assert.deepEqual(assertCaptureProjection(q),firstProjection,'Projection remains identical during capture/retry');
     session.captures.push({label,file,state:q,layout,captureMethod,fullPageScreenshotError,pavingVisibility,gateSurfaceHits});delete session.captureAttempt;await persist();
     console.log('CIVITA-CAPTURE',JSON.stringify({device:name,view:label,captureMethod,triangles:q.triangles,drawCalls:q.drawCalls,frames:q.frames}));
     assertViewport(layout);
     // Retain the actual failed frame and ray evidence before enforcing the unchanged gate.
     if(label==='arcangeli'){
      assert.ok(arcangeliVisibility?.view==='arcangeli'&&arcangeliVisibility.identityVerified===false);
      assert.equal(arcangeliVisibility.rows.length,4);
      assert.ok(arcangeliVisibility.rows.every(r=>r.inside&&r.visible&&r.ndc.every(Number.isFinite)),'all four actual candidate panes must be framed and unoccluded by building walls');
      assert.ok(['civita-flag-poles','civita-flags'].every(name=>arcangeliVisibility.foregroundFixtures.some(f=>f.name===name&&f.count>0)),'actual flag fixtures must be installed for foreground QA');
      assert.ok(arcangeliVisibility.rows.every(r=>r.foregroundSamples.length===9&&r.foregroundClear),'all 36 sampled pane points must clear installed static foreground fixtures');
     }
     if(['cellar','building','overview','groundfloor'].includes(q.view))assert.ok(q.furnishing.ivyHomeCutHidden>0,'Home exterior ivy must clear the room cutaway');
     else assert.equal(q.furnishing.ivyHomeCutHidden,0,'Exterior views and tours restore all home ivy');
     return q;
    }finally{await page.evaluate(async()=>{await window.__civitaQAControl.resume();});}
   }
   async function selectView(view){
    if(!await page.locator('#places').isVisible())await page.locator('#open-places').click();
    const button=page.locator('[data-view="'+view+'"]');
    // Keep a real pointer click and the original post-click state assertion.
    try{await button.click();}
    catch(e){
     if(!/Timeout/i.test(String(e)))throw e;
     const q=await state();
     if(q.view!==view)await button.click({timeout:90000});
     session.interactions.push({type:'view-click-timeout-recovery',view,alreadySelected:q.view===view});
     await persist();
    }
    await page.waitForFunction(v=>{const q=window.__civitaQA();return q.view===v&&!q.moving;},view,{timeout:90000});
   }
   async function tourCheck(index,id,withImage=false){
    if(!await page.locator('#places').isVisible())await page.locator('#open-places').click();
    const buttons=page.locator('#city-tour-buttons button');assert.equal(await buttons.count(),4,'Four public street tours');
    await buttons.nth(index).click();
    await page.waitForFunction(t=>{const q=window.__civitaQA();return q.tour?.active&&q.tour.id===t&&q.tour.progress>0;},id,{timeout:45000});
    const start=await state();
    await page.waitForFunction(s=>{const q=window.__civitaQA();return q.tour?.active&&q.tour.progress>s.progress+.002&&Math.hypot(...q.camera.map((v,i)=>v-s.camera[i]))>.2;},{progress:start.tour.progress,camera:start.camera},{timeout:60000});
    const moved=await state();
    // MAYOR-294: verify the actual active browser view, not just a route counter.
    const delta=moved.target.map((v,i)=>v-moved.camera[i]),horizontal=Math.hypot(delta[0],delta[2]);
    assert.ok(Math.abs(horizontal-4)<1e-4,'Tour look target remains 4 m ahead in plan');
    assert.ok(Math.abs(delta[1])<=1.8001,'Tour pitch remains bounded on terrain grade');

    const assertExactTourPose=q=>{
     const p=q.tour?.pose,offset=q.tour?.streetY;
     assert.ok(p&&Number.isFinite(offset),'Active tour supplies its scene-space pose');
     const eye=[p.x,p.y+offset,p.z],target=[p.lookX,p.lookY+offset,p.lookZ];
     assert.ok(distance(q.camera,eye)<.01,'Actual eye retains route position and elevation');
     assert.ok(distance(q.target,target)<.01,'Actual target retains route heading and grade');
    };
    assertExactTourPose(moved);
    if(withImage){
     // Reproducible physical position, not an arbitrary animation frame.
     for(const d of [1,12,30]){
     assert.equal(await page.evaluate(d=>window.__civitaQAControl.seekTourDistance(d),d),true);
     const q=await capture('tour-'+id+'-'+d+'m');
     assert.ok(Math.abs(q.tour.distance-d)<1e-7,'Fixed street-tour distance');
     assertExactTourPose(q);
     const p=q.tour.pose;
     assert.ok(Math.abs(q.target[1]-q.camera[1]-4*p.aimGrade)<.01,'Rendered camera follows bounded grade aim');
     assert.ok(Math.abs(p.aimGrade)<=.45,'Avoid ceiling-directed pitch');
     }
    }
    await page.locator('#stop-city-tour').click();
    await page.waitForFunction(()=>!window.__civitaQA().tour.active);
    assert.equal(await page.locator('#stop-city-tour').isVisible(),false,'Stop control hides after tour');
    session.interactions.push({type:'tour-start-move-stop',id,startProgress:start.tour.progress,endProgress:moved.tour.progress,cameraDistance:distance(start.camera,moved.camera)});await persist();
   }
   try{
    const started=Date.now();await page.goto(origin+prefix+'?day=1&cityqa=1',{waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>window.__civitaQA?.().ready&&window.__civitaQA().frame>1&&!window.__civitaQA().moving,{},{timeout:180000});
    session.readyAfterMs=Date.now()-started;
    await page.waitForFunction(()=>window.__civitaQA?.().gardenStatus==='ready',{},{timeout:150000});
    if(!smoke&&name==='desktop'&&shard==='west-recovery'){
     const evidence=await page.evaluate(()=>window.__civitaDeferredGardenEvidence);
     assert.ok(evidence?.writerPlacementReady&&evidence.buildings>450&&evidence.trees>0&&evidence.pavingCells>0,'Actual city and home must be ready before delayed garden is admitted');
     assert.equal(evidence.gardenSources,0);assert.equal(evidence.gardenStatus,'loading');
     session.interactions.push({type:'independent-garden-admission',...evidence});
     console.log('CIVITA-INDEPENDENT-GARDEN-ACTUAL',JSON.stringify(evidence));
    }
    assert.equal(await page.evaluate(()=>typeof window.__civitaQAControl?.pause==='function'&&typeof window.__civitaQAControl?.resume==='function'),true,'Opt-in real-render capture controls');
    await page.waitForFunction(()=>['ready','empty','error','texture-error','no-image','no-sampler'].includes(window.__civitaQA?.().outerWoodland?.status),{},{timeout:90000});
    await page.waitForFunction(()=>['ready','empty','error','texture-error','no-image','no-sampler','missing-routes'].includes(window.__civitaQA?.().slopeWoodland?.status),{},{timeout:90000});
    await page.waitForFunction(()=>['ready','empty','error','texture-error','no-image','no-sampler','missing-routes','budget','missing-source'].includes(window.__civitaQA?.().woodlandCover?.status),{},{timeout:90000});
    await page.waitForFunction(()=>!!window.__civitaQA?.().courtRootCover?.diagnostics,{},{timeout:90000});
    await page.waitForFunction(()=>['ready','blocked'].includes(window.__civitaQA?.().aerialCourt?.eastGroundState),{},{timeout:90000});
    await page.waitForFunction(()=>['ready','empty','error','texture-error','no-sampler'].includes(window.__civitaQA?.().woodlandLedge?.status),{},{timeout:90000});
    const initial=await state();
    const arcangeli=initial.facadeRecesses?.arcangeli;
    console.log('CIVITA-ARCANGELI-INSTALLED',JSON.stringify({device:name,...arcangeli}));
    assert.ok(arcangeli&&arcangeli.sourceVolume==='VT334_0000036776-301');
    assert.equal(arcangeli.identityVerified,false);
    assert.equal(arcangeli.interpretive,true);
    assert.equal(arcangeli.planned,4);assert.equal(arcangeli.installed,4);assert.equal(arcangeli.invalid,0);
    assert.equal(new Set(arcangeli.rows.map(o=>o.index)).size,4);
    assert.deepEqual(arcangeli.rows.map(o=>o.axis+':'+o.tier).sort(),['1:ground','1:principal','2:ground','2:principal']);
    assert.ok(arcangeli.rows.every(o=>o.valid&&o.recessDepth===.22&&o.centerError<.0001&&o.sizeError<.0001));
    const ledge=initial.woodlandLedge;
    console.log('CIVITA-WOODLAND-LEDGE-MESH-ACTUAL',JSON.stringify({device:name,...ledge}));
    assert.equal(ledge.status,'ready');
    assert.ok(ledge.diagnostics?.visited>0,'Actual fine source extent must be examined');
    assert.equal(ledge.diagnostics.visited,['core','source','root','existing','obstacle','samples','relief','qualified'].reduce((n,k)=>n+ledge.diagnostics[k],0),'Fine search stage accounting');
    assert.ok(Number.isSafeInteger(ledge.installed)&&ledge.installed>0&&ledge.installed<=96,'No-op or unsupported new woodland candidate must not release');
    assert.ok(ledge.basePatches>=39,'Keep previously installed woodland meshes');
    assert.equal(ledge.triangles,ledge.installed*160,'Count actual separate fine mesh geometry');
    assert.equal(ledge.visibleTriangles,ledge.triangles,'New meshes must be visible');
    assert.equal(ledge.inventory.length,ledge.installed,'One evidence row per installed fine patch');
    assert.equal(new Set(ledge.inventory.map(p=>p.id)).size,ledge.installed);
    assert.equal(ledge.inventory.reduce((n,p)=>n+p.triangles,0),ledge.triangles);
    for(const p of ledge.inventory){
     assert.equal(p.species,null);assert.ok(p.source.includes('DBGT 2014'));
     assert.ok([...p.positionXZ,p.groundY,...p.localBounds.min,...p.localBounds.max,...p.widthXZ,p.height,...p.terrainDelta].every(Number.isFinite));
     assert.ok(p.localBounds.min.every((v,k)=>v<=p.localBounds.max[k]));
     assert.ok(p.widthXZ.every(v=>v>0&&v<=2*p.radius+1e-3));
     assert.equal(p.unsupportedVertices,0,'Float32 installed vertices retain source support');
     assert.ok(p.minSourceWeight>=.85);
     assert.ok(p.terrainDelta[0]<=0&&p.terrainDelta[1]>0,'Geometry straddles modeled surface');
    }
    console.log('CIVITA-FINE-PATCH-INVENTORY-OK',JSON.stringify({count:ledge.inventory.length,triangles:ledge.triangles}));

    // MAYOR-400: gate the final installed network, not just the detour planner's output.
    const rootRoute=await page.evaluate(()=>window.__civitaQAControl.measuredRootRouteClearance());
    console.log('CIVITA-INSTALLED-ROOT-ROUTE',JSON.stringify({device:name,...rootRoute}));
    assert.equal(rootRoute.status,'measured');
    assert.equal(rootRoute.planner?.status,'derived-detour');
    assert.deepEqual(rootRoute.planner.changedIndices,[11,37,86,172,258,261,262,271]);
    assert.equal(rootRoute.matches,1);assert.equal(rootRoute.invalid,0);
    assert.ok(rootRoute.segments>0&&rootRoute.planner.changedIndices.every(i=>rootRoute.routes.includes(i)));
    assert.ok(rootRoute.minCentre>=.9&&rootRoute.minSwept>=-1e-6,'Final installed path swept envelope must clear actual modeled trunk');

    const regional=initial.details?.regionalRetaining;assert.ok(regional&&regional.accepted===79&&Math.abs(regional.lengthM-962.8558147466142)<.01,'source-supported regional retaining walls must be installed');assert.ok(regional.renderedSpans>0&&Math.abs(regional.renderedLengthM-regional.lengthM)<.01);assert.equal(regional.sourceIndices.length,regional.accepted);assert.equal(regional.considered,regional.accepted+regional.invalid+regional.ground+regional.protected+regional.buried);console.log('CIVITA-REGIONAL-WALLS-ACTUAL',JSON.stringify(regional));
    // MAYOR-410: independently census installed full-source and recovered spans.
    const partials=[regional,initial.details?.regionalBoundary];
    for(const entry of partials){
      const p=entry?.partial;assert.ok(p&&Array.isArray(p.runs));
      assert.equal(p.runs.every(r=>!entry.sourceIndices.includes(r.sourceIndex)),true,'no duplicate full source line');
      assert.ok(p.runs.every(r=>r.firstSegment<=r.lastSegment&&r.lengthM>=2));
      assert.ok(Math.abs(p.runs.reduce((s,r)=>s+r.lengthM,0)-p.sourceLengthM)<.01);
      assert.ok(Math.abs(p.renderedLengthM-p.sourceLengthM)<.01);
      assert.ok(p.sourceLengthM>0&&p.renderedSpans>0,'require nonzero recovered geometry in actual scene');
    }
    console.log('CIVITA-REGIONAL-WALL-PARTIAL-ACTUAL',JSON.stringify(partials.map(p=>p.partial)));
    const aerial=initial.aerialCourt;console.log('CIVITA-AERIAL-COURT-ACTUAL',JSON.stringify(aerial));
    assert.equal(aerial.eastGroundState,'ready','East cover must resolve against existing rendered vegetation');assert.ok(aerial.eastOccupancy?.meshes>0);assert.ok(aerial.slopeSupport?.occupancyAvailable);assert.equal(aerial.slopeSupport.groundRelative,aerial.slopeSupport.accepted);assert.equal(aerial.slopeSupport.groundRelative,(aerial.byRegion['E-01']||0)+(aerial.byRegion['E-02']||0));assert.ok(aerial.areaM2>=375,'Previously accepted flat cells must remain');
    assert.equal(aerial?.reason,'candidate','Aerial court cover must build in actual WebGL');assert.ok(aerial.areaM2>0&&aerial.areaM2<=600);assert.equal(aerial.meshPresent,true);assert.equal(aerial.triangles,aerial.areaM2*8);assert.equal(Object.values(aerial.byRegion).reduce((a,b)=>a+b,0),aerial.areaM2);
    const courtInfill=aerial.halfInfill,installed=aerial.halfMesh;
    assert.ok(courtInfill&&Number.isFinite(courtInfill.areaM2)&&courtInfill.areaM2>=67.5,'Retain published court infill');
    assert.equal(courtInfill.triangles,courtInfill.areaM2*32);
    assert.equal(Object.values(courtInfill.byRegion).reduce((n,c)=>n+c,0),courtInfill.areaM2*4);
    assert.ok(installed?.present&&installed.visible,'Infill must exist as visible scene mesh');
    assert.equal(installed.triangles,courtInfill.triangles);
    assert.ok(Math.abs(installed.areaM2-courtInfill.areaM2)<1e-5,'Measure actual horizontal mesh area, not just planner metadata');
    console.log('CIVITA-COURT-INFILL-MESH-ACTUAL',JSON.stringify({device:name,planned:courtInfill,installed}));
    const {assertEastCoverRuntime}=require('./civita_east_cover_runtime_gate.cjs');
    console.log('CIVITA-EAST-COVER-RETENTION-ACTUAL',JSON.stringify(assertEastCoverRuntime(aerial)));
    assert.ok(aerial.rejected&&aerial.rejectedByRegion,'actual district rejection telemetry must reach QA');for(const key of Object.keys(aerial.rejected))assert.equal(Object.values(aerial.rejectedByRegion).reduce((sum,r)=>sum+r[key],0),aerial.rejected[key]);assert.ok(aerial.relief&&aerial.relief.raisedCells>0&&aerial.relief.raisedCells<=aerial.areaM2,'source-screened relief must build in actual scene');assert.ok(aerial.relief.maxLiftM>0&&aerial.relief.maxLiftM<=.42);
    const court=initial.courtRootCover,d=court.diagnostics;console.log('CIVITA-COURT-ROOT-ACTUAL',JSON.stringify(court));
    assert.ok(['ready','empty'].includes(court.status),'Court groundcover must resolve explicitly');assert.equal(d.areaM2,d.cells);assert.equal(court.triangles,d.cells*8);assert.equal(court.meshPresent,d.cells>0);assert.equal(d.admission.considered,d.cells+Object.values(d.admission.rejected).reduce((a,b)=>a+b,0));assert.equal(Object.values(d.admission.byRoot).reduce((a,b)=>a+b.accepted,0),d.cells);
    const cover=initial.woodlandCover;console.log('CIVITA-CONTINUOUS-WOODLAND-ACTUAL',JSON.stringify(cover));assert.equal(cover.status,'ready','actual source-supported cover must be nonempty');assert.ok(cover.cells>0&&cover.cells<=20000);assert.equal(cover.areaM2,cover.cells*4);const refinement=cover.diagnostics.interiorRefinement;assert.ok(refinement&&Number.isSafeInteger(refinement.refined)&&refinement.refined>0&&refinement.refined<=8000,'nonzero source-screened interior geometry required');assert.equal(cover.triangles,cover.cells*8+2*refinement.refined);assert.equal(refinement.checked,refinement.refined+Object.values(refinement.rejected).reduce((a,b)=>a+b,0));assert.equal(Object.values(refinement.bySector).reduce((a,b)=>a+b,0),refinement.refined);assert.ok(Object.values(refinement.bySector).every(n=>Number.isSafeInteger(n)&&n>0&&n<=2000));assert.ok(refinement.refinedAreaM2>0&&refinement.refinedAreaM2<=cover.areaM2&&refinement.maxCorrectionM>=.035&&refinement.maxCorrectionM<=.35);assert.ok(cover.cells>=8480,'retain released source coverage');console.log('CIVITA-WOODLAND-INTERIOR-REFINEMENT-ACTUAL',JSON.stringify(refinement));assert.equal(Object.values(cover.bySector).reduce((a,b)=>a+b,0),cover.areaM2);
    const infill=cover.diagnostics.boundaryInfill;console.log('CIVITA-WOODLAND-BOUNDARY-INFILL-ACTUAL',JSON.stringify(infill));assert.ok(infill&&Number.isSafeInteger(infill.cells)&&infill.cells>0&&infill.cells<=10000,'Candidate must create nonzero source-gated coverage');assert.equal(infill.areaM2,infill.cells);assert.equal(infill.triangles,infill.cells*8);assert.equal(infill.rendered,true);assert.equal(Object.values(infill.bySector).reduce((a,b)=>a+b,0),infill.areaM2);const gaps=infill.gapFill;assert.ok(gaps&&Number.isSafeInteger(gaps.baselineCells)&&gaps.baselineCells>=2389);assert.ok(Number.isSafeInteger(gaps.addedCells)&&gaps.addedCells>0&&gaps.addedCells<=gaps.candidates&&gaps.candidates<=2400,'actual source-supported gap geometry required');assert.equal(gaps.addedAreaM2,gaps.addedCells);assert.ok(Number.isSafeInteger(gaps.firstAccepted)&&gaps.firstAccepted>=93&&gaps.firstAccepted<=gaps.firstCandidates&&gaps.firstCandidates<=1200,'retain the released gap geometry');assert.ok(Number.isSafeInteger(gaps.districtAccepted)&&gaps.districtAccepted>=0&&gaps.districtAccepted<=gaps.districtCandidates&&gaps.districtCandidates<=1200);assert.equal(gaps.firstAccepted+gaps.districtAccepted,gaps.addedCells);assert.equal(gaps.firstCandidates+gaps.districtCandidates,gaps.candidates);assert.equal(infill.cells,gaps.baselineCells+gaps.addedCells);assert.equal(Object.values(gaps.bySector).reduce((a,b)=>a+b,0),gaps.addedAreaM2);console.log('CIVITA-WOODLAND-GAP-FILL-ACTUAL',JSON.stringify(gaps));
    const rr=cover.diagnostics;assert.ok(Number.isSafeInteger(rr.residualCells)&&rr.residualCells>=0);assert.equal(rr.residualM2,rr.residualCells*4);assert.equal(Object.values(rr.residualBySector).reduce((a,b)=>a+b,0),rr.residualM2);assert.equal(rr.residualConsidered,rr.residualCells+rr.residualSourceRejected+rr.residualStructureRejected+rr.residualRouteRejected+rr.residualRootRejected+rr.residualHeightRejected+rr.residualSlopeRejected);assert.ok(cover.areaM2-rr.residualM2>=23676,'retain previous inner coverage');console.log('CIVITA-INNER-RESIDUAL-ACTUAL',JSON.stringify({areaM2:rr.residualM2,bySector:rr.residualBySector,considered:rr.residualConsidered}));
    const slope=initial.slopeWoodland;console.log('CIVITA-LOWER-SLOPE-ACTUAL',JSON.stringify(slope));assert.equal(slope.status,'ready','A zero-patch candidate does not qualify as a visual improvement');assert.ok(slope.patches>0&&slope.patches<=800);assert.ok(slope.diagnostics.primaryAccepted>0&&slope.diagnostics.primaryAccepted<=360);assert.ok(slope.diagnostics.infillAccepted>=0&&slope.diagnostics.infillAccepted<=120);assert.equal(slope.patches,slope.diagnostics.primaryAccepted+slope.diagnostics.infillAccepted+slope.diagnostics.southExtensionAccepted+slope.diagnostics.coreGapAccepted);assert.ok(Number.isFinite(slope.diagnostics?.coverageEnvelopeM2)&&slope.diagnostics.coverageEnvelopeM2>0);assert.equal(Object.values(slope.diagnostics.coverageBySector).reduce((s,v)=>s+v.patches,0),slope.patches);assert.equal(slope.lobes,slope.patches*3);assert.equal(slope.diagnostics.detailedPatches+slope.diagnostics.retainedPatches,slope.patches);assert.equal(slope.triangles,slope.diagnostics.detailedPatches*240+slope.diagnostics.retainedPatches*60);assert.equal(slope.triangles,slope.declaredTriangles);assert.ok(slope.patches>=593,'retain previously admitted slope envelopes');assert.equal(slope.diagnostics?.accepted,slope.patches);assert.ok(slope.diagnostics.registeredRouteSegments>0,'Slope cover must use registered routes');assert.ok(Number.isInteger(slope.diagnostics.southExtensionAccepted)&&slope.diagnostics.southExtensionAccepted>=0&&slope.diagnostics.southExtensionAccepted<=160);assert.ok(Number.isFinite(slope.diagnostics.southExtensionEnvelopeM2));assert.ok(Number.isInteger(slope.diagnostics.coreGapAccepted)&&slope.diagnostics.coreGapAccepted>=0&&slope.diagnostics.coreGapAccepted<=160);assert.ok(Number.isFinite(slope.diagnostics.coreGapEnvelopeM2));assert.equal(Object.values(slope.diagnostics.byRadius).reduce((a,b)=>a+b,0),slope.patches);const under=initial.woodlandUnderstory;if(under.status==='ready'){assert.ok(under.census&&under.census.meshes>0);assert.equal(under.triangles,under.declaredTriangles);assert.equal(under.census.detailedTriangles/80+under.census.instancedLobes,under.patches*2);assert.equal(under.census.retainedTriangles,under.census.instancedLobes*20);}
    const outer=initial.outerWoodland;
    assert.ok(['ready','empty'].includes(outer.status),'Outer woodland source must resolve without runtime failure');
    assert.ok(outer.patches>=0&&outer.patches<=480);
    assert.equal(outer.lobes,outer.patches*3);
    assert.ok(outer.diagnostics&&outer.diagnostics.planned===outer.diagnostics.accepted+outer.diagnostics.rejected);
    assert.equal(outer.diagnostics.accepted,outer.patches);
    assert.equal(outer.diagnostics.refinedPatches+outer.diagnostics.coarsePatches,outer.patches);
    assert.equal(outer.triangles,outer.diagnostics.refinedPatches*240+outer.diagnostics.coarsePatches*60);
    assert.ok(outer.diagnostics.registeredRouteSegments>0,'Outer cover must use registered routes');
    assert.equal(outer.diagnostics.smoothLobes,outer.lobes);
    assert.equal(outer.diagnostics.apronRouteIndexBuilds,2,'Eight outer regions share two clearance indices');
    const relief=outer.diagnostics.apronRelief;
    assert.deepEqual(Object.keys(relief).sort(),['north','east','south','northEast','northWest','southEast','southWest','west'].sort());
    for(const [sector,r] of Object.entries(relief)){
      const cells=outer.diagnostics.corridors[sector]?.cells??outer.diagnostics[sector+'ApronCells'];
      const area=outer.diagnostics.corridors[sector]?.areaM2??outer.diagnostics[sector+'ApronM2'];
      assert.equal(r.refinedCells+r.fallbackCells,cells);
      assert.ok(r.refinedAreaM2>=0&&r.refinedAreaM2<=area);
      assert.ok(r.triangles>=8*cells&&r.triangles<=32*cells);
      assert.equal(r.drapeUvVertices,r.triangles*3,'Apron UV coverage must match every rendered vertex');
      assert.equal(r.drapeRegistered,cells>0,'Occupied aprons must use the existing registered terrain drape');
      assert.equal(r.terrainMaterialShared,cells>0,'Occupied aprons must share the actual terrain shader material');
    }
    require('./civita_residual_apron_runtime.cjs')(outer);
    console.log('CIVITA-APRON-RELIEF-ACTUAL',JSON.stringify(relief));
    assert.deepEqual(Object.keys(outer.diagnostics.corridors).sort(),['northEast','northWest','southEast','southWest','west']);
    for(const d of Object.values(outer.diagnostics.corridors)){assert.equal(d.cells,d.coarseCells+d.fineCells);assert.equal(d.areaM2,d.coarseCells*100+d.fineCells*25);}
    for(const sector of ['north','east','south']){const d=outer.diagnostics;assert.equal(d[sector+'ApronCells'],d[sector+'ApronCoarseCells']+d[sector+'ApronFineCells']);assert.equal(d[sector+'ApronM2'],100*d[sector+'ApronCoarseCells']+25*d[sector+'ApronFineCells']);}
    console.log('CIVITA-OUTER-WOODLAND-ACTUAL',JSON.stringify(outer));
    assert.ok(initial.paving.sanDonatoGravelCells>0,'San Donato must install source-bounded gravel finish');
    assert.equal(initial.buildingStatus,'ready');assert.equal(initial.publicRealmStatus,'ready');assert.equal(initial.detailStatus,'ready');
    assert.equal(initial.writerPlacementReady,true,'Initial town waits for the placed writer home and its source-volume rebuild');
    assert.equal(initial.lighting.pointLights,0,'Outdoor town must not retain room point lights');assert.equal(initial.lighting.roomLightsFollowHome,true,'Room lights follow the placed writer home');
    assert.equal(initial.gardenStatus,'ready');assert.equal(initial.gardens.gardenSources,1);const terrainEvidence=initial.gardens.terrainEvidence;assert.ok(terrainEvidence&&terrainEvidence.triangles>0&&!terrainEvidence.error,'Actual installed garden terrain evidence');assert.ok(Math.abs(terrainEvidence.coveredAreaM2-terrainEvidence.outlineAreaM2)<0.001,'Garden footprint covered by terrain');assert.ok(Number.isFinite(terrainEvidence.reliefM));console.log('CIVITA-GARDEN-TERRAIN-EVIDENCE-ACTUAL',JSON.stringify(terrainEvidence));const gardenScreen=initial.gardens.coverScreen;assert.ok(['proxy-screened','unavailable'].includes(gardenScreen?.status));assert.ok(['excludedPlants','excludedInfill','excludedTufts','excludedMedium'].every(k=>Number.isSafeInteger(gardenScreen[k])&&gardenScreen[k]>=0));assert.ok(gardenScreen.excludedMedium<=gardenScreen.excludedPlants);assert.ok(initial.gardens.mediumHeightPlants+gardenScreen.excludedMedium>=8&&initial.gardens.mediumHeightPlants+gardenScreen.excludedMedium<=16,'Mapped garden preserves baseline candidates; source screen may only suppress interpretive roots');console.log('CIVITA-GARDEN-COVER-SCREEN',JSON.stringify(gardenScreen));assert.ok(initial.facadeRecesses.volumes>0,'Source-volume facade recesses are installed');
    assert.ok(initial.buildings>0);assert.ok(initial.paving.pavingM2>1000);assert.ok(initial.paving.venuePlaques>0);assert.equal(initial.previewHour,12);
    // MAYOR-382: real runtime census of the released mapped bands, not a fidelity or access claim.
    const districts=initial.paving.districtServiceDistricts;
    assert.ok(Array.isArray(districts)&&districts.length===4,'Four mapped district surfaces must load');
    assert.deepEqual(districts.map(d=>d.id),['southwest','northwest','centre','northeast']);
    assert.ok(districts.every(d=>Number.isInteger(d.cells)&&d.cells>0&&d.areaM2===d.cells*.25&&d.sources.length>0&&d.connectedToPaving<=d.components));
    assert.equal(districts.reduce((n,d)=>n+d.cells,0),initial.paving.districtServiceCells);
    assert.equal(initial.paving.districtServiceM2,initial.paving.districtServiceCells*.25);
    // MAYOR-391: distinguish installed extension from the pre-existing district surfaces.
    assert.ok(Number.isSafeInteger(initial.paving.districtServiceExtraCells)&&initial.paving.districtServiceExtraCells>0,'Published source extension must be nonempty in the real scene');
    assert.equal(initial.paving.districtServiceExtraM2,initial.paving.districtServiceExtraCells*.25);
    assert.ok(districts.every(d=>Number.isSafeInteger(d.extraCells)&&d.extraCells>=0&&d.extraCells<=d.cells));
    assert.equal(districts.reduce((n,d)=>n+d.extraCells,0),initial.paving.districtServiceExtraCells);
    assert.ok(initial.paving.districtServiceCells-initial.paving.districtServiceExtraCells>=439,'Retain original admitted district coverage');
    assert.equal(districts.reduce((n,d)=>n+d.components,0),initial.paving.districtServiceComponents);
    assert.equal(districts.reduce((n,d)=>n+d.connectedToPaving,0),initial.paving.districtServiceAdjacentToExisting);
    // MAYOR-412: new west coverage is an actual mesh census, not an access or similarity claim.
    assert.ok(Number.isSafeInteger(initial.paving.districtWestRecoveryCells)&&initial.paving.districtWestRecoveryCells>0,'Require nonzero installed west recovery cells');
    assert.equal(initial.paving.districtWestRecoveryM2,initial.paving.districtWestRecoveryCells*.25);
    assert.equal(districts.reduce((n,d)=>n+d.westRecoveryCells,0),initial.paving.districtWestRecoveryCells);
    console.log('CIVITA-WEST-RECOVERY-RUNTIME',JSON.stringify({device:name,cells:initial.paving.districtWestRecoveryCells,areaM2:initial.paving.districtWestRecoveryM2,districts:districts.map(d=>({id:d.id,westRecoveryCells:d.westRecoveryCells}))}));
    console.log('CIVITA-DISTRICT-RUNTIME-CENSUS',JSON.stringify({device:name,cells:initial.paving.districtServiceCells,areaM2:initial.paving.districtServiceM2,districts}));
    if(surveyOutageTarget){
     assert.equal(surveyOutage.injected,1,'One real intercepted mandatory source failure');
     assert.ok(surveyOutage.attempts>=2,'The failed asset was subsequently requested');
     const marked=surveyOutage.requests.filter(r=>r.fetchCache!==null);
     // Both actual shards show a third ordinary default fetch after the retry.
     // The transport retry contract is one injected default and exactly one reload,
     // not the total count of ordinary reads. Log every request for separate audit.
     assert.deepEqual(marked.slice(0,2).map(r=>[r.fetchCache,r.injected]),[['default',true],['reload',false]],'The injected default call must be followed by its reload retry');
     assert.equal(marked.filter(r=>r.fetchCache==='reload').length,1,'Exactly one explicit reload retry across the measured startup');
     assert.ok(marked.slice(2).every(r=>r.fetchCache==='default'&&!r.injected),'Only ordinary non-injected default fetches may follow the recovery');
     assert.ok(marked.length<=3,'Unexpected extra source fetches require independent investigation');
     assert.equal(initial.buildingStatus,'ready');assert.equal(initial.writerPlacementReady,true);
     assert.equal(initial.gardenStatus,'ready');assert.ok(initial.details.trees>0);
     surveyOutage.recovered=true;surveyOutageArmed=false;
     session.interactions.push({type:'mandatory-survey-outage-recovery',...surveyOutage,buildings:initial.buildings,trees:initial.details.trees,pavingM2:initial.paving.pavingM2});
     console.log('CIVITA-WEBGL-SURVEY-OUTAGE-RECOVERED',JSON.stringify(session.interactions.at(-1)));
    }
    session.graphics=await page.evaluate(()=>{
     const canvas=document.querySelector('canvas'),gl=canvas?.getContext('webgl2')||canvas?.getContext('webgl');
     if(!gl)return null;const ext=gl.getExtension('WEBGL_debug_renderer_info');
     return {version:gl.getParameter(gl.VERSION),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
    });
    assert.ok(session.graphics,'Real WebGL context');
    session.layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,height:innerHeight}));
    assert.ok(session.layout.scrollWidth<=session.layout.width+2,'Viewport must not overflow horizontally');
    const first=await capture('town');
    if(name==='mobile'||shard==='east')await attempt('vegetation-geometry-inventory',async()=>{
     const inventory=await vegetationInventory(page),file=name+'-vegetation-inventory.json';await fs.writeFile(path.join(dir,file),JSON.stringify(inventory));
     session.vegetationInventory={file,sourceRows:inventory.sourceRows.length,rendered:inventory.rendered.length,unmatchedSourceRows:inventory.unmatchedSourceIds.length};await persist();
    });
    if(await page.locator('#hud-hint-close').isVisible()){
     await page.locator('#hud-hint-close').click();assert.equal(await page.locator('#hud-hint').isVisible(),false);
     session.interactions.push({type:'dismiss-first-visit-hint'});
    }
    await attempt('startup-view-parity',async()=>{
     await selectView('town');const reselected=await state();
     assert.ok(distance(first.camera,reselected.camera)<.25,'Initial town framing matches selected town, including portrait viewport');
     session.interactions.push({type:'startup-view-parity',cameraDistance:distance(first.camera,reselected.camera),targetDistance:distance(first.target,reselected.target)});
    });
    if(!smoke){
     for(const view of name==='desktop'?desktopViews[shard]:['piazza','palazzo','arcangeli','bridge','southwest','east','home','north','vescovile','cellar','overview'])await attempt('view:'+view,async()=>{await selectView(view);await capture(view);});
     if(name==='desktop'&&(shard==='full'||shard==='tours')){
      for(const [i,id] of ['bridge','historic','north','east'].entries())await attempt('tour:'+id,()=>tourCheck(i,id,id==='historic'));
      await attempt('view:piazza-night',async()=>{
       await selectView('piazza');await page.locator('#open-settings').click();
       const before=await state();await page.locator('#scene-time').selectOption('22');await page.locator('#open-settings').click();
       await page.waitForFunction(f=>{const q=window.__civitaQA();return q.previewHour===22&&q.frame>f+1;},before.frame,{timeout:60000});
       await capture('piazza-night');session.interactions.push({type:'preview-hour',hour:22});
      });
     }else if(name==='mobile')await attempt('tour:historic',()=>tourCheck(1,'historic'));
    }
    // On one shard only: use the actual production renderer and local survey,
    // but explicitly fault its architecture module and primary walks URL; recover the identical alternate asset.
    if(name==='desktop'&&shard==='west-recovery'&&!smoke)await attempt('forced-architecture-failure',async()=>{
     injectArchitectureFailure=true;
     await page.reload({waitUntil:'domcontentloaded',timeout:120000});
     await page.waitForFunction(()=>{const q=window.__civitaQA?.();return q?.writerPlacementReady&&q.fallbackMassingCount>450&&q.details?.trees>0&&q.details?.columns>0&&q.paving?.pavingCells>0&&q.gardens?.gardenSources>0&&q.frame>2&&!q.moving;},{},{timeout:180000});
     const q=await state();
     assert.match(q.buildingStatus,/CIVITA_TEST_INJECTED_ARCHITECTURE_FAILURE/);
     assert.equal(q.ready,false,'A degraded city cannot claim normal readiness');
     assert.ok(q.triangles>1000,'Actual fallback must render');
     assert.match(q.detailStatus,/degraded: source details retained/);
     assert.ok(q.details.trees>0&&q.details.columns>0,'Surveyed vegetation and bridge survive missing architecture and primary walks URL');
     assert.match(q.publicRealmStatus,/degraded: mapped paving retained/);
     assert.match(q.gardenStatus,/degraded: mapped garden retained/);
     assert.ok(q.paving.pavingCells>0&&q.gardens.gardenSources>0,'Alternate source must restore existing mapped paving and garden');
     await page.evaluate(async()=>{await window.__civitaQAControl.pause();});
     try{
      const file='desktop-forced-architecture-failure.png';
      await page.screenshot({path:path.join(dir,file),timeout:60000,animations:'disabled'});
      const failureState=await state();assertCaptureProjection(failureState);
      session.captures.push({label:'forced-architecture-failure',file,state:failureState,layout:await viewportState(),captureMethod:'page-screenshot'});
      session.interactions.push({type:'forced-architecture-failure',fallbackMassingCount:q.fallbackMassingCount,writerPlacementReady:q.writerPlacementReady});
      await persist();
     }finally{await page.evaluate(async()=>{await window.__civitaQAControl.resume();});}
     injectArchitectureFailure=false;
    });
    assert.deepEqual(session.errors,[],'No uncaught page, shader, or WebGL-context errors');
    assert.deepEqual(session.missingAssets,[],'No missing checkout assets');
    session.status=report.failures.some(f=>f.name===name)?'failed':'passed';
   }catch(e){
    session.status='failed';session.error=String(e);session.lastState=await page.evaluate(()=>window.__civitaQA?.()??null).catch(()=>null);
    report.failures.push({name,error:String(e)});
    // Preserve diagnostics and continue; don't spend another timeout on the failed page.
   }finally{await persist();await context.close();}
  }
 }finally{report.finishedAt=new Date().toISOString();await persist();await browser.close();}
 assert.deepEqual(report.failures,[],'Actual browser evidence failed; inspect report.json and the captured frames');
 console.log('CIVITA-CITY-BROWSER-OK',JSON.stringify({profile:report.profile,sessions:report.sessions.map(s=>({name:s.name,captures:s.captures.length,interactions:s.interactions.length,readyAfterMs:s.readyAfterMs}))}));
})().catch(e=>{console.error(e);process.exitCode=1;});
