import {planRegionalRetainingWalls,planRegionalBoundaryWalls,REGIONAL_WALL_ENVELOPE} from './civita-regional-walls.mjs?v=mayor410';
import {buildCrownClearance} from './civita-tree-clearance.mjs?v=mayor268-regional-clearance';
import {applyNearCrownDetail} from './civita-crown-relief.js?v=mayor423-center-allocation';
import {finishCitySurface} from './civita-surface-finish.js?v=mayor436-canopy-finish';
import {gateOgivalHeight} from './civita-buildings.js?v=mayor437-town-relief';
import {partitionStaticInstances} from './civita-spatial-instances.js?v=mayor240';
/* MAYOR-082 — what makes Civita more than boxes on a hill.
 * MEASURED (Regione Lazio DBGT): retaining and boundary walls, single trees, wood outlines, bridge deck edges and levels.
 * PUBLISHED: bridge spans and piers (ENEA study, doi:10.1007/s13349-022-00628-7).
 * INTERPRETIVE, modelled from photographs: San Donato's facade, the bell chamber, the gate, lanterns, planters.
 */
function rng(seed){let s=seed>>>0||1;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}

class Strip{
 constructor(){this.p=[];this.n=[];this.uv=[];}
 quad(a,b,c,d,explicitUV=null){
  // Surveyed quads can be non-planar: use each actual triangle's normal.
  const normal=(u,v,w)=>{
   const x=v[0]-u[0],y=v[1]-u[1],z=v[2]-u[2],X=w[0]-u[0],Y=w[1]-u[1],Z=w[2]-u[2];
   const n=[y*Z-z*Y,z*X-x*Z,x*Y-y*X],l=Math.hypot(...n);
   return l>1e-12?n.map(k=>k/l):[0,0,0];
  };
  const n1=normal(a,b,c),n2=normal(a,c,d),[x,y,z]=normal(a,b,d);
  this.p.push(...a,...b,...c,...a,...c,...d);
  for(const n of [n1,n2])for(let i=0;i<3;i++)this.n.push(...n);
  // Texture runs along the face: horizontally by whichever axis it follows, flat tops by plan position.
  const flat=Math.abs(y)>.7,alongX=Math.abs(x)<Math.abs(z),uv=q=>flat?[q[0]/3.6,q[2]/3.6]:[(alongX?q[0]:q[2])/3.6,q[1]/3.6];
  const [ua,ub,uc,ud]=explicitUV||[uv(a),uv(b),uv(c),uv(d)];
  this.uv.push(...ua,...ub,...uc,...ua,...uc,...ud);
 }
 geometry(THREE){const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));return g;}
}

export function wallProfile(point,heightAt,kind){
 const ground=heightAt(point[0],point[1]);
 if(kind==='retaining'){const top=Number.isFinite(point[2])?point[2]:ground;return {top:top+.45,bottom:Math.min(ground,top)-2.4};}
 return {top:(Number.isFinite(ground)?ground:point[2]||0)+1.25,bottom:(Number.isFinite(ground)?ground:point[2]||0)-.3};
}

// Shared bounded miters keep surveyed wall centre lines unchanged while closing corner seams.
export function wallOffset(prev,next,half){
 const n=v=>{const len=Math.hypot(...v);return len>=.05&&len<=60?[-v[1]/len,v[0]/len]:null;};
 const a=prev&&n(prev),b=next&&n(next);
 if(!a&&!b)return [0,0];
 if(!a||!b)return (a||b).map(v=>v*half);
 const sx=a[0]+b[0],sz=a[1]+b[1],l=Math.hypot(sx,sz);
 if(l<1e-7)return b.map(v=>v*half);
 const ux=sx/l,uz=sz/l,dot=ux*b[0]+uz*b[1],scale=Math.min(2*half,half/Math.max(.001,dot));
 return [ux*scale,uz*scale];
}
// Retain the existing top profile; only the buried support is extended.
export function wallGroundNode(x,z,ox,oz,base,surfaceHeightAt){
 const samples=[-1,0,1].map(k=>surfaceHeightAt(x+k*ox,z+k*oz));
 const finite=samples.filter(Number.isFinite);
 return {bottom:finite.length?Math.min(base,...finite.map(y=>y-.15)):base,missing:3-finite.length};
}
// MAYOR-265: the boundary wall height is an interpretive 1.25 m, not surveyed.
// Sample the original DEM along the measured centreline instead of bridging
// terrain undulations with a straight line between source endpoints.
export function boundaryWallTop(x,z,oldTop,heightAt){
 const y=heightAt(x,z);
 return Number.isFinite(y)?y+1.25:oldTop;
}
// Keep a consistent horizontal stone scale along bends, independent of azimuth.
export function wallSideUV(a,b,c,d,u0,u1){
 return [[u0/3.6,a[1]/3.6],[u1/3.6,b[1]/3.6],[u1/3.6,c[1]/3.6],[u0/3.6,d[1]/3.6]];
}
function addWalls(strip,lines,heightAt,kind,width,bounds,surfaceHeightAt,stats){
 const vector=(p,q)=>[q[0]-p[0],q[1]-p[1]];
 const valid=(p,q)=>{if(!p||!q)return false;const l=Math.hypot(...vector(p,q)),P=wallProfile(p,heightAt,kind),Q=wallProfile(q,heightAt,kind);return l>=.05&&l<=60&&[P.top,P.bottom,Q.top,Q.bottom].every(Number.isFinite);};
 for(const line of lines){
  if(!line.some(p=>p[0]>bounds[0]&&p[0]<bounds[2]&&p[1]>bounds[1]&&p[1]<bounds[3]))continue;
  let nodes=[];
  const flush=()=>{
   if(nodes.length<2){nodes=[];return;}
   // One shared bottom at every joint, including original surveyed corners.
   // Neighboring samples protect the interval between nodes, without moving wall tops.
   const raw=nodes.map(n=>n.bottom);
   nodes.forEach((n,i)=>{n.bottom=Math.min(raw[i],raw[i-1]??raw[i],raw[i+1]??raw[i]);if(n.bottom<n.base-1e-7)stats.lowered++;});
   const p=(n,y,k)=>[n.x+n.ox*k,y,n.z+n.oz*k];
   let chainage=0;
   for(let j=0;j<nodes.length-1;j++){
    const a=nodes[j],b=nodes[j+1];
    const al=p(a,a.bottom,1),ar=p(a,a.bottom,-1),bl=p(b,b.bottom,1),br=p(b,b.bottom,-1);
    const at=p(a,a.top,1),au=p(a,a.top,-1),bt=p(b,b.top,1),bu=p(b,b.top,-1);
    const end=chainage+Math.hypot(b.x-a.x,b.z-a.z);
    strip.quad(al,bl,bt,at,wallSideUV(al,bl,bt,at,chainage,end));
    strip.quad(br,ar,au,bu,wallSideUV(br,ar,au,bu,end,chainage));
    strip.quad(at,bt,bu,au);
    stats.sideLengthM+=end-chainage;chainage=end;
    if(j===0)strip.quad(ar,al,at,au);
    if(j===nodes.length-2)strip.quad(bl,br,bu,bt);
    stats.spans++;
   }
   nodes=[];
  };
  for(let i=0;i<line.length-1;i++){
   const a=line[i],b=line[i+1];if(!valid(a,b)){flush();continue;}
   const A=wallProfile(a,heightAt,kind),B=wallProfile(b,heightAt,kind),v=vector(a,b);
   const prev=valid(line[i-1],a),next=valid(b,line[i+2]);
   const [ax,az]=wallOffset(prev?vector(line[i-1],a):null,v,width/2);
   const [bx,bz]=wallOffset(v,next?vector(b,line[i+2]):null,width/2);
   const n=Math.ceil(Math.hypot(...v)/.5);
   for(let j=nodes.length?1:0;j<=n;j++){
    const t=j/n,x=a[0]+v[0]*t,z=a[1]+v[1]*t,ox=ax+(bx-ax)*t,oz=az+(bz-az)*t;
    const oldTop=A.top+(B.top-A.top)*t,base=A.bottom+(B.bottom-A.bottom)*t;
    // MAYOR-266: the terrain-following crest is diagnostic only: its first
    // actual render occluded the protected home street view. Preserve the
    // previous crest until independent wall height/access evidence exists.
    const candidateTop=kind==='boundary'?boundaryWallTop(x,z,oldTop,heightAt):oldTop;
    const top=oldTop;
    if(kind==='boundary'){
     const delta=candidateTop-oldTop;
     if(top!==oldTop)stats.boundaryAppliedAdjustments++;
     if(Math.abs(delta)>.5)stats.boundaryAdjustedOverHalf++;
     if(delta>=1.25)stats.boundaryPreviouslyBuried++;
     stats.boundaryMaxAdjustmentM=Math.max(stats.boundaryMaxAdjustmentM,Math.abs(delta));
    }
    const support=wallGroundNode(x,z,ox,oz,base,surfaceHeightAt);
    stats.nodes++;stats.missing+=support.missing;
    nodes.push({x,z,ox,oz,top,base,bottom:support.bottom});
   }
   if(!next)flush();
  }
  flush();
 }
}

// MAYOR-217: four interlocking irregular crown masses, an interpretive
// silhouette study prompted by the 2024 aerial reference. Preserve the
// 80-triangle budget, instance transforms, source root coordinates, and
// conservative unit-sphere envelope; no species or surveyed crown claim.
// MAYOR-235: connected crown, four directional lobes, same 80 triangles.
// Existing roots and instance transforms retained; not a measured plant profile.
// MAYOR-276: original local leaf-tone study on existing crown meshes.
 // No new roots, species, dimensions or surveyed canopy evidence.
