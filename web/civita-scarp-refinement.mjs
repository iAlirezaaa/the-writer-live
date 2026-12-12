// MAYOR-257: source-constrained refinement candidate. Candidate: existing measured source, not a full cliff survey.
// Source: existing DBGT 2014 scarp coordinates, DEM and registered walks. No invented points.
// MAYOR-362: include surveyed western/southern inner DEM controls, preserving the one-cell seam guard.
export const SCARP_CONTROL_BOUNDS=Object.freeze([-438,-108,176,166]);
// MAYOR-377: broad phase only. Exact old geometry predicates still decide admission.
// Closed bounding boxes and inclusive cell lookup retain boundary and negative-coordinate cases.
export function scarpSpatialLookup(items,boundsOf,cell=16){
 const buckets=new Map(),overflow=[],key=(i,j)=>i+','+j;
 for(const item of items){
  const box=boundsOf(item);
  if(!box||box.length!==4||!box.every(Number.isFinite)||box[0]>box[2]||box[1]>box[3]){overflow.push(item);continue;}
  const [a,b,c,d]=box.map(v=>Math.floor(v/cell));
  if((c-a+1)*(d-b+1)>4096){overflow.push(item);continue;}
  for(let i=a;i<=c;i++)for(let j=b;j<=d;j++){const k=key(i,j);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(item);}
 }
 return (x,z,r)=>{
  if(![x,z,r].every(Number.isFinite)||r<0)return items;
  const a=Math.floor((x-r)/cell),b=Math.floor((z-r)/cell),c=Math.floor((x+r)/cell),d=Math.floor((z+r)/cell);
  if((c-a+1)*(d-b+1)>4096)return items;
  const found=new Set(overflow);
  for(let i=a;i<=c;i++)for(let j=b;j<=d;j++)for(const item of buckets.get(key(i,j))||[])found.add(item);
  return [...found];
 };
}
const pointBounds=p=>[p?.[0],p?.[1],p?.[0],p?.[1]];
const ringBounds=r=>{
 if(!Array.isArray(r)||!r.length||r.some(p=>!Number.isFinite(p?.[0])||!Number.isFinite(p?.[1])))return null;
 let x=Infinity,z=Infinity,X=-Infinity,Z=-Infinity;
 for(const p of r){x=Math.min(x,p[0]);z=Math.min(z,p[1]);X=Math.max(X,p[0]);Z=Math.max(Z,p[1]);}
 return [x,z,X,Z];
};
export function scarpRefinement(grid,data,walks,{bounds=SCARP_CONTROL_BOUNDS,cellAllowed=null,spatialIndex=true}={}){
 const {cols,rows,step,extent:e,heights:h}=grid;
 const groups=new Map(),cells=new Map(),rejected={},controls=[];
 const reject=k=>rejected[k]=(rejected[k]||0)+1;
 const bary=(p,a,b,c)=>{const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-10)return null;const u=((b[1]-c[1])*(p[0]-c[0])+(c[0]-b[0])*(p[1]-c[1]))/den,v=((c[1]-a[1])*(p[0]-c[0])+(a[0]-c[0])*(p[1]-c[1]))/den;return [u,v,1-u-v];};
 const blend=(weights,points)=>weights.reduce((s,w,i)=>s+w*points[i][2],0);
 const index=(x,z)=>{const u=(x-e[0])/step,v=(z-e[1])/step,i=Math.floor(u),j=Math.floor(v);if(i<1||j<1||i>=cols-2||j>=rows-2)return null;const k=j*cols+i,side=(u-i)+(v-j)<=1?0:1;return {key:k*2+side,ids:side?[k+1,k+cols,k+cols+1]:[k,k+cols,k+1]};};
 const point=i=>[e[0]+(i%cols)*step,e[1]+Math.floor(i/cols)*step,h[i]];
 const dist=(p,a,b)=>{const x=b[0]-a[0],z=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*z)/(x*x+z*z||1)));return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*z);};
 const inside=(p,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
 const routes=(walks?.routes||[]).map(x=>x.points),walls=[...(data.retaining_walls||[]),...(data.boundary_walls||[])],bridge=data.bridge_edges||[];
 const lookup=(items,box)=>spatialIndex?scarpSpatialLookup(items,box):()=>items;
 const lines=ls=>ls.flatMap(l=>l.slice(1).map((a,i)=>[l[i],a]));
 const routeAt=lookup(lines(routes),ringBounds),wallAt=lookup(lines(walls),ringBounds),bridgeAt=lookup(lines(bridge),ringBounds);
 const volumeAt=lookup(data.volumes,v=>ringBounds(v.ring)),treeAt=lookup(data.trees_measured,pointBounds);
 const close=(p,at,r)=>at(p[0],p[1],r).some(([a,b])=>dist(p,a,b)<r);
 for(const [li,line] of (data.scarps||[]).entries())for(const [pi,p] of line.entries()){
  if(!Array.isArray(p)||p.length<3||!p.slice(0,3).every(Number.isFinite)||p[0]<bounds[0]||p[0]>bounds[2]||p[1]<bounds[1]||p[1]>bounds[3])continue;
  const ix=index(...p);if(!ix||(cellAllowed&&!cellAllowed(Math.floor(ix.key/2))))continue;const tri=ix.ids.map(point),weights=bary(p,...tri);if(!weights)continue;
  const q={p:p.slice(0,3),li,pi,ix,weights,base:blend(weights,tri)};q.error=q.base-p[2];controls.push(q);
  const k=p[0]+","+p[1];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(q);
  if(!cells.has(ix.key))cells.set(ix.key,[]);cells.get(ix.key).push(q);
 }
 const selected=[];
 for(const [key,points] of cells){
  const ids=points[0].ix.ids,tri=ids.map(point),center=[tri.reduce((s,p)=>s+p[0],0)/3,tri.reduce((s,p)=>s+p[1],0)/3],radius=Math.max(...tri.map(p=>Math.hypot(p[0]-center[0],p[1]-center[1])));
  if(points.some(q=>{const g=groups.get(q.p[0]+","+q.p[1]);return Math.max(...g.map(x=>x.p[2]))-Math.min(...g.map(x=>x.p[2]))>.25;})){reject("ambiguous-elevation");continue;}
  if(volumeAt(center[0],center[1],radius+2).some(v=>inside(center,v.ring)||v.ring.some((a,i)=>dist(center,a,v.ring[(i+1)%v.ring.length])<radius+2))){reject("building");continue;}
  if(close(center,routeAt,radius+2)||close(center,bridgeAt,radius+3)||close(center,wallAt,radius+1)||treeAt(center[0],center[1],radius+1).some(t=>Math.hypot(t[0]-center[0],t[1]-center[1])<radius+1)){reject("protected-features");continue;}
  let best=null;
  for(const q of points){
   if(Math.min(...q.weights)<.14||Math.abs(q.error)<.75||Math.abs(q.error)>6)continue;
   const p=q.p,parts=[[tri[0],tri[1],p],[tri[1],tri[2],p],[tri[2],tri[0],p]];
   if(tri.some(t=>Math.abs(t[2]-p[2])/Math.hypot(t[0]-p[0],t[1]-p[1])>8))continue;
   let score=0,ok=true;
   for(const other of points){let y=null;for(const t of parts){const b=bary(other.p,...t);if(b&&Math.min(...b)>=-1e-8){y=blend(b,t);break;}}if(y===null){ok=false;break;}const err=y-other.p[2];if(Math.abs(err)>Math.abs(other.error)+.20){ok=false;break;}score+=other.error**2-err**2;}
   if(ok&&score>0&&(!best||score>best.score))best={key,ids,p,li:q.li,pi:q.pi,before:q.error,score,parts};
  }
  if(best)selected.push(best);else reject("no-safe-candidate");
 }
 return {selected,controls:controls.map(q=>({line:q.li,point:q.pi,x:q.p[0],z:q.p[1],sourceY:q.p[2],renderY:q.base,error:q.error})),rejected};
}

