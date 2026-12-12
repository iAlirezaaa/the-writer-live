// MAYOR-363: source-backed retaining-wall runs omitted by the legacy landscape envelope.
// Existing DBGT 2014 measured crest and source index are preserved; thickness, .45 m cap and support are interpretive.
// Admission thresholds are conservative engineering guards, not measurements. Never add speculative boundary walls.
export function planRegionalRetainingWalls(data,heightAt,surfaceHeightAt,walks,legacy=[-520,-300,330,330],envelope=[-700,-500,530,500]){
 const inside=(p,e)=>p[0]>e[0]&&p[0]<e[2]&&p[1]>e[1]&&p[1]<e[3];
 const lines=[],indices=[],stats={considered:0,accepted:0,lengthM:0,invalid:0,ground:0,protected:0,buried:0};
 if(typeof heightAt!=='function'||typeof surfaceHeightAt!=='function'||!Array.isArray(data?.retaining_walls)||!Array.isArray(data?.volumes)||!Array.isArray(data?.bridge_edges)||!Array.isArray(data?.paths)||!Array.isArray(walks?.routes)||!walks.routes.length)return {lines,indices,stats};
 const validRoutes=walks.routes.filter(r=>Array.isArray(r?.points)&&r.points.some((p,i)=>i>0&&[p?.[0],p?.[1],r.points[i-1]?.[0],r.points[i-1]?.[1]].every(Number.isFinite)&&Math.hypot(p[0]-r.points[i-1][0],p[1]-r.points[i-1][1])>1e-8));
 if(!validRoutes.length)return {lines,indices,stats};
 const boxes=data.volumes.map(v=>v.ring).filter(r=>Array.isArray(r)&&r.length).map(r=>[Math.min(...r.map(p=>p[0]))-.4,Math.min(...r.map(p=>p[1]))-.4,Math.max(...r.map(p=>p[0]))+.4,Math.max(...r.map(p=>p[1]))+.4]);
 const corridors=[...data.bridge_edges,...data.paths.map(p=>p?.points),...validRoutes.map(p=>p.points)].filter(Array.isArray).flatMap(r=>r.slice(1).map((b,i)=>[r[i],b])).filter(([a,b])=>[a?.[0],a?.[1],b?.[0],b?.[1]].every(Number.isFinite)).filter(([a,b])=>Math.max(a[0],b[0])>=envelope[0]-2&&Math.min(a[0],b[0])<=envelope[2]+2&&Math.max(a[1],b[1])>=envelope[1]-2&&Math.min(a[1],b[1])<=envelope[3]+2);
 const near=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<1.25;};
 for(const [index,line] of data.retaining_walls.entries()){
  if(!Array.isArray(line)||line.length<2||!line.every(p=>Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite)))continue;
  if(line.some(p=>inside(p,legacy))||!line.every(p=>inside(p,envelope)))continue;
  stats.considered++;
  let length=0,total=0,visible=0,reason=null;
  for(let i=1;i<line.length&&!reason;i++){
   const a=line[i-1],b=line[i],dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz);
   if(span<.05||span>60){reason='invalid';break;}
   length+=span;const n=Math.ceil(span/.5);
   for(let j=0;j<=n;j++){
    const t=j/n,x=a[0]+dx*t,z=a[1]+dz*t,top=a[2]+(b[2]-a[2])*t+.45;
    if(boxes.some(e=>inside([x,z],e))||corridors.some(([p,q])=>near(x,z,p,q))){reason='protected';break;}
    const source=heightAt(x,z),surface=surfaceHeightAt(x,z);
    if(!Number.isFinite(source)||!Number.isFinite(surface)||Math.min(top-source,top-surface)<-2||Math.max(top-source,top-surface)>8){reason='ground';break;}
    total++;if(Math.min(top-source,top-surface)>.15)visible++;
   }
  }
  if(!reason&&(!total||visible/total<.4))reason='buried';
  if(reason){stats[reason]++;continue;}
  lines.push(line);indices.push(index);stats.accepted++;stats.lengthM+=length;
 }
 return {lines,indices,stats};
}