export function canopySurfaceTint(x,y,z){
 const h=Math.max(0,Math.min(1,(y+1)*.5));
 const leaf=.5+.5*Math.sin(12*x+5*z)*Math.cos(10*z-4*y);
 const fold=.5+.5*Math.cos(6*x-7*y+3*z);
 const t=.65+.21*h+.08*leaf+.035*fold;
 return [t*.97,t,t*(.92+.06*h)];
}
// MAYOR-277: bounded original woody silhouette on existing source roots.
// No surveyed trunk dimensions, species, root movement or new planting.
export function treeTrunkGeometry(THREE){
 const g=new THREE.CylinderGeometry(.12,.2,1,7,3),p=g.attributes.position;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),t=Math.max(0,Math.min(1,y+.5));
  const mid=Math.sin(Math.PI*t),radius=.2-.08*t;
  // The lean plus reduced midsection stays inside the former tapered cylinder.
  const bend=.11*radius*mid,shrink=1-.15*mid;
  p.setXYZ(i,x*shrink+bend,y,z*shrink+.025*radius*mid);
 }
 g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 g.userData={interpretive:true,sourceRootUnchanged:true};return g;
}
// MAYOR-438: retain the four major lobes and add recessed secondary scallops.
const crownAxes=[[.10,.98,.10],[-.87,.22,.42],[.80,.36,-.46],[.30,-.22,.93]].map(v=>{const n=Math.hypot(...v);return v.map(x=>x/n);});
export function treeCanopyRadius(x,y,z){
 const l=Math.hypot(x,y,z)||1;x/=l;y/=l;z/=l;
 let peak=0;for(const v of crownAxes)peak=Math.max(peak,Math.max(0,x*v[0]+y*v[1]+z*v[2])**3);
 const baseline=Math.max(.66,Math.min(.99,.69+.29*peak+.017*Math.sin(7*x+3*y)*Math.cos(5*z-2*y)+.022*Math.cos(5*x-6*z+2*y)));
 // Inward only: preserve the old directional envelope and major crown tips.
 const scallop=(.5+.5*Math.sin(11*x+5*y-3*z)*Math.cos(9*z-4*y+2*x))**2;
 return Math.max(.66,baseline-.065*(1-peak)*scallop);
}
export function treeCanopyGeometry(THREE){
 const g=new THREE.IcosahedronGeometry(1,1),p=g.attributes.position;
 const radial=treeCanopyRadius;
 const normals=[],colours=[],d=new THREE.Vector3(),grad=new THREE.Vector3(),n=new THREE.Vector3(),eps=.001;
 for(let i=0;i<p.count;i++){
  d.fromBufferAttribute(p,i).normalize();const {x,y,z}=d,r=radial(x,y,z);
  p.setXYZ(i,x*r,y*r,z*r);
  grad.set((radial(x+eps,y,z)-radial(x-eps,y,z))/(2*eps),(radial(x,y+eps,z)-radial(x,y-eps,z))/(2*eps),(radial(x,y,z+eps)-radial(x,y,z-eps))/(2*eps));
  grad.addScaledVector(d,-grad.dot(d));n.copy(d).addScaledVector(grad,-1/r).normalize();normals.push(n.x,n.y,n.z);
  colours.push(...canopySurfaceTint(x,y,z));
 }
 g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
 g.userData={crownLobes:crownAxes.length,secondaryScallops:true,connectedCrown:true,interpretive:true};
 g.computeBoundingBox();g.computeBoundingSphere();return g;
}
// Preserve surveyed horizontal tree locations; render roots on the actual triangulated terrain.
export function treeRenderBase(x,z,sourceY,surfaceHeightAt){
 const y=surfaceHeightAt(x,z);
 return Number.isFinite(y)?y:sourceY;
}
// MAYOR-208: low woodland silhouette study, not a measured crown/species inventory.
// The 2024 aerial reference shows a continuous irregular canopy in the valleys.
// Keep source points and horizontal extent; lower only algorithmic woodland outside the village.
export function treeCanopyProfile({measured,village,cypress,h,r}){
 const woodland=!measured&&!village&&!cypress;
 // Wider asymmetric primary mass inside the prior maximum 1.24r side-crown envelope.
 return {woodland,mainWidth:r*(woodland?1.18:1),mainDepth:r*(woodland?1.06:1),mainY:h*(woodland?.52:cypress?.64:.62),mainHeight:h*(woodland?.48:cypress?.42:.42),
 sideY:h*(woodland?.39:cypress?.44:.5),sideOffset:r*(woodland?.46:cypress?.25:.62),
 sideRadius:cypress?r*.70:r*(woodland?.78:.68),sideHeight:cypress?h*.24:h*(woodland?.36:.3)};
}
// MAYOR-209: source rows are retained; reject only procedural tree roots inside
// surveyed building footprints, never a measured ALBERO point. Coordinates and
// per-tree RNG sequence remain stable. BOSCO polygons are 2014 woodland bounds,
// not an individual tree survey (see build_civita_dbt.py scatter_woods).
export function treeBuildingExclusions(data){
 const buildings=(data.volumes||[]).map(({id,ring})=>({id,ring,x0:Math.min(...ring.map(p=>p[0])),x1:Math.max(...ring.map(p=>p[0])),z0:Math.min(...ring.map(p=>p[1])),z1:Math.max(...ring.map(p=>p[1]))}));
 const hits=[];
 for(const [index,[x,z]] of (data.trees_scattered||[]).entries()){
  for(const {id,ring,x0,x1,z0,z1} of buildings){
   if(x<x0||x>x1||z<z0||z>z1)continue;
   let inside=false;
   for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
   }
   if(inside){hits.push({index,building:id,x,z});break;}
  }
 }
 return hits;
}
// MAYOR-222: interpretive woody forks on existing surveyed broad-tree roots.
// No new planting, species, measured dimensions or crown footprint.
export function treeBranchSegments(x,z,y,h,r,yaw){
 if(![x,z,y,h,r,yaw].every(Number.isFinite)||h<=0||r<=0)return [];
 return [0,1,2].map(i=>{
  const angle=yaw+i*2*Math.PI/3,reach=r*(.46+.045*i);
  return {from:[x,y+h*(.25+.035*i),z],to:[x+Math.cos(angle)*reach,y+h*(.54+.025*i),z+Math.sin(angle)*reach],radiusScale:Math.min(1.5,Math.max(.7,r*.36))};
 });
}
function buildSurveyedTreeBranches(THREE,layer,segments){
 if(!segments.length)return;
 const source=new THREE.InstancedMesh(new THREE.CylinderGeometry(.035,.105,1,5),new THREE.MeshStandardMaterial({color:0x51412f,roughness:1}),segments.length);
 source.name='civita-surveyed-tree-branches';source.castShadow=true;source.receiveShadow=true;
 source.userData={interpretive:true,sourceRoots:'DBGT 2014 ALBERO',branchesPerBroadTree:3};
 const a=new THREE.Vector3(),b=new THREE.Vector3(),dir=new THREE.Vector3(),mid=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),q=new THREE.Quaternion(),s=new THREE.Vector3(),m=new THREE.Matrix4();
 segments.forEach(({from,to,radiusScale},i)=>{
  a.fromArray(from);b.fromArray(to);dir.subVectors(b,a);const length=dir.length();
  mid.addVectors(a,b).multiplyScalar(.5);q.setFromUnitVectors(up,dir.normalize());
  s.set(radiusScale,length,radiusScale);m.compose(mid,q,s);source.setMatrixAt(i,m);
 });
 source.instanceMatrix.needsUpdate=true;layer.add(partitionStaticInstances(THREE,source));source.dispose();
}
// MAYOR-292: compact generic form for legacy unverified spires. This is not a species or measured height.
export function neutralNarrowTreeHeight(legacyHeight){return 4.8+(legacyHeight-8)*.6;}
// MAYOR-371: sample actual rendered terrain across the existing trunk base disk.
 // No root XZ, crown, species or height measurement is inferred. The 4cm
 // margin and 1.5m depth cap are model safety choices; unresolved cases remain reported.
