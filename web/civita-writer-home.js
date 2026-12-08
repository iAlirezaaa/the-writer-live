import {attachWriterPot} from './civita-writer-pot.mjs?v=mayor225';
/* MAYOR-085: the writer's house, built the way the rest of the town is built.
 *
 * MEASURED: the building it occupies (Regione Lazio DBGT volume, wall line, height, roof, ground).
 * INTERPRETIVE: which house this is, every opening, the outside stair and the room plan.
 * Stone, tile, window frames and doors are the town's own. The form of the street front follows reference
 * photographs of Civita houses; the rooms follow published descriptions of Lo Studio and Il Nuovo.
 *
 * Local frame in both builders: upper floor at y=0, ground floor at y=-3.2, room centre at the origin, street at +z.
 * The writer, the furniture and the room's click targets are never created or changed here.
 */
import {resolveRoof,roofHeightAt,drawTufa,drawTiles,weatheredWall} from './civita-buildings.js?v=mayor163-timber';
export const WRITER_HOME_VOLUME_SUFFIX='6750-253';
export const WRITER_HOME_PLAN=Object.freeze({
 source:'https://www.civitainstitute.org/496/lo-studio.html',
 secondarySource:'https://www.civitainstitute.org/498/2024/09/il-nuovo.html',
 interpretive:true,surveyedInterior:false,
 ground:['soggiorno con camino','cucina','bagnetto','cantina nel tufo'],
 upper:['camera e studio','biblioteca','bagno con doccia'],
 outside:['profferlo','pianerottolo su arco']
});
const STOREY=3.2,FACADE_Z=3.3,HINT=[82.4,-33.5],TILE=3.6,DOOR_W=1.12,DOOR_H=2.2,LANDING_DEPTH=1.5,STAIR_DEPTH=1;
const LANDING_X0=-3.05,LANDING_X1=-.15,STAIR_FOOT_X=4.45;
// Conservative plan envelope of the interpretive exterior stair, slab and coping (not a surveyed Lo Studio footprint).
export const WRITER_STAIR_ENVELOPE=Object.freeze({x0:LANDING_X0-.07,x1:STAIR_FOOT_X+.1,z0:FACADE_Z-.08,z1:FACADE_Z+LANDING_DEPTH+.1});
const CHIMNEY=[-2.3,-.2],WINDOWS={upper:[1.05,.95],kitchen:[2.55,1.5]};
export const FOOTING_DEPTH=4.2;

/* Picks the street wall of the surveyed wing and returns the placement of the 6x6 room behind it. */
export function anchorWriterHome(data,heightAt,surfaceHeightAt=heightAt){
 const volume=data?.volumes?.find(v=>String(v.id).endsWith(WRITER_HOME_VOLUME_SUFFIX));
 if(!volume)throw new Error('Surveyed writer building missing');
 let edge=null;
 volume.ring.forEach((a,i)=>{
  const b=volume.ring[(i+1)%volume.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(len<5.8)return;
  const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],d=Math.hypot(mid[0]-HINT[0],mid[1]-HINT[1]);
  if(!edge||d<edge.d)edge={a,b,len,mid,d,ox:volume.walls[i][0],oz:volume.walls[i][1]};
 });
 if(!edge||edge.d>8)throw new Error('Surveyed street wall not found');
 const x=edge.mid[0]-edge.ox*FACADE_Z,z=edge.mid[1]-edge.oz*FACADE_Z,yaw=Math.atan2(edge.ox,edge.oz);
 const sin=Math.sin(yaw),cos=Math.cos(yaw),world=(lx,lz)=>[x+lx*cos+lz*sin,z-lx*sin+lz*cos];
 // The floor sits on the highest ground under the house, so the slope never comes through it.
 let floor=-Infinity,street=Infinity;
 for(let lx=-3;lx<=3;lx+=1)for(let lz=-3;lz<=3;lz+=1){const h=heightAt(...world(lx,lz));if(Number.isFinite(h))floor=Math.max(floor,h);}
 for(let lx=-3;lx<=3;lx+=1){const h=heightAt(...world(lx,FACADE_Z+.9));if(Number.isFinite(h))street=Math.min(street,h);}
 if(!Number.isFinite(floor)||!Number.isFinite(street))throw new Error('No surveyed ground under the house');
 const base=floor+.04,chimney=world(...CHIMNEY),chimneyY=roofHeightAt(resolveRoof(volume),volume.eave_y,chimney[0],chimney[1])-base-STOREY;
 return {volumeId:volume.id,x,z,yawRadians:yaw,groundRelativeM:base,streetRelativeM:street,chimneyY,
  // Ground under a local point, in the local frame (upper floor = 0).
  groundAt:(lx,lz)=>heightAt(...world(lx,lz))-base-STOREY,
  // The source datum anchors the protected room; the rendered mesh controls exterior contacts.
  surfaceGroundAt:(lx,lz)=>surfaceHeightAt(...world(lx,lz))-base-STOREY,
  roofAt:(lx,lz)=>roofHeightAt(resolveRoof(volume),volume.eave_y,...world(lx,lz))-base-STOREY,
  facade:{a:edge.a,b:edge.b,lengthM:edge.len,ox:edge.ox,oz:edge.oz},eaveRelativeM:volume.eave_y,baseRelativeM:volume.base_y,heightM:volume.height_m,
  roof:volume.roof,world,measuredVolume:true,houseIdentityVerified:false};
}

function seeded(seed){let s=seed>>>0||1;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
function paint(THREE,draw,repeat=[1,1],size=1024){
 if(typeof document==='undefined')return null;
 const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size);
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(...repeat);
 if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
/* Inside walls: the town's own rubble under old limewash, worn through in places. */
function drawLimedStone(g,s){
 drawTufa(g,s,s);
 const r=seeded(37);
 for(let i=0;i<2600;i++){const R=s*(.02+r()*.06);g.fillStyle=`rgba(${228+r()*14|0},${216+r()*12|0},${192+r()*14|0},${.1+r()*.16})`;g.beginPath();g.ellipse(r()*s,r()*s,R,R*(.5+r()*.5),r()*3,0,7);g.fill();}
}
function drawCotto(g,s){
 const r=seeded(53),n=8,t=s/n;g.fillStyle='#5b3f2c';g.fillRect(0,0,s,s);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const k=r();
  g.fillStyle=`rgb(${150+k*42|0},${86+k*30|0},${58+k*20|0})`;g.fillRect(x*t+2,y*t+2,t-4,t-4);
  for(let i=0;i<30;i++){g.fillStyle=`rgba(${r()<.5?'60,32,20':'226,170,126'},${r()*.14})`;g.fillRect(x*t+r()*t,y*t+r()*t,1+r()*7,1+r()*4);}}
}
/* Ground floor: the same grey stone as the lanes, cut larger. */
function drawFlags(g,s){
 const r=seeded(71);g.fillStyle='#4c4a44';g.fillRect(0,0,s,s);
 const rows=7,rh=s/rows;
 for(let y=0;y<rows;y++){let x=-r()*90;while(x<s){const w=90+r()*130,k=r();
  g.fillStyle=`rgb(${128+k*34|0},${122+k*32|0},${110+k*28|0})`;g.fillRect(x+2.5,y*rh+2.5,w-5,rh-5);x+=w;}}
 for(let i=0;i<6000;i++){g.fillStyle=`rgba(${r()<.5?'40,38,32':'214,208,194'},${r()*.09})`;g.fillRect(r()*s,r()*s,1+r()*3,1+r()*2);}
}
function drawWood(g,s){
 const r=seeded(89);g.fillStyle='#5b432e';g.fillRect(0,0,s,s);
 for(let i=0;i<620;i++){const y=r()*s;g.strokeStyle=`rgba(${r()<.6?'30,20,12':'130,100,70'},${r()*.22})`;g.lineWidth=.5+r()*1.8;g.beginPath();g.moveTo(0,y);g.bezierCurveTo(s*.3,y+r()*18-9,s*.6,y+r()*18-9,s,y);g.stroke();}
}
function drawTileWall(g,s){
 const r=seeded(97),n=8,t=s/n;g.fillStyle='#a79f8e';g.fillRect(0,0,s,s);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const k=r();g.fillStyle=`rgb(${206+k*22|0},${200+k*22|0},${184+k*20|0})`;g.fillRect(x*t+1.5,y*t+1.5,t-3,t-3);}
}

// MAYOR-193: the Institute describes a medieval rock-cut cantina beneath Lo Studio.
// Original periodic tuff appearance; no measured vault shape or material sample is available.
export function cantinaRockTone(u,v){
 const wrap=(x,n)=>((x%n)+n)%n;
 const hash=(x,y,n)=>{const t=Math.sin(wrap(x,n)*127.1+wrap(y,n)*311.7+17.43)*43758.5453;return t-Math.floor(t);};
 const noise=n=>{const x=u*n,y=v*n,i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,s=t=>t*t*(3-2*t),mix=(p,q,t)=>p+(q-p)*t;
  return mix(mix(hash(i,j,n),hash(i+1,j,n),s(a)),mix(hash(i,j+1,n),hash(i+1,j+1,n),s(a)),s(b));};
 const broad=noise(4),grain=noise(28),pore=noise(96);
 return Math.max(0,Math.min(1,.24+.43*broad+.23*grain+.10*pore-.14*Math.max(0,(.28-pore)/.28)));
}
function drawCantinaRock(g,s){
 const img=g.createImageData(s,s);
 for(let y=0;y<s;y++)for(let x=0;x<s;x++){
  const t=cantinaRockTone(x/s,y/s),i=(y*s+x)*4;
  img.data[i]=Math.round(102+98*t);img.data[i+1]=Math.round(85+90*t);img.data[i+2]=Math.round(63+82*t);img.data[i+3]=255;
 }
 g.putImageData(img,0,0);
}

