import { ESKIES } from './constants.js';

// Metres and Y-up rotation, matching the Blender supply stalls and lookouts.
const solids=[];
function localBox(e,yaw,x,y,z,halfX,halfY,halfZ,name){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  solids.push(Object.freeze({name,x:e.x+x*c+z*s,y:e.y+y,z:e.z+z*c-x*s,halfX,halfY,halfZ,yaw}));
}
for(const [i,e] of ESKIES.entries()){
  const yaw=i?-2.2:.8;
  localBox(e,yaw,0,.45,-1.85,1.6,.52,.35,'supply counter');
  for(const x of [-1.7,1.7])for(const z of [-2.6,-.8])localBox(e,yaw,x,1.32,z,.06,1.32,.06,'canopy post');
  localBox(e,yaw,0,2.72,-1.7,2,.07,1.2,'canopy roof');
}
for(const z of [-17,-31,-44]){
  for(const edge of [-2.35,2.35])solids.push(Object.freeze({name:'lookout side rail',x:-32,y:1.8,z:z+edge,halfX:2.7,halfY:.6,halfZ:.045,yaw:0}));
  solids.push(Object.freeze({name:'lookout front rail',x:-29.3,y:1.8,z,halfX:.045,halfY:.6,halfZ:2.35,yaw:0}));
}
export const SCENERY_SOLIDS=Object.freeze(solids);

export function avoidScenery(x,z,nextX,nextZ,radius){
  for(const box of SCENERY_SOLIDS){
    if(box.y-box.halfY>2.7)continue; // Walk below the canopy.
    const c=Math.cos(box.yaw),s=Math.sin(box.yaw);
    const local=(px,pz)=>({x:(px-box.x)*c-(pz-box.z)*s,z:(px-box.x)*s+(pz-box.z)*c});
    const p=local(x,z),n=local(nextX,nextZ),hx=box.halfX+radius,hz=box.halfZ+radius;
    if(Math.abs(n.x)>=hx||Math.abs(n.z)>=hz)continue;
    if(Math.abs(p.x)>=hx)n.x=(Math.sign(p.x)||1)*hx;
    else if(Math.abs(p.z)>=hz)n.z=(Math.sign(p.z)||1)*hz;
    else if(hx-Math.abs(n.x)<hz-Math.abs(n.z))n.x=(Math.sign(n.x)||1)*hx;
    else n.z=(Math.sign(n.z)||1)*hz;
    nextX=box.x+n.x*c+n.z*s;nextZ=box.z+n.z*c-n.x*s;
  }
  return {x:nextX,z:nextZ};
}