export function treeRootSupport(x,z,ground,radius,heightAt){
 const base=.08,limit=1.5;
 if(![x,z,ground,radius].every(Number.isFinite)||radius<=0||typeof heightAt!=='function')return {depth:base,requiredDepth:null,status:'unavailable',samples:0};
 const points=[heightAt(x,z)];
 for(const f of [.5,1])for(let i=0;i<16;i++){const angle=i*Math.PI/8;points.push(heightAt(x+Math.cos(angle)*radius*f,z+Math.sin(angle)*radius*f));}
 if(!points.every(Number.isFinite))return {depth:base,requiredDepth:null,status:'unavailable',samples:points.filter(Number.isFinite).length};
 const requiredDepth=Math.max(base,ground-Math.min(...points)+.04),depth=Math.min(limit,requiredDepth);
 return {depth,requiredDepth,status:requiredDepth>limit?'capped':depth>base+1e-8?'extended':'baseline',samples:points.length};
}
function buildTrees(THREE,layer,data,surfaceHeightAt){
 const branchSegments=[];
 const rootSupport={baseline:0,extended:0,capped:0,unavailable:0,measuredExtended:0,nearExtended:0,over25cm:0,over50cm:0,maxDepthM:0,maxRequiredDepthM:0,sampleCount:0,interpretive:true};
 const all=[...data.trees_measured.map(t=>[...t,1]),...data.trees_scattered.map(t=>[...t,0])];
 const clearance=buildCrownClearance(data.volumes),clearanceResults=[];
 const random=rng(82),excluded=treeBuildingExclusions(data),omittedIndices=new Set(excluded.map(e=>e.index+data.trees_measured.length)),count=all.length-excluded.length;
 let installed=0;
 const trunk=new THREE.InstancedMesh(treeTrunkGeometry(THREE),new THREE.MeshStandardMaterial({color:0x4a3a2a,roughness:1}),count);
 const crown=new THREE.InstancedMesh(treeCanopyGeometry(THREE),finishCitySurface(new THREE.MeshStandardMaterial({color:0xffffff,roughness:.94,flatShading:false,vertexColors:true}),'canopy'),count);
 const side=new THREE.InstancedMesh(crown.geometry,crown.material,count);
 const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),s=new THREE.Vector3(),p=new THREE.Vector3(),c=new THREE.Color();
 all.forEach(([x,z,sourceY],sourceIndex)=>{
  const omitted=omittedIndices.has(sourceIndex),i=installed;
  const y=treeRenderBase(x,z,sourceY,surfaceHeightAt);
  // Legacy narrow proxies were randomly selected at mapped roots; species is unknown. Retain the random stream, not the spire-like shape.
  const measured=all[sourceIndex][3]===1,village=x>-135&&x<175&&z>-115&&z<75,cypress=measured&&village&&random()<.4;
  const legacyHeight=cypress?8+random()*5:3.6+random()*4.6,r=cypress?.62+random()*.3:1.9+random()*2.1;
  const h=cypress?neutralNarrowTreeHeight(legacyHeight):legacyHeight;
  // Source roots remain fixed; only an existing interpretive upper geometry envelope can shrink.
  const envelope=1.001*Math.max(r,cypress?r*.62+.01:r*1.30);
  const cap=!omitted?clearance(x,z,y,y+h*1.12,envelope):{scale:1,status:'clear'};
  const horizontalScale=cap.scale;
  if(cap.status!=='clear')clearanceResults.push({sourceIndex:sourceIndex,measured,x,z,...cap});
  e.set(0,random()*6.28,0);q.setFromEuler(e);
  if(measured&&!cypress&&!omitted)branchSegments.push(...treeBranchSegments(x,z,y,h,r*horizontalScale,e.y));
  const trunkTop=h*(cypress?.4:.41),trunkWidth=cypress?.7:1+r*.12;
  const support=omitted?{depth:.08}:treeRootSupport(x,z,y,.2*trunkWidth,surfaceHeightAt);
  const rootDepth=support.depth;
  if(!omitted){
   rootSupport[support.status]++;
   if(support.depth>.08+1e-8){
    if(measured)rootSupport.measuredExtended++;
    if(x>=-160&&x<210&&z>=-140&&z<110)rootSupport.nearExtended++;
   }
   if(support.depth>.25)rootSupport.over25cm++;
   if(support.depth>.50)rootSupport.over50cm++;
   rootSupport.maxDepthM=Math.max(rootSupport.maxDepthM,support.depth);
   rootSupport.maxRequiredDepthM=Math.max(rootSupport.maxRequiredDepthM,support.requiredDepth??0);
   rootSupport.sampleCount+=support.samples;
  }
  // Keep the original crown/trunk junction at y+trunkTop; extend only the
  // existing instance's lower bound, with no extra geometry or draw calls.
  p.set(x,y+(trunkTop-rootDepth)/2,z);s.set(trunkWidth,trunkTop+rootDepth,trunkWidth);m.compose(p,q,s);if(!omitted)trunk.setMatrixAt(i,m);
  const profile=treeCanopyProfile({measured,village,cypress,h,r});
  p.set(x,y+profile.mainY,z);s.set(profile.mainWidth*horizontalScale,profile.mainHeight,profile.mainDepth*horizontalScale);m.compose(p,q,s);if(!omitted)crown.setMatrixAt(i,m);
  if(cypress)c.setRGB(.09+random()*.05,.16+random()*.08,.06+random()*.03);else c.setRGB(.1+random()*.08,.17+random()*.1,.06+random()*.04);if(!omitted)crown.setColorAt(i,c);
  // A second, offset mass breaks the lollipop outline.
  const a=random()*6.28,k=profile.sideOffset*horizontalScale;p.set(x+Math.cos(a)*k,y+profile.sideY,z+Math.sin(a)*k);s.set(profile.sideRadius*horizontalScale,profile.sideHeight,profile.sideRadius*horizontalScale);m.compose(p,q,s);if(!omitted)side.setMatrixAt(i,m);
  c.multiplyScalar(.8+random()*.3);if(!omitted){side.setColorAt(i,c);installed++;}
 });
 for(const mesh of [trunk,crown,side]){mesh.count=installed;mesh.userData.sourceTreeRows=all.length;mesh.userData.excludedProceduralRoots=excluded.length;mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=true;mesh.frustumCulled=false;}
 crown.instanceColor.needsUpdate=true;side.instanceColor.needsUpdate=true;trunk.name='civita-tree-trunks';crown.name='civita-tree-crowns';side.name='civita-tree-side-crowns';
 // Keep source positions and seeded transforms/colours of all admitted trees.
 // The former world-wide batches forced 1.29M tree triangles through every
 // camera, even when most of the forest was behind it or beyond the frustum.
 for(const mesh of [trunk,crown,side]){
  // Finer cells near the inhabited plateau; preserve outer 200m grid and every source transform.
  const group=partitionStaticInstances(THREE,mesh,{nearBounds:[-160,-140,210,110],nearCellSize:64});
  // Receive architectural/canopy shadows in inhabited near cells only; keep far batches cheap.
  for(const cell of group.children)cell.receiveShadow=cell.userData.cellBand==='near';
  layer.add(mesh===trunk?group:applyNearCrownDetail(THREE,group));
  mesh.dispose(); // Release only the unused instance buffers, not shared assets.
 }
 buildSurveyedTreeBranches(THREE,layer,branchSegments);
 layer.userData.treeCrownClearance={interpretive:true,results:clearanceResults};
 layer.userData.treeRootSupport=rootSupport;
 return installed;
}

function arcResample(line,n){
 const d=[0];for(let i=1;i<line.length;i++)d.push(d[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
 const total=d.at(-1),out=[];
 for(let k=0;k<=n;k++){
  const t=total*k/n;let j=1;while(j<line.length-1&&d[j]<t)j++;
  const f=(t-d[j-1])/((d[j]-d[j-1])||1),a=line[j-1],b=line[j];
  out.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f]);
 }
 return out;
}

/* The two long surveyed deck edges, ordered from the Civita end. */
export function bridgeEdges(data){
 // The sheet also holds other bridges; Civita's is the pair between the village and Bagnoregio.
 const long=data.bridge_edges.filter(e=>e.length>8&&e.every(p=>p[0]>-400&&p[0]<-100&&p[1]>0&&p[1]<220));
 if(long.length!==2)throw new Error('Expected two surveyed bridge edges');
 const fromCivita=e=>e[0][0]>e.at(-1)[0]?e:[...e].reverse();
 return long.map(fromCivita);
}

function buildBridge(THREE,layer,data,heightAt){
 const [L,R]=bridgeEdges(data).map(e=>arcResample(e,84));
 const deck=new Strip(),under=new Strip();
 for(let i=0;i<84;i++){
  const a=L[i],b=L[i+1],c=R[i+1],d=R[i],y=p=>[p[0],p[2],p[1]],dn=p=>[p[0],p[2]-.8,p[1]];
  deck.quad(y(a),y(d),y(c),y(b));
  under.quad(dn(a),dn(b),dn(c),dn(d));
  under.quad(dn(b),dn(a),y(a),y(b));
  under.quad(dn(d),dn(c),y(c),y(d));
 }
 // Close the two exposed deck end planes. Orient their normals away from the adjacent span.
 for(const [i,j] of [[0,1],[84,83]]){
  const a=L[i],b=R[i],A=[a[0],a[2],a[1]],B=[b[0],b[2],b[1]],C=[b[0],b[2]-.8,b[1]],D=[a[0],a[2]-.8,a[1]];
  const dx=a[0]+b[0]-L[j][0]-R[j][0],dz=a[1]+b[1]-L[j][1]-R[j][1];
  const dot=(b[1]-a[1])*dx-(b[0]-a[0])*dz;
  if(dot>=0)under.quad(A,B,C,D);else under.quad(D,C,B,A);
 }
 const concrete=new THREE.MeshStandardMaterial({color:0xdcd9cf,roughness:.92,side:THREE.DoubleSide});
 const paving=new THREE.MeshStandardMaterial({color:0xb0aba0,roughness:.95,side:THREE.DoubleSide});
 const deckMesh=new THREE.Mesh(deck.geometry(THREE),paving);deckMesh.name='civita-bridge-deck';deckMesh.receiveShadow=true;
 const underMesh=new THREE.Mesh(under.geometry(THREE),concrete);underMesh.name='civita-bridge-beams';underMesh.castShadow=true;
 layer.add(deckMesh,underMesh);
 // 14 spans, 13 piers: four columns on the first nine from the Civita end, two on the last four (ENEA).
 const columns=[];
 for(let k=1;k<=13;k++){
  const i=Math.round(k*84/14),a=L[i],b=R[i],large=k<=9;
  const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,deckY=(a[2]+b[2])/2;
  const dx=L[i+1][0]+R[i+1][0]-L[i-1][0]-R[i-1][0],dz=L[i+1][1]+R[i+1][1]-L[i-1][1]-R[i-1][1],len=Math.hypot(dx,dz);
  if(len<1e-8)continue;
  const tx=dx/len,tz=dz/len,nx=tz,nz=-tx;
  // ENEA §2: cap dimensions for piers 1–9; short-cap thickness and
  // column offsets are interpretive, not a measured support survey.
  const length=large?3.25:1,width=2.8,depth=.65;
  // Preserve flat cap dimensions and the surveyed sloping deck; seats are interpretive.
  underMesh.updateMatrixWorld(true);
  const underside=(side,along)=>{
   const ray=new THREE.Raycaster(new THREE.Vector3(x+nx*side+tx*along,deckY+2,z+nz*side+tz*along),new THREE.Vector3(0,-1,0));
   return ray.intersectObject(underMesh,false)[0]?.point.y;
  };
  const samples=[];let missing=0;
  for(let u=0;u<=8;u++)for(let v=0;v<=8;v++){
   const h=underside((u/8-.5)*width,(v/8-.5)*length);
   if(Number.isFinite(h))samples.push(h);else missing++;
  }
  const top=samples.length?Math.min(...samples)-.015:deckY-.78,bottom=top-depth;
  const offsets=large?[[-.55,-.70],[.55,-.70],[-.55,.70],[.55,.70]]:[[-.56,0],[.56,0]];
  const countBefore=columns.length;
  for(const [side,along] of offsets){
   const cx=x+nx*side+tx*along,cz=z+nz*side+tz*along,g=heightAt(cx,cz),columnTop=bottom+.02;
   if(Number.isFinite(g)&&g<columnTop-.3)columns.push({x:cx,z:cz,top:columnTop,bottom:g-1,pier:k});
  }
  const cap=new THREE.Mesh(new THREE.BoxGeometry(width,depth,length),concrete);
  cap.name='civita-bridge-pier-cap-'+k;cap.position.set(x,top-depth/2,z);cap.rotation.y=Math.atan2(tx,tz);
  cap.castShadow=cap.receiveShadow=true;
  cap.userData={pier:k,approximateStation:true,shortDepthAssumed:!large,columnOffsetsAssumed:true,columnStart:countBefore,columnCount:columns.length-countBefore};
  cap.userData.undersideSamples=samples.length;cap.userData.undersideMissing=missing;
  layer.add(cap);
  // Two geometric bearing-seat proxies; NOT measured lead pads.
  for(const side of [-.55,.55]){
   // Sample the actual triangulated underside over the footprint, not just its corners.
   const n=4,at=(u,v,h)=>[x+nx*u+tx*v,h,z+nz*u+tz*v],high=[],low=[];
   let valid=true;
   for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=side-.16+.32*i/n,v=-.18+.36*j/n,h=underside(u,v);
    if(!Number.isFinite(h)||h<top)valid=false;
    high.push(at(u,v,h+.01));low.push(at(u,v,top-.01));
   }
   if(!valid)continue;
   const seat=new Strip(),idx=(i,j)=>j*(n+1)+i;
   for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const ids=[idx(i,j),idx(i+1,j),idx(i+1,j+1),idx(i,j+1)];
    seat.quad(...ids.map(k=>high[k]));seat.quad(...ids.map(k=>low[k]).reverse());
   }
   const edge=(a,b)=>seat.quad(low[a],low[b],high[b],high[a]);
   for(let i=0;i<n;i++){edge(idx(i,0),idx(i+1,0));edge(idx(i+1,n),idx(i,n));}
   for(let j=0;j<n;j++){edge(idx(n,j),idx(n,j+1));edge(idx(0,j+1),idx(0,j));}
   const mesh=new THREE.Mesh(seat.geometry(THREE),concrete);
   mesh.name='civita-bridge-bearing-seat-'+k;mesh.userData={pier:k,interpretive:true,side};
   mesh.castShadow=mesh.receiveShadow=true;layer.add(mesh);
  }
 }
 const col=new THREE.InstancedMesh(new THREE.CylinderGeometry(.25,.25,1,10),concrete,columns.length);
 const m=new THREE.Matrix4(),q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3();
 columns.forEach((c,i)=>{p.set(c.x,(c.top+c.bottom)/2,c.z);s.set(1,c.top-c.bottom,1);m.compose(p,q,s);col.setMatrixAt(i,m);});
 col.instanceMatrix.needsUpdate=true;col.castShadow=true;col.frustumCulled=false;col.name='civita-bridge-columns';layer.add(col);
 // Interpretive metalwork on the measured deck edges, with actual depth and terminal posts.
 const rail=new Strip(),post=new Strip();
 const prism=(strip,a,b,width,height)=>{
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1e-8)return;
  const nx=-(b[1]-a[1])/len*width/2,nz=(b[0]-a[0])/len*width/2;
  const A=[a[0]+nx,a[2],a[1]+nz],B=[b[0]+nx,b[2],b[1]+nz],C=[b[0]-nx,b[2],b[1]-nz],D=[a[0]-nx,a[2],a[1]-nz];
  const up=q=>[q[0],q[1]+height,q[2]],E=up(A),F=up(B),G=up(C),H=up(D);
  strip.quad(A,B,F,E);strip.quad(B,C,G,F);strip.quad(C,D,H,G);strip.quad(D,A,E,H);
  strip.quad(E,F,G,H);strip.quad(D,C,B,A);
 };
 for(const e of [L,R]){
  for(let i=0;i<84;i++){
   const a=e[i],b=e[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<1e-8)continue;
   // Slight overlap at joins avoids open seams at a change in deck direction.
   const t=.025/len,point=(f,h)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f+h];
   for(const h of [1.05,.55])prism(rail,point(-t,h),point(1+t,h),.055,.05);
  }
  for(let i=0;i<=84;i+=2){
   const a=e[Math.max(0,i-1)],b=e[Math.min(84,i+1)],c=e[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<1e-8)continue;
   const dx=.03*(b[0]-a[0])/len,dz=.03*(b[1]-a[1])/len;
   prism(post,[c[0]-dx,c[1]-dz,c[2]-.04],[c[0]+dx,c[1]+dz,c[2]-.04],.06,1.14);
  }
 }
 const railMat=new THREE.MeshStandardMaterial({color:0x4b4c4a,metalness:.4,roughness:.6,side:THREE.DoubleSide});
 const railMesh=new THREE.Mesh(rail.geometry(THREE),railMat),postMesh=new THREE.Mesh(post.geometry(THREE),railMat);
 railMesh.name='civita-bridge-railings';postMesh.name='civita-bridge-railing-posts';
 railMesh.castShadow=postMesh.castShadow=true;layer.add(railMesh,postMesh);
 return columns.length;
}

