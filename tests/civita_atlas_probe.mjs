import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildAtlas} from '../web/civita-atlas.mjs';
const load=n=>JSON.parse(readFileSync(new URL('../web/data/'+n,import.meta.url),'utf8'));
const d=load('civita-dbt.json'),w=load('civita-walks.json'),a=buildAtlas(d,w);
assert.equal(a.volumes.length,d.volumes.length);assert.equal(a.places.length,d.places.length);assert.equal(a.routeCount,w.routes.length);assert.equal(new Set(a.volumes.map(v=>v.id)).size,a.volumes.length);
for(const v of a.volumes){const src=d.volumes.find(q=>q.id===v.id);assert.deepEqual(v.ring,src.ring);assert.equal(v.height,src.height_m);}
for(const v of a.places){const src=d.places.find(q=>q.id===v.id);assert.equal(v.x,src.x+w.osm_offset[0]);assert.equal(v.z,src.z+w.osm_offset[1]);}
assert.equal(new Set(a.segments.map(([x,y])=>[x.join(','),y.join(',')].sort().join('|'))).size,a.segments.length);assert.ok(a.bounds.every(Number.isFinite));assert.throws(()=>buildAtlas({volumes:[{id:'bad',ring:[]}]},w));
const html=readFileSync(new URL('../web/civita-progress.html',import.meta.url),'utf8');assert.ok(html.includes('./civita-atlas.mjs'));assert.ok(html.includes('47003906330'));assert.ok(html.includes('موارد هنوز ناتمام'));console.log('CIVITA-ATLAS-OK',a.volumes.length,a.places.length,a.routeCount,a.segments.length);

// MAYOR-238: show source evidence, not inferred garden polygons or algorithmic tree placements.
assert.equal(a.walls.length,d.boundary_walls.length+d.retaining_walls.length);
for(const item of a.walls){const [kind,index]=item.id.split(':');assert.deepEqual(item.points,d[kind][Number(index)].map(q=>q.slice(0,2)));}
assert.equal(a.measuredTrees.length,d.trees_measured.length);
for(const [i,item] of a.measuredTrees.entries()){assert.equal(item.id,'trees_measured:'+i);assert.deepEqual([item.x,item.z],d.trees_measured[i].slice(0,2));}
assert.throws(()=>buildAtlas({...d,boundary_walls:[[[NaN,0],[1,1]]]},w));
assert.throws(()=>buildAtlas({...d,trees_measured:[[0,Infinity]]},w));
console.log('CIVITA-ATLAS-SOURCE-EVIDENCE-OK',a.walls.length,a.measuredTrees.length);
