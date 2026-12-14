// MAYOR-310: bounded visually screened cover, not measured plants.
// © AGEA flights 2022–2024, CC BY 4.0, modified by MindEarth. No image pixels copied.
import {geoToCivita} from './civita-geo.mjs';
const src=Object.freeze({"url":"https://source.coop/mindearth/italy-aerial","license":"CC BY 4.0","attribution":"© AGEA flights 2022–2024, modified by MindEarth; manually delineated cover study","artifact":16341365091,"window":[1348290.0626209064,5255368.161289916,1348691.3570194584,5255595.680881953],"step":0.597164283559817,"acquisitionDay":null,"registration":"approximate wall-top comparison; not surveyed"});
const ties=[{"id":"retaining:159:3","survey":[136.4,188.8],"image":[136,188]},{"id":"boundary:151:1","survey":[302.2,64.2],"image":[302,65]},{"id":"retaining:176:0","survey":[529.5,31.4],"image":[530,32]}];
const outlines=[["NW-01",[[205,144],[218,144],[226,149],[236,153],[233,160],[223,164],[215,169],[207,160]]],["N-02",[[333,68],[345,63],[359,65],[368,72],[365,83],[357,94],[348,101],[341,94],[337,84]]],["N-03",[[391,54],[406,49],[419,54],[430,52],[445,49],[458,51],[469,60],[464,70],[453,76],[443,87],[433,91],[421,85],[411,78],[398,75]]],["NW-04",[[143,181],[152,175],[162,177],[169,185],[164,194],[151,199],[143,193]]],["S-01",[[277,286],[286,280],[297,282],[303,290],[300,300],[291,307],[282,304]]],["S-02",[[326,283],[337,276],[350,274],[362,269],[363,281],[358,296],[347,301],[335,314],[325,312],[322,303]]],["N-04",[[470,52],[478,48],[488,49],[495,57],[493,67],[486,77],[476,75],[467,66]]],["C-01",[[428,125],[435,122],[442,126],[447,135],[453,139],[448,146],[437,144],[429,137]]],["S-03",[[398,251],[410,245],[421,244],[432,248],[438,257],[433,270],[424,282],[412,291],[402,283],[397,270]]],["W-05",[[150,301],[157,296],[167,299],[174,306],[171,316],[162,322],[151,318],[145,311]]],["N-05",[[308,80],[320,77],[330,85],[331,95],[322,105],[314,106],[307,95]]],["S-04",[[449,270],[462,263],[473,267],[478,280],[472,292],[463,301],[454,307],[446,301],[449,289]]],["S-05",[[85,284],[98,280],[111,283],[119,291],[118,300],[107,301],[94,297],[85,292]]],["N-06",[[533,38],[544,36],[554,41],[556,49],[551,58],[541,59],[534,52]]],["N-07",[[350,48],[362,43],[375,44],[384,49],[381,58],[367,61],[355,58]]],["W-06",[[246,215],[255,213],[264,217],[268,224],[263,230],[251,229],[245,223]]],["S-06",[[484,243],[495,240],[505,245],[508,254],[501,262],[490,263],[483,255]]],["E-01",[[555,150],[568,145],[580,141],[585,153],[579,166],[574,181],[563,185],[552,175],[550,162]]],["E-02",[[521,196],[532,188],[546,189],[552,201],[550,215],[541,225],[528,223],[516,215]]]];
// MAYOR-332: two separate green east-slope outlines reviewed on the same 672x381 AGEA/MindEarth derivative; exact date/plant heights/species unknown. Only existing low-cover safety gates may admit geometry.
// MAYOR-317: N-06/N-07/W-06/S-06 are separate visually screened ridge/pocket outlines; no native raster or canopy identity. Existing clearance guards are unchanged.
// MAYOR-316: N-05, S-04, S-05 are manually screened north pocket, south terrace and bridge approach lawn outlines from the same AGEA derivative. They remain candidates subject to all original admission gates.
// MAYOR-312: separately delineated NW and south low-cover candidates from the same registered aerial window. Not a species or tree inventory.
const ring8=[[0,0],[0,0.5],[0,1],[0.5,1],[1,1],[1,0.5],[1,0],[0.5,0]];
const dist=(p,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);};
const edge=(p,r)=>Math.min(...r.map((a,i)=>dist(p,a,r[(i+1)%r.length])));
const inside=(p,r)=>{let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;};
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
export function courtRegistration(t=ties){
 if(!Array.isArray(t)||t.length!==3||t.some(q=>!q||typeof q.id!=='string'||!q.id.trim()||!Array.isArray(q.survey)||!Array.isArray(q.image)||q.survey.length!==2||q.image.length!==2||![...q.survey,...q.image].every(Number.isFinite))||new Set(t.map(q=>q.id)).size!==3)return null;
 const [a,b,c]=t,d=t=>t.image.map((v,i)=>v-t.survey[i]),u=d(a),v=d(b),w=d(c),shift=u.map((n,i)=>(n+v[i])/2);
 const residual=Math.hypot(w[0]-shift[0],w[1]-shift[1]);
 const baseline=Math.hypot(a.survey[0]-b.survey[0],a.survey[1]-b.survey[1]);
 const off=(a,b,c)=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
 const holdoutOffsetPx=Math.min(off(a.survey,b.survey,c.survey),off(a.image,b.image,c.image));
 if(baseline<100||!Number.isFinite(holdoutOffsetPx)||holdoutOffsetPx<20||Math.hypot(u[0]-v[0],u[1]-v[1])>3||residual>3||Math.hypot(...shift)>4)return null;
 return {shift,holdoutPx:residual,holdoutOffsetPx,marginM:2};
}
export function aerialCourtRegions(t=ties){const fit=courtRegistration(t);if(!fit)return [];
 return outlines.map(([id,pixels])=>({id,ring:pixels.map(([u,v])=>{const px=src.window[0]+(u-fit.shift[0]+.5)*src.step,py=src.window[3]-(v-fit.shift[1]+.5)*src.step;const lon=px/6378137*180/Math.PI,lat=Math.atan(Math.sinh(py/6378137))*180/Math.PI;const q=geoToCivita(lat,lon);return [q.x,q.z];}),marginM:fit.marginM}));}
