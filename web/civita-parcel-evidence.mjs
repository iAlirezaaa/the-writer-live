// MAYOR-407: geometry-only diagnostic. Never moves or verifies the writer house.
// OSM and Lazio footprints are independent of the owner's visual reference.
// Walking alignment is an explicitly labelled sensitivity case, not cadastral control.
import {geoToCivita} from './civita-geo.mjs';
import {locateCivitaWriterParcel,CIVITA_LO_STUDIO_MATCH} from './civita-writer-location.js';
function polygonArea(p){return Math.abs(p.reduce((a,q,i)=>{const n=p[(i+1)%p.length];return a+q[0]*n[1]-n[0]*q[1]},0))/2}
export function overlapArea(a,b){
 const edges=p=>p.map((q,i)=>[q,p[(i+1)%p.length]]).filter(([u,v])=>u[0]!==v[0]);
 const ea=edges(a),eb=edges(b),xs=[...a,...b].map(p=>p[0]);
 for(const [u,v] of ea)for(const [s,t] of eb){
  const dx=v[0]-u[0],dz=v[1]-u[1],ex=t[0]-s[0],ez=t[1]-s[1],d=dx*ez-dz*ex;
  if(Math.abs(d)<1e-12)continue;
  const rx=s[0]-u[0],rz=s[1]-u[1],f=(rx*ez-rz*ex)/d,g=(rx*dz-rz*dx)/d;
  if(f>0&&f<1&&g>0&&g<1)xs.push(u[0]+f*dx);
 }
 xs.sort((a,b)=>a-b);
 const cut=(es,x)=>es.filter(([u,v])=>x>Math.min(u[0],v[0])&&x<Math.max(u[0],v[0])).map(([u,v])=>u[1]+(v[1]-u[1])*(x-u[0])/(v[0]-u[0])).sort((a,b)=>a-b);
 let total=0;
 for(let i=1;i<xs.length;i++){
  const w=xs[i]-xs[i-1];if(w<1e-9)continue;
  const x=xs[i-1]+w/2,A=cut(ea,x),B=cut(eb,x);
  if(A.length%2||B.length%2)throw Error("Non-simple polygon scan");
  for(let j=0;j<A.length;j+=2)for(let k=0;k<B.length;k+=2)total+=w*Math.max(0,Math.min(A[j+1],B[k+1])-Math.max(A[j],B[k]));
 }
 return total;
}
export function rankParcel(parcel,volumes,offset=[0,0]){
 if(!Array.isArray(offset)||offset.length!==2||!offset.every(Number.isFinite))throw Error("Invalid diagnostic offset");
 const valid=p=>Array.isArray(p)&&p.length>=3&&p.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))&&polygonArea(p)>1e-8;
 if(!valid(parcel))throw Error("Invalid parcel");
 const p=parcel.map(([x,z])=>[x+offset[0],z+offset[1]]),area=polygonArea(p);
 const box=p=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))],a=box(p);
 const candidates=[];
 for(const v of volumes){
  if(!valid(v.ring))continue;
  const b=box(v.ring);if(a[0]>=b[2]||a[2]<=b[0]||a[1]>=b[3]||a[3]<=b[1])continue;
  const intersection=overlapArea(p,v.ring),volumeArea=polygonArea(v.ring);
  if(intersection>1e-6)candidates.push({id:v.id,intersectionM2:intersection,parcelCoverage:intersection/area,volumeCoverage:intersection/volumeArea,iou:intersection/(area+volumeArea-intersection)});
 }
 return {offset:[...offset],parcelAreaM2:area,identityVerified:false,candidates:candidates.sort((a,b)=>b.iou-a.iou||String(a.id).localeCompare(String(b.id)))};
}
export function compareWriterParcelEvidence(snapshot,dbt,walks){
 locateCivitaWriterParcel(snapshot);
 if(dbt?.source?.license!=='CC-BY-4.0'||!Array.isArray(dbt.volumes))throw Error('Missing licensed survey');
 const parcel=snapshot.elements.find(e=>e.type==='way'&&e.id===CIVITA_LO_STUDIO_MATCH.osmWayId).geometry.map(p=>{const {x,z}=geoToCivita(p.lat,p.lon);return [x,z]});
 return {sourceWay:CIVITA_LO_STUDIO_MATCH.osmWayId,identityVerified:false,raw:rankParcel(parcel,dbt.volumes),walkingOffsetSensitivity:walks?.osm_offset?rankParcel(parcel,dbt.volumes,walks.osm_offset):null};
}