const kits=new WeakMap();
/* The same stone, tile and frames as every other house in the town. */
export function writerHomeMaterials(THREE){
 if(kits.has(THREE))return kits.get(THREE);
 const std=(o)=>new THREE.MeshStandardMaterial({roughness:.95,...o});
 const kit={
  tufa:weatheredWall(std({color:0xffffff,map:paint(THREE,(g,n)=>drawTufa(g,n,n)),roughness:.96})),
  rockCut:std({color:typeof document==='undefined'?0x9e886b:0xffffff,map:paint(THREE,drawCantinaRock,[1,1],256),roughness:1}),
  roofTile:std({color:0xffffff,map:paint(THREE,(g,n)=>drawTiles(g,n,n)),roughness:.88}),
  stucco:std({color:0xffffff,map:paint(THREE,drawLimedStone,[1.5,.9])}),
  limed:std({color:0xffffff,map:paint(THREE,drawLimedStone)}),
  cotto:std({color:0xffffff,map:paint(THREE,drawCotto,[1.5,1.5]),roughness:.72}),
  flags:std({color:0xffffff,map:paint(THREE,drawFlags,[1.4,1.4])}),
  chestnut:std({color:0xffffff,map:paint(THREE,drawWood,[1,1],512),roughness:.86}),
  tileWall:std({color:0xffffff,map:paint(THREE,drawTileWall,[1,1],512),roughness:.4}),
  peperino:std({color:0x8b8880}),
  iron:std({color:0x24231f,roughness:.6,metalness:.5}),
  copper:std({color:0xa8643c,roughness:.42,metalness:.65}),
  ceramic:std({color:0xe9e4d8,roughness:.3}),
  glass:std({color:0x2a2f33,roughness:.22,metalness:.25}),
  shutterWood:std({color:0x6d4a2f,roughness:.8}),doorWood:std({color:0x5b3a24,roughness:.8}),
  cloth:std({color:0x6e3a2c}),linen:std({color:0xcfc4ae}),soot:std({color:0x1b1815}),
  ember:new THREE.MeshStandardMaterial({color:0x2a0f06,emissive:0xff6a1e,emissiveIntensity:1.4,roughness:1}),
  leaf:std({color:0x4f6a33}),leafDark:std({color:0x3a5428}),
  clay:std({color:0xa2583c}),geranium:std({color:0xb5332e}),
 };
 kits.set(THREE,kit);return kit;
}

/* Boxes whose texture is the true size of the stones, not stretched to fit. */
function scaleBoxUV(g,w,h,d,tile,ox=0,oy=0){
 const uv=g.attributes.uv,dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
 for(let f=0;f<6;f++)for(let i=0;i<4;i++){const k=f*4+i;uv.setXY(k,uv.getX(k)*dims[f][0]/tile+ox,uv.getY(k)*dims[f][1]/tile+oy);}
 return g;
}
function tileUV(g,tile=TILE){const uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/tile,uv.getY(i)/tile);return g;}
function maker(THREE,group,K){
 const place=(m,x,y,z,name)=>{m.position.set(x,y,z);if(name)m.name=name;m.castShadow=true;m.receiveShadow=true;group.add(m);return m;};
 const box=(w,h,d,mat,x,y,z,name)=>place(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat),x,y,z,name);
 return {
  box,
  stone:(w,h,d,x,y,z,name)=>place(new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(w,h,d),w,h,d,TILE,x*.13,y*.17),K.tufa),x,y,z,name),
  limed:(w,h,d,x,y,z,name)=>place(new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(w,h,d),w,h,d,TILE,x*.11,z*.07),K.limed),x,y,z,name),
  cyl:(r0,r1,h,mat,x,y,z,name,seg=14)=>place(new THREE.Mesh(new THREE.CylinderGeometry(r0,r1,h,seg),mat),x,y,z,name),
  ball:(r,mat,x,y,z,name)=>place(new THREE.Mesh(new THREE.SphereGeometry(r,12,9),mat),x,y,z,name),
  extrude:(shape,depth,mat,z,name)=>{const m=new THREE.Mesh(tileUV(new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:18})),mat);m.position.z=z;m.name=name;m.castShadow=m.receiveShadow=true;group.add(m);return m;},
 };
}
// Continue the outer wall contour to the opening instead of starting a new subpath.
const archPath=(s,cx,y0,w,h,continueContour=false)=>{if(continueContour)s.lineTo(cx-w/2,y0);else s.moveTo(cx-w/2,y0);s.lineTo(cx-w/2,y0+h-w/2);s.absarc(cx,y0+h-w/2,w/2,Math.PI,0,true);s.lineTo(cx+w/2,y0);};
/* A wall with a round-headed opening. */
function archedWall(THREE,b,mat,{x0,x1,y0,y1,ax,aw,ah,z,depth=.24,name}){
 const s=new THREE.Shape();s.moveTo(x0,y0);archPath(s,ax,y0,aw,ah,true);s.lineTo(x1,y0);s.lineTo(x1,y1);s.lineTo(x0,y1);s.closePath();
 return b.extrude(s,depth,mat,z-depth/2,name||'arched-wall');
}
/* Wedge stones round an arch, each slightly different, as on the gate and the old stairs. */
function voussoirs(THREE,g,K,{cx,cy,r,band=.42,z,depth,count=13,name='voussoir'}){
 const rand=seeded(Math.round(cx*100+cy*10)+7);
 for(let i=0;i<count;i++){
  const a0=Math.PI*i/count+.012,a1=Math.PI*(i+1)/count-.012,k=band*(.92+rand()*.2),s=new THREE.Shape();
  s.moveTo(cx+Math.cos(a0)*r,cy+Math.sin(a0)*r);s.absarc(cx,cy,r,a0,a1,false);
  s.lineTo(cx+Math.cos(a1)*(r+k),cy+Math.sin(a1)*(r+k));s.absarc(cx,cy,r+k,a1,a0,true);s.closePath();
  const m=new THREE.Mesh(tileUV(new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:false,curveSegments:4})),K.tufa);m.position.z=z;m.name=name;m.castShadow=m.receiveShadow=true;g.add(m);
 }
}
/* The town's window: broad grey frame, recessed wood or glass. */
function townWindow(b,K,x,y,w,h,z,name,{closed=false}={}){
 b.box(w,h,.04,closed?K.shutterWood:K.glass,x,y+h/2,z+.015,name+'-pane');
 if(closed){
  b.box(.03,h,.02,K.shutterWood,x,y+h/2,z+.04,name+'-join');
  // Four face-mounted hinge straps overlap both the shutter and stone jamb.
  for(const side of [-1,1])for(const fraction of [.23,.77])
   b.box(.18,.065,.02,K.iron,x+side*w/2,y+h*fraction,z+.04,name+'-hinge');
 }
 else{b.box(.05,h,.03,K.shutterWood,x,y+h/2,z+.04,name+'-mullion');b.box(w,.05,.03,K.shutterWood,x,y+h*.62,z+.04,name+'-transom');}
 b.box(w+.5,.22,.16,K.peperino,x,y+h+.11,z+.07,'peperino-'+name+'-lintel');
 b.box(w+.56,.12,.22,K.peperino,x,y-.06,z+.09,'peperino-'+name+'-sill');
 for(const s of [-1,1])b.box(.24,h,.14,K.peperino,x+s*(w/2+.12),y+h/2,z+.06,'peperino-'+name+'-jamb');
}
/* The town's round-headed door. */
function townDoor(THREE,g,b,K,x,y,z,name,{w=DOOR_W,h=DOOR_H,fill=K.doorWood}={}){
 const leaf=new THREE.Shape();archPath(leaf,0,0,w,h);leaf.closePath();
 // Closed timber leaf: keep the original visible front at z+.05 and the click target.
 const door=new THREE.Mesh(new THREE.ExtrudeGeometry(leaf,{depth:.045,bevelEnabled:false,curveSegments:14}),fill);door.position.set(x,y,z+.005);door.name=name;door.castShadow=false;door.receiveShadow=true;g.add(door);
 // The inner arch touches the threshold, so it is not a polygon hole.
 // Trace the opening and outer arc as one contour; no sill is added.
 const F=w+.52,frame=new THREE.Shape(),spring=h-w/2;
 frame.moveTo(-F/2,0);archPath(frame,0,0,w,h,true);
 frame.lineTo(F/2,0);frame.lineTo(F/2,spring);
 frame.absarc(0,spring,F/2,0,Math.PI,false);frame.closePath();
 const m=new THREE.Mesh(tileUV(new THREE.ExtrudeGeometry(frame,{depth:.16,bevelEnabled:false,curveSegments:14})),K.peperino);m.position.set(x,y,z-.01);m.name='peperino-'+name+'-frame';m.castShadow=m.receiveShadow=true;g.add(m);
 return door;
}
function leaves(THREE,g,list,{radius=.15,canopy=false}={}){
 const colors=[0x4f7a2e,0x5f8a34,0x3f6a2a,0x6f9440,0x7c9c44],mesh=new THREE.InstancedMesh(new THREE.CircleGeometry(radius,5),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.75,side:THREE.DoubleSide}),Math.max(1,list.length));
 const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),p=new THREE.Vector3(),s=new THREE.Vector3(),c=new THREE.Color(),r=seeded(211);
 list.forEach((it,i)=>{e.set((canopy?-Math.PI/2:0)+(r()-.5)*.9,(r()-.5)*.9,r()*6.3);q.setFromEuler(e);p.set(...it);s.setScalar(.8+r()*.8);m.compose(p,q,s);mesh.setMatrixAt(i,m);mesh.setColorAt(i,c.setHex(colors[Math.floor(r()*colors.length)]));});
 mesh.count=list.length;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.frustumCulled=false;mesh.name='vine-leaves';g.add(mesh);
}

