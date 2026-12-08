/* MAYOR-272: bounded loading of the existing licensed walking-network asset.
 * No new routes, coordinates or inferred garden boundary; permanent failures stay degraded. */
export function validateWalkSource(d){
 const finite=Number.isFinite, xy=p=>Array.isArray(p)&&p.length>=2&&finite(p[0])&&finite(p[1]);
 const positive=n=>finite(n)&&n>0;
 if(!d||!['CC-BY-4.0','ODbL-1.0'].every(l=>d.source?.licenses?.includes(l))||
  !Array.isArray(d.osm_offset)||d.osm_offset.length!==2||!d.osm_offset.every(n=>finite(n)&&Math.abs(n)<=20)||
  !Array.isArray(d.hubs)||d.hubs.length<2||!d.hubs.every(h=>h&&typeof h.name==='string'&&finite(h.x)&&finite(h.z))||
  !Array.isArray(d.routes)||!d.routes.length||!d.routes.every(r=>r&&Number.isInteger(r.a)&&Number.isInteger(r.b)&&r.a>=0&&r.b>=0&&r.a<d.hubs.length&&r.b<d.hubs.length&&r.a!==r.b&&positive(r.length)&&Array.isArray(r.points)&&r.points.length>=2&&r.points.every(p=>xy(p)&&finite(p[2])&&(!r.deck||finite(p[3]))))||
  !Array.isArray(d.passages)||!d.passages.some(g=>g?.name==='Porta Santa Maria'&&positive(g.width_m)&&Array.isArray(g.axis)&&g.axis.length>=2&&g.axis.every(xy)&&Array.isArray(g.volumes)&&g.volumes.length))return false;
 return true;
}
export async function loadCivitaWalkSource(fetcher=globalThis.fetch,onStatus=()=>{}){
 const url=new URL('./data/civita-walks.json',import.meta.url);
 for(let attempt=1;attempt<=2;attempt++){
  const status=(reason,retrying=false)=>onStatus({attempt,reason,retrying});
  let r;
  try{r=await fetcher(url,{cache:attempt===1?'default':'reload',signal:AbortSignal.timeout(7500)});}
  catch(e){status(e?.name==='TimeoutError'?'timeout':'transport',attempt===1);if(attempt===1)continue;return null;}
  if(!r.ok){
   const retry=(r.status===408||r.status===429||(r.status>=500&&r.status<=599))&&attempt===1;
   status('HTTP '+r.status,retry);if(retry)continue;return null;
  }
  let data;
  try{data=await r.json();}
  catch(e){const retry=!(e instanceof SyntaxError)&&attempt===1;status(e instanceof SyntaxError?'invalid JSON':'body transport',retry);if(retry)continue;return null;}
  if(!validateWalkSource(data)){status('invalid source');return null;}
  status('ready');return data;
 }
 return null;
}
