import {ordinaryRoofTone} from './civita-ordinary-roof-tone.mjs?v=mayor350';
import {finishCitySurface} from './civita-surface-finish.js?v=mayor248';
/* MAYOR-082 — Civita buildings from the Regione Lazio survey.
 * MEASURED (per volume): footprint, ground level, eave level, height.
 * INTERPRETIVE (not in any open source): roof form, where each opening falls, stone and tile finish.
 * Interpretive parts are generated from each volume's stable seed, so they never change between loads, and
 * follow documented practice: tufa blocks, stone-framed small windows, low clay-tile roofs.
 * Alemanni's north elevation follows the cited photograph's visible pattern; its metric detailing is interpretive.
 */
const FLOOR_H=3.05, WINDOW_W=.92, WINDOW_H=1.42, DOOR_W=1.12, DOOR_H=2.2, WALL_TILE=3.6;
// Stone tones seen on Civita's fronts: honey tufa, grey-brown, warm ochre, weathered dark.
const WALL_TINTS=[[1.06,.98,.84],[.92,.9,.86],[1.1,.94,.74],[.82,.76,.68],[1.0,.92,.8],[.96,.86,.72]];
const ROOF_TINTS=[[1.08,.96,.86],[.94,.9,.86],[1.16,.94,.76],[.84,.8,.76]];

/* MAYOR-141. The OSM name is aligned to this measured volume, not used to reshape it.
 * Pro Loco's north-elevation photograph establishes three tiers, seven principal
 * windows, seven attic windows, and the two entrance positions. No photo pixels
 * are included as textures. Sizes, spacing, frame profiles and depth are interpretive. */
export const ALEMANNI_FACADE_REFERENCE=Object.freeze({
 volumeId:'VT334_0000036776-300',edge:1,name:'Palazzo Alemanni',
 sourceUrl:'https://www.prolocobagnoregio.it/2022/02/15/palazzo-alemanni-mazzocchi/',
 photographUrl:'https://www.prolocobagnoregio.it/wp-content/uploads/2022/02/palazzo-alemanni-720x380.jpg',
 identityMatch:'Aligned OSM named place inside survey footprint; geometric inference',
 observedTiers:3,principalWindows:7,atticWindows:7,metricDetailsInterpretive:true,
});

function rng(seed){let s=seed>>>0||1;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}

// MAYOR-194: San Donato's square campanile has a low hipped tiled crown in aerial views.
// Pro Loco confirms square plan. Exact pitch and overhang remain interpretive; retain surveyed eave and ring.
export const BELL_ROOF_ID='VT334_0000034072-003';
export function planBellRoof(v){
 if(v.id!==BELL_ROOF_ID||v.ring.length<3)return null;
 const ring=v.ring,c=ring.reduce((s,p)=>[s[0]+p[0]/ring.length,s[1]+p[1]/ring.length],[0,0]);
 const signed=ring.map((a,i)=>{const b=ring[(i+1)%ring.length];return (a[0]-c[0])*(b[1]-c[1])-(a[1]-c[1])*(b[0]-c[0]);});
 if(!signed.every(s=>s>1e-6)&&!signed.every(s=>s< -1e-6))return null;
 const scale=1.08,rise=1.05,eave=v.eave_y+.04;
 const outer=ring.map(p=>[c[0]+(p[0]-c[0])*scale,c[1]+(p[1]-c[1])*scale]);
 return {outer,center:c,eave,apex:eave+rise,wallTop:eave+rise*(1-1/scale),interpretive:true};
}
function addBellRoof(batch,v,plan){
 const {outer,center,eave,apex,wallTop}=plan,peak=[center[0],apex,center[1]],uv=p=>[(p[0]-center[0])/1.6,(p[2]-center[1])/1.6];
 for(let i=0;i<outer.length;i++){
  const j=(i+1)%outer.length,a=outer[i],b=outer[j],A=[a[0],eave,a[1]],B=[b[0],eave,b[1]];
  const cross=(b[0]-a[0])*(center[1]-a[1])-(b[1]-a[1])*(center[0]-a[0]);
  if(cross<0)batch.tri(A,B,peak,uv(A),uv(B),uv(peak));else batch.tri(B,A,peak,uv(B),uv(A),uv(peak));
  const p=v.ring[i],q=v.ring[j],P=[p[0],wallTop,p[1]],Q=[q[0],wallTop,q[1]];
  // Seal the eave against the original flat-topped survey wall; no generic gable, ridge or chimney.
  batch.quad([p[0],v.eave_y,p[1]],[q[0],v.eave_y,q[1]],Q,P,[0,0],[1,0],[1,1],[0,1]);
  batch.quad(A,B,[b[0],eave-.12,b[1]],[a[0],eave-.12,a[1]],[0,0],[1,0],[1,1],[0,1]);
  batch.quad([a[0],eave-.12,a[1]],[b[0],eave-.12,b[1]],[q[0],v.eave_y,q[1]],[p[0],v.eave_y,p[1]],[0,0],[1,0],[1,1],[0,1]);
 }
}

// MAYOR-206: original interpretive roof trial; survey footprint and eave unchanged.
export const DETACHED_HIP_IDS=Object.freeze(['VT334_0000036748-251','VT334_0000036749-252','VT334_0000036754-259']);
export function planDetachedHip(v,slope){
 if(!DETACHED_HIP_IDS.includes(v.id)||v.ring.length!==4||v.walls.some(w=>w[2]!=null)||!Number.isFinite(slope)||slope<=0)return null;
 const r=v.ring,cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const signs=r.map((a,i)=>cross(a,r[(i+1)%4],r[(i+2)%4]));
 if(!signs.every(x=>x>1e-5)&&!signs.every(x=>x< -1e-5))return null;
 const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
 const i=len(r[0],r[1])+len(r[2],r[3])<=len(r[1],r[2])+len(r[3],r[0])?0:1;
 const [A,B,C,D]=[0,1,2,3].map(k=>r[(i+k)%4]),m=mid(A,B),n=mid(C,D),l=len(m,n),w=(len(A,B)+len(C,D))/2;
 if(l<.5||w<.5)return null;
 const t=Math.min(.44,w/(2*l)),p=[m[0]+(n[0]-m[0])*t,m[1]+(n[1]-m[1])*t],q=[n[0]+(m[0]-n[0])*t,n[1]+(m[1]-n[1])*t];
 const rise=Math.min(2.2,slope*w/2),V=(a,y=0)=>[a[0],y,a[1]],P=V(p,rise),Q=V(q,rise);
 return {rise,ridge:[p,q],triangles:[[V(A),V(B),P],[V(B),V(C),Q],[V(B),Q,P],[V(C),V(D),Q],[V(D),V(A),P],[V(D),P,Q]],interpretive:true};
}
export function detachedHipHeight(hip,x,z){
 for(const [a,b,c] of hip.triangles){
  const d=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(d)<1e-10)continue;
  const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/d,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/d;
  if(u>=-1e-6&&v>=-1e-6&&u+v<=1+1e-6)return Math.max(0,u*a[1]+v*b[1]+(1-u-v)*c[1]);
 }return 0;
}

export function roofHeightAt(roof,eave,x,z){
 if(roof.hip)return eave+detachedHipHeight(roof.hip,x,z);
 const [cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx;
 const d=Math.abs((x-cx)*nx+(z-cz)*nz);
 return eave+roof.slope*(roof.dmax-d);
}

// MAYOR-203: bounded low-roof silhouette trial on explicit surveyed volumes.
// Measured ring/eave stay; ridge and cap are interpretive. Never override an admissible roof-point rise.
export const BROAD_ROOF_STUDY_IDS=Object.freeze(["VT334_0000036756-263","VT334_0000036757-268","VT334_0000036765-276","VT334_0000036766-277","VT334_0000036768-279","VT334_0000036774-295","VT334_0000036775-297","VT334_0000036776-299","VT334_0000036777-305"]);
export const BROAD_ROOF_FALLBACK_RISE=2.2;
/* A measured point on the roof fixes the ridge, when one exists; otherwise the usual pitch stands. */
export function resolveRoof(volume,{detachedHipStudy=true}={}){
 const roof={...volume.roof};
 if(planBellRoof(volume)){roof.slope=0;return roof;}
 const rise=volume.roof_point_y==null?null:volume.roof_point_y-volume.eave_y;
 if(rise!==null&&rise>.5&&rise<5&&roof.dmax>.5)roof.slope=Math.min(.55,Math.max(.14,rise/roof.dmax));
 else if(BROAD_ROOF_STUDY_IDS.includes(volume.id)&&roof.dmax>0&&roof.slope*roof.dmax>BROAD_ROOF_FALLBACK_RISE){
  roof.slope=BROAD_ROOF_FALLBACK_RISE/roof.dmax;
 }
 const hip=detachedHipStudy?planDetachedHip(volume,roof.slope):null;if(hip)roof.hip=hip;
 return roof;
}

class Batch{
 constructor(){this.p=[];this.n=[];this.uv=[];this.c=[];this.styles=[];this.style=0;this.tint=[1,1,1];}
 tri(a,b,c,ua,ub,uc){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
  this.p.push(...a,...b,...c);this.n.push(nx,ny,nz,nx,ny,nz,nx,ny,nz);this.uv.push(...ua,...ub,...uc);this.c.push(...this.tint,...this.tint,...this.tint);this.styles.push(this.style,this.style,this.style);
 }
 quad(a,b,c,d,ua,ub,uc,ud){this.tri(a,b,c,ua,ub,uc);this.tri(a,c,d,ua,uc,ud);}
 geometry(THREE){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
  g.setAttribute('masonryStyle',new THREE.Float32BufferAttribute(this.styles,1));
  return g;
 }
}

/* The lowest ground along a building's walls and just outside them. */
export function wallFoot(v,heightAt){
 let low=v.base_y-1.2;
 v.ring.forEach((a,i)=>{
  const b=v.ring[(i+1)%v.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),[ox,oz]=v.walls[i];
  // Include the terminal vertex with THIS edge's outward normal, not just the next edge's normal.
  for(let step=0;step<=Math.ceil(len);step++)for(const d of [0,.6,1.2]){
   const f=len?Math.min(step,len)/len:0,g=heightAt(a[0]+(b[0]-a[0])*f+ox*d,a[1]+(b[1]-a[1])*f+oz*d);
   if(Number.isFinite(g)&&g-.6<low)low=g-.6;
  }
 });
 return low;
}

// Source interpolation controls authored opening heights; rendered support is a separate lower bound.
export function renderedWallFoot(v,heightAt,surfaceHeightAt=heightAt){
 const sourceFoot=wallFoot(v,heightAt);
 let foot=sourceFoot,samples=0,missing=0,missingCentre=0,missingBounds=null;
 v.ring.forEach((a,i)=>{
  const b=v.ring[(i+1)%v.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),[ox,oz]=v.walls[i];
  const n=Math.max(1,Math.ceil(len/.5));
  for(let k=0;k<=n;k++)for(const d of [0,.6,1.2]){
   const f=k/n,x=a[0]+(b[0]-a[0])*f+ox*d,z=a[1]+(b[1]-a[1])*f+oz*d,g=surfaceHeightAt(x,z);
   if(Number.isFinite(g)){foot=Math.min(foot,g-.6);samples++;}else{
    missing++;if(d===0)missingCentre++;
    if(!missingBounds)missingBounds=[x,z,x,z];else{missingBounds[0]=Math.min(missingBounds[0],x);missingBounds[1]=Math.min(missingBounds[1],z);missingBounds[2]=Math.max(missingBounds[2],x);missingBounds[3]=Math.max(missingBounds[3],z);}
   }
  }
 });
 return {foot,sourceFoot,samples,missing,missingCentre,missingBounds};
}

const insideRing=(x,z,ring)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};

/* MAYOR-141. Existing interpretive openings become holes in the surveyed wall.
 * Recess depth is a visual construction detail, never a measured wall thickness.
 * Reject a hole if its complete reveal would leave an irregular source footprint. */
export function planFacadeRecesses(v,roof,openings,depth=.22,occluded=()=>false){
 const base=v.foot??v.base_y-1.2,plans=[];
 for(const opening of openings){
  const w=opening.w??DOOR_W,h=opening.h??DOOR_H,sx=Math.sin(opening.yaw),sz=Math.cos(opening.yaw);
  for(let edge=0;edge<v.ring.length;edge++){
   const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1e-8)continue;
   const tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len,[ox,oz]=v.walls[edge];
   const along=(opening.x-a[0])*tx+(opening.z-a[1])*tz,away=Math.abs((opening.x-a[0])*tz-(opening.z-a[1])*tx);
   if(away>1e-5||sx*ox+sz*oz<.99||along-w/2<.06||along+w/2>len-.06||opening.y<base+.01)continue;
   const left=along-w/2,right=along+w/2,bottom=opening.y,top=bottom+h;
   let contour;
   if(opening.kind==='door'&&opening.arched){
    const radius=w/2,spring=bottom+h-radius;contour=[[left,bottom],[right,bottom],[right,spring]];
    for(let step=1;step<=20;step++){const angle=step*Math.PI/20;contour.push([along+Math.cos(angle)*radius,spring+Math.sin(angle)*radius]);}
   }else contour=[[left,bottom],[right,bottom],[right,top],[left,top]];
   if(contour.some(([t,y])=>y>roofHeightAt(roof,v.eave_y,a[0]+tx*t,a[1]+tz*t)-.04))continue;
   if([left,along,right].some(t=>[.025,depth+.015].some(d=>!insideRing(a[0]+tx*t-sx*d,a[1]+tz*t-sz*d,v.ring))))continue;
   // Eave-only adjacency can miss a neighbour's sloping gable. Keep those old
   // surface details until that shared facade can be reconstructed explicitly.
   if([left+.015,along,right-.015].some(t=>[bottom+.015,(bottom+top)/2,top-.015].some(y=>[-.025,.025,depth-.01].some(d=>occluded(a[0]+tx*t-sx*d,y,a[1]+tz*t-sz*d)))))continue;
   if(plans.some(p=>p.edge===edge&&right>p.left-.02&&left<p.right+.02&&top>p.bottom-.02&&bottom<p.top+.02))continue;
   plans.push({opening,volumeId:v.id,edge,depth,contour,left,right,bottom,top});break;
  }
 }
 return plans;
}