/* The chimney over the fireplace. It starts well inside the roof, so it is carried by it from every side. */
export function chimneyStackSpan(chimneyY,roofAt=null){
 if(!Number.isFinite(chimneyY))throw new TypeError('Invalid chimney roof height');
 const samples=[chimneyY];
 if(roofAt)for(const dx of [-.37,0,.37])for(const dz of [-.43,0,.43]){
  const h=roofAt(CHIMNEY[0]+dx,CHIMNEY[1]+dz);if(Number.isFinite(h))samples.push(h);
 }
 // The roof is still interpretive. Embed the entire stack below its local slope.
 return {base:Math.min(chimneyY-1.1,Math.min(...samples)-.70),top:Math.max(chimneyY+1.25,Math.max(...samples)+.95)};
}
export function buildWriterChimney(THREE,parent,{chimneyY,roofAt=null}){
 const K=writerHomeMaterials(THREE),g=new THREE.Group();g.name='civita-writer-chimney';parent.add(g);
 const b=maker(THREE,g,K),x=CHIMNEY[0],z=CHIMNEY[1],{base,top}=chimneyStackSpan(chimneyY,roofAt);
 // Recess only the exposed stack head. No verified flue or survey of the
 // interior exists; the lower stack, exterior dimensions and roof cap stay put.
 const recess=.32,openingW=.32,openingD=.44,headBase=top-recess-.005;
 b.stone(.74,top-recess-base,.86,x,(base+top-recess)/2,z,'chimney-stack');
 const ring=(w,d,y,h,part,stone)=>{
  const sw=(w-openingW)/2,sd=(d-openingD)/2;
  const add=(a,c,px,pz)=>stone?b.stone(a,h,c,px,y,pz,part):b.box(a,h,c,K.peperino,px,y,pz,part);
  for(const s of [-1,1]){
   add(sw,d,x+s*(openingW+sw)/2,z);
   add(openingW,sd,x,z+s*(openingD+sd)/2);
  }
 };
 ring(.74,.86,(headBase+top)/2,top-headBase,'chimney-throat-wall',true);
 ring(.98,1.1,top+.04,.09,'chimney-cap',false);
 g.userData.throatInterpretive=true;g.userData.throatRecessM=recess;g.userData.flueVerified=false;
 for(const s of [-1,1])b.box(.16,.30,.8,K.peperino,x+s*.26,top+.23,z,'chimney-pier');
 const cap=b.box(1.02,.09,1.16,K.roofTile,x,top+.38,z,'chimney-tile');cap.rotation.z=.05;
 // The gable behind the opened rooms: closes the space under the roof, following its real slope.
 if(roofAt){const s=new THREE.Shape();s.moveTo(-3.4,STOREY-.1);for(let lx=-3.4;lx<=3.401;lx+=.2)s.lineTo(lx,roofAt(lx,-3.4)-.04);s.lineTo(3.4,STOREY-.1);s.closePath();b.extrude(s,.3,K.tufa,-3.5,'rear-gable');}
 return g;
}

/* Level plinth spans sampled ground under the interpretive doorstep pot. */
export function groundPlanterSupport(groundAt,x,z,r=.20){
 const heights=[];for(const dx of [-r,0,r])for(const dz of [-r,0,r]){
  const y=groundAt(x+dx,z+dz);if(!Number.isFinite(y))return null;heights.push(y);
 }
 return {bottom:Math.min(...heights)-.04,top:Math.max(...heights)+.015,width:2*r};
}

/* What a passer-by sees on the surveyed street wall; the wall and roof behind it are the town's own.
 * Modelled on the houses in reference photographs: a stone stair against the wall, a landing carried on a
 * voussoir arch over the ground door, broad grey window frames, creeper. */
