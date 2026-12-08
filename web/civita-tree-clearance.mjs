/* MAYOR-254 — clearance of interpretive tree crown envelopes against source building shells.
 * No source root, building, species or height is edited. A bound is conservative, not a mesh/roof collision certificate.
 * MAYOR-268: index all source shells and retain conservative interpretive roof envelope.
 * Only applies to existing visual geometry; root conflict and insufficient clearance are reported, not hidden.
 */
export function buildCrownClearance(volumes){
 const shells=(volumes||[]).filter(v=>Array.isArray(v.ring)&&v.ring.length>=3&&v.ring.every(a=>Array.isArray(a)&&Number.isFinite(a[0])&&Number.isFinite(a[1]))&&Number.isFinite(v.base_y)&&Number.isFinite(v.eave_y)&&v.eave_y>=v.base_y).map(v=>({id:v.id,ring:v.ring,x0:Math.min(...v.ring.map(a=>a[0])),x1:Math.max(...v.ring.map(a=>a[0])),z0:Math.min(...v.ring.map(a=>a[1])),z1:Math.max(...v.ring.map(a=>a[1])),low:v.base_y,high:Math.max(v.eave_y,Number.isFinite(v.roof_point_y)?v.roof_point_y:v.eave_y,v.eave_y+(Number.isFinite(v.roof?.slope)&&Number.isFinite(v.roof?.dmax)?Math.max(0,v.roof.slope*v.roof.dmax):0))}));
 const step=32,buckets=new Map(),key=(a,b)=>a+','+b;
 shells.forEach((s,i)=>{for(let a=Math.floor(s.x0/step);a<=Math.floor(s.x1/step);a++)for(let b=Math.floor(s.z0/step);b<=Math.floor(s.z1/step);b++){const k=key(a,b);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(i);}});
 // 8 cm and 15 cm are interpretive safety/minimum-envelope limits, not survey error estimates.
 return (x,z,low,high,radius)=>{
  if(![x,z,low,high,radius].every(Number.isFinite)||high<low||radius<=0)return {scale:1,status:'invalid-input',volumeId:null,distance:null};
  let nearest=Infinity,id=null,insideId=null;
  const ids=new Set(),pad=radius+.08;
  for(let a=Math.floor((x-pad)/step);a<=Math.floor((x+pad)/step);a++)for(let b=Math.floor((z-pad)/step);b<=Math.floor((z+pad)/step);b++)for(const i of buckets.get(key(a,b))||[])ids.add(i);
  for(const i of [...ids].sort((a,b)=>a-b)){const s=shells[i];
   if(high<s.low||low>s.high||x<s.x0-radius-.08||x>s.x1+radius+.08||z<s.z0-radius-.08||z>s.z1+radius+.08)continue;
   let inside=false,d=Infinity;
   for(let i=0,j=s.ring.length-1;i<s.ring.length;j=i++){
    const a=s.ring[j],b=s.ring[i],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;
    const t=l2?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l2)):0;
    d=Math.min(d,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz));
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
   }
   if(inside||d<1e-8){insideId=s.id;break;}
   if(d<nearest){nearest=d;id=s.id;}
  }
  if(insideId!==null)return {scale:1,status:'root-conflict',volumeId:insideId,distance:0};
  if(nearest-.08>=radius||id===null)return {scale:1,status:'clear',volumeId:null,distance:null};
  const available=nearest-.08;
  if(available<.15)return {scale:1,status:'insufficient-clearance',volumeId:id,distance:nearest};
  return {scale:available/radius,status:'reduced',volumeId:id,distance:nearest};
 };
}
