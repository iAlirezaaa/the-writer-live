// MAYOR-226: lower-slope cover study on existing licensed source proxy; not a measured vegetation survey.
export function slopeWoodlandWeight(r,g,b,a=255){
 if(a!==255||![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return 0;
 const linear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;},smooth=(lo,hi,v)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
 const x=linear(r),y=linear(g),z=linear(b);return smooth(.135,.21,(y-x)/Math.max(.0001,y+x))*smooth(.10,.22,(y-z)/Math.max(.0001,y+z));
}

export function planSlopeWoodland(extent,weightAt,heightAt,data={},limit=180,diagnostics={}){
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite))return [];
 const maxRadius=2.8,spacing=3,cap=Math.max(0,Math.min(180,Math.floor(limit)||0));
 const core=[-140,-115,180,80],dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);};
 const volumes=(data.volumes||[]).filter(v=>Array.isArray(v.ring)&&v.ring.length>=3&&v.ring.every(p=>[p[0],p[1]].every(Number.isFinite))).map(v=>({id:v.id,base:v.base_y,ring:v.ring,box:[Math.min(...v.ring.map(p=>p[0])),Math.min(...v.ring.map(p=>p[1])),Math.max(...v.ring.map(p=>p[0])),Math.max(...v.ring.map(p=>p[1]))]})).filter(v=>v.box[0]<core[2]+100&&v.box[2]>core[0]-100&&v.box[1]<core[3]+100&&v.box[3]>core[1]-100);
 const coreVolumes=volumes.filter(v=>Number.isFinite(v.base)&&v.box[0]<core[2]&&v.box[2]>core[0]&&v.box[1]<core[3]&&v.box[3]>core[1]);
 Object.assign(diagnostics,{candidates:0,clearanceRejected:0,noNearbyVolume:0,sourceRejected:0,heightRejected:0,reliefRejected:0,lobeRejected:0,supported:0,overlapRejected:0,accepted:0,nearbyVolumes:coreVolumes.length,byRadius:{}});
 if(!coreVolumes.length||!cap)return [];
 const boxDist=(x,z,b)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));
 const lines=[...(data.paths||[]).map(p=>p.points),...(data.bridge_edges||[]),...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])].filter(Array.isArray);
 const segments=lines.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b])).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite)).filter(([a,b])=>Math.max(a[0],b[0])>=core[0]-10&&Math.min(a[0],b[0])<=core[2]+10&&Math.max(a[1],b[1])>=core[1]-10&&Math.min(a[1],b[1])<=core[3]+10);
 const trees=[...(data.trees_measured||[]),...(data.trees_scattered||[])].filter(t=>[t[0],t[1]].every(Number.isFinite)&&t[0]>=core[0]-8&&t[0]<=core[2]+8&&t[1]>=core[1]-8&&t[1]<=core[3]+8);
 const result=[];
 for(let i=Math.ceil((Math.max(extent[0],core[0])+1.2)/spacing);i*spacing<=Math.min(extent[2],core[2])-1.2;i++)for(let j=Math.ceil((Math.max(extent[1],core[1])+1.2)/spacing);j*spacing<=Math.min(extent[3],core[3])-1.2;j++){
  const x=i*spacing,z=j*spacing;diagnostics.candidates++;
  let nearest=null,nd=Infinity;for(const v of coreVolumes){const d=boxDist(x,z,v.box);if(d<nd){nearest=v;nd=d;}}
  if(!nearest||nd>90){diagnostics.noNearbyVolume++;continue;}
  const hash=(Math.imul(i,73856093)^Math.imul(j,19349663))>>>0,tone=(hash%997)/997;
  for(const radius of [2.8,1.8,1.2]){
   if(x-radius<Math.max(extent[0],core[0])||z-radius<Math.max(extent[1],core[1])||x+radius>Math.min(extent[2],core[2])||z+radius>Math.min(extent[3],core[3])||volumes.some(v=>boxDist(x,z,v.box)<radius+4)||trees.some(t=>Math.hypot(x-t[0],z-t[1])<radius+3)||segments.some(([a,b])=>dist(x,z,a,b)<radius+3)){diagnostics.clearanceRejected++;continue;}
   const heights=[];let reject=null;
   for(let dx=-2;dx<=2&&!reject;dx++)for(let dz=-2;dz<=2;dz++){
    const px=x+dx*radius/2,pz=z+dz*radius/2,w=weightAt(px,pz),h=heightAt(px,pz);
    if(!Number.isFinite(w)||w<.85){reject='sourceRejected';break;}
    if(!Number.isFinite(h)||h>nearest.base-12){reject='heightRejected';break;}
    heights.push(h);
   }
   if(reject){diagnostics[reject]++;continue;}
   if(Math.max(...heights)-Math.min(...heights)>2.1*radius/maxRadius){diagnostics.reliefRejected++;continue;}
   const scale=radius/maxRadius,lobes=[];
   for(let k=0;k<3;k++){const angle=tone*Math.PI*2+k*2*Math.PI/3,lx=x+Math.cos(angle)*.9*scale,lz=z+Math.sin(angle)*.9*scale,g=heightAt(lx,lz),w=weightAt(lx,lz);if(!Number.isFinite(g)||g>nearest.base-12||!Number.isFinite(w)||w<.85)break;lobes.push({x:lx,z:lz,y:g+.32*scale,ground:g,yaw:angle,sx:1.8*scale,sy:(.75+tone*.35)*scale,sz:1.55*scale});}
   if(lobes.length!==3){diagnostics.lobeRejected++;continue;}
   result.push({x,z,radius,tone,hash,nearVolume:nearest.id,lobes});diagnostics.supported++;break;
  }
 }
 const accepted=[];
 for(const p of result.sort((a,b)=>b.radius-a.radius||a.hash-b.hash||a.x-b.x||a.z-b.z)){
  if(accepted.length>=cap)break;
  if(accepted.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<p.radius+q.radius+.1)){diagnostics.overlapRejected++;continue;}
  accepted.push(p);diagnostics.byRadius[p.radius]=(diagnostics.byRadius[p.radius]||0)+1;
 }
 diagnostics.accepted=accepted.length;return accepted;
}