function addFacadeWall(THREE,batch,reveals,a,b,normal,roof,eave,base,uvBase,run,plans){
 const normalLength=Math.hypot(normal[0],normal[1]);normal=[normal[0]/normalLength,normal[1]/normalLength];
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len;
 const [cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx,sa=(a[0]-cx)*nx+(a[1]-cz)*nz,sb=(b[0]-cx)*nx+(b[1]-cz)*nz;
 const outer=[[0,base],[len,base],[len,roofHeightAt(roof,eave,...b)]];
 if(sa*sb<0){const t=sa/(sa-sb),x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;outer.push([len*t,roofHeightAt(roof,eave,x,z)]);}
 outer.push([0,roofHeightAt(roof,eave,...a)]);
 const holes=plans.map(p=>p.contour),points=[...outer,...holes.flat()],v2=p=>new THREE.Vector2(...p),world=([t,y],d=0)=>[a[0]+tx*t-normal[0]*d,y,a[1]+tz*t-normal[1]*d];
 const uv=([t,y])=>[(run+t)/WALL_TILE,(y-uvBase)/WALL_TILE],orientation=tx*normal[1]-tz*normal[0];
 for(const ids of THREE.ShapeUtils.triangulateShape(outer.map(v2),holes.map(h=>h.map(v2)))){
  const [p,q,r]=ids.map(i=>points[i]),cross=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  if(cross*orientation>0)batch.tri(world(p),world(q),world(r),uv(p),uv(q),uv(r));
  else batch.tri(world(p),world(r),world(q),uv(p),uv(r),uv(q));
 }
 for(const plan of plans){
  plan.opening.recessDepth=plan.depth;
  plan.opening.facadeSourceVolumeId=plan.volumeId;
  const shape=plan.contour;
  for(let i=0;i<shape.length;i++){
   const p=shape[i],q=shape[(i+1)%shape.length],span=Math.hypot(q[0]-p[0],q[1]-p[1]);
   // These short returns, including the sill/threshold, give the facade real depth.
   reveals.quad(world(p),world(q),world(q,plan.depth),world(p,plan.depth),[0,0],[span,0],[span,plan.depth],[0,plan.depth]);
  }
 }
}

function addWalls(batch,v,roof,floor=null,facade=null){
 const ring=v.ring,base=floor??v.foot??v.base_y-1.2,uvBase=floor??v.sourceFoot??base;
 const [cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx;
 let run=0;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],o=v.walls[i];
  batch.style=facade?.styleForEdge?.(i)??0;
  const holes=facade?.plans.filter(p=>p.edge===i);
  if(holes?.length){addFacadeWall(facade.THREE,batch,facade.reveals,a,b,o,roof,v.eave_y,base,uvBase,run,holes);run+=Math.hypot(b[0]-a[0],b[1]-a[1]);continue;}
  const pts=[a];
  // A wall crossing the ridge line gets a vertex there, so the gable rises to a point.
  const sa=(a[0]-cx)*nx+(a[1]-cz)*nz,sb=(b[0]-cx)*nx+(b[1]-cz)*nz;
  if(sa*sb<0){const t=sa/(sa-sb);pts.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}
  pts.push(b);
  for(let k=0;k<pts.length-1;k++){
   const p=pts[k],q=pts[k+1],len=Math.hypot(q[0]-p[0],q[1]-p[1]);
   const tp=roofHeightAt(roof,v.eave_y,p[0],p[1]),tq=roofHeightAt(roof,v.eave_y,q[0],q[1]);
   const A=[p[0],base,p[1]],B=[q[0],base,q[1]],C=[q[0],tq,q[1]],D=[p[0],tp,p[1]];
   const outward=(q[0]-p[0])*o[1]-(q[1]-p[1])*o[0]>0;
   const u0=run/WALL_TILE,u1=(run+len)/WALL_TILE,w=y=>(y-uvBase)/WALL_TILE;
   if(outward)batch.quad(A,B,C,D,[u0,w(base)],[u1,w(base)],[u1,w(tq)],[u0,w(tp)]);
   else batch.quad(B,A,D,C,[u1,w(base)],[u0,w(base)],[u0,w(tp)],[u1,w(tq)]);
   run+=len;
  }
 }
}

// MAYOR-153: shared physical slope-distance tile coordinates; the existing
// surveyed envelope and protected home/landmark finish remain unchanged.
export function streetRoofUV(v,roof,x,z){
 const [cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx;
 const u=((x-cx)*dx+(z-cz)*dz)/1.6;
 const d=(x-cx)*nx+(z-cz)*nz;
 const phase=((v.seed>>>0)%31)/31;
 return [u+phase,Math.abs(d)*Math.hypot(1,roof.slope)/1.6+phase];
}
// MAYOR-372: keep the existing metric roof tile projection on small ordinary
// gables as well as tall street-row buildings. No source elevation, roof form,
// material identity or protected landmark is changed.
export function ordinaryGableSurfaceStudy(v,roof){
 return !streetRowEligible(v)&&!roof.hip&&Number.isFinite(roof.slope)&&roof.slope>0&&
  v.height_m>=2.2&&v.height_m<5.2&&v.area_m2>=20&&
  v.ring.some(([x,z])=>x>=-126&&x<=180&&z>=-112&&z<=85)&&
  !/0000036750-253$|0000036770-28[45]$|0000036776-30[01]$|0000040709-|0000034072-003$|0000036755-260$/.test(v.id)&&
  v.id!==ALEMANNI_FACADE_REFERENCE.volumeId&&v.id!==PRIEST_FRONT_STUDY.volumeId;
}
// Conservative envelope includes the entire cap, not just chimney centre.
export function streetChimneySupported(ring,x,z,w){
 if(!Number.isFinite(w)||w<=0||!insideRing(x,z,ring))return false;
 const radius=Math.hypot(w/2+.13,w*.6+.13)+.04;
 return ring.every((a,i)=>nearSegment(x,z,a,ring[(i+1)%ring.length])>=radius);
}
function addRoof(THREE,batch,v,roof){
 const bell=planBellRoof(v);if(bell){addBellRoof(batch,v,bell);return;}
 if(roof.hip){for(const tri of roof.hip.triangles){const P=tri.map(([x,y,z])=>[x,v.eave_y+y+.04,z]);const U=P.map(([x,,z])=>[x/1.6,z/1.6]);const cross=(P[1][0]-P[0][0])*(P[2][2]-P[0][2])-(P[1][2]-P[0][2])*(P[2][0]-P[0][0]);if(cross>0)batch.tri(P[0],P[2],P[1],U[0],U[2],U[1]);else batch.tri(P[0],P[1],P[2],U[0],U[1],U[2]);}return;}
 const [cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx;
 for(const half of roof.halves){
  const contour=half.map(([x,z])=>new THREE.Vector2(x,z));
  for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(contour,[])){
   const P=[a,b,c].map(i=>{const [x,z]=half[i];return [x,roofHeightAt(roof,v.eave_y,x,z)+.04,z];});
   const U=P.map(([x,,z])=>{if(streetRowEligible(v)||ordinaryGableSurfaceStudy(v,roof))return streetRoofUV(v,roof,x,z);const along=(x-cx)*dx+(z-cz)*dz,across=(x-cx)*nx+(z-cz)*nz;return [along/1.6,across/1.6];});
   const ux=P[1][0]-P[0][0],uz=P[1][2]-P[0][2],vx=P[2][0]-P[0][0],vz=P[2][2]-P[0][2];
   if(ux*vz-uz*vx>0)batch.tri(P[0],P[2],P[1],U[0],U[2],U[1]);else batch.tri(P[0],P[1],P[2],U[0],U[1],U[2]);
  }
 }
}

/* The lower part of a block a covered lane runs through: its footprint minus the lane, up to the soffit. */
// A visual barrel-vault study confined to the existing modeled cut. No measured
// interior profile is available; use the existing interpretive passage width.
// Tessellate the original triangulation into transverse strips so no roof
// triangle extends across the footprint or shortcuts the curved section.
// MAYOR-187: shared pointed profile, retaining the original spring and crown.
// Italia.it Porta di Santa Maria: ogival arch. All dimensions interpretive.
export function gateOgivalHeight(x,r,crown){
 return crown-r+r*Math.sqrt(1-Math.min(1,Math.abs(x)/r));
}
export function planGateVault(THREE,cut,passage,top,heightAt){
 const a=passage.axis?.[0],b=passage.axis?.at(-1),r=passage.width_m/2;
 if(!a||!b||!(r>0)||!Number.isFinite(top)||typeof heightAt!=='function')return null;
 const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
 if(!(len>.1))return null;
 const cross=p=>((p[0]-a[0])*(-dz)+(p[1]-a[1])*dx)/len;
 const bands=Array.from({length:17},(_,i)=>-r+2*r*i/16);
 const y=p=>gateOgivalHeight(cross(p),r,top);
 const clip=(poly,t,sign)=>{
  const out=[];
  for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],dp=sign*(cross(p)-t),dq=sign*(cross(q)-t);
   if(dp>=0)out.push(p);
   if((dp>=0)!==(dq>=0)){const k=dp/(dp-dq);out.push([p[0]+k*(q[0]-p[0]),p[1]+k*(q[1]-p[1])]);}
  }
  return out;
 };
 const triangles=[],skirts=[];
 let minClearance=Infinity;
 for(const ring of cut.soffit||[]){
  const limits=[Math.min(...ring.map(cross),-r)-.001,...bands,Math.max(...ring.map(cross),r)+.001];
  for(const ids of THREE.ShapeUtils.triangulateShape(ring.map(p=>new THREE.Vector2(...p)),[])){
   const base=ids.map(i=>ring[i]);
   for(let j=1;j<limits.length;j++){
    const p=clip(clip(base,limits[j-1],1),limits[j],-1);
    for(let i=1;i+1<p.length;i++){
     const q=[p[0],p[i],p[i+1]],area=(q[1][0]-q[0][0])*(q[2][1]-q[0][1])-(q[1][1]-q[0][1])*(q[2][0]-q[0][0]);
     if(Math.abs(area)<1e-9)continue;
     // Positive x/z winding gives the downward-facing interior normal.
     if(area<0)[q[1],q[2]]=[q[2],q[1]];
     const P=q.map(p=>[p[0],y(p),p[1]]);
     // Sample the actual planar triangle at a dense barycentric grid, not only at corners.
     const n=Math.max(1,Math.ceil(Math.max(...q.map((p,i)=>Math.hypot(p[0]-q[(i+1)%3][0],p[1]-q[(i+1)%3][1])))/.25));
     for(let u=0;u<=n;u++)for(let v=0;v<=n-u;v++){
      const f=u/n,g=v/n,h=1-f-g,x=P[0][0]*h+P[1][0]*f+P[2][0]*g,z=P[0][2]*h+P[1][2]*f+P[2][2]*g,ceiling=P[0][1]*h+P[1][1]*f+P[2][1]*g,ground=heightAt(x,z);
      if(!Number.isFinite(ground)||ceiling-ground<2.4)return null;
      minClearance=Math.min(minClearance,ceiling-ground);
     }
     triangles.push(P);
    }
   }
  }
  // Close the curved cut at its original perimeter; no floating fascia.
  ring.forEach((p,i)=>{
   const q=ring[(i+1)%ring.length],d=cross(q)-cross(p),ts=[0,1];
   if(Math.abs(d)>1e-9)for(const t of bands){const f=(t-cross(p))/d;if(f>1e-8&&f<1-1e-8)ts.push(f);}
   ts.sort((a,b)=>a-b);
   for(let j=1;j<ts.length;j++){
    const at=t=>[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])],A=at(ts[j-1]),B=at(ts[j]);
    if(top-Math.min(y(A),y(B))>1e-6)skirts.push([[A[0],y(A),A[1]],[B[0],y(B),B[1]],[B[0],top,B[1]],[A[0],top,A[1]]]);
   }
  });
 }
 return triangles.length?{triangles,skirts,minClearance,interpretive:true}:null;
}

function addPassagePieces(THREE,batch,cut,base,top,passage,heightAt){
 for(const ring of cut.pieces){
  let run=0;
  ring.forEach((a,i)=>{
   const b=ring[(i+1)%ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.02)return;
   let ox=(b[1]-a[1])/len,oz=-(b[0]-a[0])/len;
   const mx=(a[0]+b[0])/2+ox*.04,mz=(a[1]+b[1])/2+oz*.04;
   let inside=false;for(let p=0,q=ring.length-1;p<ring.length;q=p++){const s=ring[p],t=ring[q];if(((s[1]>mz)!==(t[1]>mz))&&mx<(t[0]-s[0])*(mz-s[1])/(t[1]-s[1])+s[0])inside=!inside;}
   if(inside){ox=-ox;oz=-oz;}
   const A=[a[0],base,a[1]],B=[b[0],base,b[1]],C=[b[0],top,b[1]],D=[a[0],top,a[1]],u0=run/WALL_TILE,u1=(run+len)/WALL_TILE,h=(top-base)/WALL_TILE;
   if((b[0]-a[0])*oz-(b[1]-a[1])*ox>0)batch.quad(A,B,C,D,[u0,0],[u1,0],[u1,h],[u0,h]);else batch.quad(B,A,D,C,[u1,0],[u0,0],[u0,h],[u1,h]);
   run+=len;
  });
 }
 const vault=passage.name==='Porta Santa Maria'?planGateVault(THREE,cut,passage,top,heightAt):null;
 if(vault){
  const uv=P=>[P[0]/2.4,(P[2]+P[1]-top)/2.4];
  for(const P of vault.triangles)batch.tri(...P,...P.map(uv));
  for(const P of vault.skirts)batch.quad(...P,...P.map(uv));
  return;
 }
 for(const ring of cut.soffit){
  const contour=ring.map(([x,z])=>new THREE.Vector2(x,z));
  for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(contour,[])){const P=[a,b,c].map(i=>[ring[i][0],top,ring[i][1]]);batch.tri(P[0],P[1],P[2],[P[0][0]/2.4,P[0][2]/2.4],[P[1][0]/2.4,P[1][2]/2.4],[P[2][0]/2.4,P[2][2]/2.4]);}
 }
}

export function planAlemanniFacade(v,heightAt){
 if(v.id!==ALEMANNI_FACADE_REFERENCE.volumeId)return null;
 const edge=ALEMANNI_FACADE_REFERENCE.edge,a=v.ring[edge],b=v.ring[edge+1],[ox,oz]=v.walls[edge];
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]),yaw=Math.atan2(ox,oz),h=v.eave_y-v.base_y;
 const principalSill=v.base_y+h*.465,openings=[];
 const window=(pose,tier,y,w,wh,frame)=>openings.push({...pose,kind:'window',facadeTier:tier,y,w,h:wh,
  shutter:false,closed:false,small:tier==='attic',lit:false,...frame});
 for(let axis=1;axis<=7;axis++){
  // Left-to-right as seen from Piazza San Donato. These proportions are a visual
  // interpretation of the oblique photo, not photogrammetry or surveyed openings.
  const t=.125+(axis-1)*.134,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
  const sampled=heightAt(x+ox,z+oz),ground=Math.max(v.base_y,Number.isFinite(sampled)?sampled:v.base_y);
  const pose={x,z,yaw,facadeLandmark:'palazzo-alemanni',facadeAxis:axis,facadeSourceEdge:edge};
  window(pose,'principal',principalSill,len*.038,h*.19,{frameWidth:.30,frameLintel:.28,frameSill:.16,frameDepth:.24});
  window(pose,'attic',v.base_y+h*.87,len*.021,h*.06,{frameWidth:.16,frameLintel:.15,frameSill:.10,frameDepth:.16});
  if(axis===4){
   // Scale the shared round-arch geometry uniformly, preserving a semicircular
   // head in the wall opening, stone frame and recessed timber leaf alike.
   const w=1.95;openings.push({...pose,kind:'door',facadeTier:'ground',y:ground,w,h:w*DOOR_H/DOOR_W,arched:true});
  }else if(axis===2){
   openings.push({...pose,kind:'door',facadeTier:'ground',y:ground,w:1.10,h:2.45,arched:false});
   window(pose,'ground',ground+3.10,.72,.76,{frameWidth:.16,frameLintel:.15,frameSill:.10,frameDepth:.16});
  }else if(axis===7){
   window(pose,'ground',ground+2.70,.78,.94,{frameWidth:.18,frameLintel:.17,frameSill:.10,frameDepth:.17});
  }else{
   window(pose,'ground',Math.max(v.base_y+h*.105,ground+1.10),len*.036,h*.16,{frameWidth:.27,frameLintel:.25,frameSill:.14,frameDepth:.22});
  }
 }
 return {edge,a,b,len,yaw,openings,courses:[
  {kind:'principal-sill',y:principalSill-.20,h:.16,out:.22},
  // MAYOR-274: photographic attic sill band, safely below the existing openings.
  {kind:'attic-sill',y:v.base_y+h*.87-.23,h:.12,out:.18},
  {kind:'cornice-lower',y:v.eave_y-.49,h:.18,out:.24},
  {kind:'cornice-upper',y:v.eave_y-.31,h:.16,out:.36},
 ]};
}

