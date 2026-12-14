// MAYOR-259: low continuous vegetation cover from existing 2014 DBGT BOSCO-derived
// colour drape, NOT an orthophoto, measured canopy boundary or plant inventory.
export function coverWoodlandWeight(r,g,b,a=255){
 if(a!==255||![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return 0;
 const linear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
 const smooth=(lo,hi,v)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
 const x=linear(r),y=linear(g),z=linear(b);
 return smooth(.135,.21,(y-x)/Math.max(.0001,y+x))*smooth(.10,.22,(y-z)/Math.max(.0001,y+z));
}
const CORE_AREA=[-145,-110,180,90],AREA=[-440,-110,180,170],STEP=2,MIN_WEIGHT=.85,MAX_SLOPE=1.05;
// Existing surveyed deck edges are anchors for the additional inner-DEM bridge slopes.
// A colour-drape proxy is not a current woodland polygon or measured canopy.
const ring=[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0]];
const dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);};
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const key=(i,j)=>i+','+j;
export function planContinuousWoodland(extent,weightAt,heightAt,data,walks,{includeResidual=true,step=2,candidateCells=null}={}){
 // MAYOR-388: default 2m admission is unchanged. Optional 1m boundary infill
 // applies the same conservative 2m clearance and all source/height gates.
 const STEP=step,cellArea=STEP*STEP;
 const empty={cells:[],areaM2:0,bySector:{},reason:'missing-source'};
 if((STEP!==2&&STEP!==1)||(STEP===1&&(!(candidateCells instanceof Set)||candidateCells.size>10000))||!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||typeof weightAt!=='function'||typeof heightAt!=='function'||!walks?.routes?.length||!data?.volumes?.length)return empty;
 const [x0,z0,x1,z1]=extent;if(x1<=x0||z1<=z0)return empty;
 const boxes=data.volumes.filter(v=>v.ring?.length>=3&&v.ring.every(valid)&&Number.isFinite(v.base_y)).map(v=>{const xs=v.ring.map(p=>p[0]),zs=v.ring.map(p=>p[1]);return {base:v.base_y,box:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)]};});
 if(!boxes.length)return empty;
 const boxDist=(x,z,b)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));
 // Segment spatial index protects the entire cell, not just its centre.
 const buckets=new Map(),bs=12,bkey=(x,z)=>key(Math.floor(x/bs),Math.floor(z/bs));
 const add=(a,b,clear)=>{
  if(!valid(a)||!valid(b)||!Number.isFinite(clear))return;
  const pad=clear+Math.SQRT2;
  const ax=Math.max(AREA[0],Math.min(a[0],b[0])-pad),bx=Math.min(AREA[2],Math.max(a[0],b[0])+pad),az=Math.max(AREA[1],Math.min(a[1],b[1])-pad),bz=Math.min(AREA[3],Math.max(a[1],b[1])+pad);
  if(ax>bx||az>bz)return;
  for(let i=Math.floor(ax/bs);i<=Math.floor(bx/bs);i++)for(let j=Math.floor(az/bs);j<=Math.floor(bz/bs);j++){const k=key(i,j);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push({a,b,pad});}
 };
 const line=(p,clear)=>{if(Array.isArray(p))for(let i=1;i<p.length;i++)add(p[i-1],p[i],clear);};
 for(const r of walks.routes){const p=r?.points||[];for(let i=1;i<p.length;i++)if(valid(p[i-1])&&valid(p[i]))add(p[i-1],p[i],Math.max(2,Math.min(6,Math.max(Number(p[i-1][2])||0,Number(p[i][2])||0))));}
 const offset=Array.isArray(walks.osm_offset)&&walks.osm_offset.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 for(const p of data.paths||[])if(Array.isArray(p.points))line(p.points.map(q=>valid(q)?[q[0]+offset[0],q[1]+offset[1]]:null),2);
 for(const p of [...(data.bridge_edges||[]),...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])])line(p,2);
 const roots=(data.trees_measured||[]).filter(valid),cells=[],bySector={},diagnostics={sourceRejected:0,structureRejected:0,routeRejected:0,rootRejected:0,heightRejected:0,slopeRejected:0,bridgeExtensionCells:0,bridgeExtensionM2:0,southExtensionCells:0,southExtensionM2:0,residualCells:0,residualM2:0,residualBySector:{},residualConsidered:0,residualSourceRejected:0,residualStructureRejected:0,residualRouteRejected:0,residualRootRejected:0,residualHeightRejected:0,residualSlopeRejected:0};
 // Index fixed surveyed roots; exact radial exclusion is unchanged.
 const rootBuckets=new Map(),rootBin=8,rootPad=.55+Math.SQRT2;
 for(const r of roots){const k=key(Math.floor(r[0]/rootBin),Math.floor(r[1]/rootBin));if(!rootBuckets.has(k))rootBuckets.set(k,[]);rootBuckets.get(k).push(r);}
 const rootBlocked=(x,z)=>{for(let i=Math.floor((x-rootPad)/rootBin);i<=Math.floor((x+rootPad)/rootBin);i++)for(let j=Math.floor((z-rootPad)/rootBin);j<=Math.floor((z+rootPad)/rootBin);j++)if((rootBuckets.get(key(i,j))||[]).some(p=>Math.hypot(x-p[0],z-p[1])<rootPad))return true;return false;};
 // Additional southern slope: only near existing surveyed scarps, within
 // the existing inner grid and strong BOSCO-derived drape. No new roots.
 const southScarps=(data.scarps||[]).flatMap(line=>Array.isArray(line)?line.slice(1).map((b,i)=>[line[i],b]):[]).filter(([a,b])=>valid(a)&&valid(b)&&Math.max(a[0],b[0])>=CORE_AREA[0]&&Math.min(a[0],b[0])<=CORE_AREA[2]&&Math.max(a[1],b[1])>=25&&Math.min(a[1],b[1])<=75&&Math.hypot(a[0]-b[0],a[1]-b[1])<=30);
 const southAnchor=(x,z)=>x>=CORE_AREA[0]+1&&x<=CORE_AREA[2]-1&&z>=CORE_AREA[3]+1&&z<=AREA[3]-1&&southScarps.some(([a,b])=>dist(x,z,a,b)<=70);
 const deckEdges=(data.bridge_edges||[]).filter(e=>e.length>8&&e.every(p=>p.length>=3&&p.slice(0,3).every(Number.isFinite)&&p[0]>-400&&p[0]<-100&&p[1]>0&&p[1]<220));
 const deckSegments=deckEdges.length===2?deckEdges.flatMap(e=>e.slice(1).map((b,i)=>[e[i],b])):[];
 const bridgeAnchor=(x,z)=>{
  let distance=Infinity,y=null;
  for(const [a,b] of deckSegments){
   const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
   const d=Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
   if(d<distance){distance=d;y=a[2]+t*(b[2]-a[2]);}
  }
  return distance>=4+Math.SQRT2&&distance<=55&&Number.isFinite(y)?{distance,y}:null;
 };
 const i0=Math.max(0,Math.ceil((AREA[0]-x0)/STEP)),i1=Math.floor((Math.min(x1,AREA[2])-x0)/STEP),j0=Math.max(0,Math.ceil((AREA[1]-z0)/STEP)),j1=Math.floor((Math.min(z1,AREA[3])-z0)/STEP);
 if(STEP===2&&(i1-i0)*(j1-j0)>50000)return {...empty,reason:'budget'};
 function* indices(){if(candidateCells){for(const id of candidateCells){const [i,j]=id.split(',').map(Number);if(Number.isInteger(i)&&Number.isInteger(j)&&i>=i0&&i<i1&&j>=j0&&j<j1)yield [i,j];}}else for(let i=i0;i<i1;i++)for(let j=j0;j<j1;j++)yield [i,j];}
 for(const [i,j] of indices()){
  const x=x0+i*STEP,z=z0+j*STEP,cx=x+STEP/2,cz=z+STEP/2;
  const core=x>=CORE_AREA[0]&&x+STEP<=CORE_AREA[2]&&z>=CORE_AREA[1]&&z+STEP<=CORE_AREA[3];
  const bridge=core?null:bridgeAnchor(cx,cz);
  const south=!core&&!bridge&&southAnchor(cx,cz);
  // MAYOR-342: remaining inner-survey terrain; old three admission regions are unchanged.
  const residual=!core&&!bridge&&!south;
  if(residual&&!includeResidual)continue;
  if(residual)diagnostics.residualConsidered++;
  const threshold=STEP===1?.92:core?MIN_WEIGHT:.92;
  if(!(weightAt(cx,cz)>=threshold)){diagnostics.sourceRejected++;if(residual)diagnostics.residualSourceRejected++;continue;}
  let nearest=null,d=Infinity;for(const v of boxes){const q=boxDist(cx,cz,v.box);if(q<d){d=q;nearest=v;}}
  if(!nearest||d<4+Math.SQRT2||((core||south||residual)&&d>100)){diagnostics.structureRejected++;if(residual)diagnostics.residualStructureRejected++;continue;}
  if((buckets.get(bkey(cx,cz))||[]).some(s=>dist(cx,cz,s.a,s.b)<s.pad)){diagnostics.routeRejected++;if(residual)diagnostics.residualRouteRejected++;continue;}
  if(rootBlocked(cx,cz)){diagnostics.rootRejected++;if(residual)diagnostics.residualRootRejected++;continue;}
  const samples=[...ring,[.5,.5]].map(([a,b])=>{const px=x+a*STEP,pz=z+b*STEP;return {x:px,z:pz,y:heightAt(px,pz),w:weightAt(px,pz)};});
  if(samples.some(q=>!Number.isFinite(q.w)||q.w<threshold)){diagnostics.sourceRejected++;if(residual)diagnostics.residualSourceRejected++;continue;}
  if(samples.some(q=>!Number.isFinite(q.y)||q.y>(bridge?bridge.y-4:nearest.base-12))){diagnostics.heightRejected++;if(residual)diagnostics.residualHeightRejected++;continue;}
  let steep=false;for(let a=0;a<samples.length;a++)for(let b=a+1;b<samples.length;b++){const q=samples[a],r=samples[b];if(Math.abs(q.y-r.y)>MAX_SLOPE*Math.hypot(q.x-r.x,q.z-r.z)+1e-7)steep=true;}
  if(steep){diagnostics.slopeRejected++;if(residual)diagnostics.residualSlopeRejected++;continue;}
  const sector=(cz<0?'north':'south')+'-'+(cx<0?'west':'east');bySector[sector]=(bySector[sector]||0)+cellArea;
  if(bridge){diagnostics.bridgeExtensionCells++;diagnostics.bridgeExtensionM2+=cellArea;}
  if(south){diagnostics.southExtensionCells++;diagnostics.southExtensionM2+=cellArea;}
  if(residual){diagnostics.residualCells++;diagnostics.residualM2+=cellArea;diagnostics.residualBySector[sector]=(diagnostics.residualBySector[sector]||0)+cellArea;}
  cells.push({i,j,x,z,samples,...(bridge?{bridgeExtension:true}:south?{southExtension:true}:residual?{residualExtension:true}:{})});
 }
 return {cells,areaM2:cells.length*cellArea,bySector,diagnostics,reason:cells.length?'ready':'empty'};
}

