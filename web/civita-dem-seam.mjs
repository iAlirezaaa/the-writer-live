/* MAYOR-352: remove the duplicate coarse DEM ring, stitch the exterior to
 * the existing finer DBGT grid. Transition triangulation is derived from
 * existing survey samples, not additional measured elevation. */
export function buildOuterSeamPlan(inner,outer){
 const {cols,rows,step,extent:e,heights}=outer||{},h=inner?.extent,fs=inner?.step,ratio=step/fs;
 if(!Array.isArray(e)||!Array.isArray(h)||e.length!==4||h.length!==4||![...e,...h,step,fs].every(Number.isFinite)||!(fs>0)||!Number.isInteger(ratio)||ratio<2||ratio>20||
 !Number.isInteger(cols)||!Number.isInteger(rows)||cols<3||rows<3||cols*rows>1000000||heights?.length!==cols*rows||
 !Number.isInteger(inner.cols)||!Number.isInteger(inner.rows)||inner.heights?.length!==inner.cols*inner.rows||
 e[0]+step*(cols-1)!==e[2]||e[1]+step*(rows-1)!==e[3]||h[0]+fs*(inner.cols-1)!==h[2]||h[1]+fs*(inner.rows-1)!==h[3]||
 h[0]<e[0]+step||h[1]<e[1]+step||h[2]>e[2]-step||h[3]>e[3]-step||h[0]>=h[2]||h[1]>=h[3]||
 h.some((v,i)=>!Number.isInteger((v-e[i%2])/step)))return null;
 const positions=[],indices=[],special=new Map(),border=new Map();
 const on=(x,z)=>x>=h[0]&&x<=h[2]&&z>=h[1]&&z<=h[3]&&(x===h[0]||x===h[2]||z===h[1]||z===h[3]);
 const key=(x,z)=>`${(x-h[0])/fs},${(z-h[1])/fs}`;
 const fine=(x,z)=>inner.heights[((z-h[1])/fs)*inner.cols+(x-h[0])/fs];
 const push=(x,y,z)=>{const id=positions.length/3;positions.push(x,y,z);return id;};
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=e[0]+i*step,z=e[1]+j*step,at=on(x,z),y=at?fine(x,z):heights[j*cols+i]-.05;
  if(!Number.isFinite(y))return null;const id=push(x,y,z);if(at)border.set(key(x,z),id);
 }
 const sameSide=(ax,az,bx,bz)=>on(ax,az)&&on(bx,bz)&&((ax===bx&&(ax===h[0]||ax===h[2]))||(az===bz&&(az===h[1]||az===h[3])));
 let replaced=0,removed=0;
 for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
  const x=e[0]+i*step,z=e[1]+j*step,n=j*cols+i;
  if(x>=h[0]&&x+step<=h[2]&&z>=h[1]&&z+step<=h[3]){removed++;continue;}
  const ring=[n,n+cols,n+cols+1,n+1],poly=[];let changed=false;
  for(let t=0;t<4;t++){
   const a=ring[t],b=ring[(t+1)%4],ax=positions[a*3],az=positions[a*3+2],bx=positions[b*3],bz=positions[b*3+2];
   poly.push(a);if(!sameSide(ax,az,bx,bz))continue;
   changed=true;
   for(let s=1;s<ratio;s++){
    const xx=ax+(bx-ax)*s/ratio,zz=az+(bz-az)*s/ratio,k=key(xx,zz);let id=border.get(k);
    if(id===undefined){const y=fine(xx,zz);if(!Number.isFinite(y))return null;id=push(xx,y,zz);border.set(k,id);}
    poly.push(id);
   }
  }
  if(!changed){indices.push(n,n+cols,n+1,n+1,n+cols,n+cols+1);continue;}
  const start=poly.findIndex(id=>!on(positions[id*3],positions[id*3+2]));if(start<0)return null;
  const p=poly.slice(start).concat(poly.slice(0,start)),tris=[];
  for(let t=1;t<p.length-1;t++)tris.push(p[0],p[t],p[t+1]);
  special.set(n,tris);indices.push(...tris);replaced++;
 }
 return {hole:h.slice(),positions:new Float32Array(positions),indices,special,stats:{removedCells:removed,transitionCells:replaced,boundaryVertices:border.size,addedVertices:positions.length/3-cols*rows,overlapRemovedM2:2*step*((h[2]-h[0])+(h[3]-h[1]))-4*step*step}};
}