// MAYOR-152: the real Museo Geologico e delle Frane is housed in Palazzo
// Alemanni (ISPRA / Comune). A dated 2018 piazza photo shows vertical signs
// and articulated arch stones. Original interpretive geometry, not a copied
// logo, current signage claim, or measured architectural survey.
export function planAlemanniMuseumFront(palace){
 if(!palace)return null;
 const {a,b,len,yaw,openings}=palace;
 const door=openings.find(o=>o.kind==='door'&&o.arched&&o.facadeAxis===4);
 const row=openings.filter(o=>o.facadeTier==='principal');
 if(!door||row.length!==7||!(len>0))return null;
 const along=o=>((o.x-a[0])*(b[0]-a[0])+(o.z-a[1])*(b[1]-a[1]))/len;
 const top=Math.min(...row.map(o=>o.y))-.39;
 const h=1.38,w=.42;
 const signs=[];
 for(const axes of [[3,4],[4,5]]){
  const [left,right]=axes.map(axis=>row.find(o=>o.facadeAxis===axis));
  if(!left||!right)continue;
  const t=(along(left)+along(right))/2;
  // Require a clear wall rectangle, including a conservative frame margin.
  if(t-w/2<.35||t+w/2>len-.35||top-h<door.y+1.2)continue;
  if(openings.some(o=>Math.abs(along(o)-t)<(o.w??DOOR_W)/2+(o.frameWidth??.46)+w/2+.10&&
    top>o.y-.16&&top-h<o.y+(o.h??DOOR_H)+(o.frameLintel??.32)))continue;
  signs.push({x:a[0]+(b[0]-a[0])*t/len,z:a[1]+(b[1]-a[1])*t/len,y:top-h/2,yaw,w,h,t});
 }
 const r=door.w/2,spring=door.h-r;
 const stones=Array.from({length:11},(_,i)=>({
  start:i*Math.PI/11+.012,end:(i+1)*Math.PI/11-.012,inner:r+.055,outer:r+.38,spring
 }));
 // Photographs show the voussoir arch continuing down as two rusticated jambs.
 // Existing aperture stays intact; dimensions and stone joint count are illustrative.
 const jambs=[];const count=Math.max(1,Math.ceil(spring/.42)),step=spring/count;
 for(const side of [-1,1])for(let i=0;i<count;i++)jambs.push({x:side*(r+.2175),y:(i+.5)*step,w:.325,h:step-.018});
 return {signs,door,stones,jambs,interpretive:true};
}
function addAlemanniMuseumFront(THREE,layer,plan){
 if(!plan)return;
 const group=new THREE.Group();group.name='civita-alemanni-museum-front';
 const cloth=new THREE.MeshStandardMaterial({color:0x293e46,roughness:.97,side:THREE.DoubleSide});
 if(typeof document!=='undefined'){
  const c=document.createElement('canvas');c.width=96;c.height=320;
  const g=c.getContext('2d');
  if(g&&typeof g.fillText==='function'){
   g.fillStyle='#293e46';g.fillRect(0,0,96,320);
   g.fillStyle='#e5e2d4';g.textAlign='center';g.textBaseline='middle';g.font='bold 45px sans-serif';
   [...'MUSEO'].forEach((s,i)=>g.fillText(s,48,38+i*58));
   const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;cloth.map=tex;cloth.color.setHex(0xffffff);
  }
 }
 const metal=new THREE.MeshStandardMaterial({color:0x403f38,roughness:.84});
 for(const s of plan.signs){
  const mount=new THREE.Group();mount.position.set(s.x,s.y,s.z);mount.rotation.y=s.yaw;
  const banner=new THREE.Mesh(new THREE.PlaneGeometry(s.w,s.h),cloth);banner.position.z=.08;banner.name='museum-banner';mount.add(banner);
  for(const y of [-s.h/2,s.h/2]){
   const rod=new THREE.Mesh(new THREE.BoxGeometry(s.w+.12,.035,.11),metal);rod.position.set(0,y,.045);mount.add(rod);
  }
  group.add(mount);
 }
 const portal=new THREE.Group();portal.position.set(plan.door.x,plan.door.y,plan.door.z);portal.rotation.y=plan.door.yaw;
 const tones=[0x696b65,0x818078,0x74766e].map(color=>new THREE.MeshStandardMaterial({color,roughness:.98,side:THREE.DoubleSide}));
 for(const [i,s] of plan.stones.entries()){
  const shape=new THREE.Shape(),pt=(r,a)=>[r*Math.cos(a),s.spring+r*Math.sin(a)];
  shape.moveTo(...pt(s.inner,s.start));shape.lineTo(...pt(s.outer,s.start));
  for(let j=1;j<=4;j++)shape.lineTo(...pt(s.outer,s.start+(s.end-s.start)*j/4));
  shape.lineTo(...pt(s.inner,s.end));
  for(let j=3;j>=0;j--)shape.lineTo(...pt(s.inner,s.start+(s.end-s.start)*j/4));
  shape.closePath();
  const stone=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.045,bevelEnabled:false,curveSegments:4}),tones[i%tones.length]);
  stone.position.z=.235;stone.name='museum-portal-voussoir';stone.castShadow=true;portal.add(stone);
 }
 for(const [i,j] of plan.jambs.entries()){
  const stone=new THREE.Mesh(new THREE.BoxGeometry(j.w,j.h,.09),tones[i%tones.length]);
  stone.position.set(j.x,j.y,.235+.045);stone.name='museum-portal-jamb-block';stone.castShadow=true;portal.add(stone);
 }
 group.add(portal);group.userData={interpretive:true,signs:plan.signs.length,stones:plan.stones.length,jambs:plan.jambs.length,source:'https://www.isprambiente.gov.it/it/attivita/museo/regioni/musei/museo-geologico-e-delle-frane',physicalCollider:false};
 layer.add(group);
}

/* Openings for one volume: only on free walls, only above ground, one row per floor. */
// MAYOR-415: independent dated north-front photo (Zamboni 2024, fig. 2).
// DBGT same-edifice eastern wing, candidate identity; measured shell retained.
// Four observed window positions as an original, bounded interpretive study.
export const ARCANGELI_FRONT_STUDY=Object.freeze({
 volumeId:'VT334_0000036776-301',edge:5,sourceUrl:'https://hdl.handle.net/11578/375791',
 identityVerified:false,metricDetailsInterpretive:true,photoYear:2021
});
export function planArcangeliFacade(v,heightAt){
 if(v.id!==ARCANGELI_FRONT_STUDY.volumeId)return null;
 const edge=ARCANGELI_FRONT_STUDY.edge,a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],wall=v.walls[edge];
 if(!a||!b||!wall)return null;
 const [ox,oz,cover]=wall,len=Math.hypot(b[0]-a[0],b[1]-a[1]),h=v.eave_y-v.base_y;
 if(cover!=null||oz>-.9||len<6.5||len>7.2||h<8.5||h>10.5)return null;
 const tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len,yaw=Math.atan2(ox,oz),openings=[];
 for(const [axis,t] of [[1,.22],[2,.78]]){
  const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
  for(const [tier,dy,w,wh,frame] of [['ground',.30,.78,.83,.15],['principal',.60,1.04,1.65,.22]]){
   const y=v.base_y+h*dy,half=w/2+frame;
   if(t*len-half<.12||t*len+half>len-.12||y+wh+.24>v.eave_y-.12)return null;
   for(const s of [-half,0,half]){
    const g=heightAt(x+tx*s+ox*.45,z+tz*s+oz*.45);
    if(!Number.isFinite(g)||y-.12<g+.20)return null;
   }
   openings.push({kind:'window',x,z,y,yaw,w,h:wh,frameWidth:frame,frameLintel:frame,frameSill:.12,frameDepth:.19,
    shutter:false,closed:false,small:tier==='ground',lit:false,facadeLandmark:'palazzo-arcangeli-candidate',
    facadeAxis:axis,facadeTier:tier,facadeSourceEdge:edge});
  }
 }
 if(planFacadeRecesses(v,resolveRoof(v),openings,.22).length!==4)return null;
 return {edge,a,b,len,yaw,openings};
}

export function planOpenings(v,heightAt,{tagFloors=false,arcangeliStudy=true}={}){
 if(v.height_m>20)return [];   // the bell tower gets its own openings in civita-details.js
 const random=rng(v.seed),out=[];
 const small=v.height_m<3.2||v.area_m2<14;
 const floors=Math.max(1,Math.round(v.height_m/FLOOR_H));
 for(let i=0;i<v.ring.length;i++){
  const a=v.ring[i],b=v.ring[(i+1)%v.ring.length],[ox,oz,cover]=v.walls[i];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(len<2.2)continue;
  const dirx=(b[0]-a[0])/len,dirz=(b[1]-a[1])/len;
  const bays=Math.max(1,Math.floor(len/(3.3+random()*1.4)));
  let doorBay=-1;
  const midx=(a[0]+b[0])/2+ox*1.2,midz=(a[1]+b[1])/2+oz*1.2;
  const outside=heightAt(midx,midz);
  const reachable=Number.isFinite(outside)&&Math.abs(outside-v.base_y)<1.6;
  if(reachable&&len>3&&cover==null&&random()<.72)doorBay=Math.floor(random()*bays);
  const yaw=Math.atan2(ox,oz);
  for(let bay=0;bay<bays;bay++){
   const along=len*(bay+.5)/bays,x=a[0]+dirx*along,z=a[1]+dirz*along;
   const ground=Number.isFinite(heightAt(x+ox,z+oz))?Math.max(v.base_y,heightAt(x+ox,z+oz)):v.base_y;
   for(let f=0;f<floors;f++){
    // Top floors of tall houses have the small square windows seen in photographs.
    const attic=floors>2&&f===floors-1,w=attic?.72+random()*.14:WINDOW_W+(random()-.5)*.22,wh=attic?.8+random()*.16:WINDOW_H+(f===1?.3:0)+(random()-.5)*.2;
    const sill=ground+f*FLOOR_H+(f===0?1.15:.95);
    const top=sill+wh;
    if(top>v.eave_y-.3)continue;
    if(cover!=null&&top<cover+.5)continue;
    if(f===0&&bay===doorBay){out.push({kind:'door',x,z,y:ground,yaw,arched:random()<.45});continue;}
    if(random()<(f===0?.5:.26))continue;
    const candidate={kind:'window',x,z,y:sill,yaw,w,h:wh,shutter:random()<.1,closed:random()<.5,small,lit:random()<.28};
    // A neighbouring surveyed eave can conceal the lower half of a decorative opening.
    // Keep the whole frame (including its 12cm sill) above that conservative coverage estimate.
    if(cover==null||sill-.12>=cover)out.push(tagFloors?{...candidate,floorIndex:f,wallIndex:i}:candidate);
   }
  }
 }
 const palace=planAlemanniFacade(v,heightAt)||(arcangeliStudy?planArcangeliFacade(v,heightAt):null);
 if(!palace)return out;
 // Keep the original RNG consumption on the complete volume before substituting
 // this one elevation; every other wall and every other building stays identical.
 const {a,b,len,yaw}=palace;
 return out.filter(o=>Math.abs((o.x-a[0])*(b[1]-a[1])-(o.z-a[1])*(b[0]-a[0]))/len>1e-6||Math.cos(o.yaw-yaw)<.999).concat(palace.openings);
}

// MAYOR-149: original, explicitly interpretive ordinary street facade study.
// Lazio base/eave and footprint are measured; no inferred upper window is a surveyed opening.
// Exclude the protected home, named landmark candidates, gate and church; exact elevations remain separate.
export function streetRowEligible(v){
 return v.height_m>=5.2&&v.height_m<=20&&v.area_m2>=20&&
  v.ring.some(([x,z])=>x>=-126&&x<=180&&z>=-112&&z<=85)&&
  !/0000036750-253$|0000036770-28[45]$|0000036776-30[01]$|0000040709-|0000034072-003$/.test(v.id);
}
export function planStreetRows(v,heightAt,roof=resolveRoof(v),occluded=()=>false){
 const legacy=planOpenings(v,heightAt,{tagFloors:true});
 const out=legacy.slice(),stats={aligned:0,added:0};
 if(!streetRowEligible(v))return {openings:legacy,stats};
 const canPlace=(o,others)=>{
  const edge=o.wallIndex,a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[ox,oz,cover]=v.walls[edge];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len;
  const frame=.28,half=o.w/2+frame;
  // Reserve the entire frame and positive outside grade, not just the opening centre.
  const t=(o.x-a[0])*tx+(o.z-a[1])*tz;
  if(t-half<.12||t+half>len-.12||o.y+o.h+.25>v.eave_y-.1)return false;
  if(cover!=null&&o.y-.12<cover+.03)return false;
  for(const k of [-half,0,half]){
   const g=heightAt(o.x+tx*k+ox*.35,o.z+tz*k+oz*.35);
   if(!Number.isFinite(g)||o.y-.12<g+.2)return false;
   if(roofHeightAt(roof,v.eave_y,o.x+tx*k,o.z+tz*k)<o.y+o.h+.26)return false;
  }
  if(others.some(q=>{
   if(Math.cos(o.yaw-q.yaw)<.999)return false;
   const dx=q.x-o.x,dz=q.z-o.z;
   return Math.abs(dx*ox+dz*oz)<.05&&Math.abs(dx*tx+dz*tz)<half+(q.w??DOOR_W)/2+.28&&
    o.y-.12<q.y+(q.h??DOOR_H)+.25&&o.y+o.h+.25>q.y-.12;
  }))return false;
  return planFacadeRecesses(v,roof,[o],.22,occluded).length===1;
 };
 // Every storey has one horizontal datum per volume. Keep legacy ground openings,
 // preserve an existing opening if the new position cannot pass the complete recess guard.
 for(let i=0;i<out.length;i++){
  const old=out[i];if(old.kind!=='window'||!(old.floorIndex>0))continue;
  const y=v.base_y+old.floorIndex*FLOOR_H+.95;
  if(Math.abs(y-old.y)<.015)continue;
  const candidate={...old,y,streetRowStudy:'aligned'};
  if(canPlace(candidate,out.filter((_,j)=>i!==j))){out[i]=candidate;stats.aligned++;}
 }
 // Long unobstructed faces with an entirely absent upper row receive one recessed
 // study window only where the measured shell and clear facade can actually contain it.
 const floors=Math.min(4,Math.max(1,Math.round(v.height_m/FLOOR_H)));
 for(let edge=0;edge<v.ring.length;edge++){
  const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[ox,oz,cover]=v.walls[edge];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<5.2||cover!=null)continue;
  for(let floor=1;floor<floors;floor++){
   if(out.some(o=>o.kind==='window'&&o.wallIndex===edge&&o.floorIndex===floor))continue;
   const y=v.base_y+floor*FLOOR_H+.95,topFloor=floors>2&&floor===floors-1;
   for(const t of [.5,.35,.65]){
    const o={kind:'window',x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,y,yaw:Math.atan2(ox,oz),
     w:topFloor?.76:.92,h:topFloor?.88:1.40,shutter:false,closed:false,small:false,lit:false,
     wallIndex:edge,floorIndex:floor,streetRowStudy:'added'};
    if(canPlace(o,out)){out.push(o);stats.added++;break;}
   }
  }
 }
 return {openings:out,stats};
}

// MAYOR-155: former Priest's House, candidate survey wall south of the tower.
 // Civita Institute walking guide (2019), p4, no.20, and reference photographs
 // support two upper rows of three openings. The parcel association and
 // all metric details are interpretive. Preserve the original ground doors.
export const PRIEST_FRONT_STUDY=Object.freeze({volumeId:'VT334_0000036756-262',edge:1,sourceUrl:'https://www.civitainstitute.org/files/1157.pdf',identityVerified:false,interpretive:true});
export function planPriestFront(v,heightAt,roof=resolveRoof(v),legacy=planOpenings(v,heightAt,{tagFloors:true}),occluded=()=>false){
 if(v.id!==PRIEST_FRONT_STUDY.volumeId)return null;
 const edge=PRIEST_FRONT_STUDY.edge,a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[ox,oz,cover]=v.walls[edge];
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len,yaw=Math.atan2(ox,oz);
 if(cover!=null||len<8||len>11||v.height_m<10)return null;
 const onFace=o=>Math.abs((o.x-a[0])*tz-(o.z-a[1])*tx)<1e-5&&Math.cos(o.yaw-yaw)>.999;
 const retained=legacy.filter(o=>!onFace(o)||o.kind==='door'||o.floorIndex===0||o.y<v.base_y+3.4);
 const proposed=[];
 for(const [row,dy,w,h,frame] of [[1,4.0,1.02,1.65,.25],[2,8.0,.91,1.40,.22]])for(const [axis,t] of [[1,.20],[2,.50],[3,.80]]){
  const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t,y=v.base_y+dy;
  const half=w/2+frame;
  if(t*len-half<.12||t*len+half>len-.12||y+h+.25>v.eave_y-.10)return null;
  for(const s of [-half,0,half]){
   const g=heightAt(x+tx*s+ox*.4,z+tz*s+oz*.4);
   if(!Number.isFinite(g)||y-.14<g+.2)return null;
  }
  const o={kind:'window',x,z,y,yaw,w,h,frameWidth:frame,frameLintel:.23,frameSill:.14,frameDepth:.20,closed:row===1&&axis!==3,shutter:false,small:false,lit:false,facadeStudy:'priest-house-candidate',facadeAxis:axis,facadeTier:row,wallIndex:edge};
  if(retained.some(q=>onFace(q)&&Math.abs((q.x-x)*tx+(q.z-z)*tz)<half+(q.w??DOOR_W)/2+.28&&y-.14<q.y+(q.h??DOOR_H)+.30&&y+h+.23>q.y-.14))return null;
  proposed.push(o);
 }
 // All-or-nothing: no partial invented pattern if a surveyed shell obstructs it.
 const all=retained.concat(proposed),accepted=planFacadeRecesses(v,roof,all,.22,occluded);
 if(proposed.some(o=>!accepted.some(p=>p.opening===o)))return null;
 return {openings:all,proposed,edge,interpretive:true};
}

