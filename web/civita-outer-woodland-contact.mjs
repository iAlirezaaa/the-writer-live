// MAYOR-247: terrain-following original geometry for existing proxy-supported outer woodland; not a measured species or extent.
export function outerLobeVertex(l,v,heightAt,weightAt){
 if(![l.x,l.z,l.ground,l.y,l.yaw,l.sx,l.sy,l.sz,...v].every(Number.isFinite))return null;
 const c=Math.cos(l.yaw),s=Math.sin(l.yaw),dx=v[0]*l.sx,dz=v[2]*l.sz;
 const x=l.x+c*dx+s*dz,z=l.z-s*dx+c*dz;
 const h=heightAt(x,z),w=weightAt(x,z);
 if(!Number.isFinite(h)||!Number.isFinite(w)||w<.85)return null;
 return [x,h+(l.y-l.ground)+v[1]*l.sy,z];
}
export function buildOuterPatchVertices(patch,positions,heightAt,weightAt){
 const out=[];
 for(const l of patch.lobes){
  const verts=[];
  for(let i=0;i<positions.length;i+=3){
   const v=outerLobeVertex(l,[positions[i],positions[i+1],positions[i+2]],heightAt,weightAt);
   if(!v)return null;
   verts.push(...v);
  }
  out.push(...verts);
 }
 return out;
}
