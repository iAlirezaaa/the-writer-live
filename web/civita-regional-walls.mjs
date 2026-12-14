// MAYOR-363: source-backed retaining-wall runs omitted by the legacy landscape envelope.
// Existing DBGT 2014 measured crest and source index are preserved; thickness, .45 m cap and support are interpretive.
// Admission thresholds are conservative engineering guards, not measurements. Never add speculative boundary walls.
export const REGIONAL_WALL_ENVELOPE=Object.freeze([-900,-700,730,700]);
export function planRegionalRetainingWalls(data,heightAt,surfaceHeightAt,walks,legacy=[-520,-300,330,330],envelope=REGIONAL_WALL_ENVELOPE){return planRegionalWalls(data,heightAt,surfaceHeightAt,walks,legacy,envelope,false);}
// MAYOR-367: measured boundary line positions; existing interpretive 1.25m height,
// conservative source/actual-surface and retaining-wall/root/path clearance.
export function planRegionalBoundaryWalls(data,heightAt,surfaceHeightAt,walks,legacy=[-520,-300,330,330],envelope=REGIONAL_WALL_ENVELOPE){return planRegionalWalls(data,heightAt,surfaceHeightAt,walks,legacy,envelope,true);}
function planRegionalWalls(data,heightAt,surfaceHeightAt,walks,legacy,envelope,boundary){
 const sourceLines=boundary?data?.boundary_walls:data?.retaining_walls;
 const inside=(p,e)=>p[0]>e[0]&&p[0]<e[2]&&p[1]>e[1]&&p[1]<e[3];
 const lines=[],indices=[],partialLines=[],partialRuns=[],stats={considered:0,accepted:0,lengthM:0,invalid:0,ground:0,protected:0,buried:0};
 if(typeof heightAt!=='function'||typeof surfaceHeightAt!=='function'||!Array.isArray(sourceLines)||boundary&&(!Array.isArray(data.retaining_walls)||!Array.isArray(data.trees_measured))||!Array.isArray(data?.volumes)||!Array.isArray(data?.bridge_edges)||!Array.isArray(data?.paths)||!Array.isArray(walks?.routes)||!walks.routes.length)return {lines,indices,partialLines,partialRuns,stats};
 const validRoutes=walks.routes.filter(r=>Array.isArray(r?.points)&&r.points.some((p,i)=>i>0&&[p?.[0],p?.[1],r.points[i-1]?.[0],r.points[i-1]?.[1]].every(Number.isFinite)&&Math.hypot(p[0]-r.points[i-1][0],p[1]-r.points[i-1][1])>1e-8));
 if(!validRoutes.length)return {lines,indices,partialLines,partialRuns,stats};
 const boxes=data.volumes.map(v=>v.ring).filter(r=>Array.isArray(r)&&r.length).map(r=>[Math.min(...r.map(p=>p[0]))-.4,Math.min(...r.map(p=>p[1]))-.4,Math.max(...r.map(p=>p[0]))+.4,Math.max(...r.map(p=>p[1]))+.4]);
 const corridors=[...data.bridge_edges,...data.paths.map(p=>p?.points),...validRoutes.map(p=>p.points),...(boundary?data.retaining_walls:[])].filter(Array.isArray).flatMap(r=>r.slice(1).map((b,i)=>[r[i],b])).filter(([a,b])=>[a?.[0],a?.[1],b?.[0],b?.[1]].every(Number.isFinite)).filter(([a,b])=>Math.max(a[0],b[0])>=envelope[0]-2&&Math.min(a[0],b[0])<=envelope[2]+2&&Math.max(a[1],b[1])>=envelope[1]-2&&Math.min(a[1],b[1])<=envelope[3]+2);
 // Index every segment in all cells touched by its padded bounding box; exact distance predicate is unchanged.
 const buckets=new Map(),cell=16,key=(x,z)=>`${x},${z}`;
 for(const pair of corridors){const [a,b]=pair;for(let ix=Math.floor((Math.min(a[0],b[0])-1.25)/cell);ix<=Math.floor((Math.max(a[0],b[0])+1.25)/cell);ix++)for(let iz=Math.floor((Math.min(a[1],b[1])-1.25)/cell);iz<=Math.floor((Math.max(a[1],b[1])+1.25)/cell);iz++){const k=key(ix,iz);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(pair);}}
 const near=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<1.25;};
 for(const [index,line] of sourceLines.entries()){
  if(!Array.isArray(line)||line.length<2||!line.every(p=>Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite)))continue;
  if(line.some(p=>inside(p,legacy))||!line.every(p=>inside(p,envelope)))continue;
  stats.considered++;
  let length=0,total=0,visible=0,reason=null;
  for(let i=1;i<line.length&&!reason;i++){
   const a=line[i-1],b=line[i],dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz);
   if(span<.05||span>60){reason='invalid';break;}
   length+=span;const n=Math.ceil(span/.5);
   for(let j=0;j<=n;j++){
    const t=j/n,x=a[0]+dx*t,z=a[1]+dz*t;
    const top=boundary?(1-t)*heightAt(a[0],a[1])+t*heightAt(b[0],b[1])+1.25:a[2]+(b[2]-a[2])*t+.45;
    if(boxes.some(e=>inside([x,z],e))||(buckets.get(key(Math.floor(x/cell),Math.floor(z/cell)))||[]).some(([p,q])=>near(x,z,p,q))){reason='protected';break;}
    if(boundary&&data.trees_measured.some(p=>Math.hypot(x-p[0],z-p[1])<.6)){reason='protected';break;}
    const source=heightAt(x,z),surface=surfaceHeightAt(x,z);
    if(!Number.isFinite(top)||!Number.isFinite(source)||!Number.isFinite(surface)||Math.min(top-source,top-surface)<(boundary?.15:-2)||Math.max(top-source,top-surface)>(boundary?3:8)){reason='ground';break;}
    total++;if(Math.min(top-source,top-surface)>.15)visible++;
   }
  }
  if(!reason&&(!total||visible/total<.4))reason='buried';
  if(reason){
   stats[reason]++;
   // MAYOR-410: recover only intact original segments of a rejected source line.
   // Never change crest coordinates, invent endpoints, or reduce the prior screen.
   if(reason==='invalid'||!Array.isArray(data.trees_measured))continue;
   let run=[],runStart=-1,runLength=0;
   const flush=()=>{if(run.length>=2&&runLength>=2){partialLines.push(run);partialRuns.push({sourceIndex:index,firstSegment:runStart,lastSegment:runStart+run.length-2,lengthM:runLength});}run=[];runStart=-1;runLength=0;};
   for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz);
    if(span<.05||span>60){flush();continue;}
    const n=Math.ceil(span/.25);let safe=true;
    for(let j=0;j<=n;j++){
     const t=j/n,x=a[0]+dx*t,z=a[1]+dz*t;
     const top=boundary?(1-t)*heightAt(a[0],a[1])+t*heightAt(b[0],b[1])+1.25:a[2]+(b[2]-a[2])*t+.45;
     if(boxes.some(e=>inside([x,z],e))||(buckets.get(key(Math.floor(x/cell),Math.floor(z/cell)))||[]).some(([p,q])=>near(x,z,p,q))||data.trees_measured.some(p=>Math.hypot(x-p[0],z-p[1])<.9)){safe=false;break;}
     const source=heightAt(x,z),surface=surfaceHeightAt(x,z);
     if(![top,source,surface].every(Number.isFinite)||Math.min(top-source,top-surface)<.15||Math.max(top-source,top-surface)>(boundary?3:8)){safe=false;break;}
    }
    if(!safe){flush();continue;}
    if(!run.length){run=[a];runStart=i-1;}
    run.push(b);runLength+=span;
   }
   flush();continue;
  }
  lines.push(line);indices.push(index);stats.accepted++;stats.lengthM+=length;
 }
 return {lines,indices,partialLines,partialRuns,stats};
}