// MAYOR-388: inspect only the boundary of previously admitted 2m cells.
// No random plant locations; retain every coarse cell and conservatively screen
// each fine cell against the same source, terrain, buildings and routes.
export function planWoodlandBoundaryInfill(extent,weightAt,heightAt,data,walks,base,maxParents=2500){
 const empty={cells:[],areaM2:0,bySector:{},reason:'empty',consideredParents:0,omittedParents:0,disconnected:0};
 if(!base?.cells?.length)return empty;
 const coarse=new Set(base.cells.map(c=>key(c.i,c.j))),parents=new Map(),dirs=[[-1,0],[1,0],[0,-1],[0,1]];
 for(const c of base.cells)for(const [dx,dz] of dirs){const i=c.i+dx,j=c.j+dz,k=key(i,j);if(coarse.has(k))continue;const v=parents.get(k)||{i,j,n:0};v.n++;parents.set(k,v);}
 const cap=Math.max(0,Math.min(2500,Math.floor(maxParents)||0)),ranked=[...parents.values()].sort((a,b)=>b.n-a.n||a.i-b.i||a.j-b.j),selected=ranked.slice(0,cap),candidateCells=new Set();
 for(const {i,j} of selected)for(let a=0;a<2;a++)for(let b=0;b<2;b++)candidateCells.add(key(2*i+a,2*j+b));
 const plan=planContinuousWoodland(extent,weightAt,heightAt,data,walks,{step:1,candidateCells}),fine=new Map(plan.cells.map(c=>[key(c.i,c.j),c])),seen=new Set(),queue=[];
 const nearCoarse=(i,j)=>coarse.has(key(Math.floor(i/2),Math.floor(j/2)));
 for(const c of plan.cells)if(dirs.some(([dx,dz])=>nearCoarse(c.i+dx,c.j+dz))){const k=key(c.i,c.j);seen.add(k);queue.push(c);}
 for(let h=0;h<queue.length;h++){const c=queue[h];for(const [dx,dz] of dirs){const k=key(c.i+dx,c.j+dz);if(!seen.has(k)&&fine.has(k)){seen.add(k);queue.push(fine.get(k));}}}
 const cells=plan.cells.filter(c=>seen.has(key(c.i,c.j))),bySector={};
 for(const c of cells){const sector=(c.z+.5<0?'north':'south')+'-'+(c.x+.5<0?'west':'east');bySector[sector]=(bySector[sector]||0)+1;}
 return {cells,areaM2:cells.length,bySector,reason:cells.length?'ready':'empty',consideredParents:selected.length,omittedParents:ranked.length-selected.length,disconnected:plan.cells.length-cells.length,diagnostics:plan.diagnostics};
}


