import {slopeRouteIndex} from './civita-slope-woodland.mjs?v=mayor322-south-slope';
import {buildOuterPatchVertices} from './civita-outer-woodland-contact.mjs?v=mayor247';
// MAYOR-224: bounded interpretive volume on existing licensed outer DBGT drape; not a tree survey.
export function woodlandWeight(r,g,b,a=255){
 if(a!==255||![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return 0;
 const linear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
 const x=linear(r),y=linear(g),z=linear(b);
 const smooth=(lo,hi,v)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
 return smooth(.135,.21,(y-x)/Math.max(.0001,y+x))*smooth(.10,.22,(y-z)/Math.max(.0001,y+z));
}
export function planOuterWoodland(extent,innerExtent,weightAt,heightAt,data={},limit=480,walks=null,diagnostics={}){
 if(!Array.isArray(extent)||!Array.isArray(innerExtent)||extent.length!==4||innerExtent.length!==4||![...extent,...innerExtent].every(Number.isFinite))return [];
 const [x0,z0,x1,z1]=extent,[ix0,iz0,ix1,iz1]=innerExtent;
 const radius=6,spacing=16,margin=radius+2,cap=Math.max(0,Math.min(480,Math.floor(limit)||0));
 const buckets=new Map(),key=(x,z)=>Math.floor(x/32)+','+Math.floor(z/32);
 for(const t of [...(data.trees_measured||[]),...(data.trees_scattered||[])]){
  if(![t[0],t[1]].every(Number.isFinite))continue;
  const k=key(t[0],t[1]);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(t);
 }
 const boxes=(data.volumes||[]).filter(v=>Array.isArray(v.ring)&&v.ring.length).map(({ring})=>[Math.min(...ring.map(p=>p[0]))-margin,Math.min(...ring.map(p=>p[1]))-margin,Math.max(...ring.map(p=>p[0]))+margin,Math.max(...ring.map(p=>p[1]))+margin]);
 const offset=walks?.osm_offset?.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 const lines=[...(data.paths||[]).map(p=>p.points?.map(q=>Array.isArray(q)?[q[0]+offset[0],q[1]+offset[1]]:null)),...(data.bridge_edges||[]),...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])].filter(Array.isArray);
 const segments=lines.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b])).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite));
 const dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
 const registered=(walks?.routes||[]).flatMap(r=>Array.isArray(r.points)?r.points.slice(1).map((b,i)=>[r.points[i],b]):[]).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite)).map(([a,b])=>({a,b,pad:Math.max(3,Math.min(6,Math.max(Number(a[2])||0,Number(b[2])||0)))}));
 const blocked=slopeRouteIndex(registered,radius);diagnostics.registeredRouteSegments=registered.length;diagnostics.registeredRouteRejected=0;
 const candidates=[];
 for(let i=Math.ceil((x0+margin)/spacing);i*spacing<=x1-margin;i++)for(let j=Math.ceil((z0+margin)/spacing);j*spacing<=z1-margin;j++){
  const x=i*spacing,z=j*spacing;
  if(x>=ix0-margin&&x<=ix1+margin&&z>=iz0-margin&&z<=iz1+margin)continue;
  if(boxes.some(b=>x>=b[0]&&x<=b[2]&&z>=b[1]&&z<=b[3]))continue;
  let occupied=false;
  for(let bx=Math.floor((x-11)/32);bx<=Math.floor((x+11)/32);bx++)for(let bz=Math.floor((z-11)/32);bz<=Math.floor((z+11)/32);bz++)if((buckets.get(bx+','+bz)||[]).some(t=>Math.hypot(t[0]-x,t[1]-z)<11))occupied=true;
  if(occupied)continue;
  const samples=[];let valid=true;
  for(let dx=-2;dx<=2&&valid;dx++)for(let dz=-2;dz<=2;dz++){
   const sx=x+dx*radius/2,sz=z+dz*radius/2,w=weightAt(sx,sz),h=heightAt(sx,sz);
   if(!Number.isFinite(w)||w<.85||!Number.isFinite(h)){valid=false;break;}samples.push(h);
  }
  if(!valid||Math.max(...samples)-Math.min(...samples)>4.0)continue;
  if(segments.some(([a,b])=>dist(x,z,a,b)<radius+4))continue;
  if(blocked(x,z,radius)){diagnostics.registeredRouteRejected++;continue;}
  const hash=(Math.imul(i,73856093)^Math.imul(j,19349663))>>>0,tone=(hash%997)/997;
  const lobes=[];for(let k=0;k<3;k++){const angle=tone*Math.PI*2+k*Math.PI*2/3,lx=x+2.0*Math.cos(angle),lz=z+2.0*Math.sin(angle),ground=heightAt(lx,lz);
   if(!Number.isFinite(ground)){valid=false;break;}
   lobes.push({x:lx,z:lz,ground,y:ground+.62,yaw:angle,sx:3.6,sy:1.6+tone*.65,sz:3.2});
  }
  if(valid)candidates.push({x,z,radius,tone,hash,lobes});
 }
 return candidates.sort((a,b)=>a.hash-b.hash||a.x-b.x||a.z-b.z).slice(0,cap);
}