// MAYOR-333: only for registered east green patches on the actual rendered terrain.
// Interpretive low cover; 0.9 gradient, 2.5cm contact tolerance and 18m below-base bound are engineering screens, not measured plant dimensions.
export function eastSlopeSupport(points,heightAt,base){
 // Geometry-only conservative screen: 8 facets, grade and independently sampled contact.
 if(!Array.isArray(points)||points.length!==9||!Number.isFinite(base)||typeof heightAt!=='function'||points.some(q=>!Array.isArray(q)||q.length!==3||!q.every(Number.isFinite)||q[1]<base-18||q[1]>base+2))return false;
 const weights=[[1/3,1/3,1/3],[.5,.5,0],[.5,0,.5],[0,.5,.5],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]];
 for(let i=0;i<8;i++){
  const a=points[8],b=points[i],c=points[(i+1)%8],ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],dy=b[1]-a[1],ey=c[1]-a[1],det=ux*vz-uz*vx;
  if(Math.abs(det)<1e-9)return false;
  const gx=(dy*vz-ey*uz)/det,gz=(ux*ey-vx*dy)/det;
  if(Math.hypot(gx,gz)>.9)return false;
  for(const [wa,wb,wc] of weights){
   const x=wa*a[0]+wb*b[0]+wc*c[0],z=wa*a[2]+wb*b[2]+wc*c[2],y=wa*a[1]+wb*b[1]+wc*c[1],h=heightAt(x,z);
   if(!Number.isFinite(h)||Math.abs(h-y)>.025)return false;
  }
 }
 return true;
}

// MAYOR-334: conservative horizontal occupancy of existing rendered vegetation.
// Restrict the index to the registered east study. Bounds include a 10cm engineering pad.
// MAYOR-336: nine local green pixel samples per cell, AGEA/MindEarth artifact 16466631530.
// Derived locations only; no raw imagery, measured species or admitted area claim.
export const REGIONAL_SLOPE_CELLS=Object.freeze({
 'W-05':Object.freeze(['-76,45']),
 'S-04':Object.freeze(['53,33','54,33']),
 'N-06':Object.freeze(['92,-68','92,-67','93,-67']),
 'S-06':Object.freeze(['68,20','68,21','68,22','69,20','69,21','69,22','69,23','70,20','70,21','70,22','70,23','71,20','71,21','71,22','71,23','72,21'])
});
export function regionalSlopeScreen(id,x,z){
 return Number.isInteger(x)&&Number.isInteger(z)&&Object.hasOwn(REGIONAL_SLOPE_CELLS,id)&&REGIONAL_SLOPE_CELLS[id].includes(x+','+z);
}
const regionalCells=Object.values(REGIONAL_SLOPE_CELLS).flat();
export function regionalCoverOccupancy(THREE,layer){return eastCoverOccupancy(THREE,layer,regionalCells);}
export function eastCoverOccupancy(THREE,layer,screen=null){
 if(!THREE?.Matrix4||!layer?.traverse)return null;
 const occupied=new Set(),key=(x,z)=>x+','+z;
 const regional=screen!==null;
 if(regional&&!Array.isArray(screen))return null;
 const screened=regional?screen.map(k=>String(k).split(',').map(Number)):[];
 if(regional&&(!screened.length||screened.some(p=>p.length!==2||!p.every(Number.isSafeInteger))))return null;
 const requested=new Set(regional?screen:[]);
 let invalid=false,meshes=0;
 const add=b=>{
  if(!b.every(Number.isFinite)){invalid=true;return;}
  if(regional){for(const [x,z] of screened)if(x>=Math.floor(b[0]-.1)&&x<=Math.floor(b[2]+.1)&&z>=Math.floor(b[1]-.1)&&z<=Math.floor(b[3]+.1))occupied.add(key(x,z));return;}
  for(let x=Math.max(75,Math.floor(b[0]-.1));x<=Math.min(111,Math.floor(b[2]+.1));x++)
   for(let z=Math.max(-32,Math.floor(b[1]-.1));z<=Math.min(14,Math.floor(b[3]+.1));z++)occupied.add(key(x,z));
 };
 const near=b=>regional?screened.some(([x,z])=>b[0]<=x+1.1&&b[2]>=x-.1&&b[1]<=z+1.1&&b[3]>=z-.1):b[0]<=112.1&&b[2]>=74.9&&b[1]<=15.1&&b[3]>=-32.1;
 const scanRoot=regional?(layer.parent||layer):layer;
 scanRoot.updateWorldMatrix(true,true);
 const inv=new THREE.Matrix4().copy(layer.matrixWorld).invert(),v=new THREE.Vector3(),instance=new THREE.Matrix4();
 const empty=()=>[Infinity,Infinity,-Infinity,-Infinity];
 const extend=b=>{b[0]=Math.min(b[0],v.x);b[1]=Math.min(b[1],v.z);b[2]=Math.max(b[2],v.x);b[3]=Math.max(b[3],v.z);};
 const bounds=(box,matrix)=>{
  const b=empty();
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
   v.set(x,y,z).applyMatrix4(matrix);extend(b);
  }return b;
 };
 scanRoot.traverse(obj=>{
  if(invalid||!obj.isMesh||!(regional?/(woodland|groundcover|lower-slope|civita-garden)/i:/(woodland|groundcover|lower-slope)/i).test(obj.name||''))return;
  const g=obj.geometry,p=g?.getAttribute('position');if(!p||p.itemSize!==3){invalid=true;return;}
  g.computeBoundingBox();if(!g.boundingBox||g.boundingBox.isEmpty()){invalid=true;return;}
  const m=new THREE.Matrix4().multiplyMatrices(inv,obj.matrixWorld);meshes++;
  if(obj.isInstancedMesh){for(let i=0;i<obj.count;i++){obj.getMatrixAt(i,instance);const b=bounds(g.boundingBox,new THREE.Matrix4().multiplyMatrices(m,instance));if(!b.every(Number.isFinite)){invalid=true;break;}if(near(b))add(b);}return;}
  const whole=bounds(g.boundingBox,m);if(!whole.every(Number.isFinite)){invalid=true;return;}if(!near(whole))return;
  const ix=g.getIndex(),n=ix?.count??p.count;if(n%3){invalid=true;return;}
  for(let i=0;i<n;i+=3){
   const b=empty();
   for(let j=0;j<3;j++){const k=ix?ix.getX(i+j):i+j;if(!Number.isInteger(k)||k<0||k>=p.count){invalid=true;return;}v.fromBufferAttribute(p,k).applyMatrix4(m);extend(b);}
   if(!b.every(Number.isFinite)){invalid=true;return;}if(near(b))add(b);
  }
 });
 if(invalid)return null;
 return {occupied:(x,z)=>Number.isInteger(x)&&Number.isInteger(z)&&(regional?requested.has(key(x,z)):x>=75&&x<112&&z>=-32&&z<15)?occupied.has(key(x,z)):true,meshes,blockedCells:occupied.size};
}