/* No boundary vertex moves: each accepted source point splits one original triangle.
 * Candidate lookup and mesh share the same triangles, eliminating sampler drift.
 */
export function scarpHeightAt(plan,grid,x,z){
 if(!plan?.lookup)return null;
 const u=(x-grid.extent[0])/grid.step,v=(z-grid.extent[1])/grid.step,i=Math.floor(u),j=Math.floor(v);
 if(!Number.isFinite(u+v)||i<0||j<0||i>=grid.cols-1||j>=grid.rows-1)return null;
 const key=2*(j*grid.cols+i)+((u-i)+(v-j)<=1?0:1),q=plan.lookup.get(key);
 if(!q)return null;
 for(const [a,b,c] of q.parts){
  const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
  if(Math.abs(den)<1e-10)continue;
  const f=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(z-c[1]))/den,g=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(z-c[1]))/den,t=1-f-g;
  if(Math.min(f,g,t)>=-1e-8)return f*a[2]+g*b[2]+t*c[2];
 }
 return null;
}
export function createScarpPlan(grid,data,walks,options){
 if(!Array.isArray(walks?.routes)||!walks.routes.length||!Array.isArray(data?.scarps)||!data.scarps.length)return null;
 const plan=scarpRefinement(grid,data,walks,options);
 plan.lookup=new Map(plan.selected.map(q=>[q.key,q]));
 return plan;
}