export function sampleOuterSeam(outer,plan,x,z){
 const h=plan.hole,e=outer.extent,s=outer.step,c=outer.cols,r=outer.rows,p=plan.positions;
 if(!Number.isFinite(x)||!Number.isFinite(z)||x<e[0]||x>e[2]||z<e[1]||z>e[3]||(x>h[0]&&x<h[2]&&z>h[1]&&z<h[3]))return NaN;
 const u=(x-e[0])/s,v=(z-e[1])/s,i=Math.min(c-2,Math.floor(u)),j=Math.min(r-2,Math.floor(v));
 let best=-Infinity;
 for(const k of [i,i-1])for(const l of [j,j-1]){
  if(k<0||l<0||u<k||u>k+1||v<l||v>l+1)continue;
  const xx=e[0]+k*s,zz=e[1]+l*s,n=l*c+k;
  if(xx>=h[0]&&xx+s<=h[2]&&zz>=h[1]&&zz+s<=h[3])continue;
  const tris=plan.special.get(n)||[n,n+c,n+1,n+1,n+c,n+c+1];
  for(let t=0;t<tris.length;t+=3){
   const a=tris[t]*3,b=tris[t+1]*3,d=tris[t+2]*3,ax=p[a],az=p[a+2],bx=p[b]-ax,bz=p[b+2]-az,dx=p[d]-ax,dz=p[d+2]-az;
   const det=bx*dz-bz*dx;if(Math.abs(det)<1e-12)continue;
   const qx=x-ax,qz=z-az,wb=(qx*dz-qz*dx)/det,wd=(bx*qz-bz*qx)/det,wa=1-wb-wd;
   if(Math.min(wa,wb,wd)>=-1e-8)best=Math.max(best,wa*p[a+1]+wb*p[b+1]+wd*p[d+1]);
  }
 }
 return best===-Infinity?NaN:best;
}

