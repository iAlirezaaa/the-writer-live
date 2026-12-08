/* MAYOR-282 — emergency roof envelope study on existing DBGT point elevations.
 * Measured: original ring, eave and source roof-point elevation. Inferred:
 * ridge direction, profile and colour. Never adds a roof where the point is absent
 * or does not establish positive relief. Not a surveyed roof, nor a collider. */
const area2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const ringArea=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;
export function planFallbackRoof(THREE,v){
 const ring=v.ring,roof=v.roof,rise=v.roof_point_y==null?NaN:v.roof_point_y-v.eave_y;
 if(!Array.isArray(ring)||ring.length<3||!ring.every(p=>p.slice(0,2).length===2&&p.slice(0,2).every(Number.isFinite))||!Array.isArray(roof?.ridge)||roof.ridge.length!==4||!roof.ridge.every(Number.isFinite)||!(rise>.5&&rise<5)||!(roof.dmax>.5))return null;
 const [cx,cz,dx,dz]=roof.ridge,len=Math.hypot(dx,dz);
 if(!(len>.5))return null;
 const side=p=>((p[0]-cx)*(-dz)+(p[1]-cz)*dx)/len;
 const distances=ring.map(side),min=Math.min(...distances),max=Math.max(...distances),dmax=Math.max(-min,max);
 if(!(min<-.05&&max>.05&&dmax>.5))return null;
 const y=p=>v.eave_y+rise*Math.max(0,1-Math.abs(side(p))/dmax);
 const cross=(a,b)=>{const s=side(a),t=side(b),f=s/(s-t);return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];};
 const clip=(poly,sign)=>{const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],A=sign*side(a)>=0,B=sign*side(b)>=0;if(A)out.push(a);if(A!==B)out.push(cross(a,b));}return out;};
 const contour=ring.map(p=>new THREE.Vector2(p[0],p[1]));
 const faces=THREE.ShapeUtils.triangulateShape(contour,[]),tops=[],gables=[];
 const xyz=p=>[p[0],y(p),p[1]];
 for(const f of faces)for(const sign of [-1,1]){
  const poly=clip(f.map(i=>ring[i]),sign);
  for(let i=1;i<poly.length-1;i++){const a=poly[0],b=poly[i],c=poly[i+1],ar=area2(a,b,c);if(Math.abs(ar)<1e-8)continue;tops.push((ar<0?[a,b,c]:[a,c,b]).map(xyz));}
 }
 const area=Math.abs(ringArea(ring)),covered=tops.reduce((s,t)=>s+Math.abs(area2(...t.map(p=>[p[0],p[2]])))/2,0);
 if(!(area>.01)||Math.abs(covered-area)>Math.max(.0001,area*1e-6)||!tops.length)return null;
 const outward=ringArea(ring)<0;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],parts=side(a)*side(b)<0?[a,cross(a,b),b]:[a,b];
  for(let j=1;j<parts.length;j++){
   const u=parts[j-1],w=parts[j],U=[u[0],v.eave_y,u[1]],W=[w[0],v.eave_y,w[1]],T=xyz(w),S=xyz(u);
   for(const t of [[U,W,T],[U,T,S]]){
    const [a,b,c]=t,ab=b.map((x,i)=>x-a[i]),ac=c.map((x,i)=>x-a[i]);
    if(Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])<1e-8)continue;
    gables.push(outward?t:[t[0],t[2],t[1]]);
   }
  }
 }
 return {tops,gables,areaM2:covered,riseM:rise,interpretive:true};
}
export function finishFallbackEnvelope(THREE,v,geometry){
 const plan=planFallbackRoof(THREE,v);
 if(!plan){
  const colours=new Float32Array(geometry.attributes.position.count*3);colours.fill(1);
  geometry.setAttribute('color',new THREE.BufferAttribute(colours,3));return {geometry,plan:null};
 }
 const base=geometry.index?geometry.toNonIndexed():geometry,p=base.attributes.position,positions=[],colours=[];
 const push=(a,c)=>{positions.push(...a);colours.push(...c);};
 for(let i=0;i<p.count;i+=3){
  const tri=[i,i+1,i+2].map(j=>[p.getX(j),p.getY(j),p.getZ(j)]);
  // Remove only the original flat eave cap, not the walls or bottom.
  if(tri.every(a=>Math.abs(a[1]-v.eave_y)<.0002))continue;
  for(const a of tri)push(a,[1,1,1]);
 }
 for(const tri of plan.gables)for(const a of tri)push(a,[1,1,1]);
 for(const tri of plan.tops)for(const a of tri)push(a,[.78,.52,.36]);
 const next=new THREE.BufferGeometry();
 next.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 next.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
 next.computeVertexNormals();next.computeBoundingBox();next.computeBoundingSphere();
 if(base!==geometry)base.dispose();geometry.dispose();
 return {geometry:next,plan};
}