/* MAYOR-285: north apron understory from the existing coarse DBGT colour drape.
 * 10m outer DEM, no new tree identities, not a garden or measured canopy map. */
// MAYOR-325: one ephemeral route-index cache per terrain assembly, not a global cache.
export function createApronRouteCache(data,walks){
 const indices=new Map();let builds=0;
 const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
 const offset=walks?.osm_offset?.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 function forStep(step){
  if(step!==5&&step!==10)throw new RangeError('Invalid apron step');
  if(indices.has(step))return indices.get(step);
  const pad=Math.SQRT2*step/2,segments=[];
  const add=(line,clear)=>{if(Array.isArray(line))for(let i=1;i<line.length;i++)if(valid(line[i-1])&&valid(line[i]))segments.push({a:line[i-1],b:line[i],pad:clear+pad});};
  for(const r of walks?.routes||[])add(r.points,6);
  for(const r of data?.paths||[])add((r.points||[]).map(p=>valid(p)?[p[0]+offset[0],p[1]+offset[1]]:null),3);
  for(const r of [...(data?.bridge_edges||[]),...(data?.retaining_walls||[]),...(data?.boundary_walls||[]),...(data?.scarps||[])])add(r,3);
  const index=slopeRouteIndex(segments,0);indices.set(step,index);builds++;return index;
 }
 return {forStep,get builds(){return builds;}};
}
export function planNorthApron(extent,inner,weight,height,data,walks,patches=[],step=10,region=null,routeCache=null){
 if(step!==10&&step!==5)return [];
 if(!Array.isArray(extent)||!Array.isArray(inner)||extent.length!==4||inner.length!==4||![...extent,...inner].every(Number.isFinite)||!walks?.routes?.length||!data?.volumes?.length)return [];
 const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
 const boxes=data.volumes.filter(v=>v.ring?.length>=3&&v.ring.every(valid)&&Number.isFinite(v.base_y)).map(v=>({base:v.base_y,b:[Math.min(...v.ring.map(p=>p[0])),Math.min(...v.ring.map(p=>p[1])),Math.max(...v.ring.map(p=>p[0])),Math.max(...v.ring.map(p=>p[1]))]}));
 const bd=(x,z,b)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));
 const dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
 const half=step/2,pad=Math.SQRT2*half;
 const roots=[...(data.trees_measured||[]),...((step===5||region)?(data.trees_scattered||[]):[])].filter(valid),cells=[];
 const bounds=region||[-145,-250,180,inner[1]-2];
 const routeBlocked=(routeCache||createApronRouteCache(data,walks)).forStep(step);
 // Align to outer survey grid; do not extrapolate into the inner mesh or beyond a bounded northern apron.
 const ring=[[0,0],[0,half],[0,step],[half,step],[step,step],[step,half],[step,0],[half,0],[half,half]];
 for(let x=extent[0]+Math.max(0,Math.ceil((bounds[0]-extent[0])/step))*step;x+step<=Math.min(bounds[2],extent[2]);x+=step)
 for(let z=extent[1]+Math.max(0,Math.ceil((bounds[1]-extent[1])/step))*step;z+step<=Math.min(bounds[3],extent[3]);z+=step){
  if(x+step>inner[0]-2&&x<inner[2]+2&&z+step>inner[1]-2&&z<inner[3]+2)continue;
  const cx=x+half,cz=z+half;
  let nearest=null,d=Infinity;for(const v of boxes){const q=bd(cx,cz,v.b);if(q<d){d=q;nearest=v;}}
  if(!nearest||d<pad+6||d>140||routeBlocked(cx,cz,0)||roots.some(r=>Math.hypot(cx-r[0],cz-r[1])<pad+.55)||patches.some(p=>Math.hypot(cx-p.x,cz-p.z)<pad+p.radius))continue;
  const points=ring.map(([a,b])=>[x+a,height(x+a,z+b),z+b]);
  if(points.some(p=>!Number.isFinite(p[1])||p[1]>nearest.base-12||!(weight(p[0],p[2])>=.92)))continue;
  let steep=false;for(let a=0;a<points.length;a++)for(let b=a+1;b<points.length;b++)if(Math.abs(points[a][1]-points[b][1])>.65*Math.hypot(points[a][0]-points[b][0],points[a][2]-points[b][2]))steep=true;
  if(!steep)cells.push({x,z,points,step});
 }
 return cells;
}
// MAYOR-286: smaller render cells on the same coarse interpolated DEM, not higher-resolution survey.
export function refineNorthApron(extent,inner,weight,height,data,walks,patches=[],region=null,routeCache=createApronRouteCache(data,walks)){
 const coarse=planNorthApron(extent,inner,weight,height,data,walks,patches,10,region,routeCache);
 const occupied=new Set(coarse.map(c=>Math.round((c.x-extent[0])/10)+','+Math.round((c.z-extent[1])/10)));
 const fine=planNorthApron(extent,inner,weight,height,data,walks,patches,5,region,routeCache).filter(c=>!occupied.has(Math.floor((c.x-extent[0]+1e-7)/10)+','+Math.floor((c.z-extent[1]+1e-7)/10)));
 return {cells:[...coarse,...fine],coarseCells:coarse.length,fineCells:fine.length,areaM2:coarse.length*100+fine.length*25};
}
// Independent non-overlapping areas outside the fine DEM; conservative DBGT proxy, not a measured forest.
export function planSideAprons(extent,inner,weight,height,data,walks,patches=[],routeCache=createApronRouteCache(data,walks)){
 const east=refineNorthApron(extent,inner,weight,height,data,walks,patches,[inner[2]+2,-110,270,170],routeCache);
 const south=refineNorthApron(extent,inner,weight,height,data,walks,patches,[-145,inner[3]+2,180,260],routeCache);
 return {east,south};
}
// MAYOR-324: fill previously untested disjoint outer corridor bands, never the fine DEM.
// Same DBGT drape screening and conservative terrain/route/root/volume constraints.
export function planOuterCorridors(extent,inner,weight,height,data,walks,patches=[],routeCache=createApronRouteCache(data,walks)){
 if(!Array.isArray(inner)||inner.length!==4||!inner.every(Number.isFinite))return {};
 const [ix0,iz0,ix1,iz1]=inner;
 const regions={
  northWest:[ix0,-250,-145,iz0-2],
  northEast:[ix1+2,-250,270,-110],
  west:[ix0-90,-110,ix0-2,170],
  southWest:[ix0,iz1+2,-145,260],
  southEast:[ix1+2,170,270,260]
 };
 return Object.fromEntries(Object.entries(regions).map(([name,r])=>[name,
  r[0]<r[2]&&r[1]<r[3]?refineNorthApron(extent,inner,weight,height,data,walks,patches,r,routeCache):{cells:[],coarseCells:0,fineCells:0,areaM2:0}
 ]));
}
// MAYOR-341: source-gated residual outer understory beyond fixed study bands.
// Keep old cells, rendered crowns, route/root/volume/terrain clearance; no tree identities.
// Scope to the surveyed inner city's volumes, not all outlying settlements in VT334.
export function residualApronBounds(extent,inner,data){
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||!Array.isArray(inner)||inner.length!==4||!inner.every(Number.isFinite))return null;
 const rings=(data?.volumes||[]).filter(v=>{
  const r=v.ring;if(!Number.isFinite(v.base_y)||!Array.isArray(r)||r.length<3||!r.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])))return false;
  const x=r.reduce((s,p)=>s+p[0],0)/r.length,z=r.reduce((s,p)=>s+p[1],0)/r.length;
  return x>=inner[0]&&x<=inner[2]&&z>=inner[1]&&z<=inner[3];
 }).map(v=>v.ring);
 if(!rings.length)return null;
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const ring of rings)for(const [x,z] of ring){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}
 const bounds=[Math.max(extent[0],minX-140),Math.max(extent[1],minZ-140),Math.min(extent[2],maxX+140),Math.min(extent[3],maxZ+140)];
 return {bounds,localVolumes:rings.length,candidateGridCells:Math.max(0,Math.ceil((bounds[2]-bounds[0])/5))*Math.max(0,Math.ceil((bounds[3]-bounds[1])/5))};
}
export function planResidualApron(extent,inner,weight,height,data,walks,patches=[],existing=[],routeCache=createApronRouteCache(data,walks)){
 const empty={cells:[],coarseCells:0,fineCells:0,areaM2:0,reason:'missing-source'};
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||!Array.isArray(inner)||inner.length!==4||!inner.every(Number.isFinite)||!walks?.routes?.length)return empty;
 const scope=residualApronBounds(extent,inner,data);
 if(!scope)return empty;
 const {bounds,localVolumes,candidateGridCells}=scope;
 if(bounds[2]<=bounds[0]||bounds[3]<=bounds[1])return {...empty,reason:'outside'};
 if(candidateGridCells>20000)return {...empty,reason:'budget',localVolumes,candidateGridCells};
 const occupied=new Set();
 const keys=c=>{
  if(!c||![c.x,c.z,c.step].every(Number.isFinite)||![5,10].includes(c.step))return null;
  const i=(c.x-extent[0])/5,j=(c.z-extent[1])/5;
  if(Math.abs(i-Math.round(i))>1e-6||Math.abs(j-Math.round(j))>1e-6)return null;
  const out=[];for(let a=0;a<c.step/5;a++)for(let b=0;b<c.step/5;b++)out.push((Math.round(i)+a)+','+(Math.round(j)+b));return out;
 };
 for(const c of existing){const k=keys(c);if(!k)return {...empty,reason:'unaligned-existing'};for(const v of k)occupied.add(v);}
 const cells=[];let coarseCells=0,fineCells=0;
 for(const step of [10,5])for(const c of planNorthApron(extent,inner,weight,height,data,walks,patches,step,bounds,routeCache)){
  const k=keys(c);if(!k||k.some(v=>occupied.has(v)))continue;
  for(const v of k)occupied.add(v);cells.push(c);if(step===10)coarseCells++;else fineCells++;
 }
 return {cells,coarseCells,fineCells,areaM2:coarseCells*100+fineCells*25,localVolumes,candidateGridCells,reason:cells.length?'ready':'empty'};
}
// Area-weighted smooth normals, welded only within each lobe (not across adjacent crowns).
export function smoothOuterLobeNormals(vertices,verticesPerLobe){
 if(!verticesPerLobe||verticesPerLobe%9||vertices.length%verticesPerLobe)throw new RangeError('Invalid outer lobe triangle layout');
 const out=[];
 for(let start=0;start<vertices.length;start+=verticesPerLobe){
  const end=start+verticesPerLobe, sums=new Map();
  const key=i=>[vertices[i],vertices[i+1],vertices[i+2]].map(v=>Math.round(v*1e6)).join(',');
  for(let i=start;i<end;i+=9){
   const ux=vertices[i+3]-vertices[i],uy=vertices[i+4]-vertices[i+1],uz=vertices[i+5]-vertices[i+2];
   const vx=vertices[i+6]-vertices[i],vy=vertices[i+7]-vertices[i+1],vz=vertices[i+8]-vertices[i+2];
   const n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
   for(let j=i;j<i+9;j+=3){const k=key(j),s=sums.get(k)||[0,0,0];for(let a=0;a<3;a++)s[a]+=n[a];sums.set(k,s);}
  }
  for(let i=start;i<end;i+=3){const n=sums.get(key(i)),m=Math.hypot(...n);out.push(...(Number.isFinite(m)&&m>1e-12?n.map(v=>v/m):[0,1,0]));}
 }
 return out;
}
export function northApronVertices(cells){
 const out=[];for(const c of cells){const points=c.points.map((p,i)=>[p[0],p[1]+(i===8?(c.step===5?.14:.28):.035),p[2]]);
 for(let i=0;i<8;i++)out.push(...points[8],...points[i],...points[(i+1)%8]);}
 return out;
}
// MAYOR-326: refine render relief only inside already-admitted source cells.
// Additional samples must meet the original source threshold and slope limit.
// Heights are illustrative understory, not surveyed vegetation. No extra footprint.
export function refinedApronSurface(cells,heightAt,weightAt){
 const positions=[],stats={refinedCells:0,fallbackCells:0,refinedAreaM2:0,triangles:0};
 for(const cell of cells){
  const n=cell.step/2.5,points=[];
  let valid=n===2||n===4;
  for(let i=0;i<=n&&valid;i++)for(let j=0;j<=n;j++){
   const x=cell.x+i*2.5,z=cell.z+j*2.5,h=heightAt(x,z),w=weightAt(x,z);
   if(!Number.isFinite(h)||!Number.isFinite(w)||w<.92){valid=false;break;}
   const strength=.5+.5*Math.max(0,Math.min(1,(w-.92)/.08));
   const shape=i===0||j===0||i===n||j===n?0:Math.sin(Math.PI*i/n)*Math.sin(Math.PI*j/n);
   const lift=.035+((n===4?.65:.32)-.035)*strength*shape;
   points.push({x,z,h,vertex:[x,h+lift,z]});
  }
  for(let i=0;i<points.length&&valid;i++)for(let j=i+1;j<points.length;j++){
   const a=points[i],b=points[j];if(Math.abs(a.h-b.h)>.65*Math.hypot(a.x-b.x,a.z-b.z)){valid=false;break;}
  }
  if(!valid){positions.push(...northApronVertices([cell]));stats.fallbackCells++;continue;}
  const at=(i,j)=>points[i*(n+1)+j].vertex;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)positions.push(...at(i,j),...at(i,j+1),...at(i+1,j),...at(i+1,j),...at(i,j+1),...at(i+1,j+1)); // match the surveyed outer grid b-c diagonal
  stats.refinedCells++;stats.refinedAreaM2+=cell.step*cell.step;
 }
 stats.triangles=positions.length/9;
 return {positions,...stats};
}