export function stitchedOuterGeometry(THREE,outer,plan){
 const e=outer.extent,p=plan.positions,uv=new Float32Array(p.length/3*2);
 for(let i=0;i<p.length/3;i++){uv[2*i]=(p[3*i]-e[0])/(e[2]-e[0]);uv[2*i+1]=1-(p[3*i+2]-e[1])/(e[3]-e[1]);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setIndex(plan.indices);g.computeVertexNormals();return g;
}

// MAYOR-353: common area-weighted normals on the exact shared DEM boundary.
// This changes lighting only, never elevation or the source support polygon.
export function blendStitchedBoundaryNormals(innerGeometry,outerGeometry,inner,plan){
 const h=inner.extent,fs=inner.step,ip=innerGeometry.attributes.position.array,op=outerGeometry.attributes.position.array;
 const n=2*(inner.cols+inner.rows-2),pairs=[],outerByKey=new Map(),im=new Map(),om=new Map();
 const key=(x,z)=>`${Math.round((x-h[0])/fs)},${Math.round((z-h[1])/fs)}`;
 for(let i=0;i<op.length/3;i++){const x=op[3*i],z=op[3*i+2];if(x>=h[0]&&x<=h[2]&&z>=h[1]&&z<=h[3]&&(x===h[0]||x===h[2]||z===h[1]||z===h[3]))outerByKey.set(key(x,z),i);}
 for(let j=0;j<inner.rows;j++)for(let i=0;i<inner.cols;i++){if(i&&j&&i!==inner.cols-1&&j!==inner.rows-1)continue;const a=j*inner.cols+i,b=outerByKey.get(`${i},${j}`);if(b===undefined||Math.abs(ip[3*a+1]-op[3*b+1])>1e-5)return 0;im.set(a,pairs.length);om.set(b,pairs.length);pairs.push([a,b]);}
 if(pairs.length!==n||pairs.length!==plan.stats.boundaryVertices)return 0;
 const sums=new Float64Array(n*3);
 const accumulate=(g,map)=>{const p=g.attributes.position.array,idx=g.index.array;for(let k=0;k<idx.length;k+=3){const a=idx[k],b=idx[k+1],c=idx[k+2],m=[map.get(a),map.get(b),map.get(c)];if(m.every(i=>i===undefined))continue;const u=3*a,v=3*b,w=3*c,ax=p[v]-p[u],ay=p[v+1]-p[u+1],az=p[v+2]-p[u+2],bx=p[w]-p[u],by=p[w+1]-p[u+1],bz=p[w+2]-p[u+2];const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;for(const i of m)if(i!==undefined){sums[3*i]+=x;sums[3*i+1]+=y;sums[3*i+2]+=z;}}};
 accumulate(innerGeometry,im);accumulate(outerGeometry,om);
 const normals=[];for(let i=0;i<n;i++){const x=sums[3*i],y=sums[3*i+1],z=sums[3*i+2],l=Math.hypot(x,y,z);if(!Number.isFinite(l)||l===0||y<=0)return 0;normals.push([x/l,y/l,z/l]);}
 pairs.forEach(([a,b],i)=>{innerGeometry.attributes.normal.setXYZ(a,...normals[i]);outerGeometry.attributes.normal.setXYZ(b,...normals[i]);});
 innerGeometry.attributes.normal.needsUpdate=true;outerGeometry.attributes.normal.needsUpdate=true;return n;
}

// For fallback walking/proxy contacts, prefer the mesh sampler. Do not invent a
// contact by falling back to bilinear where the exact sampler rejects a point.
export function sampleRenderedContact(relief,x,z){
 const sample=typeof relief?.surfaceHeightAtLocal==='function'?relief.surfaceHeightAtLocal:relief?.heightAtLocal;
 return typeof sample==='function'?sample(x,z):NaN;
}

// MAYOR-373: use surveyed outer scarp points to split exterior DEM triangles.
// Preserve the existing fine-grid seam, all its vertices, every existing
// source height and protected routes/walls/trees/buildings. No extrapolation
// of the line or reconstruction of vertical faces from a height field.
export function refineOuterScarpPlan(outer,plan,data,walks,buildPlan,buildSegmentPlan=null,{reach=250,outsideReach=null}={}){
 if(!plan||typeof buildPlan!=='function')return plan;
 const {cols,rows,step,extent}=outer,h=plan.hole;
 const pad=step;
 const bounds=[Math.max(extent[0],h[0]-reach),Math.max(extent[1],h[1]-reach),Math.min(extent[2],h[2]+reach),Math.min(extent[3],h[3]+reach)];
 const allowed=k=>{
  const x=extent[0]+(k%cols)*step,z=extent[1]+Math.floor(k/cols)*step;
  const outside=outsideReach===null||x+step<=h[0]-outsideReach||x>=h[2]+outsideReach||z+step<=h[1]-outsideReach||z>=h[3]+outsideReach;
  return outside&&!plan.special.has(k)&&(x+step<=h[0]-pad||x>=h[2]+pad||z+step<=h[1]-pad||z>=h[3]+pad);
 };
 // The stitched coarse mesh has the existing -5cm rendering offset.
 const grid={...outer,heights:Float32Array.from(outer.heights,(_,i)=>plan.positions[3*i+1])};
 const refinement=buildPlan(grid,data,walks,{bounds,cellAllowed:allowed});
 const measured=(refinement?.selected||[]).filter(q=>allowed(Math.floor(q.key/2)));
 // Keep all admitted survey vertices; only add derived controls in untouched triangles.
 const occupied=new Set(measured.map(q=>q.key));
 const expanded=typeof buildSegmentPlan==='function'?buildSegmentPlan(grid,data,walks,buildPlan,{bounds,cellAllowed:allowed}):null;
 const derived=(expanded?.selected||[]).filter(q=>q.sourceKind==='segment-interpolated'&&!occupied.has(q.key)&&allowed(Math.floor(q.key/2)));
 const selected=[...measured,...derived];
 const stats={controls:refinement?.controls.length||0,selected:selected.length,projectedTriangleAreaM2:selected.length*step*step/2,rejected:refinement?.rejected||{},bySector:{},measured:true,selectedMeasured:measured.length,selectedDerived:derived.length,derivedSourceSpanM:derived.reduce((n,q)=>n+q.sourceSpanM,0),derivedProjectedAreaM2:derived.length*step*step/2};
 const lookup=new Map(selected.map(q=>[q.key,q]));
 if(!selected.length)return {...plan,outerScarp:stats};
 const positions=Array.from(plan.positions),indices=[],special=new Map(plan.special);
 for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
  const x=extent[0]+i*step,z=extent[1]+j*step,k=j*cols+i;
  if(x>=h[0]&&x+step<=h[2]&&z>=h[1]&&z+step<=h[3])continue;
  if(plan.special.has(k)){indices.push(...plan.special.get(k));continue;}
  const original=[[k,k+cols,k+1],[k+1,k+cols,k+cols+1]],cell=[];
  let changed=false;
  for(let side=0;side<2;side++){
   const tri=original[side],q=lookup.get(2*k+side);
   if(!q){cell.push(...tri);continue;}
   const id=positions.length/3,[px,pz,py]=q.p;positions.push(px,py,pz);
   cell.push(tri[0],tri[1],id,tri[1],tri[2],id,tri[2],tri[0],id);changed=true;
   const sector=(pz<(h[1]+h[3])/2?'north':'south')+'-'+(px<(h[0]+h[2])/2?'west':'east');
   stats.bySector[sector]=(stats.bySector[sector]||0)+1;
  }
  if(changed)special.set(k,cell);indices.push(...cell);
 }
 return {...plan,positions:new Float32Array(positions),indices,special,outerScarp:stats,outerScarpControls:selected.map(q=>({key:q.key,p:q.p,before:q.before,sourceKind:q.sourceKind||'measured',sourceLine:q.sourceLine??q.li,sourcePoint:q.sourceKind==='segment-interpolated'?null:q.pi,sourceSegment:q.sourceSegment??null,sourceT:q.sourceT??null}))};
}


