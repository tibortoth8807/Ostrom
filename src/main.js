import * as THREE from 'three';
import {GRAV,boxes,SPAWNS,pushOut,groundAt,stepPhysics,rayBox,rayWorld,los,GX,GZ,blocked,cellOf,findPath,OPEN,GRY} from './world.js';
{

/* ---------- renderer & scene ---------- */
const $=id=>document.getElementById(id);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
renderer.autoClear=false;
renderer.domElement.id='c';
document.body.prepend(renderer.domElement);
$('loading').remove();

const scene=new THREE.Scene();
scene.fog=new THREE.Fog('#c7b598',45,170);
const camera=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.05,500);
camera.rotation.order='YXZ';
const vmScene=new THREE.Scene(),vmCam=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.01,10);

const sky=new THREE.Mesh(new THREE.SphereGeometry(400,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 v;void main(){float h=clamp(v.y,0.,1.);vec3 c=mix(vec3(.95,.72,.48),vec3(.30,.43,.53),pow(h,.55));float s=pow(max(dot(normalize(v),normalize(vec3(-.8,.18,-.45))),0.),60.);c+=vec3(1.,.7,.4)*s*.8;gl_FragColor=vec4(c,1.);}'}));
scene.add(sky);

scene.add(new THREE.HemisphereLight('#c3d3dc','#6a5845',1.25));
const sun=new THREE.DirectionalLight('#ffcf9c',2.4);
sun.position.set(-70,45,-40);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-62,right:62,top:52,bottom:-52,near:1,far:220});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;
scene.add(sun);
vmScene.add(new THREE.HemisphereLight('#dfe8ee','#5a4a3a',1.6));
const vmSun=new THREE.DirectionalLight('#ffd9b0',1.6);vmSun.position.set(-1,2,1);vmScene.add(vmSun);

function canvasTex(w,h,draw,rep){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;if(rep)t.repeat.set(...rep);t.anisotropy=4;return t;}
const concrete=canvasTex(512,512,(g,w,h)=>{g.fillStyle='#9d978c';g.fillRect(0,0,w,h);for(let i=0;i<9000;i++){const v=120+Math.random()*60|0;g.fillStyle=`rgba(${v},${v-4},${v-10},.18)`;g.fillRect(Math.random()*w,Math.random()*h,2,2);}
  g.strokeStyle='rgba(60,55,50,.45)';g.lineWidth=3;g.strokeRect(0,0,w,h);g.beginPath();g.moveTo(w/2,0);g.lineTo(w/2,h);g.stroke();
  for(let i=0;i<6;i++){g.fillStyle='rgba(70,60,50,.08)';g.beginPath();g.arc(Math.random()*w,Math.random()*h,30+Math.random()*60,0,7);g.fill();}},[30,18]);
const ribs=canvasTex(256,128,(g,w,h)=>{g.fillStyle='#fff';g.fillRect(0,0,w,h);for(let x=0;x<w;x+=16){g.fillStyle='rgba(0,0,0,.22)';g.fillRect(x,0,5,h);g.fillStyle='rgba(255,255,255,.5)';g.fillRect(x+7,0,3,h);}
  g.fillStyle='rgba(0,0,0,.25)';g.fillRect(0,0,w,6);g.fillRect(0,h-6,w,6);for(let i=0;i<200;i++){g.fillStyle='rgba(90,50,20,.12)';g.fillRect(Math.random()*w,Math.random()*h,3,6);}});
const planks=canvasTex(128,128,(g,w,h)=>{g.fillStyle='#9a774a';g.fillRect(0,0,w,h);for(let y=0;y<h;y+=32){g.fillStyle='rgba(0,0,0,.25)';g.fillRect(0,y,w,3);}g.strokeStyle='rgba(50,30,10,.5)';g.lineWidth=6;g.strokeRect(3,3,w-6,h-6);g.beginPath();g.moveTo(0,0);g.lineTo(w,h);g.stroke();});
const wallTex=canvasTex(256,256,(g,w,h)=>{g.fillStyle='#bdb3a3';g.fillRect(0,0,w,h);for(let y=0;y<h;y+=32)for(let x=(y/32%2)*32;x<w;x+=64){g.strokeStyle='rgba(60,50,40,.25)';g.strokeRect(x,y,64,32);}for(let i=0;i<3000;i++){g.fillStyle='rgba(0,0,0,.05)';g.fillRect(Math.random()*w,Math.random()*h,2,2);}});

