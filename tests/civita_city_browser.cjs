/* Public Pages browser QA; no private API or external network.
 * npm install --no-save playwright; npx playwright install chromium
 * node tests/civita_city_browser.cjs
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve(__dirname,'..'),prefix='/the-writer-live/',origin='https://ialirezaaa.github.io',dir=path.join(root,'civita-browser-artifacts');
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.u16':'application/octet-stream','.gz':'application/octet-stream'};
(async()=>{
 await fs.mkdir(dir,{recursive:true});
 const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const reports=[];
 try{
  for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
   const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:name==='mobile',hasTouch:name==='mobile'}),page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(String(e.message)));
   page.on('console',m=>{if(m.type()==='error'&&/THREE.WebGLProgram|shader error|WebGL.*INVALID/i.test(m.text()))errors.push(m.text());});
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin||!u.pathname.startsWith(prefix))return route.abort();
    let rel=decodeURIComponent(u.pathname.slice(prefix.length));if(!rel||rel.endsWith('/'))rel+='index.html';
    const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep))return route.abort();
    try{return await route.fulfill({status:200,contentType:mime[path.extname(file)]||'application/octet-stream',body:await fs.readFile(file)});}catch{return route.fulfill({status:404,body:'not found'});}
   });
   try{
    await page.goto(origin+prefix+'?day=1&cityqa=1',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__civitaQA?.().ready&&window.__civitaQA().frame>1,{},{timeout:180000});
    const initial=await page.evaluate(()=>window.__civitaQA());
    assert.ok(initial.buildings>=450);assert.ok(initial.paving.pavingM2>1000);assert.ok(initial.paving.venuePlaques>0);assert.equal(initial.previewHour,12);assert.ok(initial.triangles>1000);
    await page.screenshot({path:path.join(dir,name+'-town.png')});reports.push({name,view:'town',...initial});
    if(name==='desktop')for(const view of ['piazza','gate','bridge','east','home']){
     await page.locator('#open-places').click();await page.locator('[data-view="'+view+'"]').click();
     await page.waitForFunction(v=>{const q=window.__civitaQA();return q.view===v&&!q.moving;},view,{timeout:60000});
     reports.push({name,...await page.evaluate(()=>window.__civitaQA())});
     await page.screenshot({path:path.join(dir,name+'-'+view+'.png')});
    }
    assert.deepEqual(errors,[],'Uncaught page or shader errors');
   }catch(e){reports.push({name,error:String(e),errors,status:await page.evaluate(()=>window.__civitaQA?.()??null).catch(()=>null)});await page.screenshot({path:path.join(dir,name+'-failure.png')}).catch(()=>{});throw e;}
   finally{await context.close();}
  }
 }finally{await fs.writeFile(path.join(dir,'report.json'),JSON.stringify(reports,null,2));await browser.close();}
 console.log('CIVITA-CITY-BROWSER-OK',reports.map(x=>({name:x.name,view:x.view,triangles:x.triangles,drawCalls:x.drawCalls})));
})().catch(e=>{console.error(e);process.exitCode=1;});
