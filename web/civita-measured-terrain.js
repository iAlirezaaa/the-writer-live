import {refineInnerScarpMultiPlan,refineOuterScarpMultiPlan,scarpFanIndices} from './civita-scarp-multipoint.mjs?v=mayor389';
import {buildOuterSeamPlan,sampleOuterSeam,stitchedOuterGeometry,blendStitchedBoundaryNormals,extendOuterScarpPlan} from './civita-dem-seam.mjs?v=mayor375';
import {geoToCivita} from './civita-geo.mjs';
import {attachContinuousWoodland} from './civita-continuous-woodland.mjs?v=mayor435-cliff-relief';
import {createScarpPlan,scarpHeightAt} from './civita-scarp-refinement.mjs?v=mayor377-index';
import {createSegmentScarpPlan} from './civita-scarp-segments.mjs?v=mayor377-index';
import {attachSlopeWoodland,slopeLobeNormals} from './civita-slope-woodland.mjs?v=mayor349-canopy-form';
import {attachOuterWoodland} from './civita-outer-woodland.mjs?v=mayor341-residual-cover';
/* MAYOR-082 — terrain from the Regione Lazio DBGT 2014 survey (CC BY 4.0).
 * Heights are a linear TIN through surveyed contours, spot heights, scarps and road edges,
 * resampled by city/survey/build_civita_dbt.py. The draped image holds land cover only, no map labels.
 * Cliff strata follow published geology: tuff cap, pyroclastics, then clay. Their colour is interpretive.
 */
export const CIVITA_DBT_ATTRIBUTION='Regione Lazio, DBGT 2014 (CC BY 4.0)';
const dataUrl=name=>new URL('./data/'+name,import.meta.url);

// MAYOR-303: reject inconsistent grid metadata before allocating geometry.
export function validateDemGrid(g){
 if(!g||!Number.isSafeInteger(g.cols)||!Number.isSafeInteger(g.rows)||g.cols<2||g.rows<2||
    !Number.isFinite(g.step)||g.step<=0||!Array.isArray(g.extent)||g.extent.length!==4||
    !g.extent.every(Number.isFinite)||!Number.isSafeInteger(g.cols*g.rows)||g.cols*g.rows>4000000)
  throw new TypeError('Invalid DEM grid dimensions');
 const [x0,z0,x1,z1]=g.extent;
 const consistent=(span,n)=>span>0&&Math.abs(span-(n-1)*g.step)<=Math.max(1e-6,span*1e-9);
 if(!consistent(x1-x0,g.cols)||!consistent(z1-z0,g.rows))throw new TypeError('Invalid DEM extent / step');
 return g;
}

export function validateCivitaDbt(data){
 if(data?.source?.license!=='CC-BY-4.0'||!String(data.source.provider||'').includes('Regione Lazio'))
  throw new TypeError('Civita survey provenance missing');
 for(const key of ['inner','outer']){
  const g=data.dem?.[key];
  validateDemGrid(g);
 }
 if(!Array.isArray(data.volumes)||!data.volumes.length)throw new TypeError('Survey has no building volumes');
 return data;
}

export function decodeDem(buffer,grid,encoding){
 validateDemGrid(grid);
 if(!Number.isFinite(encoding?.scale)||encoding.scale<=0||!Number.isFinite(encoding?.offset))throw new TypeError('Invalid DEM encoding');
 const raw=new Uint16Array(buffer);
 if(raw.length!==grid.cols*grid.rows)throw new RangeError('DEM size does not match its description');
 const heights=new Float32Array(raw.length);
 for(let i=0;i<raw.length;i++){
  heights[i]=raw[i]/encoding.scale+encoding.offset;
  if(!Number.isFinite(heights[i]))throw new RangeError('Non-finite DEM height');
 }
 return {...grid,heights};
}

function bilinear(g,x,z){
 const u=(x-g.extent[0])/g.step,v=(z-g.extent[1])/g.step;
 if(!Number.isFinite(u)||!Number.isFinite(v)||u<0||v<0||u>g.cols-1||v>g.rows-1)return null;
 const i=Math.min(g.cols-2,Math.floor(u)),j=Math.min(g.rows-2,Math.floor(v)),a=u-i,b=v-j,c=g.cols,h=g.heights;
 return (1-b)*((1-a)*h[j*c+i]+a*h[j*c+i+1])+b*((1-a)*h[(j+1)*c+i]+a*h[(j+1)*c+i+1]);
}

export function createHeightSampler(inner,outer){
 return (x,z)=>{
  const a=bilinear(inner,x,z);if(a!==null)return a;
  const b=bilinear(outer,x,z);return b!==null?b:NaN;
 };
}

/* Rendered surface uses the b-c triangle diagonal, not bilinear interpolation.
 * Keep source interpolation separate. Match outer mesh cutout and 5cm offset. */
export function terrainInnerHole(inner){
 const m=inner.step,e=inner.extent;
 return [e[0]+m,e[1]+m,e[2]-m,e[3]-m];
}
function meshCellHeight(g,x,z,hole){
 const u=(x-g.extent[0])/g.step,v=(z-g.extent[1])/g.step;
 if(!Number.isFinite(u)||!Number.isFinite(v)||u<0||v<0||u>g.cols-1||v>g.rows-1)return NaN;
 const i=Math.min(g.cols-2,Math.floor(u)),j=Math.min(g.rows-2,Math.floor(v));
 let best=-Infinity;
 for(const k of [i,i-1])for(const l of [j,j-1]){
  if(k<0||l<0)continue;
  const a=u-k,b=v-l;if(a<0||a>1||b<0||b>1)continue;
  const X=g.extent[0]+k*g.step,Z=g.extent[1]+l*g.step;
  if(hole&&X>=hole[0]&&X+g.step<=hole[2]&&Z>=hole[1]&&Z+g.step<=hole[3])continue;
  const n=l*g.cols+k,h=g.heights,A=h[n],B=h[n+1],C=h[n+g.cols],D=h[n+g.cols+1];
  const y=a+b<=1?A+(B-A)*a+(C-A)*b:D+(C-D)*(1-a)+(B-D)*(1-b);
  if(Number.isFinite(y))best=Math.max(best,y);
 }
 return best===-Infinity?NaN:best;
}
export function createTerrainSurfaceSampler(inner,outer,scarpPlan=null,seamPlan=buildOuterSeamPlan(inner,outer)){
 const hole=terrainInnerHole(inner);
 return (x,z)=>{
  const a=scarpHeightAt(scarpPlan,inner,x,z)??meshCellHeight(inner,x,z,null);
  if(seamPlan)return Number.isFinite(a)?a:sampleOuterSeam(outer,seamPlan,x,z);
  const b=meshCellHeight(outer,x,z,hole)-.05;
  return Number.isFinite(a)?(Number.isFinite(b)?Math.max(a,b):a):b;
 };
}

/* One indexed grid. `hole` drops quads lying wholly inside a rectangle, where the finer grid takes over. */
export function terrainGeometry(THREE,g,hole=null,scarpPlan=null){
 const {cols,rows,step,extent:[x0,z0,x1,z1],heights}=g;
 const extra=scarpPlan?.selected||[],vertexCount=cols*rows+extra.length+extra.filter(q=>q.secondary).length;
 const position=new Float32Array(vertexCount*3),uv=new Float32Array(vertexCount*2);
 const added=new Map(),secondary=new Map();let next=cols*rows+extra.length;const put=(k,[x,z,y])=>{position.set([x,y,z],k*3);uv.set([(x-x0)/(x1-x0),1-(z-z0)/(z1-z0)],k*2);};extra.forEach((q,i)=>{const k=cols*rows+i;put(k,q.p);added.set(q.key,k);if(q.secondary){const id=next++;put(id,q.secondary.p);secondary.set(q.key,{id,part:q.secondary.partIndex});}});
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const k=j*cols+i,x=x0+i*step,z=z0+j*step;
  position[k*3]=x;position[k*3+1]=heights[k];position[k*3+2]=z;
  uv[k*2]=(x-x0)/(x1-x0);uv[k*2+1]=1-(z-z0)/(z1-z0);
 }
 const index=[];
 for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
  const x=x0+i*step,z=z0+j*step;
  if(hole&&x>=hole[0]&&x+step<=hole[2]&&z>=hole[1]&&z+step<=hole[3])continue;
  const a=j*cols+i,b=a+1,c=a+cols,d=c+1;
  const split=(i,j,k,key)=>{const s=secondary.get(key);index.push(...scarpFanIndices(i,j,k,added.get(key),s?.id,s?.part));};
  split(a,c,b,2*a);split(b,c,d,2*a+1);
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(position,3));
 geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 geometry.setIndex(index);
 geometry.computeVertexNormals();
 return geometry;
}

