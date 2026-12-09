import assert from 'node:assert/strict';
import {courtRegistration,COURT_TIES,aerialCourtRegions,planAerialCourts,aerialCourtVertices,aerialCourtNormals} from '../web/civita-aerial-court.mjs';
const fit=courtRegistration();assert.ok(fit&&fit.holdoutPx<2);assert.equal(courtRegistration([...COURT_TIES.slice(0,2),{...COURT_TIES[2],image:[535,40]}]),null);assert.equal(aerialCourtRegions().length,3);
const r=[{id:'fixture',ring:[[-30,-30],[-10,-30],[-10,-10],[-30,-10]],marginM:2}],data={volumes:[{ring:[[-36,-30],[-33,-30],[-33,-10],[-36,-10]],base_y:0}],trees_measured:[],trees_scattered:[]},walks={routes:[{points:[[-30,-20,1],[-10,-20,1]]}],hubs:[{kind:'square',x:99,z:99}]};
const p=planAerialCourts(data,walks,()=>0,r);assert.ok(p.areaM2>0);assert.equal(p.cells.length,p.areaM2);assert.ok(p.cells.every(c=>Math.abs(c.z+.5+20)>2));assert.equal(aerialCourtVertices(p.cells).length,p.cells.length*72);assert.equal(planAerialCourts(data,null,()=>0,r).areaM2,0);assert.equal(planAerialCourts(data,walks,()=>NaN,r).areaM2,0);assert.equal(planAerialCourts(data,walks,(x,z)=>x,r).areaM2,0);assert.ok(planAerialCourts({...data,trees_measured:[[-20,-15,0]]},walks,()=>0,r).areaM2<p.areaM2);assert.ok(planAerialCourts({...data,boundary_walls:[[[-30,-15],[-10,-15]]]},walks,()=>0,r).areaM2<p.areaM2);console.log('AERIAL-COURT-OK',JSON.stringify({fixtureAreaM2:p.areaM2,holdoutPx:fit.holdoutPx,regions:aerialCourtRegions().map(r=>r.id)}));

// Flat terrain must not acquire a raised one-metre mound pattern; shared normals are continuous.
const verts=aerialCourtVertices(p.cells),normals=aerialCourtNormals(verts);assert.equal(normals.length,verts.length);
for(let i=0;i<verts.length;i+=3){assert.equal(verts[i+1],.045);assert.deepEqual(normals.slice(i,i+3),[0,1,0]);}
const slope=p.cells.slice(0,2).map(c=>({...c,points:c.points.map(q=>[q[0],q[0]*.1+q[2]*.05,q[2]])}));
const sv=aerialCourtVertices(slope),sn=aerialCourtNormals(sv);for(let i=0;i<sn.length;i+=3){assert.ok(Math.abs(Math.hypot(...sn.slice(i,i+3))-1)<1e-10);assert.ok(sn[i+1]>.99);assert.ok(Math.abs(sn[i]+.1*sn[i+1])<1e-9);assert.ok(Math.abs(sn[i+2]+.05*sn[i+1])<1e-9);}
console.log('AERIAL-COURT-CONTINUOUS-NORMALS-OK');
