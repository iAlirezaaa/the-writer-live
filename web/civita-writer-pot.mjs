// Original interpretive geometry; existing pot supports are not surveyed plants.
export function planWriterPot(radius,flowering=false,phase=0){
 if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(phase))return {leaves:[],flowers:[],stems:[]};
 const leaves=[],flowers=[],stems=[];
 for(let i=0;i<12;i++){
  const a=phase+i*2.3999632297,r=radius*(.32+.28*(i%3)/2),h=radius*(.52+.24*(i%4));
  const x=Math.cos(a)*r,z=Math.sin(a)*r;
  leaves.push({x,y:h,z,sx:radius*.48,sy:radius*.18,sz:radius*.32,angle:a});
  stems.push({x,y:h,z});
 }
 if(flowering)for(let i=0;i<5;i++){
  const a=phase+i*2.3999632297,x=Math.cos(a)*radius*.46,z=Math.sin(a)*radius*.46,y=radius*(1.65+.14*(i%3));
  stems.push({x,y,z});
  for(let j=0;j<5;j++){const b=j*Math.PI*2/5;
   flowers.push({x:x+Math.cos(b)*radius*.20,y,z:z+Math.sin(b)*radius*.20,sx:radius*.17,sy:radius*.13,sz:radius*.17,angle:b});
  }
 }
 return {leaves,flowers,stems};
}
export function attachWriterPot(THREE,parent,K,x,soilY,z,radius,flowering,name,phase=0){
 const p=planWriterPot(radius,flowering,phase),g=new THREE.Group();g.name=name;g.position.set(x,soilY,z);parent.add(g);
 const soil=new THREE.Mesh(new THREE.CircleGeometry(radius*.89,16),K.leafDark);soil.rotation.x=-Math.PI/2;g.add(soil);
 const geom=new THREE.SphereGeometry(1,7,5),o=new THREE.Object3D();
 for(const [key,mat] of [['leaves',K.leaf],['flowers',K.geranium]]){
  if(!p[key].length)continue;
  const mesh=new THREE.InstancedMesh(geom,mat,p[key].length);mesh.name=name+'-'+key;
  p[key].forEach((v,i)=>{o.position.set(v.x,v.y,v.z);o.scale.set(v.sx,v.sy,v.sz);o.rotation.set(0,-v.angle,0);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);});
  mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();g.add(mesh);
 }
 if(p.stems.length){
  const mesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,5),K.leafDark,p.stems.length),up=new THREE.Vector3(0,1,0);
  p.stems.forEach((v,i)=>{const end=new THREE.Vector3(v.x,v.y,v.z);o.position.copy(end).multiplyScalar(.5);o.quaternion.setFromUnitVectors(up,end.clone().normalize());o.scale.set(radius*.045,end.length(),radius*.045);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);});
  mesh.name=name+'-stems';mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=true;mesh.computeBoundingSphere();g.add(mesh);
 }
 g.userData={interpretive:true,physicalCollider:false,rootedAtExistingPot:true,leafCount:p.leaves.length,flowerPetals:p.flowers.length};
 return g;
}
