import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {GRAV,boxes,SPAWNS,pushOut,groundAt,stepPhysics,rayBox,rayWorld,los,GX,GZ,blocked,cellOf,findPath,OPEN,GRY} from './world.js';
{

/* ---------- renderer & scene ---------- */
const $=id=>document.getElementById(id);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
renderer.autoClear=false;
renderer.domElement.id='c';
document.body.prepend(renderer.domElement);
$('loading')?.remove();

// seeded random: props, stains and textures look the same on every load
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;

const scene=new THREE.Scene();
scene.fog=new THREE.Fog('#c9b294',50,200);
const camera=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.05,600);
camera.rotation.order='YXZ';
const vmScene=new THREE.Scene(),vmCam=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.01,10);

const SUN=new THREE.Vector3(-.82,.31,-.46).normalize();
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{sun:{value:SUN}},
  vertexShader:'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform vec3 sun;varying vec3 v;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}
void main(){vec3 d=normalize(v);float y=max(d.y,0.);
vec3 c=mix(vec3(1.,.68,.42),vec3(.26,.39,.52),pow(y,.45));
c=mix(c,vec3(.5,.45,.42),smoothstep(0.,-.25,d.y));
float s=max(dot(d,sun),0.);
c+=vec3(1.,.6,.3)*pow(s,6.)*.4+vec3(1.,.82,.6)*pow(s,700.)*7.;
if(d.y>0.){vec2 uv=d.xz/(d.y+.12)*1.4;float cl=smoothstep(.48,.82,fbm(uv+vec2(3.,1.)));
vec3 cc=mix(vec3(.82,.6,.5),vec3(1.15,.82,.6),pow(s,3.));c=mix(c,cc,cl*.8*smoothstep(0.,.22,d.y));}
gl_FragColor=vec4(c,1.);}`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(450,40,20),skyMat);
scene.add(sky);
{ // image-based lighting from the same sky: gives metal and water real reflections
  const pm=new THREE.PMREMGenerator(renderer),env=new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50,32,16),skyMat));
  scene.environment=pm.fromScene(env,.02).texture;scene.environmentIntensity=.6;pm.dispose();
}
scene.add(new THREE.HemisphereLight('#c3d3dc','#6a5845',.55));
const sun=new THREE.DirectionalLight('#ffc48a',2.8);
sun.position.copy(SUN).multiplyScalar(110);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-64,right:64,top:54,bottom:-54,near:1,far:260});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.035;
scene.add(sun);
vmScene.add(new THREE.HemisphereLight('#dfe8ee','#5a4a3a',1.3));
const vmSun=new THREE.DirectionalLight('#ffd2a6',1.8);vmSun.position.set(-1,1.2,.6);vmScene.add(vmSun);
vmScene.environment=scene.environment;vmScene.environmentIntensity=.5;

/* ---------- procedural textures (colour + normal maps) ---------- */
const mkCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
function tex(c,rep,srgb=true){const t=new THREE.CanvasTexture(c);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;if(rep)t.repeat.set(rep[0],rep[1]);t.anisotropy=8;return t;}
function noise(w,h,cell,oct){ // tileable value noise, 0..1
  const out=new Float32Array(w*h);let amp=1,tot=0;
  for(let o=0;o<oct;o++){
    const gw=Math.max(1,Math.round(w/cell)),gh=Math.max(1,Math.round(h/cell)),g=new Float32Array(gw*gh);for(let i=0;i<g.length;i++)g[i]=rnd();
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const fx=x/w*gw,fy=y/h*gh,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy,sx=tx*tx*(3-2*tx),sy=ty*ty*(3-2*ty);
      const a=g[(iy%gh)*gw+ix%gw],b=g[(iy%gh)*gw+(ix+1)%gw],c=g[((iy+1)%gh)*gw+ix%gw],d=g[((iy+1)%gh)*gw+(ix+1)%gw];
      out[y*w+x]+=amp*(a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy);
    }
    tot+=amp;amp*=.5;cell=Math.max(1,cell/2);
  }
  for(let i=0;i<out.length;i++)out[i]/=tot;return out;
}
function normalMap(H,w,h,str,rep){
  const c=mkCanvas(w,h),g=c.getContext('2d'),img=g.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const L=H[y*w+(x-1+w)%w],R=H[y*w+(x+1)%w],U=H[((y-1+h)%h)*w+x],D=H[((y+1)%h)*w+x];
    const nx=(L-R)*str,ny=(D-U)*str,l=Math.hypot(nx,ny,1),i=(y*w+x)*4;
    img.data[i]=(nx/l*.5+.5)*255;img.data[i+1]=(ny/l*.5+.5)*255;img.data[i+2]=(1/l*.5+.5)*255;img.data[i+3]=255;
  }
  g.putImageData(img,0,0);return tex(c,rep,false);
}
function colorMap(w,h,fn,after,rep){
  const c=mkCanvas(w,h),g=c.getContext('2d'),img=g.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,[r,gg,b]=fn(x,y);img.data[i]=r;img.data[i+1]=gg;img.data[i+2]=b;img.data[i+3]=255;}
  g.putImageData(img,0,0);if(after)after(g,w,h);return tex(c,rep);
}
// concrete slabs
const CN=noise(512,512,128,6),CN2=noise(512,512,32,3),CH=new Float32Array(512*512);
for(let y=0;y<512;y++)for(let x=0;x<512;x++){const j=Math.min(x%256,256-x%256,y%256,256-y%256);CH[y*512+x]=CN2[y*512+x]*.6+(j<3?-.8+j*.25:0);}
const concrete=colorMap(512,512,(x,y)=>{const k=.78+CN[y*512+x]*.38+(CN2[y*512+x]-.5)*.12;return[150*k,145*k,135*k];},(g,w,h)=>{
  g.strokeStyle='rgba(55,50,45,.55)';g.lineWidth=2;for(const p of[0,256]){g.beginPath();g.moveTo(p,0);g.lineTo(p,h);g.moveTo(0,p);g.lineTo(w,p);g.stroke();}
  for(let i=0;i<10;i++){const x=rnd()*w,y=rnd()*h,r=20+rnd()*70,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(40,35,30,.18)');gr.addColorStop(1,'rgba(40,35,30,0)');g.fillStyle=gr;g.fillRect(x-r,y-r,2*r,2*r);}
},[26,14]);
const concreteN=normalMap(CH,512,512,6,[26,14]);
const barrierTex=concrete.clone();barrierTex.repeat.set(1,1);barrierTex.needsUpdate=true;
const barrierN=concreteN.clone();barrierN.repeat.set(1,1);barrierN.needsUpdate=true;
// corrugated container steel (tinted per container by material colour)
const RW=256,RH=128,RN=noise(RW,RH,32,4),RH_=new Float32Array(RW*RH);
for(let y=0;y<RH;y++)for(let x=0;x<RW;x++){const p=(x%32)/32,t=p<.2?p/.2:p<.5?1:p<.7?1-(p-.5)/.2:0;RH_[y*RW+x]=t*.9+RN[y*RW+x]*.15;}
const ribs=colorMap(RW,RH,(x,y)=>{const p=(x%32)/32,lit=p<.2?.9:p<.5?1.05:p<.7?.82:.95,rust=Math.max(0,RN[y*RW+x]-.62)*2.2*(y/RH);
  const k=lit*(.92+RN[y*RW+x]*.12);return[255*k*(1-rust*.3),245*k*(1-rust*.55),235*k*(1-rust*.75)];},(g,w,h)=>{g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,0,w,5);g.fillRect(0,h-5,w,5);});
const ribsN=normalMap(RH_,RW,RH,9);
// wooden crate planks
const PN=noise(128,128,16,4),PH=new Float32Array(128*128);
for(let y=0;y<128;y++)for(let x=0;x<128;x++){PH[y*128+x]=(y%32<2?0:.7)+PN[y*128+x]*.25-(x<6||x>121||y<6||y>121?.5:0);}
const planks=colorMap(128,128,(x,y)=>{const k=(y%32<2?.55:.85+PN[y*128+x]*.3)*(x<6||x>121||y<6||y>121?.75:1);return[160*k,120*k,76*k];},(g,w,h)=>{g.strokeStyle='rgba(60,40,20,.55)';g.lineWidth=8;g.beginPath();g.moveTo(8,8);g.lineTo(w-8,h-8);g.stroke();});
const planksN=normalMap(PH,128,128,5);
// block wall
const WN=noise(256,256,32,4),WH=new Float32Array(256*256);
for(let y=0;y<256;y++)for(let x=0;x<256;x++){const row=Math.floor(y/32),xx=(x+(row%2)*32)%64,m=y%32<3||xx<3;WH[y*256+x]=m?0:.8+WN[y*256+x]*.2;}
const wallTex=colorMap(256,256,(x,y)=>{const row=Math.floor(y/32),xx=(x+(row%2)*32)%64,m=y%32<3||xx<3,k=m?.62:.86+WN[y*256+x]*.22;return[196*k,184*k,166*k];});
const wallN=normalMap(WH,256,256,5);
// water ripples
const waterN=normalMap(noise(256,256,32,4),256,256,10,[60,30]);
// soft round sprite and bullet hole
const softTex=tex((()=>{const c=mkCanvas(64,64),g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.5,'rgba(255,255,255,.45)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);return c;})());
const holeTex=tex((()=>{const c=mkCanvas(64,64),g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,30);gr.addColorStop(0,'rgba(10,8,6,1)');gr.addColorStop(.25,'rgba(25,20,16,.95)');gr.addColorStop(.45,'rgba(60,50,40,.5)');gr.addColorStop(1,'rgba(60,50,40,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);return c;})());
const stainTex=tex((()=>{const c=mkCanvas(128,128),g=c.getContext('2d');for(let i=0;i<7;i++){const x=40+rnd()*48,y=40+rnd()*48,r=18+rnd()*30,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(20,18,16,.5)');gr.addColorStop(1,'rgba(20,18,16,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);}return c;})());

/* ---------- ground, quay, water ---------- */
const ground=new THREE.Mesh(new THREE.PlaneGeometry(260,140),new THREE.MeshStandardMaterial({map:concrete,normalMap:concreteN,normalScale:new THREE.Vector2(.8,.8),roughness:.92}));
ground.rotation.x=-Math.PI/2;ground.position.z=35;ground.receiveShadow=true;scene.add(ground);
const water=new THREE.Mesh(new THREE.PlaneGeometry(700,320),new THREE.MeshStandardMaterial({color:'#23495a',roughness:.07,metalness:.15,normalMap:waterN,normalScale:new THREE.Vector2(.5,.5)}));
water.rotation.x=-Math.PI/2;water.position.set(0,-1.4,-195);scene.add(water);
const quay=new THREE.Mesh(new THREE.BoxGeometry(260,1.4,.8),new THREE.MeshStandardMaterial({map:barrierTex,normalMap:barrierN,color:'#9a948a',roughness:1}));quay.position.set(0,-.7,-35.4);quay.receiveShadow=true;scene.add(quay);
const edge=new THREE.Mesh(new THREE.BoxGeometry(260,.06,.3),new THREE.MeshStandardMaterial({color:'#d9b53a',roughness:.7}));edge.position.set(0,.03,-34.9);scene.add(edge);
const bollG=new THREE.CylinderGeometry(.2,.26,.7,12),bollM=new THREE.MeshStandardMaterial({color:'#2d2d2b',roughness:.4,metalness:.6});
for(let x=-42;x<=42;x+=7){const b=new THREE.Mesh(bollG,bollM);b.position.set(x,.35,-34.6);b.castShadow=true;scene.add(b);}
// painted markings
const paintM=new THREE.MeshStandardMaterial({color:'#d9b53a',roughness:.8,polygonOffset:true,polygonOffsetFactor:-2});
const paintW=new THREE.MeshStandardMaterial({color:'#e6e1d6',roughness:.8,polygonOffset:true,polygonOffsetFactor:-2});
function stripe(x,z,w,d,m=paintM){const l=new THREE.Mesh(new THREE.PlaneGeometry(w,d),m);l.rotation.x=-Math.PI/2;l.position.set(x,.008,z);l.receiveShadow=true;scene.add(l);}
for(const s of[-1,1]){stripe(0,31.5*s,70,.25);stripe(40*s,0,.25,62,paintW);for(let z=-28;z<=28;z+=8)stripe(42.5*s,z,5,.15,paintW);}
for(let i=0;i<24;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({map:stainTex,transparent:true,depthWrite:false,roughness:.6,polygonOffset:true,polygonOffsetFactor:-3}));
  m.rotation.set(-Math.PI/2,0,rnd()*6.28);const s=2+rnd()*4;m.scale.set(s,s,1);m.position.set(-42+rnd()*84,.01,-32+rnd()*64);m.receiveShadow=true;scene.add(m);}

/* ---------- scenery outside the arena ---------- */
const craneM=new THREE.MeshStandardMaterial({color:'#c99a2a',roughness:.55,metalness:.35});
const glow=(r,g,b)=>{const m=new THREE.MeshBasicMaterial();m.color.setRGB(r,g,b);return m;};
const redLamp=glow(6,.6,.3),warmLamp=glow(6,4.6,3);
function crane(x){
  const g=new THREE.Group(),leg=new THREE.BoxGeometry(.9,26,.9),add=(geo,m,px,py,pz)=>{const o=new THREE.Mesh(geo,m);o.position.set(px,py,pz);o.castShadow=true;g.add(o);return o;};
  for(const[dx,dz]of[[-5,-3],[5,-3],[-5,-11],[5,-11]])add(leg,craneM,dx,13,dz);
  for(const z of[-3,-11]){add(new THREE.BoxGeometry(12,1.4,1.4),craneM,0,26,z);add(new THREE.BoxGeometry(11,.5,.5),craneM,0,9,z);}
  for(const dx of[-5,5]){const br=add(new THREE.BoxGeometry(.35,11,.35),craneM,dx,18,-7);br.rotation.x=.62;}
  add(new THREE.BoxGeometry(2,1.6,52),craneM,0,27.5,-20);
  add(new THREE.BoxGeometry(2.8,2.2,2.8),new THREE.MeshStandardMaterial({color:'#e9e3d6',roughness:.5}),0,25.4,-1);
  add(new THREE.SphereGeometry(.25,8,6),redLamp,0,28.6,-45);add(new THREE.SphereGeometry(.25,8,6),redLamp,0,28.6,-3);
  g.position.set(x,-1.4,-40);scene.add(g);
}
crane(-28);crane(4);crane(34);
{ // container ship at anchor
  const hull=new THREE.Mesh(new THREE.BoxGeometry(130,10,22),new THREE.MeshStandardMaterial({color:'#2e2826',roughness:.6,metalness:.3}));hull.position.set(15,1,-100);scene.add(hull);
  const belt=new THREE.Mesh(new THREE.BoxGeometry(130.2,1.6,22.2),new THREE.MeshStandardMaterial({color:'#8c2a1e',roughness:.7}));belt.position.set(15,-3,-100);scene.add(belt);
  const bridge=new THREE.Mesh(new THREE.BoxGeometry(12,12,20),new THREE.MeshStandardMaterial({color:'#e5e0d4',roughness:.5}));bridge.position.set(68,12,-100);scene.add(bridge);
  const win=new THREE.Mesh(new THREE.BoxGeometry(12.1,1.2,20.1),glow(2.2,1.8,1.3));win.position.set(68,16,-100);scene.add(win);
  const cols=['#a3412c','#2c6b70','#c08a2a','#2d5786','#8d8b86','#5d7f3a'];
  const inst=new THREE.InstancedMesh(new THREE.BoxGeometry(6,2.5,2.4),new THREE.MeshStandardMaterial({map:ribs,normalMap:ribsN,roughness:.65,metalness:.3}),400);
  const m4=new THREE.Matrix4(),col=new THREE.Color();let n=0;
  for(let bx=-40;bx<=56;bx+=6.3)for(let bz=-8;bz<=8;bz+=2.5){const h=1+Math.floor(rnd()*4);for(let k=0;k<h&&n<400;k++){m4.makeTranslation(15+bx,7.25+k*2.55,-100+bz);inst.setMatrixAt(n,m4);inst.setColorAt(n,col.set(cols[Math.floor(rnd()*cols.length)]));n++;}}
  inst.count=n;scene.add(inst);
}
// floodlight poles behind the walls
const poleM=new THREE.MeshStandardMaterial({color:'#5c5f60',roughness:.5,metalness:.6});
const poles=[];
for(const[x,z]of[[-34,37.5],[-10,37.5],[14,37.5],[38,37.5],[-47.5,-20],[-47.5,14],[47.5,-14],[47.5,20]]){
  const p=new THREE.Mesh(new THREE.CylinderGeometry(.12,.18,9,8),poleM);p.position.set(x,4.5,z);p.castShadow=true;scene.add(p);
  const h=new THREE.Mesh(new THREE.BoxGeometry(1.2,.3,.6),poleM);h.position.set(x,9,z);scene.add(h);
  const l=new THREE.Mesh(new THREE.BoxGeometry(1,.06,.45),warmLamp);l.position.set(x,8.83,z);scene.add(l);
  poles.push({x,z,meshes:[p,h,l]});
}

/* ---------- arena boxes ---------- */
const matCache={};
function boxMat(b){
  const key=b.kind+(b.color||'');if(matCache[key])return matCache[key];
  let m;
  if(b.kind==='container')m=new THREE.MeshStandardMaterial({color:b.color,map:ribs,normalMap:ribsN,roughness:.6,metalness:.35});
  else if(b.kind==='crate'||b.kind==='pallet')m=new THREE.MeshStandardMaterial({map:planks,normalMap:planksN,roughness:.85});
  else if(b.kind==='wall')m=new THREE.MeshStandardMaterial({color:'#d8d0c2',map:wallTex,normalMap:wallN,roughness:.95});
  else if(b.kind==='barrier')m=new THREE.MeshStandardMaterial({map:barrierTex,normalMap:barrierN,color:'#d6d0c4',roughness:1});
  else if(b.kind==='barrel')m=new THREE.MeshStandardMaterial({color:b.color,roughness:.42,metalness:.55});
  else m=new THREE.MeshStandardMaterial({color:b.color||GRY,roughness:.6,metalness:.45});
  return matCache[key]=m;
}
const castM=new THREE.MeshStandardMaterial({color:'#2a2826',roughness:.5,metalness:.6});
const castings=[],bars=[],arenaMeshes=[];let castInst=null,barInst=null;
for(const b of boxes){
  if(!b.vis)continue;
  const entry={b,meshes:[]};arenaMeshes.push(entry);
  const W_=b.x1-b.x0,H_=b.y1-b.y0,D_=b.z1-b.z0,cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2,cz=(b.z0+b.z1)/2;
  let m;
  if(b.kind==='barrel'){
    m=new THREE.Mesh(new THREE.CylinderGeometry(W_/2,W_/2,H_,18),boxMat(b));
    for(const y of[-.22,.22]){const r=new THREE.Mesh(new THREE.TorusGeometry(W_/2,.018,6,20),castM);r.rotation.x=Math.PI/2;r.position.set(cx,cy+y*H_,cz);scene.add(r);entry.meshes.push(r);}
  }else m=new THREE.Mesh(new THREE.BoxGeometry(W_,H_,D_),boxMat(b));
  m.position.set(cx,cy,cz);m.castShadow=m.receiveShadow=true;scene.add(m);entry.meshes.push(m);
  if(b.kind==='container'){
    for(const sx of[b.x0,b.x1])for(const sy of[b.y0,b.y1])for(const sz of[b.z0,b.z1])castings.push([sx+(sx===b.x0?.08:-.08),sy+(sy===b.y0?.09:-.09),sz+(sz===b.z0?.08:-.08)]);
    const long=W_>D_;
    for(const o of[-.85,-.35,.35,.85])bars.push(long?[b.x1+.04,cy,cz+o]:[cx+o,cy,b.z1+.04]);
  }
}
{
  const ci=new THREE.InstancedMesh(new THREE.BoxGeometry(.2,.2,.2),castM,castings.length),bi=new THREE.InstancedMesh(new THREE.CylinderGeometry(.025,.025,2.3,6),castM,bars.length),m4=new THREE.Matrix4();
  castings.forEach((p,i)=>ci.setMatrixAt(i,m4.makeTranslation(...p)));bars.forEach((p,i)=>bi.setMatrixAt(i,m4.makeTranslation(...p)));
  ci.castShadow=bi.castShadow=true;scene.add(ci,bi);castInst=ci;barInst=bi;
}

/* ---------- audio ---------- */
let AC=null,noiseBuf=null,master=null;
function initAudio(){
  if(AC)return;try{AC=new AudioContext();}catch(e){return;}
  master=AC.createGain();master.gain.value=.55;master.connect(AC.destination);
  noiseBuf=AC.createBuffer(1,AC.sampleRate*.6,AC.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
}
function snd(type,vol=1,pan=0,pitch=1){
  if(!AC||vol<.02)return;const t=AC.currentTime;
  const out=AC.createGain();const p=AC.createStereoPanner?AC.createStereoPanner():null;
  if(p){p.pan.value=Math.max(-1,Math.min(1,pan));out.connect(p);p.connect(master);}else out.connect(master);
  const noise=(dur,freq,q,v)=>{const s=AC.createBufferSource();s.buffer=noiseBuf;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=freq;f.Q.value=q;const g=AC.createGain();g.gain.setValueAtTime(v*vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);s.connect(f);f.connect(g);g.connect(out);s.start(t);s.stop(t+dur);};
  const tone=(f0,f1,dur,v,type='sine')=>{const o=AC.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+dur);const g=AC.createGain();g.gain.setValueAtTime(v*vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g);g.connect(out);o.start(t);o.stop(t+dur);};
  if(type==='rifle'){noise(.16,2600*pitch,.8,.9);tone(140*pitch,45,.12,.8);}
  else if(type==='shotgun'){noise(.32,1500,.7,1.2);tone(90,35,.22,1);}
  else if(type==='pistol'){noise(.12,3200,.9,.7);tone(200,70,.08,.5);}
  else if(type==='hit'){tone(1800,1400,.05,.25,'square');}
  else if(type==='kill'){tone(900,1200,.09,.25,'triangle');}
  else if(type==='click'){tone(2400,2000,.03,.2,'square');}
  else if(type==='reload'){tone(500,300,.05,.3,'square');setTimeout(()=>snd('click',vol),380);}
  else if(type==='boom'){noise(1.1,700,.5,1.6);tone(70,25,.9,1.4);}
  else if(type==='hurt'){tone(160,90,.15,.35,'sawtooth');}
}
function sndAt(type,x,z,pitch){
  if(!AC||G.mode!=='play'||G.paused)return;const dx=x-camera.position.x,dz=z-camera.position.z,d=Math.hypot(dx,dz);
  const yaw=camera.rotation.y,rx=Math.cos(yaw)*dx-Math.sin(yaw)*dz;
  snd(type,1/(1+d/9),d>.5?rx/d:0,pitch);
}

/* ---------- fighters ---------- */
const TEAMCOL=['#3d7fe0','#d0442a'];
const DIFF=[{react:.65,spread:.075,dmg:13,turn:3.5,pause:1.6},{react:.42,spread:.05,dmg:17,turn:5.5,pause:1},{react:.26,spread:.032,dmg:21,turn:8.5,pause:.7}];
const NAMES=[['Sólyom','Medve','Kos','Darázs','Kobold'],['Kobra','Vasbak','Hiéna','Bivaly','Róka']];
const WEAPONS=[
  {name:'K-17 karabély',snd:'rifle',auto:true,cd:.095,dmg:28,head:1.6,mag:30,res:180,reload:2,hip:.032,ads:.0035,kick:.011,pellets:1,fall:[25,60,.7]},
  {name:'Vadász 12 sörétes',snd:'shotgun',auto:false,cd:.85,dmg:17,head:1.25,mag:6,res:36,reload:2.5,hip:.075,ads:.055,kick:.05,pellets:9,fall:[8,24,.3]},
  {name:'P9 pisztoly',snd:'pistol',auto:false,cd:.14,dmg:36,head:1.8,mag:12,res:72,reload:1.3,hip:.024,ads:.006,kick:.02,pellets:1,fall:[15,40,.7]},
];
const G={mode:'menu',paused:false,time:0,left:360,score:[0,0],limit:30,diff:1,fighters:[],player:null,intel:[null,null],uav:[0,0],shake:0,grenades:[]};
let sens=1;try{const s=localStorage.getItem('ostrom.sens');if(s)sens=+s;const d=localStorage.getItem('ostrom.diff');if(d)G.diff=+d;}catch(e){}

const cap=(r,l)=>new THREE.CapsuleGeometry(r,l,4,10);
const geo={thigh:cap(.1,.28),shin:cap(.085,.28),boot:new THREE.BoxGeometry(.15,.11,.28),hips:new THREE.BoxGeometry(.36,.2,.24),
  torso:new THREE.BoxGeometry(.42,.5,.24),vest:new THREE.BoxGeometry(.48,.4,.32),pouch:new THREE.BoxGeometry(.1,.12,.06),pack:new THREE.BoxGeometry(.34,.38,.16),
  neck:new THREE.CylinderGeometry(.06,.07,.12,8),head:new THREE.SphereGeometry(.125,16,12),helm:new THREE.SphereGeometry(.158,16,10,0,Math.PI*2,0,Math.PI/2),
  rim:new THREE.CylinderGeometry(.165,.165,.035,18),goggles:new THREE.BoxGeometry(.2,.055,.05),upper:cap(.068,.2),fore:cap(.06,.2),hand:new THREE.SphereGeometry(.06,8,6),
  gBody:new THREE.BoxGeometry(.07,.1,.42),gBarrel:new THREE.CylinderGeometry(.018,.018,.32,8),gMag:new THREE.BoxGeometry(.05,.16,.08),gStock:new THREE.BoxGeometry(.06,.1,.2),gSight:new THREE.BoxGeometry(.04,.05,.08)};
geo.gBarrel.rotateX(Math.PI/2);
const mats={pants:new THREE.MeshStandardMaterial({color:'#4b4a3d',roughness:.9}),boot:new THREE.MeshStandardMaterial({color:'#2a2622',roughness:.6}),
  skin:new THREE.MeshStandardMaterial({color:'#c4987a',roughness:.7}),helm:new THREE.MeshStandardMaterial({color:'#4b5340',roughness:.55}),
  gear:new THREE.MeshStandardMaterial({color:'#3f3e33',roughness:.85}),glove:new THREE.MeshStandardMaterial({color:'#2b2a27',roughness:.8}),
  lens:new THREE.MeshStandardMaterial({color:'#111',roughness:.05,metalness:.9}),gun:new THREE.MeshStandardMaterial({color:'#25272a',roughness:.4,metalness:.65}),
  team:TEAMCOL.map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.75})),
  shirt:TEAMCOL.map(c=>new THREE.MeshStandardMaterial({color:new THREE.Color(c).multiplyScalar(.55),roughness:.9})),
  flash:glow(9,5.5,2)};
function makeBody(team){
  if(SOLDIER.scene)return makeSoldier(team);
  const g=new THREE.Group();
  const add=(geo_,mat,x,y,z,parent=g)=>{const m=new THREE.Mesh(geo_,mat);m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m;};
  const grp=(x,y,z,parent=g)=>{const o=new THREE.Group();o.position.set(x,y,z);parent.add(o);return o;};
  add(geo.hips,mats.pants,0,.92,0);
  const leg=side=>{const hip=grp(.1*side,.9,0),knee=grp(0,-.42,0,hip);add(geo.thigh,mats.pants,0,-.21,0,hip);add(geo.shin,mats.pants,0,-.2,0,knee);add(geo.boot,mats.boot,0,-.42,-.04,knee);return{hip,knee};};
  const L=leg(-1),R=leg(1);
  const spine=grp(0,.98,0);
  add(geo.torso,mats.shirt[team],0,.27,0,spine);add(geo.vest,mats.team[team],0,.25,0,spine);
  for(const x of[-.13,0,.13])add(geo.pouch,mats.gear,x,.14,-.19,spine);
  add(geo.pack,mats.gear,0,.3,.23,spine);add(geo.neck,mats.skin,0,.57,0,spine);
  add(geo.head,mats.skin,0,.71,0,spine);add(geo.helm,mats.helm,0,.74,0,spine);
  add(geo.rim,mats.team[team],0,.755,0,spine);add(geo.goggles,mats.lens,0,.84,-.115,spine);
  const arm=(side,sx,sz,ex)=>{const sh=grp(.28*side,.48,0,spine),el=grp(0,-.3,0,sh);add(geo.upper,mats.shirt[team],0,-.15,0,sh);add(geo.fore,mats.shirt[team],0,-.13,0,el);add(geo.hand,mats.glove,0,-.27,0,el);
    sh.rotation.set(sx,0,sz);el.rotation.x=ex;return sh;};
  arm(1,.55,-.15,1.2);arm(-1,1.35,.5,.3);
  const gun=grp(.1,.3,-.55,spine),gm=grp(0,0,0,gun);
  add(geo.gBody,mats.gun,0,0,0,gm);add(geo.gBarrel,mats.gun,0,.015,-.36,gm);add(geo.gMag,mats.gun,0,-.11,-.06,gm).rotation.x=.25;
  add(geo.gStock,mats.gun,0,-.01,.3,gm);add(geo.gSight,mats.gun,0,.075,-.02,gm);
  const muzzle=grp(0,.015,-.55,gun);
  const fl=new THREE.Mesh(new THREE.OctahedronGeometry(.1),mats.flash);fl.scale.set(1,1,2);fl.visible=false;muzzle.add(fl);
  g.userData={L,R,spine,gun,gm,muzzle,fl};
  if(ASSETS.ak)fitBotGun(g);
  scene.add(g);return g;
}
function newFighter(name,team,isPlayer){
  const f={name,team,isPlayer,x:0,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,pitch:0,hp:100,alive:false,kills:0,deaths:0,streak:0,respawnT:.5+Math.random(),
    lastHit:-9,firedAt:-9,onGround:true,crouch:false,
    target:null,think:0,react:0,aimT:0,fireCd:0,burst:0,ammo:30,reloadT:0,strafe:1,strafeT:0,path:null,pi:0,repath:0,alertT:0,alertYaw:0,stuckT:0,lx:0,lz:0,walk:0,deadT:0,killer:null};
  if(!isPlayer)f.mesh=makeBody(team);
  return f;
}
function clearFighters(){for(const f of G.fighters)if(f.mesh)scene.remove(f.mesh);G.fighters=[];G.player=null;}
function setupMatch(withPlayer){
  clearFighters();
  G.score=[0,0];G.left=360;G.time=0;G.intel=[null,null];G.uav=[0,0];
  for(const gr of G.grenades)scene.remove(gr.mesh);G.grenades=[];clearDecals();
  for(let t=0;t<2;t++)for(let i=0;i<5;i++){
    if(withPlayer&&t===0&&i===0){const p=newFighter('Te',0,true);G.player=p;G.fighters.push(p);continue;}
    G.fighters.push(newFighter(NAMES[t][i],t,false));
  }
  for(const f of G.fighters){f.respawnT=0;spawn(f);}
  $('feed').innerHTML='';
}
function spawn(f){
  const pts=SPAWNS[f.team];let best=pts[0],bs=-1;
  for(const p of pts){let m=1e9;for(const e of G.fighters)if(e.alive&&e!==f)m=Math.min(m,Math.hypot(e.x-p[0],e.z-p[1])*(e.team===f.team?.35:1));m+=Math.random()*10;if(m>bs){bs=m;best=p;}}
  f.x=best[0]+(Math.random()-.5)*2;f.z=best[1]+(Math.random()-.5)*2;f.y=0;f.vx=f.vy=f.vz=0;
  f.yaw=f.team===0?-Math.PI/2:Math.PI/2;f.pitch=0;f.hp=100;f.alive=true;f.streak=0;f.target=null;f.path=null;f.ammo=30;f.reloadT=0;f.deadT=0;
  if(f.mesh){f.mesh.visible=true;f.mesh.rotation.set(0,f.yaw,0);f.mesh.position.set(f.x,0,f.z);}
  if(f.isPlayer)playerSpawn();
}

/* ---------- shooting ---------- */
const v3=(x,y,z)=>({x,y,z});
function hitFighter(o,d,f,max){
  const h=f.isPlayer&&f.crouch?.55:0;
  // head sphere
  const hx=f.x,hy=f.y+1.58-h,hz=f.z;const ox=o.x-hx,oy=o.y-hy,oz=o.z-hz;
  const bq=ox*d.x+oy*d.y+oz*d.z,c=ox*ox+oy*oy+oz*oz-.05;const disc=bq*bq-c;
  let best=null;
  if(disc>0){const t=-bq-Math.sqrt(disc);if(t>0&&t<max)best={t,head:true};}
  const tb=rayBox(o,d,{x0:f.x-.33,x1:f.x+.33,y0:f.y,y1:f.y+1.38-h,z0:f.z-.33,z1:f.z+.33});
  if(tb<max&&(!best||tb<best.t))best={t:tb,head:false};
  return best;
}
function fireRay(shooter,o,d,w,dmgBase){
  const range=w.pellets>1?60:140;
  const wr=rayWorld(o,d,range);let t=wr.t,victim=null,head=false;
  for(const f of G.fighters){if(!f.alive||f===shooter||f.team===shooter.team)continue;const h=hitFighter(o,d,f,t);if(h){t=h.t;victim=f;head=h.head;}}
  const end=v3(o.x+d.x*t,o.y+d.y*t,o.z+d.z*t);
  if(victim){
    let dmg=dmgBase;const[f0,f1,m]=w.fall||[30,70,.7];
    if(t>f0)dmg*=t>=f1?m:1-(1-m)*(t-f0)/(f1-f0);
    if(head)dmg*=w.head;
    damage(victim,Math.round(dmg),shooter,head,w.name);
    blood(end);
  }else if(wr.hit&&t<range){
    const gnd=wr.hit==='ground',b=wr.hit,n=gnd?v3(0,1,0):boxNormal(b,end);
    spark(end,gnd?'#c8bca8':'#ffd59a');
    puff({x:end.x+n.x*.08,y:end.y+n.y*.08,z:end.z+n.z*.08},gnd||b.kind==='barrier'||b.kind==='wall'?'#b9b0a0':b.kind==='crate'?'#8a6a45':'#9a9288',.22,.7,.35,2.2,.55);
    if(gnd||b.vis&&b.kind!=='barrel')decal(end,n,.13+Math.random()*.04,holeMat);
  }
  return end;
}
function boxNormal(b,p){const e=.03;
  if(Math.abs(p.x-b.x0)<e)return v3(-1,0,0);if(Math.abs(p.x-b.x1)<e)return v3(1,0,0);
  if(Math.abs(p.z-b.z0)<e)return v3(0,0,-1);if(Math.abs(p.z-b.z1)<e)return v3(0,0,1);
  return Math.abs(p.y-b.y1)<e?v3(0,1,0):v3(0,-1,0);}
function cone(d,s){const r=()=>(Math.random()+Math.random()+Math.random()-1.5)/1.5;const x=d.x+r()*s,y=d.y+r()*s,z=d.z+r()*s,l=Math.hypot(x,y,z);return v3(x/l,y/l,z/l);}

function damage(v,dmg,att,head,wname){
  if(!v.alive)return;
  v.hp-=dmg;v.lastHit=G.time;
  if(v.isPlayer){showDmgDir(att);snd('hurt',.6);G.shake=Math.max(G.shake,.15);}
  else{v.alertT=2.5;v.alertYaw=Math.atan2(-(att.x-v.x),-(att.z-v.z));if(!v.target||!v.target.alive)v.think=0;}
  if(att.isPlayer&&att!==v){hitMarker(v.hp<=0);snd(v.hp<=0?'kill':'hit',.7);}
  if(v.hp<=0)kill(v,att,head,wname);
}
function kill(v,att,head,wname){
  v.alive=false;v.deaths++;v.streak=0;v.respawnT=v.isPlayer?3.5:3;v.deadT=0;v.killer=att;
  if(att!==v){
    att.kills++;att.streak++;G.score[att.team]++;
    if(att.streak===3){G.uav[att.team]=G.time+20;msg(att.team===(G.player?G.player.team:0)?'Saját UAV a levegőben':'Ellenséges UAV a levegőben',att.team===0?'var(--blue)':'var(--red)');}
    if(att.isPlayer){pop(head?'Fejlövés  +150':'Kiiktatva  +100');if(att.streak===3)pop('3-as sorozat: UAV');if(att.streak===5)pop('5-ös sorozat');}
  }
  feed(att,v,wname,head);
  if(v.isPlayer){$('death').classList.remove('hide');$('dkill').textContent=att===v?'Saját gránát':'Kiiktatott: '+att.name;}
}

/* ---------- player ---------- */
const keys={};let mouseDown=false,aiming=false,trigger=false;
const P={w:0,ammo:WEAPONS.map(w=>w.mag),res:WEAPONS.map(w=>w.res),cd:0,reloadT:0,switchT:0,bloom:0,nades:2,eye:1.6,adsK:0,kick:0,bob:0,recoilP:0};
function playerSpawn(){P.ammo=WEAPONS.map(w=>w.mag);P.res=WEAPONS.map(w=>w.res);P.reloadT=0;P.switchT=.3;P.nades=2;P.bloom=0;$('death').classList.add('hide');}
function updatePlayer(dt){
  const p=G.player;if(!p)return;
  if(!p.alive){p.respawnT-=dt;$('dtime').textContent='Újraéledés '+Math.max(0,Math.ceil(p.respawnT));if(p.respawnT<=0)spawn(p);return;}
  // regen
  if(G.time-p.lastHit>4&&p.hp<100)p.hp=Math.min(100,p.hp+40*dt);
  p.crouch=!!keys.KeyC;
  let fx=0,fz=0;if(keys.KeyW)fz-=1;if(keys.KeyS)fz+=1;if(keys.KeyA)fx-=1;if(keys.KeyD)fx+=1;
  const moving=fx||fz;
  const sprint=keys.ShiftLeft&&fz<0&&!p.crouch&&!aiming&&P.reloadT<=0;
  const spd=p.crouch?2.6:aiming?3:sprint?7.6:5.2;
  const len=Math.hypot(fx,fz)||1;fx/=len;fz/=len;
  const s=Math.sin(p.yaw),c=Math.cos(p.yaw);
  const wx=(fx*c+fz*s)*spd,wz=(-fx*s+fz*c)*spd;
  const acc=p.onGround?12:2.5;
  p.vx+=(wx-p.vx)*Math.min(1,acc*dt);p.vz+=(wz-p.vz)*Math.min(1,acc*dt);
  if(keys.Space&&p.onGround){p.vy=7.2;p.onGround=false;}
  stepPhysics(p,dt,p.crouch?1.15:1.75);
  P.eye+=((p.crouch?1.05:1.6)-P.eye)*Math.min(1,12*dt);
  P.sprint=sprint;
  // weapon
  const w=WEAPONS[P.w];
  P.cd-=dt;P.switchT-=dt;P.bloom=Math.max(0,P.bloom-dt*(aiming?.25:.12));
  P.adsK+=((aiming&&P.switchT<=0&&!sprint?1:0)-P.adsK)*Math.min(1,14*dt);
  if(P.reloadT>0){P.reloadT-=dt;if(P.reloadT<=0){const need=w.mag-P.ammo[P.w],take=Math.min(need,P.res[P.w]);P.ammo[P.w]+=take;P.res[P.w]-=take;}}
  const wantFire=mouseDown&&(w.auto||trigger);
  if(wantFire&&P.cd<=0&&P.switchT<=0&&P.reloadT<=0&&!sprint){
    trigger=false;
    if(P.ammo[P.w]<=0){snd('click',.6);P.cd=.25;if(P.res[P.w]>0)startReload();}
    else playerShoot(w,moving);
  }
  if(P.ammo[P.w]===0&&P.reloadT<=0&&P.res[P.w]>0&&P.cd<=0)startReload();
  P.bob+=dt*(moving&&p.onGround?(sprint?13:9):0);
  P.kick*=Math.exp(-14*dt);
  const sp=curSpread(moving);
  camera.fov+=((75-20*P.adsK)-camera.fov)*Math.min(1,14*dt);camera.updateProjectionMatrix();
  return sp;
}
function curSpread(moving){const w=WEAPONS[P.w],p=G.player;let s=w.hip+(w.ads-w.hip)*P.adsK;s*=(moving?1.5:1)*(p.onGround?1:2.4)*(p.crouch?.75:1);return s+P.bloom;}
function startReload(){const w=WEAPONS[P.w];if(P.reloadT>0||P.ammo[P.w]>=w.mag||P.res[P.w]<=0)return;P.reloadT=w.reload;snd('reload',.6);}
function playerShoot(w,moving){
  const p=G.player;P.cd=w.cd;P.ammo[P.w]--;p.firedAt=G.time;
  const o=v3(camera.position.x,camera.position.y,camera.position.z);
  const fwd=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
  const s=curSpread(moving);
  const muzzle=new THREE.Vector3(.17*(1-P.adsK),-.12,-.9).applyMatrix4(camera.matrixWorld);
  for(let i=0;i<w.pellets;i++){const d=cone(v3(fwd.x,fwd.y,fwd.z),s);const end=fireRay(p,o,d,w,w.dmg);tracer(muzzle,end,i===0||Math.random()<.4);}
  P.bloom=Math.min(.09,P.bloom+(w.pellets>1?.02:.006)*(1-.6*P.adsK));
  const k=w.kick*(1-.45*P.adsK);p.pitch=Math.min(1.45,p.pitch+k*(.7+Math.random()*.5));p.yaw+=(Math.random()-.5)*k*.7;
  P.kick=1;G.shake=Math.max(G.shake,w.pellets>1?.08:.03);
  flashT=.05;muzzleLight.position.copy(muzzle);
  snd(w.snd,.9);
  G.intel[1-p.team]={x:p.x,z:p.z,t:G.time};
}
function switchWeapon(i){if(i===P.w||i<0||i>2)return;P.w=i;P.switchT=.35;P.reloadT=0;P.cd=0;buildViewModel();}
function throwNade(){
  const p=G.player;if(!p||!p.alive||P.nades<=0)return;P.nades--;
  const fwd=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
  addGrenade(p,camera.position.x+fwd.x*.6,camera.position.y-.1,camera.position.z+fwd.z*.6,fwd.x*17+p.vx,fwd.y*17+4.5,fwd.z*17+p.vz);
}

/* ---------- grenades ---------- */
const nadeGeo=new THREE.SphereGeometry(.09,10,8),nadeMat=new THREE.MeshStandardMaterial({color:'#3b4630',roughness:.6});
function addGrenade(owner,x,y,z,vx,vy,vz){let m;if(ASSETS.gr){m=ASSETS.gr.clone();m.scale.setScalar(.075);}else{m=new THREE.Mesh(nadeGeo,nadeMat);m.castShadow=true;}scene.add(m);G.grenades.push({owner,x,y,z,vx,vy,vz,fuse:2.3,mesh:m});}
function updateGrenades(dt){
  for(let i=G.grenades.length-1;i>=0;i--){
    const g=G.grenades[i];g.fuse-=dt;g.vy-=GRAV*dt;
    const px=g.x,py=g.y,pz=g.z;g.x+=g.vx*dt;g.y+=g.vy*dt;g.z+=g.vz*dt;
    for(const b of boxes){
      if(g.x>b.x0-.09&&g.x<b.x1+.09&&g.y>b.y0-.09&&g.y<b.y1+.09&&g.z>b.z0-.09&&g.z<b.z1+.09){
        if(px<=b.x0-.09||px>=b.x1+.09){g.x=px;g.vx*=-.45;}
        else if(pz<=b.z0-.09||pz>=b.z1+.09){g.z=pz;g.vz*=-.45;}
        else{g.y=py>=b.y1?b.y1+.09:py;g.vy*=-.35;g.vx*=.7;g.vz*=.7;}
      }
    }
    if(g.y<.09){g.y=.09;g.vy*=-.35;g.vx*=.7;g.vz*=.7;if(Math.abs(g.vy)<1)g.vy=0;}
    g.mesh.position.set(g.x,g.y,g.z);const sp=Math.hypot(g.vx,g.vz);g.mesh.rotation.x-=sp*dt*1.5;g.mesh.rotation.y+=sp*dt*.7;
    if(g.fuse<=0){explode(g);scene.remove(g.mesh);G.grenades.splice(i,1);}
  }
}
const boomGeo=new THREE.SphereGeometry(1,20,14);
function explode(g){
  const c=v3(g.x,g.y+.2,g.z);
  for(const f of G.fighters){
    if(!f.alive)continue;if(f.team===g.owner.team&&f!==g.owner)continue;
    const t=v3(f.x,f.y+1,f.z);const d=Math.hypot(t.x-c.x,t.y-c.y,t.z-c.z);
    if(d<7&&los(c,t))damage(f,Math.round(150*(1-d/7)),g.owner,false,'Gránát');
  }
  const fm=new THREE.MeshBasicMaterial({transparent:true,opacity:.9,depthWrite:false});fm.color.setRGB(9,4.2,1.4);const m=new THREE.Mesh(boomGeo,fm);
  m.position.set(c.x,c.y,c.z);scene.add(m);fx.push({m,t:0,dur:.5,kind:'boom'});
  boomLight.position.set(c.x,c.y+1,c.z);boomLight.intensity=60;
  for(let i=0;i<40;i++)emit(c,'#ffcc80',8,.6);for(let i=0;i<25;i++)emit(c,'#5a524a',4,1.2);
  for(let i=0;i<10;i++)puff({x:c.x+(Math.random()-.5)*2,y:c.y+.3+Math.random(),z:c.z+(Math.random()-.5)*2},i<3?'#6b5f55':'#3e3a36',1.2+Math.random(),2.5+Math.random()*1.5,1.1,1.6,.85);
  decal(v3(c.x,groundAt(c.x,c.z,.1,c.y+.3),c.z),v3(0,1,0),3.2,scorchMat);
  sndAt('boom',c.x,c.z);
  const p=G.player;if(p){const d=Math.hypot(p.x-c.x,p.z-c.z);if(d<20)G.shake=Math.max(G.shake,.5*(1-d/20));}
}

/* ---------- bots ---------- */
const angDiff=(a,b)=>{let d=b-a;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return d;};
const turn=(a,b,m)=>{const d=angDiff(a,b);return a+Math.max(-m,Math.min(m,d));};
function acquire(b,D){
  let best=null,bd=1e9;const eye=v3(b.x,b.y+1.55,b.z);
  const uav=G.uav[b.team]>G.time;
  for(const e of G.fighters){
    if(!e.alive||e.team===b.team)continue;
    const dx=e.x-b.x,dz=e.z-b.z,d=Math.hypot(dx,dz);if(d>75)continue;
    const a=Math.abs(angDiff(b.yaw,Math.atan2(-dx,-dz)));
    const noticed=d<9||a<1.05||b.alertT>0||G.time-e.firedAt<.6&&d<35;
    if(!noticed)continue;
    const pen=e.isPlayer&&e.crouch?6:0;
    if(d+pen<bd&&los(eye,v3(e.x,e.y+(e.isPlayer&&e.crouch?.8:1.25),e.z))){bd=d+pen;best=e;}
    if(uav&&!best){G.intel[b.team]={x:e.x,z:e.z,t:G.time};}
  }
  if(best!==b.target){b.target=best;b.react=D.react*(.7+Math.random()*.6);b.aimT=0;}
  if(best)G.intel[b.team]={x:best.x,z:best.z,t:G.time};
}
function chooseGoal(b){
  const I=G.intel[b.team];let gx,gz;
  if(I&&G.time-I.t<9&&Math.random()<.8){gx=I.x+(Math.random()-.5)*6;gz=I.z+(Math.random()-.5)*6;}
  else{
    let k,tries=0;do{k=OPEN[Math.random()*OPEN.length|0];tries++;}while(tries<20&&Math.abs(-45+(k%GX))>30);
    gx=-45+(k%GX)+.5;gz=-35+Math.floor(k/GX)+.5;
    const side=b.team===0?1:-1;if(Math.random()<.5)gx=Math.abs(gx)*side;
  }
  b.path=findPath(b.x,b.z,gx,gz);b.pi=0;
}
function updateBot(b,dt){
  if(!b.alive){
    b.deadT+=dt;const k=Math.min(1,b.deadT/.45);
    if(b.mesh.userData.model){setAnim(b.mesh.userData,'Death');b.mesh.userData.mixer.update(dt);}
    else{b.mesh.rotation.x=-k*1.45;b.mesh.position.y=b.y+Math.sin(k*Math.PI)*.15;}
    if(b.deadT>2.4)b.mesh.visible=false;
    b.respawnT-=dt;if(b.respawnT<=0)spawn(b);return;
  }
  const D=DIFF[G.diff];
  b.think-=dt;b.alertT-=dt;
  if(b.think<=0){b.think=.14+Math.random()*.1;acquire(b,D);}
  if(b.reloadT>0){b.reloadT-=dt;if(b.reloadT<=0)b.ammo=30;}
  const t=b.target&&b.target.alive?b.target:null;
  let mx=0,mz=0,spd=0;
  if(t){
    const dx=t.x-b.x,dz=t.z-b.z,d=Math.hypot(dx,dz)||1;
    b.yaw=turn(b.yaw,Math.atan2(-dx,-dz),D.turn*dt);
    b.strafeT-=dt;if(b.strafeT<=0){b.strafeT=.5+Math.random()*1.1;b.strafe=Math.random()<.2?0:Math.random()<.5?-1:1;}
    const fx=dx/d,fz=dz/d,fwd=d>22?1:d<7?-.7:0;
    mx=fx*fwd-fz*b.strafe;mz=fz*fwd+fx*b.strafe;spd=3.5;
    b.react-=dt;b.aimT+=dt;
    if(b.react<=0)botFire(b,t,d,D,dt,mx||mz);
    b.path=null;
  }else{
    b.target=null;b.repath-=dt;
    if(b.repath<=0||!b.path||b.pi>=b.path.length){b.repath=1.6+Math.random()*1.2;chooseGoal(b);}
    if(b.path&&b.pi<b.path.length){
      const w=b.path[b.pi],dx=w.x-b.x,dz=w.z-b.z,d=Math.hypot(dx,dz);
      if(d<.8)b.pi++;else{mx=dx/d;mz=dz/d;spd=4.4;if(b.alertT<=0)b.yaw=turn(b.yaw,Math.atan2(-dx,-dz),5*dt);}
    }
    if(b.alertT>0)b.yaw=turn(b.yaw,b.alertYaw,7*dt);
  }
  const l=Math.hypot(mx,mz);if(l>0){mx/=l;mz/=l;}
  b.vx+=(mx*spd-b.vx)*Math.min(1,10*dt);b.vz+=(mz*spd-b.vz)*Math.min(1,10*dt);
  stepPhysics(b,dt,1.75);
  // unstick
  b.stuckT+=dt;if(b.stuckT>1){if(spd>0&&Math.hypot(b.x-b.lx,b.z-b.lz)<.4){b.path=null;b.repath=0;b.strafe=-b.strafe;}b.stuckT=0;b.lx=b.x;b.lz=b.z;}
  // animate
  const v=Math.hypot(b.vx,b.vz);b.walk+=dt*v*2.2;
  if(b.mesh.userData.model){
    setAnim(b.mesh.userData,t?(v>2.6?'Run_Shoot':v>.4?'Walk_Shoot':'Idle_Shoot'):(v>2.6?'Run_Gun':v>.4?'Walk':'Idle'));
    b.mesh.userData.mixer.update(dt);
    b.mesh.position.set(b.x,b.y,b.z);b.mesh.rotation.set(0,b.yaw,0);
    const fl=b.mesh.userData.fl;fl.visible=G.time-b.firedAt<.05;fl.rotation.z=Math.random()*3;
    return;
  }
  const u=b.mesh.userData,k=Math.min(1,v/3.5),ph=b.walk;
  u.L.hip.rotation.x=Math.sin(ph)*.6*k;u.R.hip.rotation.x=-Math.sin(ph)*.6*k;
  u.L.knee.rotation.x=-(Math.max(0,Math.sin(ph+1.6)))*1.0*k;u.R.knee.rotation.x=-(Math.max(0,Math.sin(ph+1.6+Math.PI)))*1.0*k;
  u.spine.position.y=.98+Math.abs(Math.sin(ph))*.04*k;u.spine.rotation.y=Math.sin(ph)*.08*k;u.spine.rotation.x=G.time-b.lastHit<.15?.2:0;
  b.mesh.position.set(b.x,b.y,b.z);b.mesh.rotation.set(0,b.yaw,0);
  u.fl.visible=G.time-b.firedAt<.05;u.fl.rotation.z=Math.random()*3;
}
function botFire(b,t,d,D,dt,moving){
  if(b.reloadT>0)return;
  b.fireCd-=dt;if(b.fireCd>0)return;
  const a=Math.abs(angDiff(b.yaw,Math.atan2(-(t.x-b.x),-(t.z-b.z))));if(a>.18)return;
  if(b.burst<=0){b.burst=3+(Math.random()*5|0);b.fireCd=(.25+Math.random()*.5)*D.pause;return;}
  b.burst--;b.fireCd=.11;b.ammo--;if(b.ammo<=0)b.reloadT=2.3;
  const o=v3(b.x,b.y+1.55,b.z);
  const crouch=t.isPlayer&&t.crouch;
  const ty=t.y+(Math.random()<.18?1.58-(crouch?.55:0):1.1-(crouch?.4:0));
  let dir=v3(t.x-o.x,ty-o.y,t.z-o.z);const L=Math.hypot(dir.x,dir.y,dir.z);dir={x:dir.x/L,y:dir.y/L,z:dir.z/L};
  let s=D.spread*(1+Math.max(0,1.3-b.aimT))*(moving?1.25:1);
  if(t.isPlayer){const tv=Math.hypot(t.vx,t.vz);s*=1+tv/14;if(P.sprint)s*=1.15;}
  dir=cone(dir,s);
  const end=fireRay(b,o,dir,WEAPONS[0],D.dmg);
  b.firedAt=G.time;
  const mz=b.mesh.userData.muzzle.getWorldPosition(new THREE.Vector3());
  tracer(mz,end,Math.random()<.5);
  sndAt('rifle',b.x,b.z,.92+Math.random()*.1);
  G.intel[1-b.team]={x:b.x,z:b.z,t:G.time};
}

/* ---------- effects ---------- */
const fx=[];
const tracerPool=[];
for(let i=0;i<60;i++){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));const l=new THREE.Line(g,(()=>{const m=new THREE.LineBasicMaterial({transparent:true,opacity:0,depthWrite:false});m.color.setRGB(7,5,2.4);return m;})());l.frustumCulled=false;scene.add(l);tracerPool.push({l,t:1});}
let tpi=0;
function tracer(a,b,show){if(!show)return;const T=tracerPool[tpi++%tracerPool.length];const p=T.l.geometry.attributes.position.array;
  const k=.15+Math.random()*.2;p[0]=a.x+(b.x-a.x)*k;p[1]=a.y+(b.y-a.y)*k;p[2]=a.z+(b.z-a.z)*k;p[3]=b.x;p[4]=b.y;p[5]=b.z;T.l.geometry.attributes.position.needsUpdate=true;T.t=0;}
const NP=500,pPos=new Float32Array(NP*3),pCol=new Float32Array(NP*3),pVel=new Float32Array(NP*3),pLife=new Float32Array(NP);
const pGeo=new THREE.BufferGeometry();pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));pGeo.setAttribute('color',new THREE.BufferAttribute(pCol,3));
const parts=new THREE.Points(pGeo,new THREE.PointsMaterial({size:.09,vertexColors:true,transparent:true,depthWrite:false}));parts.frustumCulled=false;scene.add(parts);
for(let i=0;i<NP;i++)pPos[i*3+1]=-999;
let ppi=0;const tmpC=new THREE.Color();
// bullet holes and scorch marks: a ring buffer of small planes on the hit surface
const holeMat=new THREE.MeshStandardMaterial({map:holeTex,transparent:true,depthWrite:false,roughness:1,polygonOffset:true,polygonOffsetFactor:-4});
const scorchMat=new THREE.MeshStandardMaterial({map:stainTex,color:'#111',transparent:true,depthWrite:false,roughness:1,polygonOffset:true,polygonOffsetFactor:-4});
const decalGeo=new THREE.PlaneGeometry(1,1),decals=[];let dci=0;
for(let i=0;i<180;i++){const m=new THREE.Mesh(decalGeo,holeMat);m.visible=false;m.receiveShadow=true;scene.add(m);decals.push(m);}
function decal(p,n,size,mat){const m=decals[dci++%decals.length];m.material=mat;m.visible=true;m.scale.set(size,size,1);
  m.position.set(p.x+n.x*.01,p.y+n.y*.01,p.z+n.z*.01);m.lookAt(m.position.x+n.x,m.position.y+n.y,m.position.z+n.z);m.rotateZ(Math.random()*6.28);}
function clearDecals(){for(const m of decals)m.visible=false;}
// dust and smoke sprites
const puffs=[];
for(let i=0;i<90;i++){const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:softTex,transparent:true,depthWrite:false,opacity:0}));sp.visible=false;scene.add(sp);puffs.push({sp,t:1,dur:1,size:1,grow:1,rise:0,a:1});}
let pfi=0;
function puff(p,col,size,dur,rise,grow,a){const P_=puffs[pfi++%puffs.length];P_.sp.position.set(p.x,p.y,p.z);P_.sp.material.color.set(col);P_.sp.material.rotation=Math.random()*6.28;
  Object.assign(P_,{t:0,dur,size,grow,rise,a});P_.sp.visible=true;}
function emit(p,col,spd,life){const i=ppi++%NP;pPos[i*3]=p.x;pPos[i*3+1]=p.y;pPos[i*3+2]=p.z;pVel[i*3]=(Math.random()-.5)*spd;pVel[i*3+1]=Math.random()*spd*.8;pVel[i*3+2]=(Math.random()-.5)*spd;pLife[i]=life*(.5+Math.random()*.5);tmpC.set(col);pCol[i*3]=tmpC.r;pCol[i*3+1]=tmpC.g;pCol[i*3+2]=tmpC.b;}
function spark(p,c){for(let i=0;i<4;i++)emit(p,c,3,.3);for(let k=0;k<2;k++){emit(p,c,5,.15);const i=(ppi-1)%NP;pCol[i*3]=5;pCol[i*3+1]=3.2;pCol[i*3+2]=1.4;}}
function blood(p){for(let i=0;i<7;i++)emit(p,'#9e1b12',2.5,.4);puff(p,'#7a1410',.18,.35,0,2.5,.8);}
function updateFx(dt){
  for(let i=0;i<NP;i++){if(pLife[i]<=0)continue;pLife[i]-=dt;pVel[i*3+1]-=9*dt;pPos[i*3]+=pVel[i*3]*dt;pPos[i*3+1]+=pVel[i*3+1]*dt;pPos[i*3+2]+=pVel[i*3+2]*dt;if(pLife[i]<=0)pPos[i*3+1]=-999;}
  pGeo.attributes.position.needsUpdate=true;pGeo.attributes.color.needsUpdate=true;
  for(const T of tracerPool){if(T.t<1){T.t+=dt/.07;T.l.material.opacity=Math.max(0,.9*(1-T.t));}}
  for(let i=fx.length-1;i>=0;i--){const e=fx[i];e.t+=dt;const k=e.t/e.dur;e.m.scale.setScalar(.5+k*4.5);e.m.material.opacity=.9*(1-k);if(k>=1){scene.remove(e.m);e.m.material.dispose();fx.splice(i,1);}}
  for(const P_ of puffs){if(P_.t>=1)continue;P_.t+=dt/P_.dur;if(P_.t>=1){P_.sp.visible=false;continue;}
    P_.sp.scale.setScalar(P_.size*(1+P_.t*P_.grow));P_.sp.position.y+=P_.rise*dt;P_.sp.material.opacity=P_.a*(1-P_.t)*Math.min(1,P_.t*8);}
  water.material.normalMap.offset.x+=dt*.004;water.material.normalMap.offset.y+=dt*.002;
  boomLight.intensity*=Math.exp(-9*dt);
  flashT-=dt;muzzleLight.intensity=flashT>0?14:0;vmFlash.visible=flashT>0;if(vmFlash.visible)vmFlash.rotation.z=Math.random()*3;
}
const muzzleLight=new THREE.PointLight('#ffc27a',0,9,2);scene.add(muzzleLight);
const boomLight=new THREE.PointLight('#ff9a4a',0,26,2);scene.add(boomLight);
let flashT=0;

/* ---------- view model ---------- */
// Points are read from the model's side view (x = along the barrel, muzzle towards -x; y = up), in model units.
const GUNS=[
  {key:'ak',file:'AK',s:.62,grip:[-.03,.05],front:[-.62,.17],muzzle:[-1.03,.25],sight:[-.25,.33],redDot:true},
  {key:'sg',file:'Shotgun',s:.6,grip:[-.2,-.02],front:[-1.05,-.05],muzzle:[-1.25,.03],sight:[-1.23,.16]},
  {key:'pi',file:'Pistol',s:.3,grip:[0,.08],front:[-.02,.02],muzzle:[-.68,.27],sight:[-.62,.345]},
];
const ASSETS={};
const ENV_MODELS=['Container_Long','Crate','ExplodingBarrel','StreetLight','TrafficCone','Debris_Tires'];
const vm=new THREE.Group();vmScene.add(vm);
const vmMat={metal:new THREE.MeshStandardMaterial({color:'#2a2c2e',roughness:.32,metalness:.85}),dark:new THREE.MeshStandardMaterial({color:'#18191a',roughness:.5,metalness:.7}),
  poly:new THREE.MeshStandardMaterial({color:'#5a5240',roughness:.75}),wood:new THREE.MeshStandardMaterial({color:'#7a4f2c',roughness:.5}),
  glove:new THREE.MeshStandardMaterial({color:'#33322b',roughness:.85}),sleeve:new THREE.MeshStandardMaterial({color:new THREE.Color(TEAMCOL[0]).multiplyScalar(.6),roughness:.9}),
  lens:new THREE.MeshStandardMaterial({color:'#9fc3d6',transparent:true,opacity:.16,roughness:0,metalness:1,depthWrite:false}),dot:glow(14,.7,.35)};
const vmFlash=new THREE.Mesh(new THREE.OctahedronGeometry(.06),glow(9,5.5,2));
function part(g,sz,mat,x,y,z,rx=0){const m=new THREE.Mesh(new THREE.BoxGeometry(...sz),mat);m.position.set(x,y,z);m.rotation.x=rx;g.add(m);return m;}
function tube(g,r,len,mat,x,y,z,open=false){const geo_=new THREE.CylinderGeometry(r,r,len,20,1,open);geo_.rotateX(Math.PI/2);if(open){mat=mat.clone();mat.side=THREE.DoubleSide;}const m=new THREE.Mesh(geo_,mat);m.position.set(x,y,z);g.add(m);return m;}
function limb(g,a,b,r,mat){const d=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),L=d.length();const m=new THREE.Mesh(new THREE.CapsuleGeometry(r,L,4,10),mat);
  m.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());g.add(m);return m;}
function hand(g,p){const m=new THREE.Mesh(new THREE.SphereGeometry(.042,10,8),vmMat.glove);m.scale.set(1,1.15,1.5);m.position.set(...p);g.add(m);}
function buildViewModel(){
  while(vm.children.length)vm.remove(vm.children[0]);
  const g=new THREE.Group();vm.add(g);let grip,front,sightY;
  const spec=GUNS[P.w],model=ASSETS[spec.key];
  if(model){({grip,front,sightY}=placeGun(g,model,spec));}
  else if(P.w===0){ // K-17 carbine with red dot
    part(g,[.06,.065,.34],vmMat.metal,0,0,-.02);part(g,[.055,.06,.2],vmMat.metal,0,-.055,.02);
    part(g,[.072,.072,.28],vmMat.poly,0,0,-.33);for(const z of[-.25,-.32,-.39])part(g,[.074,.012,.04],vmMat.dark,0,-.012,z);
    part(g,[.034,.012,.62],vmMat.dark,0,.04,-.16);tube(g,.012,.14,vmMat.metal,0,.005,-.54);tube(g,.019,.07,vmMat.dark,0,.005,-.63);
    part(g,[.045,.16,.075],vmMat.dark,0,-.15,-.06,.22);part(g,[.042,.11,.055],vmMat.poly,0,-.12,.11,-.35);
    tube(g,.018,.16,vmMat.dark,0,-.01,.2);part(g,[.05,.09,.16],vmMat.poly,0,-.025,.3);part(g,[.052,.11,.02],vmMat.dark,0,-.03,.39);
    part(g,[.035,.02,.06],vmMat.dark,0,.054,-.1);tube(g,.028,.06,vmMat.dark,0,.08,-.1,true);tube(g,.026,.004,vmMat.lens,0,.08,-.1);
    const dot=new THREE.Mesh(new THREE.SphereGeometry(.0024,8,6),vmMat.dot);dot.position.set(0,.08,-.12);g.add(dot);
    sightY=.08;grip=[0,-.13,.1];front=[-.01,-.045,-.36];vmFlash.position.set(0,.005,-.7);
  }else if(P.w===1){ // Vadász 12 pump shotgun
    part(g,[.065,.08,.3],vmMat.metal,0,0,0);tube(g,.02,.52,vmMat.metal,0,.015,-.41);tube(g,.017,.42,vmMat.dark,0,-.03,-.36);
    part(g,[.072,.062,.18],vmMat.wood,0,-.03,-.34);part(g,[.055,.1,.3],vmMat.wood,0,-.04,.28,.08);part(g,[.044,.1,.055],vmMat.wood,0,-.1,.12,-.4);
    const bead=new THREE.Mesh(new THREE.SphereGeometry(.006,8,6),vmMat.metal);bead.position.set(0,.04,-.66);g.add(bead);
    sightY=.043;grip=[0,-.12,.12];front=[0,-.06,-.34];vmFlash.position.set(0,.015,-.7);
  }else{ // P9 pistol
    part(g,[.04,.042,.2],vmMat.metal,0,.02,-.05);part(g,[.038,.03,.18],vmMat.dark,0,-.012,-.04);part(g,[.036,.11,.05],vmMat.dark,0,-.08,.04,-.25);
    part(g,[.03,.012,.01],vmMat.dark,0,.047,.04);part(g,[.006,.012,.01],vmMat.dark,0,.047,-.14);
    sightY=.045;grip=[0,-.07,.05];front=[-.02,-.1,.06];vmFlash.position.set(0,.02,-.17);
  }
  vmFlash.scale.set(P.w===1?1.6:1,P.w===1?1.6:1,2.4);g.add(vmFlash);
  hand(g,grip);hand(g,front);
  limb(g,grip,[.1,-.3,.48],.045,vmMat.sleeve);limb(g,front,P.w===2?[-.12,-.32,.45]:[-.2,-.34,.25],.045,vmMat.sleeve);
  g.userData.sightY=sightY;vm.userData.g=g;
}
buildViewModel();
function updateViewModel(dt){
  const g=vm.userData.g;if(!g)return;
  const p=G.player;const a=P.adsK;
  const sy=g.userData.sightY;
  const hip=[.2,-.2,-.42],ads=[0,-sy,-.3];
  let x=hip[0]+(ads[0]-hip[0])*a,y=hip[1]+(ads[1]-hip[1])*a,z=hip[2]+(ads[2]-hip[2])*a;
  const bobA=(1-a*.85)*(P.sprint?.03:.012);x+=Math.sin(P.bob)*bobA;y+=Math.abs(Math.cos(P.bob))*bobA;
  if(P.sprint){x+=.06;y-=.05;}
  z+=P.kick*.06;
  const sw=Math.max(0,P.switchT)/.35;y-=sw*.35;
  if(P.reloadT>0){const k=P.reloadT/WEAPONS[P.w].reload;y-=Math.sin(k*Math.PI)*.12;}
  vm.position.set(x,y,z);
  vm.rotation.set(P.kick*.12+(P.reloadT>0?Math.sin(P.reloadT/WEAPONS[P.w].reload*Math.PI)*.5:0),P.sprint?.5:0,P.sprint?.25:0);
  vm.visible=!!(p&&p.alive);
}

/* ---------- weapon models (glTF) ---------- */
// model point -> local point of a gun group after the -90° turn (barrel along -z)
const mp=(spec,[mx,my],off)=>[off[0],my*spec.s+off[1],mx*spec.s+off[2]];
function gunClone(spec){const m=ASSETS[spec.key].clone();m.rotation.y=-Math.PI/2;m.scale.setScalar(spec.s);return m;}
function placeGun(g,_model,spec){
  // put the grip where the right hand sits in the view model, everything else follows from the model
  const target=[0,-.13,.1],gp=mp(spec,spec.grip,[0,0,0]),off=[target[0]-gp[0],target[1]-gp[1],target[2]-gp[2]];
  const m=gunClone(spec);m.position.set(...off);g.add(m);
  const sp=mp(spec,spec.sight,off);let sightY=sp[1];
  if(spec.redDot){
    const y=sp[1]+.062;part(g,[.035,.05,.06],vmMat.dark,0,sp[1]+.028,sp[2]); // riser keeps the dot above the front sight posttube(g,.028,.06,vmMat.dark,0,y,sp[2],true);tube(g,.026,.004,vmMat.lens,0,y,sp[2]);
    const dot=new THREE.Mesh(new THREE.SphereGeometry(.0024,8,6),vmMat.dot);dot.position.set(0,y,sp[2]-.02);g.add(dot);sightY=y;
  }
  vmFlash.position.set(...mp(spec,spec.muzzle,off));vmFlash.position.z-=.03;
  return{grip:target,front:mp(spec,spec.front,off),sightY};
}
function fitBotGun(body){
  const u=body.userData,spec={...GUNS[0],s:.55};
  u.gun.remove(u.gm);
  const target=[0,-.05,.13],gp=mp(spec,spec.grip,[0,0,0]),off=[target[0]-gp[0],target[1]-gp[1],target[2]-gp[2]];
  const m=gunClone(spec);m.position.set(...off);m.traverse(o=>{if(o.isMesh)o.castShadow=true;});u.gun.add(m);u.gm=m;
  u.muzzle.position.set(...mp(spec,spec.muzzle,off));
}
function tuneMaterials(root){
  root.traverse(o=>{
    if(!o.isMesh)return;o.castShadow=true;
    const ms=Array.isArray(o.material)?o.material:[o.material];
    for(const m of ms){const n=(m.name||'').toLowerCase();
      if(n.includes('wood')){m.roughness=.55;m.metalness=0;}
      else if(n.includes('grey')||n.includes('black')){m.metalness=.75;m.roughness=n.includes('dark')||n.includes('black')?.45:.32;}
      else{m.roughness=.6;m.metalness=.1;}}
  });
}
function onAssets(models){
  Object.assign(ASSETS,models);
  for(const k in models)if(models[k])tuneMaterials(models[k]);
  if(ASSETS.ak)for(const f of G.fighters)if(f.mesh)fitBotGun(f.mesh);
  buildViewModel();
}
{
  // the single-file build carries the models inline (base64); the repo version loads assets/<dir>/<name>.glb
  const loader=new GLTFLoader(),load=(dir,f)=>new Promise(res=>{
    const key=dir+'/'+f,done=gl=>res(gl),fail=e=>{console.warn('Model not loaded: '+key,e);res(null);},inline=globalThis.OSTROM_INLINE_ASSETS?.[key];
    if(inline){const bin=Uint8Array.from(atob(inline),c=>c.charCodeAt(0));loader.parse(bin.buffer,'',done,fail);}
    else loader.load('assets/'+key+'.glb',done,undefined,fail);
  });
  Promise.all([...GUNS.map(g=>load('weapons',g.file)),load('weapons','Grenade')]).then(([ak,sg,pi,gr])=>onAssets({ak:ak?.scene,sg:sg?.scene,pi:pi?.scene,gr:gr?.scene}));
  load('characters','Character_Soldier').then(onCharacter);
  Promise.all(ENV_MODELS.map(n=>load('environment',n))).then(list=>onEnvironment(Object.fromEntries(ENV_MODELS.map((n,i)=>[n,list[i]?.scene]))));
}

/* ---------- animated soldiers and props (glTF) ---------- */
const OTHER_GUNS=['GrenadeLauncher','Knife_1','Knife_2','Pistol','Revolver','Revolver_Small','RocketLauncher','ShortCannon','Shotgun','Shovel','SMG','Sniper','Sniper_2'];
const SOLDIER={scene:null,clips:[],scale:.82,teamMat:null}; // model is ~2.2 units tall -> 1.8 m
function onCharacter(gl){
  if(!gl)return;
  const sc=gl.scene;
  sc.traverse(o=>{if(OTHER_GUNS.includes(o.name))o.visible=false;});
  tuneMaterials(sc);
  let main=null;sc.traverse(o=>{if(o.isMesh){const ms=Array.isArray(o.material)?o.material:[o.material];for(const m of ms)if(m.name==='Character_Main')main=m;}});
  SOLDIER.teamMat=TEAMCOL.map(c=>{const m=main?main.clone():new THREE.MeshStandardMaterial();m.color.set(c);m.roughness=.75;m.metalness=0;return m;});
  SOLDIER.scene=sc;SOLDIER.clips=gl.animations||[];
  // swap every existing body for the animated one
  for(const f of G.fighters)if(f.mesh){scene.remove(f.mesh);f.mesh=makeSoldier(f.team);f.mesh.position.set(f.x,f.y,f.z);f.mesh.rotation.y=f.yaw;f.mesh.visible=f.alive;if(!f.alive)setAnim(f.mesh.userData,'Death');}
}
function makeSoldier(team){
  const g=new THREE.Group(),m=SkeletonUtils.clone(SOLDIER.scene);
  m.rotation.y=Math.PI;m.scale.setScalar(SOLDIER.scale);g.add(m);
  m.traverse(o=>{
    if(!o.isMesh)return;o.castShadow=true;o.frustumCulled=false;
    if(Array.isArray(o.material))o.material=o.material.map(x=>x.name==='Character_Main'?SOLDIER.teamMat[team]:x);
    else if(o.material.name==='Character_Main')o.material=SOLDIER.teamMat[team];
  });
  const mixer=new THREE.AnimationMixer(m),actions={};
  for(const c of SOLDIER.clips){const a=mixer.clipAction(c);if(c.name==='Death'){a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;}actions[c.name]=a;}
  const ak=m.getObjectByName('AK'),muzzle=new THREE.Object3D();
  if(ak){muzzle.position.set(-1.03,.25,0);ak.add(muzzle);}else{muzzle.position.set(.1,1.3,-.9);g.add(muzzle);}
  const fl=new THREE.Mesh(new THREE.OctahedronGeometry(.1),mats.flash);fl.scale.set(2.9,2.9,5.8);fl.visible=false;muzzle.add(fl);
  const u={model:true,mixer,actions,cur:null,muzzle,fl};g.userData=u;
  setAnim(u,'Idle');scene.add(g);return g;
}
function setAnim(u,name){
  if(u.cur===name||!u.actions[name])return;
  const next=u.actions[name];next.reset();next.setEffectiveWeight(1);next.fadeIn(name==='Death'?.1:.22).play();
  if(u.cur&&u.actions[u.cur])u.actions[u.cur].fadeOut(name==='Death'?.1:.22);
  u.cur=name;
}
function fitTo(model,b,rotate){ // scale a unit model into an arena box
  const box=new THREE.Box3().setFromObject(model),sz=box.getSize(new THREE.Vector3());
  const w=b.x1-b.x0,h=b.y1-b.y0,d=b.z1-b.z0;
  const o=new THREE.Group(),inner=model.clone();o.add(inner);
  if(rotate)inner.rotation.y=Math.PI/2;
  const sx=(rotate?d:w)/sz.x,sz_=(rotate?w:d)/sz.z,sy=h/sz.y;
  inner.scale.set(sx,sy,sz_);inner.position.y=-box.min.y*sy;
  o.position.set((b.x0+b.x1)/2,b.y0,(b.z0+b.z1)/2);
  o.traverse(x=>{if(x.isMesh){x.castShadow=x.receiveShadow=true;}});
  scene.add(o);return o;
}
const tintCache={};
function tint(model,from,color){
  model.traverse(o=>{if(!o.isMesh)return;
    const sw=x=>{if(x.name!==from)return x;const k=x.uuid+color;if(!tintCache[k]){tintCache[k]=x.clone();tintCache[k].color.set(color);}return tintCache[k];};
    o.material=Array.isArray(o.material)?o.material.map(sw):sw(o.material);});
  return model;
}
function onEnvironment(M){
  for(const k in M)if(M[k])tuneMaterials(M[k]);
  for(const e of arenaMeshes){
    const b=e.b;let model=null;
    if(b.kind==='container'&&M.Container_Long)model=tint(M.Container_Long.clone(),'Red',b.color);
    else if(b.kind==='crate'&&M.Crate)model=M.Crate;
    else if(b.kind==='barrel'&&M.ExplodingBarrel)model=tint(M.ExplodingBarrel.clone(),'Red',b.color);
    if(!model)continue;
    fitTo(model,b,b.kind==='container'&&(b.z1-b.z0)>(b.x1-b.x0));
    for(const m of e.meshes)m.visible=false;
  }
  if(M.Container_Long){castInst.visible=barInst.visible=false;}
  if(M.StreetLight){
    M.StreetLight.traverse(o=>{if(o.isMesh&&o.material.name==='Light'){o.material=warmLamp;}});
    for(const p of poles){p.meshes.forEach(m=>m.visible=false);const l=M.StreetLight.clone();l.scale.setScalar(.95);l.position.set(p.x,0,p.z);
      l.rotation.y=Math.atan2(-p.x,-p.z);l.traverse(o=>{if(o.isMesh)o.castShadow=true;});scene.add(l);}
  }
  // small decoration that does not block movement
  const deco=(m,s,x,z,ry)=>{if(!m)return;const o=m.clone();o.scale.setScalar(s);o.position.set(x,0,z);o.rotation.y=ry;o.traverse(q=>{if(q.isMesh)q.castShadow=true;});scene.add(o);};
  for(const[x,z,r]of[[-43.6,33.6,.3],[-12.5,-33.8,1],[-27.8,-17,2],[-13.5,12,.5]]){deco(M.TrafficCone,.26,x,z,r);deco(M.TrafficCone,.26,-x,-z,r);}
  for(const[x,z,r]of[[-43.8,-24,.4],[-10.8,32.6,2.1]]){deco(M.Debris_Tires,.42,x,z,r);deco(M.Debris_Tires,.42,-x,-z,r);}
}

/* ---------- HUD ---------- */
function feed(att,v,wname,head){
  const me=G.player;const cls=f=>f.team===0?'tb':'tr';const nm=f=>f===me?'Te':f.name;
  const d=document.createElement('div');
  d.innerHTML=att===v?`<span class="${cls(v)}"></span><span class="w">${wname}</span><span class="${cls(v)}"></span>`:`<span class="${cls(att)}"></span><span class="w"></span><span class="${cls(v)}"></span>`;
  const s=d.querySelectorAll('span');
  if(att===v){s[0].textContent=nm(v);s[1].textContent='saját gránát';s[2].textContent='';}
  else{s[0].textContent=nm(att);s[1].textContent='['+(wname||'')+(head?', fej':'')+']';s[2].textContent=nm(v);}
  const box=$('feed');box.prepend(d);while(box.children.length>6)box.lastChild.remove();
  setTimeout(()=>{d.style.opacity=0;setTimeout(()=>d.remove(),450);},5000);
}
function pop(t){const d=document.createElement('div');d.textContent=t;$('pops').append(d);setTimeout(()=>d.remove(),1100);}
let msgTimer=0;function msg(t,c){const m=$('msg');m.textContent=t;m.style.color=c||'#fff';m.style.opacity=1;clearTimeout(msgTimer);msgTimer=setTimeout(()=>m.style.opacity=0,2600);}
let hitT=0;function hitMarker(k){const h=$('hit');h.classList.toggle('k',k);hitT=.18;}
function showDmgDir(att){
  const p=G.player;const ang=Math.atan2(-(att.x-p.x),-(att.z-p.z))-p.yaw;
  const d=document.createElement('div');d.style.transform=`rotate(${-ang}rad) translateY(-110px)`;$('dmg').append(d);
  requestAnimationFrame(()=>requestAnimationFrame(()=>d.style.opacity=0));setTimeout(()=>d.remove(),1300);
}
const mmStatic=document.createElement('canvas');mmStatic.width=180;mmStatic.height=140;
{const g=mmStatic.getContext('2d');g.fillStyle='#55605f';g.fillRect(0,0,180,140);g.fillStyle='#2f5865';g.fillRect(0,0,180,0);
  for(const b of boxes){if(!b.vis||b.kind==='wall'&&(b.x1-b.x0>50||b.z1-b.z0>50))continue;g.fillStyle=b.kind==='container'?'#c9c3b5':b.kind==='wall'?'#e9e3d6':'#a39d90';g.fillRect((b.x0+45)*2,(b.z0+35)*2,(b.x1-b.x0)*2,(b.z1-b.z0)*2);}}
function drawMinimap(){
  const g=$('mm').getContext('2d');g.drawImage(mmStatic,0,0);
  const me=G.player;const myTeam=me?me.team:0;const uav=G.uav[myTeam]>G.time;
  for(const f of G.fighters){
    if(!f.alive||f===me)continue;
    const ally=f.team===myTeam;
    if(!ally&&!uav&&G.time-f.firedAt>1.2)continue;
    g.fillStyle=ally?'#6aa8ff':'#ff5a3c';g.beginPath();g.arc((f.x+45)*2,(f.z+35)*2,ally?3:3.5,0,7);g.fill();
  }
  if(me&&me.alive){g.save();g.translate((me.x+45)*2,(me.z+35)*2);g.rotate(-me.yaw);g.fillStyle='#fff';g.beginPath();g.moveTo(0,-6);g.lineTo(4.5,5);g.lineTo(-4.5,5);g.closePath();g.fill();g.restore();}
  if(uav){g.fillStyle='#fff';g.font='600 11px Saira';g.fillText('UAV',6,134);}
}
function updateHud(dt,spread){
  const p=G.player;
  $('sb').textContent=G.score[0];$('sr').textContent=G.score[1];
  const s=Math.max(0,Math.ceil(G.left));$('clock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  drawMinimap();
  if(!p)return;
  const w=WEAPONS[P.w];
  $('an').firstChild.nodeValue=P.ammo[P.w]+' ';$('an').lastChild.textContent='/ '+P.res[P.w];
  $('aw').textContent=P.reloadT>0?'Újratöltés…':w.name;$('ag').textContent='Gránát: '+P.nades;
  $('hpbar').style.width=Math.max(0,p.hp)+'%';$('streak').textContent='Sorozat: '+p.streak;
  $('vig').style.opacity=p.alive?Math.max(0,(70-p.hp)/70):0;
  const gap=4+(spread||0)*700;const show=p.alive&&P.adsK<.6&&!P.sprint;
  $('cross').style.opacity=show?1:0;
  $('c1').style.left=(-gap-10)+'px';$('c2').style.left=gap+'px';$('c3').style.top=(-gap-10)+'px';$('c4').style.top=gap+'px';
  hitT-=dt;$('hit').style.opacity=hitT>0?1:0;
  if(keys.Tab)renderBoard();else $('board').classList.add('hide');
}
function renderBoard(){
  const b=$('board');b.classList.remove('hide');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
  b.innerHTML=[0,1].map(t=>`<div><h3 class="${t?'tr':'tb'}">${t?'Vörös':'Kék'} ${G.score[t]}</h3><table><tr><th>Név</th><th>Ölés</th><th>Halál</th></tr>${
    G.fighters.filter(f=>f.team===t).sort((a,b)=>b.kills-a.kills).map(f=>`<tr class="${f.isPlayer?'me':''}"><td>${esc(f.isPlayer?'Te':f.name)}</td><td>${f.kills}</td><td>${f.deaths}</td></tr>`).join('')}</table></div>`).join('');
}

/* ---------- camera ---------- */
let orbit=0;
function updateCamera(dt){
  const p=G.player;
  if(G.mode!=='play'||!p){
    orbit+=dt*.05;camera.fov=60;camera.updateProjectionMatrix();
    camera.position.set(Math.sin(orbit)*48,26,Math.cos(orbit)*40);camera.lookAt(0,0,0);
  }else if(p.alive){
    const mv=Math.min(1,Math.hypot(p.vx,p.vz)/6)*(p.onGround?1:0)*(1-P.adsK*.8);
    camera.position.set(p.x+Math.cos(p.yaw)*Math.sin(P.bob)*.02*mv,p.y+P.eye+Math.abs(Math.sin(P.bob))*.035*mv,p.z-Math.sin(p.yaw)*Math.sin(P.bob)*.02*mv);
    camera.rotation.set(p.pitch,p.yaw,Math.sin(P.bob)*.006*mv);
  }else{
    const k=p.killer&&p.killer!==p?p.killer:null;
    camera.position.set(p.x,p.y+.5,p.z);
    if(k)camera.lookAt(k.x,k.y+1.4,k.z);
  }
  if(G.shake>0){camera.position.x+=(Math.random()-.5)*G.shake*.4;camera.position.y+=(Math.random()-.5)*G.shake*.4;G.shake=Math.max(0,G.shake-dt*1.5);}
  sky.position.copy(camera.position);
  vmCam.aspect=camera.aspect;vmCam.updateProjectionMatrix();
}

/* ---------- post-processing and quality levels ---------- */
// 2 = high: ambient occlusion + bloom + grade, 1 = medium: bloom + grade, 0 = low: plain render, lower resolution
const QUALITY_NAMES=['Alacsony','Közepes','Magas'];
let quality=2;try{const q=localStorage.getItem('ostrom.quality');if(q!==null)quality=+q;}catch(e){}
const GradeShader={uniforms:{tDiffuse:{value:null},sat:{value:1.12},vig:{value:.38},tint:{value:new THREE.Vector3(1.04,1,.94)}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform sampler2D tDiffuse;uniform float sat,vig;uniform vec3 tint;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);float l=dot(c.rgb,vec3(.2126,.7152,.0722));c.rgb=mix(vec3(l),c.rgb,sat)*tint;vec2 d=vUv-.5;c.rgb*=1.-vig*dot(d,d)*2.2;gl_FragColor=c;}'};
let composer=null;
function buildComposer(){
  if(composer){composer.dispose?.();composer=null;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,quality===0?1:1.75));renderer.setSize(innerWidth,innerHeight);
  sun.shadow.mapSize.set(quality===0?1024:2048,quality===0?1024:2048);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}
  if(quality===0)return;
  try{
    const c=new EffectComposer(renderer);c.setPixelRatio(renderer.getPixelRatio());c.setSize(innerWidth,innerHeight);
    c.addPass(new RenderPass(scene,camera));
    if(quality===2){const ao=new GTAOPass(scene,camera,innerWidth,innerHeight);ao.blendIntensity=.85;try{ao.updateGtaoMaterial({radius:.6,distanceExponent:1.3,thickness:1,scale:1,samples:12});}catch(e){}c.addPass(ao);}
    c.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.45,.55,1.6));
    c.addPass(new ShaderPass(GradeShader));
    c.addPass(new OutputPass());
    composer=c;
  }catch(e){console.warn('Post-processing unavailable, using the plain renderer.',e);composer=null;}
}
buildComposer();
// automatic fallback when the frame rate stays low
const perf={t:0,n:0,wait:4};
function watchPerf(dt){
  if(quality===0)return;
  perf.t+=dt;perf.n++;
  if(perf.t<perf.wait)return;
  const fps=perf.n/perf.t;perf.t=0;perf.n=0;perf.wait=4;
  if(fps<42){quality--;buildComposer();msg('Grafika: '+QUALITY_NAMES[quality]+' (alacsony FPS)','#fff');syncQualityButtons();}
}
function syncQualityButtons(){for(const b of document.querySelectorAll('#qual button'))b.setAttribute('aria-pressed',+b.dataset.q===quality);}

/* ---------- loop ---------- */
let last=performance.now();
function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;
  let spread=0;
  if(!(G.mode==='play'&&G.paused)&&G.mode!=='end'){
    G.time+=dt;
    if(G.mode==='play'){G.left-=dt;spread=updatePlayer(dt)||0;}
    for(const f of G.fighters)if(!f.isPlayer)updateBot(f,dt);
    updateGrenades(dt);updateFx(dt);
    if(G.mode==='play'){updateViewModel(dt);updateHud(dt,spread);
      if(G.score[0]>=G.limit||G.score[1]>=G.limit||G.left<=0)endMatch();}
    else if(G.score[0]>=G.limit||G.score[1]>=G.limit){setupMatch(false);}
  }
  updateCamera(dt);
  if(G.mode==='play'&&!G.paused)watchPerf(dt);
  if(composer)composer.render(dt);else{renderer.clear();renderer.render(scene,camera);}
  if(G.mode==='play'&&G.player&&G.player.alive){renderer.clearDepth();renderer.render(vmScene,vmCam);}
  requestAnimationFrame(frame);
}

/* ---------- flow ---------- */
const canvas=renderer.domElement;
function lock(){try{const r=canvas.requestPointerLock({unadjustedMovement:false});if(r&&r.catch)r.catch(()=>{});}catch(e){}}
let wasLocked=false;
document.addEventListener('pointerlockchange',()=>{
  const l=document.pointerLockElement===canvas;
  if(l){wasLocked=true;G.paused=false;$('pause').classList.add('hide');}
  else if(wasLocked&&G.mode==='play'){G.paused=true;$('pause').classList.remove('hide');mouseDown=false;aiming=false;for(const k in keys)keys[k]=false;}
});
function startMatch(){
  initAudio();if(AC&&AC.state==='suspended')AC.resume();
  setupMatch(true);G.mode='play';G.paused=false;perf.t=0;perf.n=0;perf.wait=5;
  $('menu').classList.add('hide');$('end').classList.add('hide');$('pause').classList.add('hide');$('hud').classList.remove('hide');
  P.w=0;buildViewModel();lock();msg('Első a '+G.limit+' ölésig nyer','#fff');
}
function toMenu(){G.mode='menu';G.paused=false;$('hud').classList.add('hide');$('pause').classList.add('hide');$('end').classList.add('hide');$('menu').classList.remove('hide');$('death').classList.add('hide');setupMatch(false);if(document.pointerLockElement)document.exitPointerLock();wasLocked=false;}
function endMatch(){
  G.mode='end';wasLocked=false;if(document.pointerLockElement)document.exitPointerLock();
  const p=G.player,win=G.score[0]>G.score[1],draw=G.score[0]===G.score[1];
  $('etitle').textContent=draw?'Döntetlen':win?'Győzelem':'Vereség';
  $('esub').textContent=`Kék ${G.score[0]} : ${G.score[1]} Vörös. Te: ${p.kills} ölés, ${p.deaths} halál.`;
  $('end').classList.remove('hide');renderBoard();keys.Tab=false;
}
$('start').onclick=startMatch;$('again').onclick=()=>{$('board').classList.add('hide');startMatch();};
$('tomenu').onclick=()=>{$('board').classList.add('hide');toMenu();};
$('resume').onclick=()=>{lock();G.paused=false;$('pause').classList.add('hide');};
$('quit').onclick=toMenu;
for(const b of $('diff').querySelectorAll('button')){b.setAttribute('aria-pressed',+b.dataset.d===G.diff);
  b.onclick=()=>{G.diff=+b.dataset.d;for(const x of $('diff').querySelectorAll('button'))x.setAttribute('aria-pressed',x===b);try{localStorage.setItem('ostrom.diff',G.diff);}catch(e){}};}
for(const b of document.querySelectorAll('#qual button'))b.onclick=()=>{quality=+b.dataset.q;try{localStorage.setItem('ostrom.quality',quality);}catch(e){}buildComposer();syncQualityButtons();};
syncQualityButtons();
$('sens').value=sens;$('sens').oninput=e=>{sens=+e.target.value;try{localStorage.setItem('ostrom.sens',sens);}catch(e){}};
if(matchMedia('(pointer:coarse)').matches)$('mobile').textContent='Ez a játék egeret és billentyűzetet kér; telefonon csak a bemutató fut.';

canvas.addEventListener('click',()=>{if(G.mode==='play'&&!G.paused&&document.pointerLockElement!==canvas)lock();});
document.addEventListener('mousemove',e=>{
  if(G.mode!=='play'||G.paused||!G.player||!G.player.alive)return;
  if(document.pointerLockElement!==canvas&&!e.buttons)return;
  const k=.0022*sens*(1-.45*P.adsK);
  G.player.yaw-=e.movementX*k;G.player.pitch=Math.max(-1.5,Math.min(1.5,G.player.pitch-e.movementY*k));
});
document.addEventListener('mousedown',e=>{if(G.mode!=='play'||G.paused)return;if(e.button===0){mouseDown=true;trigger=true;}if(e.button===2)aiming=true;});
document.addEventListener('mouseup',e=>{if(e.button===0)mouseDown=false;if(e.button===2)aiming=false;});
document.addEventListener('contextmenu',e=>{if(G.mode==='play')e.preventDefault();});
document.addEventListener('wheel',e=>{if(G.mode==='play'&&!G.paused)switchWeapon((P.w+(e.deltaY>0?1:2))%3);},{passive:true});
document.addEventListener('keydown',e=>{
  if(G.mode!=='play'||G.paused)return;
  if(['Tab','Space'].includes(e.code))e.preventDefault();
  keys[e.code]=true;
  if(e.code==='KeyR')startReload();
  if(e.code==='Digit1')switchWeapon(0);if(e.code==='Digit2')switchWeapon(1);if(e.code==='Digit3')switchWeapon(2);
  if(e.code==='KeyG'&&!e.repeat)throwNade();
});
document.addEventListener('keyup',e=>{keys[e.code]=false;});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;mouseDown=false;});
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);composer?.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();});

setupMatch(false);
requestAnimationFrame(frame);
}
