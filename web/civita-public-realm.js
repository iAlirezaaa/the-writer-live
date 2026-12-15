/* MAYOR-139 — visible public realm, source-grounded but NOT a measured paving/sign survey.
 * Paving follows sampled survey-free walking space and OSM named square polygons.
 * Named business plaques are illustrative: nearest defensible model entrance, not verified shopfronts.
 * No data/route/citizen or terrain geometry is altered.
 */
const CELL=.5, LIFT=.028, AREA=[-126,-112,180,85];
const inside=(x,z,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
const dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
const inArea=(x,z)=>x>=AREA[0]&&x<=AREA[2]&&z>=AREA[1]&&z<=AREA[3];
// MAYOR-281: detect footprint edges strictly inside a paving cell, including thin polygons missed by nine point samples.
export function realmPavingFootprintIndex(volumes,passages=[]){
 const cuts=new Map();for(const p of passages)if(p.name==='Porta Santa Maria')for(const c of p.volumes||[])if(c.volume==='VT334_0000036755-260'&&c.soffit?.length&&c.pieces?.length)cuts.set(c.volume,c);
 const buckets=new Map(),key=(x,z)=>x+','+z;
 for(const v of volumes)for(const ring of cuts.get(v.id)?.pieces||[v.ring])for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
  for(let x=Math.floor(Math.min(a[0],b[0])/8);x<=Math.floor(Math.max(a[0],b[0])/8);x++)for(let z=Math.floor(Math.min(a[1],b[1])/8);z<=Math.floor(Math.max(a[1],b[1])/8);z++){const k=key(x,z);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push([a,b]);}
 }
 const crosses=(a,b,x,z,size)=>{const eps=1e-8;let lo=0,hi=1;for(let k=0;k<2;k++){const min=(k?z:x)+eps,max=(k?z:x)+size-eps,d=b[k]-a[k];if(Math.abs(d)<eps){if(a[k]<min||a[k]>max)return false;continue;}const t0=(min-a[k])/d,t1=(max-a[k])/d;lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));if(lo>hi)return false;}return true;};
 return (x,z,size=CELL)=>{for(let i=Math.floor(x/8);i<=Math.floor((x+size)/8);i++)for(let j=Math.floor(z/8);j<=Math.floor((z+size)/8);j++)if((buckets.get(key(i,j))||[]).some(([a,b])=>crosses(a,b,x,z,size)))return true;return false;};
}

