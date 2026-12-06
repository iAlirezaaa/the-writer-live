import assert from 'node:assert/strict';
import {planWriterPot} from '../web/civita-writer-pot.mjs';
for(const r of [.14,.2])for(const flower of [false,true]){
 const p=planWriterPot(r,flower,.3);
 assert.deepEqual(p,planWriterPot(r,flower,.3));
 assert.equal(p.leaves.length,12);
 assert.equal(p.flowers.length,flower?25:0);
 assert.equal(p.stems.length,flower?17:12);
 for(const [i,v] of p.leaves.entries())assert.deepEqual(p.stems[i],{x:v.x,y:v.y,z:v.z});
 for(const v of [...p.leaves,...p.flowers]){
  assert.ok(v.y-v.sy>=0);
  assert.ok(Math.hypot(v.x,v.z)+Math.max(v.sx,v.sz)<=r*1.12);
  assert.ok(v.y+v.sy<=r*2.1);
 }
 for(const v of p.stems)assert.ok(v.y>0&&Math.hypot(v.x,v.z)<r);
}
assert.deepEqual(planWriterPot(NaN),{leaves:[],flowers:[],stems:[]});
console.log('CIVITA-WRITER-POT-BOUNDS-OK');