export function buildWriterFacade(THREE,parent,{storey=STOREY,groundAt=null,drop=0}={}){
 const K=writerHomeMaterials(THREE),g=new THREE.Group();g.name='civita-writer-facade';parent.add(g);
 g.userData.cityArchitectureEvidence={...WRITER_HOME_PLAN,measuredWalls:true,openingsInterpretive:true,physicalCollider:false};
 const b=maker(THREE,g,K),z=FACADE_Z,y0=-storey,ground=(x,zz=z+1)=>{const h=groundAt?.(x,zz);return Number.isFinite(h)?h:y0-drop;};
 const deep=Math.min(ground(-3,z+1),ground(0,z+1),ground(3,z+1),ground(4.5,z+1),y0)-1.2;
 // Landing on an arch, at the upper floor. The ground door sits in the arch.
 const lx0=LANDING_X0,lx1=LANDING_X1,lw=lx1-lx0,lc=(lx0+lx1)/2,ld=LANDING_DEPTH;
 const aw=1.9,archTop=-.62,ah=archTop-deep;
 archedWall(THREE,b,K.tufa,{x0:lx0,x1:lx1,y0:deep,y1:-.14,ax:lc,aw,ah,z:z+ld-.21,depth:.42,name:'landing-arch'});
 voussoirs(THREE,g,K,{cx:lc,cy:archTop-aw/2,r:aw/2,band:.46,z:z+ld+.0,depth:.06,name:'landing-voussoir'});
 b.stone(.3,-.14-deep,ld-.42,lx0+.15,(deep-.14)/2,z+(ld-.42)/2,'landing-side-wall');
 b.box(lw+.12,.16,ld+.12,K.peperino,lc,-.08,z+ld/2,'landing-slab');
 // Parapet in stone with a grey coping, as in the photographs; no ironwork.
 b.stone(lw,.92,.24,lc,.46,z+ld-.12,'landing-parapet');b.stone(.24,.92,ld-.24,lx0+.12,.46,z+(ld-.24)/2,'landing-parapet-side');
 b.box(lw+.1,.09,.34,K.peperino,lc,.96,z+ld-.12,'landing-coping');b.box(.34,.09,ld,K.peperino,lx0+.12,.96,z+ld/2,'landing-coping-side');
 // MAYOR-151: the Institute's Lo Studio description documents a vine-covered
 // terrace. This is a reversible interpretation of the existing landing only;
 // no measured arbor, house identity, entry route or upper room change.
 const arbor=new THREE.Group();arbor.name='writer-terrace-arbor';g.add(arbor);
 const ab=maker(THREE,arbor,K),postY=1.0,beamY=2.55,frontZ=z+ld-.12,wallZ=z+.035;
 const x0=lx0+.18,x1=lx1-.18,span=x1-x0;
 for(const x of [x0,x1]){
  ab.box(.10,beamY-postY,.10,K.chestnut,x,(postY+beamY)/2,frontZ,'arbor-post');
  ab.box(.095,.11,frontZ-wallZ+.09,K.chestnut,x,beamY,(frontZ+wallZ)/2,'arbor-side-beam');
 }
 ab.box(span+.12,.14,.11,K.chestnut,lc,beamY,wallZ,'arbor-wall-ledger');
 ab.box(span+.12,.14,.11,K.chestnut,lc,beamY,frontZ,'arbor-front-beam');
 for(let i=1;i<7;i++)ab.box(.055,.065,frontZ-wallZ+.06,K.chestnut,x0+span*i/7,beamY+.07,(frontZ+wallZ)/2,'arbor-rafter');
 const ar=seeded(151),vine=[];
 for(let i=0;i<320;i++){
  const x=x0+.08+ar()*(span-.16),zz=z+.27+ar()*(ld-.55);
  // Patchy canopy, with open sky between clusters; all leaves above the door.
  if(Math.sin(x*4.4)+Math.cos(zz*5.7)<-.55)continue;
  vine.push([x,beamY+.13+ar()*.07,zz]);
 }
 leaves(THREE,arbor,vine,{canopy:true});arbor.children.at(-1).name='arbor-vine-leaves';
 arbor.children.at(-1).castShadow=true;arbor.children.at(-1).receiveShadow=true;
 // MAYOR-208: the Institute terrace photo shows woody vine branches, not
 // disconnected foliage. Original geometry limited to existing support posts
 // and roof beams; no measured vine age, species or house identity claim.
 const woody=new THREE.Group();woody.name='writer-terrace-vine-stems';g.add(woody);
 const vineBark=new THREE.MeshStandardMaterial({color:0x67513a,roughness:.99});
 const branch=(points,radius)=>{
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,16,radius,6,false),vineBark);
  mesh.name='writer-vine-branch';mesh.castShadow=mesh.receiveShadow=true;woody.add(mesh);
 };
 for(const [x,sign] of [[x0,1],[x1,-1]]){
  branch([[x,postY+.02,frontZ+.037],[x+sign*.032,postY+.52,frontZ+.044],[x-sign*.03,postY+1.02,frontZ+.04],[x,beamY+.06,frontZ]],.034);
  branch([[x,beamY+.06,frontZ],[x+sign*span*.19,beamY+.12,frontZ-.04],[x+sign*span*.43,beamY+.15,frontZ-.09]],.025);
  branch([[x,beamY+.06,frontZ],[x+sign*.035,beamY+.14,(frontZ+wallZ)/2],[x+sign*.06,beamY+.12,wallZ+.10]],.021);
 }
 woody.userData={interpretive:true,source:'https://www.civitainstitute.org/496/lo-studio.html',photo:'https://www.civitainstitute.org/images/medium/233.jpg',physicalCollider:false,branches:woody.children.length};

 arbor.userData={interpretive:true,source:WRITER_HOME_PLAN.source,leafCount:vine.length,physicalCollider:false};
 // Doors.
 const doorX=lc,entrance=townDoor(THREE,g,b,K,doorX,y0,z,'civita-writer-front-door');
 const up=townDoor(THREE,g,b,K,lc,0,z,'writer-upper-door',{w:.98,h:2.2});
 for(let i=-1;i<=1;i+=2)for(let j=0;j<5;j++)b.ball(.018,K.iron,doorX+i*.34,y0+.35+j*.34,z+.063,'door-stud');
 // Face-mounted iron plate and loop: the old vertical cylinder floated off the leaf.
 const mount=b.cyl(.05,.05,.04,K.iron,doorX+.36,y0+1.05,z+.065,'door-ring-mount');mount.rotation.x=Math.PI/2;
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.045,.012,8,18),K.iron);
 ring.position.set(doorX+.36,y0+1.05,z+.092);ring.name='door-ring';ring.castShadow=true;ring.receiveShadow=true;g.add(ring);
 // Short flight from the lane up to the ground door, under the arch.
 // Render a fallback if necessary, but never certify synthetic terrain as surveyed.
 const flight=planGroundDoorFlight((x,zz)=>groundAt?.(x,zz),storey);
 const renderFlight=flight.terrainVerified?flight:planGroundDoorFlight(ground,storey);
 for(const step of renderFlight.steps){const {top}=step,bottom=Math.min(deep,top-.08);b.box(aw-.12,top-bottom,.25,K.peperino,step.x,(top+bottom)/2,step.z,'peperino-door-step');}
 g.userData.groundDoorFlight={...flight,renderUsesFallback:renderFlight!==flight};
 addGroundThreshold(b,K,storey);
 // Stair against the wall, one straight flight from the lane to the landing.
 const footX=STAIR_FOOT_X,footY=ground(footX,z+.5),steps=Math.ceil((0-footY)/.19),rise=-footY/steps,run=(footX-lx1)/steps,sd=STAIR_DEPTH;
 const wedge=new THREE.Shape();wedge.moveTo(lx1,deep);wedge.lineTo(footX,deep);wedge.lineTo(footX,footY);wedge.lineTo(lx1,0);wedge.closePath();
 b.extrude(wedge,sd,K.tufa,z,'profferlo-masonry');
 for(let i=0;i<steps;i++){const x=footX-(i+.5)*run,y=footY+(i+1)*rise;b.box(run+.04,.07,sd+.06,K.peperino,x,y-.035,z+sd/2,'profferlo-tread');b.stone(run,rise,sd,x,y-.07-rise/2,z+sd/2,'profferlo-riser');}
 const wall=new THREE.Shape(),ph=.92;wall.moveTo(lx1,0);wall.lineTo(footX,footY);wall.lineTo(footX,footY+ph);wall.lineTo(lx1,ph);wall.closePath();
 b.extrude(wall,.2,K.tufa,z+sd-.2,'profferlo-parapet');
 const cp=slopedCoping(lx1,footX,footY,ph);
 const coping=b.box(cp.length,.08,.3,K.peperino,cp.x,cp.y,z+sd-.1,'profferlo-coping');coping.rotation.z=cp.angle;
 // Windows: the same as the neighbours', and where the rooms inside have them.
 townWindow(b,K,WINDOWS.upper[0],WINDOWS.upper[1],.92,1.5,z,'bath-window',{closed:true});
 townWindow(b,K,WINDOWS.kitchen[0],y0+WINDOWS.kitchen[1],.62,.86,z,'kitchen-window');
 // Lantern, house tile, pots on the coping and the steps.
 b.box(.05,.05,.42,K.iron,lc+1.25,y0+2.3,z+.2,'lantern-arm');
 // Open framed lantern in the original envelope; panes are non-emissive.
 // The actual light schedule/photometry is not changed by this detail.
 const lantern=new THREE.Group();lantern.name='lantern';lantern.position.set(lc+1.25,y0+2.14,z+.38);g.add(lantern);
 const lb=maker(THREE,lantern,K);
 const pane=new THREE.MeshStandardMaterial({color:0xaaa89a,roughness:.28,transparent:true,opacity:.35,depthWrite:false});
 for(const side of [-1,1]){
  lb.box(.15,.025,.15,K.iron,0,side*.1175,0,'lantern-end');
  for(const other of [-1,1])lb.box(.015,.235,.015,K.iron,side*.0675,0,other*.0675,'lantern-post');
  lb.box(.124,.235,.008,pane,0,0,side*.0675,'lantern-pane').castShadow=false;
  lb.box(.008,.235,.124,pane,side*.0675,0,0,'lantern-pane').castShadow=false;
 }
 b.cyl(.019,.019,.035,K.iron,lc+1.25,y0+2.273,z+.38,'lantern-hanger');
 b.box(.26,.18,.02,K.ceramic,lc+1.15,y0+1.55,z+.02,'house-number-tile');
 for(const [x,flower] of [[lx0+.5,true],[lc,false],[lx1-.5,true]]){b.cyl(.14,.1,.2,K.clay,x,1.1,z+ld-.12,'landing-pot');attachWriterPot(THREE,g,K,x,1.2,z+ld-.12,.14,flower,'landing-plant',x);}
 // MAYOR-271: 2019 Institute program summary, p.4, documents trailing
 // foliage at the terrace coping. Interpretive cascade from the existing
 // central pot, not a new root, exact placement, or measured species.
 const cascade=new THREE.Group();cascade.name='writer-terrace-trailing-foliage';g.add(cascade);
 const trailing=[],bark=new THREE.MeshStandardMaterial({color:0x61513a,roughness:1});
 for(let k=-2;k<=2;k++){
  const points=[[lc+k*.028,1.25,z+ld-.08],[lc+k*.065,1.10,z+ld+.023]];
  for(let j=0;j<8;j++){
   const t=j/7,x=lc+k*(.07+.065*t)+.04*Math.sin(j*.9+k),y=1.02-.70*t+.045*Math.abs(k)*t,zz=z+ld+.025;
   points.push([x,y,zz]);
   for(const side of [-1,1])trailing.push([x+side*.055,y+.018*side,zz+.005]);
  }
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const stem=new THREE.Mesh(new THREE.TubeGeometry(curve,16,.012,5,false),bark);
  stem.name='trailing-vine-stem';cascade.add(stem);
 }
 leaves(THREE,cascade,trailing,{radius:.075});
 cascade.children.at(-1).name='trailing-vine-leaves';cascade.children.at(-1).castShadow=true;
 cascade.userData={interpretive:true,physicalCollider:false,existingPlanter:true,leafCount:trailing.length,source:'Civita Institute 2019 program summary p.4; terrace visual study'};
 const potX=lx1+.5,potZ=z+1.3,plinth=groundPlanterSupport(ground,potX,potZ),potY=plinth?.top??ground(potX,potZ);
 if(plinth)b.stone(plinth.width,plinth.top-plinth.bottom,plinth.width,potX,(plinth.top+plinth.bottom)/2,potZ,'door-pot-plinth');
 b.cyl(.2,.15,.36,K.clay,potX,potY+.18-.002,potZ,'door-pot');attachWriterPot(THREE,g,K,potX,potY+.358,potZ,.2,false,'door-plant');
 // Creeper over the far end of the wall. A leaf can reach .15*1.6=.24 m from its centre;
 // keep the complete kitchen aperture clear, not just the centres of the leaves.
 const r=seeded(431),list=[],[wx,wy]=WINDOWS.kitchen,margin=.24;
 for(let i=0;i<1500;i++){
  const x=1.95+r()*1.15,h=r(),top=storey*(.72+.28*Math.sin(x*5))*1.95,y=y0+h*top,zz=z+.06+r()*.1;
  if(Math.abs(x-wx)<=.62/2+margin&&y>=y0+wy-margin&&y<=y0+wy+.86+margin)continue;
  list.push([x,y,zz]);
 }
 leaves(THREE,g,list);
 const clickArea=b.box(6.4,6.4,.05,new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),0,0,z+1.7,'civita-writer-house-interactive-front');
 clickArea.castShadow=false;
 entrance.userData.writerExterior=true;up.userData.writerExterior=true;clickArea.userData.writerExterior=true;
 return {group:g,entrance,clickArea};
}

// Offset the coping along the wall normal, not vertically; 5mm overlap prevents a floating sloped cap.
export function slopedCoping(start,end,drop,parapetHeight){
 const angle=Math.atan2(drop,end-start),offset=.035;
 return {angle,length:Math.hypot(end-start,drop),x:(start+end)/2-Math.sin(angle)*offset,y:drop/2+parapetHeight+Math.cos(angle)*offset};
}

