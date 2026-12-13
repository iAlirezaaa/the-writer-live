// MAYOR-394 — read-only evidence for terrace reconstruction, not a terrace model.
// Exact clipping against the current convex OSM garden outline. Coordinates are
// the existing local survey frame. No new elevation, vegetation, or wall inferred.
const EPS=1e-8;
const side=(a,b,p)=>(b[0]-a[0])*(p[2]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const signedArea=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function convexRing(ring){
 if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw new TypeError('Invalid garden ring');
 const r=ring.slice(0,-1).map(p=>p.slice());
 if(ring[0].some((v,i)=>v!==ring.at(-1)[i])||r.length<3)throw new TypeError('Unclosed garden ring');
 const area=signedArea(r),sign=Math.sign(area);
 if(!sign||r.some((a,i)=>sign*side(a,r[(i+1)%r.length],[r[(i+2)%r.length][0],0,r[(i+2)%r.length][1]])<=EPS))throw new TypeError('Garden evidence requires a strictly convex outline');
 return {r,sign,area:Math.abs(area),bounds:[Math.min(...r.map(p=>p[0])),Math.min(...r.map(p=>p[1])),Math.max(...r.map(p=>p[0])),Math.max(...r.map(p=>p[1]))]};
}
function clip(points,r,sign){
 let out=points;
 for(let i=0;i<r.length&&out.length;i++){
  const a=r[i],b=r[(i+1)%r.length],next=[];
  for(let j=0;j<out.length;j++){
   const p=out[j],q=out[(j+1)%out.length],u=sign*side(a,b,p),v=sign*side(a,b,q),inside=u>=-EPS,other=v>=-EPS;
   if(inside)next.push(p);
   if(inside!==other&&Math.abs(u-v)>EPS)next.push(mix(p,q,Math.max(0,Math.min(1,u/(u-v)))));
  }
  out=next;
 }
 return out;
}
const areaXZ=ps=>Math.abs(signedArea(ps.map(p=>[p[0],p[2]])));
export function auditGardenSurface(geometry,ring){
 const {r,sign,area,bounds}=convexRing(ring),p=geometry?.attributes?.position,index=geometry?.index;
 if(!p||p.itemSize!==3||(index?.count??p.count)%3)throw new TypeError('Invalid installed terrain triangle buffer');
 const bins={under10:0,from10to25:0,from25to45:0,over45:0};
 let total=0,min=Infinity,max=-Infinity,triangles=0,largest=0;
 const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)];
 for(let i=0,n=index?.count??p.count;i<n;i+=3){
  const t=[0,1,2].map(j=>vertex(index?index.getX(i+j):i+j));
  if(t.some(v=>!v.every(Number.isFinite)))throw new TypeError('Nonfinite installed terrain vertex');
  if(Math.max(...t.map(v=>v[0]))<bounds[0]||Math.min(...t.map(v=>v[0]))>bounds[2]||Math.max(...t.map(v=>v[2]))<bounds[1]||Math.min(...t.map(v=>v[2]))>bounds[3])continue;
  const polygon=clip(t,r,sign);if(polygon.length<3)continue;
  const a=areaXZ(polygon);if(a<EPS)continue;
  const u=t[1].map((v,j)=>v-t[0][j]),v=t[2].map((v,j)=>v-t[0][j]);
  const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const slope=Math.atan2(Math.hypot(normal[0],normal[2]),Math.abs(normal[1]))*180/Math.PI;
  const k=slope<10?'under10':slope<25?'from10to25':slope<45?'from25to45':'over45';
  bins[k]+=a;total+=a;triangles++;largest=Math.max(largest,a);
  min=Math.min(min,...polygon.map(v=>v[1]));max=Math.max(max,...polygon.map(v=>v[1]));
 }
 return {outlineAreaM2:area,coveredAreaM2:total,coverageDifferenceM2:total-area,triangles,largestTriangleAreaM2:largest,slopeAreaM2:bins,minY:Number.isFinite(min)?min:null,maxY:Number.isFinite(max)?max:null,reliefM:Number.isFinite(min)?max-min:null,classification:'installed-model-triangles-not-independent-survey'};
}
// Segment clipping retains source XYZ values; MSOS_SUP is a reference surface
// boundary, not proof that each line is a crest or that either side is flat.
export function auditGardenSourceLines(data,ring){
 const {r,sign}=convexRing(ring),out=[];
 for(const key of ['retaining_walls','boundary_walls','scarps'])for(const [sourceIndex,line] of (data[key]||[]).entries()){
  let lengthM=0,min=Infinity,max=-Infinity,segments=0;
  for(let i=1;i<line.length;i++){
   const a=line[i-1],b=line[i];if(!a?.slice(0,3).every(Number.isFinite)||!b?.slice(0,3).every(Number.isFinite)||a.length<3||b.length<3)continue;
   const p=[a[0],a[2],a[1]],q=[b[0],b[2],b[1]];
   let lo=0,hi=1;
   for(let j=0;j<r.length;j++){
    const u=sign*side(r[j],r[(j+1)%r.length],p),v=sign*side(r[j],r[(j+1)%r.length],q);
    if(u<-EPS&&v<-EPS){lo=1;hi=0;break;}
    if(u<-EPS)lo=Math.max(lo,u/(u-v));else if(v<-EPS)hi=Math.min(hi,u/(u-v));
   }
   if(hi-lo<=EPS)continue;
   const length=Math.hypot(b[0]-a[0],b[1]-a[1])*(hi-lo);if(length<=EPS)continue;
   const y0=mix(p,q,lo)[1],y1=mix(p,q,hi)[1];lengthM+=length;min=Math.min(min,y0,y1);max=Math.max(max,y0,y1);segments++;
  }
  if(segments)out.push({sourceLayer:key,sourceIndex,segments,lengthM,minY:min,maxY:max});
 }
 return {lines:out,context:auditGardenWallContext(data,ring),classification:'local-array-indices-reference-lines-not-verified-terrace-crests'};
}