/* Cliffs are nearly vertical, so a top-down image smears on them. Steep ground is coloured in the shader
 * by its height instead, in bands, and every surface gets fine grain so it holds up close. */
// MAYOR-178: visual sector weights only. Di Buduo field report p.10,13
// and Lemaire et al. 2025 Fig.10 suggest a thin western cap and distinct
// northern layered / southern massive exposures. This is NOT a mapped formation.
export function cliffSectorStudy(x,z){
 const s=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
 if(!Number.isFinite(x)||!Number.isFinite(z))return {weight:0,capDepth:26,layered:0};
 return {weight:s(-150,-105,x)*(1-s(110,155,x))*s(-115,-75,z)*(1-s(70,115,z)),
  capDepth:3+21.5*s(-78,65,x),layered:1-s(-22,22,z)};
}
 // MAYOR-435: qualitative sector-dependent mineral relief, not surveyed fractures.
 const CLIFF_RELIEF_NORTH=[.65,1.35,.65],CLIFF_RELIEF_SOUTH=[1.42,.52,1.42];
 export function cliffReliefStretch(x,z,h,faceUp,footprint=0){
  if(![x,z,h,faceUp,footprint].every(Number.isFinite)||footprint<0)return [1,1,1];
  const s=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
  const {weight,capDepth,layered}=cliffSectorStudy(x,z);
  const t=weight*s(-capDepth-3.5,-capDepth+3.5,h)*(1-s(.35,.65,Math.abs(faceUp)))*(1-s(1,3,footprint));
  return CLIFF_RELIEF_SOUTH.map((v,i)=>1+t*(v+(CLIFF_RELIEF_NORTH[i]-v)*layered-1));
 }

// MAYOR-210: approximate BOSCO from the existing licensed 2014 land-cover drape.
 // The JPEG blends hillshade/noise and classes: this is not a polygon mask or current survey.
 // Source palette: woodland (58,74,44), grass (104,112,66), meadow (134,132,84).
 const WOOD_CONTRAST=[.135,.21],WOOD_BLUE=[.10,.22];
 export function drapeWoodlandWeight(r,g,b,hasMap=true){
  if(!hasMap||![r,g,b].every(Number.isFinite)||Math.min(r,g,b)<0)return 0;
  const s=(a,z,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(z-a)));return t*t*(3-2*t);};
  return s(...WOOD_CONTRAST,(g-r)/Math.max(.0001,g+r))*s(...WOOD_BLUE,(g-b)/Math.max(.0001,g+b));
 }
// MAYOR-304: keep a mineral floor on unsupported faces; this is colour only.
export function terrainMineralBlend(steep,smoothUp,faceUp){
 const ss=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
 if(![steep,smoothUp,faceUp].every(Number.isFinite))return 1;
 return Math.max(Math.max(0,Math.min(1,steep)),ss(.10,.32,1-Math.abs(smoothUp)),1-ss(.26,.52,Math.abs(faceUp)));
}


// MAYOR-402: source-colour continuity on the actual rendered terrain. This
// changes appearance, not elevations or the source plant inventory.
// Only near-neutral pixels can reduce face-by-face colour transitions. Only
// positively green pixels on moderate actual AND smoothed slopes can retain
// their existing source colour. Very steep faces retain the mineral floor.
export function terrainDrapeContinuity(steep,smoothUp,faceUp,r,g,b,hasMap=true){
 const old=terrainMineralBlend(steep,smoothUp,faceUp);
 if(!hasMap||![steep,smoothUp,faceUp,r,g,b].every(Number.isFinite)||Math.min(r,g,b)<0||Math.max(r,g,b)>1)return old;
 const ss=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
 const chroma=(Math.max(r,g,b)-Math.min(r,g,b))/Math.max(.0001,r,g,b);
 const neutral=(1-ss(.025,.09,chroma))*ss(.45,.65,Math.abs(faceUp));
 const continuous=ss(.10,.32,1-Math.abs(smoothUp));
 const floor=1-ss(.26,.52,Math.abs(faceUp));
 const green=drapeWoodlandWeight(r,g,b)*ss(.70,.88,Math.abs(smoothUp))*ss(.70,.88,Math.abs(faceUp));
 return Math.max(floor,(old+(continuous-old)*neutral)*(1-.65*green));
}

/* MAYOR-306: Giardino del Poeta, OSM way 692742596 v1 (ODbL).
 * Same geographic vertices and alignment as web/data/civita-gardens.json and
 * civita-walks.json; tests reject drift. This is a material context, NOT a
 * surveyed soil type, a new vegetation mask, or a terrain displacement. */
export const POET_GARDEN_WGS84=Object.freeze([[12.1157482,42.6285878],[12.115851,42.6285555],[12.1157907,42.6284517],[12.1156879,42.628484]].map(Object.freeze));
export const POET_GARDEN_OFFSET=Object.freeze([-3.5,-1.0]);
const poetRing=POET_GARDEN_WGS84.map(([lon,lat])=>{const q=geoToCivita(lat,lon);return [q.x+POET_GARDEN_OFFSET[0],q.z+POET_GARDEN_OFFSET[1]];});
const poetCentre=poetRing.reduce((c,q)=>[c[0]+q[0]/4,c[1]+q[1]/4],[0,0]);
const poetEdges=poetRing.map((a,i)=>{
 const b=poetRing[(i+1)%4],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
 let nx=-dz/len,nz=dx/len;
 if(nx*(poetCentre[0]-a[0])+nz*(poetCentre[1]-a[1])<0){nx=-nx;nz=-nz;}
 return [nx,nz,-nx*a[0]-nz*a[1]];
});
export function poetGardenMineralContext(x,z){
 if(!Number.isFinite(x)||!Number.isFinite(z))return 0;
 const d=Math.min(...poetEdges.map(([nx,nz,c])=>nx*x+nz*z+c));
 const t=Math.max(0,Math.min(1,d/.85));return t*t*(3-2*t);
}
const poetEdgeGLSL=poetEdges.map(([nx,nz,c])=>'d=min(d,dot(p,vec2('+nx.toFixed(8)+','+nz.toFixed(8)+'))+('+c.toFixed(8)+'));').join('\n');

// MAYOR-331: continuous mineral tint across the mapped garden's moderate slopes; interpretive finish, not a DEM or planting edit.
// This is an interpretive surface finish, not added planting or survey displacement.
export function poetGardenSlopeFinish(x,z,smoothUp){
 if(!Number.isFinite(smoothUp))return 0;
 const t=Math.max(0,Math.min(1,(1-Math.abs(smoothUp)-.08)/(.38-.08)));
 return .85*poetGardenMineralContext(x,z)*t*t*(3-2*t);
}


export function poetGardenSourceFinish(x,z,smoothUp,greenEvidence){
 if(![smoothUp,greenEvidence].every(Number.isFinite))return 0;
 const green=Math.max(0,Math.min(1,greenEvidence));
 return Math.max(poetGardenSlopeFinish(x,z,smoothUp),.65*poetGardenMineralContext(x,z)*(1-green));
}