export function realmSolidIndex(volumes){
 const buckets=new Map(),k=(x,z)=>x+','+z;
 for(const v of volumes){const r=v.ring,x=r.map(p=>p[0]),z=r.map(p=>p[1]);for(let i=Math.floor(Math.min(...x)/8);i<=Math.floor(Math.max(...x)/8);i++)for(let j=Math.floor(Math.min(...z)/8);j<=Math.floor(Math.max(...z)/8);j++){const key=k(i,j);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(r);}}
 return (x,z)=> (buckets.get(k(Math.floor(x/8),Math.floor(z/8)))||[]).some(r=>inside(x,z,r));
}
// The gate's survey footprint includes the upper building. Its documented
// cut is the only exception to the normal solid-volume paving exclusion.
// Never admit a point through the retained side masonry or another volume.
export function realmPavingSolidIndex(volumes,passages=[]){
 const cuts=new Map();
 for(const p of passages)if(p.name==='Porta Santa Maria')for(const c of p.volumes||[]){
  if(c.volume==='VT334_0000036755-260'&&c.soffit?.length&&c.pieces?.length)cuts.set(c.volume,c);
 }
 const ordinary=realmSolidIndex(volumes.filter(v=>!cuts.has(v.id)));
 const gates=volumes.filter(v=>cuts.has(v.id));
 return (x,z)=>ordinary(x,z)||gates.some(v=>{
  if(!inside(x,z,v.ring))return false;
  const c=cuts.get(v.id);
  return !c.soffit.some(r=>inside(x,z,r))||c.pieces.some(r=>inside(x,z,r));
 });
}
// MAYOR-179: additional surface ONLY around source-mapped unnamed service,
// pedestrian and residential lanes. Existing route cells are the seeds;
// no free-space flood fill, no inferred named venue, no terrain/route change.
export function planLocalLaneCoverage(data,walks,heightAt,baseCells,reservedKeys=new Set()){
 const footprintCrosses=realmPavingFootprintIndex(data.volumes,walks?.passages);
 const [dx,dz]=walks?.osm_offset||[0,0],key=(x,z)=>x+','+z;
 const sources=[];
 for(const p of data.paths||[]){
  if(p.name||!['service','pedestrian','footway','residential'].includes(p.kind))continue;
  for(let i=1;i<p.points.length;i++){
   const a=p.points[i-1],b=p.points[i];if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
   sources.push({id:p.id,a:[a[0]+dx,a[1]+dz],b:[b[0]+dx,b[1]+dz]});
  }
 }
 // Nearby walls and scarps are a hard exclusion, not an invitation to bridge them.
 const barriers=[];
 for(const line of [...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])]){
  for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i];
   if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
   if(Math.max(a[0],b[0])<AREA[0]-2||Math.min(a[0],b[0])>AREA[2]+2||Math.max(a[1],b[1])<AREA[1]-2||Math.min(a[1],b[1])>AREA[3]+2)continue;
   barriers.push({a,b});
  }
 }
 const solid=realmSolidIndex(data.volumes||[]),seen=new Set(baseCells.map(q=>key(q.x,q.z))),out=[];
 let frontier=baseCells.filter(q=>q.kind==='lane'&&!q.gatePassage&&!q.extensionSourceId);
 // Two bounded half-metre rings; cannot extend the original lane by over 1m.
 for(let ring=1;ring<=2;ring++){
  const next=[];
  for(const q of frontier)for(const [ox,oz] of [[-.5,0],[.5,0],[0,-.5],[0,.5]]){
   const x=q.x+ox,z=q.z+oz,k=key(x,z);if(seen.has(k)||reservedKeys.has(k)||!inArea(x+CELL/2,z+CELL/2))continue;
   const source=sources.find(s=>dist(x+CELL/2,z+CELL/2,s.a,s.b)<=1.65);
   if(!source)continue;
   const probes=[];for(const u of [0,.5,1])for(const v of [0,.5,1])probes.push([x+u*CELL,z+v*CELL]);
   if(probes.some(p=>solid(...p))||footprintCrosses(x,z))continue;
   // The cell centre plus half-diagonal and 0.15m clearance excludes even
   // a thin wall crossing a cell between the terrain probes.
   if(barriers.some(s=>dist(x+CELL/2,z+CELL/2,s.a,s.b)<.51))continue;
   const h=probes.map(p=>heightAt(...p));if(h.some(y=>!Number.isFinite(y))||Math.max(...h)-Math.min(...h)>.25)continue;
   const item={x,z,kind:'lane',finish:'stone',heights:h.map(y=>y+LIFT),localLaneSourceId:source.id,localLaneRing:ring};
   seen.add(k);next.push(item);out.push(item);
  }
  frontier=next;
 }
 return out;
}
// MAYOR-189: source-bounded gate cut and axis surface continuity.
// Interpretive stone only; never modify elevations, routes or source geometry.
export function planGateSurfaceCoverage(data,walks,heightAt,baseCells){
 const footprintCrosses=realmPavingFootprintIndex(data.volumes,walks?.passages);
 const gate=walks?.passages?.find(p=>p.name==='Porta Santa Maria');
 const cut=gate?.volumes?.find(c=>c.volume==='VT334_0000036755-260'&&c.soffit?.length&&c.pieces?.length);
 const none={cells:[],steep:0,blocked:0,unconnected:0};
 if(!cut||!data.volumes.some(v=>v.id===cut.volume)||!Number.isFinite(gate.width_m)||gate.width_m<=0||gate.width_m>6||!(gate.axis?.length>=2))return none;
 const axis=gate.axis;
 if(!axis.every(p=>p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])))return none;
 const segments=axis.slice(1).map((b,i)=>[axis[i],b]).filter(([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1])>.01);
 if(!segments.length)return none;
 const cutContains=(x,z)=>cut.soffit.some(r=>inside(x,z,r));
 const nearAxis=(x,z)=>segments.some(([a,b])=>dist(x,z,a,b)<=gate.width_m/2);
 const ordinary=realmSolidIndex(data.volumes),solid=realmPavingSolidIndex(data.volumes,walks.passages);
 const points=[...axis,...cut.soffit.flat()],xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
 const pad=gate.width_m/2,box=[Math.min(...xs)-pad,Math.min(...zs)-pad,Math.max(...xs)+pad,Math.max(...zs)+pad];
 const barriers=[];
 for(const line of [...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])])for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i];if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
  if(Math.max(a[0],b[0])<box[0]-1||Math.min(a[0],b[0])>box[2]+1||Math.max(a[1],b[1])<box[1]-1||Math.min(a[1],b[1])>box[3]+1)continue;
  barriers.push([a,b]);
 }
 const key=(x,z)=>x+','+z,seen=new Set(baseCells.map(q=>key(q.x,q.z))),eligible=new Map();
 let steep=0,blocked=0;
 for(let ix=Math.floor(box[0]/CELL);ix<=Math.ceil(box[2]/CELL);ix++)for(let iz=Math.floor(box[1]/CELL);iz<=Math.ceil(box[3]/CELL);iz++){
  const x=ix*CELL,z=iz*CELL,k=key(x,z);
  if(seen.has(k)||!inArea(x+CELL/2,z+CELL/2))continue;
  const probes=[];for(const a of [0,.5,1])for(const b of [0,.5,1])probes.push([x+a*CELL,z+b*CELL]);
  if(!probes.every(([a,b])=>cutContains(a,b)||nearAxis(a,b)))continue;
  if(probes.some(q=>solid(...q))||footprintCrosses(x,z)||(!probes.every(q=>cutContains(...q))&&barriers.some(([a,b])=>dist(x+CELL/2,z+CELL/2,a,b)<.51))){blocked++;continue;}
  const h=probes.map(q=>heightAt(...q));
  if(h.some(y=>!Number.isFinite(y))||Math.max(...h)-Math.min(...h)>.48){steep++;continue;}
  eligible.set(k,{x,z,kind:'lane',finish:'stone',heights:h.map(y=>y+LIFT),gateSurfaceCoverage:true,...(probes.some(q=>ordinary(...q))?{gatePassage:true}:{})});
 }
 // Face-connected cells only, seeded by an existing accepted lane.
 const queue=baseCells.filter(q=>q.kind==='lane'&&q.x>=box[0]-CELL&&q.x<=box[2]+CELL&&q.z>=box[1]-CELL&&q.z<=box[3]+CELL),out=[];
 for(let i=0;i<queue.length;i++){const q=queue[i];for(const [a,b] of [[-.5,0],[.5,0],[0,-.5],[0,.5]]){
  const k=key(q.x+a,q.z+b),cell=eligible.get(k);if(!cell)continue;eligible.delete(k);queue.push(cell);out.push(cell);
 }}
 return {cells:out,steep,blocked,unconnected:eligible.size};
}
// MAYOR-197: a documented steep pedestrian approach, not a new road or terrain ramp.
// Italia.it confirms the steep climb; reference photos show a stone finish. The route
// comes from Lazio free space and the OSM passage. Width and finish remain interpretive.
export function planBridgeApproachFinish(data,walks,heightAt,baseCells){
 const footprintCrosses=realmPavingFootprintIndex(data.volumes,walks?.passages);
 const none={cells:[],existing:[],steep:0,blocked:0,unconnected:0,lengthM:0};
 const head=walks?.hubs?.findIndex(h=>h.name==='Bridge head')??-1,gate=walks?.hubs?.findIndex(h=>h.name==='Porta Santa Maria')??-1;
 const passage=walks?.passages?.find(p=>p.name==='Porta Santa Maria');
 if(head<0||gate<0||head===gate||!passage?.axis?.length||!Number.isFinite(passage.width_m)||passage.width_m<=0)return none;
 const route=walks.routes?.find(r=>!r.deck&&((r.a===head&&r.b===gate)||(r.a===gate&&r.b===head)));
 if(!route?.points?.length||!Number.isFinite(route.length)||route.length<=0||route.length>80)return none;
 const points=(route.a===head?route.points:[...route.points].reverse()).map(p=>p.slice(0,3));
 const entry=passage.axis[0];
 if(points.length<2||!points.every(p=>p.length===3&&p.every(Number.isFinite)&&p[2]>0)||!entry||entry.length<2||!entry.slice(0,2).every(Number.isFinite))return none;
 if(Math.hypot(points.at(-1)[0]-entry[0],points.at(-1)[1]-entry[1])>4)return none;
 points.push([entry[0],entry[1],Math.min(1.6,passage.width_m/2+.25)]);
 const segments=points.slice(1).map((b,i)=>({a:points[i],b,w:Math.max(.25,Math.min(1.45,Math.min(points[i][2],b[2])-.25))})).filter(s=>Math.hypot(s.a[0]-s.b[0],s.a[1]-s.b[1])>.01&&Number.isFinite(s.w));
 if(!segments.length)return none;
 const near=(x,z)=>segments.some(s=>dist(x,z,s.a,s.b)<=s.w);
 const key=(x,z)=>x+','+z,seen=new Set(baseCells.map(q=>key(q.x,q.z))),eligible=new Map();
 const existing=baseCells.filter(q=>q.kind==='lane'&&q.finish==='stone'&&near(q.x+CELL/2,q.z+CELL/2)).map(q=>key(q.x,q.z));
 const solid=realmSolidIndex(data.volumes||[]),xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
 const bounds=[Math.min(...xs)-1.5,Math.min(...zs)-1.5,Math.max(...xs)+1.5,Math.max(...zs)+1.5],barriers=[];
 for(const line of [...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])])for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i];if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
  if(Math.max(a[0],b[0])<bounds[0]-1||Math.min(a[0],b[0])>bounds[2]+1||Math.max(a[1],b[1])<bounds[1]-1||Math.min(a[1],b[1])>bounds[3]+1)continue;
  barriers.push([a,b]);
 }
 let steep=0,blocked=0;
 for(let ix=Math.floor(bounds[0]/CELL);ix<=Math.ceil(bounds[2]/CELL);ix++)for(let iz=Math.floor(bounds[1]/CELL);iz<=Math.ceil(bounds[3]/CELL);iz++){
  const x=ix*CELL,z=iz*CELL,k=key(x,z);
  if(seen.has(k)||!inArea(x+CELL/2,z+CELL/2))continue;
  const probes=[];for(const a of [0,.5,1])for(const b of [0,.5,1])probes.push([x+a*CELL,z+b*CELL]);
  if(!probes.every(p=>near(...p)))continue;
  if(probes.some(p=>solid(...p))||footprintCrosses(x,z)||barriers.some(([a,b])=>dist(x+CELL/2,z+CELL/2,a,b)<.51)){blocked++;continue;}
  const h=probes.map(p=>heightAt(...p));
  // A draped finish can follow a steeper existing surface without asserting that
  // it is a measured walkable grade. Never alter source height or allow cliff-wide fill.
  if(h.some(y=>!Number.isFinite(y))||Math.max(...h)-Math.min(...h)>.85){steep++;continue;}
  eligible.set(k,{x,z,kind:'lane',finish:'stone',heights:h.map(y=>y+LIFT),approachFinish:true,approachAdded:true});
 }
 const existingKeys=new Set(existing),queue=baseCells.filter(q=>existingKeys.has(key(q.x,q.z))),out=[];
 for(let i=0;i<queue.length;i++){const q=queue[i];for(const [a,b] of [[-.5,0],[.5,0],[0,-.5],[0,.5]]){
  const k=key(q.x+a,q.z+b),cell=eligible.get(k);if(!cell)continue;eligible.delete(k);queue.push(cell);out.push(cell);
 }}
 return {cells:out,existing,steep,blocked,unconnected:eligible.size,lengthM:route.length};
}