function centroid(ring){return [ring.reduce((a,p)=>a+p[0],0)/ring.length,ring.reduce((a,p)=>a+p[1],0)/ring.length];}
function facing(v,dir){
 let best=null;
 v.ring.forEach((a,i)=>{
  const b=v.ring[(i+1)%v.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),[ox,oz]=v.walls[i],score=(ox*dir[0]+oz*dir[1])*Math.min(len,12);
  if(!best||score>best.score)best={score,a,b,len,ox,oz};
 });
 return best;
}
const box=(THREE,g,mat,w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;};

/* A group whose +Z faces out of a wall, centred at the wall's foot. */
function wallFrame(THREE,parent,wall,y,name){
 const g=new THREE.Group();g.name=name;
 g.position.set((wall.a[0]+wall.b[0])/2,y,(wall.a[1]+wall.b[1])/2);
 g.rotation.y=Math.atan2(wall.ox,wall.oz);parent.add(g);return g;
}
export function arch(THREE,g,mat,dark,width,height,x,y,z,pointed=false){
 const shape=new THREE.Shape(),w=width/2,spring=height-w*(pointed?1.2:1);
 shape.moveTo(-w,0);shape.lineTo(-w,spring);
 if(pointed)shape.quadraticCurveTo(-w*.9,spring+w*.8,0,height);else shape.absarc(0,spring,w,Math.PI,0,true);
 if(pointed)shape.quadraticCurveTo(w*.9,spring+w*.8,w,spring);
 shape.lineTo(w,0);shape.closePath();
 // No fill means an open arch you can walk through.
 if(dark){const opening=new THREE.Mesh(new THREE.ShapeGeometry(shape),dark);opening.position.set(x,y,z+.02);g.add(opening);}
 const frame=new THREE.Shape();const fw=w+.34;
 frame.moveTo(-fw,0);frame.lineTo(-fw,spring);
 if(pointed)frame.quadraticCurveTo(-fw*.9,spring+fw*.85,0,height+.42);else frame.absarc(0,spring,fw,Math.PI,0,true);
 if(pointed)frame.quadraticCurveTo(fw*.9,spring+fw*.85,fw,spring);
 frame.lineTo(fw,0);
 // Open-bottom portal: return along the inner contour in reverse. A hole
 // touching the outer baseline is not a valid polygon-with-hole.
 frame.lineTo(w,0);frame.lineTo(w,spring);
 if(pointed){frame.quadraticCurveTo(w*.9,spring+w*.8,0,height);frame.quadraticCurveTo(-w*.9,spring+w*.8,-w,spring);}
 else frame.absarc(0,spring,w,0,Math.PI,false);
 frame.lineTo(-w,0);frame.closePath();
 const f=new THREE.Mesh(new THREE.ExtrudeGeometry(frame,{depth:.22,bevelEnabled:false}),mat);f.position.set(x,y,z-.04);f.castShadow=true;g.add(f);return f;
}

// Sample rendered terrain in the rotated facade frame, not the survey centroid.
export function stairTerrainBacking(frame,width,depth,z,top,surfaceHeightAt){
 const c=Math.cos(frame.rotation.y),s=Math.sin(frame.rotation.y),nx=Math.max(1,Math.ceil(width/.2)),nz=Math.max(1,Math.ceil(depth/.1));
 let min=Infinity,max=-Infinity,missing=0,occluded=0;
 for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
  const x=-width/2+width*i/nx,lz=z-depth/2+depth*j/nz;
  const y=surfaceHeightAt(frame.position.x+x*c+lz*s,frame.position.z-x*s+lz*c)-frame.position.y;
  if(!Number.isFinite(y)){missing++;continue;}
  min=Math.min(min,y);max=Math.max(max,y);if(y>=top)occluded++;
 }
 const count=(nx+1)*(nz+1),complete=missing===0;
 return {bottom:complete?Math.min(.005,min-.005):.005,count,missing,occluded,min:count===missing?null:min,max:count===missing?null:max,complete};
}
export function firstStairTop(support,nominalTop=.175,nextTop=.345){
 if(!support.complete||!Number.isFinite(support.max))return nominalTop;
 const target=Math.max(nominalTop,support.max+.005);
 // Small, interpretive clearance only; do not invent a new entrance level.
 return target<=Math.min(.19,nominalTop+.015,nextTop-.14)?target:nominalTop;
}
/* Three contiguous survey frontage edges, not the southern aisle alone.
 * Source: Sailko, CC BY 3.0, 2020-06-20, San Donato exterior (see userData).
 * Original procedural geometry; all decorative proportions are interpretive. */