// MAYOR-327: reuse the same registered DBGT drape as the underlying outer terrain.
export function apronDrapeUV(positions,extent){
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||positions.length%3||extent[2]<=extent[0]||extent[3]<=extent[1])throw new RangeError('Invalid apron drape geometry');
 const [x0,z0,x1,z1]=extent,out=[];
 for(let i=0;i<positions.length;i+=3){
  const u=(positions[i]-x0)/(x1-x0),v=1-(positions[i+2]-z0)/(z1-z0);
  if(!Number.isFinite(u+v)||u< -1e-7||u>1+1e-7||v< -1e-7||v>1+1e-7)throw new RangeError('Apron outside registered drape');
  out.push(Math.max(0,Math.min(1,u)),Math.max(0,Math.min(1,v)));
 }
 return out;
}
// Source colour is a land-cover proxy, not a species colour measurement.
export function outerProxyColour(r,g,b){
 if(![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return null;
 const linear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
 return [r,g,b].map(v=>linear(v)*.86+.014);
}
// MAYOR-328: use the actual registered terrain material, including its land-cover shader.
// A plain material with the same UV still renders dark source-hillshade rectangles.
export function requireApronTerrainMaterial(material,texture){
 if(!texture||!material||material.map!==texture||typeof material.onBeforeCompile!=='function')throw new Error('Missing registered terrain material');
 return material;
}
// Hot-path lookup: avoid allocating RGBA arrays for every candidate surface sample.
export function outerDrapePixelIndex(x,z,extent,width,height){
 const u=(x-extent[0])/(extent[2]-extent[0]),v=(z-extent[1])/(extent[3]-extent[1]);
 if(!Number.isFinite(u+v)||u<0||u>1||v<0||v>1||!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0)return -1;
 return 4*(Math.min(height-1,Math.floor(v*height))*width+Math.min(width-1,Math.floor(u*width)));
}
function attachNorthApron(THREE,layer,cells,sector,heightAt,weightAt,texture,extent,terrainMaterial){
 const {positions:verts,...stats}=refinedApronSurface(cells,heightAt,weightAt);
 if(!verts.length)return {...stats,drapeUvVertices:0,drapeRegistered:false,terrainMaterialShared:false};
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
 // Shared coordinates (including neighbouring cells) receive continuous area-weighted normals.
 // Positions, source mask and triangle count remain exactly unchanged.
 geo.setAttribute('normal',new THREE.Float32BufferAttribute(smoothOuterLobeNormals(verts,verts.length),3));geo.computeBoundingSphere();
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(apronDrapeUV(verts,extent),2));
 const material=requireApronTerrainMaterial(terrainMaterial,texture);
 const mesh=new THREE.Mesh(geo,material);mesh.name='civita-'+sector+'-apron-understory-study';mesh.receiveShadow=true;
 mesh.userData={interpretive:true,source:'Regione Lazio DBGT 2014 outer colour drape proxy',cells:cells.length,areaM2:cells.reduce((sum,c)=>sum+(c.step||10)**2,0),physicalCollider:false,relief:stats};layer.add(mesh);return {...stats,drapeUvVertices:geo.attributes.uv.count,drapeRegistered:material.map===texture,terrainMaterialShared:mesh.material===terrainMaterial};
}

// Preserve the old admission gate, then attempt a smoother original proxy with every added vertex screened.
export function chooseOuterPatchMesh(patch,coarse,detail,heightAt,weightAt){
 const baseline=buildOuterPatchVertices(patch,coarse,heightAt,weightAt);
 if(!baseline)return null;
 const refined=buildOuterPatchVertices(patch,detail,heightAt,weightAt);
 return refined?{vertices:refined,verticesPerLobe:detail.length,refined:true}:{vertices:baseline,verticesPerLobe:coarse.length,refined:false};
}

export function attachOuterWoodland(THREE,layer,grid,innerExtent,texture,heightAt,data,walks,terrainMaterial){
 if(!walks?.routes?.length){layer.userData.outerWoodlandStatus='empty';layer.userData.outerWoodlandPatches=0;layer.userData.outerWoodlandDiagnostics={reason:'missing-registered-routes'};return;}
 const image=texture?.image;
 if(!image||!image.width||!image.height||typeof document==='undefined'){layer.userData.outerWoodlandStatus='no-image';return;}
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx){layer.userData.outerWoodlandStatus='no-sampler';return;}
 ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
 const e=grid.extent,index=(x,z)=>outerDrapePixelIndex(x,z,e,canvas.width,canvas.height);
 const sample=(x,z)=>{const i=index(x,z);return i<0?null:[pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]];};
 const weight=(x,z)=>{const i=index(x,z);return i<0?0:woodlandWeight(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);};
 const routeDiagnostics={},plan=planOuterWoodland(e,innerExtent,weight,heightAt,data,480,walks,routeDiagnostics);
 const template=new THREE.IcosahedronGeometry(1,0),detail=new THREE.IcosahedronGeometry(1,1);
 const positions=template.attributes.position.array,detailPositions=detail.attributes.position.array,blocks=new Map();
 let accepted=0,rejected=0,triangles=0,refinedPatches=0;const renderedPatches=[];
 // Keep existing candidate locations. Reject unsupported full geometry; no new plants or mask.
 for(const patch of plan){
  const meshPlan=chooseOuterPatchMesh(patch,positions,detailPositions,heightAt,weight);
  if(!meshPlan){rejected++;continue;}
  const verts=meshPlan.vertices;if(meshPlan.refined)refinedPatches++;
  const key=Math.floor(patch.x/160)+','+Math.floor(patch.z/160);
  if(!blocks.has(key))blocks.set(key,{positions:[],colors:[],normals:[]});
  const block=blocks.get(key),rgba=sample(patch.x,patch.z),color=(rgba&&outerProxyColour(...rgba.slice(0,3)))||[.06+patch.tone*.035,.115+patch.tone*.055,.03+patch.tone*.018];
  block.positions.push(...verts);
  block.normals.push(...smoothOuterLobeNormals(verts,meshPlan.verticesPerLobe));
  for(let i=0;i<verts.length/3;i++)block.colors.push(...color);
  accepted++;renderedPatches.push(patch);triangles+=verts.length/9;
 }
 template.dispose();detail.dispose();
 layer.userData.outerWoodlandStatus=accepted?'ready':'empty';
 layer.userData.outerWoodlandPatches=accepted;
 const routeCache=createApronRouteCache(data,walks);
 const north=refineNorthApron(e,innerExtent,weight,heightAt,data,walks,renderedPatches,null,routeCache);
 const apronRelief={north:attachNorthApron(THREE,layer,north.cells,'north',heightAt,weight,texture,e,terrainMaterial)};
 const {east,south}=planSideAprons(e,innerExtent,weight,heightAt,data,walks,renderedPatches,routeCache);
 apronRelief.east=attachNorthApron(THREE,layer,east.cells,'east',heightAt,weight,texture,e,terrainMaterial);apronRelief.south=attachNorthApron(THREE,layer,south.cells,'south',heightAt,weight,texture,e,terrainMaterial);
 const corridors=planOuterCorridors(e,innerExtent,weight,heightAt,data,walks,renderedPatches,routeCache);
 for(const [sector,study] of Object.entries(corridors))apronRelief[sector]=attachNorthApron(THREE,layer,study.cells,sector,heightAt,weight,texture,e,terrainMaterial);
 const residual=planResidualApron(e,innerExtent,weight,heightAt,data,walks,renderedPatches,[...north.cells,...east.cells,...south.cells,...Object.values(corridors).flatMap(c=>c.cells)],routeCache);
 const residualRelief=attachNorthApron(THREE,layer,residual.cells,'residual',heightAt,weight,texture,e,terrainMaterial);
 const corridorSummary=Object.fromEntries(Object.entries(corridors).map(([sector,study])=>[sector,{cells:study.cells.length,areaM2:study.areaM2,coarseCells:study.coarseCells,fineCells:study.fineCells}]));
 layer.userData.outerWoodlandDiagnostics={corridors:corridorSummary,apronRelief,residualRelief,residualApron:{cells:residual.cells.length,coarseCells:residual.coarseCells,fineCells:residual.fineCells,areaM2:residual.areaM2,localVolumes:residual.localVolumes,candidateGridCells:residual.candidateGridCells,reason:residual.reason},rejectedCrownReservationsReleased:rejected,apronRouteIndexBuilds:routeCache.builds,smoothLobes:accepted*3,refinedPatches,coarsePatches:accepted-refinedPatches,planned:plan.length,accepted,rejected,...routeDiagnostics,northApronCells:north.cells.length,northApronM2:north.areaM2,northApronCoarseCells:north.coarseCells,northApronFineCells:north.fineCells,eastApronCells:east.cells.length,eastApronM2:east.areaM2,eastApronCoarseCells:east.coarseCells,eastApronFineCells:east.fineCells,southApronCells:south.cells.length,southApronM2:south.areaM2,southApronCoarseCells:south.coarseCells,southApronFineCells:south.fineCells};
 if(!accepted)return;
 const material=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,flatShading:false});
 const group=new THREE.Group();group.name='civita-outer-woodland-study';
 group.userData={interpretive:true,source:'Regione Lazio DBGT 2014 colour drape proxy',patches:accepted,lobes:accepted*3,triangles,physicalCollider:false};
 for(const [key,block] of blocks){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(block.positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(block.colors,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(block.normals,3));geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,material);mesh.name='outer-woodland-'+key;mesh.receiveShadow=true;group.add(mesh);
 }
 layer.add(group);
}
