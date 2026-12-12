import {SCARP_CONTROL_BOUNDS,scarpSpatialLookup} from './civita-scarp-refinement.mjs?v=mayor377-index';
// MAYOR-258: preserve surveyed control cells; interpolate only along existing DBGT scarp segments.
// Interpolated positions are NOT independent measurements and may not describe vertical surfaces.
export function deriveScarpSegmentControls(grid,data,{allowMeasuredCells=false,bounds=SCARP_CONTROL_BOUNDS,spatialIndex=true}={}){
 const {step,cols,rows,extent}=grid,lines=data.scarps||[];
 const keyAt=(x,z)=>{const u=(x-extent[0])/step,v=(z-extent[1])/step,i=Math.floor(u),j=Math.floor(v);return i>=1&&j>=1&&i<cols-2&&j<rows-2?2*(j*cols+i)+((u-i)+(v-j)<=1?0:1):null;};
 const measured=new Set(),coincident=new Map(),occupied=new Map();
 for(const line of lines)for(const p of line){if(!p?.slice(0,3).every(Number.isFinite))continue;const k=keyAt(p[0],p[1]);if(k!==null)measured.add(k);const id=p[0]+','+p[1],range=coincident.get(id)||[p[2],p[2],p[0],p[1]];range[0]=Math.min(range[0],p[2]);range[1]=Math.max(range[1],p[2]);coincident.set(id,range);}
 const ambiguous=[...coincident.values()].filter(r=>r[1]-r[0]>.25);
 const ambiguousAt=spatialIndex?scarpSpatialLookup(ambiguous,r=>[r[2],r[3],r[2],r[3]]):()=>ambiguous;
 const inBounds=(x,z)=>x>=bounds[0]&&x<=bounds[2]&&z>=bounds[1]&&z<=bounds[3];
 const cutsAt=(cuts,a,b,origin)=>{const delta=b-a;if(Math.abs(delta)<1e-12)return;const lo=Math.min(a,b),hi=Math.max(a,b);for(let i=Math.floor((lo-origin)/step)+1;origin+i*step<hi-1e-9;i++){const t=(origin+i*step-a)/delta;if(t>1e-9&&t<1-1e-9)cuts.push(t);}};
 for(let li=0;li<lines.length;li++)for(let si=0;si<lines[li].length-1;si++){
  const a=lines[li][si],b=lines[li][si+1];if(!a?.slice(0,3).every(Number.isFinite)||!b?.slice(0,3).every(Number.isFinite))continue;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.25||Math.max(a[0],b[0])<bounds[0]||Math.min(a[0],b[0])>bounds[2]||Math.max(a[1],b[1])<bounds[1]||Math.min(a[1],b[1])>bounds[3])continue;
  if([a,b].some(p=>ambiguousAt(p[0],p[1],.01).some(r=>Math.hypot(p[0]-r[2],p[1]-r[3])<.01)))continue;
  const cuts=[0,1];cutsAt(cuts,a[0],b[0],extent[0]);cutsAt(cuts,a[1],b[1],extent[1]);cutsAt(cuts,a[0]+a[1],b[0]+b[1],extent[0]+extent[1]);
  for(const [axis,edge] of [[0,bounds[0]],[0,bounds[2]],[1,bounds[1]],[1,bounds[3]]]){const t=(edge-a[axis])/(b[axis]-a[axis]);if(t>1e-9&&t<1-1e-9)cuts.push(t);}
  cuts.sort((a,b)=>a-b);
  for(let i=1;i<cuts.length;i++){const span=length*(cuts[i]-cuts[i-1]);if(span<.25)continue;const t=(cuts[i]+cuts[i-1])/2,p=a.slice(0,3).map((v,j)=>v+(b[j]-v)*t),key=keyAt(p[0],p[1]);if(key===null||!inBounds(p[0],p[1])||(!allowMeasuredCells&&measured.has(key))||ambiguousAt(p[0],p[1],3).some(r=>Math.hypot(p[0]-r[2],p[1]-r[3])<3))continue;
   const u=(p[0]-extent[0])/step,v=(p[1]-extent[1])/step,fu=u-Math.floor(u),fv=v-Math.floor(v),weights=fu+fv<=1?[fu,fv,1-fu-fv]:[1-fu,1-fv,fu+fv-1];if(Math.min(...weights)<.14)continue;
   const q={p,key,line:li,segment:si,t,spanM:span};if(!occupied.has(key))occupied.set(key,[]);occupied.get(key).push(q);
  }
 }
 // Competing source segments in one cell are not disambiguated by an invented average.
 return [...occupied.values()].filter(q=>q.length===1).map(q=>q[0]);
}
export function createSegmentScarpPlan(grid,data,walks,basePlan,{bounds=SCARP_CONTROL_BOUNDS,cellAllowed=null}={}){
 if(!Array.isArray(walks?.routes)||!walks.routes.length||!Array.isArray(data?.scarps)||!data.scarps.length)return null;
 // Keep all previously accepted geometry; revisit only triangles whose source
 // endpoint controls were insufficient to create a safe interior split.
 const permitted=q=>!cellAllowed||cellAllowed(Math.floor(q.key/2));
 const original=deriveScarpSegmentControls(grid,data,{bounds}).filter(permitted),n=data.scarps.length;
 const baseline=basePlan(grid,{...data,scarps:[...data.scarps,...original.map(q=>[q.p])]},walks,{bounds,cellAllowed});if(!baseline)return null;
 const priorKeys=new Set(original.map(q=>q.key)),acceptedKeys=new Set(baseline.selected.map(q=>q.key));
 const extras=deriveScarpSegmentControls(grid,data,{allowMeasuredCells:true,bounds}).filter(q=>permitted(q)&&!priorKeys.has(q.key)&&!acceptedKeys.has(q.key));
 const derived=[...original,...extras];
 const expanded=extras.length?basePlan(grid,{...data,scarps:[...data.scarps,...derived.map(q=>[q.p])]},walks,{bounds,cellAllowed}):baseline;
 // Base plan tests all measured controls and protects routes, walls, trees and buildings.
 // Existing splits are never replaced, and no boundary vertex or datum is moved.
 const extraKeys=new Set(extras.map(q=>q.key));
 const additions=(expanded?.selected||[]).filter(q=>extraKeys.has(q.key)&&q.li>=n+original.length);
 const selected=[...baseline.selected,...additions];
 const plan={...baseline,selected,lookup:new Map(selected.map(q=>[q.key,q])),controls:expanded?.controls||baseline.controls};
 const selectedMeasured=plan.selected.filter(q=>q.li<n),selectedDerived=plan.selected.filter(q=>q.li>=n);
 for(const q of selectedDerived){const s=derived[q.li-n];q.sourceKind='segment-interpolated';q.sourceLine=s.line;q.sourceSegment=s.segment;q.sourceT=s.t;q.sourceSpanM=s.spanM;}
 for(const q of plan.controls){if(q.line>=n){const s=derived[q.line-n];q.sourceKind='segment-interpolated';q.sourceLine=s.line;q.sourceSegment=s.segment;q.sourceT=s.t;}}
 plan.sourceBreaklines={measuredControls:plan.controls.filter(q=>q.line<n).length,derivedControls:derived.length,selectedMeasured:selectedMeasured.length,selectedDerived:selectedDerived.length,selectedSourceSpanM:selectedDerived.reduce((s,q)=>s+q.sourceSpanM,0),revisitedMeasuredCells:extras.length,addedRevisitedCells:additions.length};
 return plan;
}