export const SAN_DONATO_FRONT=Object.freeze([
 ['VT334_0000040709-485',6],['VT334_0000040709-486',5],['VT334_0000040709-484',1]
]);
export function planSanDonatoFront(data){
 const edges=SAN_DONATO_FRONT.map(([id,i])=>{const v=data.volumes.find(b=>b.id===id);return v?{id,v,a:v.ring[i],b:v.ring[(i+1)%v.ring.length]}:null;});
 if(edges.some(e=>!e))return null;
 for(let i=1;i<edges.length;i++)if(Math.hypot(edges[i].a[0]-edges[i-1].b[0],edges[i].a[1]-edges[i-1].b[1])>.06)return null;
 const c=edges[1],len=Math.hypot(c.b[0]-c.a[0],c.b[1]-c.a[1]),tx=(c.b[0]-c.a[0])/len,tz=(c.b[1]-c.a[1])/len;
 const mx=(c.a[0]+c.b[0])/2,mz=(c.a[1]+c.b[1])/2,ox=-tz,oz=tx;
 const along=p=>(p[0]-mx)*tx+(p[1]-mz)*tz,normal=p=>(p[0]-mx)*ox+(p[1]-mz)*oz;
 const left=along(edges[0].a),right=along(edges[2].b);
 const maxDeviation=Math.max(...edges.flatMap(e=>[Math.abs(normal(e.a)),Math.abs(normal(e.b))]));
 if(!(left<-len/2&&right>len/2&&maxDeviation<.25))return null;
 const base=c.v.base_y,H=c.v.eave_y-base+1.2,lower=H*.67;
 return {wall:{a:c.a,b:c.b,len,ox,oz},sourceVolumes:edges.map(e=>e.id),left,right,width:right-left,centralWidth:len,base,H,lower,maxDeviation,
  portalCenters:[(left-len/2)/2,0,(right+len/2)/2],maxFacadeProjection:.80,interpretive:true};
}
// MAYOR-177: original procedural weathering, not source photo pixels or a measured finish.
// Distinct large-scale plaster mottling and fine mineral stone grain, bounded in UV.
export function sanDonatoFinishTone(u,v,kind='plaster'){
 const hash=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453123;return n-Math.floor(n);};
 const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,s=a*a*(3-2*a),t=b*b*(3-2*b);return (hash(i,j)*(1-s)+hash(i+1,j)*s)*(1-t)+(hash(i,j+1)*(1-s)+hash(i+1,j+1)*s)*t;};
 const coarse=noise(u*5+9,v*5+13),fine=noise(u*110+19,v*110+23),streak=noise(u*26+2,v*3+5);
 return kind==='stone'?.72+.18*coarse+.13*fine:.76+.16*coarse+.09*fine+.05*streak;
}
function sanDonatoFinishMaterial(THREE,color,kind){
 const mat=new THREE.MeshStandardMaterial({color,roughness:kind==='stone'?.96:.94});
 mat.userData={interpretive:true,originalProceduralFinish:true,kind,sourceUrl:'https://commons.wikimedia.org/wiki/File:Civita_di_bagnoregio,_san_donato,_esterno_00.jpg'};
 if(typeof document==='undefined')return mat;
 const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');if(!ctx)return mat;
 const im=ctx.createImageData(256,256);
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const n=Math.round(255*Math.min(1,sanDonatoFinishTone(x/255,y/255,kind))),i=(y*256+x)*4;
  im.data[i]=n;im.data[i+1]=n;im.data[i+2]=n;im.data[i+3]=255;
 }
 ctx.putImageData(im,0,0);const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
 mat.map=map;const bump=map.clone();bump.colorSpace=THREE.NoColorSpace;bump.needsUpdate=true;mat.bumpMap=bump;mat.bumpScale=kind==='stone'?.025:.012;
 return mat;
}
function buildSanDonato(THREE,layer,data,surfaceHeightAt){
 const plan=planSanDonatoFront(data);if(!plan)return false;
 const {wall,left,right,width:W,centralWidth:C,base,H,lower:L,portalCenters}=plan;
 const g=wallFrame(THREE,layer,wall,base,'civita-san-donato-facade');
 g.userData={identity:'Chiesa di San Donato (OSM way/464102227)',sourceVolumes:plan.sourceVolumes,facadeWidthM:W,centralWidthM:C,interpretive:true,heightMeasured:false,surveyShellUnchanged:true,sourceUrl:'https://commons.wikimedia.org/wiki/File:Civita_di_bagnoregio,_san_donato,_esterno_00.jpg',maxFacadeProjection:plan.maxFacadeProjection};
 const plaster=sanDonatoFinishMaterial(THREE,0xd7b392,'plaster'),trim=sanDonatoFinishMaterial(THREE,0xd4c4ad,'stone'),stone=sanDonatoFinishMaterial(THREE,0x8a8479,'stone'),wood=new THREE.MeshStandardMaterial({color:0x563c2a,roughness:.85}),dark=new THREE.MeshStandardMaterial({color:0x20262a,roughness:.5});
 const named=(name,mat,w,h,d,x,y,z)=>{const m=box(THREE,g,mat,w,h,d,x,y,z);m.name=name;return m;};
 named('san-donato-lower-front',plaster,W,L,.64,(left+right)/2,L/2,.20);
 named('san-donato-central-upper',plaster,C,H-L,.64,0,(H+L)/2,.20);
 for(const sign of [-1,1]){
  const outer=sign<0?left:right,inner=sign*C/2;
  const shape=new THREE.Shape();shape.moveTo(inner,L-.05);shape.lineTo(outer,L-.05);shape.lineTo(outer,L+.35);
  shape.quadraticCurveTo(inner+(outer-inner)*.32,L+.75,inner,H-.15);shape.closePath();
  const wing=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.64,bevelEnabled:false,curveSegments:24}),plaster);
  wing.position.z=-.12;wing.name='san-donato-curved-shoulder';wing.castShadow=wing.receiveShadow=true;g.add(wing);
 }
 for(const [dy,h,d] of [[-.28,.12,.17],[-.11,.20,.22],[.09,.14,.28]])
  named('san-donato-lower-entablature',trim,W+.06,h,d,(left+right)/2,L+dy,.52);
 // Source-described Renaissance/Baroque frontage: projecting mouldings, scroll
 // shoulders, and the broken curved central portal crown. Geometry is original
 // and approximate; existing facade width, shell, route and stairs are retained.
 g.userData.ornamentStudy={interpretive:true,sourceUrl:'https://www.chiesasandonatocivita.it/la-chiesa/',restorationSource:'https://sabapviterboetruria.cultura.gov.it/civita-di-bagnoregio-la-chiesa-di-san-donato-gli-interventi-passati-e-le-trasformazioni-fino-a-quelli-recenti-e-futuri-della-soprintendenza/'};
 // Extend the architectural shadow bands across the whole surveyed frontage.
 for(const [dy,h,d,z] of [[-.43,.08,.21,.57],[-.34,.09,.28,.63],[.20,.09,.32,.63],[.29,.07,.25,.63]])
  named('san-donato-profile-course',trim,W+.06,h,d,(left+right)/2,L+dy,z);
 for(const sign of [-1,1]){
  const edge=sign<0?left:right,x=edge-sign*1.05;
  const points=[];
  for(let j=0;j<=48;j++){
   const t=j/48,r=.29*(1-t)+.045*t,a=t*Math.PI*3.1;
   points.push(new THREE.Vector3(x+sign*r*Math.cos(a),L+.41+r*Math.sin(a),.62));
  }
  const scroll=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),48,.055,6,false),trim);
  scroll.name='san-donato-shoulder-volute';scroll.castShadow=scroll.receiveShadow=true;g.add(scroll);
 }
 // The central portal has a broken curved tympanum, not a second generic lintel.
 // Two separate curved mouldings leave the middle open; no invented coat of arms.
 for(const sign of [-1,1]){
  const pts=[];
  for(let j=0;j<=24;j++){
   const t=j/24,x=sign*(1.54-1.12*t),y=.68+4.05+.73+.43*Math.sin(t*Math.PI/2);
   pts.push(new THREE.Vector3(x,y,.67));
  }
  const crown=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),24,.085,8,false),stone);
  crown.name='san-donato-broken-portal-crown';crown.castShadow=crown.receiveShadow=true;g.add(crown);
 }
 named('san-donato-stone-dado',stone,W,.60,.08,(left+right)/2,.30,.55);
 for(const x of [left+.24,-C/2,C/2,right-.24]){
  named('san-donato-lower-pilaster',trim,.32,L-.6,.15,x,(L+.6)/2,.53);
  named('san-donato-pilaster-capital',trim,.52,.24,.24,x,L-.37,.57);
 }
 for(const x of [-C/2+.20,C/2-.20])named('san-donato-upper-pilaster',trim,.28,H-L,.15,x,(H+L)/2,.53);
 const peak=H+C*.20,tri=new THREE.Shape();tri.moveTo(-C/2,H);tri.lineTo(C/2,H);tri.lineTo(0,peak);tri.closePath();
 const pediment=new THREE.Mesh(new THREE.ExtrudeGeometry(tri,{depth:.64,bevelEnabled:false}),plaster);pediment.position.z=-.12;pediment.name='san-donato-pediment';pediment.castShadow=true;g.add(pediment);
 // The guide documents a small ceramic devotional group in the tympanum
 // (Bower 2019, p.4). Original low-relief study, not a scan or a reproduction.
 const ceramic=new THREE.MeshStandardMaterial({color:0xd8cabb,roughness:.72});
 const robe=new THREE.MeshStandardMaterial({color:0xb7a594,roughness:.79});
 const relief=new THREE.Group();relief.name='san-donato-ceramic-group-study';
 relief.userData={interpretive:true,sourceUrl:'https://www.civitainstitute.org/files/1157.pdf',sourcePage:4,measured:false};
 // Bound each silhouette inside the actual triangular model. No projecting
 // geometry beyond the established .80 m facade envelope.
 for(const [i,x] of [-C*.22,0,C*.22].entries()){
  const central=i===1,available=peak-H-2*(peak-H)*Math.abs(x)/C;
  const h=Math.min(central?.68:.46,available*.72);
  if(h<=.12)continue;
  const y=H+.07,figure=new THREE.Group();figure.name=central?'san-donato-central-devotional-study':'san-donato-attendant-study';
  figure.position.set(x,y,.54);relief.add(figure);
  const body=new THREE.Mesh(new THREE.CylinderGeometry(h*.11,h*.24,h*.63,8),robe);body.position.set(0,h*.35,.05);body.scale.z=.34;figure.add(body);
  const head=new THREE.Mesh(new THREE.SphereGeometry(h*.125,10,8),ceramic);head.position.set(0,h*.78,.07);head.scale.z=.55;figure.add(head);
  if(!central)for(const sign of [-1,1]){
   const wing=new THREE.Mesh(new THREE.SphereGeometry(h*.24,10,8),ceramic);wing.scale.set(.46,1,.16);wing.rotation.z=sign*.5;wing.position.set(sign*h*.21,h*.46,.03);figure.add(wing);
  }
  figure.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
 }
 g.add(relief);
 const cornice=(a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],m=named('san-donato-pediment-cornice',trim,Math.hypot(dx,dy),.22,.26,(a[0]+b[0])/2,(a[1]+b[1])/2,.56);m.rotation.z=Math.atan2(dy,dx);};
 cornice([-C/2,H],[C/2,H]);cornice([-C/2,H],[0,peak]);cornice([0,peak],[C/2,H]);
 for(const [i,x] of portalCenters.entries()){
  const central=i===1,w=central?2.2:1.45,h=central?4.05:3.05,y=.68;
  const frame=arch(THREE,g,stone,wood,w,h,x,y,.54);frame.name='san-donato-portal-frame';
  named('san-donato-portal-lintel',stone,w+.76,.24,.24,x,y+h+.48,.60);
  // Distinguish the historic double-leaf timber doors from plain solid fills.
  const panel=new THREE.MeshStandardMaterial({color:0x79573d,roughness:.91});
  for(const side of [-1,1]){
   named('san-donato-door-leaf-panel',panel,w*.36,h*.30,.025,x+side*w*.24,y+h*.24,.60);
   named('san-donato-door-leaf-panel',panel,w*.36,h*.25,.025,x+side*w*.24,y+h*.57,.60);
  }
  named('san-donato-door-leaf-join',dark,.045,h-w/2-.12,.025,x,y+(h-w/2-.12)/2,.62);
  named('san-donato-portal-cap',trim,w+.68,.09,.18,x,y+h+.67,.61);
  if(!central){
   const ring=new THREE.Mesh(new THREE.TorusGeometry(.62,.13,10,32),stone);ring.position.set(x,L*.77,.60);ring.name='san-donato-side-oculus';g.add(ring);
   const pane=new THREE.Mesh(new THREE.CircleGeometry(.60,32),dark);pane.position.set(x,L*.77,.56);g.add(pane);
   for(let j=0;j<6;j++){
    const t=j*Math.PI/3,m=named('san-donato-oculus-tracery',trim,.044,.52,.025,x+Math.sin(t)*.26,L*.77+Math.cos(t)*.26,.625);m.rotation.z=-t;
   }
  }
 }
 const wy=L+(H-L)*.48;
 named('san-donato-upper-window-frame',stone,1.40,2.05,.14,0,wy,.56);
 named('san-donato-upper-window',dark,1.04,1.65,.05,0,wy,.65);
 named('san-donato-window-mullion',trim,.055,1.65,.04,0,wy,.69);
 named('san-donato-window-transom',trim,1.04,.055,.04,0,wy,.69);
 named('san-donato-upper-window-crown',stone,1.64,.16,.22,0,wy+1.12,.63);
 named('san-donato-upper-window-sill',stone,1.62,.14,.23,0,wy-1.10,.63);
 for(const sign of [-1,1]){
  const dx=.78,dy=.36,m=named('san-donato-upper-window-pediment',stone,Math.hypot(dx,dy),.13,.19,sign*dx/2,wy+1.30,.64);m.rotation.z=-sign*Math.atan2(dy,dx);
 }
 const cross=new THREE.Group();cross.position.set(0,peak+.5,.25);g.add(cross);box(THREE,cross,stone,.1,1,.1,0,0,0);box(THREE,cross,stone,.55,.1,.1,0,.14,0);
 // Preserve the existing partial approach. Do not extend stairs across
 // the 52 route corridors encountered by a speculative full-width stair.
 const v=data.volumes.find(b=>b.id===SAN_DONATO_FRONT[2][0]),oldWall=facing(v,[-.95,.25]);
 const stairs=wallFrame(THREE,layer,oldWall,v.base_y,'civita-san-donato-existing-steps');
 const stairW=oldWall.len+1.2;
 // Keep the photographed-style tread envelope, but carry the upper treads down
 // to the first tread's base. The old .17m slabs had only .04m plan overlap.
 // Local backing is interpretive; it does not certify terrain or actual stairs.
 for(let s=0;s<4;s++){
  const nominalTop=.175+s*.17,width=stairW*.86-s*.3,z=1.9-s*.46;
  const initial=stairTerrainBacking(stairs,width,.5,z,nominalTop,surfaceHeightAt);
  const top=s===0?firstStairTop(initial):nominalTop;
  const support=top===nominalTop?initial:stairTerrainBacking(stairs,width,.5,z,top,surfaceHeightAt),bottom=support.bottom;
  const step=box(THREE,stairs,stone,width,top-bottom,.5,0,(top+bottom)/2,z);
  step.name='san-donato-entrance-step';step.userData={interpretive:true,terrainBacking:support,nominalTop,terrainTopAdjustment:top-nominalTop};
 }
 return true;
}