// MAYOR-156: source-described 1950s battered base of the former Priest's
// House (Institute walking guide, p.4 item 20). The parcel, edges, slope and
// dimensions remain interpretive. Keep existing openings and walk corridors.
export function planPriestBatter(v,openings,surfaceHeightAt,walkClear,blocked=()=>false){
 if(v.id!==PRIEST_FRONT_STUDY.volumeId||typeof walkClear!=='function')return [];
 const out=[],projection=.42,top=v.base_y+3.12;
 for(const edge of [0,PRIEST_FRONT_STUDY.edge]){
  const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[nx,nz,cover]=v.walls[edge];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.hypot(nx,nz);
  if(cover!=null||len<2||n<.99||n>1.01)continue;
  const tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len,ox=nx/n,oz=nz/n;
  const at=(s,d)=>[a[0]+tx*s+ox*d,a[1]+tz*s+oz*d];
  let spans=[[.16,len-.16]];
  for(const o of openings){
   const along=(o.x-a[0])*tx+(o.z-a[1])*tz;
   if(Math.abs((o.x-a[0])*tz-(o.z-a[1])*tx)>.001||Math.sin(o.yaw)*ox+Math.cos(o.yaw)*oz<.99||o.y-.26>top)continue;
   // Includes the frame, doorstep and a pedestrian shoulder, not just the leaf.
   const pad=(o.w??(o.kind==='door'?DOOR_W:WINDOW_W))/2+(o.kind==='door'?1.02:.48);
   spans=spans.flatMap(([l,r])=>along-pad>=r||along+pad<=l?[[l,r]]:[[l,Math.max(l,along-pad)],[Math.min(r,along+pad),r]]);
  }
  for(const [l,r] of spans){
   if(r-l<.65)continue;
   const samples=[];let safe=true;
   for(let k=0;k<=Math.ceil((r-l)/.20);k++){
    const s=l+(r-l)*k/Math.ceil((r-l)/.20);
    for(const d of [.05,projection]){
     const [x,z]=at(s,d),h=surfaceHeightAt(x,z);
     if(!Number.isFinite(h)||h>top-.45||!walkClear(x,z,.65)||blocked(x,z)){safe=false;break;}
     samples.push(h);
    }
    if(!safe)break;
   }
   if(!safe||!samples.length)continue;
   const bottom=Math.min(...samples)-.18;
   out.push({edge,start:l,end:r,top,bottom,projection,at,interpretive:true});
  }
 }
 return out;
}
function addPriestBatter(batch,segments){
 for(const s of segments){
  const point=(t,d,y)=>{const [x,z]=s.at(t,d);return [x,y,z];};
  const a=point(s.start,s.projection,s.bottom),b=point(s.end,s.projection,s.bottom);
  const c=point(s.end,-.018,s.top),d=point(s.start,-.018,s.top);
  const uv=p=>[(p[0]+p[2])/WALL_TILE,p[1]/WALL_TILE];
  const quad=(a,b,c,d)=>batch.quad(a,b,c,d,uv(a),uv(b),uv(c),uv(d));
  quad(a,b,c,d);
  const i=point(s.start,-.018,s.bottom),j=point(s.end,-.018,s.bottom);
  quad(i,a,d,point(s.start,-.020,s.top));
  quad(b,j,point(s.end,-.020,s.top),c);
  quad(i,j,b,a);
 }
}

function stoneCanvas(draw,w=1024,h=1024){
 if(typeof document==='undefined')return null;
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return c;
}
function seeded(seed){return rng(seed);}
export function drawTufa(g,w,h,{street=false,relief=false}={}){
 const margin=street?160:90;
 const r=seeded(11),wrap=(x,y,draw)=>{for(const ox of [-w,0,w])for(const oy of [-h,0,h])if(x+ox>-margin&&x+ox<w+margin&&y+oy>-margin&&y+oy<h+margin)draw(x+ox,y+oy);};
 // Lime mortar shows between the stones, lighter than they are.
 g.fillStyle=relief?'#565656':street?'#c3b59d':'#b5a58a';g.fillRect(0,0,w,h);
 // Rough courses of tufa of very different sizes, with a few grey peperino pieces; no two alike.
 const rows=Math.max(1,Math.round(h/(street?49:30)));
 for(let row=0;row<rows;row++){
  const y0=row*h/rows;let x=r()*20;const end=x+w;
  while(x<end){
   const big=r(),bw=(big<.18?62+r()*44:big<.6?34+r()*26:18+r()*16)*(street?1.42:1),bh=h/rows*(big<.18?1.45:.84+r()*.3),t=r(),kind=r();
   let R,G,B;
   if(kind<.62){R=150+t*48;G=124+t*42;B=84+t*34;}else if(kind<.82){R=128+t*36;G=112+t*32;B=88+t*26;}else{R=112+t*34;G=108+t*32;B=100+t*30;}
   // Street walls use lower colour contrast and larger masonry units; the old interior map is retained.
   if(street){R=R*.64+185*.36;G=G*.64+166*.36;B=B*.64+139*.36;}
   const pts=[],n=7+Math.floor(r()*3),cx=bw/2,cy=bh/2;
   for(let k=0;k<n;k++){const a=k/n*Math.PI*2,e=.88+r()*.16,sq=1/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));pts.push([cx+Math.cos(a)*cx*Math.min(sq,1.18)*e,cy+Math.sin(a)*cy*Math.min(sq,1.18)*e]);}
   const yj=y0+(r()-.5)*5;
   const shade=(.06+r()*.1),spot=r()<.5;
   wrap(x,yj,(X,Y)=>{
    g.fillStyle=relief?'#b8b8b8':`rgb(${R|0},${G|0},${B|0})`;g.beginPath();pts.forEach(([a,b],k)=>k?g.lineTo(X+a,Y+b):g.moveTo(X+a,Y+b));g.closePath();g.fill();
    g.strokeStyle=relief?'#777777':street?'rgba(89,78,63,.24)':'rgba(70,58,44,.42)';g.lineWidth=street?1.65:1.3;g.stroke();
    if(spot){g.fillStyle=relief?`rgba(90,90,90,${shade})`:`rgba(62,50,38,${shade})`;g.beginPath();g.ellipse(X+cx,Y+cy*1.2,cx*.7,cy*.5,0,0,7);g.fill();}
   });
   x+=bw+1.5+r()*2;
  }
 }
 if(relief)return; // pigment speckles and lichen are not measured height.
 for(let i=0;i<(street?15000:26000);i++){g.fillStyle=`rgba(${r()<.55?'44,34,24':'232,212,176'},${r()*.09})`;g.fillRect(r()*w,r()*h,1+r()*2.4,1+r()*2);}
 for(let i=0;i<260;i++){g.fillStyle=`rgba(${r()<.6?'104,110,72':'176,166,112'},${.05+r()*.1})`;g.beginPath();g.ellipse(r()*w,r()*h,2+r()*12,1+r()*7,r()*3,0,7);g.fill();}
}
// Reference-informed, original procedural material: no photograph pixels or surveyed stone size.
export function drawStreetTufa(g,w,h){drawTufa(g,w,h,{street:true});}
export function drawStreetTufaRelief(g,w,h){drawTufa(g,w,h,{street:true,relief:true});}

const STREET_TIMBER={door:[0x684b36,0x775b42,0x514334,0x565b4a,0x76604e],shutter:[0x685641,0x4e5849,0x74604b,0x535b58,0x806b54]};
export function streetTimberTint(opening,kind='door'){
 const palette=STREET_TIMBER[kind];if(!palette)throw new RangeError('Unknown timber kind');
 // Stable position hash: no change to opening placement or original seeded sequence.
 const x=Math.round(opening.x*100),z=Math.round(opening.z*100),y=Math.round(opening.y*100);
 const h=(Math.imul(x,73856093)^Math.imul(z,19349663)^Math.imul(y,83492791))>>>0;
 return palette[h%palette.length];
}
// MAYOR-194: original weathered clay palette study, informed by aerial roof views.
// No image pixels sampled/copied; each roof's actual material and weathering remain unknown.
export function agedRoofTileColor(t,fade){
 if(fade<.37)return [145+t*30,132+t*28,114+t*26];
 if(fade<.53)return [122+t*22,111+t*22,98+t*20];
 return [157+t*34,128+t*31,102+t*30];
}
export function drawTiles(g,w,h,{relief=false}={}){
 const r=seeded(23);
 g.fillStyle=relief?'#4e4e4e':'#4e3a2c';g.fillRect(0,0,w,h);
 // Coppi: overlapping half-round clay tiles, faded orange, grey and lichen-marked.
 const cols=12,cw=w/cols,rows=7,rh=h/rows;
 for(let y=-1;y<rows;y++)for(let x=0;x<cols;x++){
  const t=r(),px=x*cw,py=y*rh+(x%2?rh*.5:0),fade=r();
  const [R,G,B]=agedRoofTileColor(t,fade);
  const grad=g.createLinearGradient(px,0,px+cw,0);
  grad.addColorStop(0,relief?'#626262':`rgb(${R-62|0},${G-46|0},${B-34|0})`);grad.addColorStop(.42,relief?'#d0d0d0':`rgb(${R+12|0},${G+10|0},${B+8|0})`);grad.addColorStop(1,relief?'#565656':`rgb(${R-70|0},${G-52|0},${B-38|0})`);
  g.fillStyle=grad;g.fillRect(px+.6,py,cw-1.2,rh*1.12);
  g.fillStyle=relief?'rgba(55,55,55,.65)':'rgba(30,22,16,.45)';g.fillRect(px,py+rh*1.08,cw,2.4);
  if(r()<.22){const pigment=`rgba(${r()<.6?'196,186,150':'72,78,52'},${.16+r()*.24})`;if(!relief){g.fillStyle=pigment;g.beginPath();g.ellipse(px+cw/2,py+rh/2,cw*.42,rh*.34,0,0,7);g.fill();}}
 }
}

export function drawTileRelief(g,w,h){drawTiles(g,w,h,{relief:true});}
// MAYOR-437: a bounded linear height texture paired to the existing illustrative
// stone/tile layout. No photograph, displacement, or new surveyed dimensions.
export function townReliefTexture(THREE,draw){
 const original=stoneCanvas(draw);
 if(!original)return null;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
 const ctx=canvas.getContext('2d');if(!ctx)return null;
 ctx.drawImage(original,0,0,512,512);
 const t=new THREE.CanvasTexture(canvas);t.wrapS=t.wrapT=THREE.RepeatWrapping;
 t.colorSpace=THREE.NoColorSpace;t.anisotropy=4;return t;
}
function instanced(THREE,geometry,material,items,name){
 const mesh=new THREE.InstancedMesh(geometry,material,Math.max(1,items.length));
 const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),one=new THREE.Vector3(1,1,1),p=new THREE.Vector3();
 const tint=new THREE.Color();
 items.forEach((it,i)=>{e.set(0,it.yaw,0);q.setFromEuler(e);p.set(it.x,it.y,it.z);m.compose(p,q,it.scale?new THREE.Vector3(...it.scale):one);mesh.setMatrixAt(i,m);if(it.color!=null)mesh.setColorAt(i,tint.setHex(it.color));});
 if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
 mesh.count=items.length;mesh.instanceMatrix.needsUpdate=true;mesh.name=name;mesh.castShadow=false;mesh.receiveShadow=true;
 // Conservative bounds for static facade and roof-detail instances; no distance cutoff.
 if(items.length){mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.frustumCulled=true;}else mesh.frustumCulled=false;
 return mesh;
}