const ground=new THREE.Mesh(new THREE.PlaneGeometry(260,140),new THREE.MeshStandardMaterial({map:concrete,roughness:.95}));
ground.rotation.x=-Math.PI/2;ground.position.z=35;ground.receiveShadow=true;scene.add(ground);
concrete.repeat.set(26,14);
const water=new THREE.Mesh(new THREE.PlaneGeometry(600,300),new THREE.MeshStandardMaterial({color:'#2f5865',roughness:.18,metalness:.2}));
water.rotation.x=-Math.PI/2;water.position.set(0,-1.4,-185);scene.add(water);
const quay=new THREE.Mesh(new THREE.BoxGeometry(260,1.4,.6),new THREE.MeshStandardMaterial({color:'#7c766c',roughness:1}));quay.position.set(0,-.7,-35.3);scene.add(quay);
const bollG=new THREE.CylinderGeometry(.22,.28,.7,10),bollM=new THREE.MeshStandardMaterial({color:'#2d2d2b',roughness:.6});
for(let x=-42;x<=42;x+=7){const b=new THREE.Mesh(bollG,bollM);b.position.set(x,.35,-34.9);b.castShadow=true;scene.add(b);}
// painted lane lines
const lineM=new THREE.MeshBasicMaterial({color:'#d9b53a',fog:true});
for(const z of[-31.5,31.5]){const l=new THREE.Mesh(new THREE.PlaneGeometry(70,.25),lineM);l.rotation.x=-Math.PI/2;l.position.set(0,.01,z);scene.add(l);}
// gantry cranes on the quay (scenery)
const craneM=new THREE.MeshStandardMaterial({color:'#c99a2a',roughness:.7});
function crane(x){const g=new THREE.Group();const leg=new THREE.BoxGeometry(.9,26,.9);
  for(const[dx,dz]of[[-5,-3],[5,-3],[-5,-11],[5,-11]]){const m=new THREE.Mesh(leg,craneM);m.position.set(dx,13,dz);g.add(m);}
  const beam=new THREE.Mesh(new THREE.BoxGeometry(12,1.4,1.4),craneM);beam.position.set(0,26,-3);g.add(beam);
  const beam2=beam.clone();beam2.position.z=-11;g.add(beam2);
  const boom=new THREE.Mesh(new THREE.BoxGeometry(2,1.6,46),craneM);boom.position.set(0,27.5,-18);g.add(boom);
  const cab=new THREE.Mesh(new THREE.BoxGeometry(2.6,2,2.6),new THREE.MeshStandardMaterial({color:'#e9e3d6'}));cab.position.set(0,25.5,-1);g.add(cab);
  g.position.set(x,-1.4,-40);g.traverse(o=>{o.castShadow=true;});scene.add(g);}
crane(-28);crane(4);crane(34);

const matCache={};
function boxMat(b){
  const key=b.kind+(b.color||'');if(matCache[key])return matCache[key];
  let m;
  if(b.kind==='container')m=new THREE.MeshStandardMaterial({color:b.color,map:ribs,roughness:.75,metalness:.25});
  else if(b.kind==='crate')m=new THREE.MeshStandardMaterial({map:planks,roughness:.9});
  else if(b.kind==='wall')m=new THREE.MeshStandardMaterial({color:b.color,map:wallTex,roughness:.95});
  else if(b.kind==='barrier')m=new THREE.MeshStandardMaterial({color:'#b5afa3',roughness:1});
  else m=new THREE.MeshStandardMaterial({color:b.color||GRY,roughness:.8,metalness:.3});
  return matCache[key]=m;
}
for(const b of boxes){
  if(!b.vis)continue;
  const m=new THREE.Mesh(new THREE.BoxGeometry(b.x1-b.x0,b.y1-b.y0,b.z1-b.z0),boxMat(b));
  m.position.set((b.x0+b.x1)/2,(b.y0+b.y1)/2,(b.z0+b.z1)/2);
  m.castShadow=m.receiveShadow=true;scene.add(m);
  if(b.kind==='container'){ // door bars on the short ends
    const long=b.x1-b.x0>b.z1-b.z0;
    const bar=new THREE.Mesh(new THREE.BoxGeometry(long?.06:2.2,2.3,long?2.2:.06),new THREE.MeshStandardMaterial({color:'#2a2a28'}));
    bar.position.set(long?b.x1+.02:m.position.x,m.position.y,long?m.position.z:b.z1+.02);bar.scale.set(1,1,1);scene.add(bar);
  }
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

const geo={leg:new THREE.BoxGeometry(.19,.82,.22),torso:new THREE.BoxGeometry(.52,.64,.32),head:new THREE.BoxGeometry(.26,.28,.26),helm:new THREE.BoxGeometry(.32,.15,.34),arm:new THREE.BoxGeometry(.13,.56,.14),gun:new THREE.BoxGeometry(.08,.12,.78),pack:new THREE.BoxGeometry(.36,.4,.16)};
const mats={pants:new THREE.MeshStandardMaterial({color:'#4a4b40',roughness:.9}),skin:new THREE.MeshStandardMaterial({color:'#c4987a',roughness:.8}),
  helm:new THREE.MeshStandardMaterial({color:'#4d5540',roughness:.7}),gun:new THREE.MeshStandardMaterial({color:'#222',roughness:.5,metalness:.5}),
  team:TEAMCOL.map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.8})),flash:new THREE.MeshBasicMaterial({color:'#ffd27a'})};
