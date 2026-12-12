// MAYOR-380: recovered MAYOR-348 study on current seam topology. alternate quad diagonal only where independent existing DBGT 2014 scarp controls support it.
// No DEM vertices move; no survey is invented. Keep all prior splits and conservatively protect registered features.
export function sourceDiagonalPlan(grid,data,walks,prior){
 const {cols,rows,step,extent:e,heights:h}=grid;
 const out={cells:new Set(),diagnostics:{considered:0,protected:0,priorSplit:0,ambiguous:0,insufficient:0,rejected:0,accepted:0,areaM2:0,controls:0,beforeSquared:0,afterSquared:0}};
 const d=out.diagnostics,routeLines=(walks?.routes||[]).map(r=>r?.points).filter(Array.isArray);
 const usable=routeLines.some(r=>r.some((b,i)=>i>0&&[r[i-1]?.[0],r[i-1]?.[1],b?.[0],b?.[1]].every(Number.isFinite)&&Math.hypot(b[0]-r[i-1][0],b[1]-r[i-1][1])>1e-8));
 if(!usable||!Array.isArray(data?.volumes)||!Array.isArray(data?.scarps)||!Array.isArray(data?.trees_measured))return out;
 const blocked=new Set(),groups=new Map();
 const mark=(x0,z0,x1,z1,pad)=>{if(![x0,z0,x1,z1].every(Number.isFinite))return;
  for(let j=Math.max(0,Math.floor((Math.min(z0,z1)-pad-e[1])/step));j<=Math.min(rows-2,Math.floor((Math.max(z0,z1)+pad-e[1])/step));j++)
   for(let i=Math.max(0,Math.floor((Math.min(x0,x1)-pad-e[0])/step));i<=Math.min(cols-2,Math.floor((Math.max(x0,x1)+pad-e[0])/step));i++)blocked.add(j*cols+i);
 };
 for(const v of data.volumes){const r=v.ring;if(!Array.isArray(r)||!r.length)continue;const xs=r.map(q=>q[0]),zs=r.map(q=>q[1]);mark(Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs),2);}
 for(const line of [...routeLines,...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.bridge_edges||[])])
  if(Array.isArray(line))for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i];mark(a?.[0],a?.[1],b?.[0],b?.[1],3);}
 for(const q of data.trees_measured)mark(q?.[0],q?.[1],q?.[0],q?.[1],1.5);
 for(const line of data.scarps)if(Array.isArray(line))for(const q of line){
  if(!Array.isArray(q)||q.length<3||!q.slice(0,3).every(Number.isFinite))continue;
  const u=(q[0]-e[0])/step,v=(q[1]-e[1])/step,i=Math.floor(u),j=Math.floor(v);
  if(i<1||j<1||i>=cols-2||j>=rows-2)continue;
  const a=u-i,b=v-j;if(Math.min(a,b,1-a,1-b)<.05)continue;
  const k=j*cols+i;if(!groups.has(k))groups.set(k,[]);groups.get(k).push({a,b,y:q[2]});
 }
 for(const [k,raw] of groups){
  d.considered++;
  if(blocked.has(k)){d.protected++;continue;}
  if(prior?.lookup?.has(k*2)||prior?.lookup?.has(k*2+1)){d.priorSplit++;continue;}
  const pts=[];let ambiguous=false;
  for(const q of raw){const p=pts.find(p=>Math.hypot(p.a-q.a,p.b-q.b)*step<.01);if(p){if(Math.abs(p.y-q.y)>.25)ambiguous=true;}else pts.push(q);}
  if(ambiguous){d.ambiguous++;continue;}
  if(pts.length<2){d.insufficient++;continue;}
  const A=h[k],B=h[k+1],C=h[k+cols],D=h[k+cols+1];
  if(![A,B,C,D].every(Number.isFinite)||Math.max(Math.abs(D-A)/(Math.SQRT2*step),Math.abs(A-B)/step,Math.abs(A-C)/step,Math.abs(D-B)/step,Math.abs(D-C)/step,Math.abs(B-C)/(Math.SQRT2*step))>8){d.rejected++;continue;}
  let before=0,after=0,ok=true;
  for(const {a,b,y} of pts){
   const old=a+b<=1?A+(B-A)*a+(C-A)*b:D+(C-D)*(1-a)+(B-D)*(1-b);
   const alt=a>=b?A+(B-A)*a+(D-B)*b:A+(C-A)*b+(D-C)*a;
   const er=Math.abs(old-y),nr=Math.abs(alt-y);before+=er*er;after+=nr*nr;if(nr>er+.15)ok=false;
  }
  if(!ok||Math.sqrt(before/pts.length)-Math.sqrt(after/pts.length)<.35){d.rejected++;continue;}
  out.cells.add(k);d.accepted++;d.areaM2+=step*step;d.controls+=pts.length;d.beforeSquared+=before;d.afterSquared+=after;
 }
 return out;
}
