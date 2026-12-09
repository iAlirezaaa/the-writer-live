/* Street-height exploration along existing survey-derived walk routes, not new surveyed paths. */
import {prepareNetwork,sampleRoute} from './civita-crowd.js?v=mayor104';
export const CITY_TOURS=Object.freeze([
 {id:'bridge',label:'پل تا ورودی شهر',from:'Bridge far end',to:'Bridge head',view:'bridge'},
 {id:'historic',label:'دروازه تا میدان اصلی',from:'Porta Santa Maria',to:'Piazza San Donato',view:'piazza'},
 {id:'north',label:'میدان تا محلهٔ اسقفی',from:'Piazza San Donato',to:'Piazza Vescovato',view:'piazza'},
 {id:'east',label:'کوچه‌ها تا چشم‌انداز شرقی',from:'Piazza San Donato',to:'Belvedere',view:'piazza'}
].map(Object.freeze));
export function createStreetTour(network,id,heightAt){
 const spec=CITY_TOURS.find(t=>t.id===id);if(!spec||!network||typeof heightAt!=='function')return null;
 const net=prepareNetwork(network),a=net.index(spec.from),b=net.index(spec.to);if(a<0||b<0)return null;
 const route=net.route(a,b);if(!route||!Number.isFinite(route.total)||route.total<2||route.points.length<2)return null;
 const ground=q=>q.y??heightAt(q.x,q.z);
 for(let i=0,n=Math.ceil(route.total/.5);i<=n;i++){const q=sampleRoute(route,route.total*i/n);if(!Number.isFinite(ground(q))||!Number.isFinite(q.clear)||q.clear<.24)return null;}
 return {spec,total:route.total,pose(d){
  if(!Number.isFinite(d))return null;
  const at=Math.max(0,Math.min(route.total,d)),q=sampleRoute(route,at),before=sampleRoute(route,Math.max(0,at-1.1)),after=sampleRoute(route,Math.min(route.total,at+1.9));
  const ahead=sampleRoute(route,Math.min(route.total,at+4));
  // Look into the upcoming passage rather than extrapolating a tangent
  // around the previous bend. Retain endpoint heading.
  const forwardX=ahead.x-q.x,forwardZ=ahead.z-q.z,forwardLen=Math.hypot(forwardX,forwardZ);
  const dx=after.x-before.x,dz=after.z-before.z,len=Math.hypot(dx,dz);
  const ux=forwardLen>.05?forwardX/forwardLen:len>1e-6?dx/len:q.dx,uz=forwardLen>.05?forwardZ/forwardLen:len>1e-6?dz/len:q.dz;
  const y=ground(q);if(!Number.isFinite(y))return null;
  // Aim along the existing terrain grade, not horizontally into the uphill paving.
  // The eye stays 1.65m above the route surface, with no invented path or terrain.
  // Sample a bounded, overlapping path window: near the end retain the
  // incoming grade rather than snapping the look target to horizontal.
  // Route distance and eye position are unchanged, including explicit bridge Y.
  const lo=Math.max(0,at-1),hi=Math.min(route.total,at+4);
  const y0=ground(sampleRoute(route,lo)),y1=ground(sampleRoute(route,hi));
  if(!Number.isFinite(y0)||!Number.isFinite(y1))return null;
  const grade=Math.max(-.45,Math.min(.45,(y1-y0)/(hi-lo)));
  return {x:q.x,z:q.z,y:y+1.65,groundY:y,aimGrade:grade,lookX:q.x+ux*4,lookY:y+1.65+grade*4,lookZ:q.z+uz*4,progress:at/route.total};
 }};
}