// MAYOR-432: one bounded pass over source-supported gaps between existing
// fine/coarse woodland cells. No new tree, source footprint or measured height.
// Every candidate is adjacent to existing fine cover and has two supported
// cardinal neighbours; never bridge an unsupported strip or seed a new island.
function rankedWoodlandGaps(base,fine){
 const coarse=new Set((base?.cells||[]).map(c=>key(c.i,c.j)));
 const occupied=new Set((fine?.cells||[]).map(c=>key(c.i,c.j)));
 const supported=(i,j)=>occupied.has(key(i,j))||coarse.has(key(Math.floor(i/2),Math.floor(j/2)));
 const dirs=[[-1,0],[1,0],[0,-1],[0,1]],candidates=new Map();
 for(const c of fine?.cells||[])for(const [dx,dz] of dirs){
  const i=c.i+dx,j=c.j+dz,k=key(i,j);
  if(supported(i,j)||candidates.has(k))continue;
  const n=dirs.filter(([a,b])=>supported(i+a,j+b)).length;
  if(n>=2)candidates.set(k,{i,j,n});
 }
 return [...candidates.values()].sort((a,b)=>b.n-a.n||a.i-b.i||a.j-b.j);
}
export function woodlandGapCandidates(base,fine,maxCells=1200){
 const cap=Math.max(0,Math.min(1200,Math.floor(maxCells)||0));
 return new Set(rankedWoodlandGaps(base,fine).slice(0,cap).map(c=>key(c.i,c.j)));
}
// MAYOR-433: preserve the exact released first batch. Its west-first tie
// ordering exhausted the budget before the eastern districts were screened.
// Independently screen remaining original candidates in four district queues;
// no newly admitted cell becomes a seed. The extra batch is bounded separately.
export function woodlandDistrictGapCandidates(extent,base,fine,maxCells=1200){
 const cap=Math.max(0,Math.min(1200,Math.floor(maxCells)||0));
 const ranked=rankedWoodlandGaps(base,fine),first=new Set(ranked.slice(0,cap).map(c=>key(c.i,c.j)));
 const queues=[[],[],[],[]],extra=new Set();
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite))return {first,extra};
 for(const c of ranked.slice(cap)){
  const x=extent[0]+c.i+.5,z=extent[1]+c.j+.5;
  queues[(z>=0?2:0)+(x>=0?1:0)].push(key(c.i,c.j));
 }
 for(let k=0;extra.size<cap;k++){
  let found=false;
  for(const q of queues){if(k<q.length){extra.add(q[k]);found=true;if(extra.size===cap)break;}}
  if(!found)break;
 }
 return {first,extra};
}
export function planWoodlandGapFill(extent,weightAt,heightAt,data,walks,base,fine,maxCells=1200){
 const {first,extra:district}=woodlandDistrictGapCandidates(extent,base,fine,maxCells);
 const candidates=new Set([...first,...district]);
 const extra=candidates.size?planContinuousWoodland(extent,weightAt,heightAt,data,walks,{step:1,candidateCells:candidates}):{cells:[],bySector:{}};
 const cells=[...fine.cells,...extra.cells],bySector={...fine.bySector};
 for(const [sector,area] of Object.entries(extra.bySector))bySector[sector]=(bySector[sector]||0)+area;
 return {...fine,cells,bySector,areaM2:cells.length,reason:cells.length?'ready':'empty',
  gapFill:{baselineCells:fine.cells.length,candidates:candidates.size,firstCandidates:first.size,districtCandidates:district.size,firstAccepted:extra.cells.filter(c=>first.has(key(c.i,c.j))).length,districtAccepted:extra.cells.filter(c=>district.has(key(c.i,c.j))).length,addedCells:extra.cells.length,addedAreaM2:extra.cells.length,bySector:extra.bySector,interpretive:true}};
}

