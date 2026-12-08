import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeShop} from './shop.js?v=4';
import {makeTown} from './town.js?v=4';
import {nodes,edges} from './rules.mjs?v=4';
import {MAP_SKINS} from './shift-ai.mjs?v=4';

export async function mountWorld(stage,{onNode,onEdge,onRouteEdge,onProgress}){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.outputColorSpace=THREE.SRGBColorSpace;
 const canvas=renderer.domElement;canvas.setAttribute('aria-hidden','true');stage.prepend(canvas);
 const scene=new THREE.Scene(); scene.background=new THREE.Color(0xe2e7d6);
 const camera=new THREE.OrthographicCamera(-8,8,6,-6,.05,220);
 const controls=new OrbitControls(camera,canvas);controls.enablePan=false;controls.enableDamping=false;controls.maxPolarAngle=Math.PI*.43;controls.minPolarAngle=Math.PI*.07;controls.minZoom=.65;controls.maxZoom=1.8;
 scene.add(new THREE.HemisphereLight(0xfffaf1,0xc1b9a2,1.9)); const sun=new THREE.DirectionalLight(0xffefd8,2.05);sun.position.set(-5,12,8);scene.add(sun);
 const sky=new THREE.DirectionalLight(0xd2ecff,.7);sky.position.set(7,6,-5);scene.add(sky);
 const response=await fetch('./assets/manifest.json');if(!response.ok)throw Error('Missing model manifest');const manifest=await response.json(),loader=new GLTFLoader(),cache=new Map();let loaded=0;
 const load=key=>{if(!cache.has(key))cache.set(key,loader.loadAsync(manifest[key].url).then(g=>{onProgress(++loaded,Object.keys(manifest).length);return g}));return cache.get(key)};
 const [shop,town]=await Promise.all([makeShop({THREE,load}),makeTown({THREE,load,nodes,edges,onNode,onEdge,onRouteEdge})]);scene.add(shop.group,town.group);
 let active=null,lastState,lastMapId=null,lastW=0,lastH=0;function resize(){if(!active)return;const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h||(w===lastW&&h===lastH))return;lastW=w;lastH=h;const ratio=w/h,frame=active.camera.height*Math.max(1,1.33/ratio);camera.left=-frame*ratio/2;camera.right=-camera.left;camera.top=frame/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
 function reset(){if(!active)return;lastW=0;lastH=0;camera.position.fromArray(active.camera.position);controls.target.fromArray(active.camera.target);camera.zoom=1;controls.update();resize()}
 function setState(s){lastState=s;if(s.map&&s.map.id!==lastMapId){town.setMap(s.map);lastMapId=s.map.id}const next=['route','tree'].includes(s.phase)?town:shop;shop.group.visible=next===shop;town.group.visible=next===town;scene.background.setHex(next===town&&s.map?(MAP_SKINS[s.map.skin]?.sky??0xe2e7d6):0xe2e7d6);if(next!==active){active=next;reset()}shop.setState(s);town.setState(s)}
 new ResizeObserver(resize).observe(stage);const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();let start=null;
 canvas.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY]});canvas.addEventListener('pointerup',e=>{if(active!==town||!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>6)return;const b=canvas.getBoundingClientRect();ndc.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);ray.setFromCamera(ndc,camera);town.pick(ray)});
 canvas.addEventListener('dblclick',reset);let prev=0;const reduced=matchMedia('(prefers-reduced-motion:reduce)');renderer.setAnimationLoop(now=>{const dt=Math.min(.1,Math.max(0,(now-prev)/1000));prev=now;if(document.hidden||!active||!stage.clientHeight||document.querySelector('dialog[open]'))return;if(active===town||!reduced.matches)active.update(dt);renderer.render(scene,camera)});
 return {setState,drive(path,done){if(reduced.matches){done();return}town.drive(path,done)},reset,resize,summary(){return {loaded,meshes:renderer.info.render.triangles,scene:active===shop?'shop':'town',phase:lastState?.phase,skin:lastState?.map?.skin??null,van:town.vanState()}}};
}