// MAYOR-299: omit interpretive paving where a source retaining wall is
// demonstrably above the walking surface. Preserve route centres and the gate.
// The 0.30m evidence margin and route protection widths are design safeguards,
// not surveyed wall heights or real sidewalk widths.
export function raisedRetainingPavingIndex(data,walks,heightAt){
 const walls=new Map(),routes=new Map(),key=(x,z)=>x+','+z;
 const add=(map,a,b,pad,item)=>{for(let x=Math.floor((Math.min(a[0],b[0])-pad)/8);x<=Math.floor((Math.max(a[0],b[0])+pad)/8);x++)for(let z=Math.floor((Math.min(a[1],b[1])-pad)/8);z<=Math.floor((Math.max(a[1],b[1])+pad)/8);z++){const k=key(x,z);if(!map.has(k))map.set(k,[]);map.get(k).push(item);}};
 const finite=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
 for(const line of data.retaining_walls||[])for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i];if(!finite(a)||!finite(b)||!Number.isFinite(a[2])||!Number.isFinite(b[2]))continue;
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.05||len>60)continue;
  add(walls,a,b,0,[a,b]);
 }
 const head=walks?.hubs?.findIndex(h=>h.name==='Bridge head')??-1,gate=walks?.hubs?.findIndex(h=>h.name==='Porta Santa Maria')??-1,seen=new Set();
 const protect=(a,b,r)=>{if(!finite(a)||!finite(b))return;const u=a.slice(0,2).join(','),v=b.slice(0,2).join(','),k=(u<v?u+'|'+v:v+'|'+u)+'|'+r;if(seen.has(k))return;seen.add(k);add(routes,a,b,r,[a,b,r]);};
 for(const r of walks?.routes||[]){if(r.deck)continue;const approach=head>=0&&gate>=0&&((r.a===head&&r.b===gate)||(r.a===gate&&r.b===head));for(let i=1;i<r.points.length;i++)protect(r.points[i-1],r.points[i],approach?3:.48);}
 for(const g of walks?.passages||[])if(g.name==='Porta Santa Maria')for(let i=1;i<(g.axis||[]).length;i++)protect(g.axis[i-1],g.axis[i],3);
 return (x,z,size=CELL)=>{
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(size)||size<=0||size>CELL)return false;
  const cx=x+size/2,cz=z+size/2;
  if((routes.get(key(Math.floor(cx/8),Math.floor(cz/8)))||[]).some(([a,b,r])=>dist(cx,cz,a,b)<=r))return false;
  const eps=1e-8;
  for(let i=Math.floor(x/8);i<=Math.floor((x+size)/8);i++)for(let j=Math.floor(z/8);j<=Math.floor((z+size)/8);j++)for(const [a,b] of walls.get(key(i,j))||[]){
   let lo=0,hi=1;
   for(let k=0;k<2;k++){const min=(k?z:x)+eps,max=(k?z:x)+size-eps,v=b[k]-a[k];if(Math.abs(v)<eps){if(a[k]<min||a[k]>max){lo=1;hi=0;break;}continue;}const p=(min-a[k])/v,q=(max-a[k])/v;lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));}
   if(hi-lo<1e-6)continue;
   if([lo,(lo+hi)/2,hi].every(t=>{const xx=a[0]+(b[0]-a[0])*t,zz=a[1]+(b[1]-a[1])*t,crest=a[2]+(b[2]-a[2])*t,y=heightAt(xx,zz);return Number.isFinite(y)&&crest-y>.30;}))return true;
  }
  return false;
 };
}

export function planPublicPaving(data,walks,heightAt){
 const raisedWall=raisedRetainingPavingIndex(data,walks,heightAt);
 const footprintCrosses=realmPavingFootprintIndex(data.volumes,walks?.passages);
 const cells=new Map(),gravelCells=new Set(),solid=realmPavingSolidIndex(data.volumes,walks?.passages),originalSolid=realmSolidIndex(data.volumes),key=(i,j)=>i+','+j;
 const add=(i,j,kind)=>{const x=(i+.5)*CELL,z=(j+.5)*CELL;if(!inArea(x,z))return;const k=key(i,j);if(!cells.has(k)||kind==='square')cells.set(k,kind);};
 const unique=new Set();
 for(const r of walks?.routes||[]){if(r.deck)continue;for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i];const aa=a.slice(0,2).join(','),bb=b.slice(0,2).join(','),id=aa<bb?aa+'|'+bb:bb+'|'+aa;
  if(unique.has(id)||![a[0],a[1],a[2],b[0],b[1],b[2]].every(Number.isFinite))continue;unique.add(id);
  // Never claim a measured street width: this is a conservative visible walking-surface band.
  const w=Math.max(.25,Math.min(1.45,Math.min(a[2],b[2])-.25));
  if(Math.max(a[0],b[0])<AREA[0]-w||Math.min(a[0],b[0])>AREA[2]+w||Math.max(a[1],b[1])<AREA[1]-w||Math.min(a[1],b[1])>AREA[3]+w)continue;
  for(let ix=Math.floor((Math.min(a[0],b[0])-w)/CELL);ix<=Math.floor((Math.max(a[0],b[0])+w)/CELL);ix++)for(let iz=Math.floor((Math.min(a[1],b[1])-w)/CELL);iz<=Math.floor((Math.max(a[1],b[1])+w)/CELL);iz++)if(dist((ix+.5)*CELL,(iz+.5)*CELL,a,b)<=w)add(ix,iz,'lane');
 }}
 const [dx,dz]=walks?.osm_offset||[0,0];let squareSources=0;
 for(const p of data.paths){if(!/^Piazza\b/i.test(p.name||'')||p.points.length<4)continue;
  const r=p.points.map(q=>[q[0]+dx,q[1]+dz]);if(Math.hypot(r[0][0]-r.at(-1)[0],r[0][1]-r.at(-1)[1])>.15)continue;squareSources++;
  const xx=r.map(q=>q[0]),zz=r.map(q=>q[1]);for(let ix=Math.floor(Math.min(...xx)/CELL);ix<=Math.floor(Math.max(...xx)/CELL);ix++)for(let iz=Math.floor(Math.min(...zz)/CELL);iz<=Math.floor(Math.max(...zz)/CELL);iz++)if(inside((ix+.5)*CELL,(iz+.5)*CELL,r)){add(ix,iz,'square');if(p.id==='way/161289959')gravelCells.add(key(ix,iz));}
 }
 const output=[];let rejected=0;
 // MAYOR-150: a second, conservative finish band where mapped named streets
 // and the surveyed-free route surface agree. Do not alter paths or square extents.
 // Only one cell beyond the original accepted surface; no recursive flood fill.
 const namedStreetSegments=[];
 for(const p of data.paths){
  if(!/^Via\s/i.test(p.name||'')||!['service','pedestrian','footway','path','residential'].includes(p.kind))continue;
  for(let i=1;i<p.points.length;i++){
   const a=p.points[i-1],b=p.points[i];
   if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
   namedStreetSegments.push({id:p.id,a:[a[0]+dx,a[1]+dz],b:[b[0]+dx,b[1]+dz]});
  }
 }
 for(const [k,kind] of cells){const [i,j]=k.split(',').map(Number),x=i*CELL,z=j*CELL;
  const probes=[];for(const u of [0,.5,1])for(const v of [0,.5,1])probes.push([x+u*CELL,z+v*CELL]);
  if(probes.some(p=>solid(...p))||footprintCrosses(x,z)){rejected++;continue;}
  if(raisedWall(x,z)){rejected++;continue;}
  const h=probes.map(p=>heightAt(...p));if(h.some(y=>!Number.isFinite(y))||Math.max(...h)-Math.min(...h)>.48){rejected++;continue;}
  // Split into four sub-quads so the finish follows the rendered terrain.
  output.push({x,z,kind,finish:gravelCells.has(k)?'san-donato-gravel':'stone',heights:h.map(y=>y+LIFT),...(probes.some(p=>originalSolid(...p))?{gatePassage:true}:{})});
 }
 const extensionSeen=new Set(output.map(q=>key(Math.round(q.x/CELL),Math.round(q.z/CELL))));
 const baseLanes=output.filter(q=>q.kind==='lane'),extension=[];
 for(const q of baseLanes){
  const i=Math.round(q.x/CELL),j=Math.round(q.z/CELL);
  for(const [di,dj] of [[-1,0],[1,0],[0,-1],[0,1]]){
   const ix=i+di,iz=j+dj,k=key(ix,iz),x=ix*CELL,z=iz*CELL;
   // Never reclassify a rejected original cell or extend the gravel plaza.
   if(extensionSeen.has(k)||cells.has(k)||!inArea(x+CELL/2,z+CELL/2))continue;
   const source=namedStreetSegments.find(s=>dist(x+CELL/2,z+CELL/2,s.a,s.b)<=2.0);
   if(!source)continue;
   const probes=[];for(const u of [0,.5,1])for(const v of [0,.5,1])probes.push([x+u*CELL,z+v*CELL]);
   if(probes.some(p=>originalSolid(...p))||footprintCrosses(x,z))continue;
   if(raisedWall(x,z))continue;
   const h=probes.map(p=>heightAt(...p));if(h.some(y=>!Number.isFinite(y))||Math.max(...h)-Math.min(...h)>.30)continue;
   extensionSeen.add(k);extension.push({x,z,kind:'lane',finish:'stone',heights:h.map(y=>y+LIFT),extensionSourceId:source.id});
  }
 }
 output.push(...extension);
 const reserved=new Set([...cells.keys()].map(k=>k.split(',').map(n=>Number(n)*CELL).join(',')));
 const localLanes=planLocalLaneCoverage(data,walks,heightAt,output,reserved);
 output.push(...localLanes);
 const gateCoverage=planGateSurfaceCoverage(data,walks,heightAt,output);output.push(...gateCoverage.cells);
 const approach=planBridgeApproachFinish(data,walks,heightAt,output);const approachKeys=new Set(approach.existing);for(const q of output)if(approachKeys.has(q.x+','+q.z))q.approachFinish=true;output.push(...approach.cells);
 return {approachAddedCells:approach.cells.length,approachFinishCells:approach.existing.length+approach.cells.length,approachSteep:approach.steep,approachBlocked:approach.blocked,approachUnconnected:approach.unconnected,approachLengthM:approach.lengthM,gateSurfaceAddedCells:gateCoverage.cells.length,gateSurfaceSteep:gateCoverage.steep,gateSurfaceBlocked:gateCoverage.blocked,gateSurfaceUnconnected:gateCoverage.unconnected,cells:output,rejected,squareSources,localLaneCells:localLanes.length,localLaneSources:[...new Set(localLanes.map(q=>q.localLaneSourceId))].sort(),sourceSegments:unique.size,streetExtensionCells:extension.length,streetExtensionSources:[...new Set(extension.map(q=>q.extensionSourceId))].sort(),gatePassageCells:output.filter(q=>q.gatePassage).length,cellSize:CELL,lift:LIFT,interpretive:true};
}

