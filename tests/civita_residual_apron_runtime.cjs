// Validate the additional outer layer without changing the eight established QA sectors.
const assert=require('node:assert/strict');
module.exports=function assertResidualApron(outer){
 const d=outer.diagnostics,q=d.residualApron,r=d.residualRelief;
 assert.ok(q&&r,'Residual apron diagnostics must be present');
 assert.equal(q.localVolumes,61);assert.equal(q.candidateGridCells,7920);
 assert.ok(['ready','empty'].includes(q.reason),'Residual source scan must complete');
 for(const n of [q.cells,q.coarseCells,q.fineCells,q.areaM2])assert.ok(Number.isSafeInteger(n)&&n>=0);
 assert.equal(q.cells,q.coarseCells+q.fineCells);
 assert.equal(q.areaM2,q.coarseCells*100+q.fineCells*25);
 assert.ok(q.areaM2<=q.candidateGridCells*25);
 assert.equal(q.reason,q.cells?'ready':'empty');
 assert.equal(r.refinedCells+r.fallbackCells,q.cells);
 assert.ok(r.refinedAreaM2>=0&&r.refinedAreaM2<=q.areaM2);
 assert.ok(r.triangles>=8*q.cells&&r.triangles<=32*q.cells);
 assert.equal(r.drapeUvVertices,r.triangles*3);
 assert.equal(r.drapeRegistered,q.cells>0);
 assert.equal(r.terrainMaterialShared,q.cells>0);
 assert.equal(d.rejectedCrownReservationsReleased,d.rejected);
 console.log('CIVITA-RESIDUAL-APRON-ACTUAL',JSON.stringify({coverage:q,relief:r}));
};
