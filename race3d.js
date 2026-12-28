import * as THREE from "three";
import {RoomEnvironment} from "./vendor/RoomEnvironment.js";

/* 3D race scene for the Race track tab. Everything is drawn in code: no downloaded art. */
const W=14;                      // track width
let renderer=null,scene,camera,envTex,sun,hemi;
let carMe=null,carGhost=null,track=null,trackLen=1,trackPts=[];
let state={color:"#e63946",tier:0,done:0,ex:0,nd:80};
let mode="showroom",active=false,raf=0,last=0,t=0,orbit=0,drive=0,snapRT=null;
let container=null,ro=null;
const wheels=[];
const hex=c=>new THREE.Color(c);

/* ---------- textures ---------- */
function canvasTex(w,h,draw,rep){const c=document.createElement("canvas");c.width=w;c.height=h;draw(c.getContext("2d"),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;if(rep){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep[0],rep[1])}return t}
const noise=(g,w,h,base,amt,n)=>{g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<n;i++){const v=Math.floor(Math.random()*amt);g.fillStyle="rgba("+v+","+v+","+v+",.18)";g.fillRect(Math.random()*w,Math.random()*h,2,2)}};
const asphaltTex=()=>canvasTex(256,256,(g,w,h)=>{noise(g,w,h,"#3a3d45",90,5000);g.fillStyle="#f4f4f4";g.fillRect(6,0,5,h);g.fillRect(w-11,0,5,h);g.fillStyle="rgba(255,255,255,.75)";for(let y=0;y<h;y+=64)g.fillRect(w/2-2,y,4,32)},[1,1]);
const kerbTex=()=>canvasTex(64,128,(g,w,h)=>{for(let i=0;i<4;i++){g.fillStyle=i%2?"#f2f2f2":"#d62828";g.fillRect(0,i*32,w,32)}});
const grassTex=()=>canvasTex(256,256,(g,w,h)=>{noise(g,w,h,"#27682f",120,9000);for(let i=0;i<600;i++){g.fillStyle="rgba(20,70,30,.25)";g.fillRect(Math.random()*w,Math.random()*h,3,3)}},[160,160]);
const skyTex=()=>canvasTex(16,256,(g,w,h)=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,"#2b6cc4");gr.addColorStop(.55,"#8fc4f0");gr.addColorStop(1,"#f4e6c8");g.fillStyle=gr;g.fillRect(0,0,w,h)});