// MAYOR-146: retain the surveyed tower shell and distinguish the historic
// square plaza clock from the bell openings on the four major elevations.
// The architectural features are original interpretive overlays, not scans.
export function planBellTower(data){
 const v=data.volumes.find(b=>b.id==='VT334_0000034072-003');if(!v)return null;
 const walls=v.walls.map(([ox,oz],i)=>{const a=v.ring[i],b=v.ring[(i+1)%v.ring.length];return {a,b,ox,oz,i,len:Math.hypot(b[0]-a[0],b[1]-a[1])};}).filter(w=>w.len>3);
 if(walls.length!==4||v.eave_y-v.base_y<19)return null;
 const clockWall=walls.reduce((best,w)=>w.ox*(-.95)+w.oz*.25>best.ox*(-.95)+best.oz*.25?w:best);
 return {sourceVolume:v.id,base:v.base_y,eave:v.eave_y,walls,clockEdge:clockWall.i,interpretive:true};
}
function buildBellTower(THREE,layer,data){
 const p=planBellTower(data);if(!p)return false;
 const stone=new THREE.MeshStandardMaterial({color:0x9d876a,roughness:.96}),dark=new THREE.MeshStandardMaterial({color:0x18191a,roughness:.9}),face=new THREE.MeshStandardMaterial({color:0xc1a18a,roughness:.93}),metal=new THREE.MeshStandardMaterial({color:0x35302a,roughness:.85});
 const root=new THREE.Group();root.name='civita-san-donato-bell-tower';root.userData={sourceVolume:p.sourceVolume,clockEdge:p.clockEdge,interpretive:true,surveyShellUnchanged:true,clockIsDecorative:true,sourceUrl:'https://commons.wikimedia.org/wiki/File:Civita_di_bagnoregio,_san_donato,_esterno_00.jpg'};layer.add(root);
 for(const wall of p.walls){
  const g=wallFrame(THREE,root,wall,p.eave,'civita-bell-chamber');
  const part=(name,mat,w,h,d,x,y,z)=>{const m=box(THREE,g,mat,w,h,d,x,y,z);m.name=name;return m;};
  const a=arch(THREE,g,stone,dark,1.65,3.8,0,-5.1,.14);a.name='bell-tower-upper-arch';
  // The solid survey wall remains; this is an inset-looking visual treatment.
  for(const x of [-.45,0,.45])part('bell-tower-upper-grille',metal,.045,2.75,.06,x,-3.70,.20);
  for(const y of [-4.45,-3.65,-2.85])part('bell-tower-upper-grille',metal,1.55,.045,.06,0,y,.20);
  const bell=new THREE.Mesh(new THREE.CylinderGeometry(.26,.49,.68,16),metal);bell.position.set(0,-3.25,.21);bell.name='bell-tower-bell-study';g.add(bell);
  part('bell-tower-eave-cornice',stone,wall.len-.08,.20,.30,0,-.11,.09);
  part('bell-tower-stringcourse',stone,wall.len-.08,.20,.26,0,-14.55,.08);
  const slit=arch(THREE,g,stone,dark,.65,2.5,0,-13.6,.12);slit.name='bell-tower-lower-slit';
  if(wall.i===p.clockEdge){
   part('bell-tower-clock-surround',stone,2.35,2.35,.18,0,-8.45,.13);
   part('bell-tower-clock-square',face,2.03,2.03,.06,0,-8.45,.245);
   // Twelve small markers and decorative hands, not a claimed live clock.
   for(let i=0;i<12;i++){const t=i*Math.PI/6,m=part('bell-tower-clock-marker',metal,.055,.125,.04,Math.sin(t)*.78,-8.45+Math.cos(t)*.78,.29);m.rotation.z=-t;}
   for(const [t,len] of [[-Math.PI/3,.54],[Math.PI/5,.75]]){const m=part('bell-tower-clock-hand',metal,.065,len,.055,Math.sin(t)*len/2,-8.45+Math.cos(t)*len/2,.32);m.rotation.z=-t;}
  }
 }
 return true;
}

function buildGate(THREE,layer,data,heightAt,passage=null,wallMap=null){
 const place=data.places.find(p=>p.name==='Porta Santa Maria');
 if(!place)return false;
 if(passage)return buildOpenGate(THREE,layer,heightAt,passage,wallMap);
 // The gate is a passage through the outermost building; set it on that building's wall nearest the mapped point.
 let wall=null;
 for(const v of data.volumes){
  v.ring.forEach((a,i)=>{
   const b=v.ring[(i+1)%v.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<4||v.walls[i][0]>-.3)return;   // only long walls facing the bridge side
   const d=Math.hypot((a[0]+b[0])/2-place.x,(a[1]+b[1])/2-place.z);
   if(!wall||d<wall.d)wall={a,b,len,ox:v.walls[i][0],oz:v.walls[i][1],d};
  });
 }
 if(!wall||wall.d>25)return false;
 const mx=(wall.a[0]+wall.b[0])/2,mz=(wall.a[1]+wall.b[1])/2,base=heightAt(mx+wall.ox*2,mz+wall.oz*2);
 if(!Number.isFinite(base))return false;
 const g=wallFrame(THREE,layer,wall,base,'civita-porta-santa-maria');g.position.x+=wall.ox*1.5;g.position.z+=wall.oz*1.5;
 g.userData={identity:'Porta Santa Maria (OSM node 1079071522)',interpretive:'form modelled from photographs; dimensions not surveyed'};
 const tufa=new THREE.MeshStandardMaterial({color:0x7d6a4e,roughness:.97}),stone=new THREE.MeshStandardMaterial({color:0x7f796c,roughness:.95}),dark=new THREE.MeshStandardMaterial({color:0x0e0f10,roughness:.7});
 const roof=new THREE.MeshStandardMaterial({color:0x7a5c46,roughness:.9});
 const W=6.4,H=11.5,D=3.2;
 for(const sx of [-1,1])box(THREE,g,tufa,(W-3.2)/2,H,D,sx*(W/2-(W-3.2)/4),H/2,0);
 box(THREE,g,tufa,3.3,H-5.6,D,0,5.6+(H-5.6)/2,0);
 arch(THREE,g,stone,dark,3.1,5.7,0,0,D/2);
 box(THREE,g,dark,3.1,5.6,.05,0,2.8,-D/2+.1);
 // Three small arches near the top, and the two lions over the gate
 for(const ax of [-1.5,0,1.5])arch(THREE,g,stone,dark,.8,1.6,ax,H-2.5,D/2);
 for(const sx of [-1.15,1.15]){
  box(THREE,g,stone,.95,.55,.5,sx,6.8,D/2+.2);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.26,10,8),stone);head.position.set(sx,7.2,D/2+.4);g.add(head);
 }
 box(THREE,g,roof,W+.5,.28,D+.5,0,H+.14,0);
 return true;
}