export function planAerialCourts(data,walks,heightAt,regions=aerialCourtRegions(),options={}){
 const step=options.halfCell===true?.5:1,pad=step*Math.SQRT1_2;
 const cells=[],byRegion={},rejectedByRegion={},slopeSupport={accepted:0,rejected:0,byRegion:{},groundRelative:0,occupiedRejected:0,occupancyAvailable:typeof options.eastOccupied==='function'},rejected={boundary:0,building:0,routeWall:0,root:0,square:0,height:0};
 if(!data?.volumes?.length||!walks?.routes?.length||!walks?.hubs?.length||typeof heightAt!=='function'||!regions.length)return {cells,byRegion,rejected,rejectedByRegion,slopeSupport,areaM2:0,reason:'missing-source'};
 const buildings=data.volumes.filter(v=>v.ring?.length>=3&&v.ring.every(valid)&&Number.isFinite(v.base_y));
 const segments=[],add=(a,b,pad)=>{if(valid(a)&&valid(b))segments.push({a,b,pad:pad+step*Math.SQRT1_2});};
 for(const r of walks.routes){const p=r.points||[];for(let i=1;i<p.length;i++)add(p[i-1],p[i],Math.max(1.3,Math.min(8,Math.max(Number(p[i-1][2])||0,Number(p[i][2])||0))));}
 if(!segments.length||!buildings.length)return {cells,byRegion,rejected,rejectedByRegion,slopeSupport,areaM2:0,reason:'missing-source'};
 const offset=walks.osm_offset?.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 for(const p of data.paths||[]){const a=(p.points||[]).map(q=>valid(q)?[q[0]+offset[0],q[1]+offset[1]]:null);for(let i=1;i<a.length;i++)add(a[i-1],a[i],1.5);}
 for(const line of [...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[]),...(data.bridge_edges||[])])for(let i=1;i<line.length;i++)add(line[i-1],line[i],.9);
 const roots=[...(data.trees_measured||[]),...(data.trees_scattered||[])].filter(valid),squares=walks.hubs.filter(h=>h.kind==='square'&&Number.isFinite(h.x)&&Number.isFinite(h.z));
 const used=new Set();
 for(const {id,ring,marginM} of regions){
  const perRegion=rejectedByRegion[id]??=Object.fromEntries(Object.keys(rejected).map(k=>[k,0]));
  const reject=k=>{rejected[k]++;perRegion[k]++;};
  if(ring.length<3||!ring.every(valid)||!Number.isFinite(marginM)||marginM<2)continue;
  const [x0,x1,z0,z1]=[Math.min(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[1]))];
  const south=['S-01','S-02','S-03','W-05','S-04','S-05','S-06'].includes(id);
  // Extend the admission envelope only for the reviewed southern and southwest polygons; keep all other guards unchanged.
  const east=id==='E-01'||id==='E-02';
  // Narrow extension for the two reviewed east polygons only. All clearance, grade and support checks remain unchanged.
  if((x1-x0)*(z1-z0)>2500||x0< -120||x1>(east?112:100)||z0< -110||z1>(south?65:15)||(south&&z0<15)||(east&&(x0<75||z0< -32)))continue;
  for(let x=Math.ceil(x0/step)*step;x+step<=x1;x+=step)for(let z=Math.ceil(z0/step)*step;z+step<=z1;z+=step){
   const p=[x+step/2,z+step/2],key=x+','+z;if(used.has(key))continue;
   if(options.allowedHalfKeys&&!options.allowedHalfKeys.has(key))continue;
   if(!inside(p,ring)||edge(p,ring)<marginM+pad){reject('boundary');continue;}
   let nearest=Infinity,base=null;for(const b of buildings){const d=inside(p,b.ring)?0:edge(p,b.ring);if(d<nearest){nearest=d;base=b.base_y;}}
   if(nearest<1.1+pad||nearest>22){reject('building');continue;}
   if(segments.some(s=>dist(p,s.a,s.b)<s.pad)){reject('routeWall');continue;}
   if(roots.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<4+pad)){reject('root');continue;}
   if(squares.some(h=>Math.hypot(p[0]-h.x,p[1]-h.z)<Math.max(3,Number(h.clearance)||0)+1+pad)){reject('square');continue;}
   const points=[...ring8,[.5,.5]].map(([u,v])=>[x+u*step,heightAt(x+u*step,z+v*step),z+v*step]),ys=points.map(q=>q[1]);
   const flatOK=!ys.some(y=>!Number.isFinite(y)||y<base-5||y>base+2)&&Math.max(...ys)-Math.min(...ys)<=.55*step;
   if(options.halfCell===true&&(!flatOK||!eastSlopeSupport(points,heightAt,base))){reject('height');continue;}
   let slope=false;
   const regionMode=options.exactSurface===true&&typeof options.regionalOccupied==='function'&&regionalSlopeScreen(id,x,z);
   // The closest plateau building base is not the datum of the registered lower east slope.
   const groundMode=east&&options.exactSurface===true&&typeof options.eastOccupied==='function';
   if(groundMode&&options.eastOccupied(x,z)!==false){slopeSupport.occupiedRejected++;reject('height');continue;}
   if(!flatOK){
    if(regionMode){
      // Keep boundary, wall, route and root guards. Never infer an elevated terrace.
      if(options.regionalOccupied(x,z)!==false||!Number.isFinite(points[8][1])||points[8][1]>base+2||!eastSlopeSupport(points,heightAt,points[8][1])){reject('height');continue;}
      used.add(key);cells.push({id,x,z,points,surfaceMode:'regional-slope'});byRegion[id]=(byRegion[id]||0)+1;continue;
     }
     if(!east||options.exactSurface!==true){reject('height');continue;}
    const diag=slopeSupport.byRegion[id]??={accepted:0,rejected:0};
    if(!eastSlopeSupport(points,heightAt,groundMode?points[8][1]:base)){slopeSupport.rejected++;diag.rejected++;reject('height');continue;}
    slope=true;slopeSupport.accepted++;diag.accepted++;if(groundMode)slopeSupport.groundRelative++;
   }
   used.add(key);cells.push({id,x,z,points,...(slope?{surfaceMode:'east-slope'}:{})});byRegion[id]=(byRegion[id]||0)+1;
  }
 }
 return {cells,byRegion,rejected,rejectedByRegion,slopeSupport,areaM2:cells.length*step*step,reason:cells.length?'candidate':'empty'};
}
// MAYOR-392: source-screened, contiguous quarter-square-metre infill.
 // Keep each admitted 1m cell and its geometry unchanged. No new species or terrace.