/* ---------- track ---------- */
function buildTrack(){
  const pts=[[-90,0],[-75,-58],[-15,-88],[48,-62],[96,-18],[82,42],[22,62],[-18,26],[-58,66],[-104,44]].map(p=>new THREE.Vector3(p[0],0,p[1]));
  const curve=new THREE.CatmullRomCurve3(pts,true,"centripetal");
  trackLen=curve.getLength();
  const N=700,pos=[],uv=[],idx=[],kpos=[],kuv=[],kidx=[];
  trackPts=[];
  for(let i=0;i<=N;i++){
    const u=i/N,p=curve.getPointAt(u%1),tg=curve.getTangentAt(u%1),n=new THREE.Vector3(-tg.z,0,tg.x);
    trackPts.push(p.clone());
    const a=p.clone().addScaledVector(n,W/2),b=p.clone().addScaledVector(n,-W/2);
    pos.push(a.x,.03,a.z,b.x,.03,b.z);uv.push(0,u*trackLen/14,1,u*trackLen/14);
    [[1,0],[-1,0]].forEach(([s],k)=>{const i0=p.clone().addScaledVector(n,s*W/2),o=p.clone().addScaledVector(n,s*(W/2+1.3));kpos.push(i0.x,.045,i0.z,o.x,.045,o.z);kuv.push(0,u*trackLen/4,1,u*trackLen/4)});
    if(i<N){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3);const q=i*4;kidx.push(q,q+4,q+1,q+1,q+4,q+5,q+2,q+3,q+6,q+3,q+7,q+6)}
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  const at=asphaltTex();at.wrapS=at.wrapT=THREE.RepeatWrapping;
  const road=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:at,roughness:.92,metalness:0,side:THREE.DoubleSide}));road.receiveShadow=true;
  const kg=new THREE.BufferGeometry();kg.setAttribute("position",new THREE.Float32BufferAttribute(kpos,3));kg.setAttribute("uv",new THREE.Float32BufferAttribute(kuv,2));kg.setIndex(kidx);kg.computeVertexNormals();
  const kt=kerbTex();kt.wrapS=kt.wrapT=THREE.RepeatWrapping;
  const kerb=new THREE.Mesh(kg,new THREE.MeshStandardMaterial({map:kt,roughness:.7,side:THREE.DoubleSide}));kerb.receiveShadow=true;
  const grp=new THREE.Group();grp.add(road,kerb);
  const grass=new THREE.Mesh(new THREE.PlaneGeometry(3000,3000),new THREE.MeshStandardMaterial({map:grassTex(),roughness:1}));grass.rotation.x=-Math.PI/2;grass.receiveShadow=true;grp.add(grass);
  // trees
  const near=p=>{for(let i=0;i<trackPts.length;i+=6){const q=trackPts[i];const dx=q.x-p.x,dz=q.z-p.z;if(dx*dx+dz*dz<22*22)return true}return false};
  const cone=new THREE.ConeGeometry(3.2,9,8),trunk=new THREE.CylinderGeometry(.5,.7,3,6);
  const cm=new THREE.MeshStandardMaterial({color:0x1f5f2c,roughness:.9,flatShading:true}),tm=new THREE.MeshStandardMaterial({color:0x5a3b22,roughness:1});
  const trees=new THREE.InstancedMesh(cone,cm,260),trunks=new THREE.InstancedMesh(trunk,tm,260),m4=new THREE.Matrix4();
  let n=0,tries=0,seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  while(n<260&&tries<4000){tries++;const p=new THREE.Vector3((rnd()-.5)*420,0,(rnd()-.5)*340);if(near(p))continue;const s=.7+rnd()*.9;m4.compose(new THREE.Vector3(p.x,4.5*s+1.5*s,p.z),new THREE.Quaternion(),new THREE.Vector3(s,s,s));trees.setMatrixAt(n,m4);m4.compose(new THREE.Vector3(p.x,1.5*s,p.z),new THREE.Quaternion(),new THREE.Vector3(s,s,s));trunks.setMatrixAt(n,m4);n++}
  trees.count=trunks.count=n;trees.castShadow=true;grp.add(trees,trunks);
  // distant hills
  const hm=new THREE.MeshStandardMaterial({color:0x5f7a96,roughness:1,flatShading:true});
  for(let i=0;i<14;i++){const a=i/14*Math.PI*2,h=40+rnd()*70,hl=new THREE.Mesh(new THREE.ConeGeometry(60+rnd()*50,h,6),hm);hl.position.set(Math.cos(a)*520,h/2-4,Math.sin(a)*520);grp.add(hl)}
  // start/finish gantry + grandstand
  const p0=curve.getPointAt(0),t0=curve.getTangentAt(0),ang=Math.atan2(t0.x,t0.z);
  const gantry=new THREE.Group();gantry.position.copy(p0);gantry.rotation.y=ang;
  const poleM=new THREE.MeshStandardMaterial({color:0x222834,metalness:.6,roughness:.4});
  [-1,1].forEach(s=>{const pl=new THREE.Mesh(new THREE.BoxGeometry(.8,9,.8),poleM);pl.position.set(s*(W/2+1.6),4.5,0);pl.castShadow=true;gantry.add(pl)});
  const chk=canvasTex(256,32,(g,w,h)=>{for(let x=0;x<32;x++)for(let y=0;y<4;y++){g.fillStyle=(x+y)%2?"#fff":"#111";g.fillRect(x*8,y*8,8,8)}});
  const beam=new THREE.Mesh(new THREE.BoxGeometry(W+4.4,2.2,1),new THREE.MeshStandardMaterial({map:chk,roughness:.5}));beam.position.y=8.6;beam.castShadow=true;gantry.add(beam);
  grp.add(gantry);
  const crowd=canvasTex(256,64,(g,w,h)=>{g.fillStyle="#9aa0aa";g.fillRect(0,0,w,h);for(let i=0;i<900;i++){g.fillStyle="hsl("+Math.floor(Math.random()*360)+",70%,55%)";g.fillRect(Math.random()*w,Math.random()*h,3,3)}},[6,1]);
  const stand=new THREE.Mesh(new THREE.BoxGeometry(60,8,10),new THREE.MeshStandardMaterial({map:crowd,roughness:.9}));
  const nrm=new THREE.Vector3(-t0.z,0,t0.x);stand.position.copy(p0).addScaledVector(nrm,W/2+14);stand.position.y=4;stand.rotation.y=ang;stand.castShadow=true;stand.receiveShadow=true;grp.add(stand);
  track=grp;track.userData.curve=curve;return grp;
}
const trackAt=(f)=>{const c=track.userData.curve,u=((f%1)+1)%1;const p=c.getPointAt(u),tg=c.getTangentAt(u);return {p,tg,yaw:Math.atan2(tg.x,tg.z)}};