// MAYOR-368: bounded eastern OSM path surface study. Width/finish interpretive; not an access claim.
// MAYOR-382: exact source-band broad phase; retain the full-grid test oracle.
function* sourceBandGrid(bounds,segments,radius,fullGridOracle=false){
 const [minX,minZ,maxX,maxZ]=bounds,nx=Math.ceil((maxX-minX)*2),nz=Math.ceil((maxZ-minZ)*2);
 if(fullGridOracle){for(let ix=0;ix<nx;ix++)for(let iz=0;iz<nz;iz++)yield [minX+ix*.5,minZ+iz*.5];return;}
 const cells=new Set();
 for(const {a,b} of segments){
  const x0=Math.max(0,Math.floor((Math.min(a[0],b[0])-radius-.25-minX)*2));
  const x1=Math.min(nx-1,Math.ceil((Math.max(a[0],b[0])+radius-.25-minX)*2));
  const z0=Math.max(0,Math.floor((Math.min(a[1],b[1])-radius-.25-minZ)*2));
  const z1=Math.min(nz-1,Math.ceil((Math.max(a[1],b[1])+radius-.25-minZ)*2));
  for(let ix=x0;ix<=x1;ix++)for(let iz=z0;iz<=z1;iz++)cells.add(ix*nz+iz);
 }
 // Preserve the original x-major,z-minor order, including source tie resolution.
 for(const k of [...cells].sort((a,b)=>a-b))yield [minX+Math.floor(k/nz)*.5,minZ+(k%nz)*.5];
}
export function planEasternGardenPath(data,walks,heightAt,baseCells,study=null,fullGridOracle=false){
 const ids=new Set(study?.ids||['way/343173741','way/343173745']),offset=walks?.osm_offset;
 const bounds=study?.bounds||[141,-88,166,-44], [minX,minZ,maxX,maxZ]=bounds;
 const kinds=study?.kinds||['path'], radius=study?.radius??.55;
 const none={cells:[],sources:[],blocked:0,steep:0,isolated:0,components:0,connectedToPaving:0};
 if(!Array.isArray(offset)||offset.length!==2||!offset.every(Number.isFinite)||!Array.isArray(data?.paths)||!Array.isArray(data?.volumes)||!Array.isArray(baseCells)||!Array.isArray(data.trees_measured)||typeof heightAt!=='function')return none;
 const [dx,dz]=offset,segments=[],barriers=[],roots=[...data.trees_measured,...(study?(data.trees_scattered||[]):[])].filter(t=>t[0]>=(study?minX-2:140)&&t[0]<=(study?maxX+2:167)&&t[1]>=(study?minZ-2:-89)&&t[1]<=(study?maxZ+2:-43));
 for(const p of data.paths)if(ids.has(p.id)&&kinds.includes(p.kind)&&Array.isArray(p.points))for(let i=1;i<p.points.length;i++){const a=p.points[i-1],b=p.points[i];if([a?.[0],a?.[1],b?.[0],b?.[1]].every(Number.isFinite)&&Math.hypot(a[0]-b[0],a[1]-b[1])>.05)segments.push({id:p.id,a:[a[0]+dx,a[1]+dz],b:[b[0]+dx,b[1]+dz]});}
 if(!segments.length)return none;
 for(const l of [...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])])for(let i=1;i<l.length;i++){const a=l[i-1],b=l[i];if([a?.[0],a?.[1],b?.[0],b?.[1]].every(Number.isFinite)&&Math.max(a[0],b[0])>=(study?minX-2:140)&&Math.min(a[0],b[0])<=(study?maxX+2:170)&&Math.max(a[1],b[1])>=(study?minZ-2:-90)&&Math.min(a[1],b[1])<=(study?maxZ+2:-40))barriers.push([a,b]);}
 const solid=realmSolidIndex(data.volumes),crosses=realmPavingFootprintIndex(data.volumes),key=(x,z)=>`${x},${z}`,occupied=new Set(baseCells.map(q=>key(q.x,q.z))),eligible=new Map();
 let blocked=0,steep=0,isolated=0,components=0,connectedToPaving=0;
 for(const [x,z] of sourceBandGrid(bounds,segments,radius,fullGridOracle)){
  const k=key(x,z);if(occupied.has(k))continue;
  const cx=x+.25,cz=z+.25,src=segments.find(s=>dist(cx,cz,s.a,s.b)<=radius);
  if(!src)continue;
  const probes=[];for(const u of [0,.25,.5])for(const v of [0,.25,.5])probes.push([x+u,z+v]);
  if(!probes.every(p=>segments.some(s=>dist(...p,s.a,s.b)<=radius+.30)))continue;
  if(probes.some(p=>solid(...p))||crosses(x,z)||barriers.some(([a,b])=>dist(cx,cz,a,b)<(study?.strict?.85:.55))||roots.some(t=>Math.hypot(cx-t[0],cz-t[1])<(study?.strict?1.35:1))){blocked++;continue;}
  const h=probes.map(p=>heightAt(...p));if(!h.every(Number.isFinite)||Math.max(...h)-Math.min(...h)>.45){steep++;continue;}
  eligible.set(k,{x,z,heights:h.map(y=>y+.028),sourceId:src.id});
 }
 const out=[],neighbors=[[-.5,0],[.5,0],[0,-.5],[0,.5]];
 // Keep only continuous source-supported visual components; never fill an unsafe gap or
 // mark them walkable. They may be disconnected from the validated pedestrian network.
 while(eligible.size){const [first,start]=eligible.entries().next().value;eligible.delete(first);const part=[start];let joins=false;
  for(let i=0;i<part.length;i++){const q=part[i];for(const [a,b] of neighbors){const k=key(q.x+a,q.z+b);if(occupied.has(k))joins=true;const c=eligible.get(k);if(c){eligible.delete(k);part.push(c);}}}
  const xs=part.map(c=>c.x),zs=part.map(c=>c.z),span=Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs));
  if(part.length<8||span<2){isolated+=part.length;continue;}
  components++;if(joins)connectedToPaving++;out.push(...(study?.tagComponents?part.map(q=>({...q,component:components,joinsPaving:joins})):part));
 }
 return {cells:out,sources:[...new Set(out.map(q=>q.sourceId))].sort(),blocked,steep,isolated,components,connectedToPaving};
}

