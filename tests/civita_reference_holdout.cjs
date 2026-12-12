'use strict';
// Independent 2+1 planimetric reference screen; never mutates scene geometry.
function fitReferenceHoldout(anchors, policy) {
  const fail=message=>{throw new TypeError(message)};
  if(!Array.isArray(anchors)||anchors.length!==3||new Set(anchors.map(a=>a.id)).size!==3||anchors.some(a=>typeof a.id!=='string'||!a.id.trim()||!Array.isArray(a.pixel)||!Array.isArray(a.local)||a.pixel.length!==2||a.local.length!==2||![...a.pixel,...a.local].every(Number.isFinite)))fail('three distinct identified pixel/local pairs required');
  const {width,height,expectedMetresPerPixel,maxScaleFraction,maxHoldoutM,minBaselineM,minCrossTrackM}=policy||{};
  if(![width,height,expectedMetresPerPixel,maxScaleFraction,maxHoldoutM,minBaselineM,minCrossTrackM].every(x=>Number.isFinite(x)&&x>0)||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||maxScaleFraction>=1)fail('explicit finite acceptance policy required');
  if(anchors.some(({pixel:[x,y]})=>x<0||y<0||x>=width||y>=height))fail('pixel outside source');
  const [a,b,c]=anchors, dx=b.pixel[0]-a.pixel[0],dy=b.pixel[1]-a.pixel[1], X=b.local[0]-a.local[0],Z=b.local[1]-a.local[1],den=dx*dx+dy*dy,base=Math.hypot(X,Z);
  if(den===0||base<minBaselineM)fail('degenerate control baseline');
  const cross=(u,v,w)=>((v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0]));
  const crossLocal=cross(a.local,b.local,c.local)/base,crossPixel=cross(a.pixel,b.pixel,c.pixel)/Math.sqrt(den);
  if(Math.abs(crossLocal)<minCrossTrackM||Math.abs(crossPixel)*expectedMetresPerPixel<minCrossTrackM)fail('holdout must be independent of control line');
  const A=(X*dx+Z*dy)/den,B=(Z*dx-X*dy)/den;
  const scale=Math.hypot(A,B),tx=a.local[0]-A*a.pixel[0]+B*a.pixel[1],tz=a.local[1]-B*a.pixel[0]-A*a.pixel[1];
  const mapped=[A*c.pixel[0]-B*c.pixel[1]+tx,B*c.pixel[0]+A*c.pixel[1]+tz],error=Math.hypot(mapped[0]-c.local[0],mapped[1]-c.local[1]),relativeScaleError=Math.abs(scale/expectedMetresPerPixel-1),orientationOK=Math.sign(crossLocal)===Math.sign(crossPixel);
  return {controlIds:[a.id,b.id],holdoutId:c.id,transform:[A,-B,tx,B,A,tz],scale,relativeScaleError,holdoutErrorM:error,orientationOK,accepted:orientationOK&&relativeScaleError<=maxScaleFraction&&error<=maxHoldoutM,warning:'Geometric screen only; manual source correspondence, acquisition date and rights must be independently established.'};
}
function selfTest(){
 const p={width:355,height:432,expectedMetresPerPixel:.44,maxScaleFraction:.05,maxHoldoutM:1,minBaselineM:5,minCrossTrackM:2};
 const anchors=[{id:'fixture-a',pixel:[80,150],local:[160,-90]},{id:'fixture-b',pixel:[100,150],local:[168.8,-90]},{id:'fixture-c',pixel:[90,170],local:[164.4,-81.2]}];
 const check=(v,m)=>{if(!v)throw Error(m)},reject=(a,m)=>{let caught=false;try{fitReferenceHoldout(a,p)}catch{caught=true}check(caught,m)};
 const r=fitReferenceHoldout(anchors,p);check(r.accepted&&r.holdoutErrorM<1e-8,'exact fit');
 check(!fitReferenceHoldout([anchors[0],anchors[1],{...anchors[2],local:[164.4,-78]}],p).accepted,'third point error');
 check(!fitReferenceHoldout([anchors[0],anchors[1],{...anchors[2],local:[164.4,-98.8]}],p).accepted,'reflection');
 check(!fitReferenceHoldout(anchors.map(a=>({...a,local:a.local.map(x=>x*2)})),p).accepted,'scale mismatch');
 reject([anchors[0],anchors[1],{...anchors[2],id:anchors[0].id}],'duplicate');
 reject([anchors[0],anchors[1],{...anchors[2],pixel:[90,150],local:[164.4,-90]}],'collinear');
 reject([anchors[0],anchors[1],{...anchors[2],pixel:[355,170]}],'outside');
 reject([anchors[0],{...anchors[1],pixel:[80,150]},anchors[2]],'degenerate');
 return '8 independent fixture checks passed; no real image correspondence inferred';
}
module.exports={fitReferenceHoldout,selfTest};
if(require.main===module)console.log(selfTest());