function makeBody(team){
  const g=new THREE.Group();const add=(geo_,mat,x,y,z,parent=g)=>{const m=new THREE.Mesh(geo_,mat);m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m;};
  const hipL=new THREE.Group(),hipR=new THREE.Group();hipL.position.set(-.12,.82,0);hipR.position.set(.12,.82,0);g.add(hipL,hipR);
  add(geo.leg,mats.pants,0,-.41,0,hipL);add(geo.leg,mats.pants,0,-.41,0,hipR);
  add(geo.torso,mats.team[team],0,1.14,0);add(geo.pack,mats.pants,0,1.14,.22);
  add(geo.head,mats.skin,0,1.6,0);add(geo.helm,mats.helm,0,1.75,0);
  const shL=new THREE.Group(),shR=new THREE.Group();shL.position.set(-.33,1.4,0);shR.position.set(.33,1.4,0);g.add(shL,shR);
  add(geo.arm,mats.team[team],0,-.26,0,shL).rotation.x=0;add(geo.arm,mats.team[team],0,-.26,0,shR);
  shL.rotation.set(-1.25,0,.55);shR.rotation.set(-1.35,0,-.1);
  const gun=add(geo.gun,mats.gun,.12,1.28,-.5);
  const fl=new THREE.Mesh(new THREE.OctahedronGeometry(.13),mats.flash);fl.position.set(.12,1.28,-.95);fl.visible=false;g.add(fl);
  g.userData={hipL,hipR,gun,fl};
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
  for(const gr of G.grenades)scene.remove(gr.mesh);G.grenades=[];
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
  const hx=f.x,hy=f.y+1.62-h,hz=f.z;const ox=o.x-hx,oy=o.y-hy,oz=o.z-hz;
  const bq=ox*d.x+oy*d.y+oz*d.z,c=ox*ox+oy*oy+oz*oz-.05;const disc=bq*bq-c;
  let best=null;
  if(disc>0){const t=-bq-Math.sqrt(disc);if(t>0&&t<max)best={t,head:true};}
  const tb=rayBox(o,d,{x0:f.x-.33,x1:f.x+.33,y0:f.y,y1:f.y+1.44-h,z0:f.z-.33,z1:f.z+.33});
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
  }else if(wr.hit&&t<range)spark(end,wr.hit==='ground'?'#c8bca8':'#ffd59a');
  return end;
}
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
function addGrenade(owner,x,y,z,vx,vy,vz){const m=new THREE.Mesh(nadeGeo,nadeMat);m.castShadow=true;scene.add(m);G.grenades.push({owner,x,y,z,vx,vy,vz,fuse:2.3,mesh:m});}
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
    g.mesh.position.set(g.x,g.y,g.z);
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
  const m=new THREE.Mesh(boomGeo,new THREE.MeshBasicMaterial({color:'#ffb35c',transparent:true,opacity:.9,depthWrite:false}));
  m.position.set(c.x,c.y,c.z);scene.add(m);fx.push({m,t:0,dur:.5,kind:'boom'});
  boomLight.position.set(c.x,c.y+1,c.z);boomLight.intensity=60;
  for(let i=0;i<40;i++)emit(c,'#ffcc80',8,.6);for(let i=0;i<25;i++)emit(c,'#5a524a',4,1.2);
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
    b.mesh.rotation.x=-k*1.45;b.mesh.position.y=b.y+Math.sin(k*Math.PI)*.15;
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
  const u=b.mesh.userData;u.hipL.rotation.x=Math.sin(b.walk)*.6*Math.min(1,v/3);u.hipR.rotation.x=-u.hipL.rotation.x;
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
  const ty=t.y+(Math.random()<.18?1.6-(crouch?.55:0):1.15-(crouch?.4:0));
  let dir=v3(t.x-o.x,ty-o.y,t.z-o.z);const L=Math.hypot(dir.x,dir.y,dir.z);dir={x:dir.x/L,y:dir.y/L,z:dir.z/L};
  let s=D.spread*(1+Math.max(0,1.3-b.aimT))*(moving?1.25:1);
  if(t.isPlayer){const tv=Math.hypot(t.vx,t.vz);s*=1+tv/14;if(P.sprint)s*=1.15;}
  dir=cone(dir,s);
  const end=fireRay(b,o,dir,WEAPONS[0],D.dmg);
  b.firedAt=G.time;
  const mz=new THREE.Vector3(.12,1.28,-.95).applyMatrix4(b.mesh.matrixWorld);
  tracer(mz,end,Math.random()<.5);
  sndAt('rifle',b.x,b.z,.92+Math.random()*.1);
  G.intel[1-b.team]={x:b.x,z:b.z,t:G.time};
}

