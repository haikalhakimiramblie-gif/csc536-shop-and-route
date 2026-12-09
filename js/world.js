import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeShop} from './shop.js?v=4';
import {makeTown} from './town.js?v=4';
import {nodes,edges} from '../mjs/rules.mjs?v=4';
import {MAP_SKINS} from '../mjs/shift-ai.mjs?v=4';

const LIGHT_SHOP_BG = 0xe2e7d6;
const DARK_SKINS = {
  shop: 0x131a22,
  pekan: 0x161f29,
  lembah: 0x122120,
  bandar: 0x131c28,
  pantai: 0x10202b,
};

export async function mountWorld(stage,{onNode,onEdge,onRouteEdge,onProgress}){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.outputColorSpace=THREE.SRGBColorSpace;
 const canvas=renderer.domElement;canvas.setAttribute('aria-hidden','true');stage.prepend(canvas);
 const scene=new THREE.Scene(); scene.background=new THREE.Color(LIGHT_SHOP_BG);
 const camera=new THREE.OrthographicCamera(-8,8,6,-6,.05,220);
 const controls=new OrbitControls(camera,canvas);controls.enablePan=false;controls.enableDamping=false;controls.maxPolarAngle=Math.PI*.43;controls.minPolarAngle=Math.PI*.07;controls.minZoom=.65;controls.maxZoom=1.8;
 const hemi=new THREE.HemisphereLight(0xfffaf1,0xc1b9a2,1.9);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xffefd8,2.05);sun.position.set(-5,12,8);scene.add(sun);
 const sky=new THREE.DirectionalLight(0xd2ecff,.7);sky.position.set(7,6,-5);scene.add(sky);
 const response=await fetch('./assets/manifest.json');if(!response.ok)throw Error('Missing model manifest');const manifest=await response.json(),loader=new GLTFLoader(),cache=new Map();let loaded=0;
 const load=key=>{if(!cache.has(key))cache.set(key,loader.loadAsync(manifest[key].url).then(g=>{onProgress(++loaded,Object.keys(manifest).length);return g}));return cache.get(key)};
 const [shop,town]=await Promise.all([makeShop({THREE,load}),makeTown({THREE,load,nodes,edges,onNode,onEdge,onRouteEdge})]);scene.add(shop.group,town.group);
 let active=null,lastState,lastMapId=null,lastW=0,lastH=0,currentTheme='light',inMenu=false;
 function applyThemeVisuals(){
  const isDark=currentTheme==='dark';
  const skinKey=active===town&&lastState?.map?.skin?lastState.map.skin:'shop';
  const bgHex=isDark?(DARK_SKINS[skinKey]??DARK_SKINS.shop):(skinKey==='shop'?LIGHT_SHOP_BG:(MAP_SKINS[skinKey]?.sky??LIGHT_SHOP_BG));
  scene.background.setHex(bgHex);
  if(isDark){
   hemi.color.setHex(0xdbe8f7);hemi.groundColor.setHex(0x2d3642);hemi.intensity=1.28;
   sun.color.setHex(0xffd2a1);sun.intensity=1.45;
   sky.color.setHex(0x6fa8dc);sky.intensity=0.55;
  }else{
   hemi.color.setHex(0xfffaf1);hemi.groundColor.setHex(0xc1b9a2);hemi.intensity=1.9;
   sun.color.setHex(0xffefd8);sun.intensity=2.05;
   sky.color.setHex(0xd2ecff);sky.intensity=0.7;
  }
 }
 function setTheme(nextTheme){currentTheme=nextTheme==='dark'?'dark':'light';applyThemeVisuals()}
 function resize(){if(!active)return;const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h||(w===lastW&&h===lastH))return;lastW=w;lastH=h;const ratio=w/h,frame=active.camera.height*Math.max(1,1.33/ratio);camera.left=-frame*ratio/2;camera.right=-camera.left;camera.top=frame/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
 function reset(){if(!active)return;lastW=0;lastH=0;camera.position.fromArray(active.camera.position);controls.target.fromArray(active.camera.target);camera.zoom=1;controls.update();resize()}
 function setState(s){lastState=s;const nextMenu=Boolean(s.atHome);const leavingGameToMenu=nextMenu&&!inMenu;inMenu=nextMenu;controls.enabled=!inMenu;controls.enableZoom=!inMenu;controls.enableRotate=!inMenu;if(s.map&&s.map.id!==lastMapId){town.setMap(s.map);lastMapId=s.map.id}const next=['route','tree'].includes(s.phase)?town:shop;shop.group.visible=next===shop;town.group.visible=next===town;if(next!==active){active=next;reset()}else if(inMenu&&(leavingGameToMenu||camera.zoom!==1)){reset()}applyThemeVisuals();shop.setState(s);town.setState(s)}
 new ResizeObserver(resize).observe(stage);const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();let start=null;
 canvas.addEventListener('pointerdown',e=>{if(inMenu)return;start=[e.clientX,e.clientY]});canvas.addEventListener('pointerup',e=>{if(inMenu||active!==town||!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>6)return;const b=canvas.getBoundingClientRect();ndc.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);ray.setFromCamera(ndc,camera);town.pick(ray)});
 canvas.addEventListener('dblclick',()=>{if(!inMenu)reset()});let prev=0;const reduced=matchMedia('(prefers-reduced-motion:reduce)');renderer.setAnimationLoop(now=>{const dt=Math.min(.1,Math.max(0,(now-prev)/1000));prev=now;if(document.hidden||!active||!stage.clientHeight||document.querySelector('dialog[open]'))return;if(active===town||!reduced.matches)active.update(dt);renderer.render(scene,camera)});
 return {setState,setTheme,drive(path,done){if(reduced.matches){done();return}town.drive(path,done)},reset,resize,summary(){return {loaded,meshes:renderer.info.render.triangles,scene:active===shop?'shop':'town',phase:lastState?.phase,skin:lastState?.map?.skin??null,theme:currentTheme,zoom:Number(camera.zoom.toFixed(4)),controlsEnabled:controls.enabled,van:town.vanState()}}};
}
