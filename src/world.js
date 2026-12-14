// Pure game logic: map layout, collision, ray casts and A* navigation.
// No rendering or DOM code here, so it runs (and is tested) in Node too.
const GRAV=22;
const boxes=[];
function B(cx,cz,w,d,h,kind,color,y0=0,vis=true){boxes.push({x0:cx-w/2,x1:cx+w/2,z0:cz-d/2,z1:cz+d/2,y0,y1:y0+h,kind,color,vis});}
const west=[];
function W(cx,cz,w,d,h,kind,color,y0=0){west.push([cx,cz,w,d,h,kind,color,y0]);}
function CT(cx,cz,rot,color,stack=0){W(cx,cz,rot?2.5:6.1,rot?6.1:2.5,2.6,'container',color,stack*2.6);}
const RUST='#a3412c',TEAL='#2c6b70',OCH='#c08a2a',BLU='#2d5786',GRY='#8d8b86';
// boundary
B(0,-35.5,92,1,8,'inv',null,0,false);
B(0,35.5,92,1,4.5,'wall','#8f8a80');
B(-45.5,0,1,72,4.5,'wall','#8f8a80');
B(45.5,0,1,72,4.5,'wall','#8f8a80');
// central warehouse
const WC='#a89c8a';
for(const s of[-1,1]){B(-6,8*s,8,.6,5.5,'wall',WC);B(6,8*s,8,.6,5.5,'wall',WC);B(10*s,-5,.6,6,5.5,'wall',WC);B(10*s,5,.6,6,5.5,'wall',WC);}
B(0,0,6,1,2.4,'shelf','#6d6a63');
// west half (mirrored to east through the centre)
CT(-30,-25,0,RUST);CT(-30,-25,0,TEAL,1);CT(-30,-22.5,0,OCH);
CT(-21,-27,1,BLU);
CT(-33,-11,1,RUST);CT(-33,-11,1,OCH,1);
CT(-24,-14,0,TEAL);W(-20.3,-14,1.2,1.2,1.2,'crate');
CT(-23,-8,0,RUST);
CT(-18,1,1,TEAL);
CT(-30,6,0,OCH);CT(-30,8.5,0,BLU);CT(-30,8.5,0,RUST,1);W(-25.8,6,1.2,1.2,1.2,'crate');
CT(-21,17,1,RUST);
CT(-33,21,0,TEAL);CT(-26,27,0,OCH);
W(-6,-18,.6,4,1.1,'barrier');W(0,-22,5,.6,1.1,'barrier');
W(-8,-28,1.2,1.2,1.2,'crate');W(-8,-28,1,1,1,'crate','',1.2);
W(-14,-20,1.2,1.2,1.2,'crate');W(-14,-18.8,1.2,1.2,1.2,'crate');
W(-3,-13,2.4,1.2,1,'crate');
W(-5,-4,1.4,1.4,1.4,'crate');W(-6.4,-4,1.4,1.4,1.4,'crate');W(-6.4,-4,1.2,1.2,1.2,'crate','',1.4);
W(-12,26,.6,5,1.1,'barrier');W(-38,-2,1.2,1.2,1.2,'crate');
// oil drums and pallets
const DRUM_R='#b03a26',DRUM_B='#2d5786',DRUM_Y='#c08a2a';
W(-36.5,-30.5,.7,.7,.95,'barrel',DRUM_R);W(-35.6,-30.9,.7,.7,.95,'barrel',DRUM_B);W(-36.1,-29.7,.7,.7,.95,'barrel',DRUM_Y);
W(-15,9,.7,.7,.95,'barrel',DRUM_R);W(-14.2,9.6,.7,.7,.95,'barrel',DRUM_Y);
W(-10,-31,1.2,1,.14,'pallet');W(-22,23,1.2,1,.14,'pallet');W(-16,-6,1.2,1,.14,'pallet');
const MIRCOL={[RUST]:TEAL,[TEAL]:RUST,[OCH]:BLU,[BLU]:OCH};
for(const[cx,cz,w,d,h,k,c,y0]of west){B(cx,cz,w,d,h,k,c,y0);B(-cx,-cz,w,d,h,k,MIRCOL[c]||c,y0);}
const SPAWNS=[[[-41,-30],[-41,-20],[-41,-8],[-41,5],[-41,16],[-41,29],[-38,10],[-37,-17]],[]];
SPAWNS[1]=SPAWNS[0].map(([x,z])=>[-x,-z]);

