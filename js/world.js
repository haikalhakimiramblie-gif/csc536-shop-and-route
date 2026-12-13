import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeShop} from './shop.js?v=4';
import {makeTown} from './town.js?v=5';
import {nodes,edges} from '../mjs/rules.mjs?v=4';
import {MAP_SKINS} from '../mjs/shift-ai.mjs?v=4';

const LIGHT_SHOP_BG = 0xe2e7d6;
const DARK_SKINS = {
  shop: 0x1a1815,
  pekan: 0x1c1a17,
  lembah: 0x161d19,
  bandar: 0x191a1d,
  pantai: 0x151d21,
};

export async function mountWorld(stage,{onNode,onEdge,onRouteEdge,onProgress,onAssetProgress,onAssetDone,onStage}){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
 let lastDpr=Math.min(window.devicePixelRatio||1,window.innerWidth<=960?1.5:1.75);
 renderer.setPixelRatio(lastDpr);renderer.outputColorSpace=THREE.SRGBColorSpace;
 const canvas=renderer.domElement;canvas.setAttribute('aria-hidden','true');stage.prepend(canvas);
 const scene=new THREE.Scene(); scene.background=new THREE.Color(LIGHT_SHOP_BG);
 const camera=new THREE.OrthographicCamera(-8,8,6,-6,.05,220);
 const controls=new OrbitControls(camera,canvas);controls.enablePan=false;controls.enableDamping=false;controls.maxPolarAngle=Math.PI*.43;controls.minPolarAngle=Math.PI*.07;controls.minZoom=.65;controls.maxZoom=1.8;
 const hemi=new THREE.HemisphereLight(0xfffaf1,0xc1b9a2,1.9);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xffefd8,2.05);sun.position.set(-5,12,8);scene.add(sun);
 const sky=new THREE.DirectionalLight(0xd2ecff,.7);sky.position.set(7,6,-5);scene.add(sky);
 const response=await fetch('./assets/manifest.json');if(!response.ok)throw Error('Missing model manifest');const manifest=await response.json(),loader=new GLTFLoader(),cache=new Map();let loaded=0;const totalKeys=Object.keys(manifest).length;
 const load=key=>{if(!cache.has(key))cache.set(key,loader.loadAsync(manifest[key].url,xhr=>{onAssetProgress?.(key,xhr?.loaded||0,xhr?.total||0)}).then(g=>{onAssetDone?.(key);onProgress?.(++loaded,totalKeys);return g}));return cache.get(key)};
 const preloadEntry=(url,key)=>new Promise(resolve=>{const img=new Image();const finish=()=>{onAssetDone?.(key);resolve()};img.onload=()=>{(img.decode?img.decode().catch(()=>{}):Promise.resolve()).finally(finish)};img.onerror=finish;img.src=url});
 const [shop,town]=await Promise.all([makeShop({THREE,load}),makeTown({THREE,load,nodes,edges,onNode,onEdge,onRouteEdge}),preloadEntry('./assets/entry/shop.webp','shopWebp'),preloadEntry('./assets/entry/route.webp','routeWebp')]);scene.add(shop.group,town.group);onStage?.('scenes');
 let active=null,lastState,lastMapId=null,lastW=0,lastH=0,currentTheme='light',inMenu=false;
 let isStageVisible=true,hasOpenDialog=Boolean(document.querySelector('dialog[open]')),scenePaused=false,loopRunning=false,prev=0,resizeRaf=0;
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');

 function applyThemeVisuals(){
  const isDark=currentTheme==='dark';
  const skinKey=active===town&&lastState?.map?.skin?lastState.map.skin:'shop';
  const bgHex=isDark?(DARK_SKINS[skinKey]??DARK_SKINS.shop):(skinKey==='shop'?LIGHT_SHOP_BG:(MAP_SKINS[skinKey]?.sky??LIGHT_SHOP_BG));
  scene.background.setHex(bgHex);
  if(isDark){
   hemi.color.setHex(0xffeede);hemi.groundColor.setHex(0x3a322a);hemi.intensity=1.38;
   sun.color.setHex(0xffd29d);sun.intensity=1.55;
   sky.color.setHex(0x8ea7b8);sky.intensity=0.45;
  }else{
   hemi.color.setHex(0xfffaf1);hemi.groundColor.setHex(0xc1b9a2);hemi.intensity=1.9;
   sun.color.setHex(0xffefd8);sun.intensity=2.05;
   sky.color.setHex(0xd2ecff);sky.intensity=0.7;
  }
 }
 function setTheme(nextTheme){currentTheme=nextTheme==='dark'?'dark':'light';applyThemeVisuals()}
 function resize(){
  if(!active)return;
  const targetDpr=Math.min(window.devicePixelRatio||1,window.innerWidth<=960?1.5:1.75);
  if(targetDpr!==lastDpr){lastDpr=targetDpr;renderer.setPixelRatio(targetDpr);lastW=0;lastH=0}
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h||(w===lastW&&h===lastH))return;
  lastW=w;lastH=h;
  const ratio=w/h,frame=active.camera.height*Math.max(1,1.33/ratio);
  camera.left=-frame*ratio/2;camera.right=-camera.left;camera.top=frame/2;camera.bottom=-camera.top;
  camera.updateProjectionMatrix();
  renderer.setSize(w,h,false);
 }
 function scheduleResize(){
  if(resizeRaf)return;
  resizeRaf=requestAnimationFrame(()=>{resizeRaf=0;resize()});
 }
 function tick(now){
  const dt=Math.min(.1,Math.max(0,(now-prev)/1000));prev=now;
  if(!active)return;
  if(active===town||!reduced.matches)active.update(dt);
  renderer.render(scene,camera);
 }
 function syncLoop(){
  const shouldRun=!document.hidden&&Boolean(active)&&isStageVisible&&!hasOpenDialog&&!scenePaused;
  if(shouldRun===loopRunning)return;
  loopRunning=shouldRun;
  if(shouldRun){
   prev=performance.now();
   renderer.setAnimationLoop(tick);
  }else{
   renderer.setAnimationLoop(null);
  }
 }
 function setPaused(paused){scenePaused=Boolean(paused);syncLoop()}
 function reset(){if(!active)return;lastW=0;lastH=0;camera.position.fromArray(active.camera.position);controls.target.fromArray(active.camera.target);camera.zoom=1;controls.update();resize()}
 function setState(s){lastState=s;const nextMenu=Boolean(s.atHome);const leavingGameToMenu=nextMenu&&!inMenu;inMenu=nextMenu;controls.enabled=!inMenu;controls.enableZoom=!inMenu;controls.enableRotate=!inMenu;if(s.map&&s.map.id!==lastMapId){town.setMap(s.map);lastMapId=s.map.id}const next=['route','graphAudit','subgraph','tree'].includes(s.phase)?town:shop;shop.group.visible=next===shop;town.group.visible=next===town;if(next!==active){active=next;reset()}else if(inMenu&&(leavingGameToMenu||camera.zoom!==1)){reset()}applyThemeVisuals();shop.setState(s);town.setState(s);syncLoop()}

 new ResizeObserver(scheduleResize).observe(stage);
 if(typeof IntersectionObserver==='function'){
  new IntersectionObserver(entries=>{isStageVisible=Boolean(entries[0]?.isIntersecting);syncLoop()},{threshold:0.01}).observe(stage);
 }
 if(typeof MutationObserver==='function'){
  new MutationObserver(()=>{const nextOpen=Boolean(document.querySelector('dialog[open]'));if(nextOpen!==hasOpenDialog){hasOpenDialog=nextOpen;syncLoop()}}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true});
 }
 document.addEventListener('visibilitychange',syncLoop);

 const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();let start=null;
 canvas.addEventListener('pointerdown',e=>{if(inMenu)return;start=[e.clientX,e.clientY]});canvas.addEventListener('pointerup',e=>{if(inMenu||active!==town||!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>6)return;const b=canvas.getBoundingClientRect();ndc.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);ray.setFromCamera(ndc,camera);town.pick(ray)});
 canvas.addEventListener('dblclick',()=>{if(!inMenu)reset()});

 return {
  setState,
  setTheme,
  setPaused,
  drive(path,done){if(reduced.matches){done();return}town.drive(path,done)},
  reset,
  resize,
  renderOnce(){resize();if(active)renderer.render(scene,camera);syncLoop()},
  summary(){
   return {
    loaded,
    meshes:renderer.info.render.triangles,
    drawCalls:renderer.info.render.calls,
    geometries:renderer.info.memory.geometries,
    textures:renderer.info.memory.textures,
    loopRunning,
    pixelRatio:renderer.getPixelRatio(),
    scene:active===shop?'shop':'town',
    phase:lastState?.phase,
    skin:lastState?.map?.skin??null,
    theme:currentTheme,
    zoom:Number(camera.zoom.toFixed(4)),
    controlsEnabled:controls.enabled,
    van:town.vanState()
   };
  }
 };
}
