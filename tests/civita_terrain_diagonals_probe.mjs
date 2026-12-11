import assert from 'node:assert/strict';
import {sourceDiagonalPlan} from '../web/civita-terrain-diagonals.mjs';
import {terrainGeometry,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
const grid={cols:4,rows:4,step:2,extent:[0,0,6,6],heights:Array(16).fill(0)};grid.heights[10]=4;
const d={volumes:[],trees_measured:[],scarps:[[[2.6,2.6,1.2],[3.4,3.4,2.8]]]};
const w={routes:[{points:[[-20,-20],[-18,-20]]}]};
const q=sourceDiagonalPlan(grid,d,w,null);assert.deepEqual([...q.cells],[5]);assert.equal(q.diagnostics.areaM2,4);assert.ok(q.diagnostics.afterSquared<1e-10);
assert.equal(sourceDiagonalPlan(grid,d,{routes:[]},null).cells.size,0);
assert.equal(sourceDiagonalPlan(grid,d,w,{lookup:new Map([[10,{}]])}).cells.size,0);
assert.equal(sourceDiagonalPlan(grid,{...d,trees_measured:[[3,3,0]]},w,null).cells.size,0);
assert.equal(sourceDiagonalPlan(grid,{...d,scarps:[[[2.6,2.6,1.2],[2.6,2.6,3],[3.4,3.4,2.8]]]},w,null).cells.size,0);
const outer={...grid,heights:Array(16).fill(-100)};
const plan={lookup:new Map(),diagonalCells:q.cells};
const sample=createTerrainSurfaceSampler(grid,outer,plan);
assert.ok(Math.abs(sample(2.6,2.6)-1.2)<1e-8);assert.ok(Math.abs(sample(3.4,3.4)-2.8)<1e-8);assert.equal(sample(2,2),0);
class Attr{constructor(array,itemSize){this.array=array;this.itemSize=itemSize;}}
class Geo{setAttribute(){}setIndex(index){this.index=index;}computeVertexNormals(){}}
const g=terrainGeometry({BufferGeometry:Geo,BufferAttribute:Attr},grid,null,plan);
assert.deepEqual(g.index.slice(24,30),[5,9,10,5,10,6]);
console.log('CIVITA-SOURCE-DIAGONAL-MESH-SAMPLER-OK',q.diagnostics);