/* Keeps generated volumes out of the protected writer house. */
export function overlapsSite(v,site,radius=6.2){
 if(!site)return false;
 const [x0,z0]=[site.x,site.z];
 let inside=false;const ring=v.ring;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if(((a[1]>z0)!==(b[1]>z0))&&x0<(b[0]-a[0])*(z0-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 return inside||ring.some(p=>Math.hypot(p[0]-x0,p[1]-z0)<radius);
}

// MAYOR-206: original illustrative material palette; no per-building colour survey.
export function ordinaryVillagePalette(v){
 if(v.id===BELL_ROOF_ID||v.id===ALEMANNI_FACADE_REFERENCE.volumeId||v.id==='VT334_0000036750-253'||v.id==='VT334_0000036755-260'||v.height_m<2.2||!v.ring.some(([x,z])=>x>-130&&x<200&&z>-120&&z<90))return null;
 const h=(Math.imul(v.seed>>>0,2654435761)>>>0)%5;
 return {wall:[[1.13,1.04,.91],[.91,.92,.88],[1.03,.93,.82],[.79,.78,.72],[1.07,.99,.84]][h],roof:ordinaryRoofTone(v)};
}

function tintFor(walls,roofs,v){
 const r=rng(v.seed^0x51ed),a=WALL_TINTS[Math.floor(r()*WALL_TINTS.length)],b=ROOF_TINTS[Math.floor(r()*ROOF_TINTS.length)],k=.94+r()*.12;
 const study=ordinaryVillagePalette(v);
 walls.tint=(study?.wall??a).map(c=>c*k);roofs.tint=(study?.roof??b).map(c=>c*(.92+r()*.16));
}

/* Plaster remains, rain marks and darkening, at the scale of a whole front: what keeps walls from looking tiled. */
// The walking guide (pp. 3, 6) distinguishes squared tight-jointed tufa from irregular rebuilt walls,
// and surviving stucco on Renaissance palazzi. Only the known north facade is assigned the plaster
// study; ordinary central/northern selections are illustrative, not dating or finish surveys.
export function masonryStyleForEdge(v,edge){
 if(v.id===ALEMANNI_FACADE_REFERENCE.volumeId)return edge===ALEMANNI_FACADE_REFERENCE.edge?2:0;
 if(!streetRowEligible(v)||v.id===PRIEST_FRONT_STUDY.volumeId)return 0;
 const x=v.ring.reduce((n,p)=>n+p[0],0)/v.ring.length,z=v.ring.reduce((n,p)=>n+p[1],0)/v.ring.length;
 if(x< -48||x>95||z< -112||z>57)return 0;
 return (v.seed>>>0)%3!==0?1:0;
}
export function weatheredWall(material,{districtStudy=false}={}){
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWallPos;').replace('#include <fog_vertex>','#include <fog_vertex>\nvWallPos=(modelMatrix*vec4(transformed,1.0)).xyz;');
  if(districtStudy)shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float masonryStyle;\nvarying float vMasonryStyle;\nvarying vec2 vMasonryUv;').replace('#include <fog_vertex>','#include <fog_vertex>\nvMasonryStyle=masonryStyle; vMasonryUv=uv;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vWallPos;
float wHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(wHash(i),wHash(i+vec2(1,0)),f.x),mix(wHash(i+vec2(0,1)),wHash(i+vec2(1,1)),f.x),f.y);}`)
  .replace('#include <color_fragment>',`#include <color_fragment>
{
 vec2 q=vec2(vWallPos.x+vWallPos.z*.83,vWallPos.y);
 float big=wNoise(q*.22)*.6+wNoise(q*.7)*.4;
 float plaster=smoothstep(.7,.8,big)*smoothstep(.35,.6,wNoise(q*1.9+7.0));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.39,.29)*(.85+wNoise(q*5.0)*.3),plaster*.62);
 float streak=wNoise(vec2(q.x*1.4,q.y*.08));
 diffuseColor.rgb*=1.0-smoothstep(.62,.9,streak)*.3;
 diffuseColor.rgb*=.86+wNoise(q*.11+3.0)*.28;
}`);
  if(districtStudy){
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vMasonryStyle;\nvarying vec2 vMasonryUv;').replace('#include <color_fragment>',`#include <color_fragment>
   if(vMasonryStyle>.5 && vMasonryStyle<1.5){
    // Metre-scaled original masonry pattern. Stagger rows; keep thin joints rather than the broad rubble mortar.
    vec2 metres=vMasonryUv*3.6;
    float row=floor(metres.y/.27); float stagger=mod(row,2.0)*.5;
    vec2 p=vec2(metres.x/.46+stagger,metres.y/.27);
    vec2 cell=floor(p);vec2 f=fract(p);
    float edge=min(min(f.x,1.0-f.x)*.46,min(f.y,1.0-f.y)*.27);
    float joint=1.0-smoothstep(.004,.014,edge);
    float block=wHash(cell+vec2(row*.17,17.0));
    float grit=wNoise(metres*23.0);
    vec3 tufa=vec3(.43,.32,.205)*(.86+block*.32+grit*.10);
    vec3 mortar=vec3(.49,.43,.34);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(tufa,mortar,joint),.55);
   } else if(vMasonryStyle>1.5){
    // Remnants are an original interpretive material study, not copied pixels or mapped patch outlines.
    vec2 p=vMasonryUv*3.6;
    float stuccoMask=wNoise(p*.47)*.72+wNoise(p*1.8+8.0)*.28;
    float coverage=smoothstep(.63,.84,stuccoMask);
    vec3 stucco=vec3(.57,.43,.29)*(.86+wNoise(p*12.0)*.23);
    diffuseColor.rgb=mix(diffuseColor.rgb,stucco,coverage*.42);
   }
   `);
  }
 };
 material.customProgramCacheKey=()=>districtStudy?'civita-wall-district-masonry-v274':'civita-wall-original-v1';
 return material;
}

/* Intersect the interpretive ridge line with the actual surveyed polygon.
 * Tangencies and collinear boundary-only segments do not constitute a roof interior. */
export function ridgeInteriorIntervals(ring,ridge){
 const [cx,cz,dx,dz]=ridge,norm=dx*dx+dz*dz,eps=1e-8;
 if(!Number.isFinite(norm)||norm<eps||ring.length<3)return [];
 const points=ring.map(([x,z])=>[((x-cx)*dx+(z-cz)*dz)/norm,(z-cz)*dx-(x-cx)*dz]);
 const events=[],boundary=[];
 for(let i=0;i<points.length;i++){
  const [a,s]=points[i],[b,u]=points[(i+1)%points.length];
  if(Math.abs(s)<=eps)events.push(a);
  if(Math.abs(s)<=eps&&Math.abs(u)<=eps){boundary.push([Math.min(a,b),Math.max(a,b)]);continue;}
  if((s<0&&u>0)||(s>0&&u<0))events.push(a+(b-a)*s/(s-u));
 }
 const sorted=events.sort((a,b)=>a-b).filter((v,i,arr)=>!i||v-arr[i-1]>eps),out=[];
 for(let i=1;i<sorted.length;i++){
  const a=sorted[i-1],b=sorted[i],m=(a+b)/2;
  if(boundary.some(([lo,hi])=>m>=lo-eps&&m<=hi+eps))continue;
  let inside=false;
  for(let j=0;j<points.length;j++){
   const [t,s]=points[j],[v,u]=points[(j+1)%points.length];
   if((s>0)!==(u>0)&&m<t+(v-t)*s/(s-u))inside=!inside;
  }
  if(inside){const prev=out.at(-1);if(prev&&Math.abs(prev[1]-a)<=eps)prev[1]=b;else out.push([a,b]);}
 }
 return out;
}

/* Full-width supported cap intervals; conservative near irregular gables and courtyard notches. */
export function ridgeSupportedIntervals(ring,ridge,halfWidth=.13){
 const [cx,cz,dx,dz]=ridge,norm=Math.hypot(dx,dz);
 if(!Number.isFinite(norm)||norm<1e-8||!Number.isFinite(halfWidth)||halfWidth<=0)return [];
 const eps=.005/norm;
 const local=ring.map(([x,z])=>[((x-cx)*dx+(z-cz)*dz)/(norm*norm),((z-cz)*dx-(x-cx)*dz)/norm]);
 let intervals=ridgeInteriorIntervals(ring,ridge);
 // Subtract every boundary fragment's projection inside the full cap strip.
 for(let i=0;i<local.length;i++){
  const [a,s]=local[i],[b,u]=local[(i+1)%local.length],d=u-s;
  let l=0,h=1;
  if(Math.abs(d)<1e-10){if(Math.abs(s)>halfWidth+1e-9)continue;}
  else{const v=(-halfWidth-s)/d,w=(halfWidth-s)/d;l=Math.max(0,Math.min(v,w));h=Math.min(1,Math.max(v,w));if(l>h)continue;}
  const p=a+(b-a)*l,q=a+(b-a)*h,lo=Math.min(p,q)-eps,hi=Math.max(p,q)+eps;
  intervals=intervals.flatMap(([x,y])=>hi<=x||lo>=y?[[x,y]]:[[x,Math.min(y,lo)],[Math.max(x,hi),y]].filter(([m,n])=>n-m>1e-8));
 }
 return intervals;
}

/* Split a gable edge at the ridge so rendered overhang and clearance follow the roof. */
export function roofEdgeSegments(roof,eave,a,b){
 if(roof.hip)return [{p:a,q:b,hp:eave,hq:eave,u0:0,u1:Math.hypot(b[0]-a[0],b[1]-a[1])/1.6}];
 const [cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx;
 const sa=(a[0]-cx)*nx+(a[1]-cz)*nz,sb=(b[0]-cx)*nx+(b[1]-cz)*nz;
 const cuts=[0];if(sa*sb<0)cuts.push(sa/(sa-sb));cuts.push(1);
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]),out=[];
 const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 for(let i=1;i<cuts.length;i++){
  const lo=cuts[i-1],hi=cuts[i],p=at(lo),q=at(hi);
  out.push({p,q,hp:roofHeightAt(roof,eave,...p),hq:roofHeightAt(roof,eave,...q),u0:lo*len/1.6,u1:hi*len/1.6});
 }
 return out;
}

/* Tile overhang, ridge, cornice, chimneys and downpipes. Forms from photographs; none of this is surveyed. */
// MAYOR-151: the Civita Institute walking guide (2019, p.3) describes
// projecting curved cornices on Renaissance palazzi. This is an original
// interpretive profile for larger ordinary street volumes, not a surveyed
// cornice or a claim that any particular volume is a palace.
export function streetCorniceProfile(v){
 if(!streetRowEligible(v)||v.area_m2<110||v.height_m<8)return null;
 return [[0,0],[0,.045],[.055,.045],[.105,.082],[.16,.105],[.205,.105],[.205,.14],[.30,.14],[.30,0]];
}
function addStreetCornice(trim,a,b,ox,oz,y,profile){
 const point=(p,[h,o])=>[p[0]+ox*o,y+h,p[1]+oz*o];
 for(let j=1;j<profile.length;j++){
  const l=profile[j-1],r=profile[j];
  trim.quad(point(a,l),point(b,l),point(b,r),point(a,r),[0,0],[1,0],[1,1],[0,1]);
  // Seal the profile ends inside the original rectangular envelope.
  if(r[0]>l[0]){
   for(const p of [a,b]){
    const A=point(p,[l[0],0]),B=point(p,l),C=point(p,r),D=point(p,[r[0],0]);
    trim.quad(A,B,C,D,[0,0],[1,0],[1,1],[0,1]);
   }
  }
 }
}

// MAYOR-169: original roof-construction study, not surveyed individual roofs.
// Stay inside the existing .42m overhang; never dress a covered/shared edge.
export function planStreetEave(v,roof,edge){
 if(!streetRowEligible(v))return [];
 const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[ox,oz,cover]=v.walls[edge];
 if(cover!=null||Math.hypot(b[0]-a[0],b[1]-a[1])<.4)return [];
 return roofEdgeSegments(roof,v.eave_y,a,b).map(s=>{
  const length=Math.hypot(s.q[0]-s.p[0],s.q[1]-s.p[1]);
  const flat=Math.abs(s.hp-s.hq)<.05;
  return {...s,ox,oz,length,tiles:flat&&length>=.6?Math.floor(length/.19):0};
 });
}
// MAYOR-376: close existing low ordinary roof edges; not a measured roof detail.
export function planOrdinaryEave(v,roof,edge){
 if(streetRowEligible(v)||!(v.height_m>=2.2&&v.height_m<5.2&&v.area_m2>=12)||
 !v.ring.some(([x,z])=>x>=-126&&x<=180&&z>=-112&&z<=85)||
 /0000036750-253$|0000036770-28[45]$|0000036776-30[01]$|0000040709-|0000034072-003$|0000036755-260$/.test(v.id)||
 v.id===ALEMANNI_FACADE_REFERENCE.volumeId||v.id===PRIEST_FRONT_STUDY.volumeId)return [];
 const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[ox,oz,cover]=v.walls[edge];
 if(cover!=null||![...a,...b,ox,oz].every(Number.isFinite)||Math.hypot(b[0]-a[0],b[1]-a[1])<.4)return [];
 return roofEdgeSegments(roof,v.eave_y,a,b).map(s=>({...s,ox,oz,length:Math.hypot(s.q[0]-s.p[0],s.q[1]-s.p[1]),tiles:0})).filter(s=>s.length>1e-6&&[s.hp,s.hq].every(Number.isFinite));
}
function addStreetEaveConstruction(batch,plan,records,id,edge){
 const uv=[0,0],u1=[1,0],u2=[1,1],u3=[0,1];
 for(const s of plan){
  const {p,q,hp,hq,ox,oz,length,tiles}=s;
  const point=(t,d,dy)=>[p[0]+(q[0]-p[0])*t+ox*d,hp+(hq-hp)*t+dy,p[1]+(q[1]-p[1])*t+oz*d];
  // Close the previously paper-thin overhang without extending its footprint.
  batch.tint=[.53,.43,.32];
  batch.quad(point(0,0,-.045),point(1,0,-.045),point(1,.42,-.17),point(0,.42,-.17),uv,u1,u2,u3);
  batch.tint=[.73,.48,.32];
  batch.quad(point(0,.42,-.17),point(1,.42,-.17),point(1,.42,-.07),point(0,.42,-.07),uv,u1,u2,u3);
  // Four-segment original clay lip profile, above the old edge, never beyond it.
  for(let i=0;i<tiles;i++)for(let k=0;k<4;k++){
   const t0=(i+k/4)/tiles,t1=(i+(k+1)/4)/tiles;
   const h0=.043*Math.sin(Math.PI*k/4),h1=.043*Math.sin(Math.PI*(k+1)/4);
   batch.tint=[.83+(i%3)*.035,.49+(i%3)*.025,.32+(i%3)*.02];
   batch.quad(point(t0,.32,-.07+.12*(.10/.42)+h0),point(t1,.32,-.07+.12*(.10/.42)+h1),point(t1,.42,-.07+h1),point(t0,.42,-.07+h0),uv,u1,u2,u3);
   batch.quad(point(t0,.42,-.07),point(t1,.42,-.07),point(t1,.42,-.07+h1),point(t0,.42,-.07+h0),uv,u1,u2,u3);
  }
  records.push({volumeId:id,edge,lengthM:length,tiles,interpretive:true});
 }
}
export function planVentedChimney(x,y,z,yaw,w){
 if(![x,y,z,yaw,w].every(Number.isFinite)||w<.6)return null;
 const posts=[];
 for(const u of [-1,1])for(const v of [-1,1]){
  const lx=u*w*.35,lz=v*w*1.2*.35;
  posts.push({x:x+Math.cos(yaw)*lx+Math.sin(yaw)*lz,y:y+.105,z:z-Math.sin(yaw)*lx+Math.cos(yaw)*lz,yaw,scale:[w*.22,.23,w*.24]});
 }
 return {posts,cap:{x,y:y+.275,z,yaw,scale:[w+.26,.12,w*1.2+.26]}};
}
function addRoofDetail(roofs,trim,v,roof,extras,construction=null,allowOrdinary=false){
 if(planBellRoof(v))return;
 if(v.height_m<2.2)return;
 const r=rng(v.seed^0x77a1),[cx,cz,dx,dz]=roof.ridge,nx=-dz,nz=dx,ring=v.ring,big=v.height_m>=8&&v.area_m2>=110;
 trim.tint=[1,1,1];
 ring.forEach((a,i)=>{
  const b=ring[(i+1)%ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),[ox,oz,cover]=v.walls[i];
  if(len<.4||cover!=null)return;
  const segments=roofEdgeSegments(roof,v.eave_y,a,b),o=.42,drop=.07;
   for(const {p,q,hp,hq,u0,u1} of segments){
    const A=[p[0],hp+.05,p[1]],B=[q[0],hq+.05,q[1]],C=[q[0]+ox*o,hq-drop,q[1]+oz*o],D=[p[0]+ox*o,hp-drop,p[1]+oz*o];
    const uv=P=>streetRoofUV(v,roof,P[0],P[2]);
    if(streetRowEligible(v)||ordinaryGableSurfaceStudy(v,roof))roofs.quad(A,B,C,D,uv(A),uv(B),uv(C),uv(D));
    else roofs.quad(A,B,C,D,[u0,0],[u1,0],[u1,.26],[u0,.26]);
   }
   if(construction)addStreetEaveConstruction(construction.batch,planStreetEave(v,roof,i),construction.records,v.id,i);
   if(construction&&allowOrdinary)addStreetEaveConstruction(construction.ordinaryBatch,planOrdinaryEave(v,roof,i),construction.ordinaryRecords,v.id,i);
   const heights=segments.flatMap(({hp,hq})=>[hp,hq]);
   const palaceFront=v.id===ALEMANNI_FACADE_REFERENCE.volumeId&&i===ALEMANNI_FACADE_REFERENCE.edge;
   if(Math.max(...heights)-Math.min(...heights)<.05&&len>2&&!palaceFront){
   const band=(y,h,out)=>{const P=[a[0]+ox*out,y,a[1]+oz*out],Q=[b[0]+ox*out,y,b[1]+oz*out],R=[b[0]+ox*out,y+h,b[1]+oz*out],S=[a[0]+ox*out,y+h,a[1]+oz*out];trim.quad(P,Q,R,S,[0,0],[1,0],[1,1],[0,1]);trim.quad([a[0],y+h,a[1]],[b[0],y+h,b[1]],R,S,[0,0],[1,0],[1,1],[0,1]);trim.quad([a[0],y,a[1]],[b[0],y,b[1]],Q,P,[0,0],[1,0],[1,1],[0,1]);};
   const profile=streetCorniceProfile(v);
   if(profile)addStreetCornice(trim,a,b,ox,oz,v.eave_y-.34,profile);else band(v.eave_y-.34,.3,.14);
   if(big)for(let f=1;f*FLOOR_H<v.height_m-2;f++)band(v.base_y+f*FLOOR_H+.08,.14,.07);
  }
  if(len>5&&v.height_m>=5&&r()<.3){const t=r()<.5?.04:.96,x=a[0]+(b[0]-a[0])*t+ox*.09,z=a[1]+(b[1]-a[1])*t+oz*.09,h=v.eave_y-v.base_y;extras.pipes.push({x,y:v.base_y+h/2,z,yaw:0,scale:[1,h,1]});}
 });
 // Ridge cap along the part of the ridge over this footprint.
 const along=ring.map(p=>(p[0]-cx)*dx+(p[1]-cz)*dz),t0=Math.min(...along),t1=Math.max(...along),top=v.eave_y+roof.slope*roof.dmax+.04;
 for(const [lo,hi] of (roof.hip?[]:ridgeSupportedIntervals(ring,roof.ridge))){
  if(hi-lo<=1)continue;
  const P=t=>[cx+dx*t,cz+dz*t],a=P(lo),b=P(hi),w=.13,u=(hi-lo)/1.6;
  const lip=top-roof.slope*w-.005; // 5mm overlap with modeled tile surface.
  roofs.quad([a[0]+nx*w,lip,a[1]+nz*w],[b[0]+nx*w,lip,b[1]+nz*w],[b[0],top+.09,b[1]],[a[0],top+.09,a[1]],[0,.3],[u,.3],[u,.42],[0,.42]);
  roofs.quad([a[0],top+.09,a[1]],[b[0],top+.09,b[1]],[b[0]-nx*w,lip,b[1]-nz*w],[a[0]-nx*w,lip,a[1]-nz*w],[0,.42],[u,.42],[u,.3],[0,.3]);
 }
 // Chimneys, near the ridge, more on larger houses.
 if(v.area_m2>30&&v.height_m>=4.5){
  const n=v.area_m2>160?3:v.area_m2>70?2:1;
  for(let k=0;k<n;k++){
   const t=t0+(t1-t0)*(.15+r()*.7),off=(r()-.5)*Math.min(2.2,roof.dmax),x=cx+dx*t+nx*off,z=cz+dz*t+nz*off;
   let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;}
   if(!inside||r()<.2)continue;
   const y=roofHeightAt(roof,v.eave_y,x,z),h=1.1+r()*.8,w=.5+r()*.25,yaw=Math.atan2(dx,dz);
   if(streetRowEligible(v)&&!streetChimneySupported(ring,x,z,w))continue;
   const sunk=.7;extras.chimneys.push({x,y:y+(h-sunk)/2,z,yaw,scale:[w,h+sunk,w*1.2]});
   const vent=construction&&streetRowEligible(v)?planVentedChimney(x,y+h,z,yaw,w):null;
   if(vent){extras.caps.push(vent.cap);extras.ventPosts.push(...vent.posts);construction.ventRecords.push({volumeId:v.id,x,z,widthM:w,interpretive:true});}
   else extras.caps.push({x,y:y+h+.03,z,yaw,scale:[w+.26,.1,w*1.2+.26]});
  }
 }
}

function nearSegment(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);}

// MAYOR-171: site-specific planting study, not surveyed plant locations.
export const VESCOVILE_COURTYARD_STUDY=Object.freeze({volumeIds:['VT334_0000036770-284','VT334_0000036770-285'],source:'https://www.cortedellamaesta.com/la-corte-in-civita/',interpretive:true});
export function planVescovileClimbers(v,openings,surfaceHeightAt,occluded=()=>false,walkClear=null){
 if(!VESCOVILE_COURTYARD_STUDY.volumeIds.includes(v.id)||typeof walkClear!=='function')return [];
 const items=[];
 for(let edge=0;edge<v.ring.length;edge++){
  const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],[ox,oz,cover]=v.walls[edge];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(cover!=null||len<4)continue;
  const tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len,yaw=Math.atan2(ox,oz);
  for(const u of [.27,.73]){
   const rootX=a[0]+tx*len*u+ox*.09,rootZ=a[1]+tz*len*u+oz*.09,ground=surfaceHeightAt(rootX,rootZ);
   if(!Number.isFinite(ground)||Math.abs(ground-v.base_y)>2.5||!walkClear(rootX,rootZ,.75))continue;
   for(let row=0;row<18;row++){
    const y=ground+.18+row*.17;
    const center=len*u+Math.sin(row*.53+edge)*.22,span=.12+.44*Math.sin((row+1)*Math.PI/19);
    for(let k=-2;k<=2;k++){
     const d=center+k*span/2,s=.11+.025*Math.cos(row*2.3+k*1.7+edge);
     if(d-s<.35||d+s>len-.35||y+s*.8>v.eave_y-.5)continue;
     const x=a[0]+tx*d+ox*.095,z=a[1]+tz*d+oz*.095;
     if(openings.some(o=>Math.cos(o.yaw-yaw)>.99&&Math.abs((o.x-a[0])*tz-(o.z-a[1])*tx)<.05&&Math.abs((o.x-a[0])*tx+(o.z-a[1])*tz-d)<(o.w??DOOR_W)/2+.55+s&&y+s*.8>o.y-.38&&y-s*.8<o.y+(o.h??DOOR_H)+.38))continue;
     let safe=true;
     for(const t of [-s,0,s])for(const n of [-.045,.045]){
      const px=x+tx*t+ox*n,pz=z+tz*t+oz*n,g=surfaceHeightAt(px,pz);
      if(!Number.isFinite(g)||y-s*.8-g<.03||!walkClear(px,pz,.65)){safe=false;break;}
      for(const h of [-s*.8,0,s*.8])if(occluded(px,y+h,pz)){safe=false;break;}
     }
     if(!safe||occluded(x,y,z))continue;
     items.push({x,y,z,yaw,scale:[s,s*.8,.045],color:[0x53683d,0x697d42,0x3d5531][(row+k+edge+3)%3],edge,volumeId:v.id});
    }
   }
  }
 }
 return items;
}


// MAYOR-175: source-ID-specific upper-wall architectural study. No historic identity or measured ornament claim.
export const NORTH_ARTICULATION_PROFILES=Object.freeze({"VT334_0000036770-282":{"edges":[0,1,2],"levels":[0.36,0.71],"quoin":0.34},"VT334_0000036770-283":{"edges":[0,4],"levels":[0.55],"quoin":0.26},"VT334_0000036770-284":{"edges":[4,0,1],"levels":[0.34,0.69],"quoin":0.42},"VT334_0000036770-285":{"edges":[11,4],"levels":[0.6],"quoin":0.28}});
// MAYOR-176: independent central source-envelope study; exact ornament/parcel identity remains unverified.
export const CENTRAL_ARTICULATION_PROFILES=Object.freeze({"VT334_0000036773-290":{"edges":[0,2,5],"levels":[0.72],"quoin":0.25},"VT334_0000036773-291":{"edges":[1,3],"levels":[0.72],"quoin":0.28},"VT334_0000036773-292":{"edges":[1,3],"levels":[0.68],"quoin":0.26},"VT334_0000036773-293":{"edges":[0,3],"levels":[0.43,0.76],"quoin":0.32},"VT334_0000036773-294":{"edges":[0,1,4],"levels":[0.7],"quoin":0.3},"VT334_0000036776-299":{"edges":[4,5,6,7,8],"levels":[0.38,0.69],"quoin":0.38},"VT334_0000036776-301":{"edges":[0,1,2,4,5],"levels":[0.42,0.73],"quoin":0.33}});
export function planNorthArticulation(v,roof,openings,surfaceHeightAt,occluded=()=>false,profiles=NORTH_ARTICULATION_PROFILES){
 const p=profiles[v.id];if(!p)return [];
 const result=[];
 for(const edge of p.edges){
  const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],wall=v.walls[edge];if(!a||!b||!wall||wall[2]!=null)continue;
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<3)continue;
  const tx=dx/len,tz=dz/len,n=Math.hypot(wall[0],wall[1]),ox=wall[0]/n,oz=wall[1]/n;
  const roofY=(t)=>{const [cx,cz,rx,rz]=roof.ridge;return v.eave_y+roof.slope*(roof.dmax-Math.abs((a[0]+tx*t-cx)*-rz+(a[1]+tz*t-cz)*rx));};
  const apertures=openings.filter(o=>Math.abs((o.x-a[0])*ox+(o.z-a[1])*oz)<.05&&Math.sin(o.yaw)*ox+Math.cos(o.yaw)*oz>.98).map(o=>{const t=(o.x-a[0])*tx+(o.z-a[1])*tz,w=(o.w??1.12)/2+(o.frameWidth??.16)+.13;return {l:t-w,r:t+w,b:o.y-.25,t:o.y+(o.h??2.2)+(o.frameLintel??.22)+.13};});
  const add=(kind,l,r,y,h,depth)=>{
   if(r-l<.22||apertures.some(o=>r>o.l&&l<o.r&&y+h/2>o.b&&y-h/2<o.t))return false;
   const steps=Math.max(2,Math.ceil((r-l)/.3));
   for(let i=0;i<=steps;i++){
    const t=l+(r-l)*i/steps,x=a[0]+tx*t,z=a[1]+tz*t;
    if(y+h/2>roofY(t)-.24)return false;
    for(const d of [.015,depth]){
     const X=x+ox*d,Z=z+oz*d,g=surfaceHeightAt(X,Z);
     if(!Number.isFinite(g)||y-h/2<g+2.65)return false;
     if([y-h/2,y,y+h/2].some(Y=>occluded(X,Y,Z)))return false;
    }
   }
   const t=(l+r)/2;result.push({volumeId:v.id,edge,kind,l,r,x:a[0]+tx*t+ox*depth/2,y,z:a[1]+tz*t+oz*depth/2,yaw:Math.atan2(ox,oz),scale:[r-l,h,depth]});return true;
  };
  // Long horizontal stone courses only in the clear gaps of existing openings.
  for(const f of p.levels){
   const y=v.base_y+v.height_m*f,h=.18,blocked=apertures.filter(o=>y+h/2>o.b&&y-h/2<o.t).sort((a,b)=>a.l-b.l);
   let from=.14;
   for(const o of blocked){if(o.l>from)add("course",from,Math.min(o.l,len-.14),y,h,.09);from=Math.max(from,o.r);}
   if(from<len-.14)add("course",from,len-.14,y,h,.09);
  }
  // Alternating corner blocks: upper wall only, no added street obstruction.
  for(const side of [0,1])for(let row=0;row<12;row++){
   const y=v.base_y+3.05+row*.46;if(y>v.eave_y-.46)break;
   const w=p.quoin*(row%2?1:1.55),l=side?len-.09-w:.09,r=l+w;
   if(result.some(q=>q.edge===edge&&q.kind==="course"&&q.r>l&&q.l<r&&Math.abs(q.y-y)<(q.scale[1]+.29)/2+.025))continue;
   add("quoin",l,r,y,.29,.12);
  }
 }
 return result;
}

// MAYOR-190: Western source-volume frontage study. Surveyed shell/edge only;
// course positions, block sizes and finish are interpretive, not parcel-level evidence.
export const WEST_FRONTAGE_PROFILES=Object.freeze({"VT334_0000036753-258":{"edges":[0,2],"levels":[0.42,0.76],"quoin":0.32},"VT334_0000036754-259":{"edges":[1,3],"levels":[0.65],"quoin":0.24},"VT334_0000036755-261":{"edges":[0,1,3],"levels":[0.44,0.77],"quoin":0.38},"VT334_0000036757-264":{"edges":[1,2,4],"levels":[0.63],"quoin":0.28},"VT334_0000036757-265":{"edges":[2,4],"levels":[0.36,0.69],"quoin":0.4},"VT334_0000036757-266":{"edges":[0,2],"levels":[0.37,0.68],"quoin":0.24},"VT334_0000036757-267":{"edges":[0,5],"levels":[0.47,0.78],"quoin":0.36},"VT334_0000036757-268":{"edges":[0,1,7],"levels":[0.42,0.74],"quoin":0.4},"VT334_0000036758-269":{"edges":[0,6,7],"levels":[0.68],"quoin":0.34},"VT334_0000036771-286":{"edges":[0,2,3],"levels":[0.63],"quoin":0.24},"VT334_0000036771-287":{"edges":[1,9],"levels":[0.42,0.72],"quoin":0.31},"VT334_0000036771-288":{"edges":[3,4],"levels":[0.65],"quoin":0.28},"VT334_0000036777-303":{"edges":[0,1,2,3],"levels":[0.43,0.76],"quoin":0.32},"VT334_0000036777-304":{"edges":[0,2],"levels":[0.68],"quoin":0.22}});
// MAYOR-200: separate central/north architectural study on measured free edges.
// Exact decorative details, finish and floor levels are interpretive, not measured.
export const CENTRAL_NORTH_FRONTAGE_PROFILES=Object.freeze({"VT334_0000036752-255":{"edges":[0,1,2,3,5],"levels":[0.38,0.72],"quoin":0.33},"VT334_0000036752-256":{"edges":[0,1,3],"levels":[0.41,0.76],"quoin":0.29},"VT334_0000036765-276":{"edges":[0,11,12],"levels":[0.57,0.78],"quoin":0.35},"VT334_0000036766-277":{"edges":[1,3,4,9,13,15,16],"levels":[0.44,0.77],"quoin":0.42},"VT334_0000036768-279":{"edges":[3,4,8],"levels":[0.62],"quoin":0.35},"VT334_0000036774-295":{"edges":[0,2,4,6,11,18,19],"levels":[0.42,0.74],"quoin":0.38},"VT334_0000036775-296":{"edges":[0,1,2,5],"levels":[0.59],"quoin":0.28},"VT334_0000036777-305":{"edges":[0,2,4,8],"levels":[0.39,0.73],"quoin":0.36},"VT334_0000036777-306":{"edges":[0,1,7],"levels":[0.64],"quoin":0.27},"VT334_0000040709-484":{"edges":[1,2],"levels":[0.39,0.72],"quoin":0.36},"VT334_0000040709-485":{"edges":[2,6],"levels":[0.44,0.73],"quoin":0.32},"VT334_0000040709-486":{"edges":[5,8],"levels":[0.38,0.69],"quoin":0.42},"VT334_0000040709-487":{"edges":[10,18],"levels":[0.42,0.74],"quoin":0.33}});
export function planWesternFrontage(v,roof,openings,surfaceHeightAt,occluded=()=>false,profiles=WEST_FRONTAGE_PROFILES){
 const profile=profiles[v.id];if(!profile)return [];
 const records=[];
 for(const edge of profile.edges){
  const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length],wall=v.walls[edge];
  if(!a||!b||!wall||wall[2]!=null)continue;
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),n=Math.hypot(wall[0],wall[1]);
  if(len<4||n<.5)continue;
  const tx=dx/len,tz=dz/len,ox=wall[0]/n,oz=wall[1]/n;
  const aperture=openings.filter(o=>Math.abs((o.x-a[0])*ox+(o.z-a[1])*oz)<.06&&Math.sin(o.yaw)*ox+Math.cos(o.yaw)*oz>.98).map(o=>{
   const t=(o.x-a[0])*tx+(o.z-a[1])*tz,half=(o.w??DOOR_W)/2+(o.frameWidth??.28)+.16;
   return {l:t-half,r:t+half,b:o.y-.38,t:o.y+(o.h??DOOR_H)+(o.frameLintel??.30)+.16};
  });
  const admit=(kind,l,r,y,h,depth)=>{
   if(r-l<.20||l<.08||r>len-.08||aperture.some(o=>r>o.l&&l<o.r&&y+h/2>o.b&&y-h/2<o.t))return;
   const steps=Math.max(2,Math.ceil((r-l)/.24));
   for(let i=0;i<=steps;i++){
    const t=l+(r-l)*i/steps,x=a[0]+tx*t,z=a[1]+tz*t;
    if(y+h/2>roofHeightAt(roof,v.eave_y,x,z)-.28)return;
    for(const d of [.012,depth+.015]){
     const X=x+ox*d,Z=z+oz*d,g=surfaceHeightAt(X,Z);
     if(!Number.isFinite(g)||y-h/2<g+2.65)return;
     if([y-h/2,y,y+h/2].some(Y=>occluded(X,Y,Z)))return;
    }
   }
   const t=(l+r)/2;
   records.push({volumeId:v.id,edge,kind,l,r,x:a[0]+tx*t+ox*depth/2,y,z:a[1]+tz*t+oz*depth/2,yaw:Math.atan2(ox,oz),scale:[r-l,h,depth],color:kind==='belt'?0xb6a285:0x9e896e});
  };
  for(const f of profile.levels){
   const y=v.base_y+v.height_m*f,h=.24;
   let from=.12;
   for(const o of aperture.filter(o=>y+h/2>o.b&&y-h/2<o.t).sort((a,b)=>a.l-b.l)){
    if(o.l>from)admit('belt',from,Math.min(o.l,len-.12),y,h,.12);
    from=Math.max(from,o.r);
   }
   if(from<len-.12)admit('belt',from,len-.12,y,h,.12);
  }
  // Alternate corner stones, keeping a gap around every installed belt and opening.
  for(const side of [0,1])for(let row=0;row<20;row++){
   const y=v.base_y+3.08+row*.43;if(y>v.eave_y-.48)break;
   const w=profile.quoin*(row%2?1:1.55),l=side?len-.10-w:.10,r=l+w;
   if(records.some(q=>q.edge===edge&&q.kind==='belt'&&q.r>l&&q.l<r&&Math.abs(q.y-y)<(q.scale[1]+.31)/2+.035))continue;
   admit('quoin',l,r,y,.31,.105);
  }
 }
 return records;
}

export function buildCivitaBuildings(THREE,parent,data,heightAt,{site=null,home=null,passages=[],surfaceHeightAt=heightAt,walkClear=null,detachedHipStudy=true}={}){
 const layer=new THREE.Group();layer.name='civita-measured-buildings';
 // With a surveyed home the town stays whole: that one volume is built separately so the cutaway can lift it off.
 const volumes=data.volumes.filter(v=>home?v.id!==home.volumeId:!overlapsSite(v,site));
 const homeVolume=home?data.volumes.find(v=>v.id===home.volumeId):null;
 const walls=new Batch(),roofs=new Batch(),trim=new Batch(),reveals=new Batch(),batter=new Batch(),batterRecords=[],openings=[],extras={chimneys:[],caps:[],pipes:[]};
 const climbers=[],masonryRecords=[],construction={batch:new Batch(),records:[],ventRecords:[],ordinaryBatch:new Batch(),ordinaryRecords:[]};extras.ventPosts=[];
 const northArticulation=[],centralArticulation=[];
 const westernFrontage=[],centralNorthFrontage=[];
 const facadeCounts={volumes:0,windows:0,doors:0},streetRows={volumes:0,aligned:0,added:0,interpretive:true};
 const support={volumes:0,lowered:0,samples:0,missing:0,maxLowering:0,missingCentre:0,incompleteVolumes:[]};
 const supportVolume=v=>{
  const q=renderedWallFoot(v,heightAt,surfaceHeightAt);
  v.foot=q.foot;v.sourceFoot=q.sourceFoot;
  support.volumes++;support.samples+=q.samples;support.missing+=q.missing;support.missingCentre+=q.missingCentre;
  if(q.missing) support.incompleteVolumes.push({id:v.id,missing:q.missing,missingCentre:q.missingCentre,boundsXZ:q.missingBounds});
  if(q.sourceFoot-q.foot>1e-8)support.lowered++;
  support.maxLowering=Math.max(support.maxLowering,q.sourceFoot-q.foot);
 };
 for(const v of volumes)supportVolume(v);
 if(homeVolume)supportVolume(homeVolume);
 const solidVolumes=[...volumes,...(homeVolume?[homeVolume]:[])].map(v=>({v,roof:resolveRoof(v,{detachedHipStudy}),minX:Math.min(...v.ring.map(p=>p[0])),maxX:Math.max(...v.ring.map(p=>p[0])),minZ:Math.min(...v.ring.map(p=>p[1])),maxZ:Math.max(...v.ring.map(p=>p[1]))}));
 for(const v of volumes){
  const roof=resolveRoof(v,{detachedHipStudy});
  // Every wall goes down to the ground, however far the slope falls away from its surveyed base.
  const passage=passages.find(p=>p.volumes.some(c=>c.volume===v.id));
  tintFor(walls,roofs,v);addRoofDetail(roofs,trim,v,roof,extras,construction,!passage);
  if(passage){
   const levels=passage.axis.map(([x,z])=>heightAt(x,z)).filter(Number.isFinite),top=Math.max(...levels)+passage.arch_top_above_ground_m;
   addWalls(walls,v,roof,top);
   addPassagePieces(THREE,walls,passage.volumes.find(c=>c.volume===v.id),Math.min(v.base_y-1.2,v.foot),top,passage,surfaceHeightAt);
   addRoof(THREE,roofs,v,roof);
   const clear=passage.width_m/2+1.1,[a,b]=[passage.axis[0],passage.axis.at(-1)];
   if(v.height_m>=2.2)openings.push(...planOpenings(v,heightAt).filter(o=>o.y>top+.4||nearSegment(o.x,o.z,a,b)>clear));
   continue;
  }
  let volumeOpenings=v.height_m>=2.2?planOpenings(v,heightAt):[];
  // Street inspection detail belongs to the actual village. Wider survey buildings
  // retain their lightweight shell; the protected writer house and gate stay separate.
  const village=v.ring.some(([x,z])=>x>-130&&x<200&&z>-120&&z<90);
  const bound=solidVolumes.find(q=>q.v===v),neighbours=village?solidVolumes.filter(q=>q.v!==v&&q.maxX>=bound.minX-.3&&q.minX<=bound.maxX+.3&&q.maxZ>=bound.minZ-.3&&q.minZ<=bound.maxZ+.3):[];
  const occluded=(x,y,z)=>neighbours.some(q=>x>=q.minX&&x<=q.maxX&&z>=q.minZ&&z<=q.maxZ&&y>=q.v.foot&&y<=roofHeightAt(q.roof,q.v.eave_y,x,z)+.02&&insideRing(x,z,q.v.ring));
  if(village&&streetRowEligible(v)){
   const study=planStreetRows(v,heightAt,roof,occluded);volumeOpenings=study.openings;
   if(study.stats.aligned||study.stats.added)streetRows.volumes++;
   streetRows.aligned+=study.stats.aligned;streetRows.added+=study.stats.added;
  }
  const priest=village?planPriestFront(v,heightAt,roof,volumeOpenings,occluded):null;
  if(priest){
   volumeOpenings=priest.openings;
   const segments=planPriestBatter(v,volumeOpenings,surfaceHeightAt,walkClear,(x,z)=>solidVolumes.some(q=>q.v!==v&&x>=q.minX&&x<=q.maxX&&z>=q.minZ&&z<=q.maxZ&&insideRing(x,z,q.v.ring)));
   batter.tint=walls.tint;addPriestBatter(batter,segments);
   batterRecords.push(...segments.map(({at,...record})=>record));
  }
  if(village)climbers.push(...planVescovileClimbers(v,volumeOpenings,surfaceHeightAt,occluded,walkClear));
  const plans=village?planFacadeRecesses(v,roof,volumeOpenings,.22,occluded):[];
  if(plans.length){facadeCounts.volumes++;for(const p of plans)facadeCounts[p.opening.kind==='window'?'windows':'doors']++;}
  northArticulation.push(...planNorthArticulation(v,roof,volumeOpenings,surfaceHeightAt,occluded));
  centralArticulation.push(...planNorthArticulation(v,roof,volumeOpenings,surfaceHeightAt,occluded,CENTRAL_ARTICULATION_PROFILES).map(r=>({...r,color:r.kind==='course'?0xb4a28b:0x95836c})));
  if(village){westernFrontage.push(...planWesternFrontage(v,roof,volumeOpenings,surfaceHeightAt,occluded));centralNorthFrontage.push(...planWesternFrontage(v,roof,volumeOpenings,surfaceHeightAt,occluded,CENTRAL_NORTH_FRONTAGE_PROFILES));}
  const styleForEdge=edge=>masonryStyleForEdge(v,edge);
  for(let edge=0;edge<v.ring.length;edge++){const style=styleForEdge(edge);if(style){const a=v.ring[edge],b=v.ring[(edge+1)%v.ring.length];masonryRecords.push({volumeId:v.id,edge,style,lengthM:Math.hypot(b[0]-a[0],b[1]-a[1])});}}
  addWalls(walls,v,roof,null,{THREE,plans,reveals,styleForEdge});addRoof(THREE,roofs,v,roof);
  openings.push(...volumeOpenings);
 }
 const texture=(canvas,repeat)=>{
  if(!canvas)return null;
  const t=new THREE.CanvasTexture(canvas);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.repeat.set(repeat,repeat);return t;
 };
 const wallMat=weatheredWall(new THREE.MeshStandardMaterial({color:0xffffff,map:texture(stoneCanvas(drawTufa),1),roughness:.96,side:THREE.DoubleSide,vertexColors:true}));
 const roofMat=new THREE.MeshStandardMaterial({color:0xffffff,map:texture(stoneCanvas(drawTiles),1),roughness:.88,side:THREE.DoubleSide,vertexColors:true});
 const streetWallMat=weatheredWall(new THREE.MeshStandardMaterial({color:0xffffff,map:texture(stoneCanvas(drawStreetTufa),1),roughness:.96,side:THREE.DoubleSide,vertexColors:true}),{districtStudy:true});
 // Only the shared town shell receives the interpretive height study. Home materials stay separate.
 const wallRelief=townReliefTexture(THREE,drawStreetTufaRelief);
 const tileRelief=townReliefTexture(THREE,drawTileRelief);
 if(wallRelief){streetWallMat.bumpMap=wallRelief;streetWallMat.bumpScale=.025;}
 const exteriorRoofMat=roofMat.clone();
 if(tileRelief){exteriorRoofMat.bumpMap=tileRelief;exteriorRoofMat.bumpScale=.04;}
 const wallMesh=new THREE.Mesh(walls.geometry(THREE),streetWallMat);wallMesh.name='civita-building-walls';wallMesh.castShadow=true;wallMesh.receiveShadow=true;
 const roofMesh=new THREE.Mesh(roofs.geometry(THREE),finishCitySurface(exteriorRoofMat,'roof'));roofMesh.name='civita-building-roofs';roofMesh.castShadow=true;roofMesh.receiveShadow=true;
 layer.add(wallMesh,roofMesh);
 if(construction.records.length){const edgeMesh=new THREE.Mesh(construction.batch.geometry(THREE),new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.91,side:THREE.DoubleSide}));edgeMesh.name='civita-roof-construction';edgeMesh.castShadow=edgeMesh.receiveShadow=true;edgeMesh.userData={interpretive:true,records:construction.records,sourceUrl:'https://www.civitainstitute.org/496/lo-studio.html'};layer.add(edgeMesh);}
 if(construction.ordinaryRecords.length){const m=new THREE.Mesh(construction.ordinaryBatch.geometry(THREE),new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.91,side:THREE.DoubleSide}));m.name='civita-ordinary-roof-closure';m.castShadow=m.receiveShadow=true;m.userData={interpretive:true,records:construction.ordinaryRecords,existingOverhangM:.42};layer.add(m);}
 if(batterRecords.length){const mesh=new THREE.Mesh(batter.geometry(THREE),streetWallMat);mesh.name='civita-priest-battered-base';mesh.castShadow=mesh.receiveShadow=true;layer.add(mesh);}
 if(westernFrontage.length){const m=instanced(THREE,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.96}),westernFrontage,'civita-western-frontage');m.castShadow=true;m.receiveShadow=true;m.userData={interpretive:true,identityVerified:false,sourceUrl:'https://commons.wikimedia.org/wiki/Category:Civita_di_Bagnoregio',records:westernFrontage};layer.add(m);}
 if(centralNorthFrontage.length){const m=instanced(THREE,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.96}),centralNorthFrontage,'civita-central-north-frontage');m.castShadow=true;m.receiveShadow=true;m.userData={interpretive:true,identityVerified:false,sourceUrl:'https://dati.lazio.it/dataset/2014-carta-tecnica-regionale-numerica-scala-1-5-000-provincia-di-viterbo',records:centralNorthFrontage};layer.add(m);}
 const revealMesh=new THREE.Mesh(reveals.geometry(THREE),new THREE.MeshStandardMaterial({color:0x726c60,roughness:.97,side:THREE.DoubleSide}));
 revealMesh.name='civita-facade-reveals';revealMesh.receiveShadow=true;layer.add(revealMesh);
 let homeLayer=null,homeCounts={windows:[],doors:[]};
 // What belongs to the home volume lives in its own layer, so nothing is left in mid-air when the house is cut open.
 const homeTrim=new Batch(),homeExtras={chimneys:[],caps:[],pipes:[]};let homeOpenings=[],homeShells=[];
 // Far away while the house is whole; see cutHome.
 const homeClip=[new THREE.Plane(new THREE.Vector3(1,0,0),1e6),new THREE.Plane(new THREE.Vector3(-1,0,0),1e6)];
 if(homeVolume){
  homeLayer=new THREE.Group();homeLayer.name='civita-writer-home-volume';
  const hw=new Batch(),hr=new Batch(),roof=resolveRoof(homeVolume,{detachedHipStudy});
  tintFor(hw,hr,homeVolume);addRoofDetail(hr,homeTrim,homeVolume,roof,homeExtras);
  addWalls(hw,homeVolume,roof);addRoof(THREE,hr,homeVolume,roof);
  // The house has its own copies of the town's materials, so it alone can be opened along the street wall.
  const own=m=>{const c=m.clone();c.onBeforeCompile=m.onBeforeCompile;c.customProgramCacheKey=()=>m===wallMat?'home-wall':'home-roof';c.clippingPlanes=homeClip;return c;};
  const hwMesh=new THREE.Mesh(hw.geometry(THREE),own(wallMat)),hrMesh=new THREE.Mesh(hr.geometry(THREE),own(roofMat));
  hwMesh.castShadow=hwMesh.receiveShadow=hrMesh.castShadow=hrMesh.receiveShadow=true;
  homeShells=[hwMesh,hrMesh];
  homeLayer.add(hwMesh,hrMesh);layer.add(homeLayer);
  // The street wall carries the writer's own facade; the volume's other walls keep ordinary openings.
  const {a,ox,oz}=home.facade;
  homeOpenings=planOpenings(homeVolume,heightAt).filter(o=>Math.abs((o.x-a[0])*ox+(o.z-a[1])*oz)>.6);
 }

 // Window and door frames are grey peperino in the photographs, broad and flat.
 const stone=new THREE.MeshStandardMaterial({color:0x8b8880,roughness:.95});
 const glass=new THREE.MeshStandardMaterial({color:0x2a2f33,roughness:.22,metalness:.25});
 const wood=new THREE.MeshStandardMaterial({color:0x6d4a2f,roughness:.8});
 const litGlass=new THREE.MeshStandardMaterial({color:0x1a1f24,roughness:.25,metalness:.2,emissive:0xffb868,emissiveIntensity:0});
 const shutter=new THREE.MeshStandardMaterial({color:0x6b4a31,roughness:.9});
 const door=new THREE.MeshStandardMaterial({color:0x5b3a24,roughness:.8});
 const dress=(target,list,ex,tr)=>{
 const windows=list.filter(o=>o.kind==='window'),doors=list.filter(o=>o.kind==='door');
 const B=(w,h,d)=>new THREE.BoxGeometry(w,h,d),one=B(1,1,1);
 const at=(o,out,dy,side=0,scale)=>({yaw:o.yaw,x:o.x+Math.sin(o.yaw)*out+Math.cos(o.yaw)*side,y:o.y+dy,z:o.z+Math.cos(o.yaw)*out-Math.sin(o.yaw)*side,scale});
 const closed=windows.filter(o=>o.closed),clear=windows.filter(o=>!o.closed);
 // Only the town batch gets varied timber; the cutaway home keeps its authored palette.
 const street=target===layer;
 const colorMaterial=mat=>{if(!street)return mat;const c=mat.clone();c.color.setHex(0xffffff);return c;};
 const timber=(item,o,kind)=>street?{...item,color:streetTimberTint(o,kind)}:item;
 const streetDoor=colorMaterial(door),streetShutter=colorMaterial(shutter),streetInner=colorMaterial(wood);
 const recess=(o,normal)=>o.recessDepth?-o.recessDepth+normal:normal;
 const pane=o=>at(o,recess(o,.015),o.h/2,0,[o.w+(o.recessDepth ? .012 : 0),o.h+(o.recessDepth ? .012 : 0),.04]);
 const doorW=o=>o.w??DOOR_W,doorH=o=>o.h??DOOR_H;
 const archScale=o=>[doorW(o)/DOOR_W,doorH(o)/DOOR_H,1];
 // Plain square doors have a lintel; the rest take a round stone arch and an arched leaf.
 const square=doors.filter(o=>!o.arched),arched=doors.filter(o=>o.arched);
 const R=DOOR_W/2,spring=DOOR_H-R;
 const leafShape=new THREE.Shape();leafShape.moveTo(-R,0);leafShape.lineTo(-R,spring);leafShape.absarc(0,spring,R,Math.PI,0,true);leafShape.lineTo(R,0);leafShape.closePath();
 const frameShape=new THREE.Shape(),F=R+.26;frameShape.moveTo(-F,0);frameShape.lineTo(-F,spring);frameShape.absarc(0,spring,F,Math.PI,0,true);frameShape.lineTo(F,0);frameShape.lineTo(R,0);frameShape.lineTo(R,spring);frameShape.absarc(0,spring,R,0,Math.PI,false);frameShape.lineTo(-R,0);frameShape.closePath();
 const frameGeo=new THREE.ExtrudeGeometry(frameShape,{depth:.16,bevelEnabled:false,curveSegments:10});
 target.add(
  instanced(THREE,one,glass,clear.filter(o=>!o.lit).map(pane),'civita-window-panes'),
  instanced(THREE,one,litGlass,clear.filter(o=>o.lit).map(pane),'civita-window-panes-lit'),
  instanced(THREE,one,streetInner,closed.map(o=>timber(pane(o),o,'shutter')),'civita-window-inner-shutters'),
  instanced(THREE,one,wood,clear.map(o=>at(o,recess(o,.04),o.h/2,0,[.05,o.h,.03])),'civita-window-mullions'),
  instanced(THREE,one,wood,clear.map(o=>at(o,recess(o,.04),o.h*.62,0,[o.w,.05,.03])),'civita-window-transoms'),
  instanced(THREE,one,wood,closed.map(o=>at(o,recess(o,.04),o.h/2,0,[.03,o.h,.02])),'civita-window-shutter-joins'),
  instanced(THREE,one,stone,windows.map(o=>at(o,o.frameDepth?o.frameDepth/2-.01:.07,o.h+(o.frameLintel??.22)/2,0,[o.w+2*(o.frameWidth??.25),o.frameLintel??.22,o.frameDepth??.16])),'civita-window-lintels'),
  instanced(THREE,one,stone,windows.map(o=>at(o,o.frameDepth?o.frameDepth/2+.02:.09,-(o.frameSill??.12)/2,0,[o.w+2*(o.frameWidth!=null?o.frameWidth+.05:.28),o.frameSill??.12,o.frameDepth!=null?o.frameDepth+.08:.22])),'civita-window-sills'),
  instanced(THREE,one,stone,windows.flatMap(o=>[-1,1].map(s=>at(o,o.frameDepth?o.frameDepth/2-.01:.06,o.h/2,s*(o.w/2+(o.frameWidth??.24)/2),[o.frameWidth??.24,o.h,o.frameDepth??.14]))),'civita-window-jambs'),
  instanced(THREE,one,streetShutter,windows.filter(o=>o.shutter).flatMap(o=>[-1,1].map(s=>timber(at(o,.1,o.h/2,s*(o.w*.82+.2),[o.w/2,o.h,.04]),o,'shutter'))),'civita-window-shutters'),
  instanced(THREE,one,streetDoor,square.map(o=>timber(at(o,recess(o,.03),doorH(o)/2,0,[doorW(o),doorH(o),.06]),o,'door')),'civita-door-leaves'),
  instanced(THREE,one,stone,square.map(o=>at(o,.07,doorH(o)+.15,0,[doorW(o)+.6,.3,.2])),'civita-door-lintels'),
  instanced(THREE,one,stone,square.flatMap(o=>[-1,1].map(s=>at(o,.06,doorH(o)/2,s*(doorW(o)/2+.13),[.26,doorH(o),.18]))),'civita-door-jambs'),
  instanced(THREE,new THREE.ShapeGeometry(leafShape,10),streetDoor,arched.map(o=>timber(at(o,o.recessDepth ? -o.recessDepth+.035 : .05,0,0,archScale(o)),o,'door')),'civita-door-arched-leaves'),
  instanced(THREE,frameGeo,stone,arched.map(o=>at(o,-.01,0,0,archScale(o))),'civita-door-arches'),
  instanced(THREE,one,stone,doors.map(o=>at(o,.26,.05,0,[doorW(o)+.5*(o.arched?doorW(o)/DOOR_W:1),.16,.5])),'civita-door-steps'),
  instanced(THREE,one,new THREE.MeshStandardMaterial({color:0x8c7654,roughness:.96}),ex.chimneys,'civita-chimneys'),
  instanced(THREE,one,new THREE.MeshStandardMaterial({color:0x8b5a40,roughness:.9}),ex.caps,'civita-chimney-caps'),
  instanced(THREE,one,new THREE.MeshStandardMaterial({color:0x8c7654,roughness:.96}),ex.ventPosts??[],'civita-chimney-vent-posts'),
  instanced(THREE,new THREE.CylinderGeometry(.05,.05,1,6),new THREE.MeshStandardMaterial({color:0x5c4a3e,roughness:.7,metalness:.2}),ex.pipes,'civita-downpipes'),
 );
 // Solid timber rebates and vertical shutter boards make the inner frame legible
 // from a lane, while sharing geometry and preserving every existing opening.
 const inset=windows.filter(o=>o.recessDepth),insetClosed=inset.filter(o=>o.closed),insetClear=inset.filter(o=>!o.closed);
 const innerTimber=new THREE.MeshStandardMaterial({color:0x493724,roughness:.9});
 const frameParts=insetClear.flatMap(o=>[
  ...[-1,1].map(sign=>at(o,-o.recessDepth+.055,o.h/2,sign*(o.w/2-.035),[.07,o.h,.10])),
  ...[.035,o.h-.035].map(y=>at(o,-o.recessDepth+.055,y,0,[o.w,.07,.10]))
 ]);
 const shutterBoards=insetClosed.flatMap(o=>[-.3,-.1,.1,.3].map(f=>at(o,-o.recessDepth+.038,o.h/2,o.w*f,[.014,o.h-.04,.012])));
 const doorBoards=doors.filter(o=>o.recessDepth).flatMap(o=>[-.36,-.18,0,.18,.36].map(x=>at(o,-o.recessDepth+.064,o.arched?.8*doorH(o)/DOOR_H:doorH(o)/2,x*doorW(o)/DOOR_W,[.014,o.arched?1.52*doorH(o)/DOOR_H:doorH(o)-.10,.01])));
 const iron=new THREE.MeshStandardMaterial({color:0x393b35,roughness:.72,metalness:.35});
 const hardware=insetClosed.flatMap(o=>[.23,o.h-.23].flatMap(y=>[-1,1].map(sign=>at(o,-o.recessDepth+.05,y,sign*o.w*.23,[o.w*.35,.035,.025]))));
 target.add(instanced(THREE,one,innerTimber,frameParts,'civita-recessed-timber-frames'),instanced(THREE,one,innerTimber,shutterBoards,'civita-recessed-shutter-boards'),instanced(THREE,one,innerTimber,doorBoards,'civita-recessed-door-boards'),instanced(THREE,one,iron,hardware,'civita-recessed-shutter-hardware'));
 // MAYOR-163: framed timber faces for ordinary recessed openings. Keep each
 // frame inside the existing opening, below the stone face, and exclude named
 // landmark studies and the protected house. Original geometry; exact door
 // design and finish are not surveyed.
 if(street){
  const eligible=o=>o.recessDepth>=.12&&!o.facadeLandmark&&!o.facadeStudy;
  const shutters=insetClosed.filter(o=>eligible(o)&&o.w>=.55&&o.h>=.7);
  const leaves=square.filter(o=>eligible(o)&&doorW(o)>=.75&&doorH(o)>=1.8);
  const frame=(o,w,h,normal,kind)=>{
   const stile=Math.min(.095,w*.13),rail=Math.min(.11,h*.14);
   return [
    ...[-1,1].map(s=>at(o,recess(o,normal),h/2,s*(w/2-stile/2-.018),[stile,h-.036,.030])),
    ...[rail/2+.018,h-rail/2-.018,h*.48].map(y=>at(o,recess(o,normal),y,0,[w-2*stile-.018,rail,.030]))
   ].map(it=>timber(it,o,kind));
  };
  const batches=[['civita-ordinary-shutter-frames',shutters.flatMap(o=>frame(o,o.w,o.h,.036,'shutter')),shutters.length],
   ['civita-ordinary-door-panels',leaves.flatMap(o=>frame(o,doorW(o),doorH(o),.065,'door')),leaves.length]];
  for(const [name,items,openingCount] of batches){
   const mesh=instanced(THREE,one,streetInner,items,name);
   mesh.userData={interpretive:true,openingCount,partsPerOpening:5,sourceUrl:'https://commons.wikimedia.org/wiki/Category:Civita_di_Bagnoregio'};
   target.add(mesh);
  }
 }
 const trimMesh=new THREE.Mesh(tr.geometry(THREE),new THREE.MeshStandardMaterial({color:0xa79c88,roughness:.95,side:THREE.DoubleSide,vertexColors:true}));trimMesh.name='civita-cornices';trimMesh.castShadow=true;trimMesh.receiveShadow=true;target.add(trimMesh);
 return {windows,doors};
 };
 const {windows,doors}=dress(layer,openings,extras,trim);
 // MAYOR-416: verify the installed unlit clear-window instance matrices.
 // No new draw calls or change to the protected house.
 const clearUnlit=windows.filter(o=>!o.closed&&!o.lit);
 const paneMesh=layer.getObjectByName('civita-window-panes');
 const arcangeli={sourceVolume:ARCANGELI_FRONT_STUDY.volumeId,identityVerified:false,interpretive:true,planned:0,installed:0,invalid:0,rows:[]};
 const matrix=new THREE.Matrix4();
 for(const [index,o] of clearUnlit.entries()){
  if(o.facadeLandmark!=='palazzo-arcangeli-candidate')continue;
  arcangeli.planned++;
  if(!paneMesh?.isInstancedMesh||index>=paneMesh.count){arcangeli.invalid++;continue;}
  paneMesh.getMatrixAt(index,matrix);
  const e=matrix.elements,center=[e[12],e[13],e[14]],size=[Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10])];
  const expected=[o.x+Math.sin(o.yaw)*(-.205),o.y+o.h/2,o.z+Math.cos(o.yaw)*(-.205)];
  const centerError=Math.hypot(...center.map((v,i)=>v-expected[i]));
  const sizeError=Math.hypot(size[0]-o.w-.012,size[1]-o.h-.012,size[2]-.04);
  const valid=o.recessDepth===.22&&Number.isFinite(centerError)&&Number.isFinite(sizeError)&&centerError<.0001&&sizeError<.0001;
  arcangeli.rows.push({index,axis:o.facadeAxis,tier:o.facadeTier,center,size,centerError,sizeError,recessDepth:o.recessDepth??null,valid});
  if(valid)arcangeli.installed++;else arcangeli.invalid++;
 }
 if(centralArticulation.length){const m=instanced(THREE,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.96}),centralArticulation,'civita-central-articulation');m.castShadow=true;m.userData={interpretive:true,identityVerified:false,sourceUrl:'https://www.civitainstitute.org/files/1157.pdf',records:centralArticulation};layer.add(m);}
 if(northArticulation.length){const m=instanced(THREE,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xa7977b,roughness:.96}),northArticulation,'civita-north-articulation');m.castShadow=true;m.receiveShadow=true;m.userData={interpretive:true,identityVerified:false,sourceUrl:'https://www.civitainstitute.org/files/1157.pdf',records:northArticulation};layer.add(m);}
 if(climbers.length){const mesh=instanced(THREE,new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1}),climbers,'civita-vescovile-climbers');mesh.userData={...VESCOVILE_COURTYARD_STUDY,volumeCount:new Set(climbers.map(i=>i.volumeId)).size,leafCount:climbers.length};layer.add(mesh);}
 const palaceVolume=volumes.find(v=>v.id===ALEMANNI_FACADE_REFERENCE.volumeId);
 const palace=palaceVolume?planAlemanniFacade(palaceVolume,heightAt):null;
 if(palace){
  const {a,b,len,yaw,courses}=palace,sx=Math.sin(yaw),sz=Math.cos(yaw);
  const coursesAndCaps=courses.map(c=>({x:(a[0]+b[0])/2+sx*c.out/2,y:c.y+c.h/2,z:(a[1]+b[1])/2+sz*c.out/2,yaw,scale:[len,c.h,c.out]}));
  for(const o of palace.openings.filter(o=>o.facadeTier==='principal'))coursesAndCaps.push({x:o.x+sx*.16,y:o.y+o.h+o.frameLintel+.05,z:o.z+sz*.16,yaw,scale:[o.w+2*o.frameWidth+.22,.10,.34]});
  const stonework=instanced(THREE,new THREE.BoxGeometry(1,1,1),stone,coursesAndCaps,'civita-alemanni-stonework');
  stonework.castShadow=true;
  stonework.userData={...ALEMANNI_FACADE_REFERENCE,courses,principalWindowCaps:7,interpretive:true};
  layer.add(stonework);
  addAlemanniMuseumFront(THREE,layer,planAlemanniMuseumFront(palace));
 }
 if(homeLayer){
  // The chimney over the fireplace is added with the house; a second, random one would sit in the cut part.
  const own=dress(homeLayer,homeOpenings,{chimneys:[],caps:[],pipes:homeExtras.pipes},homeTrim);homeCounts=own;
  homeLayer.traverse(o=>{if(!o.material||homeShells.includes(o))return;const c=o.material.clone();c.clippingPlanes=homeClip;o.material=c;});
 }
 /* Opens the house along its street wall: only the slab between the two planes stays. */
 const cutHome=(active,site)=>{
  if(!homeLayer)return;
  const [front,back]=homeClip;
  if(active&&site){const s=Math.sin(site.yawRadians),c=Math.cos(site.yawRadians),o=site.x*s+site.z*c;front.normal.set(-s,0,-c);front.constant=o+3.26;back.normal.set(s,0,c);back.constant=-o+3.5;}
  else{front.constant=1e6;back.constant=1e6;}
  for(const m of homeShells)m.castShadow=!active;
 };
 layer.userData={source:data.source.attribution,buildingCount:volumes.length,windows:windows.length,doors:doors.length,
  heightsMeasured:true,roofsAndOpeningsInterpretive:true,roofConstructionStudy:{interpretive:true,edges:construction.records,vents:construction.ventRecords,volumeCount:new Set(construction.records.map(r=>r.volumeId)).size},ordinaryRoofClosureStudy:{interpretive:true,edges:construction.ordinaryRecords,volumeCount:new Set(construction.ordinaryRecords.map(r=>r.volumeId)).size,linearM:construction.ordinaryRecords.reduce((n,r)=>n+r.lengthM,0)},masonryStudy:{interpretive:true,sourceUrl:'https://www.civitainstitute.org/files/1157.pdf',records:masonryRecords,volumeCount:new Set(masonryRecords.map(r=>r.volumeId)).size},streetRowStudy:streetRows,streetMaterialStudy:{interpretive:true,stoneTexture:'procedural street tufa',surfaceRelief:{interpretive:true,wallTexture:!!wallRelief,roofTexture:!!tileRelief,textureSize:512,protectedHomeUnchanged:true},timberColors:'stable position hash',protectedHomeUnchanged:true},facadeRecesses:{...facadeCounts,depthM:.22,interpretive:true,arcangeli},physicalCollider:false,foundationSupport:support,
  priestBatterStudy:{sourceUrl:PRIEST_FRONT_STUDY.sourceUrl,identityVerified:false,interpretive:true,segments:batterRecords,linearM:batterRecords.reduce((n,s)=>n+s.end-s.start,0)},priestFrontStudy:{...PRIEST_FRONT_STUDY,installed:windows.filter(o=>o.facadeStudy==='priest-house-candidate').length},landmarkFacades:palace?[{...ALEMANNI_FACADE_REFERENCE,windows:palace.openings.filter(o=>o.kind==='window').length,doors:2}]:[]};
 parent.add(layer);
 return {layer,homeLayer,litGlass,doors,windows,cutHome,wallMap:wallMat.map,counts:{volumes:volumes.length+(homeVolume?1:0),windows:windows.length+homeCounts.windows.length,doors:doors.length+homeCounts.doors.length,recessedFacades:facadeCounts.volumes,recessedWindows:facadeCounts.windows,recessedDoors:facadeCounts.doors}};
}
