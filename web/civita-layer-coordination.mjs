// A delayed optional garden must never hold back measured terrain, streets or the home.
// onBaseFailure owns mandatory-source recovery; optional errors are handled separately.
export function coordinateSurveyLayers(terrainReady,walksReady,gardensReady,onBase,onGarden,onBaseFailure){
 const base=Promise.all([terrainReady,walksReady]).then(onBase).catch(onBaseFailure);
 const garden=Promise.all([base,gardensReady]).then(([,source])=>onGarden(source));
 return {base,garden};
}