// MAYOR-369: additional mapped east approach; only a narrow visual surface study.
// OSM does not establish width, finish, public access, or actual usable grade.
export function planEasternServicePath(data,walks,heightAt,baseCells,fullGridOracle=false){
 return planEasternGardenPath(data,walks,heightAt,baseCells,{ids:['way/93093021','way/993655126'],kinds:['service','path'],bounds:[105,-78,151,-20],radius:.8,strict:true},fullGridOracle);
}

// MAYOR-381: mapped local service surfaces in four independent districts.
 // Source: existing OSM service centerlines in the DBGT-aligned source snapshot.
 // The band, finish and component connectivity are interpretive; this is not a
 // new navigation graph, verified public access, surveyed width or paving survey.
 const DISTRICT_SERVICE_BASE_STUDIES=Object.freeze([
  {id:'southwest',ids:['way/219535966','way/219535967'],bounds:[-62,2,10,52]},
  {id:'northwest',ids:['way/219535965','way/464102237','way/507761529'],bounds:[-63,-32,-43,3]},
  {id:'centre',ids:['way/219535964','way/1091970530','way/1091970529','way/464102245'],bounds:[-7,-10,57,36]},
  {id:'northeast',ids:['way/464102250','way/464102251','way/219535972','way/1092128027'],bounds:[50,-66,115,-24]}
 ].map(o=>Object.freeze({...o,ids:Object.freeze(o.ids),bounds:Object.freeze(o.bounds)})));
 // MAYOR-390: additional existing OSM service ways, evaluated after the complete baseline.
 const DISTRICT_SERVICE_EXTENSIONS=Object.freeze([
  {id:'southwest',ids:['way/219535976','way/464108090'],bounds:[-76,2,24,52]},
  {id:'northwest',ids:['way/343173742','way/464102239','way/464102238'],bounds:[-66,-32,-20,8]},
  {id:'centre',ids:['way/693822533','way/343173743'],bounds:[-22,-47,57,36]},
  {id:'northeast',ids:['way/59997269'],bounds:[10,-48,115,8]}
 ].map(o=>Object.freeze({...o,ids:Object.freeze(o.ids),bounds:Object.freeze(o.bounds)})));
 // MAYOR-412: recover two previously omitted mapped west approach ways only after
 // all released cells are reserved; source centreline and interpretive width unchanged.
 const WEST_RECOVERY_STUDIES=Object.freeze([
  {id:'southwest',ids:['way/464102252'],bounds:[-95,20,-60,42]},
  {id:'northwest',ids:['way/1009889859'],bounds:[-95,-3,-49,22]}
 ].map(o=>Object.freeze({...o,ids:Object.freeze(o.ids),bounds:Object.freeze(o.bounds)})));
 export const DISTRICT_SERVICE_STUDIES=Object.freeze(DISTRICT_SERVICE_BASE_STUDIES.map(d=>{
  const e=DISTRICT_SERVICE_EXTENSIONS.find(q=>q.id===d.id);
  const w=WEST_RECOVERY_STUDIES.find(q=>q.id===d.id);
  const bounds=w?[Math.min(d.bounds[0],e.bounds[0],w.bounds[0]),Math.min(d.bounds[1],e.bounds[1],w.bounds[1]),Math.max(d.bounds[2],e.bounds[2],w.bounds[2]),Math.max(d.bounds[3],e.bounds[3],w.bounds[3])]:[Math.min(d.bounds[0],e.bounds[0]),Math.min(d.bounds[1],e.bounds[1]),Math.max(d.bounds[2],e.bounds[2]),Math.max(d.bounds[3],e.bounds[3])];
  return Object.freeze({...d,ids:Object.freeze([...d.ids,...e.ids,...(w?.ids||[])]),bounds:Object.freeze(bounds)});
 }));
 export function planDistrictServiceSurfaces(data,walks,heightAt,baseCells,fullGridOracle=false,includeExtension=true,includeWestRecovery=true){
  const out={cells:[],sources:[],districts:[],components:0,connectedToPaving:0,blocked:0,steep:0,isolated:0,extraCells:0,westRecoveryCells:0};
  if(!Array.isArray(baseCells))return out;
  const used=baseCells.slice();
  for(const district of DISTRICT_SERVICE_BASE_STUDIES){
   const plan=planEasternGardenPath(data,walks,heightAt,used,{...district,radius:.8,kinds:['service'],strict:true,tagComponents:true},fullGridOracle);
   const cells=plan.cells.map(q=>({...q,district:district.id}));
   out.cells.push(...cells);used.push(...cells);
   out.districts.push({id:district.id,cells:cells.length,areaM2:cells.length*.25,extraCells:0,westRecoveryCells:0,sources:plan.sources,components:plan.components,connectedToPaving:plan.connectedToPaving,blocked:plan.blocked,steep:plan.steep,isolated:plan.isolated});
   for(const k of ['components','connectedToPaving','blocked','steep','isolated'])out[k]+=plan[k];
  }
  if(includeExtension)for(const district of DISTRICT_SERVICE_EXTENSIONS){
   const record=out.districts.find(q=>q.id===district.id);
   const plan=planEasternGardenPath(data,walks,heightAt,used,{...district,radius:.8,kinds:['service'],strict:true,tagComponents:true},fullGridOracle);
   const cells=plan.cells.map(q=>({...q,district:district.id,component:q.component+record.components,sourceExtension:true}));
   // Preserve every previously accepted cell and apply all original exclusion gates.
   out.cells.push(...cells);used.push(...cells);
   record.cells+=cells.length;record.areaM2=record.cells*.25;record.extraCells=cells.length;
   record.sources=[...new Set([...record.sources,...plan.sources])].sort();out.extraCells+=cells.length;
   for(const k of ['components','connectedToPaving','blocked','steep','isolated']){record[k]+=plan[k];out[k]+=plan[k];}
  }
  if(includeExtension&&includeWestRecovery)for(const district of WEST_RECOVERY_STUDIES){
   const record=out.districts.find(q=>q.id===district.id);
   const plan=planEasternGardenPath(data,walks,heightAt,used,{...district,radius:.8,kinds:['service'],strict:true,tagComponents:true},fullGridOracle);
   const cells=plan.cells.map(q=>({...q,district:district.id,component:q.component+record.components,sourceExtension:true,westRecovery:true}));
   out.cells.push(...cells);used.push(...cells);
   record.cells+=cells.length;record.areaM2=record.cells*.25;record.extraCells+=cells.length;record.westRecoveryCells=cells.length;
   record.sources=[...new Set([...record.sources,...plan.sources])].sort();out.extraCells+=cells.length;out.westRecoveryCells+=cells.length;
   for(const k of ['components','connectedToPaving','blocked','steep','isolated']){record[k]+=plan[k];out[k]+=plan[k];}
  }
  out.sources=[...new Set(out.cells.map(q=>q.sourceId))].sort();
  return out;
 }
 
