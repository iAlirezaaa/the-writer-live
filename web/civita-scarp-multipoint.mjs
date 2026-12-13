import {deriveScarpSegmentControls} from './civita-scarp-segments.mjs?v=mayor377-index';
// MAYOR-389. Only subdivide an already protected, admitted DBGT triangle.
// Retain the original fan centre, all existing vertices and all boundary edges.
// No external elevation correction, new cliff footprint or inferred datum.
const ids=(g,key)=>{const k=Math.floor(key/2);return key%2?[k+1,k+g.cols,k+g.cols+1]:[k,k+g.cols,k+1];};
const point=(g,i)=>[g.extent[0]+i%g.cols*g.step,g.extent[1]+Math.floor(i/g.cols)*g.step,g.heights[i]];
const bary=(p,a,b,c)=>{const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(d)<1e-10)return null;const u=((b[1]-c[1])*(p[0]-c[0])+(c[0]-b[0])*(p[1]-c[1]))/d,v=((c[1]-a[1])*(p[0]-c[0])+(a[0]-c[0])*(p[1]-c[1]))/d;return [u,v,1-u-v];};
const sample=(parts,p)=>{for(const t of parts){const w=bary(p,...t);if(w&&Math.min(...w)>=-1e-8)return w.reduce((s,v,i)=>s+v*t[i][2],0);}return NaN;};
const fan=(a,b,c,p)=>[[a,b,p],[b,c,p],[c,a,p]];
const area=([a,b,c])=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
const valid=p=>Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite);
export function planAdditionalScarpControls(grid,selected,data,guards=[]){
 const by=new Map(selected.map(q=>[q.key,{q,raw:[],all:new Map()}]));
 const keyAt=p=>{const u=(p[0]-grid.extent[0])/grid.step,v=(p[1]-grid.extent[1])/grid.step,i=Math.floor(u),j=Math.floor(v);if(i<0||j<0||i>=grid.cols-1||j>=grid.rows-1)return -1;return 2*(j*grid.cols+i)+(u-i+v-j<=1?0:1);};
 const add=(p,raw)=>{if(!valid(p))return;const cell=by.get(keyAt(p));if(!cell)return;const q=p.slice(0,3);cell.all.set(q.join(','),q);if(raw)cell.raw.push({p:q,...raw});};
 for(const [line,ps] of (data.scarps||[]).entries())for(const [index,p] of ps.entries())add(p,{line,index});
 for(const g of guards)add(g.p||[g.x,g.z,g.sourceY],null);
 const out=new Map();
 for(const [key,{q,raw,all}] of by){
  if(!valid(q.p)||q.secondary)continue;
  const tri=ids(grid,key).map(i=>point(grid,i)),old=fan(...tri,q.p);
  all.set(q.p.join(','),q.p);
  const points=[...all.values()],xy=new Map();let ambiguous=false;
  for(const p of points){const k=p.slice(0,2).join(','),v=xy.get(k)||[p[2],p[2]];v[0]=Math.min(v[0],p[2]);v[1]=Math.max(v[1],p[2]);xy.set(k,v);if(v[1]-v[0]>.25)ambiguous=true;}
  if(ambiguous)continue;
  const before=points.map(p=>Math.abs(sample(old,p)-p[2]));if(!before.every(Number.isFinite))continue;
  let best=null;
  for(const {p,line,index} of raw){
   const error=Math.abs(sample(old,p)-p[2]);if(!(error>=.75&&error<=6))continue;
   const partIndex=old.findIndex(t=>{const w=bary(p,...t);return w&&Math.min(...w)>=.14;});if(partIndex<0)continue;
   const t=old[partIndex];if(t.some(v=>Math.abs(v[2]-p[2])/Math.hypot(v[0]-p[0],v[1]-p[1])>8))continue;
   const parts=old.flatMap((v,i)=>i===partIndex?fan(...v,p):[v]);
   const after=points.map(v=>Math.abs(sample(parts,v)-v[2]));if(after.some((v,i)=>!Number.isFinite(v)||v>before[i]+.05+1e-9))continue;
   const score=before.reduce((s,v,i)=>s+v*v-after[i]*after[i],0);if(score<=0||best&&score<=best.score)continue;
   best={p,line,index,partIndex,parts,score,priorError:error,affectedAreaM2:area(t),guardCount:points.length,maxGuardIncreaseM:Math.max(...after.map((v,i)=>v-before[i]))};
  }
  if(best)out.set(key,best);
 }
 return out;
}
function stats(extra,grid){const rows=[...extra.values()];return {selected:rows.length,originalTriangleAreaM2:rows.length*grid.step**2/2,affectedAreaM2:rows.reduce((s,q)=>s+q.affectedAreaM2,0),maxPriorErrorM:rows.reduce((s,q)=>Math.max(s,q.priorError),0),maxGuardIncreaseM:rows.reduce((s,q)=>Math.max(s,q.maxGuardIncreaseM),0),source:'Regione Lazio DBGT 2014 CC BY 4.0'};}
export function refineInnerScarpMultiPlan(grid,plan,data){
 if(!plan||plan.multiControl)return plan;
 const extra=planAdditionalScarpControls(grid,plan.selected,data,plan.controls);
 const selected=plan.selected.map(q=>{const s=extra.get(q.key);return s?{...q,secondary:s,parts:s.parts}:q;});
 return {...plan,selected,lookup:new Map(selected.map(q=>[q.key,q])),multiControl:stats(extra,grid)};
}
export function scarpFanIndices(a,b,c,primary,secondary,partIndex){
 if(primary===undefined)return [a,b,c];const parts=fan(a,b,c,primary);
 return parts.flatMap((t,i)=>secondary!==undefined&&i===partIndex?fan(...t,secondary).flat():t);
}
export function refineOuterScarpMultiPlan(outer,plan,data){
 if(!plan?.outerScarpControls||plan.multiControl)return plan;
 const grid={...outer,heights:Float32Array.from(outer.heights,(_,i)=>plan.positions[3*i+1])};
 const h=plan.hole,e=outer.extent,bounds=[Math.max(e[0],h[0]-500),Math.max(e[1],h[1]-500),Math.min(e[2],h[2]+500),Math.min(e[3],h[3]+500)];
 const guards=deriveScarpSegmentControls(grid,data,{allowMeasuredCells:true,bounds});
 const extra=planAdditionalScarpControls(grid,plan.outerScarpControls,data,guards),positions=Array.from(plan.positions),special=new Map(plan.special),replace=new Map(),accepted=new Map();
 for(const q of plan.outerScarpControls){
  const s=extra.get(q.key);if(!s)continue;const cell=Math.floor(q.key/2),old=special.get(cell);if(!old)continue;
  const corners=ids(grid,q.key),p=q.p,primary=[...new Set(old)].find(i=>i>=outer.cols*outer.rows&&positions[3*i]===Math.fround(p[0])&&positions[3*i+1]===Math.fround(p[2])&&positions[3*i+2]===Math.fround(p[1]));
  if(primary===undefined)continue;
  const target=fan(...corners,primary)[s.partIndex],k=target.join(',');let at=-1;
  for(let i=0;i<old.length;i+=3)if(old.slice(i,i+3).join(',')===k){at=i;break;}
  if(at<0||replace.has(k))continue;
  const id=positions.length/3;positions.push(s.p[0],s.p[2],s.p[1]);const next=fan(...target,id).flat();
  special.set(cell,[...old.slice(0,at),...next,...old.slice(at+3)]);replace.set(k,next);accepted.set(q.key,s);
 }
 const indices=[],seen=new Set();for(let i=0;i<plan.indices.length;i+=3){const t=plan.indices.slice(i,i+3),k=t.join(',');if(replace.has(k)){if(seen.has(k))return plan;seen.add(k);indices.push(...replace.get(k));}else indices.push(...t);}
 if(seen.size!==replace.size)return plan;
 const multiControl=stats(accepted,grid);
 return {...plan,positions:new Float32Array(positions),indices,special,multiControl,outerScarp:{...plan.outerScarp,multiControl},additionalControls:[...accepted].map(([key,s])=>({key,...s}))};
}
