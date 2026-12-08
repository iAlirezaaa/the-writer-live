import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildCrownClearance} from '../web/civita-tree-clearance.mjs';
const box={id:'fixture',ring:[[0,0],[4,0],[4,4],[0,4]],base_y:0,eave_y:5,roof_point_y:6};
const f=buildCrownClearance([box]);
assert.equal(f(-2,2,1,3,3).status,'reduced');
assert.ok(Math.abs(f(-2,2,1,3,3).scale-.64)<1e-12);
assert.equal(f(-2,2,6.1,8,3).status,'clear');
assert.equal(f(2,2,1,3,3).status,'root-conflict');
assert.equal(f(-.1,2,1,3,3).status,'insufficient-clearance');
assert.equal(f(-9,2,1,3,3).scale,1);
assert.equal(f(NaN,2,1,3,3).status,'invalid-input');
assert.equal(f(-2,-2,1,3,4).status,'reduced');
assert.equal(f(-2,2,5.1,5.9,3).status,'reduced');
const d=JSON.parse(fs.readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8')),c=buildCrownClearance(d.volumes);
let seed=82;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
let rows=0,reduced=0,unresolved=0,outerRows=0,outerReduced=0,outerUnresolved=0;
for(const [x,z,y,m] of [...d.trees_measured.map(t=>[...t,1]),...d.trees_scattered.map(t=>[...t,0])]){
 const village=x>-135&&x<175&&z>-115&&z<75,cypress=!!m&&village&&rand()<.4;
 const h=cypress?8+rand()*5:3.6+rand()*4.6,r=cypress?.62+rand()*.3:1.9+rand()*2.1;
 rand();rand();rand();rand();rand();rand();
 rows++;if(!village)outerRows++;
 const radius=1.001*Math.max(r,cypress?r*.62+.01:r*1.30),v=c(x,z,y+h*.25,y+h*1.12,radius);
 assert.ok(Number.isFinite(v.scale)&&v.scale>0&&v.scale<=1);
 if(v.status==='reduced'){reduced++;if(!village)outerReduced++;assert.ok(Math.abs(v.scale*radius+.08-v.distance)<1e-8);}
 if(v.status==='root-conflict'||v.status==='insufficient-clearance'){unresolved++;if(!village)outerUnresolved++;assert.equal(v.scale,1);}
}
assert.equal(rows,d.trees_measured.length+d.trees_scattered.length);assert.ok(outerRows>0&&outerReduced>0,'real DBGT outer rows exercise clearance');
const roof=buildCrownClearance([{...box,roof:{slope:.5,dmax:5}}]);assert.equal(roof(-2,2,6.5,7,3).status,'reduced');assert.equal(roof(-2,2,7.6,8,3).status,'clear');
const boundary=buildCrownClearance([{...box,ring:[[31,0],[33,0],[33,4],[31,4]]}]);assert.equal(boundary(34,2,1,3,2).status,'reduced');
console.log('CIVITA-CROWN-CLEARANCE-OK',{rows,reduced,unresolved,outerRows,outerReduced,outerUnresolved,sourceHeightEstimate:true});