// MAYOR-375: regional valley relief. A second disjoint cell band preserves the
// complete published near-town mesh, with no invented elevations or extrapolation.
export function extendOuterScarpPlan(outer,plan,data,walks,buildPlan,buildSegmentPlan){
 const near=refineOuterScarpPlan(outer,plan,data,walks,buildPlan,buildSegmentPlan);
 if(!near?.outerScarp)return near;
 const far=refineOuterScarpPlan(outer,near,data,walks,buildPlan,buildSegmentPlan,{reach:500,outsideReach:250});
 const a=near.outerScarp,b=far.outerScarp;
 const sumMap=(x,y)=>Object.fromEntries([...new Set([...Object.keys(x||{}),...Object.keys(y||{})])].map(k=>[k,(x?.[k]||0)+(y?.[k]||0)]));
 const nearControls=near.outerScarpControls||[],farControls=b.selected?(far.outerScarpControls||[]):[];
 const stats={...a,controls:a.controls+b.controls,selected:a.selected+b.selected,projectedTriangleAreaM2:a.projectedTriangleAreaM2+b.projectedTriangleAreaM2,selectedMeasured:a.selectedMeasured+b.selectedMeasured,selectedDerived:a.selectedDerived+b.selectedDerived,derivedSourceSpanM:a.derivedSourceSpanM+b.derivedSourceSpanM,derivedProjectedAreaM2:a.derivedProjectedAreaM2+b.derivedProjectedAreaM2,bySector:sumMap(a.bySector,b.bySector),rejected:sumMap(a.rejected,b.rejected),valleyBand:{reachM:500,priorReachM:250,...b}};
 return {...far,outerScarp:stats,outerScarpControls:[...nearControls,...farControls]};
}
