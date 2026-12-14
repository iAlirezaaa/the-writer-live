// MAYOR-417: diagnostic frontal view of the surveyed candidate edge, not a calibrated photograph.
// DBGT VT334_0000036776-301 edge 5: endpoints [8.81,6.68], [2.21,8.57].
// The facade identity, window measurements and camera elevation are interpretive.
export function arcangeliViewPose(aspect,streetY=-3){
 if(!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(streetY))throw new RangeError('Invalid viewport or town elevation');
 const a=[8.81,6.68],b=[2.21,8.57],dx=b[0]-a[0],dz=b[1]-a[1],width=Math.hypot(dx,dz),height=10.14-.74;
 const target=[(a[0]+b[0])/2,(.74+10.14)/2+streetY,(a[1]+b[1])/2];
 const fov=aspect<1?64:54,tan=Math.tan(fov*Math.PI/360);
 const distance=Math.max(12,1.12*height/(2*tan),1.20*width/(2*tan*aspect));
 // MAYOR-419: the installed red flagpole obscures the frontal frame at the old pose.
 // A 2.2 m tangent shift is an interpretive camera adjustment, not a change to city geometry.
 const normal=[-dz/width,dx/width],tangent=[dx/width,dz/width],lateralM=2.2;
 return {pos:[target[0]+normal[0]*distance+tangent[0]*lateralM,target[1],target[2]+normal[1]*distance+tangent[1]*lateralM],target,fov,distance,width,height,normal,lateralM};
}

// MAYOR-418: the cutaway home is a nested layer with duplicate mesh names.
// Select city walls and panes as direct siblings, never the first recursive pane.
export function arcangeliSceneMeshes(root){
 const layer=root?.name==='civita-measured-buildings'?root:root?.getObjectByName('civita-measured-buildings');
 const walls=layer?.children.find(mesh=>mesh.name==='civita-building-walls');
 const panes=layer?.children.find(mesh=>mesh.name==='civita-window-panes');
 return walls?.isMesh&&panes?.isInstancedMesh?{walls,panes}:null;
}
