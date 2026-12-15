import {coordinateSurveyLayers} from './civita-layer-coordination.mjs';
import {routeAroundMeasuredRoot} from './civita-tree-route-detour.mjs?v=mayor399';
import {auditGardenSurface,auditGardenSourceLines} from './civita-garden-evidence.mjs?v=mayor394';
import {sampleRenderedContact} from './civita-dem-seam.mjs?v=mayor353';
import {attachAerialCourts,eastCoverOccupancy} from './civita-aerial-court.mjs?v=mayor429-east-cover';
/* MAYOR-068 — Civita di Bagnoregio main-town adapter.
 * Licensed OSM 2D underlay + source-identified OSM way footprints.
 * Geometric elevations/facades/bridge/cliff are NOT validated scans.
 * Writer room, publisher state and citizen paths are outside this group.
 */
import {MAP_TILES,MAP_ZOOM,mapTileRect,CIVITA_ORIGIN,SANTA_MARIA_GATE,geoToCivita,CAMERA_TARGET_LIMITS} from './civita-geo.mjs?v=mayor139';
import {loadCivitaWalkSource} from './civita-walk-source.mjs';
import {finishFallbackEnvelope} from './civita-fallback-roof.mjs?v=mayor282';
import {attachCivitaVectors} from './civita-osm-render.js';
import {createCivitaPedestrians} from './civita-pedestrians.js?v=mayor093-v1';
import {createCivitaCrowd,routeAroundWriterStair} from './civita-crowd.js?v=mayor104';
import {WRITER_STAIR_ENVELOPE} from './civita-writer-home.js?v=mayor208-vegetation';
import {buildCivitaStreetFurnishing,routeClearanceIndex} from './civita-street-furnishing.js?v=mayor186-support';
import {bridgeEdges} from './civita-details.js?v=mayor438-canopy-silhouette';
import {attachCivitaBridge} from './civita-bridge.js';
import {loadCivitaTerrain} from './civita-terrain.js';
import {loadCivitaMeasuredTerrain} from './civita-measured-terrain.js?v=mayor436-canopy-finish';
import {buildCivitaBuildings,overlapsSite} from './civita-buildings.js?v=mayor437-town-relief';
import {buildCivitaDetails} from './civita-details.js?v=mayor438-canopy-silhouette';
import {buildCivitaPublicRealm} from './civita-public-realm.js?v=mayor439-realm-continuity';
import {loadCivitaGardens,buildCivitaGardens} from './civita-gardens.js?v=mayor438-canopy-silhouette';

// MAYOR-157/282: source envelopes; roof-point-supported interpretive profiles only.
 // No invented doors, no roofs without admissible source relief, never a collider. Exclude known passage volumes
 // and the protected authored house rather than visually sealing their openings.
// MAYOR-440: optional source failures must not discard a valid measured city.
export async function settleOptionalCitySource(load,onFailure=()=>{}){
 try{return (await load())??null;}
 catch(error){onFailure({attempt:0,reason:'unexpected: '+String(error?.message||error).slice(0,100),retrying:false});return null;}
}

export function buildSurveyMassingFallback(THREE,data,heightAt,passages=[],home=null){
 const layer=new THREE.Group();layer.name='civita-survey-massing-fallback';
 // The source-backed gate passage must remain clear even if the walks JSON failed.
 const excluded=new Set([home?.volumeId,'VT334_0000036750-253','VT334_0000036755-260',...passages.flatMap(p=>p.volumes.map(v=>v.volume))]);
 const material=new THREE.MeshStandardMaterial({color:0xb6a087,roughness:1,vertexColors:true});
 let rejected=0,roofStudies=0;
 for(const v of data.volumes){
  if(excluded.has(v.id))continue;
  const ring=v.ring;
  if(!Array.isArray(ring)||ring.length<3||!ring.every(p=>p.length>=2&&p.slice(0,2).every(Number.isFinite))||!Number.isFinite(v.base_y)||!Number.isFinite(v.eave_y)||v.eave_y<=v.base_y){rejected++;continue;}
  const ground=ring.map(([x,z])=>heightAt(x,z)).filter(Number.isFinite);
  const bottom=Math.min(v.base_y,...ground)-.15,shape=new THREE.Shape();
  ring.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:v.eave_y-bottom,bevelEnabled:false,steps:1});
  geometry.rotateX(-Math.PI/2);geometry.translate(0,bottom,0);
  const finished=finishFallbackEnvelope(THREE,v,geometry);
  if(finished.plan)roofStudies++;
  const mesh=new THREE.Mesh(finished.geometry,material);mesh.name='survey-envelope-'+v.id;mesh.receiveShadow=true;
  mesh.userData={sourceId:v.id,measuredEave:true,roofUnknown:true,roofStudy:finished.plan?{interpretive:true,riseM:finished.plan.riseM,areaM2:finished.plan.areaM2}:null,physicalCollider:false};layer.add(mesh);
 }
 layer.userData={source:'Regione Lazio DBGT 2014 (CC BY 4.0)',fallback:true,physicalCollider:false,volumes:layer.children.length,roofStudies,rejected,excluded:[...excluded].filter(Boolean)};
 return layer;
}