/* ---------- effects ---------- */
const fx=[];
const tracerPool=[];
for(let i=0;i<60;i++){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));const l=new THREE.Line(g,new THREE.LineBasicMaterial({color:'#ffe2a0',transparent:true,opacity:0,depthWrite:false}));l.frustumCulled=false;scene.add(l);tracerPool.push({l,t:1});}
let tpi=0;
function tracer(a,b,show){if(!show)return;const T=tracerPool[tpi++%tracerPool.length];const p=T.l.geometry.attributes.position.array;
  const k=.15+Math.random()*.2;p[0]=a.x+(b.x-a.x)*k;p[1]=a.y+(b.y-a.y)*k;p[2]=a.z+(b.z-a.z)*k;p[3]=b.x;p[4]=b.y;p[5]=b.z;T.l.geometry.attributes.position.needsUpdate=true;T.t=0;}
const NP=500,pPos=new Float32Array(NP*3),pCol=new Float32Array(NP*3),pVel=new Float32Array(NP*3),pLife=new Float32Array(NP);
const pGeo=new THREE.BufferGeometry();pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));pGeo.setAttribute('color',new THREE.BufferAttribute(pCol,3));
const parts=new THREE.Points(pGeo,new THREE.PointsMaterial({size:.09,vertexColors:true,transparent:true,depthWrite:false}));parts.frustumCulled=false;scene.add(parts);
for(let i=0;i<NP;i++)pPos[i*3+1]=-999;
let ppi=0;const tmpC=new THREE.Color();
function emit(p,col,spd,life){const i=ppi++%NP;pPos[i*3]=p.x;pPos[i*3+1]=p.y;pPos[i*3+2]=p.z;pVel[i*3]=(Math.random()-.5)*spd;pVel[i*3+1]=Math.random()*spd*.8;pVel[i*3+2]=(Math.random()-.5)*spd;pLife[i]=life*(.5+Math.random()*.5);tmpC.set(col);pCol[i*3]=tmpC.r;pCol[i*3+1]=tmpC.g;pCol[i*3+2]=tmpC.b;}
function spark(p,c){for(let i=0;i<6;i++)emit(p,c,3,.35);}
function blood(p){for(let i=0;i<7;i++)emit(p,'#9e1b12',2.5,.4);}
function updateFx(dt){
  for(let i=0;i<NP;i++){if(pLife[i]<=0)continue;pLife[i]-=dt;pVel[i*3+1]-=9*dt;pPos[i*3]+=pVel[i*3]*dt;pPos[i*3+1]+=pVel[i*3+1]*dt;pPos[i*3+2]+=pVel[i*3+2]*dt;if(pLife[i]<=0)pPos[i*3+1]=-999;}
  pGeo.attributes.position.needsUpdate=true;pGeo.attributes.color.needsUpdate=true;
  for(const T of tracerPool){if(T.t<1){T.t+=dt/.07;T.l.material.opacity=Math.max(0,.9*(1-T.t));}}
  for(let i=fx.length-1;i>=0;i--){const e=fx[i];e.t+=dt;const k=e.t/e.dur;e.m.scale.setScalar(.5+k*4.5);e.m.material.opacity=.9*(1-k);if(k>=1){scene.remove(e.m);e.m.material.dispose();fx.splice(i,1);}}
  boomLight.intensity*=Math.exp(-9*dt);
  flashT-=dt;muzzleLight.intensity=flashT>0?14:0;vmFlash.visible=flashT>0;if(vmFlash.visible)vmFlash.rotation.z=Math.random()*3;
}
const muzzleLight=new THREE.PointLight('#ffc27a',0,9,2);scene.add(muzzleLight);
const boomLight=new THREE.PointLight('#ff9a4a',0,26,2);scene.add(boomLight);
let flashT=0;