export function planAerialCourtHalfInfill(base,data,walks,heightAt,regions=aerialCourtRegions()){
 const covered=new Map(),allowed=new Set(),directions=[[.5,0],[-.5,0],[0,.5],[0,-.5]],key=(x,z)=>x+','+z;
 for(const c of base?.cells||[])for(const dx of [0,.5])for(const dz of [0,.5])covered.set(key(c.x+dx,c.z+dz),c.id);
 // Only the first half-metre ring outside previously approved flat, non-east cells.
 for(const c of base?.cells||[]){
  if(c.surfaceMode||c.id.startsWith('E-'))continue;
  for(const dx of [0,.5])for(const dz of [0,.5])for(const [u,v] of directions){
   const k=key(c.x+dx+u,c.z+dz+v);if(!covered.has(k))allowed.add(k);
  }
 }
 const next=planAerialCourts(data,walks,heightAt,regions.filter(r=>!r.id.startsWith('E-')),{halfCell:true,allowedHalfKeys:allowed});
 const cells=next.cells.filter(c=>!covered.has(key(c.x,c.z))&&directions.some(([u,v])=>covered.get(key(c.x+u,c.z+v))===c.id));
 const byRegion={};for(const c of cells)byRegion[c.id]=(byRegion[c.id]||0)+1;
 return {cells,areaM2:cells.length/4,byRegion,triangles:cells.length*8};
}
export function aerialCourtVertices(cells){const out=[];for(const c of cells){const p=c.points.map(v=>[v[0],v[1]+.045,v[2]]);for(let i=0;i<8;i++)out.push(...p[8],...p[i],...p[(i+1)%8]);}return out;}

