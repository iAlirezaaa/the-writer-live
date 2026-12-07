/* Original interpretive roof/canopy finish; no measured species or material claim. */
export function finishCitySurface(material,kind){
 if(kind!=='roof'&&kind!=='canopy')throw new RangeError('Unknown city finish');
 const roof=kind==='roof';
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vCityFinish;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvCityFinish='+ (roof?'(modelMatrix * vec4(transformed,1.0)).xyz':'position')+';');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vCityFinish;
float cfHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float cfNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(cfHash(i),cfHash(i+vec2(1.,0.)),f.x),mix(cfHash(i+vec2(0.,1.)),cfHash(i+vec2(1.,1.)),f.x),f.y);}
`).replace('#include <color_fragment>','#include <color_fragment>\n'+(roof?`{
 vec2 p=vCityFinish.xz;
 // Broad low-contrast ageing; preserve the existing tile texture rather than painting dark islands.
 float weather=cfNoise(p*.20)*.75+cfNoise(p*.56+vec2(9.,-3.))*.25;
 float dry=smoothstep(.25,.80,weather);
 diffuseColor.rgb*=mix(vec3(.91,.89,.86),vec3(1.06,1.035,1.0),dry);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.299,.587,.114))),.055*(1.-dry));
}`:`{
 vec3 p=vCityFinish;
 vec2 q=p.xz+vec2(p.y*.71,p.y*1.13);
 float broad=cfNoise(q*5.0);
 float fine=cfNoise(q*19.0+vec2(7.,3.));
 float leaf=mix(fine,.5,smoothstep(.025,.12,length(fwidth(q))));
 diffuseColor.rgb*=mix(vec3(.71,.75,.63),vec3(1.14,1.12,.96),broad*.72+leaf*.28);
}`));
 };
 material.customProgramCacheKey=()=> 'civita-finish-248-'+kind;
 return material;
}
