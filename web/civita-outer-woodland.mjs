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
export function attachOuterWoodland(THREE,layer,grid,innerExtent,texture,heightAt,data){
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
 layer.userData.outerWoodlandDiagnostics={planned:plan.length,accepted,rejected};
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