// MAYOR-345: neutral source pixels inside the mapped garden need a continuous
// mineral finish; the former 65% opacity left the original triangle colour visible.
// Do not weaken the steep-face mineral gate or infer vegetation from missing pixels.
export function poetGardenNeutralFinish(x,z,greenEvidence,hasMap=true){
 if(!hasMap||!Number.isFinite(greenEvidence))return 0;
 const t=Math.max(0,Math.min(1,1-greenEvidence));
 return poetGardenMineralContext(x,z)*t*t*(3-2*t);
}
export function poetGardenReliefWeight(x,z,smoothUp,faceUp){
 if(![smoothUp,faceUp].every(Number.isFinite))return 0;
 const t=Math.max(0,Math.min(1,(Math.abs(faceUp)-.52)/.18));
 // Blend only moderate faces: steep exposed scarps retain original relief.
 return poetGardenMineralContext(x,z)*t*t*(3-2*t);
}
// MAYOR-365: preserve existing source-green ground only on supported moderate
// faces. The DBGT drape is a land-cover proxy, not an orthophoto or plant map.
// Do not alter global mineralBlend, terrain vertices or steep cliff treatment.
export function poetGardenGreenSupport(smoothUp,faceUp,greenEvidence,hasMap=true){
 if(!hasMap||![smoothUp,faceUp,greenEvidence].every(Number.isFinite))return 0;
 const smooth=(x)=>{const t=Math.max(0,Math.min(1,(Math.abs(x)-.52)/.18));return t*t*(3-2*t);};
 return Math.max(0,Math.min(1,greenEvidence))*smooth(smoothUp)*smooth(faceUp);
}
export function terrainMaterial(THREE,streetY){
 const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0});
 material.userData.woodlandCoverTint=true; // cover clone opt-in; raw source classification unchanged
 material.onBeforeCompile=shader=>{
  shader.uniforms.civitaStreetY={value:streetY};
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\nvarying vec3 vCivitaPos;\nvarying vec3 vCivitaNormal;')
   .replace('#include <fog_vertex>','#include <fog_vertex>\nvCivitaPos=(modelMatrix*vec4(transformed,1.0)).xyz;\nvCivitaNormal=normalize(mat3(modelMatrix)*objectNormal);');
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>',`#include <common>
uniform float civitaStreetY;
varying vec3 vCivitaPos;
varying vec3 vCivitaNormal;
float civitaPoetContext(vec2 p){float d=100000.0;${poetEdgeGLSL}return smoothstep(0.0,.85,d);}
// MAYOR-234: analytic isotropic 3D noise gradient.
float civitaHash3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
vec4 civitaNoiseGradient(vec3 p){
 vec3 i=floor(p),t=fract(p),u=t*t*(3.0-2.0*t),du=6.0*t*(1.0-t);
 float a=civitaHash3(i),b=civitaHash3(i+vec3(1,0,0)),c=civitaHash3(i+vec3(0,1,0)),d=civitaHash3(i+vec3(1,1,0));
 float e=civitaHash3(i+vec3(0,0,1)),f=civitaHash3(i+vec3(1,0,1)),g=civitaHash3(i+vec3(0,1,1)),j=civitaHash3(i+vec3(1,1,1));
 float lo=mix(mix(a,b,u.x),mix(c,d,u.x),u.y),hi=mix(mix(e,f,u.x),mix(g,j,u.x),u.y);
 vec3 grad=vec3(mix(mix(b-a,d-c,u.y),mix(f-e,j-g,u.y),u.z),mix(mix(c-a,d-b,u.x),mix(g-e,j-f,u.x),u.z),hi-lo)*du;
 return vec4(grad,mix(lo,hi,u.z));
}
float civitaHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float civitaNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(civitaHash(i),civitaHash(i+vec2(1,0)),f.x),mix(civitaHash(i+vec2(0,1)),civitaHash(i+vec2(1,1)),f.x),f.y);}
// A normalized blend of XY, YZ and XZ noise, independent of camera or raster UV.
float civitaRockPlanes(vec3 p,vec3 n){
 vec3 w=abs(n);w*=w;w/=max(w.x+w.y+w.z,.0001);
 return w.x*civitaNoise(p.yz)+w.y*civitaNoise(p.xz)+w.z*civitaNoise(p.xy);
}`)
   .replace('#include <color_fragment>',`#include <color_fragment>
{
 float h=vCivitaPos.y-civitaStreetY;
 float cliffPixelFade=smoothstep(.30,.90,length(fwidth(vCivitaPos))*1.8);
 // Real rendered triangle orientation, not an invented cliff displacement.
 vec3 faceCross=cross(dFdx(vCivitaPos),dFdy(vCivitaPos));
 vec3 faceNormal=faceCross/max(length(faceCross),.00001);
 faceNormal*=dot(faceNormal,vCivitaNormal)<0.0?-1.0:1.0;
 // MAYOR-157: suppress continuous horizontal stripes with world-space erosion columns.
 // The geological succession is retained as a broad colour transition, not invented strata geometry.
 vec2 cliffXZ=vCivitaPos.xz;
 // MAYOR-291: use actual triangle slope at close range, filtered at distance.
 float faceUp=length(faceCross)>.00001?abs(faceNormal.y):abs(normalize(vCivitaNormal).y);
 float smoothUp=abs(normalize(vCivitaNormal).y);
 float faceDetail=1.0-smoothstep(.35,1.4,length(fwidth(vCivitaPos)));
 float steep=smoothstep(.1,.32,1.0-mix(smoothUp,faceUp,faceDetail*.85));
 // Keep existing slope gates and add a conservative mineral floor independent of camera distance.
 float mineralBlend=max(steep,max(smoothstep(.10,.32,1.0-smoothUp),1.0-smoothstep(.26,.52,faceUp)));
 // MAYOR-402: keep the current source colour classification; only smooth
 // moderate neutral transitions and preserve source-green moderate ground.
 // No new green mask, plant position or terrain displacement is introduced.
 #ifdef USE_MAP
 vec3 sourceRGB=diffuseColor.rgb;
 float sourceChroma=(max(max(sourceRGB.r,sourceRGB.g),sourceRGB.b)-min(min(sourceRGB.r,sourceRGB.g),sourceRGB.b))/max(.0001,max(max(sourceRGB.r,sourceRGB.g),sourceRGB.b));
 float sourceNeutral=(1.0-smoothstep(.025,.09,sourceChroma))*smoothstep(.45,.65,faceUp);
 float sourceGreen=smoothstep(${WOOD_CONTRAST[0]},${WOOD_CONTRAST[1]},(sourceRGB.g-sourceRGB.r)/max(.0001,sourceRGB.g+sourceRGB.r))
                  *smoothstep(${WOOD_BLUE[0]},${WOOD_BLUE[1]},(sourceRGB.g-sourceRGB.b)/max(.0001,sourceRGB.g+sourceRGB.b));
 float sourceGreenSupport=sourceGreen*smoothstep(.70,.88,smoothUp)*smoothstep(.70,.88,faceUp);
 mineralBlend=max(1.0-smoothstep(.26,.52,faceUp),mix(mineralBlend,smoothstep(.10,.32,1.0-smoothUp),sourceNeutral)*(1.0-.65*sourceGreenSupport));
 #endif
 vec3 rock=vec3(0.);
 // MAYOR-192: the expensive rock branch has exactly zero contribution on flat terrain.
 if(steep>0.0||mineralBlend>0.0){
 float region=civitaNoise(cliffXZ*.035);
 float vertical=civitaNoise(cliffXZ*.22+vec2(h*.018,-h*.011));
 float broad=civitaNoise(cliffXZ*.065+vec2(h*.027,h*.013));
 float eroded=civitaNoise(cliffXZ*.43+vec2(h*.075,-h*.045));
 float grainRock=civitaNoise(cliffXZ*.93+vec2(h*.27,h*.19));
 float fissure=smoothstep(.68,.87,vertical)*(.45+.55*broad);
 float beds=civitaNoise(vec2(region*17.0,h*.11+vertical*4.0));
 vec3 tuff=mix(vec3(.32,.25,.18),vec3(.61,.49,.32),broad);
 vec3 pyro=mix(vec3(.38,.32,.24),vec3(.61,.50,.36),vertical);
 vec3 clay=mix(vec3(.42,.39,.32),vec3(.65,.60,.50),broad);
 rock=mix(clay,pyro,smoothstep(-97.0,-65.0,h+region*6.0));
 // Local interpretation, not calibrated strata boundaries: keep the global
 // transition outside this town envelope, and avoid copying survey pixels.
 float sectorWeight=smoothstep(-150.0,-105.0,cliffXZ.x)*(1.0-smoothstep(110.0,155.0,cliffXZ.x))*smoothstep(-115.0,-75.0,cliffXZ.y)*(1.0-smoothstep(70.0,115.0,cliffXZ.y));
 float capDepth=mix(3.0,24.5,smoothstep(-78.0,65.0,cliffXZ.x));
 float capMix=mix(smoothstep(-36.0,-16.0,h+region*5.0),smoothstep(-capDepth-3.5,-capDepth+3.5,h+(region-.5)*2.0),sectorWeight);
 rock=mix(rock,tuff,capMix);
 // MAYOR-170: world XYZ erosion faces and smaller mineral fragments, interpretive only.
 // MAYOR-232: isotropic world-space planes break the vertically stretched mineral texture.
 // Blend by actual surface direction; fade high frequency as a pixel spans metres.
 vec3 rockPos=vec3(cliffXZ.x,h,cliffXZ.y);
 float cliffFace=civitaRockPlanes(rockPos*.55,vCivitaNormal);
 float fineFace=mix(civitaRockPlanes(rockPos*1.8,vCivitaNormal),.5,cliffPixelFade);
 float seams=smoothstep(.72,.88,civitaRockPlanes(rockPos*.32,vCivitaNormal));
 rock*= (.75+eroded*.28+grainRock*.12+cliffFace*.20)*(1.0-fissure*.29)*(1.0-seams*.23)*(.92+fineFace*.15)*(.96+beds*.08);
 // Northern exposure has interrupted bedding; southern exposure reads as
 // more massive, with longer vertical fracture faces. No continuous stripes.
 float northLayered=1.0-smoothstep(-22.0,22.0,cliffXZ.y);
 float ledge=smoothstep(.65,.88,civitaNoise(vec2(cliffXZ.x*.055+cliffXZ.y*.03,h*.34+vertical*.85)))*smoothstep(.3,.75,broad);
 float massive=smoothstep(.65,.86,civitaNoise(cliffXZ*.34+vec2(h*.018,-h*.012)));
 rock*=1.0-sectorWeight*capMix*mix(massive*.20,ledge*.23,northLayered);
 // MAYOR-192: direction-aware, elongated fracture planes on the whole exposed cliff.
 // Original interpretive material only: no terrain displacement or mapped joint claim.
 float faceWeight=abs(vCivitaNormal.x)/(abs(vCivitaNormal.x)+abs(vCivitaNormal.z)+.0001);
 float fractureX=civitaNoise(vec2(cliffXZ.x*.68,h*.065));
 float fractureZ=civitaNoise(vec2(cliffXZ.y*.68,h*.065));
 float fracture=mix(fractureX,fractureZ,faceWeight);
 float fractureEdge=1.0-smoothstep(.028,.11,abs(fracture-.50));
 rock*= (.96+.10*fracture)*(1.0-.10*fractureEdge);
 // MAYOR-204: bounded, interpretive mineral variation by actual triangle aspect.
 // Keep flat ground and the outlying DEM unaffected; no change to vertex positions.
 // MAYOR-303: use the continuous vertex normal for lighting/tint, not one constant per triangle.
 float mineralAspect=abs(dot(normalize(vCivitaNormal),vec3(.7071,0.0,.7071)));
 rock*=mix(1.0,mix(.78,1.08,mineralAspect),sectorWeight*capMix*steep);
 // Rock remains mineral unless the existing mapped land-cover drape indicates woodland.
 // Do not invent random scrub bands on bare cliff faces.
 }
 vec3 base=diffuseColor.rgb;
 // MAYOR-339: source-neutral garden ground remains mineral on gentle slopes too.
 // Preserve the drape's green evidence; never extend the garden mask or add plants.
 float poetDrapeGreen=1.0; // no map: retain prior finish, not inferred neutral ground
 #ifdef USE_MAP
 poetDrapeGreen=smoothstep(.012,.055,(base.g-base.r)/max(.0001,base.g+base.r))
                *smoothstep(.08,.20,(base.g-base.b)/max(.0001,base.g+base.b));
 #endif
 float woodland=0.0;
 #ifdef USE_MAP
 // Chromatic contrast survives much of the original hillshade. Conservative soft classification.
 woodland=smoothstep(${WOOD_CONTRAST[0]},${WOOD_CONTRAST[1]},(base.g-base.r)/max(.0001,base.g+base.r))
        *smoothstep(${WOOD_BLUE[0]},${WOOD_BLUE[1]},(base.g-base.b)/max(.0001,base.g+base.b));
 #endif
 // Forest and meadow from the drape are dark from above; mottle and lift them.
 float leafy=0.0;
 #ifdef USE_MAP
 // Neutral pixels and steep unsupported faces are not evidence of vegetation.
 leafy=smoothstep(.012,.055,(base.g-base.r)/max(.0001,base.g+base.r))
      *smoothstep(.08,.20,(base.g-base.b)/max(.0001,base.g+base.b))
      *smoothstep(.26,.70,faceUp);
 #else
 // Neutral earth fallback is interpretive, not a vegetation mask.
 base=vec3(.28,.25,.20);
 #endif
 float clumps=civitaNoise(vCivitaPos.xz*.09)*.6+civitaNoise(vCivitaPos.xz*.4)*.4;
 base=mix(base,base*vec3(1.75,1.7,1.25)*(.68+clumps*.72),leafy);
 // Soil-toned mineral finish only inside the mapped garden. Preserve all
 // actual-face, projected-cover and paving gates; no additional green.
 float poetContext=civitaPoetContext(vCivitaPos.xz);
 // Do not overwrite moderate green source ground with a second garden soil pass.
 // Both actual and continuous normals must support it; no map means zero protection.
 float poetGreenSupport=0.0;
 #ifdef USE_MAP
 poetGreenSupport=poetDrapeGreen*smoothstep(.52,.70,smoothUp)*smoothstep(.52,.70,faceUp);
 #endif
 vec3 poetMineral=mix(vec3(.16,.135,.09),vec3(.28,.235,.16),clumps);
 rock=mix(rock,poetMineral,poetContext*.68*(1.0-poetGreenSupport));
 diffuseColor.rgb=mix(base,rock,mineralBlend);
 // Continuous canopy-like material between sparse interpretive tree meshes.
 // Only the colour layer changes; surveyed DEM and every tree position remain intact.
 // Plan-view colour cannot locate vegetation on a near-vertical face.
 // Use actual triangle orientation (fallback to interpolated normal for degenerate fragments).
 float woodlandUp=length(faceCross)>.00001?abs(faceNormal.y):abs(vCivitaNormal.y);
 float woodlandFaceSupport=smoothstep(.26,.70,woodlandUp);
 // MAYOR-275: multi-scale canopy shading only on the existing source woodland mask.
 // Derivatives are evaluated outside the branch so coarse views do not shimmer.
 vec2 canopyXZ=vCivitaPos.xz;
 float canopyFootprint=length(fwidth(canopyXZ));
 float canopyFine=1.0-smoothstep(.24,1.15,canopyFootprint);
 float canopyMedium=1.0-smoothstep(1.0,3.8,canopyFootprint);
 if(woodland>.001&&woodlandFaceSupport>.001){
  vec2 canopyWarp=vec2(civitaNoise(canopyXZ*.17),civitaNoise(canopyXZ*.17+vec2(13.1,7.7)))-.5;
  vec2 canopyP=canopyXZ+canopyWarp*1.35;
  float canopyBroad=civitaNoise(canopyP*.18);
  float canopyCrown=civitaNoise(canopyP*.56);
  float canopyGap=1.0-smoothstep(.22,.55,canopyCrown);
  float canopyLeaf=civitaNoise(canopyP*2.2);
  float canopyTone=clamp(.26+.52*canopyBroad+.30*(canopyCrown-.5)*canopyMedium+.16*(canopyLeaf-.5)*canopyFine,0.0,1.0);
  vec3 forestCover=mix(vec3(.027,.049,.015),vec3(.155,.252,.076),canopyTone);
  forestCover*=1.0-.30*canopyGap*canopyMedium;
  diffuseColor.rgb=mix(diffuseColor.rgb,forestCover,woodland*woodlandFaceSupport*(.58+.28*clumps)*(1.0-mineralBlend));
 }
 // The drape marks lanes and squares in neutral grey; in the village they are grey basalt cobbles.
 float grey=step(abs(base.r-base.b),.1)*step(.1,base.r)*step(base.r,.42)*(1.0-leafy);
 float paved=0.0;
 #ifdef USE_MAP
 paved=(1.0-steep)*step(-9.0,h)*grey*(1.0-mineralBlend)*smoothstep(.26,.70,faceUp);
 #endif
 // MAYOR-142: the bright neutral cartographic fill in the village is not
 // evidence of a white stone finish. Treat it as interpretive mineral ground,
 // only where a real drape exists and only within the inspection envelope.
 #ifdef USE_MAP
 vec2 q=vCivitaPos.xz;
 float village=smoothstep(-126.0,-115.0,q.x)*(1.0-smoothstep(175.0,185.0,q.x))*smoothstep(-112.0,-105.0,q.y)*(1.0-smoothstep(70.0,85.0,q.y));
 float neutral=1.0-smoothstep(.025,.12,max(max(base.r,base.g),base.b)-min(min(base.r,base.g),base.b));
 float mineral=village*neutral*smoothstep(.40,.70,base.r)*(1.0-steep)*step(-12.0,h)*(1.0-mineralBlend);
 // MAYOR-237: the source builder paints a broad union of 9m building buffers,
 // AFTER the measured road/pedestrian polygons. Its neutral raster cannot prove paving.
 // The separate source-aligned public-realm mesh still supplies actual lane/square finishes.
 // Keep unknown court/terrace ground mineral, never infer garden boundaries or species.
 float unknownCourt=paved*village;
 paved*=1.0-village;
 vec3 unknownGround=mix(vec3(.19,.155,.112),vec3(.32,.265,.198),clumps);
 diffuseColor.rgb=mix(diffuseColor.rgb,unknownGround,unknownCourt);

 vec3 mineralGround=mix(vec3(.18,.155,.12),vec3(.32,.29,.235),clumps);
 diffuseColor.rgb=mix(diffuseColor.rgb,mineralGround,mineral);
 #endif
 // Derivatives must be evaluated before a non-uniform fragment branch.
 vec2 sp=vCivitaPos.xz*3.4;
 float px=length(fwidth(sp));
 if(paved>.001 && px>=1.1){
 // At this footprint the original joint and cell visibility are exactly zero.
 diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.16,.145,.12),vec3(.32,.29,.245),.5),paved);
 }else if(paved>.001){
 vec2 ip=floor(sp),fp=fract(sp);
 float f1=9.0,f2=9.0,cell=0.0;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 g=vec2(float(i),float(j));
  vec2 o=vec2(civitaHash(ip+g),civitaHash(ip+g+17.3));
  float d=length(g+o-fp);
  if(d<f1){f2=f1;f1=d;cell=civitaHash(ip+g+5.1);}else if(d<f2){f2=d;}
 }
 float joint=(1.0-smoothstep(.04,.17,f2-f1))*(1.0-smoothstep(.35,1.1,px));
 vec3 cobble=mix(vec3(.16,.145,.12),vec3(.32,.29,.245),cell);
 cobble=mix(mix(vec3(.16,.145,.12),vec3(.32,.29,.245),.5),cobble,1.0-smoothstep(.35,1.1,px))*(1.0-joint*.38);
 diffuseColor.rgb=mix(diffuseColor.rgb,cobble,paved);
 }
 float grain=civitaNoise(vCivitaPos.xz*1.7)*.6+civitaNoise(vCivitaPos.xz*6.3)*.4;
 diffuseColor.rgb*=mix(.9+grain*.2,1.0,steep);
 // Use a continuous normal for the garden's neutral finish, not a per-triangle colour.
 float poetFinish=civitaPoetContext(vCivitaPos.xz)*.85*smoothstep(.08,.38,1.0-abs(normalize(vCivitaNormal).y));
 // A continuous neutral-ground finish avoids hard flat/rock colour breaks.
 // No green pixels are added and surveyed elevations, paths and plant meshes are untouched.
 poetFinish=max(poetFinish,civitaPoetContext(vCivitaPos.xz)*.65*(1.0-poetDrapeGreen));
 vec3 poetContinuousSoil=mix(vec3(.16,.135,.09),vec3(.28,.235,.16),clumps);
 #ifdef USE_MAP
 // Neutral source pixels have a full soil finish in the garden interior.
 // Smooth edge and chromatic transition; source-green pixels are untouched.
 poetFinish=max(poetFinish,poetContext*smoothstep(0.0,1.0,1.0-poetDrapeGreen));
 #endif
 diffuseColor.rgb=mix(diffuseColor.rgb,poetContinuousSoil,poetFinish*(1.0-poetGreenSupport));
}`)
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
{
 float normalFootprint=length(fwidth(vCivitaPos));
 float normalFineFade=1.0-smoothstep(.35,1.1,normalFootprint*1.35);
 // Evaluate derivatives before the non-uniform steep-surface branch.
 vec3 faceCrossN=cross(dFdx(vCivitaPos),dFdy(vCivitaPos));
 vec3 faceNormalN=faceCrossN/max(length(faceCrossN),.00001);
 faceNormalN*=dot(faceNormalN,vCivitaNormal)<0.0?-1.0:1.0;
 float faceUpN=length(faceCrossN)>.00001?abs(faceNormalN.y):abs(normalize(vCivitaNormal).y);
 float faceDetailN=1.0-smoothstep(.35,1.4,length(fwidth(vCivitaPos)));
 float st=smoothstep(.1,.32,1.0-mix(abs(normalize(vCivitaNormal).y),faceUpN,faceDetailN*.85));
 // Avoid per-face abrupt bump strength in moderate mapped garden ground.
 // The cliff branch, very steep faces and all non-garden ground are unchanged.
 float poetRelief=civitaPoetContext(vCivitaPos.xz)*smoothstep(.52,.70,faceUpN);
 st=mix(st,smoothstep(.1,.32,1.0-abs(normalize(vCivitaNormal).y)),poetRelief);
 if(st>0.0){
 float h=vCivitaPos.y-civitaStreetY;
 vec3 cliffP=vec3(vCivitaPos.x,h,vCivitaPos.z);
 // Independent height variation and filtered fine relief on steep faces.
 // Directional relief over the existing tuff-cap context only. NNW layered
 // exposures and SSE massive exposures are qualitative Lemaire et al. (2025)
 // observations. This changes lighting normals, not positions or mapped joints.
 vec2 rXZ=cliffP.xz;
 float rSector=smoothstep(-150.0,-105.0,rXZ.x)*(1.0-smoothstep(110.0,155.0,rXZ.x))*smoothstep(-115.0,-75.0,rXZ.y)*(1.0-smoothstep(70.0,115.0,rXZ.y));
 float rCap=mix(3.0,24.5,smoothstep(-78.0,65.0,rXZ.x));
 float rLayered=1.0-smoothstep(-22.0,22.0,rXZ.y);
 float rWeight=rSector*smoothstep(-rCap-3.5,-rCap+3.5,h)*(1.0-smoothstep(.35,.65,faceUpN));
 float rFilteredWeight=rWeight*(1.0-smoothstep(1.0,3.0,normalFootprint));
 vec3 rStretch=mix(vec3(1.0),mix(vec3(${CLIFF_RELIEF_SOUTH.map(x=>x.toFixed(2)).join(',')}),vec3(${CLIFF_RELIEF_NORTH.map(x=>x.toFixed(2)).join(',')}),rLayered),rFilteredWeight);
 // Chain rule for the anisotropic sample. Keep the original number of noise
 // evaluations. At distance return to the original isotropic sampling, not zero relief.
 vec3 coarseGradient=civitaNoiseGradient(cliffP*.48*rStretch).xyz*rStretch;
 vec3 fineGradient=civitaNoiseGradient(cliffP*1.35).xyz;
 vec3 slope=mat3(viewMatrix)*(coarseGradient*.21+fineGradient*.09*normalFineFade);
 // MAYOR-303: retain actual-face slope gates but do not force flat-face lighting.
 // The continuous terrain normal plus filtered mineral relief avoids abrupt triangle highlights.
 normal=normalize(normal+(slope-normal*dot(normal,slope))*st*.70);
 }
}`);
 };
 return material;
}