function pushOut(f,r,h){
  for(let it=0;it<2;it++)for(const b of boxes){
    if(b.y1<=f.y+.45||b.y0>=f.y+h)continue;
    const cx=Math.max(b.x0,Math.min(f.x,b.x1)),cz=Math.max(b.z0,Math.min(f.z,b.z1));
    let dx=f.x-cx,dz=f.z-cz;const d2=dx*dx+dz*dz;
    if(d2>=r*r)continue;
    if(d2>1e-8){const d=Math.sqrt(d2);f.x+=dx/d*(r-d);f.z+=dz/d*(r-d);}
    else{const a=f.x-b.x0,bb=b.x1-f.x,c=f.z-b.z0,e=b.z1-f.z,m=Math.min(a,bb,c,e);
      if(m===a)f.x=b.x0-r;else if(m===bb)f.x=b.x1+r;else if(m===c)f.z=b.z0-r;else f.z=b.z1+r;}
  }
  f.x=Math.max(-44.6,Math.min(44.6,f.x));f.z=Math.max(-34.6,Math.min(34.6,f.z));
}
function groundAt(x,z,r,y){
  let g=0;
  for(const b of boxes){
    if(b.y1>y+.5)continue;
    const cx=Math.max(b.x0,Math.min(x,b.x1)),cz=Math.max(b.z0,Math.min(z,b.z1));
    if((x-cx)**2+(z-cz)**2<r*r*.6&&b.y1>g)g=b.y1;
  }
  return g;
}
function stepPhysics(f,dt,h){
  f.vy-=GRAV*dt;
  f.x+=f.vx*dt;f.z+=f.vz*dt;
  pushOut(f,.4,h);
  f.y+=f.vy*dt;
  const g=groundAt(f.x,f.z,.4,f.y);
  if(f.y<=g){f.y=g;f.vy=0;f.onGround=true;}else f.onGround=f.y-g<.03;
}
// ray against axis aligned boxes, returns distance or Infinity
function rayBox(o,d,b){
  let t0=0,t1=Infinity;
  for(const[a,lo,hi]of[['x',b.x0,b.x1],['y',b.y0,b.y1],['z',b.z0,b.z1]]){
    const oa=o[a],da=d[a];
    if(Math.abs(da)<1e-9){if(oa<lo||oa>hi)return Infinity;continue;}
    let ta=(lo-oa)/da,tb=(hi-oa)/da;if(ta>tb){const s=ta;ta=tb;tb=s;}
    if(ta>t0)t0=ta;if(tb<t1)t1=tb;if(t0>t1)return Infinity;
  }
  return t0;
}
function rayWorld(o,d,max){
  let t=max,hit=null;
  if(d.y<-1e-6){const tg=-o.y/d.y;if(tg<t){t=tg;hit='ground';}}
  for(const b of boxes){const tb=rayBox(o,d,b);if(tb<t){t=tb;hit=b;}}
  return{t,hit};
}
function los(a,b){
  const d={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z};const L=Math.hypot(d.x,d.y,d.z);
  d.x/=L;d.y/=L;d.z/=L;
  for(const bx of boxes)if(rayBox(a,d,bx)<L-.05)return false;
  return true;
}
// navigation grid
const GX=90,GZ=70,blocked=new Uint8Array(GX*GZ);
const cellOf=(x,z)=>{const i=Math.floor(x+45),j=Math.floor(z+35);return i<0||j<0||i>=GX||j>=GZ?-1:j*GX+i;};
const cx_=i=>-45+(i%GX)+.5,cz_=i=>-35+Math.floor(i/GX)+.5;
function buildGrid(){
  for(let k=0;k<GX*GZ;k++){
    const x=cx_(k),z=cz_(k);
    for(const b of boxes){
      if(b.y1<=.45||b.y0>=1.7)continue;
      const dx=Math.max(b.x0-x,0,x-b.x1),dz=Math.max(b.z0-z,0,z-b.z1);
      if(dx*dx+dz*dz<.55*.55){blocked[k]=1;break;}
    }
  }
}
buildGrid();
const gScore=new Float32Array(GX*GZ),par=new Int32Array(GX*GZ),stamp=new Uint32Array(GX*GZ),closed=new Uint32Array(GX*GZ);let st=0;
function nearestFree(k){
  if(k>=0&&!blocked[k])return k;
  if(k<0)return -1;
  const i=k%GX,j=Math.floor(k/GX);
  for(let r=1;r<5;r++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){const ii=i+a,jj=j+b;if(ii<0||jj<0||ii>=GX||jj>=GZ)continue;const q=jj*GX+ii;if(!blocked[q])return q;}
  return -1;
}
function walkable(ax,az,bx,bz){
  const L=Math.hypot(bx-ax,bz-az),n=Math.ceil(L/.4);
  for(let s=1;s<=n;s++){const k=cellOf(ax+(bx-ax)*s/n,az+(bz-az)*s/n);if(k<0||blocked[k])return false;}
  return true;
}
function findPath(sx,sz,tx,tz){
  const s=nearestFree(cellOf(sx,sz)),g=nearestFree(cellOf(tx,tz));
  if(s<0||g<0)return null;
  st++;const heap=[],f=new Map();
  const h=k=>{const dx=Math.abs(cx_(k)-cx_(g)),dz=Math.abs(cz_(k)-cz_(g));return Math.max(dx,dz)+.414*Math.min(dx,dz);};
  const push=(k,fv)=>{heap.push([fv,k]);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
  const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
  gScore[s]=0;stamp[s]=st;par[s]=-1;push(s,h(s));
  let found=false,it=0;
  while(heap.length&&it++<8000){
    const[,k]=pop();if(closed[k]===st)continue;closed[k]=st;
    if(k===g){found=true;break;}
    const i=k%GX,j=Math.floor(k/GX);
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      if(!a&&!b)continue;const ii=i+a,jj=j+b;if(ii<0||jj<0||ii>=GX||jj>=GZ)continue;
      const q=jj*GX+ii;if(blocked[q]||closed[q]===st)continue;
      if(a&&b&&(blocked[j*GX+ii]||blocked[jj*GX+i]))continue;
      const ng=gScore[k]+(a&&b?1.414:1);
      if(stamp[q]!==st||ng<gScore[q]){stamp[q]=st;gScore[q]=ng;par[q]=k;push(q,ng+h(q));}
    }
  }
  if(!found)return null;
  const raw=[];for(let k=g;k>=0;k=par[k])raw.push({x:cx_(k),z:cz_(k)});raw.reverse();
  const out=[];let cur={x:sx,z:sz},i=0;
  while(i<raw.length-1){let j=raw.length-1;while(j>i+1&&!walkable(cur.x,cur.z,raw[j].x,raw[j].z))j--;out.push(raw[j]);cur=raw[j];i=j;}
  if(!out.length)out.push(raw[raw.length-1]);
  return out;
}
const OPEN=[];for(let k=0;k<GX*GZ;k++)if(!blocked[k])OPEN.push(k);

export {GRAV,boxes,SPAWNS,pushOut,groundAt,stepPhysics,rayBox,rayWorld,los,GX,GZ,blocked,cellOf,findPath,OPEN,GRY};
