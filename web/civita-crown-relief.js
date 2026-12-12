/* Original interpretive near-town crown surface. No added roots or species claims.
 * Preserve original vertices and shared edges; only subdivide existing crown faces. */
export function crownEdgePoint(a,b,amplitude=.047,frequency=1){
 const r=(Math.hypot(...a)+Math.hypot(...b))/2;
 const v=a.map((x,i)=>x+b[i]),len=Math.hypot(...v);
 if(!(len>1e-8))throw new RangeError('Antipodal crown edge');
 const d=v.map(x=>x/len);
 const ripple=amplitude*Math.sin(frequency*(13*d[0]+7*d[1]))*Math.cos(frequency*(11*d[2]-5*d[1]));
 const radius=Math.min(1,Math.max(.66,r+ripple));
 return d.map(x=>x*radius);
}
function subdivideCrown(THREE,base,amplitude,frequency){
 if(base.index||!base.attributes.position||!base.attributes.normal)throw new TypeError('Nonindexed crown required');
 const p=base.attributes.position,n=base.attributes.normal,c=base.attributes.color;
 const positions=[],normals=[],colors=[];
 const read=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)];
 const get=i=>({p:read(p,i),n:read(n,i),c:c?read(c,i):null});
 const edge=(a,b)=>{
  const normal=a.n.map((x,i)=>x+b.n[i]),len=Math.hypot(...normal);
  return {p:crownEdgePoint(a.p,b.p,amplitude,frequency),n:normal.map(x=>x/len),c:c?a.c.map((x,i)=>(x+b.c[i])/2):null};
 };
 const emit=(...vs)=>{for(const v of vs){positions.push(...v.p);normals.push(...v.n);if(c)colors.push(...v.c);}};
 for(let i=0;i<p.count;i+=3){
  const a=get(i),b=get(i+1),d=get(i+2),ab=edge(a,b),bd=edge(b,d),da=edge(d,a);
  emit(a,ab,da);emit(ab,b,bd);emit(da,bd,d);emit(ab,bd,da);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 if(c)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 g.userData={...base.userData,interpretive:true,nearCrownRelief:true,baseTriangles:p.count/3};
 g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}
/* MAYOR-370: connected local canopy surface on existing near-tree meshes.
 * No added roots/species, changes to instance transforms or measured crown claim.
 * Area-weighted shared normals describe the actual relief. Keep the unit
 * sphere clearance envelope and the distant 80-triangle LOD. */
export function finishCrownRelief(THREE,g){
 const p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color;
 const read=(i)=>[p.getX(i),p.getY(i),p.getZ(i)];
 const key=(v)=>v.map(x=>Math.round(x*1e6)).join(',');
 const sum=new Map(),ids=[];
 for(let i=0;i<p.count;i+=3){
  const a=read(i),b=read(i+1),d=read(i+2);
  const u=b.map((x,j)=>x-a[j]),v=d.map((x,j)=>x-a[j]);
  const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  for(const q of [a,b,d]){
   const k=key(q);ids.push(k);
   const old=sum.get(k)||[0,0,0];sum.set(k,old.map((x,j)=>x+cross[j]));
  }
 }
 for(let i=0;i<p.count;i++){
  const q=read(i),r=Math.hypot(...q),a=sum.get(ids[i]),l=Math.hypot(...a);
  const v=l>1e-10?a.map((x,j)=>.78*x/l+.22*q[j]/r):q;
  const len=Math.hypot(...v),out=v.map(x=>x/len);
  n.setXYZ(i,...out);
  if(c){
   const [x,y,z]=q.map(t=>t/r);
   const cluster=.5+.5*Math.sin(17*x+6*y)*Math.cos(15*z-7*y);
   const recess=Math.max(0,Math.min(1,1-(out[0]*x+out[1]*y+out[2]*z)));
   const tone=.78+.17*cluster+.05*(1-recess);
   c.setXYZ(i,c.getX(i)*tone,c.getY(i)*tone,c.getZ(i)*tone);
  }
 }
 n.needsUpdate=true;if(c)c.needsUpdate=true;
 g.userData.actualReliefNormals=true;
 return g;
}
export function refineCrownGeometry(THREE,base){
 const first=subdivideCrown(THREE,base,.047,1);
 const fine=subdivideCrown(THREE,first,.025,1.65);
 first.dispose();
 fine.userData={...fine.userData,baseTriangles:base.attributes.position.count/3,nearCrownReliefLevels:2};
 return finishCrownRelief(THREE,fine);
}
export function applyNearCrownDetail(THREE,group){
 let detail=null,near=0;
 for(const cell of group.children){
  if(cell.userData.cellBand!=='near')continue;
  detail??=refineCrownGeometry(THREE,cell.geometry);
  cell.geometry=detail;
  cell.computeBoundingBox();cell.computeBoundingSphere();
  near+=cell.count;
 }
 group.userData.nearDetailedInstances=near;
 return group;
}