// MAYOR-211: conservative low woodland volume from the already licensed 2014
// colour drape. Not a surveyed canopy mask, species, or individual plant map.
// Never create cover from missing pixels, and keep the core/paths/bridge clear.
const UNDERSTORY_SPACING=7,UNDERSTORY_RADIUS=3.4,UNDERSTORY_LIMIT=480;
const UNDERSTORY_RADII=[UNDERSTORY_RADIUS,2.4,1.5];
// MAYOR-406: conservative broad phase only; retain exact inclusive box and strict segment predicates.
export function woodlandObstacleIndex(boxes,segments,radius,cell=16){
 const buckets=new Map(),overflow=[];
 const add=(bounds,entry)=>{
  const [x0,z0,x1,z1]=bounds.map(v=>Math.floor(v/cell));
  if(![x0,z0,x1,z1].every(Number.isFinite)||(x1-x0+1)*(z1-z0+1)>4096){overflow.push(entry);return;}
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
   const key=x+','+z;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(entry);
  }
 };
 for(const box of boxes)add(box,{box});
 for(const [a,b] of segments)add([Math.min(a[0],b[0])-radius,Math.min(a[1],b[1])-radius,Math.max(a[0],b[0])+radius,Math.max(a[1],b[1])+radius],{a,b});
 const hits=(entry,x,z)=>{
  if(entry.box){const b=entry.box;return x>=b[0]&&x<=b[2]&&z>=b[1]&&z<=b[3];}
  const {a,b}=entry,dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<radius;
 };
 return (x,z)=>(buckets.get(Math.floor(x/cell)+','+Math.floor(z/cell))||[]).some(e=>hits(e,x,z))||overflow.some(e=>hits(e,x,z));
}
export function woodlandUnderstoryPlan(grid,weightAt,heightAt,data={}, {fineInfill=false,fineDiagnostics=null}={}){
 const [x0,z0,x1,z1]=grid.extent,r=UNDERSTORY_RADIUS;
 const boxes=(data.volumes||[]).map(({ring})=>[Math.min(...ring.map(p=>p[0]))-r-1,Math.min(...ring.map(p=>p[1]))-r-1,Math.max(...ring.map(p=>p[0]))+r+1,Math.max(...ring.map(p=>p[1]))+r+1]);
 const paths=[...(data.paths||[]).map(p=>p.points),...(data.bridge_edges||[])].filter(Array.isArray);
 const segments=paths.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b]));
 const blocked=woodlandObstacleIndex(boxes,segments,r+3);
 const candidates=[],infill=[];
 // Retain the original lattice, then sample three half-cell phases. Each
 // candidate must pass the unchanged source/relief/clearance gates.
 for(const [phaseX,phaseZ] of [[0,0],[.5,0],[0,.5],[.5,.5]])for(let ix=Math.ceil((x0+r)/UNDERSTORY_SPACING-phaseX);(ix+phaseX)*UNDERSTORY_SPACING<=x1-r;ix++)for(let iz=Math.ceil((z0+r)/UNDERSTORY_SPACING-phaseZ);(iz+phaseZ)*UNDERSTORY_SPACING<=z1-r;iz++){
  const x=(ix+phaseX)*UNDERSTORY_SPACING,z=(iz+phaseZ)*UNDERSTORY_SPACING;
  if(x>-140-r&&x<180+r&&z>-115-r&&z<80+r)continue;
  if(blocked(x,z))continue;
  // Narrow wooded ledges can support a smaller footprint, without relaxing
  // the same 25 source samples, slope angle, or maximum-radius path clearance.
  for(const radius of UNDERSTORY_RADII){
   const heights=[];let supported=true;
   for(let i=-2;i<=2&&supported;i++)for(let j=-2;j<=2;j++){
    const px=x+i*radius/2,pz=z+j*radius/2,w=weightAt(px,pz),h=heightAt(px,pz);
    if(!Number.isFinite(w)||w<.85||!Number.isFinite(h)){supported=false;break;}
    heights.push(h);
   }
   if(!supported||Math.max(...heights)-Math.min(...heights)>2.0*radius/r)continue;
   const original=phaseX===0&&phaseZ===0;
   const hash=(Math.imul(original?ix:ix*2+phaseX*2,73856093)^Math.imul(original?iz:iz*2+phaseZ*2,19349663))>>>0;
   (original?candidates:infill).push({x,z,y:Math.min(...heights),radius,tone:(hash%997)/997,hash});
   break;
  }
 }
 // Stable spatially distributed cap, independent of loop traversal.
 const order=(a,b)=>b.radius-a.radius||a.hash-b.hash||a.x-b.x||a.z-b.z;
 const accepted=candidates.sort(order).slice(0,UNDERSTORY_LIMIT);
 // Do not replace the released baseline or overlap conservative crown envelopes.
 for(const p of infill.sort(order)){
  if(accepted.length>=UNDERSTORY_LIMIT)break;
  if(accepted.some(a=>Math.hypot(p.x-a.x,p.z-a.z)<p.radius+a.radius+.1))continue;
  accepted.push(p);
 }
 // MAYOR-403: source-supported narrow ledge gaps near the village. This
 // is a deterministic study of the existing colour drape, not a species or
 // canopy survey. Keep the previous plan intact. New positions must pass
 // the same 25 source/height probes, mapped root and structure clearance.
 if(fineInfill&&accepted.length<UNDERSTORY_LIMIT){
  const fineRadius=1.5,step=UNDERSTORY_SPACING/4,maxNew=96,fine=[];
  // MAYOR-404: full measured inner colour/DEM extent; unchanged source, slope, root and obstacle gates.
  const stats={extent:[...grid.extent],visited:0,core:0,source:0,root:0,existing:0,obstacle:0,samples:0,relief:0,qualified:0,overlap:0,accepted:0};
  const roots=new Map(),rootCell=4;
  for(const t of [...(data.trees_measured||[]),...(data.trees_scattered||[])]){
   const [x,z]=t;if(!Number.isFinite(x)||!Number.isFinite(z))continue;
   const key=Math.floor(x/rootCell)+','+Math.floor(z/rootCell);
   if(!roots.has(key))roots.set(key,[]);roots.get(key).push([x,z]);
  }
  const rootClear=(x,z)=>{
   const cx=Math.floor(x/rootCell),cz=Math.floor(z/rootCell);
   for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const [tx,tz] of roots.get((cx+i)+','+(cz+j))||[])if(Math.hypot(x-tx,z-tz)<fineRadius+.7)return false;
   return true;
  };
  for(let ix=Math.ceil((x0+r)/step);ix*step<=x1-r;ix++)for(let iz=Math.ceil((z0+r)/step);iz*step<=z1-r;iz++){
   if(ix%2===0&&iz%2===0)continue;
   const x=ix*step,z=iz*step;
   stats.visited++;
   if(x>-140-r&&x<180+r&&z>-115-r&&z<80+r){stats.core++;continue;}
   if(!(weightAt(x,z)>=.85)){stats.source++;continue;}
   if(!rootClear(x,z)){stats.root++;continue;}
   if(accepted.some(a=>Math.hypot(x-a.x,z-a.z)<a.radius+fineRadius+.1)){stats.existing++;continue;}
   if(blocked(x,z)){stats.obstacle++;continue;}
   const heights=[];let supported=true;
   for(let i=-2;i<=2&&supported;i++)for(let j=-2;j<=2;j++){
    const px=x+i*fineRadius/2,pz=z+j*fineRadius/2,w=weightAt(px,pz),h=heightAt(px,pz);
    if(!Number.isFinite(w)||w<.85||!Number.isFinite(h)){supported=false;break;}heights.push(h);
   }
   if(!supported){stats.samples++;continue;}
   if(Math.max(...heights)-Math.min(...heights)>2*fineRadius/r){stats.relief++;continue;}
   stats.qualified++;
   const hash=(Math.imul(ix,73856093)^Math.imul(iz,19349663))>>>0;
   fine.push({x,z,y:Math.min(...heights),radius:fineRadius,tone:(hash%997)/997,hash,fineInfill:true});
  }
  let count=0;
  for(const p of fine.sort(order)){
   if(count>=maxNew||accepted.length>=UNDERSTORY_LIMIT)break;
   if(accepted.some(a=>Math.hypot(p.x-a.x,p.z-a.z)<p.radius+a.radius+.1)){stats.overlap++;continue;}
   accepted.push(p);count++;
  }
  stats.accepted=count;
  if(fineDiagnostics)Object.assign(fineDiagnostics,stats);
 }
 return accepted;
}
export function woodlandImageSampler(image,extent){
 if(!image||!image.width||!image.height||typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return null;
 ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
 const srgb=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
 return (x,z)=>{const u=(x-extent[0])/(extent[2]-extent[0]),v=(z-extent[1])/(extent[3]-extent[1]);
  if(u<0||u>1||v<0||v>1||!Number.isFinite(u+v))return 0;
  const i=4*(Math.min(canvas.height-1,Math.floor(v*canvas.height))*canvas.width+Math.min(canvas.width-1,Math.floor(u*canvas.width)));
  if(pixels[i+3]!==255)return 0; // transparent/no-data pixels must not create shrubs
  return drapeWoodlandWeight(srgb(pixels[i]),srgb(pixels[i+1]),srgb(pixels[i+2]));
 };
}
// Each lobe follows its local rendered terrain rather than the lowest corner
// of an entire sloping patch. Keep the old horizontal envelope and instance cap.
export function woodlandLobes(p,heightAt){
 const a=p.tone*Math.PI*2,out=[],scale=(p.radius??UNDERSTORY_RADIUS)/UNDERSTORY_RADIUS;
 for(let k=0;k<2;k++){
  const off=(k?.7:-.7)*scale,x=p.x+Math.cos(a)*off,z=p.z+Math.sin(a)*off,ground=heightAt(x,z);
  if(!Number.isFinite(ground))return [];
  out.push({x,z,y:ground+.65*scale,ground,yaw:a+k*.9,sx:2.65*scale,sy:(1.35+p.tone*.65)*scale,sz:2.45*scale});
 }
 return out;
}
// MAYOR-344: use actual source support at every proposed mesh vertex, not just
// at the two lobe centres. No new roots, species, height measurement or footprint.
export function woodlandUnderstoryVertex(p,l,v,heightAt,weightAt){
 if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)||Math.hypot(...v)>1.000001)return null;
 const c=Math.cos(l.yaw),s=Math.sin(l.yaw),dx=v[0]*l.sx,dz=v[2]*l.sz;
 const x=l.x+dx*c+dz*s,z=l.z-dx*s+dz*c;
 if(Math.hypot(x-p.x,z-p.z)>(p.radius??UNDERSTORY_RADIUS)+1e-6)return null;
 const y=heightAt(x,z),w=weightAt(x,z);
 if(!Number.isFinite(y)||!Number.isFinite(w)||w<.85||Math.abs(y-l.ground)>2*(p.radius??UNDERSTORY_RADIUS)/UNDERSTORY_RADIUS)return null;
 return [x,y+(l.y-l.ground)+v[1]*l.sy,z];
}
// Count the actual nested render geometry, including retained instanced lobes.
export function woodlandMeshCensus(group){
 const result={meshes:0,instancedLobes:0,detailedTriangles:0,retainedTriangles:0,triangles:0};
 group?.traverse(o=>{
  if(!o.isMesh||!o.geometry?.attributes?.position)return;
  const n=o.geometry.index?.count??o.geometry.attributes.position.count;
  if(!Number.isFinite(n)||n<0||n%3)return;
  const tris=n/3;result.meshes++;
  if(o.isInstancedMesh){
   const count=Number.isSafeInteger(o.count)&&o.count>=0?o.count:0;
   result.instancedLobes+=count;result.retainedTriangles+=tris*count;
  }else result.detailedTriangles+=tris;
 });
 result.triangles=result.detailedTriangles+result.retainedTriangles;
 return result;
}
// MAYOR-405: actual Float32 mesh evidence, in survey-local metres. These
// identifiers describe modeled cover, not GIS plants or observed species.
export function finePatchEvidence(geometry,row,heightAt,weightAt){
 const a=geometry.attributes.position,c=geometry.attributes.color;
 const {firstVertex,vertexCount}=row;
 if(!Number.isSafeInteger(firstVertex)||!Number.isSafeInteger(vertexCount)||firstVertex<0||vertexCount<=0||vertexCount%3||firstVertex+vertexCount>a.count||!c||c.count!==a.count)throw new RangeError('Invalid fine patch buffer span');
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],rgbMin=[Infinity,Infinity,Infinity],rgbMax=[-Infinity,-Infinity,-Infinity];
 let minWeight=Infinity,below=Infinity,above=-Infinity,unsupported=0;
 for(let i=firstVertex;i<firstVertex+vertexCount;i++){
  const p=[a.getX(i),a.getY(i),a.getZ(i)],rgb=[c.getX(i),c.getY(i),c.getZ(i)];
  if(![...p,...rgb].every(Number.isFinite))throw new RangeError('Nonfinite fine patch vertex');
  for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);rgbMin[k]=Math.min(rgbMin[k],rgb[k]);rgbMax[k]=Math.max(rgbMax[k],rgb[k]);}
  const h=heightAt(p[0],p[2]),w=weightAt(p[0],p[2]);
  if(!Number.isFinite(h)||!Number.isFinite(w)||w<.85)unsupported++;
  if(Number.isFinite(w))minWeight=Math.min(minWeight,w);
  if(Number.isFinite(h)){below=Math.min(below,p[1]-h);above=Math.max(above,p[1]-h);}
 }
 return {...row,localBounds:{min,max},height:max[1]-min[1],widthXZ:[max[0]-min[0],max[2]-min[2]],triangles:vertexCount/3,linearRGB:{min:rgbMin,max:rgbMax},minSourceWeight:Number.isFinite(minWeight)?minWeight:null,terrainDelta:Number.isFinite(below)&&Number.isFinite(above)?[below,above]:null,unsupportedVertices:unsupported,species:null,source:'Regione Lazio DBGT 2014 colour drape (CC BY 4.0)',confidence:'interpretive ground cover; not a surveyed plant, species or canopy measurement'};
}
function attachWoodlandUnderstory(THREE,layer,grid,texture,heightAt,data){
 const sample=woodlandImageSampler(texture.image,grid.extent);
 if(!sample){layer.userData.understoryStatus='no-sampler';return;}
 const fineDiagnostics={};
 const plan=woodlandUnderstoryPlan(grid,sample,heightAt,data,{fineInfill:true,fineDiagnostics}).map(p=>({...p,lobes:woodlandLobes(p,heightAt)})).filter(p=>p.lobes.length===2);
 layer.userData.understoryFineDiagnostics=fineDiagnostics;
 layer.userData.understoryStatus=plan.length?'ready':'empty';
 if(!plan.length)return;
 const group=new THREE.Group();group.name='civita-woodland-understory-study';
 const template=new THREE.IcosahedronGeometry(1,1),a=template.attributes.position,blocks=new Map(),fallback=[],fineInventory=[];
 const colour=(p,k)=>[.055+p.tone*.035,.115+p.tone*.065,.028+p.tone*.023].map(v=>v*(k?.85:1));
 let detailed=0,fineInstalled=0,fineRejected=0;
 for(const p of plan){
  const positions=[],colors=[],normals=[];let valid=true;
  for(let k=0;k<2;k++){
   const l=p.lobes[k],vertices=[];
   for(let i=0;i<a.count;i++){
    const v=woodlandUnderstoryVertex(p,l,[a.getX(i),a.getY(i),a.getZ(i)],heightAt,sample);
    if(!v){valid=false;break;}vertices.push(...v);
   }
   if(!valid)break;
   positions.push(...vertices);normals.push(...slopeLobeNormals(vertices));
   const rgb=colour(p,k);for(let i=0;i<vertices.length/3;i++)colors.push(...rgb);
  }
  // All-or-nothing per original patch. Preserve the last released geometry
  // on any unsupported added vertex; never consume a new planting position.
  if(!valid){if(p.fineInfill)fineRejected++;else fallback.push(p);continue;}
  const key=(p.fineInfill?'fine-':'')+Math.floor(p.x/48)+','+Math.floor(p.z/48);
  if(!blocks.has(key))blocks.set(key,{positions:[],normals:[],colors:[],fineRows:[]});
  const b=blocks.get(key);
  if(p.fineInfill)b.fineRows.push({id:'DBGT-drape-fine:'+p.x+','+p.z,positionXZ:[p.x,p.z],radius:p.radius,groundY:heightAt(p.x,p.z),firstVertex:b.positions.length/3,vertexCount:positions.length/3});
  b.positions.push(...positions);b.normals.push(...normals);b.colors.push(...colors);detailed++;if(p.fineInfill)fineInstalled++;
 }
 const trianglesPerPatch=a.count/3*2;template.dispose();
 const mat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,vertexColors:true});
 for(const [key,b] of blocks){
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.normals,3));g.setAttribute('color',new THREE.Float32BufferAttribute(b.colors,3));g.computeBoundingSphere();
  const m=new THREE.Mesh(g,mat);m.name='woodland-understory-supported-'+key;m.receiveShadow=true;group.add(m);
  for(const row of b.fineRows)fineInventory.push({...finePatchEvidence(g,row,heightAt,sample),mesh:m.name});
 }
 if(fallback.length){
  const mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),fallback.length*2);
  mesh.name='woodland-understory-retained';const dummy=new THREE.Object3D(),color=new THREE.Color();
  fallback.forEach((p,i)=>p.lobes.forEach((l,k)=>{dummy.position.set(l.x,l.y,l.z);dummy.rotation.set(0,l.yaw,0);dummy.scale.set(l.sx,l.sy,l.sz);dummy.updateMatrix();mesh.setMatrixAt(i*2+k,dummy.matrix);mesh.setColorAt(i*2+k,color.setRGB(...colour(p,k)));}));
  mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();mesh.receiveShadow=true;group.add(mesh);
 }
 const installed=detailed+fallback.length;
 group.userData={interpretive:true,source:'2014 DBGT colour drape proxy',patches:installed,fineInstalled,fineRejected,detailedPatches:detailed,retainedPatches:fallback.length,geometryBudget:detailed*trianglesPerPatch+fallback.length*40,physicalCollider:false};
 const census=woodlandMeshCensus(group);group.userData.census=census;group.userData.fineInventory=fineInventory;
 layer.userData.understoryStatus=installed?'ready':'empty';
 layer.userData.understorySupportDiagnostics={patches:installed,fineInstalled,fineRejected,fineEnvelopeM2:fineInstalled*Math.PI*1.5**2,detailedPatches:detailed,retainedPatches:fallback.length,triangles:census.triangles,declaredTriangles:group.userData.geometryBudget,census,interpretive:true};
 layer.add(group);
}

