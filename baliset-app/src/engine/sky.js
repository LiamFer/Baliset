import * as THREE from 'three';
import { HORIZON_COLOR, MAX_WORM_CRATERS, PALETTE } from './constants.js';
import { clamp, noise2, smoothstep } from './noise.js';

export function createSkyDome(sunDir) {
  const skyUniforms = {
    uSunDir: { value: sunDir.clone() },
    uMoon1Dir: { value: new THREE.Vector3(0.4, 0.4, -0.8).normalize() },
    uMoon2Dir: { value: new THREE.Vector3(-0.3, 0.5, -0.8).normalize() },
    uDayFactor: { value: 1 },
    uNightFactor: { value: 0 },
    uNoonFactor: { value: 0 },
    uTime: { value: 0 },
    uColGold: { value: new THREE.Color(PALETTE.gold) },
    uColOrange: { value: new THREE.Color(PALETTE.orange) },
    uColHot: { value: new THREE.Color(PALETTE.hot) },
    uColRust: { value: new THREE.Color(PALETTE.rust) },
    uColWine: { value: new THREE.Color(PALETTE.wine) },
    uColHorizon: { value: new THREE.Color(HORIZON_COLOR) },
  };

  const geo = new THREE.SphereGeometry(31000, 96, 64);
  const mat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    vertexShader: `
varying vec3 vSkyDir;
void main(){
 vSkyDir=normalize(position);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`,
    fragmentShader: `
uniform vec3 uSunDir;
uniform vec3 uMoon1Dir;
uniform vec3 uMoon2Dir;
uniform float uDayFactor;
uniform float uNightFactor;
uniform float uNoonFactor;
uniform float uTime;
uniform vec3 uColGold;
uniform vec3 uColOrange;
uniform vec3 uColHot;
uniform vec3 uColRust;
uniform vec3 uColWine;
uniform vec3 uColHorizon;
varying vec3 vSkyDir;

float skyHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float skyHash3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453123);}
float skyNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(skyHash(i),skyHash(i+vec2(1.0,0.0)),u.x),mix(skyHash(i+vec2(0.0,1.0)),skyHash(i+vec2(1.0,1.0)),u.x),u.y);
}
float skyFbm(vec2 p){
 float v=0.0,a=0.5;
 for(int i=0;i<4;i++){v+=a*skyNoise(p);p=p*2.03+vec2(17.1,31.7);a*=0.5;}
 return v;
}
float skyNoise3(vec3 p){
 vec3 i=floor(p),f=fract(p);vec3 u=f*f*(3.0-2.0*f);
 float n000=skyHash3(i);
 float n100=skyHash3(i+vec3(1.0,0.0,0.0));
 float n010=skyHash3(i+vec3(0.0,1.0,0.0));
 float n110=skyHash3(i+vec3(1.0,1.0,0.0));
 float n001=skyHash3(i+vec3(0.0,0.0,1.0));
 float n101=skyHash3(i+vec3(1.0,0.0,1.0));
 float n011=skyHash3(i+vec3(0.0,1.0,1.0));
 float n111=skyHash3(i+vec3(1.0,1.0,1.0));
 return mix(
  mix(mix(n000,n100,u.x),mix(n010,n110,u.x),u.y),
  mix(mix(n001,n101,u.x),mix(n011,n111,u.x),u.y),
  u.z
 );
}
float skyFbm3(vec3 p){
 float v=0.0,a=0.5;
 for(int i=0;i<3;i++){v+=a*skyNoise3(p);p=p*2.03+vec3(17.1,31.7,11.3);a*=0.5;}
 return v;
}

vec3 renderMoon(vec3 dir, vec3 moonDir, vec3 sunDir, float radius, vec3 tint, float isSecond, float moonVis){
 vec3 upRef=abs(moonDir.y)<0.95?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0);
 vec3 mRight=normalize(cross(upRef,moonDir));
 vec3 mUp=cross(moonDir,mRight);
 float muM=dot(dir,moonDir);
 float ang=acos(clamp(muM,-1.0,1.0));
 float disc=(1.0-smoothstep(radius*0.88,radius*1.03,ang))*moonVis;
 float halo=exp(-ang*22.0)*0.28+exp(-ang*6.5)*0.11;
 vec3 outCol=tint*halo*moonVis;
 if(disc>0.002){
  vec2 local=vec2(dot(dir,mRight),dot(dir,mUp))/radius;
  float r2=clamp(dot(local,local),0.0,1.0);
  float nz=sqrt(max(0.0,1.0-r2));
  vec3 surfN=normalize(mRight*local.x+mUp*local.y+moonDir*nz);
  float phaseLight=clamp(dot(surfN,normalize(sunDir))*0.55+0.48,0.34,1.0);
  float craters=skyFbm(local*3.6+vec2(isSecond*5.3,1.7));
  float mare=smoothstep(0.42,0.74,skyFbm(local*1.9+vec2(isSecond*3.1,2.4)));
  if(isSecond>0.5){
   // Marca sutil inspirada na silhueta do camundongo do deserto em Muad'Dib.
   float mouseBody=exp(-pow(length((local-vec2(-0.08,-0.04))*vec2(1.4,1.9)),2.0)*5.5);
   float mouseEar=exp(-pow(length((local-vec2(0.16,0.16))*vec2(2.4,2.4)),2.0)*6.0);
   mare=clamp(mare*0.6+max(mouseBody,mouseEar)*0.65,0.0,1.0);
  }
  vec3 moonSurf=mix(tint*1.28,tint*0.68,mare*0.52+craters*0.24);
  float limbDark=mix(0.76,1.0,pow(nz,0.45));
  outCol=mix(outCol,moonSurf*phaseLight*limbDark,disc);
 }
 return outCol;
}

void main(){
 vec3 dir=normalize(vSkyDir);
 vec3 sDir=normalize(uSunDir);
 float up=clamp(dir.y,0.0,1.0);
 float mu=dot(dir,sDir);
 float sunAlign=clamp(mu*0.5+0.5,0.0,1.0);
 float ang=acos(clamp(mu,-1.0,1.0));

 // Converte paleta sRGB (Three.js r128) para espaço linear antes do ACES tone mapping.
 vec3 gGold=pow(uColGold,vec3(2.2));
 vec3 gOrange=pow(uColOrange,vec3(2.2));
 vec3 gHot=pow(uColHot,vec3(2.2));
 vec3 gRust=pow(uColRust,vec3(2.2));
 vec3 gWine=pow(uColWine,vec3(2.2));

 // Céu diurno (alvorada/crepúsculo com gradiente profundo até o zênite vinho -> sol alto equilibrado).
 float duskWeight=1.0-uNoonFactor;
 vec3 zenithDay=mix(gWine*0.36,mix(gWine,gRust,0.22)*0.54,uNoonFactor);
 vec3 midDay=mix(mix(gWine*0.72,gRust,0.48),mix(gWine,gRust,0.68),uNoonFactor);
 vec3 lowDay=mix(mix(gRust,gHot,0.48+0.42*sunAlign),mix(gRust,gHot,0.32+0.34*sunAlign),uNoonFactor);
 vec3 dayCol=mix(lowDay,midDay,smoothstep(0.02,0.24,up));
 dayCol=mix(dayCol,zenithDay,smoothstep(mix(0.24,0.14,duskWeight),mix(0.88,0.56,duskWeight),up));

 // Céu noturno: vinho-obsidiana profundo com poeira ferrugem no horizonte (nunca breu absoluto).
 vec3 zenithNight=gWine*0.16;
 vec3 midNight=gWine*0.32;
 vec3 lowNight=mix(gWine*0.68,gRust*0.38,0.42);
 vec3 nightCol=mix(lowNight,midNight,smoothstep(0.02,0.36,up));
 nightCol=mix(nightCol,zenithNight,smoothstep(0.22,0.88,up));

 vec3 col=mix(nightCol,dayCol,uDayFactor);

 // Espalhamento direcional (Mie) quente ao redor do Sol (inclusive brilho crepuscular residual).
 float sunGlowMask=smoothstep(-0.14,0.06,sDir.y);
 float mieBroad=pow(max(0.0,mu),3.2)*(1.0-smoothstep(0.18,0.78,up))*sunGlowMask;
 float mieInner=pow(max(0.0,mu),14.0)*(1.0-smoothstep(0.42,0.92,up))*sunGlowMask;
 col=mix(col,mix(gHot,gOrange,0.55),mieBroad*(0.52*uDayFactor+0.28*(1.0-uDayFactor)));
 col+=gGold*mieInner*0.48*uDayFactor;

 // Estrelas sutis de Arrakis no topo do crepúsculo e à noite.
 float starTwilight=max(uNightFactor,smoothstep(0.30,0.02,sDir.y)*0.32);
 if(starTwilight>0.02){
  vec3 starCell=floor(dir*190.0);
  float starRnd=skyHash3(starCell);
  if(starRnd>0.991){
   vec3 cellCenter=normalize(starCell+0.5);
   float starDist=length(dir-cellCenter)*190.0;
   float twinkle=0.72+0.28*sin(uTime*1.6+starRnd*120.0);
   float starMask=smoothstep(0.14,0.38,up)*starTwilight*(1.0-smoothstep(0.10,0.42,starDist));
   col+=mix(vec3(1.0,0.88,0.68),gGold*1.2,0.28)*starMask*twinkle*0.65;
  }
 }

 // Faixas estratificadas de poeira e nuvens coriolis sem costura 360° (sem atan).
 vec2 dirH=normalize(vec2(dir.x,dir.z)+vec2(1e-5));
 vec3 dustCoord=vec3(dirH.x*2.4+uTime*0.004,up*15.5,dirH.y*2.4-uTime*0.002);
 float dustWarp=skyFbm3(dustCoord*vec3(0.75,0.6,0.75));
 float dustBands=skyFbm3(dustCoord+vec3(dustWarp*0.85,0.0,dustWarp*0.65));
 float dustFine=skyFbm3(dustCoord*vec3(2.1,2.2,2.1)+vec3(dustWarp*1.1,0.0,-dustWarp*0.8));
 float dustMask=smoothstep(0.025,0.11,up)*(1.0-smoothstep(0.24,0.54,up));
 float cloudShape=smoothstep(0.42,0.78,dustBands*0.72+dustFine*0.38);
 float litEdge=smoothstep(0.36,0.58,dustBands)*pow(sunAlign,2.6);
 vec3 dayCloudBody=mix(gWine*0.52,gRust*0.78,0.45+0.45*sunAlign);
 vec3 dayCloudRim=mix(gOrange*1.25,gGold*1.65,pow(sunAlign,4.0));
 vec3 dayDust=mix(dayCloudBody,dayCloudRim,litEdge*0.78);
 vec3 nightDust=mix(gWine*0.42,gRust*0.62,0.4);
 vec3 dustTint=mix(nightDust,dayDust,uDayFactor);
 col=mix(col,dustTint,cloudShape*dustMask*mix(0.36,0.54,duskWeight));

 // Disco solar dourado + coroa e halo atmosférico de poeira no deserto.
 float horizonClip=smoothstep(-0.015,0.015,dir.y);
 float sunAbove=smoothstep(-0.08,0.04,sDir.y);
 float sunRadius=0.035;
 float limb=clamp(1.0-ang/sunRadius,0.0,1.0);
 float disc=(1.0-smoothstep(sunRadius*0.90,sunRadius*1.03,ang))*horizonClip*sunAbove;
 float corona=(exp(-ang*22.0)*1.15+exp(-ang*6.8)*0.44)*sunAbove;
 float dustHaloRing=exp(-pow((ang-0.115)/0.028,2.0))*0.13*sunAbove*duskWeight;
 float halo=pow(max(0.0,mu),28.0)*0.44*sunAbove;
 vec3 sunCore=mix(mix(gHot,gGold,0.55)*2.1,vec3(2.85,1.92,0.78),pow(limb,0.62));
 col+=(gGold*corona*0.78+gOrange*(halo*0.68+dustHaloRing))*horizonClip;
 col=mix(col,sunCore,disc);

 // As duas luas de Arrakis: Krelln (maior) e Muad'Dib (menor).
 float moonShow=smoothstep(0.32,-0.04,sDir.y)*horizonClip;
 if(moonShow>0.01){
  vec3 m1Dir=normalize(uMoon1Dir);
  vec3 m2Dir=normalize(uMoon2Dir);
  float m1Vis=moonShow*smoothstep(-0.02,0.05,m1Dir.y);
  float m2Vis=moonShow*smoothstep(-0.02,0.05,m2Dir.y);
  col+=renderMoon(dir,m1Dir,sDir,0.031,mix(gGold,vec3(0.95,0.78,0.52),0.45),0.0,m1Vis);
  col+=renderMoon(dir,m2Dir,sDir,0.020,mix(gOrange,vec3(0.92,0.68,0.44),0.38),1.0,m2Vis);
 }

 gl_FragColor=vec4(col,1.0);
 #include <tonemapping_fragment>
 #include <encodings_fragment>

 // Fusão exata em sRGB com a neblina direcional do terreno na linha do horizonte.
 vec3 hazeCol=mix(uColHorizon,uColOrange,pow(sunAlign,4.0)*0.55*uDayFactor);
 hazeCol=mix(hazeCol,uColGold,pow(sunAlign,10.0)*0.32*uDayFactor);
 float horizonBlend=smoothstep(0.075,0.001,up)*(1.0-disc*0.78);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeCol,horizonBlend);
}`,
  });

  const skyMesh = new THREE.Mesh(geo, mat);
  skyMesh.frustumCulled = false;

  return {
    skyMesh,
    skyUniforms,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// Material compartilhado do deserto com ripples eólicos na areia, estratificação rochosa
// nas cordilheiras e resposta tonal fiel à paleta obrigatória (dia e noite lunar).
export function createDesertMaterial(sunDir) {
  const desertUniforms = {
    uSunDir: { value: sunDir.clone() },
    uLightDir: { value: sunDir.clone() },
    uDayFactor: { value: 1 },
    uNightFactor: { value: 0 },
    uNoonFactor: { value: 0 },
    uTime: { value: 0 },
    uColOrange: { value: new THREE.Color(PALETTE.orange) },
    uColGold: { value: new THREE.Color(PALETTE.gold) },
    uWormCraters: { value: Array.from({ length: MAX_WORM_CRATERS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uThumperPulse: { value: new THREE.Vector4(0, 0, 0, 0) },
  };

  const desertMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
  });

  desertMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = desertUniforms.uSunDir;
    shader.uniforms.uLightDir = desertUniforms.uLightDir;
    shader.uniforms.uDayFactor = desertUniforms.uDayFactor;
    shader.uniforms.uNightFactor = desertUniforms.uNightFactor;
    shader.uniforms.uNoonFactor = desertUniforms.uNoonFactor;
    shader.uniforms.uTime = desertUniforms.uTime;
    shader.uniforms.uColOrange = desertUniforms.uColOrange;
    shader.uniforms.uColGold = desertUniforms.uColGold;
    shader.uniforms.uWormCraters = desertUniforms.uWormCraters;
    shader.uniforms.uThumperPulse = desertUniforms.uThumperPulse;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aTerrainData;
uniform vec4 uWormCraters[12];
uniform vec4 uThumperPulse;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vTerrainData;
float thumperWaveOffset(vec2 xz,vec4 tp){
 if(tp.w<=0.001)return 0.0;
 float d=distance(xz,tp.xy);
 if(d>=18.0)return 0.0;
 float front=mix(0.45,12.5,tp.z);
 float env=exp(-pow((d-front)/1.5,2.0));
 float tremble=sin(d*4.6-tp.z*22.0)*exp(-d*0.24);
 return (env*0.28+tremble*0.18)*tp.w;
}
float wormCraterOffset(vec2 xz,vec4 cr){
 if(cr.z<=0.01)return 0.0;
 float d=distance(xz,cr.xy);
 if(d>=78.0)return 0.0;
 if(cr.w<0.5){
  float wf=smoothstep(78.0,0.0,d);
  return (sin(wf*3.14159265)*8.5+pow(wf,2.4)*5.0)*cr.z;
 }
 float rim=exp(-pow((d-15.5)/8.5,2.0))*7.6;
 float pit=smoothstep(11.5,1.5,d)*-6.2;
 float apron=smoothstep(72.0,18.0,d)*1.6;
 return (rim+pit+apron)*cr.z;
}`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTerrainData=aTerrainData;
for(int wi=0;wi<12;wi++){
 transformed.y+=wormCraterOffset(transformed.xz,uWormCraters[wi]);
}
transformed.y+=thumperWaveOffset(transformed.xz,uThumperPulse);
vWorldNormal=normalize(mat3(modelMatrix)*objectNormal);
vWorldPos=(modelMatrix*vec4(transformed,1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vTerrainData;
uniform vec3 uSunDir;
uniform vec3 uLightDir;
uniform float uDayFactor;
uniform float uNightFactor;
uniform float uNoonFactor;
uniform float uTime;
uniform vec3 uColOrange;
uniform vec3 uColGold;
uniform vec4 uWormCraters[12];
uniform vec4 uThumperPulse;
float duneHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float duneNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(duneHash(i),duneHash(i+vec2(1.0,0.0)),u.x),mix(duneHash(i+vec2(0.0,1.0)),duneHash(i+vec2(1.0,1.0)),u.x),u.y);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 wn=normalize(vWorldNormal);
float sunFacing=clamp(dot(wn,normalize(uLightDir))*.5+.5,0.0,1.0);
float slope=1.0-clamp(wn.y,0.0,1.0);
float lift=vTerrainData.x;
float disturbed=vTerrainData.y;
float rockMask=vTerrainData.z;
float spice=vTerrainData.w;
float grain=duneNoise(vWorldPos.xz*0.095);
float patchN=duneNoise(vWorldPos.xz*0.0085);
vec3 colWine=vec3(0.349,0.086,0.086);
vec3 colBasalt=vec3(0.215,0.068,0.062);
vec3 colRust=vec3(0.749,0.286,0.122);
vec3 colHot=vec3(0.949,0.482,0.075);
vec3 colOrange=vec3(0.949,0.557,0.075);
vec3 colGold=vec3(0.949,0.659,0.114);
float sandMask=1.0-rockMask;
float noonTame=1.0-uNoonFactor*0.48;
float crestHighlight=smoothstep(0.54,0.92,sunFacing)*smoothstep(1.5,24.0,lift)*sandMask*(1.0-disturbed*0.86);
float leeShadow=smoothstep(0.55,0.14,sunFacing)*smoothstep(0.05,0.42,slope)*sandMask;
vec3 baseTone=mix(diffuseColor.rgb,colRust,0.22*patchN);
baseTone=mix(baseTone,colHot,smoothstep(0.62,0.90,sunFacing)*0.20*noonTame*sandMask*(1.0-disturbed*0.85));
baseTone=mix(baseTone,colOrange,crestHighlight*mix(0.42,0.34,uNightFactor)*noonTame);
baseTone=mix(baseTone,colGold,crestHighlight*smoothstep(0.45,0.95,grain)*mix(0.34,0.24,uNightFactor)*noonTame);
baseTone=mix(baseTone,colWine,leeShadow*mix(0.58,0.44,uNightFactor));
vec3 dormantCol=mix(colWine*0.74,colBasalt,0.34+0.36*patchN);
baseTone=mix(baseTone,dormantCol,disturbed*0.64*sandMask);
float wChurn=0.0;
for(int wi=0;wi<12;wi++){
 if(uWormCraters[wi].z>0.01){
  wChurn=max(wChurn,smoothstep(54.0,9.0,distance(vWorldPos.xz,uWormCraters[wi].xy))*uWormCraters[wi].z);
 }
}
if(wChurn>0.005){
 baseTone=mix(baseTone,colWine*0.72,wChurn*0.68*sandMask);
}
if(uThumperPulse.w>0.001){
 float td=distance(vWorldPos.xz,uThumperPulse.xy);
 if(td<14.0){
  float front=mix(0.45,10.5,uThumperPulse.z);
  float ringEnv=exp(-pow((td-front)/0.95,2.0));
  float ringWave=sin((td-front)*5.6);
  float innerShake=smoothstep(4.2,0.4,td)*uThumperPulse.w;
  baseTone=mix(baseTone,colWine*0.82,clamp((-ringWave*ringEnv*0.5+innerShake*0.42)*uThumperPulse.w,0.0,0.45)*sandMask);
  baseTone=mix(baseTone,colGold*1.08,clamp(max(0.0,ringWave)*ringEnv*0.52*uThumperPulse.w,0.0,0.38)*sandMask);
 }
}
if(spice>0.01){
 vec3 spiceDeep=vec3(0.32,0.05,0.12);
 vec3 spiceCinnamon=vec3(0.86,0.22,0.12);
 vec3 spiceShimmer=vec3(1.00,0.68,0.16);
 float ribbon=pow(1.0-abs(sin(vWorldPos.x*0.26+vWorldPos.z*0.21+patchN*6.0-uTime*0.35)),4.0);
 float shimmerWave=0.5+0.5*sin(vWorldPos.x*0.42-vWorldPos.z*0.36+uTime*1.8+patchN*8.0);
 float microRand=duneNoise(vWorldPos.xz*6.5);
 vec3 halfVec=normalize(normalize(uLightDir)+normalize(cameraPosition-vWorldPos));
 float specView=pow(max(dot(wn,halfVec),0.0),14.0);
 float glint=smoothstep(0.76,0.96,microRand)*(0.35+0.65*sin(uTime*3.8+microRand*24.0))*(0.35+0.65*specView);
 vec3 spiceCol=mix(spiceDeep,spiceCinnamon,0.35+0.55*sunFacing);
 spiceCol=mix(spiceCol,spiceShimmer,ribbon*0.38*shimmerWave);
 baseTone=mix(baseTone,spiceCol,clamp(spice*0.86,0.0,0.88)*sandMask);
 baseTone+=spiceShimmer*(glint*0.72+ribbon*0.22*uNightFactor)*spice*sandMask;
}
if(rockMask>0.01){
 float strata=sin(vWorldPos.y*0.18+patchN*5.2+duneNoise(vWorldPos.xz*0.004)*3.4)*0.5+0.5;
 float grainR=duneNoise(vWorldPos.xz*0.065);
 vec3 rockCol=mix(colBasalt,colWine,0.40+0.48*strata);
 rockCol=mix(rockCol,colRust,smoothstep(0.56,0.94,sunFacing)*0.44);
 rockCol*=0.86+0.24*grainR;
 float sandLedge=(1.0-smoothstep(0.06,0.28,slope))*smoothstep(0.24,0.82,patchN)*0.50;
 vec3 rockFinal=mix(rockCol,mix(colRust,colBasalt,0.32),sandLedge);
 baseTone=mix(baseTone,rockFinal,rockMask);
}
diffuseColor.rgb=baseTone;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float camDist=length(vViewPosition);
float sandRippleWeight=1.0-vTerrainData.z*0.90;
float rippleFade=smoothstep(440.0,32.0,camDist)*(1.0-smoothstep(0.38,0.72,1.0-clamp(normalize(vWorldNormal).y,0.0,1.0)))*sandRippleWeight;
if(rippleFade>0.005){
 vec2 wp=vWorldPos.xz;
 float warp=duneNoise(wp*0.045)*2.6+duneNoise(wp*0.13)*0.7;
 float phase=wp.x*0.92+wp.y*0.42+warp;
 float dRipple=cos(phase)*0.085;
 float micro=cos(wp.x*2.1-wp.y*1.2+warp*1.8)*0.032;
 float amp=(dRipple+micro)*rippleFade*(0.55+0.45*smoothstep(0.0,10.0,vTerrainData.x));
 vec3 pertWorld=vec3(-0.92*amp,0.0,-0.42*amp);
 if(uThumperPulse.w>0.001){
  vec2 tdVec=vWorldPos.xz-uThumperPulse.xy;
  float td=length(tdVec);
  if(td>0.12&&td<14.0){
   vec2 rDir=tdVec/td;
   float front=mix(0.45,10.5,uThumperPulse.z);
   float env=exp(-pow((td-front)/1.35,2.0))+exp(-td*0.45)*0.45;
   float dPulse=cos((td-front)*6.4)*0.46*env*uThumperPulse.w;
   pertWorld+=vec3(rDir.x*dPulse,0.0,rDir.y*dPulse);
  }
 }
 vec3 pertView=(viewMatrix*vec4(pertWorld,0.0)).xyz;
 normal=normalize(normal+pertView);
}`
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
 float fogFactor=1.0-exp(-fogDensity*fogDensity*fogDepth*fogDepth);
 vec3 viewDirW=normalize(vWorldPos-cameraPosition);
 float fogSunAlign=clamp(dot(viewDirW,normalize(uSunDir))*0.5+0.5,0.0,1.0);
 vec3 fogHaze=mix(fogColor,uColOrange,pow(fogSunAlign,4.0)*0.55*uDayFactor);
 fogHaze=mix(fogHaze,uColGold,pow(fogSunAlign,10.0)*0.32*uDayFactor);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fogHaze,fogFactor);
#endif`
      );
  };

  return {
    desertMaterial,
    desertUniforms,
    dispose() {
      desertMaterial.dispose();
    },
  };
}

