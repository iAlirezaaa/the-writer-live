'use strict';
const assert=require('node:assert/strict');
// MAYOR-430: released source-screened quarter cells, not measured vegetation.
// A town-wide sum can conceal the loss of an entire eastern patch.
const BASELINE=Object.freeze({'NW-01':17,'N-02':39,'N-03':46,'NW-04':26,'S-02':30,'N-04':28,'C-01':4,'S-03':54,'N-05':26,'E-01':34,'E-02':23});
function assertEastCoverRuntime(aerial){
 const plan=aerial?.halfInfill,mesh=aerial?.halfMesh;
 assert.ok(plan&&plan.byRegion&&mesh?.present===true&&mesh.visible===true,'Actual visible half-grid mesh required');
 for(const [id,min] of Object.entries(BASELINE))assert.ok(Number.isSafeInteger(plan.byRegion[id])&&plan.byRegion[id]>=min,`Released coverage lost in ${id}`);
 const counts=Object.values(plan.byRegion);
 assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=0),'Invalid region counts');
 const cells=counts.reduce((a,b)=>a+b,0);
 assert.equal(plan.areaM2,cells/4);
 assert.equal(plan.triangles,cells*8);
 assert.equal(mesh.triangles,plan.triangles);
 assert.ok(Number.isFinite(mesh.areaM2)&&Math.abs(mesh.areaM2-plan.areaM2)<1e-5,'Actual mesh area mismatch');
 return {eastCells:plan.byRegion['E-01']+plan.byRegion['E-02'],totalCells:cells,areaM2:plan.areaM2};
}
module.exports={assertEastCoverRuntime};
if(require.main===module){
 const fs=require('node:fs');
 assert.ok(process.argv.length>2,'Provide actual browser report.json files');
 let checked=0;
 for(const file of process.argv.slice(2)){
  const report=JSON.parse(fs.readFileSync(file,'utf8'));
  for(const session of report.sessions||[])for(const capture of session.captures||[]){
   assertEastCoverRuntime(capture.state?.aerialCourt);checked++;
  }
 }
 assert.ok(checked>0,'No actual captures in input reports');
 console.log('CIVITA-EAST-COVER-RETENTION-OK',checked);
}
