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
// Interpretive intermediate detail for existing source-positioned crowns.
export const VALLEY_CROWN_POLICY=Object.freeze({maxInstances:600,maxDistanceM:220});
export function refineValleyCrownGeometry(THREE,base){
 const g=subdivideCrown(THREE,base,.047,1);
 g.userData={...g.userData,nearCrownRelief:false,valleyCrownRelief:true,nearCrownReliefLevels:1};
 return finishCrownRelief(THREE,g);
}
export function selectValleyCrownCells(group,policy=VALLEY_CROWN_POLICY){
 const b=group.userData.nearBounds;
 if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite))return [];
 if(!Number.isInteger(policy.maxInstances)||policy.maxInstances<0||!Number.isFinite(policy.maxDistanceM)||policy.maxDistanceM<0)throw new TypeError('Invalid valley crown policy');
 // Use the installed instance centers, not the center of a coarse 200m cell.
 // A batch costs its whole instance count; maximize the number of actual
 // nearby crowns refined within the existing fixed budget. No root movement.
 const candidates=[];
 for(const cell of group.children){
  if(cell.userData.cellBand!=='outer'||!Number.isInteger(cell.count)||cell.count<=0||cell.count>policy.maxInstances)continue;
  const a=cell.instanceMatrix?.array;
  if(!a||a.length<cell.count*16)continue;
  let eligible=0,distance=0,valid=true;
  for(let i=0;i<cell.count;i++){
   const x=a[i*16+12],z=a[i*16+14];
   if(!Number.isFinite(x)||!Number.isFinite(z)){valid=false;break;}
   const d=Math.hypot(Math.max(0,b[0]-x,x-b[2]),Math.max(0,b[1]-z,z-b[3]));
   if(d<=policy.maxDistanceM){eligible++;distance+=d;}
  }
  if(valid&&eligible)candidates.push({cell,cost:cell.count,eligible,distance,x:cell.userData.cell[0],z:cell.userData.cell[1]});
 }
 candidates.sort((a,b)=>a.x-b.x||a.z-b.z);
 const better=(a,b)=>!b||a.eligible>b.eligible||a.eligible===b.eligible&&a.distance<b.distance;
 const dp=Array(policy.maxInstances+1).fill(null);
 dp[0]={eligible:0,distance:0,selected:[]};
 for(const c of candidates)for(let cost=policy.maxInstances;cost>=c.cost;cost--){
  const prev=dp[cost-c.cost];if(!prev)continue;
  const next={eligible:prev.eligible+c.eligible,distance:prev.distance+c.distance,selected:[...prev.selected,c.cell]};
  if(better(next,dp[cost]))dp[cost]=next;
 }
 let best=dp[0];
 for(const v of dp)if(v&&better(v,best))best=v;
 return best.selected;
}
// MAYOR-399: deduplicate only identical Float32 attribute bit patterns.
 // Keep winding, triangle order, normal/colour seams, bounds and instance matrices.
 // This is an upload/vertex-cache optimisation, never a lower-detail mesh.
export function indexCrownGeometry(THREE,g){
 if(g.index||g.groups.length||Object.keys(g.morphAttributes).length||g.drawRange.start!==0||g.drawRange.count!==Infinity)return g;
 const names=Object.keys(g.attributes).sort(),count=g.attributes.position?.count;
 if(!count||count%3||!names.includes('normal')||names.some(k=>!['position','normal','color'].includes(k)))return g;
 const attrs=names.map(k=>g.attributes[k]);
 if(attrs.some(a=>a.isInterleavedBufferAttribute||a.normalized||a.itemSize!==3||a.count!==count||!(a.array instanceof Float32Array)||!a.array.every(Number.isFinite)))return g;
 const bits=attrs.map(a=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length));
 const seen=new Map(),first=[],indices=[];
 for(let i=0;i<count;i++){
  const j=i*3,key=bits.map(a=>a[j]+','+a[j+1]+','+a[j+2]).join(';');
  let n=seen.get(key);
  if(n===undefined){n=first.length;seen.set(key,n);first.push(i);}
  indices.push(n);
 }
 const Index=first.length<=65536?Uint16Array:Uint32Array;
 const oldBytes=count*attrs.length*12,newBytes=first.length*attrs.length*12+count*Index.BYTES_PER_ELEMENT;
 if(newBytes>=oldBytes)return g;
 const out=new THREE.BufferGeometry();
 for(let k=0;k<names.length;k++){
  const a=new Float32Array(first.length*3),v=new Uint32Array(a.buffer);
  for(let i=0;i<first.length;i++)v.set(bits[k].subarray(first[i]*3,first[i]*3+3),i*3);
  out.setAttribute(names[k],new THREE.BufferAttribute(a,3));
 }
 out.setIndex(new THREE.BufferAttribute(new Index(indices),1));
 out.userData={...g.userData,crownExactIndex:{corners:count,vertices:first.length,oldBytes,newBytes}};
 out.computeBoundingBox();out.computeBoundingSphere();
 return out;
}
function installIndexedCrown(THREE,g){
 const indexed=indexCrownGeometry(THREE,g);
 if(indexed!==g)g.dispose();
 return indexed;
}
export function applyNearCrownDetail(THREE,group){
 let detail=null,valley=null,near=0,middle=0,added=0;
 const middleCells=new Set(selectValleyCrownCells(group));
 for(const cell of group.children){
  const isNear=cell.userData.cellBand==='near',isMiddle=middleCells.has(cell);
  cell.userData.crownReliefLevel=isNear?2:isMiddle?1:0;
  if(!isNear&&!isMiddle)continue;
  const baseTriangles=cell.geometry.attributes.position.count/3;
  if(isNear){detail??=installIndexedCrown(THREE,refineCrownGeometry(THREE,cell.geometry));cell.geometry=detail;near+=cell.count;}
  else{valley??=installIndexedCrown(THREE,refineValleyCrownGeometry(THREE,cell.geometry));cell.geometry=valley;middle+=cell.count;added+=((valley.index?.count??valley.attributes.position.count)/3-baseTriangles)*cell.count;}
  cell.computeBoundingBox();cell.computeBoundingSphere();
 }
 group.userData.nearDetailedInstances=near;
 group.userData.valleyDetailedInstances=middle;
 group.userData.valleyAddedTriangles=added;
 group.userData.valleyDetailPolicy={...VALLEY_CROWN_POLICY};
 return group;
}
