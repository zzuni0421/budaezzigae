import * as THREE from "three";

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const COLORS=[0xff765d,0x68a8e8,0x8ccf9a,0xb18be8,0xf1bd59,0x55c5bc,0xe78bb4,0x9aa7b5];
const keyState=new Set();

export function mount3DRace({container,gameType,players,userId,channel,onComplete}){
  if(!container)return ()=>{};
  const isKart=gameType==="kart";
  const roster=players.map((p,i)=>({id:p.id,name:p.name,color:COLORS[i%COLORS.length],progress:0,lane:(i-(players.length-1)/2)*.65,speed:0,jump:0,slide:0,finished:false,finishedAt:null,hitAt:-1}));
  const byId=new Map(roster.map(p=>[p.id,p]));
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(isKart?0xb9d9ec:0xb9d9df);
  scene.fog=new THREE.Fog(isKart?0xb9d9ec:0xb9d9df,45,150);
  const camera=new THREE.PerspectiveCamera(62,1,.1,240);
  camera.position.set(0,9,15);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const hemi=new THREE.HemisphereLight(0xffffff,0x607b70,2.1);scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xfff1d9,2.4);sun.position.set(-12,24,15);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
  const mat=(color,roughness=.8)=>new THREE.MeshStandardMaterial({color,roughness});
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(220,220),mat(isKart?0x75a978:0x7aa77d));ground.rotation.x=-Math.PI/2;ground.position.y=-.16;ground.receiveShadow=true;scene.add(ground);
  const world=new THREE.Group();scene.add(world);
  const meshes=new Map();
  const makeBox=(parent,w,h,d,color,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
  const makeCar=(p)=>{
    const g=new THREE.Group();
    makeBox(g,1.25,.42,2.05,p.color,0,.48,0);
    makeBox(g,.82,.36,.9,0xf8f4e9,0,.86,-.12);
    makeBox(g,.66,.12,.22,0x303b48,0,1.08,-.18);
    makeBox(g,.28,.13,.25,0xfff0b2,-.43,.51,-1.04);makeBox(g,.28,.13,.25,0xfff0b2,.43,.51,-1.04);
    for(const x of [-.69,.69])for(const z of [-.62,.68]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.16,16),mat(0x222832));w.rotation.z=Math.PI/2;w.position.set(x,.27,z);w.castShadow=true;g.add(w);}
    const head=new THREE.Mesh(new THREE.SphereGeometry(.23,16,12),mat(0xffd1ae));head.position.set(0,1.17,.13);g.add(head);
    const visor=makeBox(g,.36,.13,.12,0x394b5d,0,1.18,-.02);
    world.add(g);meshes.set(p.id,g);return g;
  };
  roster.forEach(makeCar);
  const curvePoints=[];
  if(isKart){
    for(let i=0;i<16;i++){const a=i/16*Math.PI*2;curvePoints.push(new THREE.Vector3(Math.cos(a)*29,0,Math.sin(a)*17));}
  }else{
    for(let i=0;i<14;i++){curvePoints.push(new THREE.Vector3((i%2?1:-1)*((i%4===1||i%4===2)?3.2:0),0,-i*8));}
  }
  const curve=new THREE.CatmullRomCurve3(curvePoints,isKart,"catmullrom",.18);
  const trackLength=curve.getLength();
  const ribbon=(width,color,y=.01)=>{const verts=[],idx=[];const seg=240;for(let i=0;i<=seg;i++){const t=i/seg,p=curve.getPointAt(t),tan=curve.getTangentAt(t),side=new THREE.Vector3(-tan.z,0,tan.x).normalize();for(const sign of [-1,1]){const q=p.clone().addScaledVector(side,sign*width/2);verts.push(q.x,y,q.z);}if(i<seg){const n=i*2;idx.push(n,n+1,n+2,n+1,n+3,n+2);}}const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));geo.setIndex(idx);geo.computeVertexNormals();const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:.94}));mesh.receiveShadow=true;world.add(mesh);return mesh;};
  if(isKart){
    ribbon(13,0x4a5057,-.02);ribbon(10.8,0x343a43,.015);
    const edgeMat=mat(0xf4f0e8);
    for(let i=0;i<100;i++){const t=i/100,p=curve.getPointAt(t),tan=curve.getTangentAt(t),side=new THREE.Vector3(-tan.z,0,tan.x).normalize();for(const s of [-1,1]){const b=makeBox(world,.5,.3,.55,i%2?0xf4f0e8:0xe56e58,p.x+side.x*s*6.65,.18,p.z+side.z*s*6.65);b.rotation.y=Math.atan2(tan.x,tan.z);}}
    for(let i=0;i<90;i++){const t=i/90,p=curve.getPointAt(t);if(i%2===0){const dash=makeBox(world,.2,.025,1.4,0xe7e2d8,p.x,.055,p.z);const tan=curve.getTangentAt(t);dash.rotation.y=Math.atan2(tan.x,tan.z);}}
    for(let i=0;i<24;i++){const a=i/24*Math.PI*2,x=Math.cos(a)*42,z=Math.sin(a)*29;const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.22,.35,2,7),mat(0x75513c));trunk.position.set(x,1,z);world.add(trunk);const crown=new THREE.Mesh(new THREE.SphereGeometry(1.45,9,8),mat(i%2?0x3d895d:0x559b66));crown.position.set(x,2.6,z);crown.castShadow=true;world.add(crown);}
  }else{
    ribbon(10,0xb9a27c,-.03);ribbon(7,0xd7c49d,.02);
    for(let i=0;i<12;i++){const t=(i+.5)/12,p=curve.getPointAt(t),tan=curve.getTangentAt(t);const hazard=new THREE.Group();hazard.position.copy(p);hazard.rotation.y=Math.atan2(tan.x,tan.z);world.add(hazard);if(i%3===0){const bar=makeBox(hazard,5,.35,.5,0xe86c5c,0,1.2,0);const post1=makeBox(hazard,.25,2,.3,0x56616a,-2.35,1,0),post2=makeBox(hazard,.25,2,.3,0x56616a,2.35,1,0);}else if(i%3===1){const beam=new THREE.Mesh(new THREE.BoxGeometry(7,.22,.5),mat(0x5c6f87));beam.position.set(0,1.6,0);hazard.add(beam);for(let x=-2.5;x<=2.5;x+=1){const spike=new THREE.Mesh(new THREE.ConeGeometry(.22,.6,6),mat(0xe96e61));spike.position.set(x,1.15,0);hazard.add(spike);}}else{const gap=makeBox(hazard,3,.08,2,0x4b6b8c,0,-.12,0);gap.position.y=-.12;const rail=makeBox(hazard,8,.2,.25,0xe9e1cf,0,.65,-1.2);}}
    for(let i=0;i<26;i++){const t=i/26,p=curve.getPointAt(t);for(const side of [-1,1]){const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.5+Math.random()*.6,0),mat(i%2?0x8a9a7a:0xa6a17d));rock.position.set(p.x+side*(8+Math.random()*4),.1,p.z);rock.castShadow=true;world.add(rock);}}
  }
  // Starting grid and finish arch.
  const start=curve.getPointAt(0),tan0=curve.getTangentAt(0);
  const arch=new THREE.Group();arch.position.copy(start);arch.rotation.y=Math.atan2(tan0.x,tan0.z);world.add(arch);
  makeBox(arch,.45,5,.45,0xf3f0e8,-5,2.5,0);makeBox(arch,.45,5,.45,0xf3f0e8,5,2.5,0);makeBox(arch,10,.55,.55,0xf0784d,0,5,0);
  const sign=makeBox(arch,4,.7,.2,0x263b4c,0,4.2,.35);
  const flags=new THREE.Group();arch.add(flags);
  for(let i=0;i<8;i++)makeBox(flags,1.25,.12,.08,i%2?0x283443:0xffffff,-4.4+i*1.25,3.55,.35);
  const playerLabels=document.createElement("div");playerLabels.className="race3d-labels";container.appendChild(playerLabels);
  playerLabels.innerHTML=roster.map(p=>'<span data-label="'+p.id.replace(/"/g,"")+'">'+p.name.replace(/[&<>"]/g,"")+'</span>').join("");
  const hud=document.createElement("div");hud.className="race3d-hud";hud.innerHTML=isKart?'<span class="race3d-tag">GRAND PRIX</span><b data-main>0 / 3 LAPS</b><small>W 가속 · A/D 방향 · SPACE 드리프트 · SHIFT 부스터</small>':'<span class="race3d-tag">OBSTACLE RUN</span><b data-main>STAGE 1 / 12</b><small>W 이동 · A/D 좌우 · SPACE 점프 · SHIFT 슬라이드</small>';container.appendChild(hud);
  const controls=document.createElement("div");controls.className="race3d-touch";controls.innerHTML='<button data-key="ArrowLeft">◀</button><button data-key="Space" class="touch-jump">JUMP</button><button data-key="Shift" class="touch-special">SPECIAL</button><button data-key="ArrowRight">▶</button><button data-key="ArrowUp" class="touch-go">GO</button>';container.appendChild(controls);controls.querySelector(".touch-jump").textContent=isKart?"DRIFT":"JUMP";controls.querySelector(".touch-special").textContent=isKart?"BOOST":"SLIDE";
  const local=byId.get(userId);let running=true,frame=0,lastSend=0,lastBroadcast=0,sendTick=0,localMessage="",completeSent=false;
  const onKey=e=>{const k=e.code==="Space"?"Space":e.code==="ShiftLeft"||e.code==="ShiftRight"?"Shift":e.key.startsWith("Arrow")?e.key:e.key.toLowerCase();if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space","Shift","w","a","s","d"].includes(k)){keyState.add(k);if(k==="Space")e.preventDefault();}};
  const offKey=e=>{const k=e.code==="Space"?"Space":e.code==="ShiftLeft"||e.code==="ShiftRight"?"Shift":e.key.toLowerCase();keyState.delete(k);};
  window.addEventListener("keydown",onKey);window.addEventListener("keyup",offKey);
  controls.querySelectorAll("button").forEach(b=>{const k=b.dataset.key;b.addEventListener("pointerdown",e=>{e.preventDefault();keyState.add(k);b.setPointerCapture?.(e.pointerId);});["pointerup","pointercancel","lostpointercapture"].forEach(ev=>b.addEventListener(ev,()=>keyState.delete(k)));});
  const resize=()=>{const w=container.clientWidth||800,h=container.clientHeight||480;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};resize();const ro=new ResizeObserver(resize);ro.observe(container);
  const broadcast=async()=>{if(!channel||!local)return;try{await channel.send({type:"broadcast",event:"race3d",payload:{id:userId,progress:local.progress,lane:local.lane,speed:local.speed,jump:local.jump,slide:local.slide,finished:local.finished,finishedAt:local.finishedAt,at:Date.now()}});}catch{}};
  const onBroadcast=(event)=>{const payload=event.detail||event.payload;if(!payload||payload.id===userId)return;const p=byId.get(payload.id);if(!p)return;Object.assign(p,{progress:payload.progress||0,lane:payload.lane||0,speed:payload.speed||0,jump:payload.jump||0,slide:payload.slide||0,finished:!!payload.finished,finishedAt:payload.finishedAt||p.finishedAt});};
  window.addEventListener("budae:race3d",onBroadcast);
  const getPos=(p)=>{const t=((p.progress/trackLength)%1+1)%1,point=curve.getPointAt(t),tan=curve.getTangentAt(t),side=new THREE.Vector3(-tan.z,0,tan.x).normalize();point.addScaledVector(side,p.lane*1.7);point.y=p.jump;return {point,tan};};
  const clock=new THREE.Clock();
  function animate(){
    if(!running)return;frame=requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);sendTick+=dt;
    if(local){
      const forward=keyState.has("ArrowUp")||keyState.has("w")||keyState.has("ArrowUp");
      const back=keyState.has("ArrowDown")||keyState.has("s");
      const left=keyState.has("ArrowLeft")||keyState.has("a");
      const right=keyState.has("ArrowRight")||keyState.has("d");
      const special=keyState.has("Space"),boost=keyState.has("Shift");
      if(isKart){
        local.speed=clamp(local.speed+(forward?18:back?-25:-5)*dt,0,boost?34:25);
        if(special)local.speed=Math.min(31,local.speed+8*dt);
        if(left)local.lane=clamp(local.lane+2.8*dt,-2.2,2.2);
        if(right)local.lane=clamp(local.lane-2.8*dt,-2.2,2.2);
        local.progress+=local.speed*dt*(boost?1.08:1);
        if(local.progress>=trackLength*3){local.progress=trackLength*3;local.finished=true;local.finishedAt=Date.now();localMessage="FINISH!";}
      }else{
        local.speed=clamp(local.speed+(forward?13:back?-15:-4)*dt,0,boost?19:13);
        if(left)local.lane=clamp(local.lane-4*dt,-3,3);
        if(right)local.lane=clamp(local.lane+4*dt,-3,3);
        if(special&&local.jump<=0)local.jump=2.9;
        local.jump=Math.max(0,local.jump-8.8*dt);
        local.slide=keyState.has("Shift")?1:Math.max(0,local.slide-dt*3);
        local.progress+=local.speed*dt;
        const stage=Math.floor(local.progress/trackLength*12);
        if(local.progress>=trackLength){local.progress=trackLength;local.finished=true;local.finishedAt=Date.now();localMessage="COURSE CLEAR!";}
        // Simple obstacle contact: hit the lane hazard unless jumping or sliding.
        const obstacleIndex=Math.floor(local.progress/trackLength*12);
        if(obstacleIndex!==local.hitAt&&obstacleIndex<12&&obstacleIndex>=0){
          local.hitAt=obstacleIndex;
          const mustJump=obstacleIndex%3===0,mustSlide=obstacleIndex%3===1;
          if((mustJump&&local.jump<.35)||(mustSlide&&!local.slide)){local.progress=Math.max(0,local.progress-3.5);local.speed=2.5;localMessage="장애물에 부딪혔어! 점프/슬라이드 타이밍을 맞춰!";}
        }
      }
      if(sendTick>.07){sendTick=0;broadcast();}
    }
    roster.forEach(p=>{const obj=meshes.get(p.id);if(!obj)return;const {point,tan}=getPos(p);obj.position.lerp(point,.28);obj.rotation.y=Math.atan2(tan.x,tan.z)+(p.lane*.08);obj.position.y+=.1;});
    const target=meshes.get(userId)?.position||new THREE.Vector3();const mine=meshes.get(userId);
    if(mine){const behind=new THREE.Vector3(0,7,12).applyAxisAngle(new THREE.Vector3(0,1,0),mine.rotation.y);camera.position.lerp(mine.position.clone().add(behind),.075);camera.lookAt(mine.position.x,mine.position.y+1,mine.position.z-3);}
    const main=hud.querySelector("[data-main]");if(main&&local){main.textContent=isKart?Math.min(3,Math.floor(local.progress/trackLength)+1)+" / 3 LAPS":"STAGE "+Math.min(12,Math.floor(local.progress/12)+1)+" / 12";if(local.finished)main.textContent=localMessage||"FINISH!";}
    playerLabels.querySelectorAll("[data-label]").forEach(el=>{const p=byId.get(el.dataset.label);if(p){el.classList.toggle("is-me",p.id===userId);el.textContent=p.name+" · "+(isKart?Math.min(3,Math.floor(p.progress/trackLength)+1)+"/3 LAP":Math.min(12,Math.floor(p.progress/trackLength*12)+1)+"/12");}});
    if(!completeSent&&roster.length&&roster.every(p=>p.finished)){completeSent=true;const ranked=[...roster].sort((a,b)=>(a.finishedAt||Infinity)-(b.finishedAt||Infinity));onComplete?.({ranked,players:ranked.map((p,i)=>({...p,finishOrder:i+1,stage:Math.min(12,Math.floor(p.progress/trackLength*12)),lap:Math.min(3,Math.floor(p.progress/trackLength)+1)})),result:isKart?ranked[0].name+" 우승!":"장애물 코스 완주! "+ranked[0].name+" 우승!"});}
    renderer.render(scene,camera);
  }
  animate();
  return ()=>{running=false;cancelAnimationFrame(frame);ro.disconnect();window.removeEventListener("keydown",onKey);window.removeEventListener("keyup",offKey);window.removeEventListener("budae:race3d",onBroadcast);renderer.dispose();scene.traverse(o=>{o.geometry?.dispose?.();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});renderer.domElement.remove();playerLabels.remove();hud.remove();controls.remove();keyState.clear();};
}
