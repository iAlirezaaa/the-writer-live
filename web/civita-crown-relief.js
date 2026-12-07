/* Original interpretive near-town crown surface. No added roots or species claims.
 * Preserve original vertices and shared edges; only subdivide existing crown faces. */
export function crownEdgePoint(a,b){
 const r=(Math.hypot(...a)+Math.hypot(...b))/2;
 const v=a.map((x,i)=>x+b[i]),len=Math.hypot(...v);
 if(!(len>1e-8))throw new RangeError('Antipodal crown edge');
 const d=v.map(x=>x/len);
 const ripple=.047*Math.sin(13*d[0]+7*d[1])*Math.cos(11*d[2]-5*d[1]);
 const radius=Math.min(1,Math.max(.66,r+ripple));
 return d.map(x=>x*radius);
}
export function refineCrownGeometry(THREE,base){
 if(base.index||!base.attributes.position||!base.attributes.normal)throw new TypeError('Nonindexed crown required');
 const p=base.attributes.position,n=base.attributes.normal,c=base.attributes.color;
 const positions=[],normals=[],colors=[];
 const read=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)];
 const get=i=>({p:read(p,i),n:read(n,i),c:c?read(c,i):null});
 const edge=(a,b)=>{
  const normal=a.n.map((x,i)=>x+b.n[i]),len=Math.hypot(...normal);
  return {p:crownEdgePoint(a.p,b.p),n:normal.map(x=>x/len),c:c?a.c.map((x,i)=>(x+b.c[i])/2):null};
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
