/* MAYOR-320: interpretive cellar camera only. Model-local metres, not survey data.
 * Back up into the living-room gap to reveal the existing arch, instead of
 * clipping the jambs in portrait. No furniture or room geometry is moved.
 */
export function cellarViewPose(aspect){
 if(!Number.isFinite(aspect)||aspect<=0)throw new RangeError('Positive camera aspect required');
 // Camera is above the authored chair backs (floor -3.2, top -2.21).
 // At normal portrait widths the whole 1.45m opening and .26m stone surround fit.
 const z=Math.min(1.55,Math.max(1.15,2.05/(2*aspect*Math.tan(47*Math.PI/180))-1.19));
 return {pos:[-1.5,-1.60,z],target:[-1.5,-1.82,-2.10],fov:aspect<1?94:68};
}
