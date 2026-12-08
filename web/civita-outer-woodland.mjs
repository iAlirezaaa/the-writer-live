import {buildOuterPatchVertices} from './civita-outer-woodland-contact.mjs?v=mayor247';
// MAYOR-224: bounded interpretive volume on existing licensed outer DBGT drape; not a tree survey.
export function woodlandWeight(r,g,b,a=255){
 if(a!==255||![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return 0;
 const linear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
 const x=linear(r),y=linear(g),z=linear(b);
 const smooth=(lo,hi,v)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
 return smooth(.135,.21,(y-x)/Math.max(.0001,y+x))*smooth(.10,.22,(y-z)/Math.max(.0001,y+z));
}
export function planOuterWoodland(extent,innerExtent,weightAt,heightAt,data={},limit=480){
 if(!Array.isArray(extent)||!Array.isArray(innerExtent)||extent.length!==4||innerExtent.length!==4||![...extent,...innerExtent].every(Number.isFinite))return [];
 const [x0,z0,x1,z1]=extent,[ix0,iz0,ix1,iz1]=innerExtent;
 const radius=6,spacing=16,margin=radius+2,cap=Math.max(0,Math.min(480,Math.floor(limit)||0));
 const buckets=new Map(),key=(x,z)=>Math.floor(x/32)+','+Math.floor(z/32);
 for(const t of [...(data.trees_measured||[]),...(data.trees_scattered||[])]){
  if(![t[0],t[1]].every(Number.isFinite))continue;
  const k=key(t[0],t[1]);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(t);
 }
 const boxes=(data.volumes||[]).filter(v=>Array.isArray(v.ring)&&v.ring.length).map(({ring})=>[Math.min(...ring.map(p=>p[0]))-margin,Math.min(...ring.map(p=>p[1]))-margin,Math.max(...ring.map(p=>p[0]))+margin,Math.max(...ring.map(p=>p[1]))+margin]);
 const lines=[...(data.paths||[]).map(p=>p.points),...(data.bridge_edges||[]),...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])].filter(Array.isArray);
 const segments=lines.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b])).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite));
 const dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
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
export function planNorthApron(extent,inner,weight,height,data,walks,patches=[],step=10){
 if(step!==10&&step!==5)return [];
 if(!Array.isArray(extent)||!Array.isArray(inner)||extent.length!==4||inner.length!==4||![...extent,...inner].every(Number.isFinite)||!walks?.routes?.length||!data?.volumes?.length)return [];
 const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
 const boxes=data.volumes.filter(v=>v.ring?.length>=3&&v.ring.every(valid)&&Number.isFinite(v.base_y)).map(v=>({base:v.base_y,b:[Math.min(...v.ring.map(p=>p[0])),Math.min(...v.ring.map(p=>p[1])),Math.max(...v.ring.map(p=>p[0])),Math.max(...v.ring.map(p=>p[1]))]}));
 const bd=(x,z,b)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));
 const dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
 const half=step/2,pad=Math.SQRT2*half,segments=[],offset=walks.osm_offset?.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 const add=(line,clear)=>{if(Array.isArray(line))for(let i=1;i<line.length;i++)if(valid(line[i-1])&&valid(line[i]))segments.push([line[i-1],line[i],clear+pad]);};
 for(const r of walks.routes)add(r.points,6);
 for(const r of data.paths||[])add((r.points||[]).map(p=>valid(p)?[p[0]+offset[0],p[1]+offset[1]]:null),3);
 for(const r of [...(data.bridge_edges||[]),...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])])add(r,3);
 const roots=[...(data.trees_measured||[]),...(step===5?(data.trees_scattered||[]):[])].filter(valid),cells=[];
 // Align to outer survey grid; do not extrapolate into the inner mesh or beyond a bounded northern apron.
 const ring=[[0,0],[0,half],[0,step],[half,step],[step,step],[step,half],[step,0],[half,0],[half,half]];
 for(let x=extent[0]+Math.max(0,Math.ceil((-145-extent[0])/step))*step;x+step<=Math.min(180,extent[2]);x+=step)
 for(let z=extent[1]+Math.max(0,Math.ceil((-250-extent[1])/step))*step;z+step<=Math.min(inner[1]-2,extent[3]);z+=step){
  const cx=x+half,cz=z+half;
  let nearest=null,d=Infinity;for(const v of boxes){const q=bd(cx,cz,v.b);if(q<d){d=q;nearest=v;}}
  if(!nearest||d<pad+6||d>140||segments.some(([a,b,p])=>dist(cx,cz,a,b)<p)||roots.some(r=>Math.hypot(cx-r[0],cz-r[1])<pad+.55)||patches.some(p=>Math.hypot(cx-p.x,cz-p.z)<pad+p.radius))continue;
  const points=ring.map(([a,b])=>[x+a,height(x+a,z+b),z+b]);
  if(points.some(p=>!Number.isFinite(p[1])||p[1]>nearest.base-12||!(weight(p[0],p[2])>=.92)))continue;
  let steep=false;for(let a=0;a<points.length;a++)for(let b=a+1;b<points.length;b++)if(Math.abs(points[a][1]-points[b][1])>.65*Math.hypot(points[a][0]-points[b][0],points[a][2]-points[b][2]))steep=true;
  if(!steep)cells.push({x,z,points,step});
 }
 return cells;
}
// MAYOR-286: smaller render cells on the same coarse interpolated DEM, not higher-resolution survey.
export function refineNorthApron(extent,inner,weight,height,data,walks,patches=[]){
 const coarse=planNorthApron(extent,inner,weight,height,data,walks,patches,10);
 const occupied=new Set(coarse.map(c=>Math.round((c.x-extent[0])/10)+','+Math.round((c.z-extent[1])/10)));
 const fine=planNorthApron(extent,inner,weight,height,data,walks,patches,5).filter(c=>!occupied.has(Math.floor((c.x-extent[0]+1e-7)/10)+','+Math.floor((c.z-extent[1]+1e-7)/10)));
 return {cells:[...coarse,...fine],coarseCells:coarse.length,fineCells:fine.length,areaM2:coarse.length*100+fine.length*25};
}
export function northApronVertices(cells){
 const out=[];for(const c of cells){const points=c.points.map((p,i)=>[p[0],p[1]+(i===8?(c.step===5?.14:.28):.035),p[2]]);
 for(let i=0;i<8;i++)out.push(...points[8],...points[i],...points[(i+1)%8]);}
 return out;
}
function attachNorthApron(THREE,layer,cells){
 if(!cells.length)return;
 const verts=northApronVertices(cells),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.computeVertexNormals();geo.computeBoundingSphere();
 const material=new THREE.MeshStandardMaterial({color:0x344825,roughness:1,flatShading:true});
 const mesh=new THREE.Mesh(geo,material);mesh.name='civita-north-apron-understory-study';mesh.receiveShadow=true;
 mesh.userData={interpretive:true,source:'Regione Lazio DBGT 2014 outer colour drape proxy',cells:cells.length,areaM2:cells.reduce((sum,c)=>sum+(c.step||10)**2,0),physicalCollider:false};layer.add(mesh);
}