// MAYOR-280: connected low understory relief on existing admitted source-proxy
// cells. Graph depth is not a measured canopy height or new tree position.
export function woodlandCoverDepths(plan){
 const cells=plan.cells,accepted=new Set(cells.map(c=>key(c.i,c.j))),out=new Map(),queue=[];
 const dirs=[[-1,0],[1,0],[0,-1],[0,1]];
 for(const c of cells){if(dirs.some(([a,b])=>!accepted.has(key(c.i+a,c.j+b)))){out.set(key(c.i,c.j),0);queue.push([c.i,c.j]);}}
 for(let h=0;h<queue.length;h++){const [i,j]=queue[h],d=out.get(key(i,j));
  for(const [a,b] of dirs){const x=i+a,z=j+b,k=key(x,z);if(accepted.has(k)&&!out.has(k)){out.set(k,d+1);queue.push([x,z]);}}
 }
 return out;
}
// MAYOR-343: original bounded multi-scale low-canopy relief, confined to the
// previously admitted source-colour cells. Continuous in world coordinates;
// no new tree locations, inferred species, or surveyed canopy heights.
export function woodlandCoverNoise(x,z){
 const hash=(i,j)=>{let n=Math.imul(i,374761393)+Math.imul(j,668265263)|0;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;};
 const ix=Math.floor(x),iz=Math.floor(z),a=x-ix,b=z-iz,u=a*a*(3-2*a),v=b*b*(3-2*b);
 const lo=hash(ix,iz)*(1-u)+hash(ix+1,iz)*u,hi=hash(ix,iz+1)*(1-u)+hash(ix+1,iz+1)*u;
 return lo*(1-v)+hi*v;
}
export function woodlandCoverRelief(x,z,depth){
 const broad=woodlandCoverNoise(x*.21,z*.21),medium=woodlandCoverNoise(x*.62+17,z*.62-11),fine=woodlandCoverNoise(x*1.21-9,z*1.21+23);
 const interior=Math.max(0,Math.min(1,depth/3));
 return Math.min(1.15,.13+.16*medium+.08*fine+interior*(.39+.39*broad+.16*medium));
}
export function woodlandCoverTint(x,z,depth){
 const d=Math.max(0,Math.min(1,depth/3));
 const tone=.55*woodlandCoverNoise(x*.21,z*.21)+.45*woodlandCoverNoise(x*.62+17,z*.62-11);
 const amount=(.10+.90*d)*(.04+.06*(1-tone));
 return [1-amount,1-amount*.63,1-amount*.90];
}
// MAYOR-431: bounded interior sampling on previously admitted cover only.
// Preserve the original triangle perimeter, source class, and surveyed terrain.
export function refineWoodlandTriangle(points,ground,depth,heightAt,weightAt,reliefAt,maxRelief=1.15){
 const x=points.reduce((s,p)=>s+p[0],0)/3,z=points.reduce((s,p)=>s+p[2],0)/3;
 const oldY=points.reduce((s,p)=>s+p[1],0)/3,groundY=ground.reduce((s,p)=>s+p,0)/3;
 const weight=weightAt(x,z),y=heightAt(x,z);
 if(!Number.isFinite(weight)||weight<.92)return {reason:'source'};
 if(!Number.isFinite(y)||Math.abs(y-groundY)>.35)return {reason:'height'};
 const lift=reliefAt(x,z,depth);
 if(!Number.isFinite(lift)||lift<.035||!Number.isFinite(maxRelief)||maxRelief<.035)return {reason:'height'};
 const center=[x,y+Math.min(maxRelief,lift),z],correction=center[1]-oldY;
 if(Math.abs(correction)<.035)return {reason:'small'};
 if(Math.abs(correction)>.35)return {reason:'height'};
 const [a,b,c]=points,areaM2=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
 if(!(areaM2>0))return {reason:'height'};
 return {reason:'refined',center,correction,areaM2};
}
export function woodlandCoverBlocks(plan,{maxRelief=1.15,refinement=null}={}){
 const accepted=new Set(plan.cells.map(c=>key(c.i,c.j))),has=(i,j)=>accepted.has(key(i,j)),blocks=new Map();
 const depths=woodlandCoverDepths(plan);
 const depth=(i,j)=>depths.get(key(i,j))??0;
 for(const cell of plan.cells){
  const {i,j,samples}=cell,left=has(i-1,j),right=has(i+1,j),up=has(i,j-1),down=has(i,j+1);
  // Shared edge vertices have identical heights; perimeter tapers to ground.
  const interior=[left&&up&&has(i-1,j-1),left,left&&down&&has(i-1,j+1),down,right&&down&&has(i+1,j+1),right,right&&up&&has(i+1,j-1),up,true];
  // Shared nodes use the minimum graph depth of all incident cells, including holes.
  const d=depth(i,j),near=[Math.min(d,depth(i-1,j),depth(i,j-1),depth(i-1,j-1)),Math.min(d,depth(i-1,j)),Math.min(d,depth(i-1,j),depth(i,j+1),depth(i-1,j+1)),Math.min(d,depth(i,j+1)),Math.min(d,depth(i+1,j),depth(i,j+1),depth(i+1,j+1)),Math.min(d,depth(i+1,j)),Math.min(d,depth(i+1,j),depth(i,j-1),depth(i+1,j-1)),Math.min(d,depth(i,j-1)),d];
  const v=samples.map((q,k)=>[q.x,q.y+(interior[k]?Math.min(maxRelief,woodlandCoverRelief(q.x,q.z,near[k])):.035),q.z]),k0=key(Math.floor(cell.x/48),Math.floor(cell.z/48));
  if(!blocks.has(k0))blocks.set(k0,{positions:[],colors:[]});const block=blocks.get(k0);
  const tint=samples.map((q,k)=>interior[k]?woodlandCoverTint(q.x,q.z,near[k]):[1,1,1]);
  const sector=(cell.z+1<0?'north':'south')+'-'+(cell.x+1<0?'west':'east');
  for(let k=0;k<8;k++){
   const ids=[8,k,(k+1)%8],p=ids.map(idx=>v[idx]),c=ids.map(idx=>tint[idx]);
   let q=null;
   // Only complete interior triangles; no changes to holes or boundary vertices.
   if(refinement&&ids.every(idx=>interior[idx])&&d>0){
    const stats=refinement.stats;
    if((stats.bySector[sector]||0)<2000){
     stats.checked++;
     q=refineWoodlandTriangle(p,ids.map(idx=>samples[idx].y),ids.reduce((sum,idx)=>sum+near[idx],0)/3,refinement.heightAt,refinement.weightAt,woodlandCoverRelief,maxRelief);
     if(q.reason==='refined'){
      stats.refined++;stats.bySector[sector]=(stats.bySector[sector]||0)+1;
      stats.refinedAreaM2+=q.areaM2;stats.maxCorrectionM=Math.max(stats.maxCorrectionM,Math.abs(q.correction));
     }else stats.rejected[q.reason]=(stats.rejected[q.reason]||0)+1;
    }else stats.budgetSkipped++;
   }
   if(q?.reason==='refined'){
    const centerTint=[0,1,2].map(j=>(c[0][j]+c[1][j]+c[2][j])/3);
    for(let j=0;j<3;j++){
     const next=(j+1)%3;
     block.positions.push(...p[j],...p[next],...q.center);
     block.colors.push(...c[j],...c[next],...centerTint);
    }
   }else{
    for(let j=0;j<3;j++){block.positions.push(...p[j]);block.colors.push(...c[j]);}
   }
  }
 }
 return blocks;
}
// Same geographic UV transform as the terrain mesh, not a repeating texture.
export function woodlandCoverUV(positions,extent){
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||extent[2]<=extent[0]||extent[3]<=extent[1])throw new Error('Invalid woodland texture extent');
 const uv=new Float32Array(positions.length/3*2);for(let i=0,j=0;i<positions.length;i+=3,j+=2){uv[j]=(positions[i]-extent[0])/(extent[2]-extent[0]);uv[j+1]=1-(positions[i+2]-extent[1])/(extent[3]-extent[1]);}return uv;
}
// MAYOR-261: area-weighted normals shared across cells and render batches.
export function woodlandCoverNormals(blocks){
 const sums=new Map(),vkey=(p,i)=>p[i]+','+p[i+1]+','+p[i+2];
 for(const {positions:p} of blocks.values())for(let i=0;i<p.length;i+=9){
  const ax=p[i+3]-p[i],ay=p[i+4]-p[i+1],az=p[i+5]-p[i+2],bx=p[i+6]-p[i],by=p[i+7]-p[i+1],bz=p[i+8]-p[i+2];
  const n=[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx];
  for(const j of [i,i+3,i+6]){const k=vkey(p,j),s=sums.get(k)||[0,0,0];for(let t=0;t<3;t++)s[t]+=n[t];sums.set(k,s);}
 }
 const result=new Map();
 for(const [k,{positions:p}] of blocks){const n=new Float32Array(p.length);for(let i=0;i<p.length;i+=3){const s=sums.get(vkey(p,i)),len=Math.hypot(...s);n.set(len?s.map(x=>x/len):[0,1,0],i);}result.set(k,n);}
 return result;
}
// Do not tint the raw drape before the terrain shader classifies source colour.
// The cover-only shader applies its bounded tint after terrain classification.
export function woodlandCoverMaterial(THREE,texture,terrainMaterial){
 if(!terrainMaterial)return new THREE.MeshStandardMaterial({color:texture?0xffffff:0x527341,map:texture,roughness:1,vertexColors:true});
 // Only the real terrain shader explicitly opts in; preserve generic shared-material contract.
 if(terrainMaterial.userData?.woodlandCoverTint!==true)return terrainMaterial;
 const material=terrainMaterial.clone(),original=terrainMaterial.onBeforeCompile;
 material.vertexColors=false;
 material.onBeforeCompile=function(shader,renderer){
  original.call(this,shader,renderer);
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 woodlandTint;\nvarying vec3 vWoodlandTint;').replace('#include <begin_vertex>','#include <begin_vertex>\nvWoodlandTint=woodlandTint;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vWoodlandTint;').replace('#include <roughnessmap_fragment>','diffuseColor.rgb *= vWoodlandTint;\n#include <roughnessmap_fragment>');
 };
 material.customProgramCacheKey=()=>terrainMaterial.customProgramCacheKey()+'|woodland-cover-tint-343';
 return material;
}
export function buildWoodlandCover(THREE,layer,plan,texture=null,extent=null,terrainMaterial=null,{name='civita-continuous-woodland-cover',maxRelief=1.15,refinement=null}={}){
 if(!plan.cells.length)return null;
 const group=new THREE.Group();group.name=name;
 group.userData={interpretive:true,source:'Regione Lazio DBGT 2014 BOSCO-derived colour drape proxy',cells:plan.cells.length,areaM2:plan.areaM2,bySector:plan.bySector,physicalCollider:false};
 // Reuse the terrain shader rather than exposing uncorrected dark drape colours.
 const material=woodlandCoverMaterial(THREE,texture,terrainMaterial);
 const blocks=woodlandCoverBlocks(plan,{maxRelief,refinement}),normals=woodlandCoverNormals(blocks);
 for(const [k,block] of blocks){
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(block.positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(block.colors,3));geo.setAttribute('woodlandTint',new THREE.Float32BufferAttribute(block.colors,3));if(texture)geo.setAttribute('uv',new THREE.BufferAttribute(woodlandCoverUV(block.positions,extent),2));geo.setAttribute('normal',new THREE.BufferAttribute(normals.get(k),3));geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,material);mesh.name='woodland-cover-'+k;mesh.receiveShadow=true;group.add(mesh);
 }
 layer.add(group);return group;
}
export function attachContinuousWoodland(THREE,layer,grid,texture,heightAt,data,walks,terrainMaterial){
 const image=texture?.image;if(!image?.width||!image?.height||typeof document==='undefined'){layer.userData.woodlandCoverStatus='no-image';return;}
 if(!walks?.routes?.length){layer.userData.woodlandCoverStatus='missing-routes';return;}
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx){layer.userData.woodlandCoverStatus='no-sampler';return;}
 ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,e=grid.extent;
 const sample=(x,z)=>{const u=(x-e[0])/(e[2]-e[0]),v=(z-e[1])/(e[3]-e[1]);if(!Number.isFinite(u+v)||u<0||u>1||v<0||v>1)return 0;const i=4*(Math.min(canvas.height-1,Math.floor(v*canvas.height))*canvas.width+Math.min(canvas.width-1,Math.floor(u*canvas.width)));return coverWoodlandWeight(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);};
 const plan=planContinuousWoodland(e,sample,heightAt,data,walks);
 const refinement={heightAt,weightAt:sample,stats:{checked:0,refined:0,refinedAreaM2:0,maxCorrectionM:0,bySector:{},rejected:{},budgetSkipped:0}};
 const group=buildWoodlandCover(THREE,layer,plan,texture,e,terrainMaterial,{refinement});
 layer.userData.woodlandCoverStatus=group?'ready':plan.reason;layer.userData.woodlandCoverDiagnostics={cells:plan.cells.length,areaM2:plan.areaM2,bySector:plan.bySector,...plan.diagnostics,interiorRefinement:refinement.stats};
 // Boundary cells use exactly the same drape and actual terrain. Baseline remains intact.
 try{const baseline=planWoodlandBoundaryInfill(e,sample,heightAt,data,walks,plan);const infill=planWoodlandGapFill(e,sample,heightAt,data,walks,plan,baseline);const extra=buildWoodlandCover(THREE,layer,infill,texture,e,terrainMaterial,{name:'civita-continuous-woodland-boundary-infill',maxRelief:.28});let triangles=0;extra?.traverse(o=>{if(o.isMesh&&o.geometry?.attributes.position)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});layer.userData.woodlandCoverDiagnostics.boundaryInfill={cells:infill.cells.length,areaM2:infill.areaM2,bySector:infill.bySector,consideredParents:infill.consideredParents,omittedParents:infill.omittedParents,disconnected:infill.disconnected,gapFill:infill.gapFill,rendered:!!extra,triangles,interpretive:true};}catch(error){layer.userData.woodlandCoverDiagnostics.boundaryInfill={cells:0,areaM2:0,rendered:false,reason:String(error.message).slice(0,120)};}
 try{attachCourtRootCover(THREE,layer,e,sample,heightAt,data,walks,plan.cells);}catch{layer.userData.courtRootCoverDiagnostics={reason:'error',areaM2:0,cells:0,rootIndices:[],interpretive:true};}
}