/* ---------- car ---------- */
function bodyMat(color,ghost){return ghost?new THREE.MeshStandardMaterial({color:0x9aa3b5,transparent:true,opacity:.38,roughness:.5,metalness:.2}):new THREE.MeshPhysicalMaterial({color:hex(color),metalness:.4,roughness:.3,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:.9})}
function ext(shape,depth,bevel){const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:4,curveSegments:20});g.translate(0,0,-depth/2);return g}
function decal(txt,col){return canvasTex(128,128,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle="#fff";g.beginPath();g.arc(64,64,56,0,7);g.fill();g.strokeStyle="#14213d";g.lineWidth=6;g.stroke();g.fillStyle="#14213d";g.font="800 76px Arial";g.textAlign="center";g.textBaseline="middle";g.fillText(txt,64,70)})}
function buildCar(color,tier,ghost){
  const car=new THREE.Group(),body=new THREE.Group();car.add(body);
  const M=bodyMat(color,ghost);
  const dark=new THREE.MeshStandardMaterial({color:0x0e1118,roughness:.55,metalness:.3,transparent:!!ghost,opacity:ghost?.38:1});
  const glass=ghost?dark:new THREE.MeshPhysicalMaterial({color:0x0b1626,metalness:.1,roughness:.04,clearcoat:1,envMapIntensity:1.6});
  // lower body
  const s=new THREE.Shape();s.moveTo(-2.15,.28);s.lineTo(2.1,.28);s.quadraticCurveTo(2.32,.3,2.3,.56);s.quadraticCurveTo(2.27,.72,2.0,.78);s.lineTo(1.0,.92);s.lineTo(-1.0,.98);s.lineTo(-2.0,.96);s.quadraticCurveTo(-2.3,.93,-2.3,.62);s.lineTo(-2.22,.36);s.closePath();
  const lower=new THREE.Mesh(ext(s,1.78,.1),M);lower.castShadow=!ghost;lower.receiveShadow=true;body.add(lower);
  // cabin
  const c=new THREE.Shape();c.moveTo(1.05,.9);c.bezierCurveTo(.75,1.12,.5,1.4,.15,1.44);c.lineTo(-.5,1.46);c.bezierCurveTo(-.95,1.44,-1.2,1.12,-1.5,.96);c.closePath();
  const cab=new THREE.Mesh(ext(c,1.4,.07),M);cab.castShadow=!ghost;body.add(cab);
  // windows (side)
  const wnd=(pts)=>{const sh=new THREE.Shape();pts.forEach((p,i)=>i?sh.lineTo(p[0],p[1]):sh.moveTo(p[0],p[1]));sh.closePath();return new THREE.ShapeGeometry(sh)};
  const wf=wnd([[.98,.95],[.62,1.2],[.32,1.37],[.1,1.38],[.1,.95]]),wr=wnd([[-.02,.95],[-.02,1.38],[-.55,1.4],[-.98,1.2],[-1.32,.98],[-1.3,.95]]);
  [1,-1].forEach(sd=>{[wf,wr].forEach(gm=>{const m=new THREE.Mesh(gm,glass);m.position.z=sd*.78;if(sd<0)m.rotation.y=Math.PI;body.add(m)})});
  // windshield and rear glass
  const quad=(a,b,cc,d)=>{const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute([...a,...b,...cc,...d],3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g};
  const ws=new THREE.Mesh(quad([1.07,.93,-.66],[1.07,.93,.66],[.3,1.4,.66],[.3,1.4,-.66]),glass);ws.material=glass.clone?glass.clone():glass;ws.material.side=THREE.DoubleSide;body.add(ws);
  const rg=new THREE.Mesh(quad([-1.52,.99,.66],[-1.52,.99,-.66],[-.7,1.42,-.66],[-.7,1.42,.66]),ws.material);body.add(rg);
  // wheels + arches
  wheels.length=0;
  const tire=new THREE.CylinderGeometry(.38,.38,.32,36),rimG=new THREE.CylinderGeometry(.27,.27,.33,28);
  const tireM=new THREE.MeshStandardMaterial({color:0x0b0c10,roughness:.85,transparent:!!ghost,opacity:ghost?.38:1});
  const rimM=ghost?dark:new THREE.MeshStandardMaterial({color:tier>=5?0xffc933:0xd7dce6,metalness:1,roughness:.22});
  const spokeG=new THREE.BoxGeometry(.5,.05,.34);
  [[1.42,1],[1.42,-1],[-1.36,1],[-1.36,-1]].forEach(([x,sd])=>{
    const w=new THREE.Group();const t=new THREE.Mesh(tire,tireM);t.rotation.x=Math.PI/2;w.add(t);
    const r=new THREE.Mesh(rimG,rimM);r.rotation.x=Math.PI/2;w.add(r);
    for(let k=0;k<5;k++){const sp=new THREE.Mesh(spokeG,dark);sp.rotation.z=k*Math.PI/5;sp.position.z=0;w.add(sp)}
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,.36,12),rimM);cap.rotation.x=Math.PI/2;w.add(cap);
    w.position.set(x,.38,sd*.9);car.add(w);wheels.push(w);
    const well=new THREE.Mesh(new THREE.CircleGeometry(.5,28),new THREE.MeshBasicMaterial({color:0x07080c,transparent:!!ghost,opacity:ghost?.3:1}));well.position.set(x,.4,sd*1.0);if(sd<0)well.rotation.y=Math.PI;body.add(well);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(.5,.045,8,32,Math.PI),dark);arch.position.set(x,.4,sd*1.0);if(sd<0)arch.rotation.y=Math.PI;body.add(arch);
  });
  if(!ghost){
    // lights
    const hl=new THREE.MeshStandardMaterial({color:0xffffff,emissive:0xfff2b0,emissiveIntensity:2.2}),tl=new THREE.MeshStandardMaterial({color:0x550000,emissive:0xff1a1a,emissiveIntensity:2.4});
    [1,-1].forEach(sd=>{const h=new THREE.Mesh(new THREE.BoxGeometry(.12,.1,.42),hl);h.position.set(2.27,.64,sd*.66);h.rotation.y=sd*.12;body.add(h)});
    const tail=new THREE.Mesh(new THREE.BoxGeometry(.06,.1,1.5),tl);tail.position.set(-2.32,.76,0);body.add(tail);
    // grille, splitter, diffuser, mirrors, exhaust
    const gr=new THREE.Mesh(new THREE.BoxGeometry(.06,.2,.9),dark);gr.position.set(2.33,.5,0);body.add(gr);
    const sp=new THREE.Mesh(new THREE.BoxGeometry(.55,.05,1.95),dark);sp.position.set(2.16,.26,0);body.add(sp);
    const df=new THREE.Mesh(new THREE.BoxGeometry(.5,.07,1.4),dark);df.position.set(-2.1,.24,0);body.add(df);
    [1,-1].forEach(sd=>{const m=new THREE.Mesh(new THREE.BoxGeometry(.18,.13,.2),M);m.position.set(.8,1.02,sd*1.0);body.add(m);const ex=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,.2,14),new THREE.MeshStandardMaterial({color:0xb9bfca,metalness:1,roughness:.25}));ex.rotation.z=Math.PI/2;ex.position.set(-2.3,.3,sd*.45);body.add(ex)});
    // door lines + number roundel
    [.35,-.95].forEach(x=>[1,-1].forEach(sd=>{const d=new THREE.Mesh(new THREE.BoxGeometry(.015,.5,.01),dark);d.position.set(x,.62,sd*1.062);body.add(d)}));
    const dt=decal("A");[1,-1].forEach(sd=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(.42,.42),new THREE.MeshBasicMaterial({map:dt,transparent:true}));p.position.set(-.3,.66,sd*1.063);if(sd<0)p.rotation.y=Math.PI;body.add(p)});
    // tiers
    if(tier>=1){const sm=new THREE.MeshStandardMaterial({color:tier>=5?0xffc933:0xffffff,roughness:.3,metalness:tier>=5?.9:0});[1,-1].forEach(sd=>{const st=new THREE.Mesh(new THREE.BoxGeometry(1.7,.07,.012),sm);st.position.set(.03,.48,sd*1.062);body.add(st)})}
    if(tier>=2&&tier<3){const d=new THREE.Mesh(new THREE.BoxGeometry(.4,.04,1.5),dark);d.position.set(-2.18,1.04,0);d.rotation.z=.18;body.add(d)}
    if(tier>=3){
      const wg=new THREE.Mesh(new THREE.BoxGeometry(.6,.05,1.9),dark);wg.position.set(-2.12,1.42,0);wg.rotation.z=.12;body.add(wg);
      [1,-1].forEach(sd=>{const pst=new THREE.Mesh(new THREE.BoxGeometry(.08,.4,.08),dark);pst.position.set(-2.1,1.2,sd*.6);body.add(pst);const ep=new THREE.Mesh(new THREE.BoxGeometry(.7,.28,.04),M);ep.position.set(-2.12,1.42,sd*.96);body.add(ep);
        const fl=new THREE.Mesh(new THREE.ConeGeometry(.12,.8,10),new THREE.MeshBasicMaterial({color:0xff9a1f,transparent:true,opacity:.9}));fl.rotation.z=Math.PI/2;fl.position.set(-2.75,.3,sd*.45);fl.name="flame";body.add(fl)});
    }
    if(tier>=4){
      [1,-1].forEach(sd=>{const sl=new THREE.SpotLight(0xfff2c0,60,40,.5,.6,1.4);sl.position.set(2.2,.7,sd*.66);sl.target.position.set(14,.2,sd*.9);car.add(sl,sl.target)});
      const ug=new THREE.PointLight(0x38e8ff,6,7,2);ug.position.set(0,.12,0);car.add(ug);
      const gl=new THREE.Mesh(new THREE.PlaneGeometry(4.4,1.9),new THREE.MeshBasicMaterial({color:0x38e8ff,transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false}));gl.rotation.x=-Math.PI/2;gl.position.y=.06;car.add(gl);
    }
  }
  car.traverse(o=>{if(o.isMesh&&!ghost){o.castShadow=true}});
  return car;
}