// MAYOR-315: visually screened green subpatches of the already registered AGEA/MindEarth
// raster; vertical relief is a conservative interpretive study, not a tree or height survey.
// No new roots, cover cells, species, source imagery, or collider.
const reliefOutlines=[
 ['N03-low-west','N-03',[[393,55],[405,51],[418,57],[421,65],[412,73],[400,71],[395,63]]],
 ['S02-low-east','S-02',[[345,280],[357,274],[360,283],[355,293],[346,300],[339,295]]],
 ['S03-low-inner','S-03',[[401,255],[412,247],[423,249],[429,257],[424,268],[412,273],[403,266]]],
 ['N05-low-pocket','N-05',[[311,83],[320,80],[327,86],[329,94],[322,101],[315,100],[310,93]]]
];
export function aerialCourtReliefRegions(t=ties){
 const fit=courtRegistration(t);if(!fit)return [];
 return reliefOutlines.map(([id,region,pixels])=>({id,region,ring:pixels.map(([u,v])=>{
 const px=src.window[0]+(u-fit.shift[0]+.5)*src.step,py=src.window[3]-(v-fit.shift[1]+.5)*src.step;
 const q=geoToCivita(Math.atan(Math.sinh(py/6378137))*180/Math.PI,px/6378137*180/Math.PI);return [q.x,q.z];})}));
}
export function aerialCourtReliefVertices(cells,patches=aerialCourtReliefRegions()){
 const admitted=new Map(cells.map(c=>[c.x+','+c.z,c.id])),vertices=[],byPatch={},raised=new Set();
 let maxLiftM=0;
 const axis=v=>Number.isInteger(v)?[v-1,v]:[Math.floor(v)];
 for(const c of cells){
  const points=c.points.map(([x,y,z])=>{
   let lift=0,owner=null;
   // A vertex at an exposed edge is never raised, including internal clearance holes.
   if(axis(x).every(a=>axis(z).every(b=>admitted.get(a+','+b)===c.id))){
    for(const patch of patches){
     if(patch.region!==c.id||!inside([x,z],patch.ring))continue;
     const t=Math.max(0,Math.min(1,edge([x,z],patch.ring)/1.1));
     const h=.42*t*t*(3-2*t);
     if(h>lift){lift=h;owner=patch.id;}
    }
   }
   if(lift>0){maxLiftM=Math.max(maxLiftM,lift);raised.add(c.x+','+c.z);(byPatch[owner]??=new Set()).add(c.x+','+c.z);}
   return [x,y+.045+lift,z];
  });
  for(let i=0;i<8;i++)vertices.push(...points[8],...points[i],...points[(i+1)%8]);
 }
 return {vertices,raisedCells:raised.size,maxLiftM,byPatch:Object.fromEntries(Object.entries(byPatch).map(([k,v])=>[k,v.size]))};
}