// Stage the detailed renderer off-scene. Never replace the last usable layer
// until the new one is built and validated; a partial result must not leak.
export function stageSurveyBuildings(THREE,parent,make,prepare=()=>{},expectedVolumes=null){
 const staging=new THREE.Group();
 try{
   const next=make(staging);
   if(!next?.layer||next.layer.parent!==staging||!next.counts?.volumes)throw new Error('Incomplete survey architecture');
   if(expectedVolumes!==null&&(next.counts.volumes!==expectedVolumes||!next.layer.children.length))throw new Error('Incomplete survey architecture: expected '+expectedVolumes+' volumes, received '+next.counts.volumes);
   prepare(next);
   parent.add(next.layer);
   return next;
 }catch(error){
   const geometries=new Set();staging.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.isInstancedMesh)o.dispose();});
   for(const g of geometries)g.dispose();
   staging.clear();
   throw error;
 }
}

// MAYOR-243: build optional districts off-scene, without destroying the last usable layer.
// Callers replace the previous layer only after this function returns.
export function stageSurveyLayer(THREE,parent,make,validate=()=>true,prepare=()=>{}){
 const staging=new THREE.Group();
 try{
   const next=make(staging);
   if(!next?.layer||next.layer.parent!==staging||staging.children.length!==1||!next.layer.children.length||!next.counts||!validate(next))throw new Error('Incomplete optional survey layer');
   prepare(next);
   parent.add(next.layer);
   return next;
 }catch(error){
   const geometries=new Set(),materials=new Set(),liveMaterials=new Set(),liveGeometries=new Set();
   // The scene can reuse geometry across districts and layers; do not invalidate a live buffer.
   let liveRoot=parent;while(liveRoot.parent)liveRoot=liveRoot.parent;
   liveRoot.traverse(o=>{if(o.geometry)liveGeometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)liveMaterials.add(m);});
   staging.traverse(o=>{if(o.geometry&&!liveGeometries.has(o.geometry))geometries.add(o.geometry);if(o.isInstancedMesh)o.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])if(m&&!liveMaterials.has(m))materials.add(m);});
   for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
   staging.clear();throw error;
 }
}