/* The gate stands on the outer end of the passage the walkers use, with the same axis, so its arch really leads through. */
function buildOpenGate(THREE,layer,heightAt,passage,wallMap=null){
 const [ox,oz]=passage.outward,[ax,az]=passage.axis[0],base=heightAt(ax,az);
 if(!Number.isFinite(base))return false;
 const g=new THREE.Group();g.name='civita-porta-santa-maria';
 // The axis starts 1.5 m outside the block; the gate sits on the block's face, set slightly into it.
 const D=3.2,W=6.6,H=11.5,cx=ax-ox*(1.5-D/2+.5),cz=az-oz*(1.5-D/2+.5);
 g.position.set(cx,base,cz);g.rotation.y=Math.atan2(ox,oz);layer.add(g);
 g.userData={identity:'Porta Santa Maria (OSM node 1079071522)',interpretive:'form modelled from photographs; dimensions not surveyed',openPassage:true};
 const gateMap=wallMap?wallMap.clone():null;if(gateMap){gateMap.repeat.set(1.6,3.2);gateMap.needsUpdate=true;}
 const tufa=new THREE.MeshStandardMaterial({color:gateMap?0xffffff:0x8e7a5a,map:gateMap,roughness:.97}),stone=new THREE.MeshStandardMaterial({color:0x8a8476,roughness:.95}),dark=new THREE.MeshStandardMaterial({color:0x17161a,roughness:.7});
 const roof=new THREE.MeshStandardMaterial({color:0x7a5c46,roughness:.9}),open=passage.width_m;
 // Use the same interpretive width and crown as the walk passage, not a rectangular void behind a decorative arch.
 const crown=passage.arch_top_above_ground_m??5.4,w=open/2,spring=crown-w;
 const cos=Math.cos(g.rotation.y),sin=Math.sin(g.rotation.y),pierWidth=(W-open)/2;
 const samples=[];
 for(const sx of [-1,1]){
  const center=sx*(W/2-pierWidth/2),ground=[];
  for(let i=0;i<=8;i++)for(let j=0;j<=16;j++){
   const x=center-pierWidth/2+pierWidth*i/8,z=-D/2+D*j/16;
   ground.push(heightAt(cx+x*cos+z*sin,cz-x*sin+z*cos));
  }
  const finite=ground.every(Number.isFinite),bottom=finite?Math.min(0,Math.min(...ground)-base-.12):0;
  const pier=box(THREE,g,tufa,pierWidth,H-bottom,D,center,(H+bottom)/2,0);
  pier.name='gate-side-pier';pier.userData={terrainSamples:ground.length,terrainSamplesFinite:finite};
  samples.push({side:sx,bottom,finite});
 }
 const head=new THREE.Shape();head.moveTo(-w,spring);
 for(let i=1;i<=16;i++){const x=-w+2*w*i/16;head.lineTo(x,gateOgivalHeight(x,w,crown));}
 head.lineTo(w,H);head.lineTo(-w,H);head.closePath();
 const header=new THREE.Mesh(new THREE.ExtrudeGeometry(head,{depth:D,bevelEnabled:false,curveSegments:32}),tufa);
 header.name='gate-arched-header';header.position.z=-D/2;header.castShadow=header.receiveShadow=true;g.add(header);
 g.userData.passageCrownM=crown;g.userData.pierGroundSamples=samples;
 // Open-bottom stone trim follows the actual header's 16 segments.
 const trim=new THREE.Shape(),fw=w+.34;
 trim.moveTo(-fw,0);trim.lineTo(-fw,spring);
 for(let i=1;i<=16;i++){const x=-fw+2*fw*i/16;trim.lineTo(x,gateOgivalHeight(x,fw,crown+.34));}
 trim.lineTo(fw,0);trim.lineTo(w,0);trim.lineTo(w,spring);
 for(let i=15;i>=0;i--){const x=-w+2*w*i/16;trim.lineTo(x,gateOgivalHeight(x,w,crown));}
 trim.lineTo(-w,0);trim.closePath();
 const frame=new THREE.Mesh(new THREE.ExtrudeGeometry(trim,{depth:.22,bevelEnabled:false}),stone);
 frame.name='gate-ogival-frame';frame.position.z=D/2-.04;frame.castShadow=frame.receiveShadow=true;g.add(frame);
 g.userData.archProfile='ogival-interpretive';
 // MAYOR-188: original interpretive facade study after Sailko 2020 and
 // Italia.it Porta di Santa Maria. No source image/scan is embedded.
 // Three blind arcade studies remain surface insets, not surveyed apertures.
 const face=D/2,arcade=new THREE.Group();arcade.name='gate-upper-arcade-study';g.add(arcade);
 const warm=new THREE.MeshStandardMaterial({color:0x9b805e,roughness:.97});
 for(const x of [-1.48,0,1.48]){
  const shape=new THREE.Shape(),r=.66,y=1.10;
  shape.moveTo(-r,0);shape.lineTo(-r,y);shape.absarc(0,y,r,Math.PI,0,true);shape.lineTo(r,0);shape.closePath();
  const inset=new THREE.Mesh(new THREE.ShapeGeometry(shape),dark);inset.position.set(x,H-2.33,face+.018);inset.name='gate-arcade-inset';arcade.add(inset);
 }
 for(const x of [-2.28,-.74,.74,2.28]){
  const column=box(THREE,arcade,warm,.15,1.12,.17,x,H-1.77,face+.075);column.name='gate-arcade-pier';
  box(THREE,arcade,warm,.24,.12,.22,x,H-1.19,face+.075);
 }
 box(THREE,arcade,stone,4.72,.12,.22,0,H-2.36,face+.07);
 // Rectangular central shutter and stone sill visible in the real facade.
 const win=new THREE.Group();win.name='gate-central-window-study';win.position.set(0,H-4.1,face);g.add(win);
 const timber=new THREE.MeshStandardMaterial({color:0x554234,roughness:.95});
 box(THREE,win,dark,1.03,1.28,.045,0,0,.04);
 box(THREE,win,timber,.78,1.02,.035,0,0,.07);
 for(const x of [-.54,.54])box(THREE,win,stone,.18,1.44,.13,x,0,.06);
 for(const y of [-.65,.65])box(THREE,win,stone,1.25,.16,.15,0,y,.07);
 box(THREE,win,stone,1.36,.11,.27,0,-.75,.10);
 // Pair of shallow, mirrored animal relief studies on basalt tablets.
 // Deliberately stylised geometry, not a reconstruction of the carving.
 const basalt=new THREE.MeshStandardMaterial({color:0x64645d,roughness:1});
 const relief=new THREE.MeshStandardMaterial({color:0x77776e,roughness:1});
 for(const side of [-1,1]){
  const panel=new THREE.Group();panel.name='gate-lion-relief-study';panel.position.set(side*(w+.68),crown-.35,face+.07);panel.scale.x=side;g.add(panel);
  box(THREE,panel,basalt,.92,.78,.14,0,0,0);
  const oval=(x,y,z,sx,sy,sz)=>{
   const m=new THREE.Mesh(new THREE.SphereGeometry(1,10,7),relief);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=m.receiveShadow=true;panel.add(m);return m;
  };
  oval(-.06,.04,.10,.32,.17,.10);oval(-.29,.06,.105,.13,.19,.10);
  oval(.25,.13,.12,.15,.17,.12);oval(.32,.06,.14,.11,.075,.08);
  oval(.17,-.12,.12,.21,.06,.075).rotation.z=-.25;
  oval(-.19,-.13,.12,.17,.065,.075).rotation.z=.25;
  oval(.31,-.22,.13,.085,.085,.07);
  const tail=new THREE.CatmullRomCurve3([new THREE.Vector3(-.31,.10,.12),new THREE.Vector3(-.39,.23,.12),new THREE.Vector3(-.25,.30,.11),new THREE.Vector3(-.08,.22,.10)]);
  panel.add(new THREE.Mesh(new THREE.TubeGeometry(tail,10,.025,5,false),relief));
 }
 // Stepped eave with a repeat of individual terracotta caps, without
 // changing surveyed roof mass or passage footprint.
 const eave=new THREE.Group();eave.name='gate-terracotta-eave-study';g.add(eave);
 box(THREE,eave,warm,W+.30,.13,D+.23,0,H+.06,0);
 box(THREE,eave,roof,W+.50,.17,D+.45,0,H+.21,0);
 for(let i=0;i<24;i++){
  const tile=new THREE.Mesh(new THREE.CylinderGeometry(.085,.085,.34,8,1,false,0,Math.PI),roof);
  tile.rotation.x=Math.PI/2;tile.position.set(-W/2+(i+.5)*W/24,H+.30,face+.13);tile.name='gate-eave-tile';eave.add(tile);
 }
 return true;
}