export function attachOuterWoodland(THREE,layer,grid,innerExtent,texture,heightAt,data,walks){
 const image=texture?.image;
 if(!image||!image.width||!image.height||typeof document==='undefined'){layer.userData.outerWoodlandStatus='no-image';return;}
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx){layer.userData.outerWoodlandStatus='no-sampler';return;}
 ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
 const e=grid.extent,weight=(x,z)=>{const u=(x-e[0])/(e[2]-e[0]),v=(z-e[1])/(e[3]-e[1]);if(!Number.isFinite(u+v)||u<0||u>1||v<0||v>1)return 0;
 const i=4*(Math.min(canvas.height-1,Math.floor(v*canvas.height))*canvas.width+Math.min(canvas.width-1,Math.floor(u*canvas.width)));return woodlandWeight(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);};
 const plan=planOuterWoodland(e,innerExtent,weight,heightAt,data);
 const template=new THREE.IcosahedronGeometry(1,0);
 const positions=template.attributes.position.array,blocks=new Map();
 let accepted=0,rejected=0,triangles=0;
 // Keep existing candidate locations. Reject unsupported full geometry; no new plants or mask.
 for(const patch of plan){
  const verts=buildOuterPatchVertices(patch,positions,heightAt,weight);
  if(!verts){rejected++;continue;}
  const key=Math.floor(patch.x/160)+','+Math.floor(patch.z/160);
  if(!blocks.has(key))blocks.set(key,{positions:[],colors:[]});
  const block=blocks.get(key),color=[.06+patch.tone*.035,.115+patch.tone*.055,.03+patch.tone*.018];
  block.positions.push(...verts);
  for(let i=0;i<verts.length/3;i++)block.colors.push(...color);
  accepted++;triangles+=verts.length/9;
 }
 template.dispose();
 layer.userData.outerWoodlandStatus=accepted?'ready':'empty';
 layer.userData.outerWoodlandPatches=accepted;
 const north=refineNorthApron(e,innerExtent,weight,heightAt,data,walks,plan);
 attachNorthApron(THREE,layer,north.cells);
 layer.userData.outerWoodlandDiagnostics={planned:plan.length,accepted,rejected,northApronCells:north.cells.length,northApronM2:north.areaM2,northApronCoarseCells:north.coarseCells,northApronFineCells:north.fineCells};
 if(!accepted)return;
 const material=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,flatShading:true});
 const group=new THREE.Group();group.name='civita-outer-woodland-study';
 group.userData={interpretive:true,source:'Regione Lazio DBGT 2014 colour drape proxy',patches:accepted,lobes:accepted*3,triangles,physicalCollider:false};
 for(const [key,block] of blocks){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(block.positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(block.colors,3));
  geo.computeVertexNormals();geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,material);mesh.name='outer-woodland-'+key;mesh.receiveShadow=true;group.add(mesh);
 }
 layer.add(group);
}