export function planVenuePlaques(data,doors,windows,walks,heightAt){
 const solid=realmSolidIndex(data.volumes),used=new Set(),out=[],[dx,dz]=walks?.osm_offset||[0,0];
 const names=new Set();
 for(const p of data.places){if(!p.name||!/^(restaurant|cafe|bar|wine|deli|fast_food|shop|perfumery|guest_house|museum|events_venue)$/.test(p.kind))continue;
  const key=p.name.toLocaleLowerCase();if(names.has(key))continue;
  const px=p.x+dx,pz=p.z+dz;if(!inArea(px,pz))continue;
  const candidates=doors.map((d,i)=>({d,i,dist:Math.hypot(d.x-px,d.z-pz)})).filter(o=>!used.has(o.i)&&o.dist<=7).sort((a,b)=>a.dist-b.dist);
  for(const {d,i,dist:distance} of candidates){
   const sx=Math.sin(d.yaw),sz=Math.cos(d.yaw),tx=sz,tz=-sx;
   const ground=heightAt(d.x+sx*.8,d.z+sz*.8);if(!Number.isFinite(ground)||Math.abs(ground-d.y)>1.1||solid(d.x+sx*.8,d.z+sz*.8))continue;
   let found=null;
   for(const side of [-1,1]){
    const x=d.x+tx*side*1.04,z=d.z+tz*side*1.04,y=d.y+1.78,w=.65,h=.36;
    // Board must be on actual wall for its full width and face open air.
    if(![-.3,0,.3].every(k=>solid(x+tx*k-sx*.12,z+tz*k-sz*.12)&&!solid(x+tx*k+sx*.12,z+tz*k+sz*.12)))continue;
    const clashes=[...windows,...doors.filter((_,j)=>j!==i)].some(o=>Math.hypot(o.x-x,o.z-z)<(o.w||1.12)/2+w/2+.15&&y+h/2>o.y-.1&&y-h/2<o.y+(o.h||2.2)+.2);
    if(clashes||out.some(o=>Math.hypot(o.x-x,o.z-z)<.85))continue;
    found={name:p.name,kind:p.kind,sourceId:p.id,x:x+sx*.065,z:z+sz*.065,y,yaw:d.yaw,w,h,offsetM:distance,interpretive:true};break;
   }
   if(found){out.push(found);used.add(i);names.add(key);break;}
  }
 }
 return out;
}
// MAYOR-154: source-linked, interpretive perpendicular venue signs.
// Reuse only accepted plaque anchors. The full projected envelope must be
// clear of solid footprints, aperture envelopes, and the pedestrian headroom.
export function planVenueBladeSigns(data,plaques,doors,windows,heightAt){
 const solid=realmSolidIndex(data.volumes),out=[];
 for(const p of plaques){
  if(!['restaurant','cafe','bar','wine','deli','fast_food','shop','perfumery'].includes(p.kind))continue;
  if(!data.places.some(q=>q.id===p.sourceId&&q.name===p.name))continue;
  const nx=Math.sin(p.yaw),nz=Math.cos(p.yaw),tx=nz,tz=-nx,y=p.y+1.12;
  const at=(s,t)=>[p.x+nx*s+tx*t,p.z+nz*s+tz*t];
  const support=data.volumes.find(v=>[-.09,0,.09].every(t=>inside(...at(-.20,t),v.ring)));
  if(!support||String(support.id).endsWith('6750-253')||!Number.isFinite(support.eave_y)||y+.35>support.eave_y-.1)continue;
  const probes=[.08,.24,.46,.68,.82].flatMap(s=>[-.11,0,.11].map(t=>at(s,t)));
  if(probes.some(q=>solid(...q)||!Number.isFinite(heightAt(...q))||y-.23-heightAt(...q)<2.5))continue;
  if([...doors,...windows].some(o=>Number.isFinite(o.y)&&Math.hypot(o.x-p.x,o.z-p.z)<(o.w||1.12)/2+.37&&o.y-.12<y+.35&&o.y+(o.h||2.2)+.12>y-.23))continue;
  if(out.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<1.4))continue;
  out.push({...p,y,volumeId:support.id,projectionM:.82,headroomMinM:Math.min(...probes.map(q=>y-.23-heightAt(...q))),interpretive:true});
 }
 return out;
}
// A world-continuous low-frequency variation for the sourced gravel square;
// not a copy of a photograph or an alteration of the surveyed surface.
export function sanDonatoGravelTone(x,z){
 // Coherent, non-periodic mottling over metres, visible even in wide views.
 const hash=(i,j)=>{const v=Math.sin(i*127.1+j*311.7)*43758.5453;return v-Math.floor(v);};
 const noise=(u,v)=>{const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,s=a*a*(3-2*a),t=b*b*(3-2*b);return (hash(i,j)*(1-s)+hash(i+1,j)*s)*(1-t)+(hash(i,j+1)*(1-s)+hash(i+1,j+1)*s)*t;};
 // Broad compacted/drier patches stay visible when fine grains mipmap away.
 // Coordinates are continuous across the mapped gravel cells, with no added
 // paving, inferred path, new geometry, or claim of measured wear.
 const broad=noise(x*.18+11,z*.18-7),medium=noise(x*.58-4,z*.58+2);
 return .57+.32*broad+.10*medium+.04*noise(x*1.43+8,z*1.43-5);
}
// Independent world-scale mottling and original relief: no new surface geometry.
// Interpretive tile scale; physical road and square geometry stay unchanged.
export function streetFinishUvScale(finish){return finish==='stone'?1/1.35:1/2;}
export function streetStoneTone(x,z){return .93+.045*Math.sin(x*.23+z*.37)+.025*Math.cos(z*.71-x*.49);}
function seeded(seed){let s=seed>>>0;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
// MAYOR-164: a periodic hand-laid stone study. No copied source pixels or
// real stone measurements. Each row fills exactly 512 px; duplicate the edge
// block at +/-512 so the texture remains seamless on repeat.
export function streetPavingBlocks(){
 const rows=[[64,64,128,64,64,128],[96,64,96,64,96,96],[128,64,64,128,64,64],[64,96,96,64,96,96],[96,96,64,96,96,64],[64,128,64,64,128,64],[96,64,96,96,64,96],[128,64,128,64,64,64]];
 const out=[];for(let row=0;row<rows.length;row++){let x=row%2?32:0;for(let col=0;col<rows[row].length;col++){const w=rows[row][col];out.push({x,y:row*64,w,h:64,row,col});x+=w;}}
 return out;
}
// MAYOR-439: smooth only coincident rendered vertices of the same finish;
// preserve steep grade breaks, all triangle winding, and source heights.
export function realmSurfaceNormals(positions,groups=[{start:0,count:positions.length/3}],crease=Math.cos(Math.PI*35/180)){
 const out=new Float32Array(positions.length);
 for(const {start,count} of groups){
  const faces=[],vertices=new Map(),keys=[];
  for(let v=start;v<start+count;v+=3){
   const i=v*3,ax=positions[i+3]-positions[i],ay=positions[i+4]-positions[i+1],az=positions[i+5]-positions[i+2],bx=positions[i+6]-positions[i],by=positions[i+7]-positions[i+1],bz=positions[i+8]-positions[i+2];
   const cross=[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx],len=Math.hypot(...cross),unit=len?cross.map(x=>x/len):[0,1,0];
   const face={cross,unit,len};faces.push(face);
   for(let j=0;j<3;j++){
    const k=(v+j)*3,key=positions[k]+','+positions[k+1]+','+positions[k+2];
    keys.push(key);if(!vertices.has(key))vertices.set(key,[]);vertices.get(key).push(face);
   }
  }
  for(let v=start;v<start+count;v++){
   const face=faces[Math.floor((v-start)/3)],sum=[0,0,0];
   for(const other of vertices.get(keys[v-start])){
    if(!other.len||face.unit.reduce((n,x,j)=>n+x*other.unit[j],0)<crease)continue;
    for(let j=0;j<3;j++)sum[j]+=other.cross[j];
   }
   const len=Math.hypot(...sum);out.set(len?sum.map(x=>x/len):face.unit,v*3);
  }
 }
 return out;
}
// Every procedural gravel mark is periodic, including fine grains.
export function wrappedGravelMarks(x,y,w,h,draw,size=512){
 for(const dx of [-size,0,size])for(const dy of [-size,0,size]){
  const a=x+dx,b=y+dy;
  if(a<size&&a+w>0&&b<size&&b+h>0)draw(a,b,w,h);
 }
}

function pavingTexture(THREE){
 if(typeof document==='undefined')return null;
 const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d'),r=seeded(139);
 g.fillStyle='#81786b';g.fillRect(0,0,512,512);
 for(const {x,y,w,h} of streetPavingBlocks()){
  const v=125+Math.floor(r()*37),j=1.5+r()*2,k=1.5+r()*2;
  // Generate the irregular polygon and surface marks once, then repeat the
  // exact same tile on the wrapped edge, never new random marks.
  const marks=Array.from({length:Math.round(w/4)},()=>({x:5+r()*(w-12),y:5+r()*52,w:2+r()*4,h:1+r()*3,dark:r()<.5}));
  for(const shift of [-512,0,512]){
   const a=x+shift;if(a+w<0||a>=512)continue;
   g.beginPath();g.moveTo(a+j,y+2);g.lineTo(a+w-2,y+k);g.lineTo(a+w-k,y+h-2);g.lineTo(a+2,y+h-j);g.closePath();
   g.fillStyle='rgb('+v+','+(v-8)+','+(v-17)+')';g.fill();
   g.save();g.clip();g.strokeStyle='rgba(245,224,194,.23)';g.lineWidth=2;g.stroke();
   for(const m of marks){g.fillStyle=m.dark?'rgba(40,32,25,.16)':'rgba(234,217,194,.15)';g.fillRect(a+m.x,y+m.y,m.w,m.h);}g.restore();
  }
 }
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
/* Piazza San Donato is reported as compact earth and fine gravel, not a
 * continuous cobbled plaza: https://www.borgando.it/lazio/civita-bagnoregio/
 * Supplemental photo: Sailko, 2020-06-20, CC BY 3.0,
 * https://commons.wikimedia.org/wiki/File:Civita_di_bagnoregio,_piazza_san_donato.jpg
 * Original procedural finish, not copied image pixels or a measured material survey. */
function gravelTexture(THREE){
 if(typeof document==='undefined')return null;
 const c=document.createElement('canvas');c.width=c.height=512;
 const g=c.getContext('2d'),r=seeded(144);g.fillStyle='#ac9980';g.fillRect(0,0,512,512);
 // Original aggregate, larger than the previous subpixel-only finish.
 // Wrapped scatter keeps the 2m tile seam continuous.
 for(let i=0;i<320;i++){
  const x=r()*512,y=r()*512,w=3+r()*10,h=2+r()*6,v=90+Math.floor(r()*68);
  g.fillStyle='rgba('+v+','+(v-11)+','+(v-24)+',.38)';
  wrappedGravelMarks(x,y,w,h,(...a)=>g.fillRect(...a));
 }
 for(let i=0;i<2300;i++){
  const x=r()*512,y=r()*512,w=2+r()*7,h=1+r()*4,v=145+Math.floor(r()*75);
  g.fillStyle='rgba('+v+','+(v-15)+','+(v-33)+',.26)';wrappedGravelMarks(x,y,w,h,(...a)=>g.fillRect(...a));
 }
 for(let i=0;i<1300;i++){
  const x=r()*512,y=r()*512,w=.7+r()*2.1,h=.6+r()*1.6;
  g.fillStyle=r()<.53?'rgba(85,68,49,.20)':'rgba(237,222,195,.40)';
  wrappedGravelMarks(x,y,w,h,(...a)=>g.fillRect(...a));
 }
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
/* MAYOR-143: OSM-category signs are original interpretive graphics, not copies of actual signs. */
export function venueSignStyle(kind){
 const styles={
  restaurant:['RISTORANTE','#d9c3a0','#594332','#793c2c'],fast_food:['RISTORO','#e0c9a1','#594332','#8b5330'],deli:['GASTRONOMIA','#e4d3af','#4c4835','#69613e'],cafe:['CAFFÈ','#dcc7a8','#57412e','#78613a'],bar:['BAR','#dcc7a8','#57412e','#78613a'],wine:['ENOTECA','#e0c9b1','#57372f','#76423e'],museum:['MUSEO','#dad9c7','#414b45','#465b50'],guest_house:['OSPITALITÀ','#d6ceba','#514b3d','#686f53'],events_venue:['SPAZIO EVENTI','#e1cdb5','#53473b','#6d5d4d'],perfumery:['PROFUMERIA','#e5d9c4','#4e5241','#687058'],shop:['BOTTEGA','#e1d2b0','#4d4536','#75613f']
 };
 const [label,paper,ink,accent]=styles[kind]||['','#e0ceb0','#45382b','#72583f'];return {label,paper,ink,accent};
}
export function venueSignLines(name,measure,maxWidth=436,maxLines=4){
 const words=String(name).trim().split(/\s+/).filter(Boolean);
 for(let size=42;size>=22;size-=2){
  const rows=[];let row='';
  for(const word of words){const next=row?row+' '+word:word;if(row&&measure(next,size)>maxWidth){rows.push(row);row=word;}else row=next;}
  if(row)rows.push(row);if(rows.length<=maxLines&&rows.every(s=>measure(s,size)<=maxWidth))return {rows,size};
 }
 // Long or unusual source names remain complete; Canvas maxWidth compresses them instead of truncating.
 const count=Math.min(maxLines,Math.max(1,words.length));const rows=Array.from({length:count},(_,i)=>words.slice(Math.floor(i*words.length/count),Math.floor((i+1)*words.length/count)).join(' '));return {rows,size:22};
}
function signTexture(THREE,p){
 if(typeof document==='undefined')return null;
 const c=document.createElement('canvas');c.width=512;c.height=280;const g=c.getContext('2d'),s=venueSignStyle(p.kind);
 g.fillStyle=s.paper;g.fillRect(0,0,512,280);g.strokeStyle=s.accent;g.lineWidth=12;g.strokeRect(12,12,488,256);
 g.strokeStyle=s.ink;g.lineWidth=2;g.strokeRect(25,25,462,230);
 g.fillStyle=s.accent;g.fillRect(26,26,460,43);
 g.textAlign='center';g.textBaseline='middle';g.fillStyle=s.paper;g.font='bold 22px Georgia, serif';g.fillText(s.label,256,48,425);
 const measure=(text,size)=>{g.font='bold '+size+'px Georgia, serif';return g.measureText(text).width;};
 const {rows,size}=venueSignLines(p.name,measure);g.font='bold '+size+'px Georgia, serif';g.fillStyle=s.ink;
 rows.forEach((line,i)=>g.fillText(line,256,162+(i-(rows.length-1)/2)*Math.min(44,size+5),436));
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;return tex;
}
export function buildCivitaPublicRealm(THREE,parent,data,walks,heightAt,{doors=[],windows=[]}={}){
 const layer=new THREE.Group();layer.name='civita-public-realm';layer.userData={interpretivePaving:true,interpretivePlaques:true,source:'Lazio DBGT + OSM aligned walking network',physicalCollider:false};
 const plan=planPublicPaving(data,walks,heightAt),positions=[],uv=[],colors=[],groups=[];
 for(const finish of ['stone','san-donato-gravel']){const start=positions.length/3;
 for(const q of plan.cells){if(q.finish!==finish)continue;const col=q.kind==='square'?1:q.approachFinish?.83:.93;
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){
   const a=i*3+j,b=(i+1)*3+j,c=i*3+j+1,d=(i+1)*3+j+1;
   // b–c is the shared diagonal: both faces point upward, covering the full quarter-cell.
   for(const k of [a,c,b,b,c,d]){const x=q.x+Math.floor(k/3)*CELL/2,z=q.z+(k%3)*CELL/2;positions.push(x,q.heights[k],z);const uvScale=streetFinishUvScale(finish);uv.push(x*uvScale,z*uvScale);const tone=finish==='san-donato-gravel'?sanDonatoGravelTone(x,z):col*streetStoneTone(x,z);colors.push(tone,tone,tone);}
  }
 }
 const count=positions.length/3-start;if(count)groups.push({start,count,materialIndex:finish==='stone'?0:1});}
 const geo=new THREE.BufferGeometry();for(const group of groups)geo.addGroup(group.start,group.count,group.materialIndex);geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(realmSurfaceNormals(geo.attributes.position.array,groups),3));
 const map=pavingTexture(THREE),material=new THREE.MeshStandardMaterial({color:map?0xffffff:0x9b9080,map,vertexColors:true,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const gravel=gravelTexture(THREE),gravelMaterial=new THREE.MeshStandardMaterial({color:gravel?0xffffff:0xb6a18a,map:gravel,vertexColors:true,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 // Bump uses the original procedural pattern in linear space, not photo pixels.
 // Separate sampler preserves the sRGB albedo and gives joints/fine gravel relief.
 for(const [m,tex,scale] of [[material,map,.016],[gravelMaterial,gravel,.011]])if(tex){const bump=tex.clone();bump.colorSpace=THREE.NoColorSpace;bump.needsUpdate=true;m.bumpMap=bump;m.bumpScale=scale;}
 const mesh=new THREE.Mesh(geo,[material,gravelMaterial]);mesh.name='civita-paved-lanes-and-squares';mesh.receiveShadow=true;layer.add(mesh);

 // Separate mapped path study: no change to approved paving or walking graph.
 const easternPath=planEasternGardenPath(data,walks,heightAt,plan.cells);
 const easternService=planEasternServicePath(data,walks,heightAt,[...plan.cells,...easternPath.cells]);
 const districtService=planDistrictServiceSurfaces(data,walks,heightAt,[...plan.cells,...easternPath.cells,...easternService.cells]);
 for(const [study,name] of [[easternPath,'civita-east-mapped-path-study'],[easternService,'civita-east-service-surface-study'],[districtService,'civita-district-service-surface-study']])if(study.cells.length){
  const xyz=[],texcoords=[],tones=[];
  for(const q of study.cells)for(let i=0;i<2;i++)for(let j=0;j<2;j++){
   const a=i*3+j,b=(i+1)*3+j,c=i*3+j+1,d=(i+1)*3+j+1;
   for(const k of [a,c,b,b,c,d]){const x=q.x+Math.floor(k/3)*.25,z=q.z+k%3*.25;xyz.push(x,q.heights[k],z);texcoords.push(x*.75,z*.75);const tone=.78+.14*sanDonatoGravelTone(x,z);tones.push(tone,tone,tone);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));g.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(realmSurfaceNormals(g.attributes.position.array),3));
  const mat=gravelMaterial.clone();mat.color.setHex(gravel?0xc8b89e:0xa18d72);
  const m=new THREE.Mesh(g,mat);m.name=name;m.receiveShadow=true;m.userData={sourceIds:study.sources,widthInterpretive:true,materialInterpretive:true,accessVerified:false,physicalCollider:false,...(study.districts?{districts:study.districts}: {})};layer.add(m);
 }
 const plaques=planVenuePlaques(data,doors,windows,walks,heightAt);
 for(const p of plaques){const board=new THREE.Group();board.name='civita-venue-plaque-'+p.sourceId;board.position.set(p.x,p.y,p.z);board.rotation.y=p.yaw;board.userData={sourceId:p.sourceId,placementInterpretive:true,name:p.name,offsetM:p.offsetM};
  const backing=new THREE.Mesh(new THREE.BoxGeometry(p.w+.04,p.h+.04,.075),new THREE.MeshStandardMaterial({color:0x69513a,roughness:.92}));backing.castShadow=true;board.add(backing);
  const texture=signTexture(THREE,p),face=new THREE.Mesh(new THREE.PlaneGeometry(p.w,p.h),new THREE.MeshStandardMaterial({color:texture?0xffffff:0xe0ceb0,map:texture,roughness:.88}));face.position.z=.039;board.add(face);layer.add(board);
 }
 // The signs are original graphics, not exact storefront reconstructions.
 const bladeSigns=planVenueBladeSigns(data,plaques,doors,windows,heightAt);
 const iron=new THREE.MeshStandardMaterial({color:0x403b32,roughness:.7,metalness:.25});
 for(const p of bladeSigns){
  const g=new THREE.Group();g.name='civita-venue-blade-'+p.sourceId;g.position.set(p.x,p.y,p.z);g.rotation.y=p.yaw;
  g.userData={sourceId:p.sourceId,volumeId:p.volumeId,placementInterpretive:true,headroomMinM:p.headroomMinM};
  const box=(w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),iron);m.position.set(x,y,z);m.castShadow=true;g.add(m);return m;};
  box(.12,.18,.08,0,.23,.025);box(.045,.045,.80,0,.27,.40);
  for(const z of [.23,.65])box(.025,.10,.025,0,.21,z);
  box(.065,.42,.60,0,-.02,.44);
  const texture=signTexture(THREE,p),mat=new THREE.MeshStandardMaterial({color:texture?0xffffff:0xe0ceb0,map:texture,roughness:.9});
  for(const side of [-1,1]){const face=new THREE.Mesh(new THREE.PlaneGeometry(.57,.39),mat);face.rotation.y=side*Math.PI/2;face.position.set(side*.033,-.02,.44);g.add(face);}
  layer.add(g);
 }
 parent.add(layer);return {layer,counts:{districtWestRecoveryCells:districtService.westRecoveryCells,districtWestRecoveryM2:districtService.westRecoveryCells*.25,districtServiceExtraCells:districtService.extraCells,districtServiceExtraM2:districtService.extraCells*.25,districtServiceCells:districtService.cells.length,districtServiceM2:districtService.cells.length*.25,districtServiceSources:districtService.sources,districtServiceDistricts:districtService.districts,districtServiceComponents:districtService.components,districtServiceAdjacentToExisting:districtService.connectedToPaving,easternServiceCells:easternService.cells.length,easternServiceM2:easternService.cells.length*.25,easternServiceSources:easternService.sources,easternServiceComponents:easternService.components,easternServiceAdjacentToExisting:easternService.connectedToPaving,easternServiceBlocked:easternService.blocked,easternServiceSteep:easternService.steep,easternMappedPathCells:easternPath.cells.length,easternMappedPathM2:easternPath.cells.length*.25,easternMappedPathSources:easternPath.sources,easternMappedPathComponents:easternPath.components,easternMappedPathConnected:easternPath.connectedToPaving,easternMappedPathBlocked:easternPath.blocked,easternMappedPathSteep:easternPath.steep,easternMappedPathIsolated:easternPath.isolated,approachAddedCells:plan.approachAddedCells,approachAddedM2:plan.approachAddedCells*CELL*CELL,approachFinishCells:plan.approachFinishCells,approachFinishM2:plan.approachFinishCells*CELL*CELL,approachSteep:plan.approachSteep,approachBlocked:plan.approachBlocked,approachUnconnected:plan.approachUnconnected,approachLengthM:plan.approachLengthM,gateSurfaceAddedCells:plan.gateSurfaceAddedCells,gateSurfaceAddedM2:plan.gateSurfaceAddedCells*CELL*CELL,gateSurfaceSteep:plan.gateSurfaceSteep,gateSurfaceBlocked:plan.gateSurfaceBlocked,gateSurfaceUnconnected:plan.gateSurfaceUnconnected,venueBladeSigns:bladeSigns.length,pavingCells:plan.cells.length,pavingM2:plan.cells.length*CELL*CELL,squareSources:plan.squareSources,gatePassageCells:plan.gatePassageCells,gatePassageM2:plan.gatePassageCells*CELL*CELL,sanDonatoGravelCells:plan.cells.filter(q=>q.finish==='san-donato-gravel').length,venuePlaques:plaques.length,streetExtensionCells:plan.streetExtensionCells,streetExtensionM2:plan.streetExtensionCells*CELL*CELL,streetExtensionSources:plan.streetExtensionSources,localLaneCells:plan.localLaneCells,localLaneM2:plan.localLaneCells*CELL*CELL,localLaneSources:plan.localLaneSources,rejectedPavingCells:plan.rejected},plan,easternPath,easternService,districtService,plaques,bladeSigns};
}
