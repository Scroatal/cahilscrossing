// The renderer and physics build the SAME deterministic convex rock hulls.
// Coordinates in vertices are local to x/y/z; there is no extra model rotation.
const random=(seed)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const rng=random(80417);
function rock(id,x,y,z,width,height,depth,bank=false) {
  const vertices=[],angle=rng()*Math.PI*2;
  for(let ring=0;ring<3;ring++)for(let i=0;i<8;i++) {
    const a=angle+i*Math.PI/4+(ring===1?.09:0),radius=(ring===1?1:ring===0?.81:.64)*(0.83+rng()*.17);
    vertices.push(Math.cos(a)*width*radius,(ring-1)*height*(.72+rng()*.28),Math.sin(a)*depth*radius);
  }
  const halfExtents={x:0,y:0,z:0};
  for(let i=0;i<vertices.length;i+=3){halfExtents.x=Math.max(halfExtents.x,Math.abs(vertices[i]));halfExtents.y=Math.max(halfExtents.y,Math.abs(vertices[i+1]));halfExtents.z=Math.max(halfExtents.z,Math.abs(vertices[i+2]));}
  // Every main rock stays strictly outside the six-metre drivable crossing.
  if(!bank)z=-3.13-halfExtents.z-rng()*.13;
  return {id,x,y,z,halfExtents,radius:Math.hypot(halfExtents.x,halfExtents.z),vertices,bank};
}
const rocks=[];
for(let i=0;i<21;i++)rocks.push(rock(`crossing-rock-${i}`,-16.6+i*1.66+(rng()-.5)*.14,.42+(rng()-.5)*.12,0,.83+rng()*.31,.66+rng()*.35,.65+rng()*.25));
for(const [id,x,z,w,h,d] of [['west-bank-rock',-23.1,-22.6,1.28,1.15,1.03],['east-bank-rock',23.7,-24.2,1.35,1.09,1.14],['west-shore-rock',-20.1,-28.4,.95,.84,.75]]){
  const item=rock(id,x,0,z,w,h,d,true);
  let bottom=Infinity;for(let i=1;i<item.vertices.length;i+=3)bottom=Math.min(bottom,item.vertices[i]);
  item.y=1.2-bottom-.035;rocks.push(item);
}
export const RIVER_ROCKS=Object.freeze(rocks.map(item=>Object.freeze({...item,halfExtents:Object.freeze(item.halfExtents),vertices:Object.freeze(item.vertices)})));