/* Wall lanterns along the mapped lanes, planters by some doors. */
// Interpretive planters use the visible ground, not the nearby door sill.
export function doorPlanterSupport(heightAt,x,z,r=.24){
 // Sample the interior as well as the perimeter; a centre and eight edge points can miss a local ridge.
 if(!Number.isFinite(r)||r<=0)return null;
 const samples=[heightAt(x,z)];
 for(const f of [.5,1])for(let i=0;i<16;i++)samples.push(heightAt(x+r*f*Math.cos(i*Math.PI/8),z+r*f*Math.sin(i*Math.PI/8)));
 if(!samples.every(Number.isFinite))return null;
 const lo=Math.min(...samples),hi=Math.max(...samples);
 if(hi-lo>.4)return null; // do not invent a tall pedestal on steep terrain
 return {bottom:lo-.04,top:hi+.012};
}
// MAYOR-379: original street planter study; existing radius, base and placements are preserved.
// Lathe profile leaves an actual hollow mouth, with soil and woody support below the crown.
export function streetPlanterGeometry(THREE){
 const profile=[[0,-.21],[.17,-.21],[.184,-.185],[.226,.135],[.24,.17],[.24,.21],[.216,.21],[.211,.17],[.165,-.145],[0,-.145]];
 const g=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),16);
 g.computeBoundingBox();g.computeBoundingSphere();return g;
}
export function streetPlanterCrown(THREE){
 const g=treeCanopyGeometry(THREE);g.scale(.42,.42,.42);return g;
}
function buildStreetLife(THREE,layer,data,heightAt,doors,planterClear){
 // Iron lanterns on brackets beside doors, as in the photographs; no free-standing lamp posts in the lanes.
 const random=rng(1309),lamps=[];
 (doors||[]).filter(d=>d.x>-130&&d.x<170&&d.z>-110&&d.z<70).forEach((d,i)=>{if(i%6)return;lamps.push({x:d.x+Math.sin(d.yaw)*.42+Math.cos(d.yaw)*1.2,z:d.z+Math.cos(d.yaw)*.42-Math.sin(d.yaw)*1.2,y:d.y+3.2,yaw:d.yaw});});
 const bulbMaterial=new THREE.MeshBasicMaterial({color:0x4a4436});
 const bulbs=new THREE.InstancedMesh(new THREE.SphereGeometry(.13,8,6),bulbMaterial,Math.max(1,lamps.length));
 const poles=new THREE.InstancedMesh(new THREE.BoxGeometry(.05,.05,.5),new THREE.MeshStandardMaterial({color:0x26282a,metalness:.4,roughness:.6}),Math.max(1,lamps.length));
 // An interpretive cage around the existing light-responsive bulb; six pieces per lamp.
 const frames=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),poles.material,Math.max(1,lamps.length*6));
 const m=new THREE.Matrix4(),q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3(1,1,1);
 const lampTurn=new THREE.Quaternion(),lampAxis=new THREE.Vector3(0,1,0);
 lamps.forEach((l,i)=>{p.set(l.x,l.y,l.z);s.set(1,1,1);m.compose(p,q,s);bulbs.setMatrixAt(i,m);lampTurn.setFromAxisAngle(lampAxis,l.yaw);p.set(l.x-Math.sin(l.yaw)*.2,l.y+.145,l.z-Math.cos(l.yaw)*.2);m.compose(p,lampTurn,s);poles.setMatrixAt(i,m);});
 // Work in each lantern's local yaw frame; caps overlap posts by 10mm.
 const offset=new THREE.Vector3();
 let frameIndex=0;
 for(const l of lamps){
  lampTurn.setFromAxisAngle(lampAxis,l.yaw);
  const piece=(x,y,z,w,h,d)=>{
   offset.set(x,y,z).applyQuaternion(lampTurn);
   p.set(l.x+offset.x,l.y+offset.y,l.z+offset.z);
   s.set(w,h,d);m.compose(p,lampTurn,s);frames.setMatrixAt(frameIndex++,m);
  };
  for(const sign of [-1,1]){
   piece(0,sign*.14,0,.30,.02,.30);
   for(const other of [-1,1])piece(sign*.137,0,other*.137,.018,.28,.018);
  }
 }
 frames.count=frameIndex;frames.instanceMatrix.needsUpdate=true;frames.frustumCulled=false;
 frames.name='civita-lane-lantern-frames';frames.castShadow=frames.receiveShadow=true;layer.add(frames);
 bulbs.count=poles.count=lamps.length;bulbs.instanceMatrix.needsUpdate=poles.instanceMatrix.needsUpdate=true;bulbs.frustumCulled=poles.frustumCulled=false;
 bulbs.name='civita-lane-lanterns';poles.name='civita-lane-lantern-posts';poles.castShadow=true;layer.add(bulbs,poles);

 // Nothing stands in front of the church portals.
 const church=data.volumes.find(b=>b.id.endsWith('-484')&&b.edifice.endsWith('040709'));
 const front=church?facing(church,[-.95,.25]):null,fx=front?(front.a[0]+front.b[0])/2:0,fz=front?(front.a[1]+front.b[1])/2:0;
 const chosen=(doors||[]).filter(d=>random()<.22&&(!front||Math.hypot(d.x-fx,d.z-fz)>13));
 const pots=new THREE.InstancedMesh(streetPlanterGeometry(THREE),new THREE.MeshStandardMaterial({color:0x9a5a3c,roughness:.9}),Math.max(1,chosen.length));
 const bush=new THREE.InstancedMesh(streetPlanterCrown(THREE),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,vertexColors:true}),Math.max(1,chosen.length));
 const plinths=new THREE.InstancedMesh(new THREE.CylinderGeometry(.24,.24,1,16),new THREE.MeshStandardMaterial({color:0x918273,roughness:1}),Math.max(1,chosen.length));
 const soil=new THREE.InstancedMesh(new THREE.CylinderGeometry(.216,.212,.035,16),new THREE.MeshStandardMaterial({color:0x483629,roughness:1}),Math.max(1,chosen.length));
 const stalk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.022,.032,.39,7),new THREE.MeshStandardMaterial({color:0x5e5034,roughness:1}),Math.max(1,chosen.length));
 const c=new THREE.Color(),planterObstacles=[];let installed=0;
 chosen.forEach(d=>{
  const side=random()<.5?-1:1,x=d.x+Math.sin(d.yaw)*.55+Math.cos(d.yaw)*side*1.1,z=d.z+Math.cos(d.yaw)*.55-Math.sin(d.yaw)*side*1.1;
  const scale=.8+random()*.5;
  if(random()<.35)c.setRGB(.62,.16,.22);else c.setRGB(.2+random()*.1,.34+random()*.12,.16);
  const support=doorPlanterSupport(heightAt,x,z),r=Math.max(.24,.42*scale);
  if(!support||!planterClear(x,z,r)||planterObstacles.some(o=>Math.hypot(x-o.x,z-o.z)<r+o.r+.08))return;
  planterObstacles.push({x,z,r});
  const i=installed++,y=support.top;
  p.set(x,(support.top+support.bottom)/2,z);s.set(1,support.top-support.bottom,1);m.compose(p,q,s);plinths.setMatrixAt(i,m);
  p.set(x,y+.208,z);s.set(1,1,1);m.compose(p,q,s);pots.setMatrixAt(i,m);
  p.set(x,y+.348,z);m.compose(p,q,s);soil.setMatrixAt(i,m);
  p.set(x,y+.535,z);m.compose(p,q,s);stalk.setMatrixAt(i,m);
  p.set(x,y+.72,z);s.setScalar(scale);m.compose(p,q,s);bush.setMatrixAt(i,m);bush.setColorAt(i,c);
 });
 soil.count=stalk.count=pots.count=bush.count=plinths.count=installed;soil.instanceMatrix.needsUpdate=stalk.instanceMatrix.needsUpdate=true;soil.frustumCulled=stalk.frustumCulled=false;soil.receiveShadow=true;stalk.castShadow=true;soil.name='civita-door-planter-soil';stalk.name='civita-door-planter-stems';pots.instanceMatrix.needsUpdate=bush.instanceMatrix.needsUpdate=plinths.instanceMatrix.needsUpdate=true;if(bush.instanceColor)bush.instanceColor.needsUpdate=true;
 pots.frustumCulled=bush.frustumCulled=plinths.frustumCulled=false;pots.castShadow=bush.castShadow=plinths.castShadow=true;plinths.receiveShadow=true;pots.name='civita-door-planters';bush.name='civita-door-plants';plinths.name='civita-door-planter-plinths';layer.add(pots,bush,plinths,soil,stalk);
 return {lamps:lamps.length,planters:installed,plantersOmitted:chosen.length-installed,planterObstacles,bulbMaterial};
}

export function buildCivitaDetails(THREE,parent,data,heightAt,{doors=[],passages=[],wallMap=null,surfaceHeightAt=heightAt,planterClear=()=>true,walks=null}={}){
 const layer=new THREE.Group();layer.name='civita-measured-details';
 const strip=new Strip(),bounds=[-520,-300,330,330],wallSupport={nodes:0,spans:0,lowered:0,missing:0,sideLengthM:0,boundaryAdjustedOverHalf:0,boundaryPreviouslyBuried:0,boundaryMaxAdjustmentM:0,boundaryAppliedAdjustments:0,boundaryHeightMode:'legacy-crest-diagnostic-only'};
 addWalls(strip,data.retaining_walls,heightAt,'retaining',.45,bounds,surfaceHeightAt,wallSupport);
 const regional=planRegionalRetainingWalls(data,heightAt,surfaceHeightAt,walks,bounds);
 const priorSpans=wallSupport.spans,priorLength=wallSupport.sideLengthM;
 addWalls(strip,regional.lines,heightAt,'retaining',.45,REGIONAL_WALL_ENVELOPE,surfaceHeightAt,wallSupport);
 wallSupport.regionalRetaining={...regional.stats,sourceIndices:regional.indices,renderedSpans:wallSupport.spans-priorSpans,renderedLengthM:wallSupport.sideLengthM-priorLength,interpretiveThickness:true};
 const regionalPartialSpans=wallSupport.spans,regionalPartialLength=wallSupport.sideLengthM;
 addWalls(strip,regional.partialLines,heightAt,'retaining',.45,REGIONAL_WALL_ENVELOPE,surfaceHeightAt,wallSupport);
 wallSupport.regionalRetaining.partial={runs:regional.partialRuns,sourceLengthM:regional.partialRuns.reduce((s,r)=>s+r.lengthM,0),renderedSpans:wallSupport.spans-regionalPartialSpans,renderedLengthM:wallSupport.sideLengthM-regionalPartialLength};
 addWalls(strip,data.boundary_walls,heightAt,'boundary',.35,bounds,surfaceHeightAt,wallSupport);
 const boundary=planRegionalBoundaryWalls(data,heightAt,surfaceHeightAt,walks,bounds);
 const boundarySpans=wallSupport.spans,boundaryLength=wallSupport.sideLengthM;
 addWalls(strip,boundary.lines,heightAt,'boundary',.35,REGIONAL_WALL_ENVELOPE,surfaceHeightAt,wallSupport);
 wallSupport.regionalBoundary={...boundary.stats,sourceIndices:boundary.indices,renderedSpans:wallSupport.spans-boundarySpans,renderedLengthM:wallSupport.sideLengthM-boundaryLength,interpretiveHeight:true,interpretiveThickness:true};
 const boundaryPartialSpans=wallSupport.spans,boundaryPartialLength=wallSupport.sideLengthM;
 addWalls(strip,boundary.partialLines,heightAt,'boundary',.35,REGIONAL_WALL_ENVELOPE,surfaceHeightAt,wallSupport);
 wallSupport.regionalBoundary.partial={runs:boundary.partialRuns,sourceLengthM:boundary.partialRuns.reduce((s,r)=>s+r.lengthM,0),renderedSpans:wallSupport.spans-boundaryPartialSpans,renderedLengthM:wallSupport.sideLengthM-boundaryPartialLength};
 const walls=new THREE.Mesh(strip.geometry(THREE),new THREE.MeshStandardMaterial({color:wallMap?0xe6dccb:0x927c5c,map:wallMap,roughness:.97,side:THREE.DoubleSide}));
 walls.userData.support=wallSupport;
 walls.name='civita-survey-walls';walls.castShadow=true;walls.receiveShadow=true;layer.add(walls);
 const trees=buildTrees(THREE,layer,data,surfaceHeightAt);
 const columns=buildBridge(THREE,layer,data,heightAt);
 const landmarks={sanDonato:buildSanDonato(THREE,layer,data,surfaceHeightAt),bellTower:buildBellTower(THREE,layer,data),gate:buildGate(THREE,layer,data,heightAt,passages[0]||null,wallMap)};
 const street=buildStreetLife(THREE,layer,data,surfaceHeightAt,doors,planterClear);
 layer.userData={...layer.userData,source:data.source.attribution,measuredWalls:true,landmarksInterpretive:true,physicalCollider:false};
 parent.add(layer);
 return {layer,street,counts:{trees,treeRootSupport:layer.userData.treeRootSupport,columns,regionalRetaining:wallSupport.regionalRetaining,regionalBoundary:wallSupport.regionalBoundary,lamps:street.lamps,planters:street.planters,plantersOmitted:street.plantersOmitted,...landmarks}};
}