// MAYOR-287: near-city study around existing surveyed ALBERO roots. Not a measured garden boundary, species inventory or current canopy map. Require strong source-colour support and full-cell clearance.
export function planCourtRootCover(extent,weightAt,heightAt,data,walks,existing=[]){
 const empty={cells:[],areaM2:0,rootIndices:[],reason:'missing-source'};
 const valid=q=>Array.isArray(q)&&Number.isFinite(q[0])&&Number.isFinite(q[1]);
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||extent[2]<=extent[0]||extent[3]<=extent[1]||typeof weightAt!=='function'||typeof heightAt!=='function'||!data?.volumes?.length||!data?.trees_measured?.length||!walks?.routes?.length||!walks?.hubs?.length)return empty;
 const roots=data.trees_measured.map((p,index)=>({p,index})).filter(({p})=>valid(p)&&p[0]>=-115&&p[0]<100&&p[1]>=-105&&p[1]<=70&&(p[0]<-30||p[1]<-30));
 if(roots.length>100)return {...empty,reason:'budget'};
 const step=1,half=Math.SQRT1_2,rad=4,dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
 const inside=(x,z,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
 const boxes=data.volumes.filter(v=>v.ring?.length>=3&&v.ring.every(valid)).map(v=>({r:v.ring,b:[Math.min(...v.ring.map(p=>p[0]))-2,Math.min(...v.ring.map(p=>p[1]))-2,Math.max(...v.ring.map(p=>p[0]))+2,Math.max(...v.ring.map(p=>p[1]))+2]}));
 if(!boxes.length)return empty;
 const segments=[],add=(a,b,pad)=>{if(valid(a)&&valid(b))segments.push({a,b,pad:pad+half});};
 for(const r of walks.routes){const p=r.points||[];for(let i=1;i<p.length;i++)add(p[i-1],p[i],Math.max(1.1,Math.min(8,Math.max(Number(p[i-1][2])||0,Number(p[i][2])||0))));}
 if(!segments.length)return empty;
 const offset=walks.osm_offset?.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 for(const p of data.paths||[]){const pts=(p.points||[]).map(q=>valid(q)?[q[0]+offset[0],q[1]+offset[1]]:null);for(let i=1;i<pts.length;i++)add(pts[i-1],pts[i],1.3);}
 for(const line of [...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[]),...(data.bridge_edges||[])])for(let i=1;i<line.length;i++)add(line[i-1],line[i],.75);
 const allRoots=[...data.trees_measured,...(data.trees_scattered||[])].filter(valid).filter(p=>p[0]>=-125&&p[0]<=110&&p[1]>=-115&&p[1]<=80);
 const squares=walks.hubs.filter(h=>h.kind==='square'&&Number.isFinite(h.x)&&Number.isFinite(h.z)&&Number.isFinite(h.clearance));
 const used=new Set(),cells=[],rootIndices=new Set(),rejected={overlap:0,root:0,square:0,routeWall:0,building:0,terrain:0,colour:0,relief:0},byRoot={};let considered=0;
 const ring=[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]];
 for(const {p,index} of roots){
  const [rx,rz]=p,ry=heightAt(rx,rz);if(!Number.isFinite(ry))continue;
  for(let x=Math.ceil(rx-rad);x+step<=rx+rad;x++)for(let z=Math.ceil(rz-rad);z+step<=rz+rad;z++){
   const k=x+','+z,cx=x+.5,cz=z+.5;
   if(used.has(k)||x<extent[0]||z<extent[1]||x+1>extent[2]||z+1>extent[3]||Math.hypot(cx-rx,cz-rz)+half>rad)continue;
   considered++;byRoot[index]??={considered:0,accepted:0};byRoot[index].considered++;
   if(existing.some(c=>x<c.x+2&&x+1>c.x&&z<c.z+2&&z+1>c.z)){rejected.overlap++;continue;}
   if(allRoots.some(q=>Math.hypot(cx-q[0],cz-q[1])<half+.55)){rejected.root++;continue;}
   if(squares.some(h=>Math.hypot(cx-h.x,cz-h.z)<Math.max(3,h.clearance)+half+1)){rejected.square++;continue;}
   if(segments.some(s=>dist(cx,cz,s.a,s.b)<s.pad)){rejected.routeWall++;continue;}
   if(boxes.some(({r,b})=>cx>=b[0]&&cx<=b[2]&&cz>=b[1]&&cz<=b[3]&&(inside(cx,cz,r)||r.some((a,i)=>dist(cx,cz,a,r[(i+1)%r.length])<half+.65)))){rejected.building++;continue;}
   const points=ring.map(([a,b])=>[x+a,heightAt(x+a,z+b),z+b]);
   if(points.some(q=>!Number.isFinite(q[1])||Math.abs(q[1]-ry)>1.2)){rejected.terrain++;continue;}
   if(points.some(q=>!(weightAt(q[0],q[2])>=.92))){rejected.colour++;continue;}
   if(Math.max(...points.map(q=>q[1]))-Math.min(...points.map(q=>q[1]))>.38){rejected.relief++;continue;}
   used.add(k);rootIndices.add(index);byRoot[index].accepted++;cells.push({x,z,rootIndex:index,points});
  }
 }
 return {cells,areaM2:cells.length,rootIndices:[...rootIndices],diagnostics:{considered,rejected,byRoot,eligibleRoots:roots.map(r=>r.index)},reason:cells.length?'ready':'empty'};
}
export function courtRootCoverVertices(cells){
 const out=[];
 for(const c of cells){const p=c.points.map((q,i)=>[q[0],q[1]+(i===8?.16:.025),q[2]]);for(let i=0;i<8;i++)out.push(...p[8],...p[i],...p[(i+1)%8]);}
 return out;
}
function attachCourtRootCover(THREE,layer,extent,sample,heightAt,data,walks,existing){
 const plan=planCourtRootCover(extent,sample,heightAt,data,walks,existing);
 layer.userData.courtRootCoverDiagnostics={areaM2:plan.areaM2,cells:plan.cells.length,rootIndices:plan.rootIndices,reason:plan.reason,admission:plan.diagnostics??null,interpretive:true};
 if(!plan.cells.length)return;
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(courtRootCoverVertices(plan.cells),3));geo.computeVertexNormals();geo.computeBoundingSphere();
 const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x526238,roughness:1,flatShading:true}));mesh.name='civita-north-west-root-groundcover-study';mesh.receiveShadow=true;
 mesh.userData={interpretive:true,physicalCollider:false,source:'Regione Lazio DBGT 2014 ALBERO and derived colour drape',areaM2:plan.areaM2,rootIndices:plan.rootIndices};layer.add(mesh);
}