/* ---------- scene ---------- */
function ensure(){
  if(renderer)return true;
  try{
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance"});
  }catch(e){renderer=null;return false}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  scene=new THREE.Scene();scene.background=skyTex();scene.fog=new THREE.Fog(0xd9e6f2,90,520);
  const pm=new THREE.PMREMGenerator(renderer);envTex=pm.fromScene(new RoomEnvironment(renderer),.04).texture;scene.environment=envTex;scene.environmentIntensity=.6;
  hemi=new THREE.HemisphereLight(0xcfe4ff,0x3a5a35,.35);scene.add(hemi);
  sun=new THREE.DirectionalLight(0xfff0d6,2.6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);const sc=sun.shadow.camera;sc.left=sc.bottom=-22;sc.right=sc.top=22;sc.near=1;sc.far=140;sun.shadow.bias=-.0004;sun.shadow.normalBias=.04;scene.add(sun,sun.target);
  scene.add(buildTrack());
  camera=new THREE.PerspectiveCamera(42,16/9,.3,1400);
  renderer.domElement.setAttribute("role","img");renderer.domElement.setAttribute("aria-label","3D view of my race car on the track");
  rebuildCars();
  return true;
}
function rebuildCars(){
  [carMe,carGhost].forEach(c=>{if(c){scene.remove(c);c.traverse(o=>{if(o.geometry)o.geometry.dispose()})}});
  carMe=buildCar(state.color,state.tier,false);carGhost=buildCar(state.color,0,true);
  carGhost.scale.setScalar(1);scene.add(carMe,carGhost);
}
function put(car,f,lateral){const {p,tg,yaw}=trackAt(f);const n=new THREE.Vector3(-tg.z,0,tg.x);car.position.copy(p).addScaledVector(n,lateral||0);car.rotation.y=yaw-Math.PI/2;return {p,tg,yaw}}
function resize(){if(!container||!renderer)return;const w=Math.max(200,container.clientWidth),h=Math.min(520,Math.round(w*(w<520?.9:.5625)));renderer.setSize(w,h,false);renderer.domElement.style.width="100%";renderer.domElement.style.height=h+"px";camera.aspect=w/h;camera.updateProjectionMatrix()}