/* Shared interpretive threshold, visible in either exterior or cutaway, never both.
 * The interior floor ends at z=3.0; the first tread begins at z=3.375.
 */
export function groundDoorThreshold(storey=STOREY){
 const start=3,end=FACADE_Z+.09,top=-storey+.012,h=.12;
 return {x:(LANDING_X0+LANDING_X1)/2,y:top-h/2,z:(start+end)/2,w:DOOR_W,h,d:end-start};
}
function addGroundThreshold(b,K,storey){
 const t=groundDoorThreshold(storey);
 return b.box(t.w,t.h,t.d,K.peperino,t.x,t.y,t.z,'ground-door-threshold');
}

/* Use the actual outer edge of each candidate flight, not the unrelated z+1 sample.
 * Keep the existing 1.9m arch width and maximum six treads within the envelope.
 * Side grade is diagnostic: a flat flight cannot match arbitrary cross-slope.
 */
export function sampleGroundDoorTreads(groundAt,steps){
 const counts={clear:0,partial:0,buried:0,incomplete:0},treads=[];
 for(const step of steps){
  let finite=0,buried=0,max=-Infinity,min=Infinity;
  for(let i=0;i<=18;i++)for(let j=0;j<=5;j++){
   const h=groundAt(step.x-.89+1.78*i/18,step.z-.125+.25*j/5);
   if(!Number.isFinite(h))continue;
   finite++;const delta=step.top-h;min=Math.min(min,delta);max=Math.max(max,delta);if(delta<=1e-8)buried++;
  }
  const samples=114,status=finite!==samples?'incomplete':buried===0?'clear':buried===samples?'buried':'partial';
  counts[status]++;treads.push({status,samples,finite,buried,minClearanceM:finite?min:null,maxClearanceM:finite?max:null});
 }
 return {counts,treads,footprintVerified:steps.length>0&&counts.clear===steps.length};
}

// Diagnostic only: fit a doorway-aligned 0.8m strip without moving the door,
 // DEM, existing tread plan or protected room. Level intervals propagate backwards
 // from the street edge and then select descending levels from the threshold.
export function planGroundDoorEntryStrip(groundAt,steps,thresholdTop){
 if(!steps.length||!Number.isFinite(thresholdTop))return {status:'not-applicable',tested:0};
 const width=.8,rise=.19,eps=1e-8,clearance=.005;
 let tested=0;
 for(const offset of [0,-.08,.08,-.16,.16]){
  if(Math.abs(offset)+width/2>DOOR_W/2+eps)continue;
  tested++;const rows=[];
  for(const step of steps){
   const heights=[];
   for(let i=0;i<=8;i++)for(let j=0;j<=5;j++)heights.push(groundAt(step.x+offset+width*(i/8-.5),step.z-.125+.25*j/5));
   if(heights.some(h=>!Number.isFinite(h)))break;
   rows.push({lo:Math.max(step.top,Math.max(...heights)+clearance),hi:thresholdTop});
  }
  if(rows.length!==steps.length)continue;
  const last=steps.at(-1),edge=Array.from({length:9},(_,i)=>groundAt(last.x+offset+width*(i/8-.5),last.z+.125));
  if(edge.some(h=>!Number.isFinite(h)))continue;
  const end=rows.at(-1);end.lo=Math.max(end.lo,Math.max(...edge)+clearance);end.hi=Math.min(end.hi,Math.min(...edge)+rise);
  for(let i=rows.length-2;i>=0;i--){rows[i].lo=Math.max(rows[i].lo,rows[i+1].lo);rows[i].hi=Math.min(rows[i].hi,rows[i+1].hi+rise);}
  if(rows.some(r=>r.lo>r.hi+eps))continue;
  const tops=[];let prev=thresholdTop;
  for(const r of rows){const lo=Math.max(r.lo,prev-rise),hi=Math.min(r.hi,prev);if(lo>hi+eps)break;tops.push(lo);prev=lo;}
  if(tops.length!==steps.length)continue;
  return {status:'sampled-candidate',tested,width,offset,tops,edgeDropMin:prev-Math.max(...edge),edgeDropMax:prev-Math.min(...edge)};
 }
 return {status:'no-sampled-candidate',tested};
}

export function planGroundDoorFlight(groundAt,storey=STOREY){
 const x=(LANDING_X0+LANDING_X1)/2,z=FACADE_Z,y=-storey;
 const edge=n=>z+.325+(n-1)*.24;
 const initial=groundAt(x,z+1);
 if(!Number.isFinite(initial))return {steps:[],terrainVerified:false,treadFootprints:sampleGroundDoorTreads(groundAt,[])};
 let n=0,gap=0,outerZ=z+.325,terrainVerified=false;
 const firstGround=groundAt(x,outerZ);
 if(initial<y||(Number.isFinite(firstGround)&&firstGround<y)){
  for(let k=1;k<=6;k++){
   const at=edge(k),g=groundAt(x,at),d=y-g;
   if(Number.isFinite(g)&&d>0&&d/k<=.19+1e-9){n=k;gap=d;outerZ=at;terrainVerified=true;break;}
  }
  if(!n){gap=y-Math.min(initial,Number.isFinite(firstGround)?firstGround:initial);n=Math.min(6,Math.ceil(gap/.19));outerZ=edge(n);}
 }else{terrainVerified=Number.isFinite(groundAt(x,outerZ))&&groundAt(x,outerZ)>=y;}
 const steps=Array.from({length:n},(_,i)=>({x,z:z+.2+i*.24,top:y-i*gap/n}));
 const outerGround=[x-.89,x,x+.89].map(px=>groundAt(px,outerZ));
 const last=steps.at(-1)?.top??y;
 // Centre success is not whole-width walkability.
 const edgeSamples=Array.from({length:37},(_,i)=>{const px=x-.89+1.78*i/36;return {x:px,drop:last-groundAt(px,outerZ)};});
 const finite=edgeSamples.every(s=>Number.isFinite(s.drop));
 // A wide strip on the downhill side does not by itself align with the centred doorway.
 const doorSamples=[x-DOOR_W/2,...edgeSamples.filter(s=>Math.abs(s.x-x)<DOOR_W/2).map(s=>s.x),x+DOOR_W/2]
  .map(px=>last-groundAt(px,outerZ));
 const alignedDoorWidth=doorSamples.every(d=>Number.isFinite(d)&&d>=-1e-8&&d<=.19+1e-8);
 const minEdgeDrop=finite?Math.min(...edgeSamples.map(s=>s.drop)):null,maxEdgeDrop=finite?Math.max(...edgeSamples.map(s=>s.drop)):null;
 const fullWidthVerified=terrainVerified&&finite&&minEdgeDrop>=-1e-8&&maxEdgeDrop<=.19+1e-8;
 // Evaluate contiguous clear width on the real edge, without flattening the DEM or treating a narrow slot as a safe route.
 let current=0,maxApproachWidthM=0;
 for(let i=1;i<edgeSamples.length;i++){
  const acceptable=s=>Number.isFinite(s.drop)&&s.drop>=-1e-8&&s.drop<=.19+1e-8;
  current=acceptable(edgeSamples[i-1])&&acceptable(edgeSamples[i])?current+edgeSamples[i].x-edgeSamples[i-1].x:0;
  maxApproachWidthM=Math.max(maxApproachWidthM,current);
 }
 return {steps,outerZ,outerGround,terrainVerified,fullWidthVerified,treadFootprints:sampleGroundDoorTreads(groundAt,steps),entryStrip:planGroundDoorEntryStrip(groundAt,steps,groundDoorThreshold(storey).y+.06),minEdgeDrop,maxEdgeDrop,centerDrop:last-outerGround[1],crossSlopeM:Math.max(...outerGround)-Math.min(...outerGround),sampledClearEdgeWidthM:maxApproachWidthM,doorWidthAligned:alignedDoorWidth,doorWidthEdgeVerified:terrainVerified&&finite&&alignedDoorWidth};
}