// Smooth coincident samples across cells; preserve nonindexed triangle-count QA.
export function aerialCourtNormals(vertices){
 const sums=new Map(),keys=[];
 for(let i=0;i<vertices.length;i+=9){
  const a=vertices.slice(i,i+3),b=vertices.slice(i+3,i+6),c=vertices.slice(i+6,i+9);
  const u=b.map((v,j)=>v-a[j]),v=c.map((v,j)=>v-a[j]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  for(const q of [a,b,c]){const k=q.join(',');keys.push(k);const sum=sums.get(k)||[0,0,0];for(let j=0;j<3;j++)sum[j]+=n[j];sums.set(k,sum);}
 }
 return keys.flatMap(k=>{const n=sums.get(k),l=Math.hypot(...n);return l>0?n.map(v=>v/l):[0,1,0];});
}

// MAYOR-318: quartiles of screened green pixels in the existing registered
// 672x381 MindEarth/AGEA derivative (G>R+3, G>B+8, 45<G<180).
// Aggregates only; imagery, shadow/season and reflectance are not interchangeable.
// N-05 had only 2 qualifying pixels: retain the old neutral palette, not a measured colour.
export const COURT_COLOUR_EVIDENCE=Object.freeze({
 'NW-01':{n:317,q:[[75,84,66],[87,98,77],[102,113,90]]},
 'N-02':{n:290,q:[[73,80,63],[88,95,76],[106,114,91]]},
 'N-03':{n:896,q:[[78,88,69],[92,102,81],[104,114,91]]},
 'NW-04':{n:111,q:[[67,77,64],[80,88,73],[95,100,82]]},
 'S-02':{n:679,q:[[85,94,74],[95,105,81],[104,113,89]]},
 'N-04':{n:267,q:[[76,86,67],[93,101,81],[106,114,92]]},
 'C-01':{n:97,q:[[78,85,69],[88,95,77],[103,111,90]]},
 'S-03':{n:253,q:[[91,98,75],[109,117,89],[120,125,98]]},
 'N-05':{n:2,q:null},
 'E-01':{n:679,q:[[109,119,93],[122,130,102],[132,139,109]]},
 'E-02':{n:695,q:[[86,98,79],[103,113,92],[117,126,105]]},
 'W-05':{n:80,q:[[85,91,71],[101,106,88],[118,124,108]]},
 'S-04':{n:137,q:[[88,95,77],[104,111,87],[111,117,91]]},
 'N-06':{n:139,q:[[81,88,68],[98,106,81],[114,124,96]]},
 'S-06':{n:351,q:[[93,104,81],[104,115,88],[112,124,94]]}
});
const courtLinear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
export function aerialCourtColour(id,x,z){
 const e=COURT_COLOUR_EVIDENCE[id],fallback=[89,99,71];
 if(!e||e.n<50||!e.q)return fallback.map(courtLinear);
 // Continuous, bounded illustrative variation, not a pixel-to-ground map.
 const t=Math.max(0,Math.min(1,.5+.30*Math.sin(x*.73+z*.29)*Math.cos(z*.53-x*.31)+.18*Math.sin(x*1.67+z*1.13)));
 const a=t<.5?e.q[0]:e.q[1],b=t<.5?e.q[1]:e.q[2],u=t<.5?2*t:2*t-1;
 return a.map((v,i)=>courtLinear(v+(b[i]-v)*u));
}
export function aerialCourtColors(cells,vertices){
 if(vertices.length!==cells.length*72)throw new RangeError('Court colour topology mismatch');
 const regions=new Map(),ids=[];
 for(let i=0;i<vertices.length;i+=3){
  const key=vertices.slice(i,i+3).join(','),id=cells[Math.floor(i/72)].id;
  if(!regions.has(key))regions.set(key,new Set());
  regions.get(key).add(id);ids.push(key);
 }
 const colours=new Map();
 for(let i=0;i<vertices.length;i+=3){
  const key=ids[i/3];if(colours.has(key))continue;
  const rows=[...regions.get(key)].map(id=>aerialCourtColour(id,vertices[i],vertices[i+2]));
  colours.set(key,[0,1,2].map(k=>rows.reduce((s,r)=>s+r[k],0)/rows.length));
 }
 return ids.flatMap(k=>colours.get(k));
}

// Append only after the full old plan; a new region cannot steal a baseline cell.
export function extendRegionalSlopePlan(base,data,walks,heightAt,occupied){
 if(typeof occupied!=='function')return base;
 const regions=aerialCourtRegions().filter(r=>Object.hasOwn(REGIONAL_SLOPE_CELLS,r.id));
 const extra=planAerialCourts(data,walks,heightAt,regions,{exactSurface:true,regionalOccupied:occupied});
 const keys=new Set(base.cells.map(c=>c.x+','+c.z)),byRegion={...base.byRegion},added=[];
 for(const c of extra.cells){const k=c.x+','+c.z;if(c.surfaceMode!=='regional-slope'||keys.has(k))continue;keys.add(k);added.push(c);byRegion[c.id]=(byRegion[c.id]||0)+1;}
 const regionalById=Object.fromEntries(Object.keys(REGIONAL_SLOPE_CELLS).map(id=>[id,added.filter(c=>c.id===id).length]));
 const rejected={...base.rejected},rejectedByRegion=Object.fromEntries(Object.entries(base.rejectedByRegion).map(([id,v])=>[id,{...v}]));
 for(const [id,count] of Object.entries(regionalById)){if(count){if(!rejectedByRegion[id]||rejectedByRegion[id].height<count||rejected.height<count)return base;rejectedByRegion[id].height-=count;rejected.height-=count;}}
 return {...base,cells:[...base.cells,...added],byRegion,rejected,rejectedByRegion,areaM2:base.cells.length+added.length,reason:base.cells.length+added.length?'candidate':base.reason,slopeSupport:{...base.slopeSupport,regional:{screened:regionalCells.length,accepted:added.length,byRegion:regionalById,rejected:regionalCells.length-added.length}}};
}

// MAYOR-335: preserve accepted geometry and soften exposed edges inside the admitted footprint.
export function aerialCourtPreservesBaseline(required,candidate){
 if(!Array.isArray(required)||!Array.isArray(candidate))return false;
 const key=c=>c.id+':'+c.x+','+c.z;
 const next=new Map(candidate.map(c=>[key(c),c]));
 if(next.size!==candidate.length)return false;
 return required.every(c=>{const q=next.get(key(c));return q&&Array.isArray(c.points)&&Array.isArray(q.points)&&c.points.length===9&&q.points.length===9&&c.points.every((p,i)=>Array.isArray(p)&&Array.isArray(q.points[i])&&p.length===3&&q.points[i].length===3&&p.every((v,j)=>Number.isFinite(v)&&Number.isFinite(q.points[i][j])&&Math.abs(v-q.points[i][j])<=1e-8));});
}
export function aerialCourtEdgeRGBA(cells,vertices,rgb){
 if(vertices.length!==cells.length*72||rgb.length!==vertices.length)throw new RangeError('Court alpha topology mismatch');
 const admitted=new Set(cells.map(c=>c.x+','+c.z));
 const axis=v=>Number.isInteger(v)?[v-1,v]:[Math.floor(v)];
 const rgba=[];
 for(let i=0;i<vertices.length;i+=3){
  const x=vertices[i],z=vertices[i+2];
  const full=axis(x).every(a=>axis(z).every(b=>admitted.has(a+','+b)));
  rgba.push(rgb[i],rgb[i+1],rgb[i+2],full?1:0);
 }
 return rgba;
}

// MAYOR-393: remove the double feather between existing metre cells and their
// admitted half-metre neighbours. The union alone defines exterior boundaries.
// Quarter vertices on a coarse edge interpolate its two half-grid anchors,
// so both triangulations use the same alpha along that shared edge.
export function aerialCourtMixedEdgeRGBA(base,extra,vertices,rgb,step){
 if(step!==1&&step!==.5)throw new RangeError('Invalid court grid step');
 const cells=step===1?base:extra;
 if(vertices.length!==cells.length*72||rgb.length!==vertices.length)throw new RangeError('Court mixed alpha topology mismatch');
 if(!extra.length&&step===1)return aerialCourtEdgeRGBA(base,vertices,rgb);
 const coarse=new Set(base.map(c=>c.x+','+c.z)),occupied=new Set(),key=(x,z)=>x+','+z;
 for(const c of base)for(const u of [0,1])for(const v of [0,1])occupied.add(key(2*c.x+u,2*c.z+v));
 for(const c of extra)occupied.add(key(2*c.x,2*c.z));
 const axis=v=>Number.isInteger(v)?[v-1,v]:[Math.floor(v)];
 const at=(x,z)=>axis(2*x).every(a=>axis(2*z).every(b=>occupied.has(key(a,b))))?1:0;
 const alpha=(x,z)=>{
  if(Number.isInteger(x)&&!Number.isInteger(2*z)&&[x-1,x].some(a=>coarse.has(key(a,Math.floor(z))))){
   const lo=Math.floor(2*z)/2,t=2*(z-lo);return at(x,lo)*(1-t)+at(x,lo+.5)*t;
  }
  if(Number.isInteger(z)&&!Number.isInteger(2*x)&&[z-1,z].some(b=>coarse.has(key(Math.floor(x),b)))){
   const lo=Math.floor(2*x)/2,t=2*(x-lo);return at(lo,z)*(1-t)+at(lo+.5,z)*t;
  }
  return at(x,z);
 };
 const rgba=[];for(let i=0;i<vertices.length;i+=3)rgba.push(rgb[i],rgb[i+1],rgb[i+2],alpha(vertices[i],vertices[i+2]));
 return rgba;
}

// MAYOR-384: world-anchored fine surface finish for the already admitted
// 440 m² court cover. This is illustrative texture, not additional vegetation,
// a source image, a plant inventory, or a change to source geometry.
export function courtSurfaceTone(broad,fine,footprint){
 const clamp=x=>Math.max(0,Math.min(1,x));
 if(![broad,fine,footprint].every(Number.isFinite)||footprint<0)return 1;
 const fade=(a,b)=>{const t=clamp((footprint-a)/(b-a));return 1-t*t*(3-2*t);};
 return 1+(.16*(clamp(broad)-.5)*fade(.4,1.5)+.12*(clamp(fine)-.5)*fade(.08,.35));
}
export function finishAerialCourtMaterial(material){
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\nvarying vec2 vCourtWorldXZ;')
   .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvCourtWorldXZ=(modelMatrix*vec4(transformed,1.0)).xz;');
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>',`#include <common>
varying vec2 vCourtWorldXZ;
float courtHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float courtNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(courtHash(i),courtHash(i+vec2(1,0)),f.x),
            mix(courtHash(i+vec2(0,1)),courtHash(i+vec2(1,1)),f.x),f.y);
}`)
   .replace('#include <color_fragment>',`#include <color_fragment>
 // Derivatives outside any branch; distant courts retain source colours.
 float courtFoot=length(fwidth(vCourtWorldXZ));
 float courtBroadFade=1.0-smoothstep(.4,1.5,courtFoot);
 float courtFineFade=1.0-smoothstep(.08,.35,courtFoot);
 float courtTone=1.0+.16*(courtNoise(vCourtWorldXZ*2.4)-.5)*courtBroadFade
                    +.12*(courtNoise(vCourtWorldXZ*13.0)-.5)*courtFineFade;
 diffuseColor.rgb*=courtTone;
 // Preserve exact zero/full alpha and existing admitted boundary.
 diffuseColor.a=smoothstep(0.0,1.0,diffuseColor.a);
