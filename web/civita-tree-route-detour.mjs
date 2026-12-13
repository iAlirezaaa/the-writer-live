/* Source-positioned tree avoidance; interpretive route, no new measured path. */
export function routeAroundMeasuredRoot(network,data,heightAt){
 // MAYOR-399: derived circulation fix for a mapped DBGT root; never move the tree.
 // Row identity is snapshot-specific, so fail closed on a changed source.
 const root=data?.trees_measured?.[522],radius=.4,walkRadius=.35;
 const noChange=(status,extra={})=>({network,status,changedRoutes:0,...extra});
 if(!network?.routes||!root||Math.abs(root[0]+28.53)>1e-6||Math.abs(root[1]-7.61)>1e-6||typeof heightAt!=='function')return noChange('source-or-surface-unavailable');
 const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 const segdist=(p,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);};
 const localLines=line=>line.slice(1).some((b,i)=>segdist(root,line[i],b)<8);
 const rings=(data.volumes||[]).map(v=>v.ring).filter(r=>localLines([...r,r[0]]));
 const lines=[...(data.boundary_walls||[]),...(data.retaining_walls||[]),...(data.scarps||[])].filter(localLines);
 const otherRoots=(data.trees_measured||[]).filter((r,i)=>i!==522&&dist(r,root)<8);
 const inside=(p,r)=>{let b=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],c=r[j];if((a[1]>p[1])!==(c[1]>p[1])&&p[0]<(c[0]-a[0])*(p[1]-a[1])/(c[1]-a[1])+a[0])b=!b;}return b;};
 const freeDistance=p=>{let min=Infinity;for(const r of rings){if(inside(p,r))return 0;for(let i=0;i<r.length;i++)min=Math.min(min,segdist(p,r[i],r[(i+1)%r.length]));}for(const l of lines)for(let i=1;i<l.length;i++)min=Math.min(min,segdist(p,l[i-1],l[i]));for(const r of otherRoots)min=Math.min(min,dist(p,r)-radius);return min;};
 let maxShift=0,minRoot=Infinity,minSource=Infinity,maxGrade=0,changedRoutes=0;const changedIndices=[];
 const routes=network.routes.slice();
 for(const [ri,r] of network.routes.entries()){
  if(r.deck||!r.points.slice(1).some((b,j)=>segdist(root,r.points[j],b)<.8))continue;
  const points=[];
  for(let j=1;j<r.points.length;j++){
   const a=r.points[j-1],b=r.points[j],local=segdist(root,a,b)<3;
   const n=local?Math.max(1,Math.ceil(dist(a,b)/.16)):1;
   for(let k=0;k<n;k++){
    const t=k/n,p=a.map((v,i)=>v+(b[i]-v)*t),old=p[0],weight=Math.max(0,Math.min(1,(2-Math.abs(p[1]-root[1]))/1.2));
    if(local&&weight>0){p[0]+=Math.max(0,root[0]+1.02-p[0])*weight;const shift=p[0]-old;maxShift=Math.max(maxShift,shift);p[2]=Math.max(0,p[2]-shift-.2);}
    points.push(p);
   }
  }
  points.push([...r.points.at(-1)]);
  if(dist(points[0],r.points[0])>1e-8||dist(points.at(-1),r.points.at(-1))>1e-8)return noChange('hub-overlap',{route:ri});
  for(let j=1;j<points.length;j++){
   const a=points[j-1],b=points[j],rootD=segdist(root,a,b);
   minRoot=Math.min(minRoot,rootD);
   if(rootD<.9)return noChange('root-clearance-failed',{route:ri,rootD});
   if(rootD>=3)continue;
   let safe=Infinity,previousY=null;const n=Math.max(1,Math.ceil(dist(a,b)/.08)),step=dist(a,b)/n;
   for(let k=0;k<=n;k++){
    const t=k/n,p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],fd=freeDistance(p),y=heightAt(...p);
    if(!Number.isFinite(y)||fd<.55)return noChange('survey-clearance-or-height-failed',{route:ri,fd});
    if(previousY!==null&&step>1e-8){const grade=Math.abs(y-previousY)/step;maxGrade=Math.max(maxGrade,grade);if(grade>.9)return noChange('grade-failed',{route:ri,grade});}
    previousY=y;safe=Math.min(safe,fd);
   }
   minSource=Math.min(minSource,safe);
   // Cap lateral room for the entire segment, including between samples.
   const cap=Math.max(0,Math.min(rootD-radius-walkRadius+.8,safe-.05-walkRadius+.8));
   a[2]=Math.min(a[2],cap);b[2]=Math.min(b[2],cap);
  }
  const length=points.slice(1).reduce((n,b,i)=>n+dist(points[i],b),0);
  routes[ri]={...r,points,length};changedRoutes++;changedIndices.push(ri);
 }
 return changedRoutes?{network:{...network,routes},status:'derived-detour',changedRoutes,changedIndices,minRoot,maxShift,minSource,maxGrade,rootRadiusProxy:radius,walkerRadiusProxy:walkRadius}:noChange('no-centreline-conflict');
}