/* ---------- play mode: drive the car yourself, stop at math gates ---------- */
const play={on:false,p:0,d:0,v:0,steer:0,N:10,next:0,paused:false,finished:false,t:0,cb:null,keys:{},boost:0,shake:0,hudT:0,gates:[],pulse:[]};
const MAXV=34,ACC=15,BRK=28;
let gateGroup=null,burst=null,burstT=0;
function gateLabel(g,txt,col){const c=g.userData.cv,x=c.getContext("2d");x.clearRect(0,0,256,96);x.fillStyle=col;x.beginPath();x.roundRect(4,4,248,88,22);x.fill();x.fillStyle="#fff";x.font="800 58px Arial";x.textAlign="center";x.textBaseline="middle";x.fillText(txt,128,52);g.userData.tex.needsUpdate=true}
function buildGates(N){
  if(gateGroup){scene.remove(gateGroup);gateGroup.traverse(o=>{if(o.geometry)o.geometry.dispose()})}
  gateGroup=new THREE.Group();play.gates=[];
  for(let k=0;k<N;k++){
    const g=new THREE.Group(),{p,tg,yaw}=trackAt((k+1)/N);
    const postM=new THREE.MeshStandardMaterial({color:0xf1f3f8,roughness:.4,metalness:.3});
    [-1,1].forEach(sd=>{const pl=new THREE.Mesh(new THREE.CylinderGeometry(.35,.4,7,14),postM);pl.position.set(sd*(W/2+.9),3.5,0);pl.castShadow=true;g.add(pl)});
    const cv=document.createElement("canvas");cv.width=256;cv.height=96;const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
    const bar=new THREE.Mesh(new THREE.PlaneGeometry(W+1.8,5.2),new THREE.MeshBasicMaterial({map:tex,transparent:true,side:THREE.DoubleSide}));bar.position.set(0,6.4,0);g.add(bar);
    const line=new THREE.Mesh(new THREE.PlaneGeometry(W,.9),new THREE.MeshBasicMaterial({color:0xffd23f,transparent:true,opacity:.75}));line.rotation.x=-Math.PI/2;line.position.set(0,.07,0);g.add(line);
    g.userData={cv,tex,line};g.position.copy(p);g.rotation.y=yaw-Math.PI/2;
    gateLabel(g,k===N-1?"FINISH":"Q"+(k+1),"#e63946");gateGroup.add(g);play.gates.push(g);
  }
  scene.add(gateGroup);
}
function setGate(k,ok){const g=play.gates[k];if(!g)return;gateLabel(g,ok?"\u2713":"\u2717",ok?"#1f9d63":"#6b7280");g.userData.line.material.color.set(ok?0x38d27a:0x9aa3b5)}
function burstAt(pos,col){
  if(!burst){const n=70,geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(n*3),3));burst=new THREE.Points(geo,new THREE.PointsMaterial({size:.55,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending,color:0xffd23f}));burst.userData.vel=new Float32Array(n*3);burst.frustumCulled=false;scene.add(burst)}
  burst.material.color.set(col||0xffd23f);burst.visible=true;burstT=1;
  const pa=burst.geometry.attributes.position,v=burst.userData.vel;
  for(let i=0;i<pa.count;i++){pa.setXYZ(i,pos.x,pos.y+1.5,pos.z);const a=Math.random()*6.283,b=Math.random()*1.2,sp=4+Math.random()*9;v[i*3]=Math.cos(a)*sp;v[i*3+1]=3+Math.random()*8*b;v[i*3+2]=Math.sin(a)*sp}
  pa.needsUpdate=true;
}
function stepBurst(dt){
  if(!burst||!burst.visible)return;burstT-=dt*1.1;if(burstT<=0){burst.visible=false;return}
  const pa=burst.geometry.attributes.position,v=burst.userData.vel;
  for(let i=0;i<pa.count;i++){v[i*3+1]-=16*dt;pa.setXYZ(i,pa.getX(i)+v[i*3]*dt,Math.max(.1,pa.getY(i)+v[i*3+1]*dt),pa.getZ(i)+v[i*3+2]*dt)}
  pa.needsUpdate=true;burst.material.opacity=Math.min(1,burstT*1.4);
}
const KEYS={ArrowUp:1,ArrowDown:1,ArrowLeft:1,ArrowRight:1,KeyW:1,KeyA:1,KeyS:1,KeyD:1};
addEventListener("keydown",e=>{
  if(!play.on)return;
  if(e.code==="Escape"){play.cb&&play.cb({type:"exit"});return}
  if(play.paused||(e.target&&/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)))return;
  if(KEYS[e.code]){play.keys[e.code]=true;e.preventDefault()}
});
addEventListener("keyup",e=>{if(KEYS[e.code])play.keys[e.code]=false});
addEventListener("blur",()=>{play.keys={}});
function stepPlay(dt){
  const k=play.keys,up=k.ArrowUp||k.KeyW,dn=k.ArrowDown||k.KeyS,lf=k.ArrowLeft||k.KeyA,rt=k.ArrowRight||k.KeyD;
  const half=W/2-1.1,off=Math.abs(play.d)>half;
  if(!play.paused&&!play.finished){
    play.t+=dt;
    let vmax=play.boost>0?MAXV*1.3:MAXV;if(off)vmax=Math.min(vmax,9);
    if(up)play.v+=ACC*dt;if(dn)play.v-=BRK*dt;
    play.v-=(up?1.2:6)*dt;
    const pg=(play.next+1)/play.N,distTo=(pg-play.p)*trackLen;
    const braking=distTo<8;   // auto-brake into the gate
    if(braking)play.v-=BRK*1.1*dt;
    if(play.v>vmax)play.v=Math.max(vmax,play.v-30*dt);
    if(play.v<0)play.v=0;
    play.boost=Math.max(0,play.boost-dt);
    play.steer+=((braking&&play.v<6?0:(rt?1:0)-(lf?1:0))-play.steer)*Math.min(1,dt*7);
    play.d+=play.steer*(3.5+play.v*.32)*dt;play.d=Math.max(-(W/2+5),Math.min(W/2+5,play.d));
    play.p+=play.v*dt/trackLen;
    if(braking&&play.v<.6&&distTo<8){play.v=0;play.paused=true;play.steer=0;play.cb&&play.cb({type:"gate",k:play.next})}
    play.hudT-=dt;if(play.hudT<=0){play.hudT=.1;play.cb&&play.cb({type:"hud",kmh:Math.round(play.v*3.6),next:play.next,N:play.N,t:play.t,off})}
  }
  const a=put(carMe,play.p,play.d);carMe.rotation.y-=play.steer*.3*Math.min(1,play.v/10);
  wheels.forEach(w=>w.rotation.z-=play.v*dt/.38);
  play.shake=off&&play.v>3?.12:0;
  const back=a.tg.clone().multiplyScalar(-9.5);
  const cp=a.p.clone().addScaledVector(new THREE.Vector3(-a.tg.z,0,a.tg.x),play.d*.6).add(back).add(new THREE.Vector3(0,3.3+play.shake*Math.random(),0));
  camera.position.lerp(cp,Math.min(1,dt*6));
  const fov=42+Math.min(1,play.v/MAXV)*12+(play.boost>0?5:0);if(Math.abs(camera.fov-fov)>.1){camera.fov+=(fov-camera.fov)*Math.min(1,dt*5);camera.updateProjectionMatrix()}
  camera.lookAt(carMe.position.clone().addScaledVector(a.tg,7).add(new THREE.Vector3(0,1,0)));
  sun.position.copy(a.p).add(new THREE.Vector3(40,70,25));sun.target.position.copy(a.p);
  carGhost.visible=false;stepBurst(dt);
}
function frame(now){
  raf=0;if(!active||!renderer||!container||!container.isConnected||document.hidden){return}
  const dt=Math.min(.05,(now-last)/1000||0);last=now;t+=dt;
  const f=Math.min(1,state.done/state.nd),fx=Math.min(1,state.ex/state.nd),gapF=(state.ex-state.done)/state.nd;
  let lookAt=new THREE.Vector3();
  if(mode==="play"){stepPlay(dt)}
  else if(mode==="drive"){
    carGhost.visible=true;if(camera.fov!==42){camera.fov=42;camera.updateProjectionMatrix()}
    drive+=dt*13/trackLen;const fc=(f+drive)%1;
    const a=put(carMe,fc,-2.2);put(carGhost,fc+Math.max(-.06,Math.min(.06,gapF)),2.4);
    const sp=dt*13/.38;wheels.forEach(w=>w.rotation.z-=sp);
    const back=a.tg.clone().multiplyScalar(-8.5);const cp=a.p.clone().add(back).add(new THREE.Vector3(0,2.8,0));
    camera.position.lerp(cp,.12);lookAt.copy(a.p).addScaledVector(a.tg,6).add(new THREE.Vector3(0,1,0));camera.lookAt(lookAt);
    sun.position.copy(a.p).add(new THREE.Vector3(40,70,25));sun.target.position.copy(a.p);
  }else{
    carGhost.visible=true;if(camera.fov!==42){camera.fov=42;camera.updateProjectionMatrix()}
    orbit+=dt*.35;const a=put(carMe,f,-2.2);put(carGhost,fx,2.4);
    const r=7.4,cp=a.p.clone().add(new THREE.Vector3(Math.cos(orbit)*r,2.1+Math.sin(orbit*.7)*.4,Math.sin(orbit)*r));
    camera.position.lerp(cp,.2);lookAt.copy(a.p).add(new THREE.Vector3(0,.7,0));camera.lookAt(lookAt);
    sun.position.copy(a.p).add(new THREE.Vector3(40,70,25));sun.target.position.copy(a.p);
  }
  carMe.traverse(o=>{if(o.name==="flame"){o.scale.set(1,.8+Math.random()*.6,.8+Math.random()*.6)}});
  renderer.render(scene,camera);
  raf=requestAnimationFrame(frame);
}
function start(){if(active&&!raf&&renderer){last=performance.now();raf=requestAnimationFrame(frame)}}

