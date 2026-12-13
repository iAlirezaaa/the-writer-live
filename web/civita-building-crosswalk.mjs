// MAYOR-408: city-wide read-only source crosswalk. Neither an OSM match nor a walking offset verifies a building identity.
import {geoToCivita} from './civita-geo.mjs';
import {rankParcel} from './civita-parcel-evidence.mjs';
export const CORE_INSPECTION_ENVELOPE=Object.freeze([-115,-105,185,70]);
export function coreSurveyVolumes(data){
 const [x0,z0,x1,z1]=CORE_INSPECTION_ENVELOPE;
 return data.volumes.filter(v=>v.ring.some(([x,z])=>x>=x0&&x<=x1&&z>=z0&&z<=z1));
}
export function cityBuildingCrosswalk(snapshot,data,walks){
 if(data?.source?.license!=='CC-BY-4.0'||!Array.isArray(data.volumes)||!Array.isArray(snapshot?.elements))throw Error('Invalid source evidence');
 const volumes=coreSurveyVolumes(data),seen=new Set(),features=[];
 for(const e of snapshot.elements){
  if(e.type!=='way'||!e.tags?.building)continue;
  if(!Number.isSafeInteger(e.id)||seen.has(e.id)||!Array.isArray(e.geometry)||e.geometry.length<4)throw Error('Invalid building way');
  seen.add(e.id);
  const ring=e.geometry.map(p=>{const {x,z}=geoToCivita(p.lat,p.lon);return [x,z]});
  const a=ring[0],b=ring.at(-1);
  if(Math.hypot(a[0]-b[0],a[1]-b[1])>1e-6)throw Error('Unclosed building way');
  features.push({id:e.id,building:e.tags.building,ring:ring.slice(0,-1)});
 }
 features.sort((a,b)=>a.id-b.id);
 const scenario=offset=>{
  const rows=features.map(f=>({way:f.id,building:f.building,...rankParcel(f.ring,volumes,offset)}));
  const reverse=volumes.map(v=>({id:v.id,edifice:v.edifice,identityVerified:false,ways:rows.flatMap(r=>r.candidates.filter(c=>c.id===v.id).map(c=>({way:r.way,iou:c.iou,intersectionM2:c.intersectionM2}))).sort((a,b)=>b.iou-a.iou||a.way-b.way)}));
  const uniqueTop=rows.filter(r=>r.candidates.length&&reverse.find(v=>v.id===r.candidates[0].id)?.ways[0]?.way===r.way);
  return {offset:[...offset],rows,reverse,counts:{matchedWays:rows.filter(r=>r.candidates.length).length,multipleCandidates:rows.filter(r=>r.candidates.length>1).length,unmatchedVolumes:reverse.filter(v=>!v.ways.length).length,mutualTopCandidates:uniqueTop.length,verifiedIdentities:0}};
 };
 const raw=scenario([0,0]),walking=walks?.osm_offset?scenario(walks.osm_offset):null;
 const changed=walking?raw.rows.filter((r,i)=>r.candidates[0]?.id!==walking.rows[i].candidates[0]?.id).map(r=>r.way):[];
 return {identityVerified:false,coreVolumeCount:volumes.length,osmWayCount:features.length,raw,walkingOffsetSensitivity:walking,changedTopWayIds:changed};
}
// Explicit two-anchor similarity fit; third independent correspondence is held out.
// Inputs are caller-supplied evidence, never inferred from candidate rank.
export function registerTwoAnchors(fit,holdout){
 if(!Array.isArray(fit)||fit.length!==2)throw Error('Two fit anchors required');
 const ok=q=>q&&typeof q.id==='string'&&q.id.length&&[q.source,q.target].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));
 if(!fit.every(ok)||!ok(holdout)||new Set([...fit,holdout].map(q=>q.id)).size!==3)throw Error('Independent anchors required');
 const [a,b]=fit,sub=(p,q)=>[p[0]-q[0],p[1]-q[1]],u=sub(b.source,a.source),v=sub(b.target,a.target);
 const den=u[0]**2+u[1]**2;
 if(den<1e-10||Math.hypot(...v)<1e-5)throw Error('Degenerate fit');
 const re=(u[0]*v[0]+u[1]*v[1])/den,im=(u[0]*v[1]-u[1]*v[0])/den;
 const rotate=p=>[re*p[0]-im*p[1],im*p[0]+re*p[1]],t=sub(a.target,rotate(a.source));
 const project=p=>rotate(p).map((n,i)=>n+t[i]);
 const independent=(q,space)=>Math.abs((b[space][0]-a[space][0])*(q[space][1]-a[space][1])-(b[space][1]-a[space][1])*(q[space][0]-a[space][0]))/Math.hypot(...sub(b[space],a[space]));
 if(independent(holdout,'source')<1e-5||independent(holdout,'target')<1e-5)throw Error('Collinear control');
 const projected=project(holdout.source);
 return {fitIds:fit.map(q=>q.id),holdoutId:holdout.id,scale:Math.hypot(re,im),angleRad:Math.atan2(im,re),translation:t,holdoutProjected:projected,holdoutErrorM:Math.hypot(...sub(projected,holdout.target)),identityVerified:false};
}