// MAYOR-401: nearby measured XYZ context, no inferred terrace or new geometry.
export function auditGardenWallContext(data,ring,margin=12){
 if(!Number.isFinite(margin)||margin<0||margin>20)throw new RangeError('Garden context margin must be within 0–20 m');
 if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))||ring[0].some((v,i)=>v!==ring.at(-1)[i]))throw new TypeError('Invalid closed garden outline');
 const r=ring.slice(0,-1),area=r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p[0]*q[1]-p[1]*q[0];},0),sgn=Math.sign(area);
 if(!sgn)throw new TypeError('Degenerate garden outline');
 const edges=r.map((p,i)=>{const q=r[(i+1)%r.length],dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);if(!len)throw new TypeError('Repeated garden vertex');return v=>sgn*(dx*(v[1]-p[1])-dz*(v[0]-p[0]))/len;});
 if(edges.some(fn=>r.some(p=>fn(p)<-1e-8)))throw new TypeError('Convex outline required');
 const rows=[];
 for(const sourceLayer of ['retaining_walls','boundary_walls','scarps'])for(const [sourceIndex,line] of (data[sourceLayer]||[]).entries()){
  let lengthM=0,minY=Infinity,maxY=-Infinity,segments=0,insideLengthM=0;
  const interval=(a,b,padding)=>{
   let lo=0,hi=1;
   for(const edge of edges){
    const u=edge(a)+padding,v=edge(b)+padding;
    if(u<0&&v<0)return null;
    if(u<0)lo=Math.max(lo,u/(u-v));else if(v<0)hi=Math.min(hi,u/(u-v));
   }
   return hi-lo>1e-9?[lo,hi]:null;
  };
  for(let i=1;i<line.length;i++){
   const a=line[i-1],b=line[i];
   if(!Array.isArray(a)||!Array.isArray(b)||a.length<3||b.length<3||!a.slice(0,3).every(Number.isFinite)||!b.slice(0,3).every(Number.isFinite))continue;
   const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1e-9)continue;
   const c=interval(a,b,margin);if(!c)continue;
   const d=interval(a,b,0);if(d)insideLengthM+=len*(d[1]-d[0]);
   const heights=c.map(t=>a[2]+(b[2]-a[2])*t);
   minY=Math.min(minY,...heights);maxY=Math.max(maxY,...heights);lengthM+=len*(c[1]-c[0]);segments++;
  }
  if(segments)rows.push({sourceLayer,sourceIndex,segments,lengthM,insideLengthM,minY,maxY});
 }
 return {marginM:margin,marginShape:'convex-offset-halfplanes-not-round-buffer',rows,classification:'adjacent-survey-lines-not-verified-terrace-levels'};
}
