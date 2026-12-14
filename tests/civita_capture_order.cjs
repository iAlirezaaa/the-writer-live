// Full UI evidence only: begin with Playwright and learn from successful recovery within one browser session.
async function captureWithFallback(preferred, methods, beforeRetry=async()=>{}){
 const order=preferred==='cdp-page-screenshot'?['cdp-page-screenshot','page-screenshot']:['page-screenshot','cdp-page-screenshot'];
 const failures=[];
 for(const method of order){
  try{
   if(failures.length)await beforeRetry();
   const png=await methods[method]();
   return {method,png,failures};
  }catch(error){failures.push({method,error:String(error)});}
 }
 return {method:null,png:null,failures};
}
function createCaptureSession(){
 let preferred='page-screenshot';
 return async(methods,beforeRetry)=>{
  const shot=await captureWithFallback(preferred,methods,beforeRetry);
  if(shot.method)preferred=shot.method;
  return shot;
 };
}
module.exports={captureWithFallback,createCaptureSession};
if(require.main===module){
 const assert=require('node:assert/strict');
 (async()=>{
  let calls=[],retries=0,failPage=false,failCDP=false;
  const methods={'cdp-page-screenshot':async()=>{calls.push('cdp');if(failCDP)throw Error('timeout');return 'png';},'page-screenshot':async()=>{calls.push('page');if(failPage)throw Error('timeout');return 'png';}};
  const session=createCaptureSession(),retry=async()=>{retries++;};
  let r=await session(methods,retry);assert.deepEqual(calls,['page']);assert.equal(r.method,'page-screenshot');assert.equal(retries,0);
  calls=[];failPage=true;r=await session(methods,retry);assert.deepEqual(calls,['page','cdp']);assert.equal(r.method,'cdp-page-screenshot');assert.equal(r.failures.length,1);
  calls=[];r=await session(methods,retry);assert.deepEqual(calls,['cdp']);assert.equal(retries,1);
  calls=[];failCDP=true;r=await session(methods,retry);assert.deepEqual(calls,['cdp','page']);assert.equal(r.method,null);assert.equal(r.png,null);assert.equal(r.failures.length,2);
  calls=[];failPage=false;r=await session(methods,retry);assert.deepEqual(calls,['cdp','page']);assert.equal(r.method,'page-screenshot');
  calls=[];r=await session(methods,retry);assert.deepEqual(calls,['page']);
  calls=[];r=await createCaptureSession()(methods,retry);assert.deepEqual(calls,['page']);
  console.log('CIVITA-CAPTURE-SESSION-OK');
 })().catch(error=>{console.error(error);process.exitCode=1;});
}