export function attachSlopeWoodland(THREE,layer,grid,texture,heightAt,data){
 const image=texture?.image;
 if(!image?.width||!image?.height||typeof document==='undefined'){layer.userData.slopeWoodlandStatus='no-image';return;}
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx){layer.userData.slopeWoodlandStatus='no-sampler';return;}ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,e=grid.extent;
 const sample=(x,z)=>{const u=(x-e[0])/(e[2]-e[0]),v=(z-e[1])/(e[3]-e[1]);if(!Number.isFinite(u+v)||u<0||u>1||v<0||v>1)return 0;const i=4*(Math.min(canvas.height-1,Math.floor(v*canvas.height))*canvas.width+Math.min(canvas.width-1,Math.floor(u*canvas.width)));return slopeWoodlandWeight(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);};
 const diagnostics={},plan=planSlopeWoodland(e,sample,heightAt,data,180,diagnostics);layer.userData.slopeWoodlandDiagnostics=diagnostics;layer.userData.slopeWoodlandStatus=plan.length?'ready':'empty';if(!plan.length)return;
 const group=new THREE.Group();group.name='civita-lower-slope-woodland';group.userData={interpretive:true,source:'Regione Lazio DBGT 2014 colour drape and measured lower terrain',patches:plan.length,diagnostics,triangles:plan.length*60,physicalCollider:false};
 const geo=new THREE.IcosahedronGeometry(1,0),material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),o=new THREE.Object3D(),c=new THREE.Color(),blocks=new Map();
 for(const p of plan){const k=Math.floor(p.x/48)+','+Math.floor(p.z/48);if(!blocks.has(k))blocks.set(k,[]);blocks.get(k).push(p);}
 for(const [key,patches] of blocks){const mesh=new THREE.InstancedMesh(geo,material,patches.length*3);mesh.name='lower-slope-'+key;let i=0;for(const p of patches)for(const l of p.lobes){o.position.set(l.x,l.y,l.z);o.rotation.set(0,l.yaw,0);o.scale.set(l.sx,l.sy,l.sz);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);c.setRGB(.06+p.tone*.045,.13+p.tone*.07,.028+p.tone*.022);mesh.setColorAt(i++,c);}mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();mesh.receiveShadow=true;group.add(mesh);}
 layer.add(group);
}
