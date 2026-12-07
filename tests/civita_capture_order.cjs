// Prefer the compositor that recovered heavy west views; canvas-only output is never a full UI success.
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
module.exports={captureWithFallback};
if(require.main===module){
 const assert=require('node:assert/strict');
 (async()=>{
  let calls=[],retries=0;const methods={'cdp-page-screenshot':async()=>{calls.push('cdp');return 'png';},'page-screenshot':async()=>{calls.push('page');return 'png';}};
  let r=await captureWithFallback('cdp-page-screenshot',methods,async()=>{retries++;});assert.deepEqual(calls,['cdp']);assert.equal(r.method,'cdp-page-screenshot');assert.equal(retries,0);
  calls=[];r=await captureWithFallback('page-screenshot',methods);assert.deepEqual(calls,['page']);
  const fail={...methods,'cdp-page-screenshot':async()=>{throw Error('timeout');}};
  r=await captureWithFallback('cdp-page-screenshot',fail,async()=>{retries++;});assert.equal(r.method,'page-screenshot');assert.equal(r.failures.length,1);assert.equal(retries,1);
  r=await captureWithFallback('page-screenshot',{'cdp-page-screenshot':fail['cdp-page-screenshot'],'page-screenshot':async()=>{throw Error('timeout');}});assert.equal(r.method,null);assert.equal(r.png,null);assert.equal(r.failures.length,2);
  console.log('CIVITA-CAPTURE-ORDER-OK');
 })().catch(error=>{console.error(error);process.exitCode=1;});
}