// Textura procedural FBM de nuvem de areia/poeira para nuvens volumétricas e plumas sem pontos redondos.
export function createDustCloudTexture() {
  const size = 192;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const dy = (y / size - 0.5) * 2;
    for (let x = 0; x < size; x++) {
      const dx = (x / size - 0.5) * 2;
      const r = Math.hypot(dx, dy);
      const n =
        noise2(dx * 3.2, dy * 3.2, 77) * 0.55 +
        noise2(dx * 6.8, dy * 6.8, 93) * 0.3 +
        noise2(dx * 13.5, dy * 13.5, 119) * 0.15;
      const mask = smoothstep(0.98, 0.16, r + n * 0.34);
      const wispy = 0.45 + 0.55 * clamp(n * 0.5 + 0.5, 0, 1);
      const a = Math.round(clamp(mask * wispy, 0, 1) * 255);
      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  return tex;
}

export function makeSoftDustMaterial(dustCloudTex, colorHex, sizePx, opacityVal) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTex: { value: dustCloudTex },
      uColor: { value: new THREE.Color(colorHex) },
      uSize: { value: sizePx },
      uOpacity: { value: opacityVal },
      uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 1.8) },
    },
    vertexShader: `
uniform float uSize;
uniform float uPixelRatio;
varying float vRot;
void main(){
 vRot=position.x*0.37+position.z*0.53;
 vec4 mvPosition=modelViewMatrix*vec4(position,1.0);
 gl_PointSize=clamp(uSize*uPixelRatio*(240.0/max(-mvPosition.z,16.0)),2.0,16.0);
 gl_Position=projectionMatrix*mvPosition;
}`,
    fragmentShader: `
uniform sampler2D uTex;
uniform vec3 uColor;
uniform float uOpacity;
varying float vRot;
void main(){
 vec2 c=gl_PointCoord-vec2(0.5);
 float cs=cos(vRot),sn=sin(vRot);
 vec2 uv=vec2(c.x*cs-c.y*sn,c.x*sn+c.y*cs)+vec2(0.5);
 float a=texture2D(uTex,clamp(uv,0.0,1.0)).a;
 if(a<0.02)discard;
 gl_FragColor=vec4(uColor,uOpacity*a);
}`,
  });
}