window.Race3D={
  ok:true,
  mount(el){
    if(!ensure()){window.Race3D.ok=false;return false}
    container=el;if(renderer.domElement.parentNode!==el)el.append(renderer.domElement);
    if(ro)ro.disconnect();ro=new ResizeObserver(resize);ro.observe(el);resize();start();return true;
  },
  set(s){
    const ch=s.color!==state.color||s.tier!==state.tier;Object.assign(state,s);
    if(renderer&&ch)rebuildCars();
  },
  setMode(m){mode=m;if(m==="drive"){drive=0}},
  getMode(){return mode},
  startPlay(N,cb){
    if(!ensure())return false;Object.assign(play,{on:true,p:0,d:0,v:0,steer:0,N:N,next:0,paused:false,finished:false,t:0,cb:cb,keys:{},boost:0,hudT:0});
    buildGates(N);gateGroup.visible=true;mode="play";const a=put(carMe,0,0);camera.position.copy(a.p).addScaledVector(a.tg,-9.5).add(new THREE.Vector3(0,3.3,0));return true;
  },
  resolveGate(ok){
    if(!play.on||!play.paused)return;const k=play.next;setGate(k,ok);
    if(ok){play.boost=3;burstAt(carMe.position,0xffd23f)}else burstAt(carMe.position,0x8892a6);
    play.next++;play.paused=false;
    if(play.next>=play.N){play.finished=true;play.v=0;play.cb&&play.cb({type:"finish",t:play.t})}
  },
  stopPlay(){play.on=false;play.keys={};if(gateGroup)gateGroup.visible=false;if(burst)burst.visible=false;mode="drive";drive=0;carGhost.visible=true},
  isPlaying(){return play.on},
  setActive(a){active=!!a;if(active)start()},
  /* a still picture of the car for small cards: returns a data URL */
  snapshot(color,tier,w,h){
    if(!ensure())return null;w=w||480;h=h||240;
    const sc=new THREE.Scene();sc.environment=envTex;sc.environmentIntensity=1.1;
    const car=buildCar(color,tier,false);car.rotation.y=-Math.PI*.18;sc.add(car);
    const l=new THREE.DirectionalLight(0xffffff,2.2);l.position.set(4,8,6);sc.add(l,new THREE.HemisphereLight(0xffffff,0x445566,.6));
    const cam=new THREE.PerspectiveCamera(30,w/h,.1,60);cam.position.set(2.2,1.6,8.4);cam.lookAt(0,.7,0);
    const rt=new THREE.WebGLRenderTarget(w,h,{samples:4});rt.texture.colorSpace=THREE.SRGBColorSpace;
    const old=renderer.getClearAlpha();renderer.setClearColor(0x000000,0);renderer.setRenderTarget(rt);renderer.clear();renderer.render(sc,cam);renderer.setRenderTarget(null);renderer.setClearColor(0x000000,old);
    const buf=new Uint8Array(w*h*4);renderer.readRenderTargetPixels(rt,0,0,w,h,buf);rt.dispose();
    const cv=document.createElement("canvas");cv.width=w;cv.height=h;const g=cv.getContext("2d"),im=g.createImageData(w,h);
    for(let y=0;y<h;y++)im.data.set(buf.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);
    g.putImageData(im,0,0);car.traverse(o=>{if(o.geometry)o.geometry.dispose()});
    return cv.toDataURL("image/png");
  }
};
window.dispatchEvent(new Event("race3d-ready"));
