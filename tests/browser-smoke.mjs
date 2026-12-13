// End-to-end smoke check against a clean, isolated local Chromium profile. Node 22+.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {findSpanningTree} from '../mjs/shift-ai.mjs';

const externalUrl=process.env.SHOP_ROUTE_URL;
const dir=fileURLToPath(new URL('../',import.meta.url));
const out=join(dir,'tests','evidence');
mkdirSync(out,{recursive:true});
const profile=mkdtempSync(join(process.env.TMPDIR||tmpdir(),'shop-route-'));
const chrome=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
assert.ok(chrome,'Set CHROME_PATH to a Chromium executable');
const server=externalUrl?null:spawn(process.env.PYTHON||'python',['-u','server/serve.py','--no-browser'],{cwd:dir,stdio:['ignore','pipe','ignore']});
const browser=spawn(chrome,['--headless=new','--no-first-run','--disable-default-apps','--disable-extensions','--disable-background-networking','--remote-debugging-port=0',`--user-data-dir=${profile}`,`--use-angle=${process.env.CHROME_ANGLE||'swiftshader'}`,'--enable-unsafe-swiftshader','--window-size=1440,950','about:blank'],{stdio:'ignore'});
let ws,seq=0;
const pending=new Map(),errors=[],requests=[];
async function until(fn,n=60000){const start=Date.now();while(Date.now()-start<n){const x=await fn();if(x)return x;await delay(150)}throw Error('Timed out: '+String(fn).slice(0,180))}

