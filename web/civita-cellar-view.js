/* MAYOR-250: look through the existing modeled arch, not at the ceiling. No geometry or survey claims. */
export function cellarViewPose(aspect){
 if(!Number.isFinite(aspect)||aspect<=0)throw new RangeError('Positive camera aspect required');
 return {pos:[-1.5,-1.85,-.55],target:[-1.5,-1.95,-2.4],fov:aspect<1?88:78};
}