`);
 };
 material.customProgramCacheKey=()=> 'civita-court-finish-mayor384';
 material.userData={...material.userData,courtSurfaceFinish:'world-xz-filtered-v1',interpretive:true};
 return material;
}

// MAYOR-409: conform triangle interiors to the rendered survey surface only.
// All original edges, endpoints and alpha values remain unchanged, including
// coarse/fine seams. A centroid split cannot introduce a hanging edge vertex.
// The lift is interpolated from the existing interpretive cover; not new terrain.
export function conformCourtTriangleInteriors(vertices,rgba,heightAt){
 if(!Array.isArray(vertices)||!Array.isArray(rgba)||vertices.length%9||rgba.length!==vertices.length/3*4||typeof heightAt!=='function')throw new RangeError('Court interior conformance topology mismatch');
 const stats={inputTriangles:vertices.length/9,outputTriangles:0,correctedTriangles:0,unsafeTriangles:0,correctedAreaM2:0,maxCorrectionM:0};
 const position=[],color=[];
 const emit=(p,c)=>{position.push(...p);color.push(...c);};
 for(let i=0;i<vertices.length;i+=9){
  const p=[0,1,2].map(j=>vertices.slice(i+j*3,i+j*3+3));
  const c=[0,1,2].map(j=>rgba.slice((i/3+j)*4,(i/3+j+1)*4));
  if(![...p.flat(),...c.flat()].every(Number.isFinite))throw new RangeError('Nonfinite court vertex');
  const x=(p[0][0]+p[1][0]+p[2][0])/3,z=(p[0][2]+p[1][2]+p[2][2])/3;
  const h=p.map(v=>heightAt(v[0],v[2])),g=heightAt(x,z);
  const lift=p.map((v,j)=>v[1]-h[j]),delta=g-(h[0]+h[1]+h[2])/3;
  const area=Math.abs((p[1][0]-p[0][0])*(p[2][2]-p[0][2])-(p[1][2]-p[0][2])*(p[2][0]-p[0][0]))/2;
  const safe=area>1e-10&&[...h,g,delta].every(Number.isFinite)&&lift.every(v=>v>=.0449&&v<=.4651)&&Math.abs(delta)<=.25;
  if(!safe)stats.unsafeTriangles++;
  if(!safe||Math.abs(delta)<=.005){p.forEach((v,j)=>emit(v,c[j]));continue;}
  const centre=[x,g+(lift[0]+lift[1]+lift[2])/3,z],rgbaCentre=c[0].map((_,j)=>(c[0][j]+c[1][j]+c[2][j])/3);
  for(let j=0;j<3;j++){const k=(j+1)%3;emit(p[j],c[j]);emit(p[k],c[k]);emit(centre,rgbaCentre);}
  stats.correctedTriangles++;stats.correctedAreaM2+=area;stats.maxCorrectionM=Math.max(stats.maxCorrectionM,Math.abs(delta));
 }
 stats.outputTriangles=position.length/9;
 return {vertices:position,rgba:color,stats};
}

export function attachAerialCourts(THREE,layer,data,walks,heightAt,options={}){let plan=planAerialCourts(data,walks,heightAt,aerialCourtRegions(),options);if(options.exactSurface===true&&typeof options.eastOccupied==='function'){const occ=regionalCoverOccupancy(THREE,layer);if(occ&&occ.meshes>0)plan=extendRegionalSlopePlan(plan,data,walks,heightAt,occ.occupied);}if(options.requiredCells&&!aerialCourtPreservesBaseline(options.requiredCells,plan.cells))throw new Error('Aerial court baseline would be lost');const {vertices, ...relief}=aerialCourtReliefVertices(plan.cells);plan.relief=relief;layer.userData.aerialCourtStudy={...src,areaM2:plan.areaM2,byRegion:plan.byRegion,rejected:plan.rejected,rejectedByRegion:plan.rejectedByRegion,slopeSupport:plan.slopeSupport,relief,reason:plan.reason,interpretive:true};if(!plan.cells.length)return plan;
 const extra=options.exactSurface===true?planAerialCourtHalfInfill(plan,data,walks,heightAt):{cells:[],areaM2:0,byRegion:{},triangles:0};
 const conformed=conformCourtTriangleInteriors(vertices,aerialCourtMixedEdgeRGBA(plan.cells,extra.cells,vertices,aerialCourtColors(plan.cells,vertices),1),heightAt);relief.interiorConformance=conformed.stats;
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(conformed.vertices,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(aerialCourtNormals(conformed.vertices),3));g.setAttribute('color',new THREE.Float32BufferAttribute(conformed.rgba,4));g.computeBoundingSphere();const mesh=new THREE.Mesh(g,finishAerialCourtMaterial(new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,transparent:true,depthWrite:false,alphaTest:.02})));mesh.name='civita-aerial-north-court-cover-study';mesh.receiveShadow=true;mesh.userData={source:src.attribution,interpretive:true,physicalCollider:false,areaM2:plan.areaM2};layer.add(mesh);
 if(options.exactSurface===true){
  plan.halfInfill={areaM2:extra.areaM2,byRegion:extra.byRegion,triangles:extra.triangles};
  if(extra.cells.length){
   const v=aerialCourtVertices(extra.cells),rgb=aerialCourtColors(extra.cells,v);
   const fine=conformCourtTriangleInteriors(v,aerialCourtMixedEdgeRGBA(plan.cells,extra.cells,v,rgb,.5),heightAt);plan.halfInfill.interiorConformance=fine.stats;plan.halfInfill.triangles=fine.stats.outputTriangles;
   const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(fine.vertices,3));geom.setAttribute('normal',new THREE.Float32BufferAttribute(aerialCourtNormals(fine.vertices),3));geom.setAttribute('color',new THREE.Float32BufferAttribute(fine.rgba,4));geom.computeBoundingSphere();
   const cover=new THREE.Mesh(geom,mesh.material);cover.name='civita-aerial-court-half-infill';cover.receiveShadow=true;cover.userData={interpretive:true,physicalCollider:false,areaM2:extra.areaM2};mesh.add(cover);
  }
 }return plan;}
export {src as COURT_AERIAL_SOURCE,ties as COURT_TIES};