/* ---------- view model ---------- */
const vm=new THREE.Group();vmScene.add(vm);
const vmMat={metal:new THREE.MeshStandardMaterial({color:'#2b2d2f',roughness:.45,metalness:.6}),poly:new THREE.MeshStandardMaterial({color:'#4a4637',roughness:.8}),
  wood:new THREE.MeshStandardMaterial({color:'#7a4f2c',roughness:.7}),glove:new THREE.MeshStandardMaterial({color:'#3a3a30',roughness:.9}),sleeve:new THREE.MeshStandardMaterial({color:TEAMCOL[0],roughness:.9})};
const vmFlash=new THREE.Mesh(new THREE.OctahedronGeometry(.07),new THREE.MeshBasicMaterial({color:'#ffd690'}));vmFlash.scale.set(1,1,2.2);
function part(g,sz,mat,x,y,z,parent){const m=new THREE.Mesh(new THREE.BoxGeometry(...sz),mat);m.position.set(x,y,z);parent.add(m);return m;}
function buildViewModel(){
  while(vm.children.length)vm.remove(vm.children[0]);
  const g=new THREE.Group();vm.add(g);
  if(P.w===0){part(g,[.06,.08,.42],vmMat.metal,0,0,-.1,g);part(g,[.03,.03,.32],vmMat.metal,0,.01,-.46,g);part(g,[.05,.12,.06],vmMat.poly,0,-.09,-.04,g);
    part(g,[.055,.07,.2],vmMat.poly,0,-.01,.2,g);part(g,[.03,.035,.1],vmMat.metal,0,.06,-.06,g);part(g,[.07,.07,.18],vmMat.poly,0,-.01,-.28,g);vmFlash.position.set(0,.01,-.66);}
  else if(P.w===1){part(g,[.07,.09,.36],vmMat.metal,0,0,-.05,g);part(g,[.045,.045,.5],vmMat.metal,0,.015,-.45,g);part(g,[.065,.06,.22],vmMat.wood,0,-.03,-.35,g);part(g,[.06,.09,.26],vmMat.wood,0,-.03,.22,g);vmFlash.position.set(0,.015,-.72);}
  else{part(g,[.045,.06,.2],vmMat.metal,0,0,-.08,g);part(g,[.04,.11,.05],vmMat.poly,0,-.07,-.02,g);vmFlash.position.set(0,0,-.2);}
  vmFlash.scale.setScalar(P.w===1?1.6:1);g.add(vmFlash);
  const hand=part(g,[.07,.07,.1],vmMat.glove,0,-.07,0,g);
  const arm=part(g,[.08,.08,.4],vmMat.sleeve,.02,-.1,.22,g);arm.rotation.x=.3;
  if(P.w!==2){part(g,[.07,.06,.09],vmMat.glove,-.01,-.05,-.3,g);}
  g.userData.sightY=P.w===0?.08:P.w===1?.045:.035;
  vm.userData.g=g;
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
    camera.position.set(p.x,p.y+P.eye,p.z);camera.rotation.set(p.pitch,p.yaw,0);
  }else{
    const k=p.killer&&p.killer!==p?p.killer:null;
    camera.position.set(p.x,p.y+.5,p.z);
    if(k)camera.lookAt(k.x,k.y+1.4,k.z);
  }
  if(G.shake>0){camera.position.x+=(Math.random()-.5)*G.shake*.4;camera.position.y+=(Math.random()-.5)*G.shake*.4;G.shake=Math.max(0,G.shake-dt*1.5);}
  sky.position.copy(camera.position);
  vmCam.aspect=camera.aspect;vmCam.updateProjectionMatrix();
}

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
  renderer.clear();renderer.render(scene,camera);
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
  setupMatch(true);G.mode='play';G.paused=false;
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
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();});

setupMatch(false);
requestAnimationFrame(frame);
}
