/* MAYOR-083: the writer's house sits in a surveyed volume and has the documented room plan.
 * Usage: node tests/civita_writer_home_section_probe.mjs
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {anchorWriterHome,buildWriterFacade,buildWriterHomeSection,buildWriterChimney,WRITER_HOME_PLAN,FOOTING_DEPTH,planGroundDoorFlight,groundDoorThreshold,slopedCoping,sampleGroundDoorTreads,planGroundDoorEntryStrip} from '../web/civita-writer-home.js';
import {wallFoot} from '../web/civita-buildings.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler,validateCivitaDbt} from '../web/civita-measured-terrain.js';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=validateCivitaDbt(JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')));
const buf=g=>{const b=readFileSync(file(g.file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const heightAt=createHeightSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
const home=anchorWriterHome(data,heightAt);
const volume=data.volumes.find(v=>v.id===home.volumeId);
const inside=(p,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){if((r[i][1]>p[1])!==(r[j][1]>p[1])&&p[0]<(r[j][0]-r[i][0])*(p[1]-r[i][1])/(r[j][1]-r[i][1])+r[i][0])c=!c;}return c;};
for(const [x,z] of [[-2.9,-2.9],[2.6,-2.1],[-2.9,2.9],[2.9,2.9],[0,0]])assert.ok(inside(home.world(x,z),volume.ring),'room corner inside surveyed walls: '+x+','+z);
assert.ok(home.facade.lengthM>=6,'street wall is wide enough for the room');
assert.ok(home.groundRelativeM+6.4<=volume.eave_y+.4,'two storeys fit under the surveyed eave');
for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)assert.ok(heightAt(...home.world(x,z))<=home.groundRelativeM,'ground stays under the floor');
assert.equal(home.houseIdentityVerified,false);assert.equal(WRITER_HOME_PLAN.surveyedInterior,false);
const parent=new THREE.Group();
const section=buildWriterHomeSection(THREE,parent),facade=buildWriterFacade(THREE,parent,{groundAt:home.groundAt,drop:home.groundRelativeM-home.streetRelativeM}),chimney=buildWriterChimney(THREE,parent,{chimneyY:home.chimneyY,roofAt:home.roofAt});
const names=new Set();section.group.traverse(o=>names.add(o.name));facade.group.traverse(o=>names.add(o.name));chimney.traverse(o=>names.add(o.name));
for(const part of ['fireplace-mantel','kitchen-counter','wc-bowl','cantina-barrel','upper-shower-tray','profferlo-tread','landing-arch','landing-voussoir','vine-leaves','chimney-stack','civita-writer-front-door'])assert.ok(names.has(part),'missing '+part);
assert.equal(section.targets.length,3);
// Real finishes must not occupy the same plane as their stone substrate.
const stoneFloor=section.group.getObjectByName('ground-stone-floor');
for(const name of ['kitchen-cotto-floor','ground-bath-tile-floor']){
 const finish=section.group.getObjectByName(name);
 assert.ok(stoneFloor&&finish,name+' and its substrate exist');
 assert.ok(Math.abs(finish.position.y-stoneFloor.position.y-.012)<1e-8,name+' has 12mm thickness above stone');
}
const treads=facade.group.children.filter(o=>o.name==='profferlo-tread');
const risers=facade.group.children.filter(o=>o.name==='profferlo-riser');
assert.ok(treads.length>0&&treads.length===risers.length,'each exterior stair tread has a masonry riser');
for(let i=0;i<treads.length;i++){
 const t=treads[i],r=risers[i];t.geometry.computeBoundingBox();r.geometry.computeBoundingBox();
 assert.ok(Math.abs(t.position.y+t.geometry.boundingBox.min.y-r.position.y-r.geometry.boundingBox.max.y)<1e-6,'stair tread rests directly on riser '+i);
}

// The arch contour must retain both jambs all the way to its foot, while the opening stays empty.
function checkArch(name,mesh,openingX){
 assert.ok(mesh?.geometry,name+' geometry is present');
 const geometry=mesh.geometry;geometry.computeBoundingBox();
 const {min,max}=geometry.boundingBox;
 const localMesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 localMesh.updateMatrixWorld(true);
 const hit=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,max.z+1),new THREE.Vector3(0,0,-1)).intersectObject(localMesh,false).length>0;
 const y=min.y+.08;
 assert.ok(hit(min.x+.08,y),name+' left jamb reaches the footing');
 assert.ok(!hit(openingX,y),name+' opening is clear');
 assert.ok(hit(max.x-.08,y),name+' right jamb reaches the footing');
 localMesh.material.dispose();
}
checkArch('landing arch',facade.group.getObjectByName('landing-arch'),-1.6);
checkArch('cellar arch',section.group.getObjectByName('cantina-arch'),-1.5);
checkArch('living/kitchen arch',section.group.getObjectByName('partition-living-kitchen'),-.75);
checkArch('kitchen/bath arch',section.group.getObjectByName('partition-kitchen-bath'),-1.9);

// Nothing hangs in the air: the footing reaches below the lowest ground around the house, and every building's walls reach the ground.
let lowest=Infinity;for(let x=-3.4;x<=3.4;x+=.4)for(let z=-3.4;z<=6.2;z+=.4){const g=heightAt(...home.world(x,z));if(Number.isFinite(g))lowest=Math.min(lowest,g);}
assert.ok(home.groundRelativeM-FOOTING_DEPTH<lowest-.5,'house footing goes into the ground');
assert.ok(section.group.getObjectByName('house-footing'),'house has a footing');
// The chimney is carried by the roof: its foot is well inside it.
parent.updateMatrixWorld(true);const stack=chimney.getObjectByName('chimney-stack');stack.geometry.computeBoundingBox();
assert.ok(stack.geometry.boundingBox.min.y+stack.position.y<home.chimneyY-.8,'chimney starts inside the roof');assert.ok(stack.geometry.boundingBox.max.y+stack.position.y>home.chimneyY+.8,'chimney stands above the roof');
// Frames must agree: the street stair's foot meets the surveyed ground, and the surveyed floor is the local -3.2.
assert.ok(Math.abs(home.groundAt(0,0)-(heightAt(...home.world(0,0))-home.groundRelativeM-3.2))<1e-9);
const world=readFileSync(new URL('../web/world.js',import.meta.url),'utf8');
assert.match(world,/surveyedLift=site\.home\?STREET_Y:0/,'exterior stands in the town frame');
for(const v of data.volumes){const foot=wallFoot(v,heightAt);v.ring.forEach(p=>{const g=heightAt(p[0],p[1]);if(Number.isFinite(g))assert.ok(foot<g,'walls reach the ground: '+v.id);});}
assert.equal(facade.entrance.userData.writerExterior,true);
parent.traverse(o=>{const a=o.geometry?.attributes?.position?.array;if(a)for(const v of a)assert.ok(Number.isFinite(v),o.name);});
console.log('CIVITA-WRITER-HOME-SECTION-OK',home.volumeId,home.facade.lengthM.toFixed(2));

const counter=section.group.getObjectByName('kitchen-counter'),countertop=section.group.getObjectByName('kitchen-counter-top'),stove=section.group.getObjectByName('kitchen-stove');
const bounds=o=>new THREE.Box3().setFromObject(o);
assert.ok(bounds(counter).max.x<bounds(stove).min.x,'stone counter does not swallow stove');
assert.ok(bounds(countertop).max.x<bounds(stove).min.x,'countertop leaves stove and burners exposed');
const burners=section.group.children.filter(o=>o.name==='kitchen-burner');
assert.equal(burners.length,4);for(const burner of burners)assert.ok(bounds(burner).min.x>bounds(stove).min.x&&bounds(burner).max.x<bounds(stove).max.x,'burner fits stove top');

// Single owner for the ground-door flight; section cannot overlap it with a fixed duplicate.
assert.equal(section.group.children.filter(o=>o.name==='footing-step').length,0);
const entrySteps=facade.group.children.filter(o=>o.name==='peperino-door-step');
const flight=planGroundDoorFlight(home.groundAt);
assert.ok(flight.terrainVerified);
assert.equal(entrySteps.length,flight.steps.length);
assert.ok(flight.centerDrop>0&&flight.centerDrop<=.19+1e-8);
for(const [i,step] of entrySteps.entries()){
 const box=bounds(step);assert.ok(Math.abs(box.max.y-flight.steps[i].top)<1e-6);
 assert.ok(Math.abs(step.position.x+1.6)<1e-8);
}
const t=groundDoorThreshold();
for(const view of [section,facade]){
 const threshold=view.group.getObjectByName('ground-door-threshold');
 assert.ok(threshold);
 const box=bounds(threshold);
 assert.ok(Math.abs(box.min.z-3)<1e-6&&box.max.z>=3.375);
 assert.ok(Math.abs(box.max.y-stoneFloor.position.y)<1e-6);
 assert.ok(Math.abs(box.max.x-box.min.x-t.w)<1e-6);
}
assert.ok(flight.crossSlopeM>.5,'record real DEM lateral mismatch; do not claim grade solved');
assert.equal(flight.fullWidthVerified,false);assert.ok(flight.minEdgeDrop<0&&flight.maxEdgeDrop>.19);
assert.equal(planGroundDoorFlight(()=>-3.6).fullWidthVerified,true);
assert.equal(planGroundDoorFlight(()=>NaN).terrainVerified,false);
assert.equal(planGroundDoorFlight(()=>-3.2).steps.length,0);
const firstEdgeFlight=planGroundDoorFlight((x,z)=>z<3.7?-3.34:-3.1);
assert.equal(firstEdgeFlight.steps.length,1);assert.ok(firstEdgeFlight.terrainVerified);
assert.ok(firstEdgeFlight.centerDrop>0&&firstEdgeFlight.centerDrop<=.19);
console.log('CIVITA-ENTRY-GRADE-AND-THRESHOLD',JSON.stringify(flight));
console.log('CIVITA-SINGLE-ENTRY-FLIGHT-OK',entrySteps.length);

const mount=bounds(facade.group.getObjectByName('door-ring-mount')),loop=bounds(facade.group.getObjectByName('door-ring'));
const leaf=bounds(facade.group.getObjectByName('civita-writer-front-door'));
assert.ok(mount.min.z<=leaf.max.z+1e-6&&mount.max.z>=leaf.min.z-1e-6);
assert.ok(loop.min.z<=mount.max.z+1e-6&&loop.max.z>mount.max.z);
for(const m of facade.group.children.filter(m=>m.name==='door-stud'))assert.ok(bounds(m).min.z<=leaf.max.z+1e-6);
for(const m of section.group.children.filter(m=>m.name==='cantina-barrel')){
 const supports=section.group.children.filter(s=>s.name==='cantina-chock'&&Math.abs(s.position.x-m.position.x)<1e-6&&Math.abs(s.position.z-m.position.z)<.36);
 assert.equal(supports.length,2);
 for(const support of supports)assert.ok(bounds(support).intersectsBox(bounds(m)));
}
for(const [name,tile] of [['ground-ceiling-joist','ground-ceiling-tiles'],['upper-ceiling-rafter','upper-ceiling-tiles']]){
 const y=section.group.getObjectByName(tile).position.y;
 for(const m of section.group.children.filter(m=>m.name===name))assert.ok(bounds(m).max.y>=y-1e-6&&bounds(m).min.y<y);
}
console.log('CIVITA-HARDWARE-AND-SUPPORT-OK');

// MAYOR-094: real mesh contact for new fixture joints.
const contact=(a,b)=>bounds(a).intersectsBox(bounds(b));
const sec=n=>section.group.getObjectByName(n),fac=n=>facade.group.getObjectByName(n);
assert.ok(contact(sec('kitchen-tap'),sec('kitchen-counter-top')));
assert.ok(contact(sec('kitchen-tap'),sec('kitchen-tap-spout')));
assert.ok(contact(sec('kitchen-tap-spout'),sec('kitchen-tap-nozzle')));
assert.ok(contact(sec('upper-basin'),sec('upper-basin-pedestal')));
assert.ok(contact(fac('lantern-arm'),fac('lantern-hanger')));
assert.ok(contact(fac('lantern-hanger'),fac('lantern')));
console.log('CIVITA-HOUSE-FIXTURE-CONTACT-OK');

// MAYOR-095: shelf supports touch the rear wall and shelf; vessels rest on their supports.
const shelf=sec('kitchen-shelf'),rock=sec('ground-wall-rock');
const brackets=section.group.children.filter(o=>o.name==='kitchen-shelf-bracket');
assert.equal(brackets.length,2);for(const bracket of brackets){assert.ok(contact(bracket,shelf));assert.ok(contact(bracket,rock));}
const jars=section.group.children.filter(o=>o.name==='kitchen-jar');assert.equal(jars.length,6);
for(const jar of jars)assert.ok(contact(jar,shelf));
assert.ok(burners.some(b=>contact(sec('kitchen-pot'),b)));
console.log('CIVITA-KITCHEN-SUPPORT-OK',brackets.length,jars.length);

// MAYOR-096: planter support across the actual DEM.
const plinth=fac('door-pot-plinth'),pot=fac('door-pot');assert.ok(plinth&&pot&&contact(plinth,pot));
const pb=bounds(plinth);for(const dx of [-.2,0,.2])for(const dz of [-.2,0,.2]){const y=home.groundAt(plinth.position.x+dx,plinth.position.z+dz);assert.ok(pb.min.y<=y+1e-6&&pb.max.y>=y-1e-6);}
console.log('CIVITA-PLANTER-PLINTH-OK');

// MAYOR-097: actual mesh contact for the kitchen rail and cellar vessels.
const rail=sec('kitchen-rail'),railBrackets=section.group.children.filter(o=>o.name==='kitchen-rail-bracket');
assert.equal(railBrackets.length,2);for(const bracket of railBrackets){assert.ok(contact(bracket,rail));assert.ok(contact(bracket,rock));}
const bottles=section.group.children.filter(o=>o.name==='cantina-demijohn');assert.equal(bottles.length,3);
for(const bottle of bottles){assert.ok(bounds(bottle).min.y<=stoneFloor.position.y+1e-6);const neck=section.group.children.find(o=>o.name==='cantina-demijohn-neck'&&Math.abs(o.position.x-bottle.position.x)<1e-8);assert.ok(neck&&contact(bottle,neck));}
console.log('CIVITA-RAIL-AND-CELLAR-CONTACT-OK');

// MAYOR-098: mounted faucets on both basin fixtures and shower riser support.
for(const [tap,basin] of [['ground-basin-tap','basin'],['upper-basin-tap','upper-basin']]){
 assert.ok(contact(sec(tap),sec(basin)),tap+' mounted');
 assert.ok(contact(sec(tap),sec(tap+'-spout')),tap+' spout');
 assert.ok(contact(sec(tap+'-spout'),sec(tap+'-nozzle')),tap+' nozzle');
}
const showerBracket=sec('upper-shower-bracket');
assert.ok(contact(showerBracket,sec('upper-shower-riser')));
assert.ok(section.group.children.filter(o=>o.name==='upper-bath-screen').some(o=>contact(o,showerBracket)));
console.log('CIVITA-BATH-FIXTURE-CONTACT-OK');

// MAYOR-099: maximum leaf radius is 24 cm, so the full kitchen aperture stays free.
const vine=facade.group.getObjectByName('vine-leaves'),vineMatrix=new THREE.Matrix4(),leafPos=new THREE.Vector3();
assert.ok(vine.count>0&&vine.count<1500);
for(let i=0;i<vine.count;i++){
 vine.getMatrixAt(i,vineMatrix);leafPos.setFromMatrixPosition(vineMatrix);
 assert.ok(Math.abs(leafPos.x-2.55)>.62/2+.24-1e-5||leafPos.y<-3.2+1.5-.24+1e-5||leafPos.y>-3.2+1.5+.86+.24-1e-5,'leaf clears kitchen opening '+i);
}
console.log('CIVITA-HOME-VINE-APERTURE-OK',vine.count);

 // MAYOR-100: actual sloped cap lower face meets the modeled parapet plane.
 {
 const cp=facade.group.getObjectByName('profferlo-coping');
 const wall=facade.group.getObjectByName('profferlo-parapet');
 assert.ok(cp&&wall);
 const slope=cp.rotation.z,normal=new THREE.Vector3(-Math.sin(slope),Math.cos(slope),0);
 const a=cp.localToWorld(new THREE.Vector3(0,-.04,0));
 const footY=home.groundAt(4.45,3.8);
 const surface=facade.group.localToWorld(new THREE.Vector3((4.45-.15)/2,footY/2+.92,4.2));
 assert.ok(Math.abs(a.sub(surface).dot(normal)+.005)<1e-6,'cap lower face overlaps parapet by 5 mm');
 for(let i=0;i<100;i++){
  const drop=-i*.08, c=slopedCoping(-.15,4.45,drop,.92);
  assert.ok(Math.abs((c.x-2.15)*-Math.sin(c.angle)+(c.y-drop/2-.92)*Math.cos(c.angle)-.035)<1e-8);
 }
 assert.ok(flight.sampledClearEdgeWidthM<1.12&&!flight.doorWidthEdgeVerified);
 assert.ok(planGroundDoorFlight(()=>-3.6).doorWidthEdgeVerified);
 console.log('CIVITA-PROFFERLO-COPING-AND-EDGE-WIDTH-OK',flight.sampledClearEdgeWidthM);
 }

// MAYOR-101: a partial usable strip cannot certify incomplete DEM or an unverified flight.
{
 const missing=planGroundDoorFlight((x,z)=>x< -2.4?NaN:-3.6);
 assert.ok(missing.sampledClearEdgeWidthM>=1.12);
 assert.equal(missing.fullWidthVerified,false);
 assert.equal(missing.doorWidthEdgeVerified,false);
 const deep=planGroundDoorFlight(()=>-5);
 assert.equal(deep.terrainVerified,false);
 assert.equal(deep.doorWidthEdgeVerified,false);
 assert.equal(planGroundDoorFlight(()=>-3.6).doorWidthEdgeVerified,true);
 console.log('CIVITA-ENTRY-EVIDENCE-GUARD-OK');
}

 // MAYOR-102: a missing DEM sample must never become a surveyed entrance claim through the facade fallback.
 {
 const fake=buildWriterFacade(THREE,new THREE.Group(),{groundAt:()=>NaN,drop:.4});
 const evidence=fake.group.userData.groundDoorFlight;
 assert.equal(evidence.terrainVerified,false);
 assert.equal(evidence.renderUsesFallback,true);
 assert.ok(fake.group.children.some(o=>o.name==='peperino-door-step'));
 assert.equal(facade.group.userData.groundDoorFlight.renderUsesFallback,false);
 const mirror=sec('basin-mirror'),mount=sec('basin-mirror-mount'),wall=sec('ground-wall-right');
 assert.ok(contact(mirror,mount),'mirror attaches to backing');
 assert.ok(contact(mount,wall),'backing enters side masonry');
 console.log('CIVITA-FACADE-DEM-AND-MIRROR-MOUNT-OK');
 }

 // MAYOR-103: require the aligned doorway, not merely a broad strip.
 {
 const offCenter=planGroundDoorFlight((x,z)=>x< -1.95?-4.1:-3.6);
 assert.ok(offCenter.sampledClearEdgeWidthM>=1.12);
 assert.equal(offCenter.doorWidthAligned,false);
 assert.equal(offCenter.doorWidthEdgeVerified,false);
 assert.equal(planGroundDoorFlight(()=>-3.6).doorWidthEdgeVerified,true);
 const base=sec('kitchen-sink'),drain=sec('kitchen-sink-drain'),rims=section.group.children.filter(o=>o.name==='kitchen-sink-rim');
 assert.equal(rims.length,4);
 assert.ok(contact(base,sec('kitchen-counter-top'))&&contact(base,drain));
 for(const rim of rims){assert.ok(contact(base,rim));assert.ok(bounds(rim).max.y>bounds(base).max.y+.05);}
 section.group.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(base.position.x,0,base.position.z),new THREE.Vector3(0,-1,0));
 assert.equal(ray.intersectObjects(rims,false).length,0);
 assert.ok(ray.intersectObject(base,false).length>0);
 console.log('CIVITA-DOOR-ALIGNMENT-AND-OPEN-SINK-OK');
 }

// MAYOR-104: compare actual terrain interpolation at the existing approach, without moving it.
{
 const surface=createTerrainSurfaceSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
 const actualGround=(x,z)=>surface(...home.world(x,z))-home.groundRelativeM-3.2;
 const f=facade.group.userData.groundDoorFlight,outerZ=f.outerZ,last=f.steps.at(-1)?.top??-3.2;
 const drops=Array.from({length:37},(_,i)=>last-actualGround(-1.6-.89+1.78*i/36,outerZ));
 assert.ok(drops.every(Number.isFinite));
 console.log('CIVITA-RENDERED-ENTRY-EDGE',JSON.stringify({outerZ,minDrop:Math.min(...drops),maxDrop:Math.max(...drops),crossGrade:Math.max(...drops)-Math.min(...drops)}));
 const bowl=sec('kitchen-bowl'),table=sec('kitchen-table'),fruit=section.group.children.filter(o=>o.name==='kitchen-fruit');
 assert.ok(contact(bowl,table)&&contact(sec('kitchen-bread'),table));assert.equal(fruit.length,4);
 section.group.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(bowl.position.x+.005,0,bowl.position.z+.005),new THREE.Vector3(0,-1,0));
 const hit=ray.intersectObject(bowl,false)[0];assert.ok(hit&&Math.abs(hit.point.y-(bowl.position.y+.012))<1e-5,'open bowl has an inner floor, not a solid top');
 for(const f of fruit){assert.ok(bounds(f).min.y<=bowl.position.y+.012+1e-6);assert.ok(Math.hypot(f.position.x-bowl.position.x,f.position.z-bowl.position.z)+.032<.128);}
 console.log('CIVITA-OPEN-TABLEWARE-OK',fruit.length);
}

 // MAYOR-105: actual recessed shower tray and drain; no full-height solid block.
 {
 const tray=sec('upper-shower-tray'),drain=sec('upper-shower-drain'),rims=section.group.children.filter(o=>o.name==='upper-shower-rim');
 assert.equal(rims.length,4);
 assert.ok(contact(tray,drain)&&contact(tray,sec('upper-bath-floor')));
 for(const rim of rims){assert.ok(contact(tray,rim));assert.ok(bounds(rim).max.y>bounds(tray).max.y+.045);}
 section.group.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(tray.position.x+.1,1,tray.position.z),new THREE.Vector3(0,-1,0));
 assert.equal(ray.intersectObjects(rims,false).length,0);
 const hit=ray.intersectObject(tray,false)[0];assert.ok(hit&&Math.abs(hit.point.y-.06)<1e-6);
 console.log('CIVITA-RECESSED-SHOWER-OK',rims.length);
 }

// MAYOR-106: actual flange and shower head collar overlap their supporting meshes.
{
 const flange=sec('upper-shower-floor-flange'),collar=sec('upper-shower-head-collar');
 assert.ok(contact(flange,sec('upper-bath-floor'))&&contact(flange,sec('upper-shower-riser')));
 assert.ok(contact(collar,sec('upper-shower-head'))&&contact(collar,sec('upper-shower-arm')));
 console.log('CIVITA-SHOWER-FLANGE-AND-COLLAR-OK');
}

// MAYOR-107: overlap nominal tangent timber and stone joints, not the protected furniture upstairs.
{
 const mantel=sec('fireplace-mantel'),hood=sec('fireplace-hood'),jambs=section.group.children.filter(o=>o.name==='fireplace-jamb');
 assert.equal(jambs.length,2);for(const jamb of jambs){assert.ok(contact(jamb,mantel));assert.ok(bounds(jamb).max.y-bounds(mantel).min.y>.004);}
 assert.ok(contact(hood,mantel)&&bounds(mantel).max.y-bounds(hood).min.y>.004);
 const leg=sec('side-table-leg'),table=sec('side-table');assert.ok(contact(leg,table)&&bounds(leg).max.y-bounds(table).min.y>.004);
 assert.ok(bounds(leg).min.y<=stoneFloor.position.y);
 console.log('CIVITA-HEARTH-AND-TABLE-JOINTS-OK');
}

 
// MAYOR-108: centre ray reaches recessed bowl floor rather than a solid top; rim supports tap.
{
 for(const [name,tapName,pedName,r] of [['basin','ground-basin-tap','basin-pedestal',.2],['upper-basin','upper-basin-tap','upper-basin-pedestal',.18]]){
  const bowl=sec(name),tap=sec(tapName),ped=sec(pedName),box=bounds(bowl);
  const hit=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,box.max.y+.5,z),new THREE.Vector3(0,-1,0)).intersectObject(bowl,false)[0];
  const centre=hit(bowl.position.x+.01,bowl.position.z),rim=hit(tap.position.x,tap.position.z);
  assert.ok(centre&&Math.abs(centre.point.y-(box.min.y+.035))<1e-5,name+' cavity bottom');
  assert.ok(rim&&Math.abs(rim.point.y-box.max.y)<1e-5,name+' rim under tap');
  assert.ok(contact(bowl,ped)&&contact(bowl,tap)&&contact(tap,sec(tapName+'-spout')));
 }
 console.log('CIVITA-HOLLOW-WASHBASINS-OK',2);
}

// MAYOR-109: actual hollow WC geometry, supported foot and tank lid.
{
 const bowl=sec('wc-bowl'),tank=sec('wc-tank'),lid=sec('wc-tank-lid'),bb=bounds(bowl);
 const hit=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,bb.max.y+.5,z),new THREE.Vector3(0,-1,0)).intersectObject(bowl,false)[0];
 const centre=hit(bowl.position.x+.01,bowl.position.z),rim=hit(bowl.position.x-.18,bowl.position.z);
 assert.ok(centre&&Math.abs(centre.point.y-(bb.min.y+.19))<1e-5,'WC cavity');
 assert.ok(rim&&Math.abs(rim.point.y-bb.max.y)<1e-5,'WC rim');
 assert.ok(contact(bowl,tank)&&contact(tank,lid),'WC fixture contacts');
 assert.ok(Math.abs(bb.min.y-sec('ground-bath-tile-floor').position.y)<.005,'WC foot on tile');
 console.log('CIVITA-HOLLOW-WC-OK');
}

 // MAYOR-110: rendered ground drives the real exterior without moving the authored floor.
{
 const surface=createTerrainSurfaceSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
 const rendered=anchorWriterHome(data,heightAt,surface);
 assert.equal(rendered.groundRelativeM,home.groundRelativeM);
 assert.equal(rendered.yawRadians,home.yawRadians);
 const built=buildWriterFacade(THREE,new THREE.Group(),{groundAt:rendered.surfaceGroundAt,drop:home.groundRelativeM-home.streetRelativeM});
 const plan=planGroundDoorFlight(rendered.surfaceGroundAt);
 assert.deepEqual(built.group.userData.groundDoorFlight.steps,plan.steps);
 assert.equal(built.group.userData.groundDoorFlight.renderUsesFallback,false);
 assert.equal(plan.fullWidthVerified,false,'cross-grade remains unresolved');
 const steps=built.group.children.filter(o=>o.name==='profferlo-tread');
 const foot=rendered.surfaceGroundAt(4.45,3.8),rise=-foot/steps.length;
 assert.ok(Math.abs(bounds(steps[0]).max.y-(foot+rise))<1e-6);
 const fake=anchorWriterHome(data,heightAt,()=>NaN);
 assert.equal(fake.groundRelativeM,home.groundRelativeM);
 assert.ok(Number.isNaN(fake.surfaceGroundAt(0,0)));
 assert.equal(planGroundDoorFlight(fake.surfaceGroundAt).terrainVerified,false);
 assert.match(world,/groundAt:writerParcelSite\.home\.surfaceGroundAt/);
 console.log('CIVITA-HOUSE-RENDERED-GROUND-OK',JSON.stringify({steps:plan.steps.length,outerZ:plan.outerZ,crossGrade:plan.crossSlopeM,stairTreads:steps.length}));
}

 // MAYOR-111: fixtures attach to the ceiling and retain the existing light positions.
{
 const groups=['ground-light-canopy','ground-light-stem','ground-light-shade','ground-light-cap'].map(n=>section.group.children.filter(o=>o.name===n));
 for(const list of groups)assert.equal(list.length,3);
 const ceiling=section.group.getObjectByName('ground-ceiling-tiles').position.y;
 for(let i=0;i<3;i++){
  const [canopy,stem,shade,cap]=groups.map(g=>bounds(g[i]));
  assert.ok(Math.abs(canopy.min.y-(ceiling-.05))<1e-6);
  const boards=bounds(section.group.getObjectByName('upper-floor-boards'));
  assert.ok(Math.abs(canopy.max.y-boards.min.y-.005)<1e-6,'5mm board bearing');
  assert.ok(stem.max.y>=canopy.min.y&&stem.min.y<=cap.max.y);
  assert.ok(cap.min.y<=shade.max.y&&cap.max.y>=shade.max.y);
  const l=section.group.children.find(o=>o.isPointLight&&Math.abs(o.position.x-groups[2][i].position.x)<1e-8&&Math.abs(o.position.z-groups[2][i].position.z)<1e-8);
  assert.ok(l&&Math.abs(shade.min.y-l.position.y-.03)<1e-6);
 }
 console.log('CIVITA-GROUND-LIGHTS-CONTACT-OK',3);
}

// MAYOR-112: each cellar barrel has two separated floor-mounted supports.
{
 const barrels=section.group.children.filter(o=>o.name==='cantina-barrel');
 const cradles=section.group.children.filter(o=>o.name==='cantina-chock');
 assert.equal(barrels.length,3);assert.equal(cradles.length,6);
 for(const barrel of barrels){
  const pair=cradles.filter(o=>Math.abs(o.position.x-barrel.position.x)<1e-8);
  assert.equal(pair.length,2);
  assert.ok(pair[0].position.z<barrel.position.z&&pair[1].position.z>barrel.position.z);
  for(const cradle of pair){assert.ok(contact(cradle,barrel));assert.ok(Math.abs(bounds(cradle).min.y+3.2)<1e-6);}
 }
 console.log('CIVITA-CELLAR-CRADLES-OK',cradles.length);
}

// MAYOR-113: all four burners contact the stove and the pot rests on its own burner.
{
 const stoveTop=bounds(stove).max.y;
 for(const burner of burners)assert.ok(Math.abs(stoveTop-bounds(burner).min.y-.005)<1e-6);
 const pot=section.group.getObjectByName('kitchen-pot');
 const burner=burners.find(b=>Math.hypot(b.position.x-pot.position.x,b.position.z-pot.position.z)<1e-8);
 assert.ok(burner);
 assert.ok(Math.abs(bounds(burner).max.y-bounds(pot).min.y-.001)<1e-6);
 console.log('CIVITA-STOVE-CONTACT-OK',burners.length);
}

// MAYOR-114: preserve the furniture top and embed the support 5mm in finished cotto.
{
 const finishedY=sec('kitchen-cotto-floor').position.y;
 const parts=[sec('kitchen-counter'),sec('kitchen-stove'),...section.group.children.filter(o=>o.name==='kitchen-table-leg')];
 assert.equal(parts.length,6);
 for(const part of parts)assert.ok(Math.abs(bounds(part).min.y-(finishedY-.005))<1e-6,part.name+' floor support');
 for(const leg of parts.slice(2))assert.ok(contact(leg,sec('kitchen-table')));
 assert.ok(contact(parts[0],sec('kitchen-counter-top')));
 assert.ok(burners.every(b=>contact(b,parts[1])));
 console.log('CIVITA-KITCHEN-FINISHED-FLOOR-CONTACT-OK',parts.length);
}

// MAYOR-115: basin pedestals meet the finished tiled surfaces, not the substrate.
{
 const ground=sec('ground-bath-tile-floor').position.y,upper=bounds(sec('upper-bath-floor')).max.y;
 for(const [name,basin,floor] of [['basin-pedestal','basin',ground],['upper-basin-pedestal','upper-basin',upper]]){
  const pedestal=sec(name);assert.ok(Math.abs(bounds(pedestal).min.y-(floor-.005))<1e-6,name+' base');
  assert.ok(contact(pedestal,sec(basin)),name+' basin contact');
 }
 console.log('CIVITA-BATH-PEDESTAL-FLOOR-OK',2);
}

// MAYOR-116: living-room supports meet the finished stone, not the datum.
{
 const floor=stoneFloor.position.y;
 let legs=0;
 section.group.traverse(o=>{if(o.name!=='chair-leg')return;legs++;
  assert.ok(Math.abs(bounds(o).min.y-(floor-.005))<1e-6,'chair floor contact');
  const seat=o.parent.getObjectByName('chair-seat');assert.ok(contact(o,seat),'chair seat contact');
 });
 assert.equal(legs,8);
 const leg=sec('side-table-leg');assert.ok(Math.abs(bounds(leg).min.y-(floor-.005))<1e-6);
 assert.ok(contact(leg,sec('side-table')));
 console.log('CIVITA-LIVING-FINISH-SUPPORT-OK',legs+1);
}

 // MAYOR-117: open framed lantern, with preserved overall envelope and attachment.
 {
 const lantern=fac('lantern'),ends=lantern.children.filter(o=>o.name==='lantern-end'),posts=lantern.children.filter(o=>o.name==='lantern-post'),panes=lantern.children.filter(o=>o.name==='lantern-pane');
 assert.equal(ends.length,2);assert.equal(posts.length,4);assert.equal(panes.length,4);
 const bb=bounds(lantern),size=bb.getSize(new THREE.Vector3());
 assert.ok(Math.abs(size.x-.15)<1e-6&&Math.abs(size.y-.26)<1e-6&&Math.abs(size.z-.15)<1e-6);
 for(const post of posts)for(const end of ends)assert.ok(contact(post,end));
 for(const pane of panes){assert.ok(pane.material.transparent&&!pane.castShadow);assert.ok(posts.filter(post=>contact(post,pane)).length>=2);}
 assert.ok(contact(lantern,fac('lantern-hanger')));
 console.log('CIVITA-FRAMED-LANTERN-OK',ends.length,posts.length,panes.length);
 }

 // MAYOR-118: actual ceiling timber bearings into the structural cutaway walls.
 {
 const g=section.group, box=o=>new THREE.Box3().setFromObject(o);
 const left=box(g.getObjectByName('tufa-section-left')),right=box(g.getObjectByName('tufa-section-right'));
 const rears=g.children.filter(o=>o.name==='tufa-section-rear').map(box);
 let longitudinal=0,transverse=0;
 for(const o of g.children){
  const a=box(o);
  if(['ground-ceiling-joist','upper-ceiling-rafter'].includes(o.name)){
   assert.ok(Math.abs(a.max.z-3.05)<1e-5,'front cut unchanged');
   assert.ok(rears.some(w=>a.intersectsBox(w)&&w.max.z-a.min.z>=.119),'rear masonry bearing '+o.name);
   longitudinal++;
  }
  if(['ground-ceiling-girder','upper-ceiling-beam'].includes(o.name)){
   assert.ok(a.intersectsBox(left)&&a.intersectsBox(right));
   assert.ok(left.max.x-a.min.x>=.119&&a.max.x-right.min.x>=.119,'both timber bearings');
   transverse++;
  }
 }
 assert.equal(longitudinal,15);assert.equal(transverse,4);
 console.log('CIVITA-CEILING-MASONRY-BEARINGS-OK',longitudinal,transverse);
 }

// MAYOR-119: closed shutter hardware joins the leaf and the side masonry.
{
 const pane=fac('bath-window-pane'),hinges=facade.group.children.filter(o=>o.name==='bath-window-hinge');
 const jambs=facade.group.children.filter(o=>o.name==='peperino-bath-window-jamb');
 assert.equal(hinges.length,4);assert.equal(jambs.length,2);
 for(const h of hinges){assert.ok(contact(h,pane));assert.equal(jambs.filter(j=>contact(h,j)).length,1);}
 assert.equal(facade.group.children.filter(o=>o.name==='kitchen-window-hinge').length,0);
 console.log('CIVITA-SHUTTER-HINGES-OK',hinges.length);
}

 // MAYOR-120: cellar jambs embed into the adjacent walls without narrowing the arch.
 {
 const cellar=sec('cantina-arch'),side=sec('ground-wall-left');
 const partition=sec('partition-living-kitchen');
 assert.ok(cellar&&side&&partition);
 const a=bounds(cellar),l=bounds(side),r=bounds(partition);
 assert.ok(l.max.x-a.min.x>.024&&l.max.x-a.min.x<.026);
 assert.ok(a.max.x-r.min.x>.024&&a.max.x-r.min.x<.026);
 checkArch('cellar embedded jambs',cellar,-1.5);
 console.log('CIVITA-CELLAR-JAMB-BEARINGS-OK',2);
 }

 // MAYOR-121: both rotated ground-floor partitions have positive rear-wall bearing.
 {
 const rear=sec('ground-wall-rock'),rb=bounds(rear);
 for(const [name,openingX] of [['partition-living-kitchen',-.7625],['partition-kitchen-bath',-1.9125]]){
  const wall=sec(name),b=bounds(wall);
  assert.ok(rb.max.z-b.min.z>.024&&rb.max.z-b.min.z<.026);
  assert.ok(contact(wall,rear));
  checkArch(name,wall,openingX);
 }
 console.log('CIVITA-CROSS-PARTITION-BEARINGS-OK',2);
 }

 // MAYOR-122: keep the bath tile visible plane and embed the backing into masonry.
 {
 const tiles=bounds(sec('bath-tiles')),wall=bounds(sec('ground-wall-right'));
 assert.ok(Math.abs(tiles.min.x-2.88)<1e-6);
 assert.ok(Math.abs(tiles.max.x-wall.min.x-.005)<1e-6);
 assert.ok(tiles.intersectsBox(wall));
 console.log('CIVITA-BATH-TILE-BEARING-OK',1);
 }

// MAYOR-123: preserve visible rug height and support it on the finished stone.
{
 const rug=bounds(sec('living-rug'));
 assert.ok(Math.abs(stoneFloor.position.y-rug.min.y-.0045)<1e-6);
 assert.ok(Math.abs(rug.max.y-stoneFloor.position.y-.0155)<1e-6);
 console.log('CIVITA-LIVING-RUG-BEARING-OK',1);
}

// MAYOR-124: tile backing reaches boards, visible top stays constant.
{
 const tile=bounds(sec('upper-bath-floor')),boards=bounds(sec('upper-floor-boards'));
 assert.ok(Math.abs(tile.max.y-.03)<1e-6);
 assert.ok(Math.abs(boards.max.y-tile.min.y-.005)<1e-6);
 assert.ok(tile.intersectsBox(boards));
 console.log('CIVITA-UPPER-BATH-BACKING-OK',1);
}

// MAYOR-125: rear two-light glazing meets all frame edges and retains the pier.
{
 section.group.updateMatrixWorld(true);
 const frames=section.group.children.filter(o=>o.name==='rear-window-frame');
 const panes=section.group.children.filter(o=>o.name==='rear-window-pane');
 const box=o=>new THREE.Box3().setFromObject(o);
 assert.equal(frames.length,8);assert.equal(panes.length,2);
 const pier=box(section.group.getObjectByName('rear-window-pier'));
 const sill=box(section.group.getObjectByName('peperino-rear-sill'));
 const lintel=box(section.group.getObjectByName('peperino-rear-lintel'));
 for(const pane of panes){
  const pb=box(pane),members=frames.filter(f=>box(f).intersectsBox(pb));
  assert.equal(members.length,4,'pane meets all frame edges');
  assert.ok(!pb.intersectsBox(pier),'glazing leaves central pier intact');
  assert.ok(members.some(f=>box(f).intersectsBox(pier))&&members.some(f=>box(f).intersectsBox(sill))&&members.some(f=>box(f).intersectsBox(lintel)));
  assert.ok(new THREE.Raycaster(new THREE.Vector3(pane.position.x,pane.position.y,-4),new THREE.Vector3(0,0,1)).intersectObject(pane,false).length||new THREE.Raycaster(new THREE.Vector3(pane.position.x,pane.position.y,0),new THREE.Vector3(0,0,-1)).intersectObject(pane,false).length);
 }
 console.log('CIVITA-REAR-WINDOW-GLAZING-OK',panes.length,frames.length);
}

 // MAYOR-126: six wall/partition tops meet upper boards.
 {
  section.group.updateMatrixWorld(true);
  const boards=bounds(sec('upper-floor-boards'));
  for(const name of ['ground-wall-left','ground-wall-right','ground-wall-rock','partition-living-kitchen','partition-kitchen-bath','cantina-arch']){
   const wall=bounds(sec(name));
   assert.ok(Math.abs(wall.max.y-boards.min.y-.005)<1e-6,name+' 5mm board bearing');
   assert.ok(wall.intersectsBox(boards),name+' board contact');
  }
  console.log('CIVITA-CEILING-SEAMS-OK',6);
 }

// MAYOR-127: preserve the top and close the unsupported finish edges.
{
 section.group.updateMatrixWorld(true);
 for(const name of ['kitchen-cotto-floor','ground-bath-tile-floor']){
  const top=sec(name),back=sec(name+'-backing'),bb=bounds(back),tb=bounds(top);
  assert.ok(Math.abs(bb.max.y-tb.max.y)<1e-6,name+' unchanged top');
  assert.ok(Math.abs(stoneFloor.position.y-bb.min.y-.005)<1e-6,name+' 5mm substrate overlap');
  assert.ok(Math.abs(bb.min.x-tb.min.x)<1e-6&&Math.abs(bb.max.z-tb.max.z)<1e-6);
  assert.deepEqual(back.geometry.groups.map(q=>q.materialIndex),[0,1,4,5]);
 }
 console.log('CIVITA-GROUND-FINISH-EDGES-OK',2);
}

// MAYOR-128: close the visible stone edge into the existing footing, not the floor top.
{
 section.group.updateMatrixWorld(true);
 const backing=sec('ground-stone-floor-backing'),foot=sec('house-footing');
 const bb=bounds(backing),fb=bounds(foot),tb=bounds(stoneFloor);
 assert.ok(Math.abs(bb.max.y-tb.max.y)<1e-6);
 assert.ok(Math.abs(fb.max.y-bb.min.y-.005)<1e-6);
 assert.ok(Math.abs(bb.max.x-tb.max.x)<1e-6&&Math.abs(bb.min.z-tb.min.z)<1e-6);
 assert.deepEqual(backing.geometry.groups.map(q=>q.materialIndex),[0,1,4,5]);
 assert.equal(WRITER_HOME_PLAN.surveyedInterior,false);
 console.log('CIVITA-GROUND-STONE-BEARING-OK',.005);
}


// MAYOR-129: both arched timber leaves are solid with the old front plane.
{
 for(const name of ['civita-writer-front-door','writer-upper-door']){
  const leaf=facade.group.getObjectByName(name),b=bounds(leaf);
  assert.ok(Math.abs(b.max.z-3.35)<1e-6);
  assert.ok(Math.abs(b.max.z-b.min.z-.045)<1e-6);
  assert.equal(leaf.userData.writerExterior,true);
  const hit=(origin,dir)=>new THREE.Raycaster(origin,dir).intersectObject(leaf,false);
  assert.ok(hit(new THREE.Vector3(leaf.position.x,leaf.position.y+1,4),new THREE.Vector3(0,0,-1)).length>0);
  assert.ok(hit(new THREE.Vector3(leaf.position.x,leaf.position.y+1,3),new THREE.Vector3(0,0,1)).length>0);
 }
}
console.log('CIVITA-WRITER-SOLID-DOOR-LEAVES-OK',2);

// MAYOR-130: extend the existing decorative hood to the structural board underside.
{
 const hood=sec('fireplace-hood'),mantel=sec('fireplace-mantel'),boards=sec('upper-floor-boards');
 assert.ok(hood&&mantel&&boards);
 const hb=bounds(hood),mb=bounds(mantel),bb=bounds(boards);
 assert.ok(Math.abs(hb.min.y-(-3.2+1.51))<1e-6,'mantel joint retained');
 assert.ok(mb.max.y-hb.min.y>.004&&contact(hood,mantel));
 assert.ok(Math.abs(hb.max.y-bb.min.y-.005)<1e-6&&contact(hood,boards));
}
console.log('CIVITA-WRITER-HOOD-CEILING-CONTACT-OK');

// MAYOR-131: shallow, explicitly interpretive chimney throat, not a continuous flue.
{
 const g=chimney;g.updateMatrixWorld(true);
 const parts=g.children.filter(o=>o.name==='chimney-throat-wall'||o.name==='chimney-cap');
 assert.equal(parts.length,8);assert.equal(g.userData.flueVerified,false);
 const cap=parts.filter(o=>o.name==='chimney-cap');const head=parts.filter(o=>o.name==='chimney-throat-wall');
 const B=o=>new THREE.Box3().setFromObject(o),lower=B(stack),top=Math.max(...head.map(o=>B(o).max.y));
 assert.ok(Math.abs(top-lower.max.y-.32)<1e-5);
 for(const h of head){assert.ok(B(h).intersectsBox(lower));assert.ok(cap.some(c=>B(h).intersectsBox(B(c))));}
 const hit=(x,z,objects)=>new THREE.Raycaster(new THREE.Vector3(x,top+.16,z),new THREE.Vector3(0,-1,0)).intersectObjects(objects,false);
 assert.equal(hit(-2.3,-.2,parts).length,0,'centre throat open');
 assert.ok(hit(-2.3,-.2,[stack]).length>0,'shallow recess has lower stop');
 for(const [x,z] of [[-2.6,-.2],[-2,-.2],[-2.3,.13],[-2.3,-.53]])assert.ok(hit(x,z,parts).length>0,'surround remains solid');
 console.log('CIVITA-WRITER-CHIMNEY-THROAT-OK');
}

// MAYOR-132: both door surrounds have valid single-contour, open-bottom arches.
{
 facade.group.updateMatrixWorld(true);
 for(const [name,w,h] of [['civita-writer-front-door',1.12,2.2],['writer-upper-door',.98,2.2]]){
  const frame=fac('peperino-'+name+'-frame'),leaf=fac(name),B=bounds(frame);
  assert.equal(frame.geometry.parameters.shapes.holes.length,0);
  assert.ok(Math.abs(B.max.z-B.min.z-.16)<1e-6);
  assert.ok(Math.abs(B.max.x-B.min.x-(w+.52))<1e-5);
  const hit=(x,y)=>new THREE.Raycaster(new THREE.Vector3(leaf.position.x+x,leaf.position.y+y,4),new THREE.Vector3(0,0,-1)).intersectObject(frame,false).length>0;
  for(const y of [.01,.2,.8,1.2]){
   assert.ok(hit(-w/2-.13,y)&&hit(w/2+.13,y),'both jambs solid');
   for(const x of [-w*.4,0,w*.4])assert.ok(!hit(x,y),'opening clear');
  }
  assert.ok(hit(0,h+.13),'crown solid');assert.ok(!hit(0,h-.05),'crown clear');
 }
 console.log('CIVITA-WRITER-DOOR-FRAME-CONTOUR-OK',2);
}

// MAYOR-134: preserve the copper pot envelope and burner contact, expose its cavity.
{
 const pot=sec('kitchen-pot'),bb=bounds(pot);
 assert.ok(Math.abs(bb.max.y-pot.position.y-.085)<1e-6&&Math.abs(bb.min.y-pot.position.y+.085)<1e-6);
 const hit=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,bb.max.y+.5,z),new THREE.Vector3(0,-1,0)).intersectObject(pot,false)[0];
 const centre=hit(pot.position.x+.01,pot.position.z),rim=hit(pot.position.x,pot.position.z+.135);
 assert.ok(centre&&Math.abs(centre.point.y-(pot.position.y-.071))<1e-5,'open copper pot cavity');
 assert.ok(rim&&Math.abs(rim.point.y-bb.max.y)<1e-5,'copper pot rim');
 console.log('CIVITA-KITCHEN-POT-CAVITY-OK');
}

// MAYOR-135: five shallow open pans retain their back bearing and original front plane.
{
 section.group.updateMatrixWorld(true);
 const pans=section.group.children.filter(o=>o.name==='hanging-pan'),hooks=section.group.children.filter(o=>o.name==='pan-hook');
 assert.equal(pans.length,5);assert.equal(hooks.length,5);
 for(const [i,pan] of pans.entries()){
  const r=.12-i*.012,bb=bounds(pan),p=pan.position;
  assert.ok(Math.abs(bb.max.z-p.z-.025)<1e-6&&Math.abs(bb.min.z-p.z+.025)<1e-6);
  assert.ok(bb.intersectsBox(bounds(hooks[i])),'pan hook bearing');
  const hit=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,p.z+.5),new THREE.Vector3(0,0,-1)).intersectObject(pan,false)[0];
  const centre=hit(p.x+.003,p.y),rim=hit(p.x,p.y-r+.004);
  assert.ok(centre&&Math.abs(centre.point.z-(p.z-.013))<1e-5,'open pan cavity');
  assert.ok(rim&&Math.abs(rim.point.z-(p.z+.025))<1e-5,'pan rim');
 }
 console.log('CIVITA-HANGING-PAN-CAVITIES-OK',5);
}

// MAYOR-136: all six shelf vessels have open rims and remain supported.
{
 section.group.updateMatrixWorld(true);
 const jars=section.group.children.filter(o=>o.name==='kitchen-jar');assert.equal(jars.length,6);
 for(const jar of jars){const p=jar.position,bb=bounds(jar);
  const ray=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,p.y+.5,z),new THREE.Vector3(0,-1,0)).intersectObject(jar,false)[0];
  assert.ok(Math.abs(ray(p.x+.005,p.z).point.y-(p.y-.046))<1e-5,'jar cavity floor');
  assert.ok(Math.abs(ray(p.x,p.z+.085).point.y-(p.y+.06))<1e-5,'jar rim');
  assert.ok(Math.abs(bb.max.y-p.y-.06)<1e-6&&Math.abs(bb.min.y-p.y+.06)<1e-6&&contact(jar,shelf));
 }
 console.log('CIVITA-SHELF-JAR-CAVITIES-OK',jars.length);
}

// MAYOR-137: report the actual rendered lower-flight footprint, not only its outer edge.
{
 const steps=[{x:0,z:0,top:1}];
 assert.ok(sampleGroundDoorTreads(()=>.9,steps).footprintVerified);
 assert.equal(sampleGroundDoorTreads((x,z)=>x>.7?1.1:.9,steps).counts.partial,1);
 assert.equal(sampleGroundDoorTreads(()=>1.1,steps).counts.buried,1);
 assert.equal(sampleGroundDoorTreads((x,z)=>z>.1?NaN:.9,steps).counts.incomplete,1);
 assert.ok(!sampleGroundDoorTreads(()=>.9,[]).footprintVerified);
 const plan=planGroundDoorFlight(home.groundAt),diag=plan.treadFootprints;
 assert.equal(diag.treads.length,plan.steps.length);assert.equal(Object.values(diag.counts).reduce((a,b)=>a+b,0),plan.steps.length);
 for(const t of diag.treads){assert.equal(t.samples,114);assert.ok(t.buried<=t.finite&&t.finite<=t.samples);}
 assert.deepEqual(facade.group.userData.groundDoorFlight.treadFootprints,diag);
 console.log('CIVITA-WRITER-ENTRY-FOOTPRINT-OK',JSON.stringify(diag));
}

// MAYOR-138: constrained doorway-aligned strip; diagnostic, not installed.
{
 const t=[{x:0,z:0,top:1},{x:0,z:.24,top:.85}];
 const q=planGroundDoorEntryStrip(()=>.80,t,1.012);
 assert.equal(q.status,'sampled-candidate');assert.ok(q.edgeDropMax<=.19+1e-8);
 assert.equal(planGroundDoorEntryStrip(()=>1.1,t,1.012).status,'no-sampled-candidate');
 assert.equal(planGroundDoorEntryStrip(()=>NaN,t,1.012).status,'no-sampled-candidate');
 assert.equal(planGroundDoorEntryStrip(()=>.8,[],1.012).status,'not-applicable');
 const actual=planGroundDoorFlight(home.groundAt).entryStrip;
 assert.deepEqual(actual,facade.group.userData.groundDoorFlight.entryStrip);
 if(actual.status==='sampled-candidate'){assert.ok(Math.abs(actual.offset)+actual.width/2<=.56+1e-8);assert.ok(actual.edgeDropMin>=.005-1e-8&&actual.edgeDropMax<=.19+1e-8);}
 else assert.equal(actual.status,'no-sampled-candidate');
 console.log('CIVITA-WRITER-ENTRY-STRIP-OK',JSON.stringify(actual));
}

// MAYOR-151: source-described terrace arbor, within the existing landing and above the door.
{
 const arbor=facade.group.getObjectByName('writer-terrace-arbor');assert.ok(arbor&&arbor.userData.interpretive);
 const posts=arbor.children.filter(o=>o.name==='arbor-post');assert.equal(posts.length,2);
 const coping=bounds(facade.group.getObjectByName('landing-coping'));
 for(const post of posts){const bb=bounds(post);assert.ok(bb.intersectsBox(coping),'post bears on the existing coping');assert.ok(bb.min.z>=4.5&&bb.max.z<=4.8);}
 const upper=arbor.children.filter(o=>o.name!=='arbor-post');
 for(const m of upper){const bb=bounds(m);assert.ok(bb.min.y>2.2,'canopy above the upper door');assert.ok(bb.min.x>=-3.12&&bb.max.x<=-.08&&bb.min.z>=3.2&&bb.max.z<=4.9,'canopy inside landing envelope');}
 assert.equal(arbor.children.filter(o=>o.name==='arbor-rafter').length,6);assert.ok(arbor.userData.leafCount>100);
 assert.equal(section.targets.length,3);assert.equal(home.houseIdentityVerified,false);
 console.log('CIVITA-WRITER-TERRACE-ARBOR-OK',{posts:posts.length,rafters:6,leaves:arbor.userData.leafCount});
}

// MAYOR-163: finish only the existing inward ground-floor faces.
{
 const a=section.group.getObjectByName('ground-wall-left'),b=section.group.getObjectByName('ground-wall-right');
 for(const [wall,index] of [[a,0],[b,1]]){assert.equal(wall.material.length,6);assert.equal(wall.material[index],section.K.limed);assert.ok(wall.material.filter(m=>m===section.K.tufa).length===5);assert.equal(wall.userData.finishStudy.interpretive,true);assert.ok(wall.userData.finishStudy.areaM2>17);}
 assert.equal(section.group.getObjectByName('ground-wall-rock').material,section.K.tufa);console.log('CIVITA-GROUND-STUCCO-STUDY-OK',a.userData.finishStudy.areaM2+b.userData.finishStudy.areaM2);
}

// MAYOR-191: new interpretive lower-room vault and furniture inside existing bounds.
{
 const vault=section.group.getObjectByName('cantina-vault-study');assert.ok(vault&&vault.userData.interpretive&&!vault.userData.surveyedInterior);
 assert.equal(vault.geometry.attributes.position.count,96);
 const bb=bounds(vault);assert.ok(bb.min.x>=-2.901&&bb.max.x<=-.079&&bb.min.z>=-2.901&&bb.max.z<=-1.509);
 assert.ok(bb.min.y>=-1.121&&bb.max.y<=-.319,'below protected upper floor');
 const ray=new THREE.Raycaster(new THREE.Vector3(-1.49,-1.4,-2.2),new THREE.Vector3(0,1,0));
 assert.ok(ray.intersectObject(vault).length>0,'inward facing cellar ceiling');
 const walk=new THREE.Raycaster(new THREE.Vector3(-1.49,-1.5,-1.3),new THREE.Vector3(0,0,-1),0,1.5);
 assert.equal(walk.intersectObject(vault).length,0,'vault must not obstruct existing central arch');
 const stools=section.group.getObjectByName('kitchen-tucked-stools'),table=bounds(section.group.getObjectByName('kitchen-table')),sb=bounds(stools);
 assert.ok(sb.min.x>=table.min.x&&sb.max.x<=table.max.x&&sb.min.z>=table.min.z&&sb.max.z<=table.max.z&&sb.max.y<table.min.y);
 assert.equal(stools.children.filter(o=>o.name==='kitchen-stool-seat').length,2);
 assert.equal(stools.children.filter(o=>o.name==='kitchen-stool-leg').length,8);
 assert.ok(Math.abs(sb.min.y-(-3.2+.019))<1e-5,'stools bear on existing finish');
 assert.equal(section.targets.length,3);assert.equal(home.houseIdentityVerified,false);
 console.log('CIVITA-LOWER-ROOM-STUDY-OK',{vaultSegments:16,stools:2,protectedUpperRoom:true});
}

// MAYOR-193: material study confined to the cellar ceiling; periodic and nonconstant.
{
 const {cantinaRockTone}=await import('../web/civita-writer-home.js');
 const values=[];
 for(let i=0;i<24;i++)for(let j=0;j<24;j++){const x=i/24,z=j/24,t=cantinaRockTone(x,z);values.push(t);assert.ok(t>=0&&t<=1);assert.ok(Math.abs(t-cantinaRockTone(x+1,z))<1e-9);assert.ok(Math.abs(t-cantinaRockTone(x,z+1))<1e-9);}
 assert.ok(Math.max(...values)-Math.min(...values)>.2);
 const vault=section.group.getObjectByName('cantina-vault-study');assert.equal(vault.material,section.K.rockCut);assert.notEqual(vault.material,section.K.tufa);assert.equal(section.group.getObjectByName('ground-wall-rock').material,section.K.tufa);assert.equal(section.targets.length,3);
 console.log('CIVITA-CANTINA-ROCK-MATERIAL-OK');
}

// MAYOR-201: timber must not protrude through the interpretive rock-cut ceiling.
{
 const vault=section.group.getObjectByName('cantina-vault-study');
 const joists=section.group.children.filter(o=>o.name==='ground-ceiling-joist');
 assert.equal(joists.length,8);
 const crown=bounds(vault).max.y, underside=Math.min(...joists.map(o=>bounds(o).min.y));
 assert.ok(underside-crown>=.07,'retain clearance from all timber joists');
 assert.ok(crown>=-0.601&&crown<=-0.599,'interpretive crown below beams');
 for(const x of [-2.7,-1.93,-1.16,-.39]){
  const ray=new THREE.Raycaster(new THREE.Vector3(x,-1.6,-2.2),new THREE.Vector3(0,1,0));
  assert.equal(ray.intersectObjects([vault,...joists],false)[0]?.object,vault,'stone is the first visible ceiling surface');
 }
 console.log('CIVITA-CELLAR-TIMBER-CLEARANCE-OK',{crown,underside});
}

// MAYOR-208: six original vine branches supported by the existing arbor envelope.
{
 const woody=facade.group.getObjectByName('writer-terrace-vine-stems');
 assert.ok(woody&&woody.userData.interpretive&&woody.userData.physicalCollider===false);
 assert.equal(woody.children.length,6);assert.equal(woody.userData.branches,6);
 const bb=bounds(woody);assert.ok(bb.min.y>=.95&&bb.max.y<=2.85);
 assert.ok(bb.min.x>=-3.16&&bb.max.x<=-.04&&bb.min.z>=3.2&&bb.max.z<=4.95);
 for(const mesh of woody.children){assert.equal(mesh.name,'writer-vine-branch');assert.ok(mesh.geometry.attributes.position.count>0&&mesh.geometry.attributes.position.array.every(Number.isFinite));}
 console.log('CIVITA-WRITER-WOODY-VINE-OK',woody.children.length);
}

 // MAYOR-250: both aspect classes see the central barrel through the existing arch.
{
 const {cellarViewPose}=await import('../web/civita-cellar-view.js');
 const barrels=section.group.children.filter(o=>o.name==='cantina-barrel');
 assert.equal(barrels.length,3);
 const central=barrels.reduce((a,b)=>Math.abs(a.position.x+1.5)<Math.abs(b.position.x+1.5)?a:b);
 parent.updateMatrixWorld(true);
 const center=central.getWorldPosition(new THREE.Vector3());
 const arch=section.group.getObjectByName('cantina-arch');
 for(const aspect of [390/844,412/915,.75,1,1.6,2.4]){
  const p=cellarViewPose(aspect),camera=new THREE.PerspectiveCamera(p.fov,aspect,.05,200);
  camera.position.fromArray(p.pos);camera.lookAt(new THREE.Vector3(...p.target));camera.updateMatrixWorld(true);
  const projected=center.clone().project(camera);
  assert.ok(Math.abs(projected.x)<1&&Math.abs(projected.y)<1&&Math.abs(projected.z)<1,'central barrel in camera frustum');
  const direction=center.clone().sub(camera.position),ray=new THREE.Raycaster(camera.position,direction.clone().normalize(),0,direction.length());
  assert.equal(ray.intersectObject(arch,true).length,0,'arch does not hide the central barrel');
  assert.ok(Math.abs(p.pos[1]-p.target[1])<.25);
  // Project the full modeled stone surround, not just the barrel centre.
  for(const x of [-2.485,-.515])for(const y of [-3.2,-.79]){
   const corner=new THREE.Vector3(x,y,-1.19).project(camera);
   assert.ok(Math.abs(corner.x)<.96&&Math.abs(corner.y)<.96&&Math.abs(corner.z)<1,'cellar stone surround fits with margin');
  }
  assert.ok(p.pos[1]>-2.11&&p.pos[2]<1.6,'camera above chair backs and inside room');
 }
 for(const aspect of [0,-1,NaN,Infinity])assert.throws(()=>cellarViewPose(aspect),RangeError);
 console.log('CIVITA-CELLAR-FRAMING-OK');
}

// MAYOR-271: check actual transformed instance bounds, orientation and the
// conservative facade envelope. No foliage in the stair or ground arch.
{
 const canopy=facade.group.getObjectByName('arbor-vine-leaves');
 const m=new THREE.Matrix4(),normal=new THREE.Vector3(0,0,1);
 let horizontal=0;
 for(let i=0;i<canopy.count;i++){canopy.getMatrixAt(i,m);if(Math.abs(normal.clone().transformDirection(m).y)>.75)horizontal++;}
 assert.ok(horizontal>=canopy.count*.75,'existing canopy leaves shade terrace from above');
 assert.equal(canopy.castShadow,true);
 const cascade=facade.group.getObjectByName('writer-terrace-trailing-foliage');
 assert.ok(cascade.userData.interpretive&&cascade.userData.existingPlanter&&!cascade.userData.physicalCollider);
 const leaf=cascade.getObjectByName('trailing-vine-leaves');assert.equal(leaf.count,80);
 assert.equal(cascade.children.filter(o=>o.name==='trailing-vine-stem').length,5);
 const bb=bounds(cascade);assert.ok(bb.min.x>-2.25&&bb.max.x<-.95&&bb.min.y>.12&&bb.max.y<1.45&&bb.min.z>4.55&&bb.max.z<4.95,'trailing plant stays at centre coping, above arch and away from stair');
 assert.equal(home.houseIdentityVerified,false);assert.equal(section.targets.length,3);
 console.log('CIVITA-WRITER-TERRACE-CANOPY-OK',{horizontal,leaves:canopy.count,trailing:leaf.count});
}

// MAYOR-407: run the parcel evidence in the actual city data-regression gate.
{
 const {compareWriterParcelEvidence}=await import('../web/civita-parcel-evidence.mjs');
 const snapshot=JSON.parse(readFileSync(file('civita-osm-snapshot.json'),'utf8'));
 const walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
 const evidence=compareWriterParcelEvidence(snapshot,data,walks);
 assert.equal(evidence.identityVerified,false);
 assert.equal(evidence.raw.candidates[0].id,home.volumeId);
 assert.equal(evidence.walkingOffsetSensitivity.candidates[0].id,home.volumeId);
 assert.ok(Math.abs(evidence.raw.candidates[0].intersectionM2-20.308496)<.001);
 assert.ok(Math.abs(evidence.walkingOffsetSensitivity.candidates[0].intersectionM2-60.446034)<.001);
 console.log('CIVITA-WRITER-PARCEL-EVIDENCE',JSON.stringify(evidence));
}

// MAYOR-408: all core volumes and building-way evidence; no automatic identity assignment.
{
 const {cityBuildingCrosswalk,registerTwoAnchors}=await import('../web/civita-building-crosswalk.mjs');
 const snapshot=JSON.parse(readFileSync(file('civita-osm-snapshot.json'),'utf8'));
 const walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
 const c=cityBuildingCrosswalk(snapshot,data,walks);
 assert.equal(c.coreVolumeCount,61);assert.equal(c.osmWayCount,61);assert.equal(c.identityVerified,false);
 for(const s of [c.raw,c.walkingOffsetSensitivity]){
  assert.equal(s.reverse.length,61);assert.equal(s.rows.length,61);assert.equal(s.counts.verifiedIdentities,0);
  assert.ok(s.rows.every(r=>r.identityVerified===false&&r.candidates.every(v=>v.iou>0&&v.iou<=1+1e-9)));
  assert.ok(s.reverse.every(v=>v.identityVerified===false));
 }
 const a={id:'A',source:[0,0],target:[10,20]},b={id:'B',source:[2,0],target:[10,24]},q={id:'C',source:[0,3],target:[4,20.5]};
 const f=registerTwoAnchors([a,b],q);
 assert.equal(f.scale,2);assert.ok(Math.abs(f.angleRad-Math.PI/2)<1e-12);
 assert.deepEqual(f.holdoutProjected,[4,20]);assert.equal(f.holdoutErrorM,.5);assert.equal(f.identityVerified,false);
 assert.throws(()=>registerTwoAnchors([a,b],{...q,id:'A'}));assert.throws(()=>registerTwoAnchors([a,b],{...q,source:[1,0]}));
 console.log('CIVITA-CORE-SOURCE-CROSSWALK',JSON.stringify({core:c.coreVolumeCount,ways:c.osmWayCount,raw:c.raw.counts,walking:c.walkingOffsetSensitivity.counts,changedTop:c.changedTopWayIds.length,unmatchedRaw:c.raw.reverse.filter(v=>!v.ways.length).map(v=>v.id),unmatchedWalking:c.walkingOffsetSensitivity.reverse.filter(v=>!v.ways.length).map(v=>v.id)}));
}