// MAYOR-300: preserve measured city data through transient transport failures.
// Never retry invalid JSON/provenance/DEM dimensions or permanent HTTP errors.
export async function readSurveyAsset(url,kind,{fetcher=globalThis.fetch,onRetry=()=>{},timeoutSignal=()=>AbortSignal.timeout(15000)}={}){
 if(kind!=='json'&&kind!=='arrayBuffer')throw new TypeError('Unsupported survey body kind');
 for(let attempt=1;attempt<=2;attempt++){
  let response,reason;
  try{response=await fetcher(url,{cache:attempt===1?'default':'reload',signal:timeoutSignal()});}
  catch(error){reason=error?.name==='TimeoutError'||error?.name==='AbortError'?'timeout':'transport';}
  if(!reason){
   if(!response.ok){
    const status=response.status;
    if(status!==408&&status!==429&&!(status>=500&&status<=599))throw new Error('Survey asset HTTP '+status);
    reason='HTTP '+status;
   }else{
    try{return await response[kind]();}
    catch(error){if(error instanceof SyntaxError)throw error;reason='body transport';}
   }
  }
  if(attempt===2)throw new Error('Survey asset unavailable after two attempts: '+reason);
  onRetry(reason);
 }
}

export async function loadCivitaMeasuredTerrain(THREE,parent,{streetY=-3,onStatus=()=>{},walksReady=null}={}){
 const retry=reason=>onStatus('تلاش مجدد برای بارگیری دادهٔ نقشه‌برداری: '+reason);
 const data=validateCivitaDbt(await readSurveyAsset(dataUrl('civita-dbt.json'),'json',{onRetry:retry}));
 const [innerBuf,outerBuf]=await Promise.all(['inner','outer'].map(key=>
  readSurveyAsset(dataUrl(data.dem[key].file),'arrayBuffer',{onRetry:retry})));
 const inner=decodeDem(innerBuf,data.dem.inner,data.dem.encoding);
 const outer=decodeDem(outerBuf,data.dem.outer,data.dem.encoding);
 const heightAt=createHeightSampler(inner,outer);
 const walkData=await walksReady;
 const scarpPlan=refineInnerScarpMultiPlan(inner,createSegmentScarpPlan(inner,data,walkData,createScarpPlan),data);
 const seamPlan=refineOuterScarpMultiPlan(outer,extendOuterScarpPlan(outer,buildOuterSeamPlan(inner,outer),data,walkData,createScarpPlan,createSegmentScarpPlan),data);
 const surfaceHeightAt=createTerrainSurfaceSampler(inner,outer,scarpPlan,seamPlan);
 const loader=new THREE.TextureLoader();
 const layer=new THREE.Group();layer.name='civita-measured-terrain';
 layer.userData={source:CIVITA_DBT_ATTRIBUTION,measured:true,scale:'1:5000',surveyYear:2014,woodlandCoverStatus:'pending',slopeWoodlandStatus:'pending',understoryStatus:'pending',outerWoodlandStatus:'pending'};
 layer.userData.scarpControlRefinement={candidate:true,controls:scarpPlan?.controls.length||0,selected:scarpPlan?.selected.length||0,...scarpPlan?.sourceBreaklines,multiControl:scarpPlan?.multiControl};
 let finishInnerCover;const innerCoverReady=new Promise(resolve=>{finishInnerCover=resolve;});
 const innerCoverTimeout=setTimeout(()=>finishInnerCover(false),60000);
 const finishInner=value=>{clearTimeout(innerCoverTimeout);finishInnerCover(value);};
 layer.userData.demSeam=seamPlan?{status:'stitched',...seamPlan.stats,outerScarp:seamPlan.outerScarp}:{status:'legacy-fallback'};
 const hole=terrainInnerHole(inner);
 for(const [grid,cut,name] of [[outer,hole,'outer'],[inner,null,'inner']]){
  const material=terrainMaterial(THREE,streetY);
  const mesh=new THREE.Mesh(name==='outer'&&seamPlan?stitchedOuterGeometry(THREE,outer,seamPlan):terrainGeometry(THREE,grid,cut,name==='inner'?scarpPlan:null),material);
  mesh.name='civita-terrain-'+name;mesh.receiveShadow=true;
  if(name==='outer'&&!seamPlan)mesh.position.y=-.05;
  layer.add(mesh);
  loader.load(dataUrl(grid.texture).href,texture=>{
   texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;material.map=texture;material.needsUpdate=true;
   if(name==='inner')try{attachContinuousWoodland(THREE,layer,grid,texture,surfaceHeightAt,data,walkData,material);}catch{layer.userData.woodlandCoverStatus='error';onStatus('پوشش پیوستهٔ دامنه بارگیری نشد');}
   if(name==='inner')try{attachSlopeWoodland(THREE,layer,grid,texture,surfaceHeightAt,data,walkData);}catch{layer.userData.slopeWoodlandStatus='error';onStatus('مطالعهٔ پوشش دامنه بارگیری نشد');}
   if(name==='outer')try{attachOuterWoodland(THREE,layer,grid,inner.extent,texture,surfaceHeightAt,data,walkData,material);}catch{layer.userData.outerWoodlandStatus='error';onStatus('مطالعهٔ پوشش گیاهی پیرامون بارگذاری نشد');}
   if(name==='inner')try{attachWoodlandUnderstory(THREE,layer,grid,texture,surfaceHeightAt,data);}catch{layer.userData.understoryStatus='error';onStatus('مطالعهٔ پوشش گیاهی افزوده بارگذاری نشد');}
   if(name==='inner')finishInner(['woodlandCoverStatus','slopeWoodlandStatus','understoryStatus'].every(k=>['ready','empty'].includes(layer.userData[k]))&&['candidate','ready','empty'].includes(layer.userData.courtRootCoverDiagnostics?.reason));
  },undefined,()=>{if(name==='inner'){finishInner(false);layer.userData.woodlandCoverStatus='texture-error';layer.userData.understoryStatus='texture-error';layer.userData.slopeWoodlandStatus='texture-error';}if(name==='outer')layer.userData.outerWoodlandStatus='texture-error';onStatus('تصویر پوشش زمین بارگذاری نشد');});
 }
 if(seamPlan){const ig=layer.getObjectByName('civita-terrain-inner').geometry,og=layer.getObjectByName('civita-terrain-outer').geometry;layer.userData.demSeam.sharedNormals=blendStitchedBoundaryNormals(ig,og,inner,seamPlan);}
 // Past the survey window the land continues as a plain ring that the haze swallows, so the map has no edge.
 const horizon=new THREE.Mesh(new THREE.RingGeometry(900,6000,64),new THREE.MeshStandardMaterial({color:0x4c5a3c,roughness:1}));
 horizon.rotation.x=-Math.PI/2;horizon.position.set(-200,-150,0);horizon.name='civita-horizon-land';layer.add(horizon);
 parent.add(layer);
 onStatus('زمین از نقشهٔ اندازه‌گیری‌شدهٔ منطقهٔ لاتزیو ساخته شد');
 return {layer,data,heightAt,surfaceHeightAt,innerCoverReady};
}