export function buildCivitaTown({THREE,scene,streetY=-3}){
 if(!THREE?.Group||!scene?.add||!Number.isFinite(streetY))throw new TypeError('Civita needs existing Three.js scene');
 const group=new THREE.Group();group.name='town';group.position.y=streetY;
 group.userData.cityBuild={
   activeCity:'Civita di Bagnoregio', source:'OpenStreetMap (ODbL 1.0)',
   latitude:CIVITA_ORIGIN.latitude,longitude:CIVITA_ORIGIN.longitude,
   sourceMapLayers:2,realBuildingHeightsMeasured:false,unknownBuildingVolumeProxyMeters:6,
   terrainElevationSurveyed:false,authorRoomProtected:true,
   authorHomeLocation:'temporary visual anchor; not verified Lo Studio parcel',
   physicalCityCollidersAdded:false,citizenPathsModified:false,
   mapMode:'civita',cameraBounds:CAMERA_TARGET_LIMITS
 };
 const survey=new THREE.Group();survey.name='civita-osm-map-underlay';group.add(survey);
 const baseMaterials=[];
 for(const [x,y] of MAP_TILES){
   const rect=mapTileRect(x,y,MAP_ZOOM);
   const material=new THREE.MeshBasicMaterial({color:0xc7bda9,side:THREE.DoubleSide});
   baseMaterials.push({x,y,material});
   const tile=new THREE.Mesh(new THREE.PlaneGeometry(rect.width,rect.depth),material);
   tile.rotation.x=-Math.PI/2;tile.position.set(rect.x,-.12,rect.z);
   tile.name=`civita-osm-tile-${MAP_ZOOM}-${x}-${y}`;
   tile.userData={source:'OpenStreetMap',license:'ODbL-1.0',copyright:'© OpenStreetMap contributors',
     mappedHeights:false,physicalCollider:false};
   survey.add(tile);
 }
 // A source point marker, not a claimed reconstruction of the medieval gate.
 const gate=geoToCivita(SANTA_MARIA_GATE.latitude,SANTA_MARIA_GATE.longitude);
 const marker=new THREE.Mesh(new THREE.CylinderGeometry(.75,.75,.25,16),
   new THREE.MeshBasicMaterial({color:0x3174a6,depthTest:false}));
 marker.position.set(gate.x,.4,gate.z);marker.name='OSM-Porta-di-Santa-Maria-marker-not-architecture';
 marker.userData={source:SANTA_MARIA_GATE.source,license:'ODbL-1.0',architecturalModel:false};
 group.add(marker);
 const status=new THREE.Group();status.name='civita-source-volumes';group.add(status);
 const bridgeLayer=new THREE.Group();bridgeLayer.name='civita-verified-viaduct-study';group.add(bridgeLayer);
 let ambientPedestrians=null,sourceRelief=null,bridgeModel=null,vectorModel=null,measuredWorld=null,measuredLayer=null,buildingModel=null,detailModel=null,writerSite=null;
 let writerPlacedWayId=null,writerHome=null,homeCut=false,resolveSurvey=null;
 const surveyReady=new Promise(resolve=>{resolveSurvey=resolve;});
 const suppressWriterParcelProxy=()=>{
   if(!writerPlacedWayId||!vectorModel?.layer)return;
   for(const mesh of vectorModel.layer.children){
     if(mesh.isMesh&&mesh.userData?.source_id===writerPlacedWayId){
       mesh.visible=false;
       mesh.userData.suppressedForPlanCorrelatedWriterHome=true;
     }
   }
 };
 let fallbackMassing=null;
 let furnishing=null,walks=null,populationFurnishing=null,furnishingWalks=null,publicRealm=null;
 let gardenSource=null,gardens=null,gardenSettled=false;
 const releaseGeometry=layer=>{
   const geometries=new Set();
   layer.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.isInstancedMesh)o.dispose();});
   for(const geometry of geometries)geometry.dispose();
 };
 const removePopulation=()=>{
   if(!ambientPedestrians)return;
   status.remove(ambientPedestrians.group);
   const geometries=new Set(),materials=new Set();
   ambientPedestrians.group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m)materials.add(m);if(o.isInstancedMesh)o.dispose();});
   for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
   ambientPedestrians=null;
 };
 // People walk the surveyed lanes and the bridge deck, and sit at the cafe tables.
 const populate=()=>{
   if(!measuredWorld||!furnishing||populationFurnishing===furnishing&&ambientPedestrians)return;
   // The OSM snapshot can arrive first with its small fallback crowd; the survey replaces it.
   removePopulation();
   populationFurnishing=furnishing;
   const {data}=measuredWorld,heightAt=measuredWorld.surfaceHeightAt||measuredWorld.heightAt;
   const seats=furnishing.seats;
   if(walks){
     const adjusted=furnishingWalks|| (writerHome?routeAroundWriterStair(walks,writerHome,data.volumes,WRITER_STAIR_ENVELOPE):{network:walks,modifiedRoutes:0,shiftedRoutes:0});
     ambientPedestrians=createCivitaCrowd(THREE,status,adjusted.network,{maxPeople:84,heightAt,seated:seats,obstacles:[...(furnishing.obstacles||[]),...(detailModel?.street?.planterObstacles||[])]});
     Object.assign(group.userData.cityBuild,{writerStairAdjustedRoutes:adjusted.modifiedRoutes,writerStairShiftedRoutes:adjusted.shiftedRoutes});
     group.userData.cityBuild.ambientPedestrianCount=ambientPedestrians.count;
     return;
   }
   const lanes=data.paths.filter(p=>p.points.every(q=>q[0]>-100&&q[0]<190)).map(p=>({id:p.id,points:p.points.map(q=>({x:q[0],z:q[1]}))}));
   const [left,right]=bridgeEdges(data);
   const deck={id:'surveyed-bridge-deck',points:left.map((a,i)=>{const b=right[Math.min(i,right.length-1)];return {x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,y:(a[2]+b[2])/2};})};
   const seated=seats;
   // The piazza and the main lane are where people gather, so they count several times over.
   const busy=lanes.filter(l=>data.paths.find(p=>p.id===l.id)?.kind==='pedestrian');
   ambientPedestrians=createCivitaPedestrians(THREE,status,[...lanes,...busy,...busy,...busy,...busy,deck,deck],{maxPeople:90,heightAt,seated});
   group.userData.cityBuild.ambientPedestrianCount=ambientPedestrians.count;
 };
 // Garden-only rebuild; never re-stage architecture for a delayed garden response.
 const renderSurveyGarden=()=>{
   try{
     const previous=gardens;
     if(gardenSource&&walks){
       gardens=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaGardens(THREE,staging,gardenSource,measuredWorld.data,furnishingWalks?.network||walks,measuredWorld.surfaceHeightAt||measuredWorld.heightAt),n=>n.counts.gardenSources>0);
       if(previous){previous.layer.removeFromParent();previous.dispose();}
     }
     if(gardens?.plan?.ring){try{const mesh=measuredLayer.getObjectByName('civita-terrain-inner');if(mesh)gardens.counts.terrainEvidence={...auditGardenSurface(mesh.geometry,gardens.plan.ring),sourceLines:auditGardenSourceLines(measuredWorld.data,gardens.plan.ring)};}catch(error){gardens.counts.terrainEvidence={error:String(error.message)};}}
      group.userData.cityBuild.gardenCounts=gardens?.counts??null;
     group.userData.cityBuild.gardenStatus=gardenSource&&walks&&gardens?'ready':gardens?'source unavailable; retained previous garden':gardenSource?'waiting for validated walk alignment':gardenSettled?'source unavailable':'loading';
   }catch(error){group.userData.cityBuild.gardenStatus='failed: '+String(error.message)+(gardens?'; retained previous garden':'');}
 };
 const renderMeasuredBuildings=()=>{
   if(!measuredWorld)return;
   const previous=buildingModel;
   buildingModel=stageSurveyBuildings(THREE,measuredLayer,staging=>buildCivitaBuildings(THREE,staging,measuredWorld.data,measuredWorld.heightAt,{site:writerSite,home:writerHome,passages:walks?.passages||[],surfaceHeightAt:measuredWorld.surfaceHeightAt||measuredWorld.heightAt,walkClear:walks?.routes?.length?routeClearanceIndex(walks):null}),next=>next.cutHome?.(homeCut,writerHome),writerHome?measuredWorld.data.volumes.length:measuredWorld.data.volumes.filter(v=>!overlapsSite(v,writerSite)).length);
   if(previous){measuredLayer.remove(previous.layer);releaseGeometry(previous.layer);}
   if(fallbackMassing){measuredLayer.remove(fallbackMassing);releaseGeometry(fallbackMassing);fallbackMassing.children[0]?.material.dispose();fallbackMassing=null;group.userData.cityBuild.fallbackMassingCount=0;}
   Object.assign(group.userData.cityBuild,{buildingStatus:'ready',realBuildingHeightsMeasured:true,measuredBuildingCount:buildingModel.counts.volumes,
     roofsAndOpeningsInterpretive:true,facadeRecesses:buildingModel.layer.userData.facadeRecesses});
   try{
     const previous=furnishing;
     // OSM sits a few metres off the survey; named places and lanes are moved onto it before anything is placed by them.
     const [odx,odz]=walks?.osm_offset||[0,0],source=measuredWorld.data;
     const aligned={...source,places:source.places.map(p=>({...p,x:p.x+odx,z:p.z+odz})),paths:source.paths.map(p=>({...p,points:p.points.map(q=>[q[0]+odx,q[1]+odz,...q.slice(2)])}))};
     const rootDetour=routeAroundMeasuredRoot(walks,source,measuredWorld.surfaceHeightAt||measuredWorld.heightAt);
     const {network:routeNetwork,...rootDetourEvidence}=rootDetour;
     group.userData.cityBuild.treeRouteDetour=rootDetourEvidence;
     const nextWalks=walks?(writerHome?routeAroundWriterStair(routeNetwork,writerHome,source.volumes,WRITER_STAIR_ENVELOPE):{network:routeNetwork,modifiedRoutes:0,shiftedRoutes:0}):null;
     furnishing=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaStreetFurnishing(THREE,staging,aligned,measuredWorld.heightAt,{doors:buildingModel.doors,windows:buildingModel.windows,passages:walks?.passages||[],walkNetwork:nextWalks?.network,surfaceHeightAt:measuredWorld.surfaceHeightAt||measuredWorld.heightAt}),n=>Array.isArray(n.obstacles)&&Array.isArray(n.seats),n=>n.setHomeCut?.(homeCut,writerHome));
     furnishingWalks=nextWalks;
     if(previous){measuredLayer.remove(previous.layer);releaseGeometry(previous.layer);}
     group.userData.cityBuild.furnishingCounts=furnishing.counts;
     group.userData.cityBuild.furnishingStatus='ready';
   }catch(error){group.userData.cityBuild.furnishingStatus='failed: '+String(error.message).slice(0,100)+(furnishing?'; retained previous furnishings':'');}
   try{
     const clear=routeClearanceIndex(furnishingWalks?.network),reserved=furnishing?.obstacles||[];
     const planterClear=(x,z,r)=>clear(x,z,r+.55)&&reserved.every(o=>Math.hypot(x-o.x,z-o.z)>=r+o.r+.08);
     const previous=detailModel;
     detailModel=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaDetails(THREE,staging,measuredWorld.data,measuredWorld.heightAt,{doors:buildingModel.doors,passages:walks?.passages||[],wallMap:buildingModel.wallMap,surfaceHeightAt:measuredWorld.surfaceHeightAt||measuredWorld.heightAt,planterClear,walks}),n=>n.counts.trees>0);
     if(previous){measuredLayer.remove(previous.layer);releaseGeometry(previous.layer);}
     bridgeLayer.visible=false;
     group.userData.cityBuild.detailCounts=detailModel.counts;
     group.userData.cityBuild.detailStatus='ready';
   }catch(error){group.userData.cityBuild.detailStatus='details failed: '+String(error.message).slice(0,100)+(detailModel?'; retained previous details':'');}
   try{
     const previous=publicRealm;
     publicRealm=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaPublicRealm(THREE,staging,measuredWorld.data,walks,measuredWorld.surfaceHeightAt||measuredWorld.heightAt,{doors:buildingModel.doors,windows:buildingModel.windows}),n=>n.counts.pavingCells>0);
     if(previous){measuredLayer.remove(previous.layer);previous.layer.traverse(o=>{o.geometry?.dispose?.();o.material?.map?.dispose?.();o.material?.bumpMap?.dispose?.();o.material?.dispose?.();});}
     group.userData.cityBuild.publicRealmCounts=publicRealm.counts;
     group.userData.cityBuild.publicRealmStatus='ready';
   }catch(error){group.userData.cityBuild.publicRealmStatus='failed: '+String(error.message)+(publicRealm?'; retained previous public realm':'');}
   renderSurveyGarden();
   try{populate();group.userData.cityBuild.populationStatus=ambientPedestrians?'ready':'waiting';}catch(error){group.userData.cityBuild.populationStatus='failed: '+String(error.message);}
 };
 // Preserve independent city layers even when detailed architecture fails. No door-derived
 // furnishings or new routes in degraded mode; recover only existing source-grounded layers.
 const recoverSurveyDistricts=()=>{
   if(!fallbackMassing?.children.length)return;
   const {data,heightAt}=measuredWorld,surfaceHeightAt=measuredWorld.surfaceHeightAt||heightAt;
   if(!detailModel)try{
     detailModel=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaDetails(THREE,staging,data,heightAt,{passages:walks?.passages||[],surfaceHeightAt,planterClear:()=>false,walks}),n=>n.counts.trees>0&&n.counts.columns>0);
     bridgeLayer.visible=false;
     group.userData.cityBuild.detailCounts=detailModel.counts;
     group.userData.cityBuild.detailStatus='degraded: source details retained';
   }catch(error){group.userData.cityBuild.detailStatus='degraded details failed: '+String(error.message).slice(0,100);}
   if(walks&&!publicRealm)try{
     publicRealm=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaPublicRealm(THREE,staging,data,walks,surfaceHeightAt),n=>n.counts.pavingCells>0);
     group.userData.cityBuild.publicRealmCounts=publicRealm.counts;
     group.userData.cityBuild.publicRealmStatus='degraded: mapped paving retained';
   }catch(error){group.userData.cityBuild.publicRealmStatus='degraded paving failed: '+String(error.message).slice(0,100);}
   if(walks&&gardenSource&&!gardens)try{
     gardens=stageSurveyLayer(THREE,measuredLayer,staging=>buildCivitaGardens(THREE,staging,gardenSource,data,walks,surfaceHeightAt),n=>n.counts.gardenSources>0);
     if(gardens?.plan?.ring){try{const mesh=measuredLayer.getObjectByName('civita-terrain-inner');if(mesh)gardens.counts.terrainEvidence={...auditGardenSurface(mesh.geometry,gardens.plan.ring),sourceLines:auditGardenSourceLines(measuredWorld.data,gardens.plan.ring)};}catch(error){gardens.counts.terrainEvidence={error:String(error.message)};}}
      group.userData.cityBuild.gardenCounts=gardens.counts;
     group.userData.cityBuild.gardenStatus='degraded: mapped garden retained';
   }catch(error){group.userData.cityBuild.gardenStatus='degraded garden failed: '+String(error.message).slice(0,100);}
 };
 // Retry from a source-backed envelope or keep the last valid architecture.
 const tryRenderMeasuredBuildings=()=>{
   if(!measuredWorld)return;
   try{renderMeasuredBuildings();}
   catch(error){
     const message=String(error?.message||error).slice(0,140);
     group.userData.cityBuild.buildingStatus='failed: '+message;
     if(buildingModel){group.userData.cityBuild.buildingStatus+='; retained previous architecture';return;}
     if(fallbackMassing?.children.length){group.userData.cityBuild.buildingStatus+='; surveyed envelopes only ('+fallbackMassing.children.length+')';recoverSurveyDistricts();return;}
     try{
       const next=buildSurveyMassingFallback(THREE,measuredWorld.data,measuredWorld.surfaceHeightAt||measuredWorld.heightAt,walks?.passages||[],writerHome);
       if(!next.children.length)throw new Error('no valid surveyed envelopes');
       measuredLayer.add(next);fallbackMassing=next;
       group.userData.cityBuild.fallbackMassingCount=next.userData.volumes;
       group.userData.cityBuild.buildingStatus+='; surveyed envelopes only ('+next.userData.volumes+')';
     }catch(fallbackError){group.userData.cityBuild.buildingStatus+='; envelope fallback failed: '+String(fallbackError.message).slice(0,80);}
     recoverSurveyDistricts();
   }
 };
 const groundSourceGeometry=()=>{
   if(!sourceRelief)return;
   // With the measured survey loaded, the OSM proxies give way to it; their records stay for provenance and routes.
   if((buildingModel||fallbackMassing?.children.length)&&vectorModel?.layer)for(const obj of vectorModel.layer.children)if(obj.isMesh||obj.isLine)obj.visible=false;
   const height=(x,z)=>sampleRenderedContact(sourceRelief,x,z);
   const markHeight=height(gate.x,gate.z);
   if(Number.isFinite(markHeight))marker.position.y=.4+markHeight;
   if(bridgeModel?.group){
     const start=bridgeModel.stations?.[0];
     const h=start&&sourceRelief.heightAtLocal(start.x,start.z);
     if(Number.isFinite(h)){
       bridgeModel.group.position.y=h;
       bridgeModel.group.userData.deckStartGroundElevationFromApproximateDEM=true;
       bridgeModel.group.userData.pierGroundContactVerified=false;
     }
   }
   if(vectorModel?.layer){
     for(const obj of vectorModel.layer.children){
       if(obj.isMesh){
         const h=height(obj.position.x,obj.position.z);
         if(Number.isFinite(h)){
           obj.position.y=.18+h;
           obj.userData.elevationSource='Lazio DBGT rendered terrain (proxy contact, not field verified)';
           obj.userData.groundContactVerified=false;
         }
       }else if(obj.isLine&&obj.geometry?.attributes?.position){
         const pos=obj.geometry.attributes.position;
         for(let i=0;i<pos.count;i++){
           const h=height(pos.getX(i),pos.getZ(i));
           if(Number.isFinite(h))pos.setY(i,.30+h);
         }
         pos.needsUpdate=true;obj.geometry.computeBoundingSphere();
       }
     }
   }
 };

 // Node geometry tests have no browser images; do not load tiles there.
 if(typeof window!=='undefined'&&typeof Image!=='undefined'){
   // The measured Lazio survey is the ground. Raster tiles are only the fallback if it fails to load.
   const useRasterFallback=()=>{
     const loader=new THREE.TextureLoader();
     loader.setCrossOrigin('anonymous');
     for(const {x,y,material} of baseMaterials){
       loader.load(`https://tile.openstreetmap.org/${MAP_ZOOM}/${x}/${y}.png`,
         texture=>{texture.colorSpace=THREE.SRGBColorSpace;material.map=texture;material.needsUpdate=true;},
         undefined,()=>{group.userData.cityBuild.tileLoadErrors=(group.userData.cityBuild.tileLoadErrors||0)+1;});
     }
     // Optional open-terrain grid drapes the original raster map in real-source
     // relative elevations; missing/invalid source leaves the safe flat map.
     void loadCivitaTerrain(THREE,survey.children,{onStatus:message=>{
       group.userData.cityBuild.terrainStatus=message;
     }}).then(result=>{
       if(!result.error){
         sourceRelief=result;
         group.userData.cityBuild.terrainReliefSource='Mapzen open DEM (EU-DEM / USGS), approximate';
         group.userData.cityBuild.terrainHeightRangeM=[result.minRelativeM,result.maxRelativeM];
         group.userData.cityBuild.terrainElevationSurveyed=false;
         groundSourceGeometry();
       }
     });
   };
   measuredLayer=new THREE.Group();measuredLayer.name='civita-measured-world';group.add(measuredLayer);
   const walkStatus=status=>{group.userData.cityBuild.walkLoad=status;},gardenStatus=status=>{group.userData.cityBuild.gardenLoad=status;};
   const walksReady=settleOptionalCitySource(()=>loadCivitaWalkSource(globalThis.fetch.bind(globalThis),walkStatus),walkStatus);
   const gardensReady=settleOptionalCitySource(()=>loadCivitaGardens(globalThis.fetch.bind(globalThis),gardenStatus),gardenStatus);
   group.userData.cityBuild.gardenStatus='loading';
   const layers=coordinateSurveyLayers(loadCivitaMeasuredTerrain(THREE,measuredLayer,{streetY,walksReady,onStatus:message=>{group.userData.cityBuild.terrainStatus=message;}}),walksReady,gardensReady,([result,walkData])=>{
     walks=walkData;measuredWorld=result;
     // Keep the working flat cover immediately; lower east cover waits for existing vegetation geometry.
     const recordCourt=(study,phase,occupancy)=>{group.userData.cityBuild.aerialCourtStudy={areaM2:study.areaM2,byRegion:study.byRegion,rejected:study.rejected,rejectedByRegion:study.rejectedByRegion,slopeSupport:study.slopeSupport,relief:study.relief,halfInfill:study.halfInfill??null,reason:study.reason,eastGroundState:phase,eastOccupancy:occupancy??null};};
     try{
      const study=attachAerialCourts(THREE,result.layer,result.data,walkData,result.surfaceHeightAt||result.heightAt);
      recordCourt(study,'pending');
      const baseline=result.layer.children.find(o=>o.name==='civita-aerial-north-court-cover-study');
      void Promise.resolve(result.innerCoverReady).then(ok=>{
       if(!ok||typeof result.surfaceHeightAt!=='function'){recordCourt(study,'blocked');return;}
       const occ=eastCoverOccupancy(THREE,result.layer);
       if(!occ||occ.meshes===0){recordCourt(study,'blocked');return;}
       try{
        const next=attachAerialCourts(THREE,result.layer,result.data,walkData,result.surfaceHeightAt,{exactSurface:true,eastOccupied:occ.occupied,requiredCells:study.cells});
        if(baseline){result.layer.remove(baseline);baseline.geometry.dispose();baseline.material.dispose();}
        recordCourt(next,'ready',{meshes:occ.meshes,blockedCells:occ.blockedCells});
       }catch(error){recordCourt(study,'blocked');}
      }).catch(()=>recordCourt(study,'blocked'));
     }catch(error){group.userData.cityBuild.aerialCourtStudy={reason:'error',eastGroundState:'blocked',error:String(error.message).slice(0,120)};}
     sourceRelief={heightAtLocal:result.heightAt,surfaceHeightAtLocal:result.surfaceHeightAt};
     Object.assign(group.userData.cityBuild,{terrainReliefSource:result.data.source.attribution,terrainElevationSurveyed:true,terrainSurveyScale:result.data.source.scale});
     tryRenderMeasuredBuildings();
     if(buildingModel||fallbackMassing?.children.length){survey.visible=false;marker.visible=false;}
     groundSourceGeometry();
     resolveSurvey(result);
   },gardenData=>{
     gardenSource=gardenData;gardenSettled=true;
     if(!measuredWorld){group.userData.cityBuild.gardenStatus='survey unavailable';return;}
     if(buildingModel)renderSurveyGarden();
     else if(fallbackMassing?.children.length&&walks&&gardenSource)recoverSurveyDistricts();
     else group.userData.cityBuild.gardenStatus=gardenSource?'waiting for validated walk alignment or architecture':'source unavailable';
   },error=>{
     if(measuredWorld){
       // A failure after terrain admission is not a source failure. Keep every admitted layer.
       group.userData.cityBuild.terrainStatus='survey retained; scene setup incomplete: '+String(error?.message||error).slice(0,80);
       resolveSurvey(measuredWorld);return;
     }
     resolveSurvey(null);
     group.userData.cityBuild.terrainStatus='survey unavailable, using raster map: '+String(error?.message||error).slice(0,80);
     useRasterFallback();
   });
   void layers.garden.catch(error=>{group.userData.cityBuild.gardenStatus='failed: '+String(error?.message||error).slice(0,100);});
   // The actual viaduct is a separately provenance-gated, 14-span geometric
   // model. If the documented OSM centerline is missing, never draw a fake bridge.
   void attachCivitaBridge(THREE,bridgeLayer,{onStatus:message=>{
     group.userData.cityBuild.bridgeStatus=message;
   }}).then(result=>{
     if(!result.error){
       bridgeModel=result;groundSourceGeometry();
       group.userData.cityBuild.bridgeOSMWay=result.source.sourceId;
       group.userData.cityBuild.bridgeStructuralSpanCount=14;
       group.userData.cityBuild.bridgePierFootingElevationSurveyed=false;
     }
   });
   // One bounded Overpass request for sourced polygons. No unlicensed fallback geometry.
   void attachCivitaVectors(THREE,status,{onStatus:message=>{
     group.userData.cityBuild.vectorStatus=message;
   }}).then(result=>{
     if(result.error)return;
     vectorModel=result;groundSourceGeometry();
     // Suppress ONLY the sourced polygon if the independent writer-location gate succeeds.
     suppressWriterParcelProxy();
     // Source-backed, anonymous ambient pedestrians: the protected resident
     // identities/routes of the author's private core are untouched.
     if(!buildingModel&&!fallbackMassing?.children.length&&!ambientPedestrians){
       ambientPedestrians=createCivitaPedestrians(THREE,status,result.paths,{maxPeople:18});
       group.userData.cityBuild.ambientPedestrianCount=ambientPedestrians.count;
     }
   }).catch(error=>{group.userData.cityBuild.vectorStatus='OSM unavailable: '+error.message;});
 }
 scene.add(group);
 return {group,districts:null,growth:null,surveyReady,trafficState(){return [];},
   tourNetwork(){return buildingModel?(furnishingWalks?.network||walks):null;},
   surfaceHeightAt(x,z){return (measuredWorld?.surfaceHeightAt||measuredWorld?.heightAt||sourceRelief?.heightAtLocal)?.(x,z);},
   // Indoors the house stays standing, opened along its street wall, instead of disappearing.
   setHomeCut(active){homeCut=active;buildingModel?.cutHome?.(active,writerHome);furnishing?.setHomeCut?.(active,writerHome);},
   setWriterPlacement(site){
     if(!site||site.sourceWay!=='way/464102189'||!site.footprintInteriorClear)
       throw new TypeError('Sourced writer parcel match required');
     writerPlacedWayId=464102189;
     writerSite={x:site.x,z:site.z};
     writerHome=site.home||null;
     tryRenderMeasuredBuildings();
     groundSourceGeometry();
     group.userData.cityBuild.writerSourceWayId=writerPlacedWayId;
     group.userData.cityBuild.authorHomeLocation='official Institute plan D / candidate OSM way/464102189';
     group.userData.cityBuild.writerParcelCadastralVerified=false;
     suppressWriterParcelProxy();
   },
   update(day,elapsed,_crossingDemand,_weather){
     ambientPedestrians?.update(day,elapsed);
     const dusk=Math.max(0,Math.min(1,(.45-(Number(day)||0))/.35));
     if(buildingModel)buildingModel.litGlass.emissiveIntensity=dusk*1.5;
     if(detailModel)detailModel.street.bulbMaterial.color.setRGB(.29+dusk*.71,.27+dusk*.55,.21+dusk*.2);
     if(sourceRelief&&ambientPedestrians&&!ambientPedestrians.selfGrounded){
       for(const walker of ambientPedestrians.group.children){
         const h=sampleRenderedContact(sourceRelief,walker.position.x,walker.position.z);
         if(Number.isFinite(h))walker.position.y=.13+h;
       }
     }
   }};
}
