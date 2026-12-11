/* MAYOR-350: bounded interpretive ordinary-roof colour study.
 * The AGEA/MindEarth 2022–24 aerial candidate suggests lighter, less chromatic
 * roof families. Not a per-roof colour measurement; no source pixels reproduced.
 * All identified landmarks, low volumes and the protected writer house retain
 * their prior material. No roof shape, texture geometry or dimensions change. */
const EXCLUDED=new Set(['VT334_0000036750-253','VT334_0000034072-003','VT334_0000036776-300','VT334_0000036755-260']);
const FAMILIES=Object.freeze([[1.04,.99,.95],[.88,.90,.89],[1.05,.98,.91],[.91,.88,.83],[1.10,1.04,.98]].map(Object.freeze));
export function ordinaryRoofTone(volume){
 if(!volume||EXCLUDED.has(volume.id)||!Number.isFinite(volume.height_m)||volume.height_m<2.2||!Array.isArray(volume.ring)||!volume.ring.some(([x,z])=>x>-130&&x<200&&z>-120&&z<90))return null;
 const h=(Math.imul(volume.seed>>>0,2654435761)>>>0)%FAMILIES.length;
 return [...FAMILIES[h]];
}
