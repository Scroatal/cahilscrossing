// Shared visual anchors keep tourist extraction aligned with raked cab models.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const CAB_PROFILES=Object.freeze({ranger:[.18,.37,.062],hilux:[.225,.46,.082],dmax:[.2,.405,.078],everest:[.13,.36,.067],triton:[.21,.46,.085],mux:[.17,.4,.081],bt50:[.22,.44,.087],cannon:[.17,.34,.065],navara:[.19,.4,.081],patrol:[.1,.32,.052],pajero:[.17,.43,.082],amarok:[.17,.35,.064],t60:[.19,.42,.076]});
export function deformVehicleCabPoint(point,spec) {
  if(!['modern','rounded','creased'].includes(spec.bodyStyle))return point;
  const profile=CAB_PROFILES[spec.id]||[.17,.36,.065],height=clamp((point.y-1.45)/.82,0,1),front=clamp((.45-point.z)/1.6,0,1),rear=clamp((point.z-1.04)/1.1,0,1);
  if(height>0&&point.z> -1.5){point.x*=1-profile[2]*height;point.y-=profile[0]*height;point.z+=height*(front*profile[1]-rear*.17);}
  return point;
}
export function getVehiclePassengerHead(spec) {
  if(spec.kind==='bus')return {x:-.55,y:2.181,z:-2.729};
  const point=deformVehicleCabPoint({x:-.43,y:1.941,z:-.383},spec);
  return {x:point.x*spec.scale[0],y:point.y*spec.scale[1],z:point.z*spec.scale[2]};
}