try{
  const url=externalUrl||await new Promise((ok,no)=>{server.stdout.once('data',b=>ok(String(b).match(/http:\/\/127\.0\.0\.1:\d+\//)[0]));server.once('error',no)});
  await until(()=>existsSync(join(profile,'DevToolsActivePort')));
  const port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\s+/)[0];
  const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise(r=>ws.addEventListener('open',r));
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.id){const f=pending.get(m.id);pending.delete(m.id);if(f)(m.error?f.no(m.error):f.ok(m.result))}
    else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(a=>a.value||a.description).join(' '));
    else if(m.method==='Network.responseReceived'){const r=m.params.response;requests.push([r.url,r.status])}
  };
  const call=(method,params={})=>new Promise((ok,no)=>{pending.set(++seq,{ok,no});ws.send(JSON.stringify({id:seq,method,params}))});
  const js=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
  const click=id=>js(`(()=>{const e=document.querySelector('[data-act="${id}"]');if(!e||e.disabled)throw Error('Unavailable: ${id}');e.click();return true})()`);
  const phase=()=>js(`document.querySelector('#panel')?.dataset.phase`);
  const shift=()=>js(`window.shopRouteShift()`);
  const shot=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});writeFileSync(join(out,name+'.png'),Buffer.from(r.data,'base64'))};

  await Promise.all(['Runtime.enable','Page.enable','Network.enable'].map(m=>call(m)));
  await call('Emulation.setEmulatedMedia',{media:'',features:[{name:'prefers-color-scheme',value:'light'}]});
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:840,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url});
  await until(async()=>{if(errors.length)throw Error(errors.join('\n'));return await js('window.shopRouteScene?.().meshes > 0')},120000);
  const scene=await js('window.shopRouteScene()');
  assert.equal(scene.loaded,7);
  assert.ok(await js(`!!document.querySelector('#home:not([hidden])')`));
  assert.ok(await js(`(()=>{const b=document.querySelector('.menu-board').getBoundingClientRect();return Math.abs(b.left+b.width/2-document.documentElement.clientWidth/2)<3})()`));
  await shot('00-main-menu');
  assert.ok(await js(`['start-shift','login','home-guide'].every(id=>document.getElementById(id).getBoundingClientRect().width>0)&&!!document.querySelector('#home-scene canvas')`));

  async function accountForm(mode,valid){
    await js(`(()=>{document.querySelector('#login').click();if('${mode}'==='register')document.querySelector('.account-dialog[open] #register').click();const f=document.querySelector('.account-dialog[open] form');f.alias.value='test_player_long';f.secret.value='offline-fixture-'+${valid?1:2};f.requestSubmit()})()`);
    await until(()=>js(valid?`!document.querySelector('.account-dialog')`:`!!document.querySelector('.account-dialog [role=status]')?.textContent`));
  }

  await js(`document.querySelector('#login').click()`);
  await js(`document.querySelector('.account-dialog[open] img').decode()`);
  await shot('07-login');
  await js(`document.querySelector('#register').click()`);
  await js(`document.querySelector('.account-dialog[open] img').decode()`);
  await shot('08-register');
  await js(`document.querySelector('.account-dialog[open] .form-lang').click()`);
  assert.match(await js(`document.querySelector('.account-dialog[open] h2').textContent`),/Register/);
  await js(`document.querySelector('.account-dialog[open] .form-lang').click()`);
  await js(`document.querySelector('.account-dialog[open] .cancel').click()`);

  await accountForm('register',true);
  assert.equal(await js(`document.querySelector('#player-name').textContent`),'test_play…');
  assert.equal(await js(`document.querySelector('#player-name').title`),'test_player_long');
  assert.equal(await js(`document.querySelector('#player-status').hidden`),false);
  assert.equal(await js(`document.querySelector('#player-score').textContent`),'0');
  await shot('09-player-navigation');

  await js(`document.querySelector('#start-shift').click()`);
  await click('goal0');
  const firstShift=await shift();
  assert.ok(firstShift.order.totalQty>=4&&firstShift.order.totalQty<=8);
  await click('pack-'+firstShift.order.items[0].product);
  await js(`document.querySelector('#to-menu').click();document.querySelector('#logout').click()`);
  await call('Page.reload',{});
  await until(()=>js(`document.querySelector('#home-title')?.textContent==='Menu utama' && !!document.querySelector('#login')?.onclick`));
  await accountForm('login',false);
  await js(`document.querySelector('.account-dialog .cancel').click()`);
  await accountForm('login',true);
  await js(`document.querySelector('#start-shift').click()`);
  assert.equal(await phase(),'order');
  assert.equal(await js(`document.querySelector('#player-score').textContent`),'1,000');
  const restored=await shift();
  assert.equal(restored.seed,firstShift.seed);
  assert.match(await js(`document.querySelector('#panel').innerText`),new RegExp(`1 \\/ ${firstShift.order.totalQty}`));
  await js(`document.querySelector('#to-menu').click();document.querySelector('#logout').click()`);
  assert.equal(await js(`document.querySelector('#player-status').hidden`),true);
  console.log('Login/register visible with live menu canvas; wrong password rejected; partial dynamic order restored after logout and reload.');

  await until(()=>js('window.shopRouteScene?.().meshes>0'),120000);
  await js(`document.querySelector('#chapter-mission').click()`);
  const db=id=>js(`document.querySelector('.dispatch-desk [data-d="${id}"]').click()`);
  const num=(id,n)=>js(`(()=>{const x=document.querySelector('[data-answer="${id}"]');x.value=${n};x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  async function pass(){await db('check');assert.ok(await js(`!!document.querySelector('.dispatch-desk [data-d="next"]')`));await db('next')}
  await db('check');await db('check');await db('check');
  assert.match(await js(`document.querySelector('.dispatch-desk').innerText`),/400\/1000/);
  await db('retry');
  assert.match(await js(`document.querySelector('.dispatch-desk').innerText`),/1000\/1000/);
  for(const i of [0,1,2,3,4,5])await db('e'+i);await pass();
  await db('e6');await db('e7');await pass();
  await num('hub',4);await num('sum',12);await pass();
  await num('inn',1);await num('out',1);await pass();
  for(const i of [0,1,3])await db('e'+i);await pass();
  for(const i of [0,1,4,5])await db('e'+i);await pass();
  const labels=await js(`Array.from(document.querySelectorAll('.dispatch-desk svg text:not([fill])')).map(x=>parseFloat(x.textContent))`);
  for(const i of [1,2,4])await db('n'+i);await num('km',labels[0]+labels[1]+labels[2]);await pass();
  for(const i of [1,2,3,4])await db('n'+i);
  const detour=labels[0]+labels[1]+labels[4]+labels[5];
  await num('km',detour);await num('rm',detour*1.5);await shot('06-dispatch-event');await pass();
  assert.match(await js(`document.querySelector('.dispatch-desk').innerText`),/7\/8/);
  await db('close');

  assert.equal(await js(`getComputedStyle(document.querySelector('header')).backgroundColor`),'rgb(246, 109, 51)');
  const mastStyle=await js(`(()=>{const s=getComputedStyle(document.querySelector('.mast h1'));return {stroke:s.webkitTextStrokeWidth,font:s.fontFamily,color:s.color}})()`);
  assert.equal(mastStyle.stroke,'0px');
  assert.equal(/impact/i.test(mastStyle.font),false);
  assert.equal(mastStyle.color,'rgb(23, 20, 14)');
  for(const locale of ['bm','en']){
    if(locale==='en')await js(`document.querySelector('#lang').click()`);
    await js(`document.querySelector('#home-guide').click()`);
    for(let i=0;i<6;i++){
      await js(`document.querySelector('[data-book="p${i}"]').click()`);
      assert.ok(await js(`document.querySelector('#fieldbook img').decode().then(()=>document.querySelector('#fieldbook img').naturalWidth>0)`));
      if(i===2&&locale==='bm')await shot('05-illustrated-guide');
    }
    await js(`document.querySelector('[data-book="close"]').click()`);
  }
  await js(`document.querySelector('#lang').click();document.querySelector('#home-lab').click();document.querySelector('[data-book="vH"]').click()`);
  assert.ok(await js(`document.querySelector('#fieldbook').innerText.includes('d(H) = 2')`));
  await js(`document.querySelector('[data-book="zB"]').click()`);
  assert.ok(await js(`document.querySelector('#fieldbook').innerText.includes('E′ = {S–A}')`));
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.ok(await js(`!document.querySelector('dialog[open]')`));

  await accountForm('login',true);
  await js(`window.confirm=()=>true;document.querySelector('#start-shift').click();document.querySelector('#restart').click()`);
  assert.equal(await phase(),'goal');
  assert.equal(await js(`document.querySelector('#player-score').textContent`),'0');
  await js(`document.querySelector('#lang').click();document.querySelector('#help').click()`);
  assert.ok(await js(`document.querySelector('dialog[open]')?.textContent.includes('How to play')`));
  await js(`document.querySelector('dialog button').click()`);
  await shot('01-shop');

  await click('goal1');await click('goal2');await click('goal1');
  assert.match(await js(`document.querySelector('#panel').innerText`),/400\/1000/);
  await click('retry-stage');
  await click('goal1');await click('goal2');
  assert.match(await js(`document.querySelector('#panel').innerText`),/600\/1000/);
  await click('goal0');
  assert.equal(await js(`document.querySelector('#player-score').textContent`),'600');

  const day1=await shift();
  assert.ok(day1.order.totalQty>=4&&day1.order.totalQty<=8);
  const wrongFruit=['apple','greenApple','banana','orange'].find(k=>!day1.order.items.some(it=>it.product===k));
  await click('pack-'+wrongFruit);
  assert.ok(await js(`!!document.querySelector('#panel .error')`));
  for(const item of day1.order.items)for(let q=0;q<item.qty;q++)await click('pack-'+item.product);
  await click('budget-cogs');
  assert.ok(await js(`!!document.querySelector('#panel .error')`));
  await click('budget-correct');
  await click('seal');
  assert.equal(await phase(),'route');

  const routeInit=await js(`({scene:window.shopRouteScene(),btns:Array.from(document.querySelectorAll('[data-act^="node-"]')).map(b=>b.dataset.act.slice(5)),svgNodes:document.querySelectorAll('.route-2d [data-route-node]').length,kms:document.querySelectorAll('.route-2d-km').length})`);
  assert.equal(routeInit.scene.van.start,'A');
  assert.ok(Math.hypot(routeInit.scene.van.vanPos[0]-routeInit.scene.van.startPos[0],routeInit.scene.van.vanPos[1]-routeInit.scene.van.startPos[1])<0.05,'Van must spawn directly at Vertex A');
  assert.deepEqual(routeInit.btns,['A','B','C','D','E','F']);
  assert.equal(routeInit.svgNodes,6);
  assert.equal(routeInit.kms,9);

  await click('node-F');
  assert.match(await js(`document.querySelector('#panel .error').innerText`),/No direct road exists\. Choose an adjacent node\./);
  await click('node-B');
  const afterAB=await js(`({shift:window.shopRouteShift(),van:window.shopRouteScene().van,glows:document.querySelectorAll('.route-2d .route-glow').length,panel:document.querySelector('#panel').innerText})`);
  assert.deepEqual(afterAB.shift.path,['A','B']);
  assert.equal(afterAB.van.activeRoads,1);
  assert.equal(afterAB.glows,1);
  assert.ok(afterAB.panel.includes('A → B'));

  await click('undo');
  const afterUndo=await js(`({path:window.shopRouteShift().path,van:window.shopRouteScene().van,glows:document.querySelectorAll('.route-2d .route-glow').length})`);
  assert.deepEqual(afterUndo.path,['A']);
  assert.equal(afterUndo.van.activeRoads,0);
  assert.equal(afterUndo.glows,0);

  await click('node-B');
  await js(`document.querySelector('#to-menu').click();document.querySelector('#start-shift').click()`);
  assert.ok(await js(`document.querySelector('#panel').innerText.includes('A → B')`));
  assert.ok(await js(`document.querySelector('[data-act="node-B"]').classList.contains('active-node')`));
  await click('workshop');
  await js(`document.querySelector('[data-book="close"]').click()`);
  await click('node-B');
  assert.deepEqual(await js(`window.shopRouteShift().path`),['A']);

  for(const n of day1.map.optimal.path.slice(1))await click('node-'+n);
  const fullRouteState=await js(`({van:window.shopRouteScene().van,glows:document.querySelectorAll('.route-2d .route-glow').length})`);
  assert.equal(fullRouteState.van.activeRoads,day1.map.optimal.path.length-1);
  assert.equal(fullRouteState.glows,day1.map.optimal.path.length-1);
  await shot('02-route');
  await click('drive');
  await until(async()=>await phase()==='graphAudit',90000);
  await js(`(()=>{const exp=${JSON.stringify(day1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await click('check-audit');
  assert.equal(await phase(),'subgraph');
  for(const i of day1.subgraphPuzzle.expectedIds)await click('sg-edge-'+i);
  await click('check-subgraph');
  assert.equal(await phase(),'tree');

  for(const i of findSpanningTree(day1.map))await click('edge-'+i);
  await click('tree');
  assert.equal(await phase(),'ledger');
  await click('book-correct');await click('book-correct');
  assert.equal(await phase(),'result');
  await shot('03-results');

  await click('next');
  assert.equal(await phase(),'goal');
  const day2=await shift();
  assert.notEqual(day2.seed,day1.seed);
  assert.notEqual(day2.map.kmKey,day1.map.kmKey);
  assert.notEqual(day2.map.skin,day1.map.skin);
  assert.notEqual(day2.map.topology,day1.map.topology);
  await click('goal0');

  await js(`document.querySelector('#to-menu').click();document.querySelector('#logout').click()`);
  await call('Page.reload',{});
  await until(()=>js(`!!document.querySelector('#login')?.onclick`));
  await accountForm('login',true);
  await js(`document.querySelector('#start-shift').click()`);
  assert.equal(await phase(),'order');
  assert.match(await js(`document.querySelector('#day').textContent`),/2/);
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await delay(350);
  assert.ok(await js(`document.documentElement.scrollWidth<=innerWidth`));
  await shot('04-mobile');

  assert.deepEqual(errors,[]);
  assert.deepEqual(requests.filter(([u,s])=>u.startsWith(url)&&s>=400),[]);
  assert.equal(new Set(requests.filter(([u,s])=>u.endsWith('.glb')&&s===200).map(([u])=>u)).size,7);
  const summary={
    scene,
    desktop:'1280x840',
    mobile:'390x844',
    day1:{totalQty:day1.order.totalQty,skin:day1.map.skin,topology:day1.map.topology,start:day1.map.start,end:day1.map.end,kmKey:day1.map.kmKey},
    day2:{totalQty:day2.order.totalQty,skin:day2.map.skin,topology:day2.map.topology,start:day2.map.start,end:day2.map.end,kmKey:day2.map.kmKey},
    consoleErrors:errors,
    modelRequests:requests.filter(([u])=>u.endsWith('.glb')).length
  };
  console.log(JSON.stringify(summary,null,2));
  writeFileSync(join(out,'smoke.json'),JSON.stringify(summary,null,2));
}finally{ws?.close();browser.kill();server?.kill()}