/* The house opened along its street wall, inside its own surveyed walls and under its own roof. */
export function buildWriterHomeSection(THREE,parent,{storey=STOREY}={}){
 const K=writerHomeMaterials(THREE),g=new THREE.Group();g.name='civita-writer-home-section';parent.add(g);
 g.userData.plan=WRITER_HOME_PLAN;
 const b=maker(THREE,g,K),y0=-storey,H=storey,targets=[];
 const floor=(w,d,mat,x,z,y=y0,name='')=>{const f=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat);f.rotation.x=-Math.PI/2;f.position.set(x,y+.012,z);f.receiveShadow=true;f.name=name;g.add(f);return f;};
 // Preserve the authored UV/top plane; add only vertical finish edges down
 // 5mm into stone. No duplicate coplanar top or bottom triangles.
 const addFloorEdges=(f,w,d,mat,depth)=>{
  const backing=b.box(w,depth,d,mat,f.position.x,f.position.y-depth/2,f.position.z,f.name+'-backing');
  backing.material=Array(6).fill(mat);
  backing.geometry.groups=backing.geometry.groups.filter(q=>q.materialIndex!==2&&q.materialIndex!==3);
 };
 const finishFloor=(w,d,mat,x,z,name)=>{
  const f=floor(w,d,mat,x,z,y0+.012,name);
  addFloorEdges(f,w,d,mat,.017);
  return f;
 };
 // Footing in the rock; the lane falls away in front, so it shows there as a plinth.
 b.stone(6.8,FOOTING_DEPTH,6.8,0,y0-.02-FOOTING_DEPTH/2,0,'house-footing');
 b.box(7,.18,.26,K.peperino,0,y0-.09,3.42,'footing-course-front');
 for(const s of [-1,1])b.box(.26,.18,7,K.peperino,s*3.42,y0-.09,0,'footing-course-side');
 // Front-door steps belong to the terrain-aware facade builder only; do not duplicate that flight here.
 // The cutaway is mutually exclusive with the exterior; retain the same threshold seam.
 addGroundThreshold(b,K,storey);
 // Thick masonry; its cut ends are what shows at the section.
 b.stone(.34,H*2,6.68,-3.23,0,0,'tufa-section-left');b.stone(.34,H*2,6.68,3.23,0,0,'tufa-section-right');
 const WIN={x0:-1.6,x1:.4,y0:1,y1:2.5},cz=-3.23;
 b.stone(WIN.x0+3.4,H*2,.34,(-3.4+WIN.x0)/2,0,cz,'tufa-section-rear');b.stone(3.4-WIN.x1,H*2,.34,(WIN.x1+3.4)/2,0,cz,'tufa-section-rear');
 b.stone(WIN.x1-WIN.x0,H+WIN.y0,.34,(WIN.x0+WIN.x1)/2,(y0+WIN.y0)/2,cz,'tufa-section-rear');b.stone(WIN.x1-WIN.x0,H-WIN.y1,.34,(WIN.x0+WIN.x1)/2,(H+WIN.y1)/2,cz,'tufa-section-rear');
 // The rear opening as a stone two-light window, like the openings in the bell tower and gate.
 b.box(.36,WIN.y1-WIN.y0,.5,K.peperino,(WIN.x0+WIN.x1)/2,(WIN.y0+WIN.y1)/2,-3.08,'rear-window-pier');
 b.box(WIN.x1-WIN.x0+.5,.14,.56,K.peperino,(WIN.x0+WIN.x1)/2,WIN.y0-.07,-3.08,'peperino-rear-sill');
 b.box(WIN.x1-WIN.x0+.5,.24,.56,K.peperino,(WIN.x0+WIN.x1)/2,WIN.y1+.12,-3.08,'peperino-rear-lintel');
 for(const x of [WIN.x0-.12,WIN.x1+.12])b.box(.24,WIN.y1-WIN.y0,.5,K.peperino,x,(WIN.y0+WIN.y1)/2,-3.08,'peperino-rear-jamb');
 // Recessed two-light window: interpretive timber and glass, not a surveyed opening.
 // Keep the original masonry, central pier and opening dimensions unchanged.
 for(const [a,c] of [[WIN.x0,(WIN.x0+WIN.x1)/2-.18],[(WIN.x0+WIN.x1)/2+.18,WIN.x1]]){
  const x=(a+c)/2,w=c-a,cy=(WIN.y0+WIN.y1)/2,h=WIN.y1-WIN.y0,z=-3.23;
  for(const s of [-1,1]){
   b.box(.06,h+.02,.10,K.chestnut,x+s*(w/2-.02),cy,z,'rear-window-frame');
   b.box(w+.02,.06,.10,K.chestnut,x,cy+s*(h/2-.02),z,'rear-window-frame');
  }
  b.box(w-.065,h-.065,.025,K.glass,x,cy,z,'rear-window-pane');
 }
 // Chestnut joists with terracotta between them: how floors are carried here.
 b.box(6.4,.2,6.4,K.chestnut,0,-.16,0,'upper-floor-boards');
 const pianelle=floor(6.4,6.4,K.cotto,0,0,-.285);pianelle.rotation.x=Math.PI/2;pianelle.name='ground-ceiling-tiles';
 // Rear face of the cutaway wall is at z=-3.06: bury 120mm of each
 // timber in masonry while keeping the visible front cut unchanged at +3.05.
 for(let i=0;i<8;i++)b.box(.17,.26,6.23,K.chestnut,-2.7+i*.77,-.39,-.065,'ground-ceiling-joist');
 b.box(6.36,.3,.3,K.chestnut,0,-.42,-.6,'ground-ceiling-girder');
 const roofTiles=floor(6.4,6.4,K.cotto,0,0,H+.08);roofTiles.rotation.x=Math.PI/2;roofTiles.name='upper-ceiling-tiles';
 for(let i=0;i<7;i++)b.box(.15,.23,6.23,K.chestnut,-2.7+i*.9,H-.015,-.065,'upper-ceiling-rafter');
 for(let i=0;i<3;i++)b.box(6.36,.26,.26,K.chestnut,0,H-.2,-2.2+i*2.2,'upper-ceiling-beam');
 // Top remains y0+.012; footing ends at y0-.020. Fill the 32mm visible edge
 // and embed 5mm without duplicating the stone top triangles.
 const groundStone=floor(5.9,6,K.flags,0,0,y0,'ground-stone-floor');
 addFloorEdges(groundStone,5.9,6,K.flags,.037);
 // Ground floor: bare stone below, limewash worn thin; rooms open into each other through stone arches.
 // Close the 40mm gap to the underside of the upper boards with 5mm bearing.
 const top=-.255,wallH=top-y0;
 // Lo Studio documents traditional stucco interiors. This study assigns lime
 // finish only to the two inward-facing ground-floor side walls; stone cut
 // edges, rear rock wall, upper 6x6 room, furniture and openings stay intact.
 for(const side of [-1,1]){
  const wall=b.stone(.1,wallH,6,side*2.95,y0+wallH/2,0,side<0?'ground-wall-left':'ground-wall-right');
  wall.material=Array(6).fill(K.tufa);wall.material[side<0?0:1]=K.limed;
  wall.userData.finishStudy={interpretive:true,sourceUrl:WRITER_HOME_PLAN.source,areaM2:6*wallH,inwardFace:side<0?0:1};
 }
 b.stone(5.9,wallH,.1,0,y0+wallH/2,-2.95,'ground-wall-rock');
 const cross=(x,z0,z1,az,aw,name)=>{const w=new THREE.Group();w.position.set(x,0,(z0+z1)/2);w.rotation.y=Math.PI/2;g.add(w);const m=maker(THREE,w,K);const half=(z1-z0)/2;archedWall(THREE,m,K.limed,{x0:-half,x1:half,y0,y1:top,ax:-(az-(z0+z1)/2),aw,ah:2.3,z:0,depth:.26,name});voussoirs(THREE,w,K,{cx:-(az-(z0+z1)/2),cy:y0+2.3-aw/2,r:aw/2,band:.2,z:.13,depth:.03,count:9,name:name+'-voussoir'});};
 // Embed rear ends 25mm in the rock wall, without shifting the world-space arches.
 cross(.05,-2.925,3,.8,1.2,'partition-living-kitchen');
 cross(1.9,-2.925,3,1.95,.9,'partition-kitchen-bath');
 // Cotto sits over the stone subfloor, rather than fighting a coplanar surface.
 finishFloor(1.8,5.8,K.cotto,1,.05,'kitchen-cotto-floor');
 // Cellar cut in the rock behind the living room.
 // Extend the cellar partition 25mm into each adjacent masonry wall.
 // The opening, floor and all furniture stay at their original positions.
 archedWall(THREE,b,K.tufa,{x0:-2.925,x1:-.055,y0,y1:top,ax:-1.5,aw:1.45,ah:2.15,z:-1.35,depth:.32,name:'cantina-arch'});
 voussoirs(THREE,g,K,{cx:-1.5,cy:y0+2.15-.725,r:.725,band:.26,z:-1.19,depth:.04,count:11,name:'cantina-voussoir'});
 for(const [x,z] of [[-2.3,-2.3],[-1.5,-2.45],[-.7,-2.3]]){
  const barrel=b.cyl(.34,.34,.72,K.chestnut,x,y0+.46,z,'cantina-barrel',18);barrel.rotation.x=Math.PI/2;
  for(const k of [-.24,.24]){const hoop=b.cyl(.355,.355,.05,K.iron,x,y0+.46,z+k,'cantina-hoop',18);hoop.rotation.x=Math.PI/2;}
  for(const offset of [-.18,.18])b.box(.62,.14,.16,K.chestnut,x,y0+.07,z+offset,'cantina-chock');
 }
 for(let i=0;i<3;i++){b.cyl(.13,.17,.32,K.leafDark,-2.55+i*.34,y0+.17,-1.72,'cantina-demijohn');b.cyl(.03,.05,.14,K.leafDark,-2.55+i*.34,y0+.395,-1.72,'cantina-demijohn-neck');}
 const cantinaHit=b.box(1.45,2.1,.1,new THREE.MeshBasicMaterial({visible:false}),-1.5,y0+1.05,-1.14,'cantina-target');cantinaHit.castShadow=false;
 targets.push([cantinaHit,'p-care','سردابِ سنگی: بایگانی خانه']);
 // MAYOR-191: reversible vaulted ceiling study in the already authored lower cellar.
 // No original measured cellar section is available. Use the existing masonry bay only.
 // Surface faces inward/down; never cut the 6x6 room, arch, joists, or doorway.
 const vaultPositions=[],vaultUV=[],vx0=-2.90,vx1=-.08,vz0=-2.90,vz1=-1.51;
 const vaultSpring=y0+2.08,vaultCrown=-.60,vaultN=16;
 const vaultPoint=(i,z)=>{const t=i/vaultN;return [vx0+(vx1-vx0)*t,vaultSpring+(vaultCrown-vaultSpring)*Math.sin(Math.PI*t),z];};
 const vaultVertex=p=>{vaultPositions.push(...p);vaultUV.push((p[0]-vx0)/1.2,(p[2]-vz0)/1.2);};
 // Keep the entire stone ceiling below the retained joist underside (-.52).
 if(vaultCrown>vaultSpring&&vaultCrown<-.52){
  for(let i=0;i<vaultN;i++){
   const a=vaultPoint(i,vz0),c=vaultPoint(i+1,vz0),d=vaultPoint(i+1,vz1),e=vaultPoint(i,vz1);
   for(const v of [a,c,d,a,d,e])vaultVertex(v);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vaultPositions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(vaultUV,2));geo.computeVertexNormals();
  const vault=new THREE.Mesh(geo,K.rockCut);vault.name='cantina-vault-study';vault.receiveShadow=true;vault.castShadow=false;
  vault.userData={interpretive:true,surveyedInterior:false,physicalCollider:false,segments:vaultN,source:WRITER_HOME_PLAN.source,materialStudy:'rock-cut tuff, interpretive',materialReference:'https://www.civitainstitute.org/3599/committees.html'};
  g.add(vault);
 }
 // Living room: peperino fireplace under the chimney, chairs before it.
 const fz=CHIMNEY[1]+1.1,fx=-2.72;
 for(const s of [-1,1])b.box(.42,1.31,.22,K.peperino,fx,y0+.655,fz+s*.75,'fireplace-jamb');
 b.box(.52,.22,1.86,K.peperino,fx-.02,y0+1.41,fz,'fireplace-mantel');
 b.box(.1,1.3,1.3,K.soot,fx-.16,y0+.65,fz,'fireplace-back');
 b.box(.5,.08,1.5,K.peperino,fx+.05,y0+.04,fz,'fireplace-hearth');
 // Preserve the hood/mantel joint and close its 87mm visible ceiling gap.
 // The upper end overlaps the boards by 5mm; no claim about a real flue.
 const hoodBottom=y0+1.51,hoodTop=Math.max(hoodBottom+1.33,-.255);
 b.limed(.44,hoodTop-hoodBottom,1.44,fx-.05,(hoodBottom+hoodTop)/2,fz,'fireplace-hood');
 for(let i=0;i<3;i++){const log=b.cyl(.06,.07,.74,K.chestnut,fx+.02+(i%2)*.05,y0+.15+(i>1?.1:0),fz+(i-1)*.12,'fireplace-log',8);log.rotation.x=Math.PI/2;}
 const ember=b.box(.28,.05,.7,K.ember,fx+.02,y0+.1,fz,'fireplace-ember');ember.castShadow=false;
 const hearthHit=b.box(.5,1.6,1.7,new THREE.MeshBasicMaterial({visible:false}),fx,y0+.8,fz,'fireplace-target');hearthHit.castShadow=false;
 targets.push([hearthHit,'p-inner','کنار شومینه: پرسش‌ها و عادت‌ها']);
 for(const [x,z,rot] of [[-1.55,.1,.9],[-1.5,1.75,2.2]]){
  const chair=new THREE.Group();chair.position.set(x,y0,z);chair.rotation.y=rot;g.add(chair);const c=maker(THREE,chair,K);
  c.box(.66,.14,.62,K.cloth,0,.36,0,'chair-seat');c.box(.66,.62,.12,K.cloth,0,.68,-.27,'chair-back');
  // Stone finish is 12mm above datum; embed 5mm while retaining seat overlap.
  for(const s of [-1,1]){c.box(.1,.28,.62,K.chestnut,s*.34,.5,0,'chair-arm');for(const t of [-1,1])c.box(.06,.293,.06,K.chestnut,s*.28,.1535,t*.24,'chair-leg');}
 }
 b.cyl(.3,.3,.05,K.chestnut,-.98,y0+.48,.9,'side-table');b.cyl(.04,.08,.453,K.chestnut,-.98,y0+.2335,.9,'side-table-leg');
 // Keep the rug top unchanged and embed the underside 4.5mm into the finished stone.
 const rug=b.box(1.8,.02,2.3,K.cloth,-1.6,y0+.0175,.95,'living-rug');rug.castShadow=false;
 // Kitchen: stone counter against the rock, stove, table, copper on a rail.
 const cx=.98;
 // Leave the stove bay open: previously the stone and its worktop filled the stove volume.
 const counterLeft=cx-.85,counterRight=cx+.52-.28-.025,counterW=counterRight-counterLeft,counterX=(counterRight+counterLeft)/2;
 // Finished cotto is 24mm above the nominal floor; keep 5mm embed and
 // preserve all furniture top elevations, worktop and stove burner joints.
 const kitchenBase=.019;
 b.stone(counterW,.9-kitchenBase,.6,counterX,y0+(.9+kitchenBase)/2,-2.55,'kitchen-counter');
 b.box(counterW+.025,.07,.66,K.peperino,counterX-.0125,y0+.93,-2.55,'kitchen-counter-top');
 // Open, shallow ceramic basin above uncut stone worktop; interpretive, not measured.
 const sinkX=cx-.42,sinkZ=-2.55,sinkW=.5,sinkD=.38,rim=.035;
 b.box(sinkW,.025,sinkD,K.ceramic,sinkX,y0+.9705,sinkZ,'kitchen-sink');
 for(const s of [-1,1]){
  b.box(rim,.075,sinkD,K.ceramic,sinkX+s*(sinkW-rim)/2,y0+1.015,sinkZ,'kitchen-sink-rim');
  b.box(sinkW-2*rim,.075,rim,K.ceramic,sinkX,y0+1.015,sinkZ+s*(sinkD-rim)/2,'kitchen-sink-rim');
 }
 b.cyl(.025,.025,.006,K.iron,sinkX,y0+.984,sinkZ,'kitchen-sink-drain');
 b.cyl(.02,.02,.26,K.copper,cx-.42,y0+1.085,-2.72,'kitchen-tap');
 b.cyl(.018,.018,.18,K.copper,cx-.42,y0+1.2,-2.64,'kitchen-tap-spout').rotation.x=Math.PI/2;
 b.cyl(.018,.018,.065,K.copper,cx-.42,y0+1.175,-2.55,'kitchen-tap-nozzle');
 b.box(.56,.91-kitchenBase,.56,K.iron,cx+.52,y0+(.91+kitchenBase)/2,-2.55,'kitchen-stove');
 for(const [dx,dz] of [[-.14,-.12],[.14,-.12],[-.14,.12],[.14,.12]])b.cyl(.08,.08,.02,K.soot,cx+.52+dx,y0+.915,-2.55+dz,'kitchen-burner');
 // Open copper pot: preserve the existing 14-sided exterior, centre and burner bearing.
 const potProfile=[[0,-.085],[.12,-.085],[.14,.085],[.13,.085],[.11,-.071],[0,-.071]].map(([r,y])=>new THREE.Vector2(r,y));
 const potMesh=new THREE.Mesh(new THREE.LatheGeometry(potProfile,14),K.copper);
 potMesh.name='kitchen-pot';potMesh.position.set(cx+.38,y0+1.009,-2.67);potMesh.castShadow=potMesh.receiveShadow=true;g.add(potMesh);
 b.box(1.5,.03,.03,K.iron,cx,y0+2.05,-2.78,'kitchen-rail');
 for(const s of [-1,1])b.box(.045,.045,.16,K.iron,cx+s*.68,y0+2.05,-2.84,'kitchen-rail-bracket');
 // Interpretive shallow copper pans: keep the previous 14-sided exterior and hook bearing.
 for(let i=0;i<5;i++){
  const x=cx-.56+i*.28,r=.12-i*.012,base=.1-i*.012;
  b.box(.012,.2,.012,K.iron,x,y0+1.94,-2.78,'pan-hook');
  const profile=[[0,-.025],[base,-.025],[r,.025],[r-.008,.025],[base-.008,-.013],[0,-.013]];
  const pan=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([a,y])=>new THREE.Vector2(a,y)),14),K.copper);
  pan.name='hanging-pan';pan.position.set(x,y0+1.8,-2.76);pan.rotation.x=Math.PI/2;pan.castShadow=pan.receiveShadow=true;g.add(pan);
 }
 b.box(1.6,.05,.22,K.chestnut,cx,y0+2.4,-2.78,'kitchen-shelf');
 // Wall-mounted timber brackets bridge the gap to the rear masonry.
 for(const s of [-1,1])b.box(.07,.20,.23,K.chestnut,cx+s*.64,y0+2.28,-2.8,'kitchen-shelf-bracket');
 // Open shelf vessels: unchanged 14-sided exterior, shelf contact and material.
 const jarProfile=[[0,-0.06],[0.09,-0.06],[0.09,0.06],[0.081,0.06],[0.081,-0.046],[0,-0.046]].map(([r,y])=>new THREE.Vector2(r,y));
 for(let i=0;i<6;i++){
  const jar=new THREE.Mesh(new THREE.LatheGeometry(jarProfile,14),i%2?K.clay:K.ceramic);
  jar.name='kitchen-jar';jar.position.set(cx-.65+i*.26,y0+2.484,-2.78);jar.castShadow=jar.receiveShadow=true;g.add(jar);
 }
 b.box(1,.06,1.5,K.chestnut,cx,y0+.76,-.5,'kitchen-table');
 for(const sx of [-1,1])for(const sz of [-1,1])b.box(.07,.74-kitchenBase,.07,K.chestnut,cx+sx*.42,y0+(.74+kitchenBase)/2,-.5+sz*.66,'kitchen-table-leg');
 // Two reversible timber stools tucked completely inside the existing table footprint.
 // Interpretive everyday furniture, not documented furnishings or additional route obstacles.
 const stools=new THREE.Group();stools.name='kitchen-tucked-stools';stools.userData={interpretive:true,surveyedInterior:false,physicalCollider:false};g.add(stools);
 const sb=maker(THREE,stools,K);
 for(const zz of [-1.03,.03]){
  sb.box(.34,.055,.34,K.chestnut,cx,y0+.455,zz,'kitchen-stool-seat');
  for(const sx of [-1,1])for(const sz of [-1,1])sb.box(.045,.4135,.045,K.chestnut,cx+sx*.135,y0+.22575,zz+sz*.135,'kitchen-stool-leg');
  for(const sz of [-1,1])sb.box(.27,.035,.035,K.chestnut,cx,y0+.17,zz+sz*.135,'kitchen-stool-stretcher');
 }
 // Open ceramic shell: bottom, outer wall, lip, inner wall and basin floor.
 const bowlY=y0+.787,bowlX=cx+.1,bowlZ=-.7;
 const bowlProfile=[[0,0],[.075,0],[.14,.08],[.128,.08],[.065,.012],[0,.012]].map(([r,y])=>new THREE.Vector2(r,y));
 const fruitBowl=new THREE.Mesh(new THREE.LatheGeometry(bowlProfile,32),K.clay);fruitBowl.name='kitchen-bowl';fruitBowl.position.set(bowlX,bowlY,bowlZ);fruitBowl.castShadow=fruitBowl.receiveShadow=true;g.add(fruitBowl);
 for(let i=0;i<4;i++)b.ball(.032,i%2?K.geranium:K.leaf,bowlX+(i%2?1:-1)*.0335,bowlY+.042,bowlZ+(i>>1?1:-1)*.0335,'kitchen-fruit');
 b.box(.34,.08,.2,K.linen,cx-.1,y0+.828,-.15,'kitchen-bread');
 const kitchenHit=b.box(1.6,1.3,.8,new THREE.MeshBasicMaterial({visible:false}),cx,y0+1.3,-2.5,'kitchen-target');kitchenHit.castShadow=false;
 targets.push([kitchenHit,'p-planner','آشپزخانه: برنامهٔ روز']);
 // Half bath at the street end of the right-hand band.
 finishFloor(1,2.2,K.tileWall,2.45,1.9,'ground-bath-tile-floor');
 // Keep the visible tile face at x=2.88; embed 5mm into the side masonry.
 b.box(.025,1.2,2.2,K.tileWall,2.8925,y0+.6,1.9,'bath-tiles');
 // Interpretive ceramic fixture: a continuous hollow bowl and foot, not a solid cylinder.
 const wcProfile=[[0,0],[.12,0],[.12,.14],[.17,.22],[.205,.33],[.2,.4],[.16,.4],[.15,.34],[.115,.25],[.055,.19],[0,.19]];
 const wc=new THREE.Mesh(new THREE.LatheGeometry(wcProfile.map(([r,y])=>new THREE.Vector2(r,y)),40),K.ceramic);
 wc.name='wc-bowl';wc.position.set(2.55,y0+.02,1.48);wc.castShadow=wc.receiveShadow=true;g.add(wc);
 b.box(.22,.42,.32,K.ceramic,2.77,y0+.59,1.48,'wc-tank');
 b.box(.24,.025,.34,K.ceramic,2.77,y0+.801,1.48,'wc-tank-lid');
 // Closed solid cylinders hid the basin cavity. Build the ceramic wall and bottom as one lathed profile.
 const washbasin=(x,bottom,z,r,height,name)=>{
  const profile=[[0,0],[.08,0],[r*.83,height*.52],[r,height],[r-.055,height],[r-.08,height*.55],[.045,.035],[0,.035]];
  const mesh=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([a,y])=>new THREE.Vector2(a,y)),40),K.ceramic);
  mesh.name=name;mesh.position.set(x,bottom,z);mesh.castShadow=mesh.receiveShadow=true;g.add(mesh);
 };
 washbasin(2.62,y0+.71,2.45,.2,.14,'basin');b.cyl(.05,.08,.701,K.ceramic,2.62,y0+(.72+.019)/2,2.45,'basin-pedestal');
 // Mirror has a timber backing embedded in the masonry, above the tiled dado.
 b.box(.045,.59,.46,K.chestnut,2.889,y0+1.45,2.45,'basin-mirror-mount');
 b.box(.02,.55,.42,K.glass,2.858,y0+1.45,2.45,'basin-mirror');
 // Interpretive wall-side taps, mounted on the actual basin rims.
 const basinTap=(x,top,z,name,r)=>{
  b.cyl(.022,.027,.16,K.copper,x+r-.0275,top+.075,z,name);
  b.cyl(.019,.019,.23,K.copper,x+.065,top+.145,z,name+'-spout').rotation.z=Math.PI/2;
  b.cyl(.019,.019,.055,K.copper,x-.035,top+.125,z,name+'-nozzle');
 };
 basinTap(2.62,y0+.85,2.45,'ground-basin-tap',.2);
 // Upper bath: a low stone screen under the street window.
 const bz=2.35,bx=1.05,bw=1.6,bd=1.2;
 b.limed(bw,1.05,.1,bx,.525,bz-bd/2,'upper-bath-screen');
 for(const s of [-1,1])b.limed(.1,1.05,bd,bx+s*bw/2,.525,bz,'upper-bath-screen');
 // Extend tile backing to structural boards; preserve visible top and authored room floor.
 b.box(bw-.06,.095,bd-.06,K.tileWall,bx,-.0175,bz,'upper-bath-floor');
 // Recessed shower tray, with a low perimeter lip and separate drain.
 const tx=bx+.36,tz=bz+.1;
 b.box(.76,.032,.76,K.ceramic,tx,.044,tz,'upper-shower-tray');
 for(const side of [-1,1]){
  b.box(.04,.057,.76,K.ceramic,tx+side*.36,.0815,tz,'upper-shower-rim');
  b.box(.68,.057,.04,K.ceramic,tx,.0815,tz+side*.36,'upper-shower-rim');
 }
 b.cyl(.035,.035,.006,K.iron,tx,.061,tz,'upper-shower-drain');
 b.cyl(.015,.015,1.9,K.copper,bx+.7,.98,bz+.45,'upper-shower-riser');b.box(.26,.02,.02,K.copper,bx+.58,1.92,bz+.45,'upper-shower-arm');b.cyl(.08,.1,.03,K.copper,bx+.46,1.9,bz+.45,'upper-shower-head');
 // Mount the riser on the tiled floor and join the shower head to its arm.
 b.cyl(.045,.045,.025,K.copper,bx+.7,.037,bz+.45,'upper-shower-floor-flange');
 b.cyl(.025,.025,.035,K.copper,bx+.46,1.918,bz+.45,'upper-shower-head-collar');
 washbasin(bx-.45,.74,bz+.2,.18,.12,'upper-basin');b.cyl(.05,.08,.735,K.ceramic,bx-.45,(.76+.025)/2,bz+.2,'upper-basin-pedestal');
 basinTap(bx-.45,.86,bz+.2,'upper-basin-tap',.18);
 b.box(.14,.035,.045,K.copper,bx+.75,.8,bz+.45,'upper-shower-bracket');
 // Interpretive luminaires at existing ground-floor light locations.
 // Keep existing photometry and the protected upper study unchanged.
 for(const [x,y,z] of [[-1.5,y0+2.5,.8],[1,y0+2.4,-.3],[2.45,y0+2.3,1.9]]){
  const ceiling=-.273,shadeTop=y+.21,stemBottom=shadeTop-.005,stemTop=ceiling-.045;
  // Mount through the ceiling finish into the boards (underside -.26m).
  // Preserve the visible lower face and light/stem positions.
  const canopyBottom=ceiling-.05,canopyTop=-.255;
  b.cyl(.085,.085,canopyTop-canopyBottom,K.iron,x,(canopyBottom+canopyTop)/2,z,'ground-light-canopy');
  b.cyl(.012,.012,stemTop-stemBottom,K.iron,x,(stemTop+stemBottom)/2,z,'ground-light-stem');
  const shade=new THREE.Mesh(new THREE.CylinderGeometry(.045,.135,.18,20,1,true),K.copper);
  shade.name='ground-light-shade';shade.position.set(x,y+.12,z);shade.castShadow=shade.receiveShadow=true;g.add(shade);
  b.cyl(.045,.045,.015,K.iron,x,shadeTop-.005,z,'ground-light-cap');
 }
 for(const [x,y,z,i] of [[-1.5,y0+2.5,.8,6],[1,y0+2.4,-.3,5],[2.45,y0+2.3,1.9,2],[-1.5,y0+1.7,-2.2,2.5]]){
  const l=new THREE.PointLight(0xffc48a,i,7,1.8);l.position.set(x,y,z);l.castShadow=false;g.add(l);
 }
 const fire=new THREE.PointLight(0xff7a2e,3,4.5,1.8);fire.position.set(fx+.45,y0+.5,fz);g.add(fire);
 return {group:g,targets,K};
}
