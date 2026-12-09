import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {degree,generate,induced,minimumTree,solve} from '../mjs/adaptive.mjs';

const dir = fileURLToPath(new URL('../',import.meta.url));
const out = join(dir,'tests','evidence');
const browserProfile = mkdtempSync(join(process.env.TMPDIR || tmpdir(),'shop-adaptive-'));
const chrome = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
assert.ok(chrome,'Set CHROME_PATH to a Chromium executable');
const external = process.env.SHOP_ROUTE_URL;
const server = external ? null : spawn(process.env.PYTHON || 'python',['-u','server/serve.py','--no-browser'],{cwd:dir,stdio:['ignore','pipe','inherit']});
const browser = spawn(chrome,['--headless=new','--no-first-run','--disable-background-networking','--disable-extensions','--remote-debugging-port=0',`--user-data-dir=${browserProfile}`,`--use-angle=${process.env.CHROME_ANGLE || 'swiftshader'}`,'--enable-unsafe-swiftshader','about:blank'],{stdio:'ignore'});
let ws, sequence=0;
const pending = new Map(), errors=[];
async function until(check, label) {
  for(let i=0;i<300;i++){const v=await check();if(v)return v;await delay(100);}
  throw Error(`Timed out waiting for ${label}`);
}
try {
  const url=external || await new Promise((ok,no)=>{server.stdout.once('data',data=>ok(String(data).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0]));server.once('error',no);});
  assert.ok(url);
  const portFile=join(browserProfile,'DevToolsActivePort');
  await until(()=>existsSync(portFile),'Chromium DevTools');
  const port=readFileSync(portFile,'utf8').split(/\s+/)[0];
  const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true});});
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const waiter=pending.get(m.id);pending.delete(m.id);if(waiter)(m.error?waiter.no(m.error):waiter.ok(m.result));}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);};
  const call=(method,params={})=>new Promise((ok,no)=>{pending.set(++sequence,{ok,no});ws.send(JSON.stringify({id:sequence,method,params}));});
  const js=async expression=>{const data=await call('Runtime.evaluate',{expression,returnByValue:true});if(data.exceptionDetails)throw Error(data.exceptionDetails.exception?.description||data.exceptionDetails.text);return data.result.value;};
  const press=async selector=>assert.equal(await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)return false;e.click();return true})()`),true,selector);
  const act=id=>press(`.adaptive-desk[open] [data-ad="${id}"]`);
  const text=()=>js(`document.querySelector('.adaptive-desk[open]')?.innerText`);
  const seed=()=>js(`Number(document.querySelector('[data-ad-seed]').textContent)`);
  const input=(id,value)=>js(`(()=>{const e=document.querySelector('[data-number="${id}"]');e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const viewport=(width,height,mobile)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  const shot=async name=>{const data=await call('Page.captureScreenshot',{format:'png'});mkdirSync(out,{recursive:true});writeFileSync(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  const open=()=>press('#adaptive-practice');
  await call('Runtime.enable');await call('Page.enable');await viewport(1280,840,false);
  await call('Page.navigate',{url});
  await until(()=>js(`!!document.querySelector('#adaptive-practice')?.onclick`),'adaptive practice button');
  await open();assert.match(await text(),/Darjah bucu/);
  const firstSeed=await seed();
  for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await until(()=>js(`!document.querySelector('.adaptive-desk[open]') && document.activeElement.id==='adaptive-practice'`),'Escape to close and restore focus');
  await press('#lang');await open();assert.equal(await seed(),firstSeed);assert.match(await text(),/Vertex degree/);
  const graph=async m=>{const d=degree(m,m.hub);await input('degree',d.total);if(m.level>1){await input('in',d.incoming);await input('out',d.outgoing);}await act('check');assert.match(await text(),/Induced subgraph/);for(const id of induced(m,m.zone))await act(`edge-${id}`);await act('check');assert.match(await text(),/Spanning tree/);for(const id of minimumTree(m).ids)await act(`edge-${id}`);await act('check');assert.match(await text(),/Plan your shopping trip/);};
  const route=async (m,p)=>{
    const visited=new Set();
    for(const id of p.path.slice(1)){
      await act(`node-${id}`);
      if(!visited.has(id))for(const [f,n] of Object.entries(p.buys[id]||{}))for(let i=0;i<n;i++)await act(`plus-${id}-${f}`);
      visited.add(id);
    }
    assert.equal(await js(`document.querySelector('[data-odometer]').textContent`),`${p.km} km`);
    await input('km',p.km);await input('total',(p.total/100).toFixed(2));await input('balance',((m.budget-p.total)/100).toFixed(2));
  };
  const clean=async(level,focus)=>{const m=generate(await seed(),level,focus);await graph(m);await route(m,solve(m)[0]);await act('check');assert.match(await text(),/Shopping and network report/);return m;};
  await clean(1,'start');await act('new');
  await clean(1,'progress');await act('new');assert.match(await text(),/Level 2: Intermediate/);
  await clean(2,'progress');await act('new');await clean(2,'progress');await act('new');assert.match(await text(),/Level 3: Mastery/);
  const advanced=generate(await seed(),3,'progress'), options=solve(advanced);
  await graph(advanced);
  await viewport(390,844,true);
  assert.ok(await js(`(()=>{const d=document.querySelector('.adaptive-desk');return d.scrollWidth<=d.clientWidth&&document.documentElement.scrollWidth<=innerWidth})()`));
  await shot('10-adaptive-mobile');await viewport(1280,840,false);
  await act('node-H');assert.match(await text(),/No road joins/);
  await route(advanced,options.at(-1));
  await act('check');assert.match(await text(),/longer than a .* km option via/);
  await press('input[name="adaptive-goal"][value="cost"]');await act('check');
  assert.match(await text(),/Route choice: 800\/1000/);assert.match(await text(),/Minimum coverage tree/);
  await shot('11-adaptive-report');await act('new');
  assert.match(await text(),/Circular River Hub/);
  await press('.adaptive-desk[open] details:last-child summary');
  assert.match(await text(),/revisits road directions and closures/);
  const retrySeed=await seed();
  await input('degree',99);await act('check');await act('check');await act('check');
  assert.match(await text(),/Vertex degree: 400\/1000/);await act('retry');
  assert.equal(await seed(),retrySeed);assert.match(await text(),/Vertex degree: 1000\/1000/);
  assert.equal(await js(`document.querySelector('#game').hidden`),true);
  assert.deepEqual(errors,[]);
  console.log('Adaptive browser flow passed: BM/EN and Escape, levels 1–3, exact basket, 390px, route-gap hint, lowest-spend answer, marks, targeted next map.');
} finally {ws?.close();browser.kill();server?.kill();}
