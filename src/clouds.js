import * as THREE from 'three';

function cloudTexture() {
  const size=512,field=new Float32Array(size*size),fine=new Float32Array(size*size),data=new Uint8Array(size*size*4);
  const hash=(x,y)=>{let n=Math.imul(x+419,374761393)^Math.imul(y+137,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;};
  const noise=(u,v,f)=>{const x=u*f,y=v*f,ix=Math.floor(x),iy=Math.floor(y);let a=x-ix,b=y-iy;a=a*a*(3-2*a);b=b*b*(3-2*b);const h=(dx,dy)=>hash((ix+dx)%f,(iy+dy)%f);return THREE.MathUtils.lerp(THREE.MathUtils.lerp(h(0,0),h(1,0),a),THREE.MathUtils.lerp(h(0,1),h(1,1),a),b);};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=y*size+x;
    field[i]=noise(u,v,4)*.45+noise(u,v,8)*.28+noise(u,v,16)*.17+noise(u,v,32)*.07+noise(u,v,64)*.03;
    fine[i]=noise(u,v,32)*.6+noise(u,v,64)*.28+noise(u,v,128)*.12;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,p=i*4,at=(dx,dy)=>field[((y+dy+size)%size)*size+(x+dx+size)%size];
    data[p]=Math.round(field[i]*255);
    data[p+1]=Math.round(THREE.MathUtils.clamp(.5+(at(1,0)-at(-1,0))*12,0,1)*255);
    data[p+2]=Math.round(THREE.MathUtils.clamp(.5+(at(0,1)-at(0,-1))*12,0,1)*255);
    data[p+3]=Math.round(fine[i]*255);
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.colorSpace=THREE.NoColorSpace;texture.needsUpdate=true;return texture;
}

/** One sky draw, with actual geometry shared by main and reflected cameras. */
export function createCloudLayer({sunDirection=new THREE.Vector3(-.72,.39,-.58),quality='high'}={}) {
  const texture=cloudTexture(),sun=new THREE.Vector3().copy(sunDirection).normalize();
  const uniforms={cloudNoise:{value:texture},cloudTime:{value:0},sunDirection:{value:sun},detailLevel:{value:1}};
  const material=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,depthTest:true,side:THREE.BackSide,toneMapped:true,
    vertexShader:`varying vec3 vSkyRay;
      void main(){
        vSkyRay=position;
        vec3 worldPosition=cameraPosition+position*400.0;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPosition,1.0);
        gl_Position.z=gl_Position.w*0.999999;
      }`,
    fragmentShader:`uniform sampler2D cloudNoise;
      uniform float cloudTime;uniform vec3 sunDirection;uniform float detailLevel;
      varying vec3 vSkyRay;
      void main(){
        vec3 ray=normalize(vSkyRay);
        if(ray.y<0.014)discard;
        float horizon=smoothstep(0.014,0.105,ray.y);
        vec2 drift=vec2(cloudTime*0.34,cloudTime*0.11);
        vec2 place=cameraPosition.xz+ray.xz*(86.0-cameraPosition.y)/max(ray.y,0.025);
        vec2 uv=(place+drift)/930.0+vec2(0.17,0.32);
        vec4 broad=texture2D(cloudNoise,uv);
        float density=broad.r;
        if(detailLevel>0.4)density+=(texture2D(cloudNoise,uv*2.83+vec2(.27,.16)).r-.5)*.115;
        float coverage=smoothstep(.465,.605,density);
        float thickness=clamp((density-.47)*4.7,0.0,1.0);
        vec3 normal=normalize(vec3(-(broad.g*2.0-1.0)*2.0,.68,-(broad.b*2.0-1.0)*2.0));
        float light=clamp(dot(normal,sunDirection)*.75+.32,0.0,1.0);
        float selfShadow=0.0;
        if(detailLevel>0.8){float towardSun=texture2D(cloudNoise,uv+sunDirection.xz*.018).r;selfShadow=clamp((towardSun-density)*5.0,0.0,.3);}
        vec3 underside=vec3(.25,.28,.30),sunlit=vec3(1.14,1.09,.94);
        vec3 cloudColor=mix(underside,sunlit,clamp(.26+light*.7-thickness*.2-selfShadow,0.0,1.0));
        float rim=pow(1.0-coverage,1.5)*light*.55;
        cloudColor+=vec3(1.15,1.02,.78)*rim;
        float sunGlow=pow(max(dot(ray,sunDirection),0.0),14.0);
        cloudColor+=vec3(.28,.23,.16)*sunGlow*(1.0-thickness);
        cloudColor=mix(vec3(.71,.75,.72),cloudColor,smoothstep(.035,.24,ray.y));
        float alpha=coverage*horizon*.93;
        vec2 highPlace=cameraPosition.xz+ray.xz*(195.0-cameraPosition.y)/max(ray.y,.035);
        vec2 wispyUV=(highPlace+drift*.65)/1900.0;
        wispyUV=mat2(.92,-.39,.39,.92)*wispyUV;
        vec4 wispy=texture2D(cloudNoise,wispyUV*vec2(.7,3.9)+vec2(.43,.18));
        float wisps=smoothstep(.49,.67,wispy.a)*smoothstep(.32,.56,wispy.r)*.24*horizon;
        if(detailLevel<.4)wisps*=.65;
        float combined=alpha+wisps*(1.0-alpha);
        if(combined<.007)discard;
        vec3 color=(cloudColor*alpha+vec3(.91,.94,.9)*wisps*(1.0-alpha))/max(combined,.001);
        gl_FragColor=vec4(color,combined);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,40,24),material);
  mesh.name='Drifting Top End cumulus and high wisps';mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;mesh.renderOrder=-1000;
  let disposed=false;
  function setQuality(next){uniforms.detailLevel.value=next==='low'?0:next==='medium'?.6:1;}
  setQuality(quality);
  return {mesh,update(time){if(!disposed)uniforms.cloudTime.value=Number.isFinite(time)?time:0;},setQuality,
    dispose(){if(disposed)return;disposed=true;mesh.removeFromParent();mesh.geometry.dispose();material.dispose();texture.dispose();}};
}
