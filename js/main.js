import {submit,summary,scoreStrip,marks,passed,earnedScore,markPercent,shiftMastery,evaluateShift,canStillPassShift,applyStageRetry,STAGE_KEYS,MAX_SHIFT_MARKS} from '../mjs/score.mjs?v=6';
import {localProfiles} from './local-profiles.js?v=5';
import {extractShiftProgress} from '../mjs/leaderboard.mjs?v=2';
import {createLeaderboardClient} from '../mjs/leaderboard-client.mjs?v=1';
import {createLeaderboardUi} from './leaderboard-ui.js?v=1';
import {dispatchDesk} from './dispatch-ui.js?v=4';
import {adaptiveDesk} from './adaptive-ui.js?v=4';
import {createGraphGamesDesk,renderGraphGameSvg,difficultyLabel,fieldPrompt} from './graph-games-ui.js?v=1';
import {difficultyForDay,generateDegreeAuditCase,gradeDegreeAudit,generateSubgraphCase,gradeSubgraphCase} from '../mjs/graph-games.mjs?v=1';
import {createFieldbook,LESSONS} from './fieldbook.js?v=8';
import {SHIFT_FRUITS,MAP_SKINS,freshSeed,generateShift,mapStep,hasEdgeBetween,mapDistance,isValidSpanningTree,compareRoute,shiftLedger} from '../mjs/shift-ai.mjs?v=4';
import {normalizeViewMode,nextViewMode,resolveEffectiveLayout,viewModeLabel,sceneToggleLabel} from '../mjs/view-mode.mjs?v=5';
import {createAudioController} from './audio.js?v=8';
import {createCalculatorUi} from './calculator-ui.js?v=1';
import {shouldToggleGameMenuOnEscape,gameMenuButtonLabel,fullscreenLabel} from '../mjs/game-menu-state.mjs?v=6';
import {THEME_STORAGE_KEY,normalizeTheme,nextTheme,themeButtonLabel,metaThemeColor,panelToggleLabel,shouldTogglePanelOnKey,shiftBannerCopy} from '../mjs/theme-state.mjs?v=10';
import {createLoadingTracker} from '../mjs/loading-state.mjs?v=1';
import {createLoaderUi} from './loader-ui.js?v=1';

const $=s=>document.querySelector(s), panel=$('#panel');
let lang='bm';try{lang=localStorage.getItem('shop-route-lang')==='en'?'en':'bm'}catch{}
let viewMode='auto';try{viewMode=normalizeViewMode(localStorage.getItem('shop-route-view-mode'))}catch{}
const prefersDark=()=>Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
let theme='light';try{theme=normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY),prefersDark())}catch{theme=normalizeTheme(null,prefersDark())}
let sceneCollapsed=false, panelCollapsed=false, dockTab='task', dockGuidePage=0;
let lastRenderPhase=null, lastRenderDockTab=null, lastRenderBook=null, lastRenderLocked=false;
const t=(en,bm)=>lang==='en'?en:bm, rm=n=>'RM '+n.toFixed(2);
const phases=['goal','order','route','graphAudit','subgraph','tree','ledger','result'];

function ensureGraphPuzzles(st){
  const diff=difficultyForDay(st.day);
  if(!st.auditPuzzle||st.auditPuzzle.difficulty!==diff){
    st.auditPuzzle=generateDegreeAuditCase({map:st.map,seed:st.seed,difficulty:diff});
  }
  st.auditValues??={};
  if(!st.subgraphPuzzle||st.subgraphPuzzle.difficulty!==diff){
    st.subgraphPuzzle=generateSubgraphCase({map:st.map,seed:(st.seed+17)>>>0,difficulty:diff});
  }
  if(!Array.isArray(st.subgraphSelected))st.subgraphSelected=[];
  return st;
}

function fresh(day=1,bank=0,carriedScore=0,prevShift=null){
  const shift=generateShift(freshSeed(prevShift?.seed),prevShift);
  const diff=difficultyForDay(day);
  return {day,bank,carriedScore,seed:shift.seed,order:shift.order,map:shift.map,phase:'goal',packed:{},budgetChecked:false,path:[shift.map.start],auditPuzzle:generateDegreeAuditCase({map:shift.map,seed:shift.seed,difficulty:diff}),auditValues:{},subgraphPuzzle:generateSubgraphCase({map:shift.map,seed:(shift.seed+17)>>>0,difficulty:diff}),subgraphSelected:[],selected:[],points:{},miss:{},attempts:{},goal:false,book:0,done:false};
}
let atHome=true,started=false;
let s=fresh(),world=null,loading=true,failed=false,progress=[0,7],busy=false,generation=0,feedback=null;
const loadingTracker=createLoadingTracker();
const loaderUi=createLoaderUi({tracker:loadingTracker,getLang:()=>lang,onContinue2d:()=>{failed=true;loading=false;render()}});

function switchPlayer(saved){
  hideShiftBanner?.();
  calculator?.close?.({restoreFocus:false,silent:true});
  calculator?.resetShift?.();
  audio?.stopVan?.(false);
  generation++;busy=false;feedback=null;dockTab='task';
  if(saved&&saved.order&&saved.map?.version===4&&typeof saved.packed==='object')s=ensureGraphPuzzles(saved);
  else s=fresh(saved?.day||1,saved?.bank||0,saved?.carriedScore||0);
  if(!s.attempts){s.attempts={};s.partialScore=true}
  started=!!saved;atHome=true;render();
}
const leaderboardClient=createLeaderboardClient();
function syncLeaderboardProgress({shiftPassed=false}={}){
  if(!profiles?.signedIn?.())return;
  if(s.phase==='result'&&!evaluateShift(s).shiftPassed)return;
  if(s.phase!=='result'&&!canStillPassShift(s.points))return;
  const metrics=summary(s.attempts);
  const progress=extractShiftProgress(s,{
    earnedScoreVal:earnedScore(s),
    accuracyVal:metrics.accuracy??0,
    shiftPassed
  });
  if(progress.bestScore===0&&progress.highestStage===0&&progress.highestDay<=1)return;
  leaderboardClient.submitScore(progress,profiles.session()).then(()=>{
    if(leaderboardUi?.isOpen()||dockTab==='leaderboard')leaderboardUi.refresh();
  });
}
const profiles=localProfiles({
  t,
  restore:switchPlayer,
  reset:()=>switchPlayer(null),
  onAuthChange:(sess,saved)=>{
    if(sess.signedIn&&saved){
      const sp=saved.phase==='result'&&evaluateShift(saved).shiftPassed;
      syncLeaderboardProgress({shiftPassed:sp});
    }
    leaderboardUi?.refresh?.();
    syncGameMenu?.();
  }
});
const leaderboardUi=createLeaderboardUi({
  client:leaderboardClient,
  profiles,
  language:()=>lang,
  onSfx:n=>audio?.play?.(n),
  onPrivacyChange:()=>{syncGameMenu?.();if(!atHome&&dockTab==='settings')render()}
});
const fruit=k=>t(SHIFT_FRUITS[k].en,SHIFT_FRUITS[k].bm);
const skinLabel=k=>t(MAP_SKINS[k]?.en??k,MAP_SKINS[k]?.bm??k);
const destLabel=m=>m.destType==='school'?t(`School ${m.end}`,`Sekolah ${m.end}`):t(`House ${m.end}`,`Rumah ${m.end}`);
const btn=(id,text,cl='option',off=false)=>`<button type="button" data-act="${id}" class="${cl}" ${off?'disabled':''}>${text}</button>`, row=(a,b)=>`<div class="row"><span>${a}</span><strong>${b}</strong></div>`, ticket=body=>`<div class="ticket">${body}</div>`, choices=(x,kind='stack')=>`<div class="choices choices-${kind}">${x}</div>`, act=x=>`<div class="actions">${x}</div>`, p=x=>`<p>${x}</p>`,h=x=>`<h2>${x}</h2>`;

function applyTheme(){
  document.documentElement.dataset.theme=theme;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=metaThemeColor(theme);
  const lbl=themeButtonLabel(theme,lang);
  ['#theme-toggle','#settings-theme-btn'].forEach(sel=>{
    const el=$(sel);
    if(!el)return;
    el.textContent=lbl.text;
    el.setAttribute('aria-label',lbl.ariaLabel);
    el.setAttribute('aria-pressed',String(theme==='dark'));
  });
  world?.setTheme?.(theme);
}

function toggleTheme(){
  theme=nextTheme(theme);
  try{localStorage.setItem(THEME_STORAGE_KEY,theme)}catch{}
  audio.play('click');
  applyTheme();
  syncGameMenu();
  if(!atHome&&dockTab==='settings')render();
}

let resizeTimer=null;
function applyPanelState(animate=false){
  const effective=document.documentElement.dataset.layout||'desktop';
  const counter=document.querySelector('#game .counter');
  const isDesktop=!atHome&&effective==='desktop';
  const isCollapsed=isDesktop&&panelCollapsed;
  if(!isDesktop&&dockTab!=='task')dockTab='task';
  if(counter)counter.classList.toggle('panel-collapsed',isCollapsed);
  const pt=$('#panel-toggle');
  if(pt){
    const lbl=panelToggleLabel(isCollapsed,lang);
    pt.textContent=lbl.text;
    pt.setAttribute('aria-label',lbl.ariaLabel);
    pt.setAttribute('aria-expanded',String(!isCollapsed));
  }
  if(isCollapsed&&panel.contains(document.activeElement)){
    pt?.focus({preventScroll:true});
  }
  if(animate&&counter){
    clearTimeout(resizeTimer);
    const onDone=e=>{
      if(e&&e.target!==counter)return;
      counter.removeEventListener('transitionend',onDone);
      clearTimeout(resizeTimer);
      world?.resize?.();
    };
    counter.addEventListener('transitionend',onDone);
    resizeTimer=setTimeout(()=>{counter.removeEventListener('transitionend',onDone);world?.resize?.()},300);
  }
}

function togglePanel(){
  panelCollapsed=!panelCollapsed;
  audio.play('click');
  applyPanelState(true);
  requestAnimationFrame(()=>world?.resize?.());
}

function applyViewMode(){
  const vw=document.documentElement.clientWidth||window.innerWidth;
  const vh=document.documentElement.clientHeight||window.innerHeight;
  const effective=resolveEffectiveLayout(viewMode,vw,vh);
  const root=document.documentElement;
  const fig=document.querySelector('#game figure');
  const nextCollapsed=sceneCollapsed&&!atHome;
  const layoutChanged=root.dataset.layout!==effective;
  const changed=root.dataset.viewMode!==viewMode||layoutChanged||(fig?fig.classList.contains('is-collapsed')!==nextCollapsed:false);
  root.dataset.viewMode=viewMode;
  root.dataset.layout=effective;
  const vm=$('#view-mode');
  if(vm){
    const lbl=viewModeLabel(viewMode,lang);
    vm.textContent=lbl.text;
    vm.setAttribute('aria-label',lbl.ariaLabel);
    vm.setAttribute('aria-pressed',String(viewMode!=='auto'));
    vm.dataset.mode=viewMode;
  }
  if(fig)fig.classList.toggle('is-collapsed',nextCollapsed);
  world?.setPaused?.(nextCollapsed);
  const ts=$('#toggle-scene');
  if(ts){
    const lbl=sceneToggleLabel(sceneCollapsed,lang);
    ts.textContent=lbl.text;
    ts.setAttribute('aria-label',lbl.ariaLabel);
    ts.setAttribute('aria-expanded',String(!sceneCollapsed));
  }
  applyPanelState(false);
  if(changed)requestAnimationFrame(()=>world?.resize?.());
}

const notice=(en,bm,error=false)=>{feedback={en,bm,error}};
const stageKey=()=>s.phase==='ledger'?(s.book?'save':'cash'):s.phase;
function attempt(key,ok){submit(s.attempts,key,ok);s.stageErrors??={};if(!ok)s.stageErrors[key]=(s.stageErrors[key]||0)+1;s.stageMarks??={};s.stageMarks[key]=marks(s.stageErrors[key]||0);return ok}
const penalize=key=>{attempt(key,false);if(!(key in s.points))s.miss[key]=true};
const mark=(key,correct)=>{s.stageErrors??={};s.stageMarks??={};if(!(key in s.points)){attempt(key,correct);if(!correct)s.miss[key]=true;else{s.points[key]=!s.miss[key];s.stageMarks[key]=marks(s.stageErrors[key]||0)}}};
const enter=phase=>{s.phase=phase;feedback=null;dockTab='task';render(true)};
const edgeText=(e,undirected=false)=>`${e.a} ${e.oneWay&&!undirected?'→':'—'} ${e.b}`;
const shortName=name=>{const chars=[...name];return chars.length>10?chars.slice(0,9).join('')+'…':name};
const totalPacked=()=>Object.values(s.packed||{}).reduce((n,q)=>n+(q||0),0);
const isOrderPacked=()=>s.order.items.every(it=>(s.packed[it.product]||0)===it.qty);

function routeMap2d(m,path){
 const px=x=>Math.round((38+((x+5.3)/11.2)*384)*10)/10;
 const py=z=>Math.round((28+((z+3.1)/6.3)*164)*10)/10;
 const isHopActive=e=>path.some((v,j)=>j>0&&((path[j-1]===e.a&&v===e.b)||(!e.oneWay&&path[j-1]===e.b&&v===e.a)));
 const roadsSvg=m.edges.map((e,i)=>{
  const [ax,az]=m.nodes[e.a],[bx,bz]=m.nodes[e.b],x1=px(ax),y1=py(az),x2=px(bx),y2=py(bz);
  const mx=(x1+x2)/2,my=(y1+y2)/2,dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1;
  let nx=-dy/L,ny=dx/L;if(ny>0){nx=-nx;ny=-ny}
  const kx=Math.round(mx+13*nx),ky=Math.round(my+13*ny),active=isHopActive(e);
  return `<g class="route-2d-edge${active?' is-active':''}" data-route-edge="${i}"><line class="route-2d-road" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>${active?`<line class="route-glow" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`:''}${e.oneWay?`<path class="route-2d-arrow" d="M${x1},${y1} L${mx},${my} L${x2},${y2}" marker-mid="url(#r2d-arrow)"/>`:''}<rect class="route-2d-pill" x="${kx-19}" y="${ky-9}" width="38" height="18" rx="6"/><text class="route-2d-km" x="${kx}" y="${ky+4}">${e.km} km</text></g>`;
 }).join('');
 const nodesSvg=Object.entries(m.nodes).map(([id,[x,z]])=>{
  const cx=px(x),cy=py(z),role=id===m.start?'start':id===m.end?'end':'junction',active=path.includes(id);
  return `<g class="route-2d-node ${role}${active?' is-active':''}" data-route-node="${id}"><circle cx="${cx}" cy="${cy}" r="15"/><text x="${cx}" y="${cy+5}">${id}</text></g>`;
 }).join('');
 return `<figure class="route-2d"><svg viewBox="0 0 460 220" role="img" aria-label="${t('2D network map A to F with glowing green active path','Peta rangkaian 2D A hingga F dengan laluan aktif hijau bercahaya')}"><defs><marker id="r2d-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--map-arrow-fill)" stroke="var(--map-arrow-stroke)" stroke-width="1"/></marker></defs>${roadsSvg}${nodesSvg}</svg></figure>`;
}

function paintPlayer(){const name=profiles.name(),badge=$('#player-status');badge.hidden=!profiles.signedIn();if(badge.hidden)return;const total=earnedScore(s);$('#player-name').textContent=shortName(name);$('#player-name').title=name;$('#player-score').textContent=total.toLocaleString(lang==='en'?'en-MY':'ms-MY');badge.setAttribute('aria-label',t(`Player ${name}, score ${total}`,`Pemain ${name}, skor ${total}`))}

let scrollCueObs=null;
function bindPanelScrollCue(){
  scrollCueObs?.disconnect();
  const wrap=panel.querySelector('.panel-scroll-wrap');
  const sc=panel.querySelector('.panel-scroll');
  if(!wrap||!sc)return;
  const sync=()=>wrap.classList.toggle('has-more',sc.scrollHeight-sc.clientHeight-sc.scrollTop>8);
  sc.addEventListener('scroll',sync,{passive:true});
  if(typeof ResizeObserver==='function'){
    scrollCueObs=new ResizeObserver(sync);
    scrollCueObs.observe(sc);
  }
  requestAnimationFrame(sync);
}

function dockBarHtml(){
  return `<div class="panel-dock-bar" role="tablist" aria-label="${t('Right drawer tabs','Tab panel kanan')}">
    <button type="button" data-dock-tab="task" aria-pressed="${dockTab==='task'}">${t('Task','Tugasan')}</button>
    <button type="button" data-dock-tab="guide" aria-pressed="${dockTab==='guide'}">${t('Guide','Panduan')}</button>
    <button type="button" data-dock-tab="leaderboard" aria-pressed="${dockTab==='leaderboard'}" aria-label="${t('Leaderboard','Papan pendahulu')}">${t('Ranks','Carta')}</button>
    <button type="button" data-dock-tab="settings" aria-pressed="${dockTab==='settings'}">${t('Settings','Tetapan')}</button>
  </div>`;
}

function render(focus=false){
 const mount=atHome?$('#home-scene'):document.querySelector('#game figure');if($('#stage').parentElement!==mount)mount.prepend($('#stage'));
 const previousAction=panel.contains(document.activeElement)?document.activeElement.dataset.act:null;
 const prevSetting=panel.contains(document.activeElement)?document.activeElement.dataset.dockSetting:null;
 const prevScrollEl=panel.querySelector('.panel-scroll');
 const prevScrollTop=prevScrollEl?prevScrollEl.scrollTop:0;
 const prevWindowY=window.scrollY;
 const prevDetailsOpen=Boolean(panel.querySelector('.panel-scroll details[open]'));
 const curKey=stageKey();
 const curLocked=dockTab==='task'&&curKey!=='result'&&!passed(marks(s.stageErrors?.[curKey]||0));
 const sameView=!focus&&s.phase===lastRenderPhase&&dockTab===lastRenderDockTab&&s.book===lastRenderBook&&curLocked===lastRenderLocked;
 document.documentElement.lang=lang==='en'?'en':'ms';document.querySelectorAll('[data-en][data-bm]').forEach(el=>el.textContent=el.dataset[lang]);$('#lang').setAttribute('aria-label',t('Tukar kepada Bahasa Melayu','Switch to English'));
 const hls=$('#home-lang-switch');if(hls){hls.hidden=!atHome;hls.setAttribute('aria-label',t('Choose language','Pilih bahasa'))}
 $('#home-lang-bm')?.setAttribute('aria-pressed',String(lang==='bm'));
 $('#home-lang-en')?.setAttribute('aria-pressed',String(lang==='en'));
 $('#practice-tools').hidden=!atHome;document.body.classList.toggle('at-menu',atHome);$('#lang').textContent=t('Bahasa Melayu','English');$('#home').hidden=!atHome;$('#game').hidden=atHome;$('#to-menu').hidden=atHome;$('#to-menu').disabled=busy;$('#restart').hidden=atHome;$('#start-shift').textContent=started?t('Resume shift','Sambung syif'):profiles.signedIn()?t('Enter shop','Masuk kedai'):t('Play as guest','Main sebagai tetamu'); profiles.paint();paintPlayer();if(!busy)profiles.save(s,started);applyTheme();applyViewMode();audio?.paintButton?.();calculator?.refreshLang?.();syncGameMenu?.();

 const phaseNames=[t('Budget','Bajet'),t('Pack','Bungkus'),t('Route','Laluan'),t('Graph Audit','Audit Graf'),t('Subgraph','Subgraf'),t('Network','Rangkaian'),t('Ledger','Lejar'),t('Review','Semakan')];
 const curIdx=phases.indexOf(s.phase);
 $('#day').textContent=t(`Day ${s.day}`,`Hari ${s.day}`);
 $('#steps').innerHTML=phaseNames.map((n,i)=>`<li ${i<curIdx?'class="done"':i===curIdx?'aria-current="step" class="active"':''}>${n}</li>`).join('');
 const stepList=$('#steps'),activeStep=stepList?.querySelector('.active');
 if(stepList&&activeStep)stepList.scrollLeft=Math.max(0,activeStep.offsetLeft-(stepList.clientWidth-activeStep.clientWidth)/2);

 ensureGraphPuzzles(s);
 const m=s.map, o=s.order, mapView=!atHome&&['route','graphAudit','subgraph','tree'].includes(s.phase);
 $('#scene-title').textContent=mapView?`${t('Delivery map','Peta penghantaran')} · ${skinLabel(m.skin)}`:t('The grocery counter','Kaunter kedai runcit');
 const status=$('#scene-status');status.hidden=!loading&&!failed;status.textContent=failed?t('3D view unavailable. All tasks can still be played in the panel.','Paparan 3D tidak tersedia. Semua tugasan masih boleh dimainkan melalui panel.'):t(`Opening models ${progress.join(' / ')}…`,`Memuatkan model ${progress.join(' / ')}…`);

 let headHtml='', scrollHtml='', footHtml='';
 const kmNow=mapDistance(m,s.path), l=shiftLedger(o,s.phase==='goal'?m.optimal.km:kmNow);

 if(dockTab==='guide'){
  const idx=Math.max(0,Math.min(LESSONS.length-1,dockGuidePage));
  const lesson=LESSONS[idx], bm=lang==='bm';
  headHtml=`<h2>${t('How to play','Cara bermain')}</h2>
    <div class="dock-guide-tabs">${LESSONS.map((x,i)=>`<button type="button" data-dock-guide="${i}" aria-pressed="${idx===i}">${i+1}. ${x[bm?1:2]}</button>`).join('')}</div>`;
  scrollHtml=`<p><small>${t('Station','Stesen')} ${idx+1} / ${LESSONS.length} · ${lesson[7].replaceAll('Bab',t('Chapter','Bab'))}</small></p>
    <h3>${lesson[bm?3:4]}</h3>
    <img class="dock-guide-img" width="600" height="450" src="./assets/manual/${lesson[0]}-${lang}.webp" alt="${t('Game view: ','Paparan permainan: ')+lesson[bm?1:2]}">
    <p>${lesson[bm?5:6]}</p>
    ${[2,3].includes(idx)?act(btn('workshop',t('Try the map workshop','Cuba bengkel peta'))):''}`;
  footHtml=act(
    `<button type="button" data-dock-guide="prev" ${idx===0?'disabled':''}>${t('Previous','Sebelumnya')}</button>`
    +(idx<LESSONS.length-1
      ?`<button type="button" data-dock-guide="next">${t('Next station','Stesen seterusnya')}</button>`
      :`<button type="button" data-dock-tab="task" class="primary">${t('Back to task','Kembali ke tugasan')}</button>`)
  );
 }else if(dockTab==='leaderboard'){
  headHtml=`<h2>${t('Leaderboard','Papan pendahulu')}</h2>`;
  scrollHtml=`<div id="dock-leaderboard-mount"></div>`;
  footHtml=act(`<button type="button" data-dock-tab="task" class="primary">${t('Back to task','Kembali ke tugasan')}</button>`);
 }else if(dockTab==='settings'){
  const tLbl=themeButtonLabel(theme,lang);
  const vLbl=viewModeLabel(viewMode,lang);
  const fsSupported=Boolean(document.documentElement.requestFullscreen);
  const fsText=fullscreenLabel(Boolean(document.fullscreenElement),lang);
  const s3Lbl=sceneToggleLabel(sceneCollapsed,lang);
  const privacyItem=profiles.signedIn()?`<div class="settings-item"><span>${t('Leaderboard name','Nama di papan pendahulu')}</span><button type="button" data-dock-setting="privacy" aria-pressed="${!profiles.showName()}">${profiles.showName()?t('Name visible','Nama dipaparkan'):t('Name hidden','Nama disembunyikan')}</button></div>`:'';
  headHtml=`<h2>${t('Settings','Tetapan')}</h2>`;
  scrollHtml=`<section class="settings-section">
      <h3>${t('Language & Display','Bahasa & Paparan')}</h3>
      <div class="settings-row-grid">
        <div class="settings-item"><span>${t('Theme','Tema warna')}</span><button type="button" data-dock-setting="theme" aria-pressed="${theme==='dark'}">${tLbl.text}</button></div>
        <div class="settings-item"><span>${t('Language','Bahasa')}</span><button type="button" data-dock-setting="lang">${t('Bahasa Melayu','English')}</button></div>
        <div class="settings-item"><span>${t('Screen layout','Mod paparan')}</span><button type="button" data-dock-setting="view" aria-pressed="${viewMode!=='auto'}">${vLbl.text}</button></div>
        ${fsSupported?`<div class="settings-item"><span>${t('Window','Skrin')}</span><button type="button" data-dock-setting="fullscreen">${fsText}</button></div>`:''}
        <div class="settings-item"><span>${t('3D Scene','Paparan 3D')}</span><button type="button" data-dock-setting="3d" aria-pressed="${sceneCollapsed}">${s3Lbl.text}</button></div>
        ${privacyItem}
      </div>
    </section>
    <section class="settings-section">
      <h3>${t('Audio & Volume','Bunyi & Kelantangan')}</h3>
      <div id="dock-audio-mount"></div>
    </section>`;
  footHtml=act(`<button type="button" data-dock-tab="task" class="primary">${t('Back to task','Kembali ke tugasan')}</button>`);
 }else{
  const key=stageKey(), value=marks(s.stageErrors?.[key]||0), needEdges=Object.keys(m.nodes).length-1;
  const tip={goal:t('Multiply 10% shift savings by 10 shifts.','Darabkan simpanan 10% setiap syif dengan 10 syif.'),order:t('Pack each exact fruit quantity, then count wholesale cost of sold + reserve units.','Bungkus setiap kuantiti buah yang tepat, kemudian kira kos borong unit dijual + simpanan.'),route:t('Compare total kilometres along legal routes.','Bandingkan jumlah kilometer pada laluan sah.'),graphAudit:t('Each open edge adds 2 to Σd(v). Trace one-way arrows for in/out-degree and exclude any × closed road.','Setiap tepi terbuka menyumbang 2 kepada Σd(v). Jejak anak panah sehala untuk darjah masuk/keluar dan kecualikan jalan × tertutup.'),subgraph:t('For induced subgraphs check both endpoints; for simple graphs drop loops & duplicates; for minimum trees pick n(V)−1 cheapest cycle-free edges.','Untuk subgraf teraruh semak kedua-dua bucu; untuk graf mudah buang gelung & tepi berbilang; untuk pokok minimum pilih n(V)−1 tepi termurah tanpa kitaran.'),tree:t(`Connect all ${needEdges+1} locations using ${needEdges} edges without a cycle.`,`Hubungkan semua ${needEdges+1} lokasi dengan ${needEdges} tepi tanpa kitaran.`),cash:t('Subtract every cash payment, including stock purchases.','Tolak semua bayaran tunai termasuk belian stok.'),save:t('Take 10% of sales plus kiosk rent received.','Ambil 10% daripada jumlah jualan dan sewa kiosk diterima.')};
  let footActs='';

  if(key!=='result'&&!passed(value)){
   headHtml=h(t('Stage below 60% — repeat whole stage','Peringkat di bawah 60% — ulang keseluruhan peringkat'));
   scrollHtml=`<p class="notice error" role="status">${t(`Your stage score dropped to ${markPercent(value)}% (${value}/1000), below the 60% pass mark. Repeat the entire stage to continue.`,`Markah peringkat anda turun ke ${markPercent(value)}% (${value}/1000), di bawah markah lulus 60%. Ulang keseluruhan peringkat ini untuk meneruskan.`)}</p>`+p(tip[key]);
   footActs=act(btn('retry-stage',t('Repeat whole stage','Ulang keseluruhan peringkat'),'primary')+btn('repeat-shift',t('Repeat whole shift','Ulang keseluruhan syif'),'option'));
  }else if(s.phase==='goal'){
   const inc=l.sales+l.passive, target10=Math.round(l.reserve*10*100)/100, unreal=Math.round(inc*10*100)/100;
   headHtml=h(t('Open the shop','Buka kedai runcit'));
   scrollHtml=p(t(`Set a SMART target for the emergency fund. Based on today’s ${o.totalQty}-item order and kiosk rent, the shop expects ${rm(inc)} income per shift and plans to save 10% (${rm(l.reserve)}) each shift. Which target matches that plan?`,`Tetapkan matlamat SMART untuk dana kecemasan. Berdasarkan pesanan ${o.totalQty} buah dan sewa kiosk hari ini, kedai menjangka pendapatan ${rm(inc)} setiap syif dan merancang menyimpan 10% (${rm(l.reserve)}) setiap syif. Matlamat manakah sepadan dengan pelan itu?`))+ticket(row(t('Expected shift income','Anggaran pendapatan syif'),rm(inc))+row(t('Planning period','Tempoh perancangan'),t('10 shifts','10 syif'))+row(t('10% savings per shift','Simpanan 10% setiap syif'),rm(l.reserve)))+choices(btn('goal0',t(`Save ${rm(target10)} in 10 shifts`,`Simpan ${rm(target10)} dalam 10 syif`))+btn('goal1',t(`Save ${rm(unreal)} in 10 shifts`,`Simpan ${rm(unreal)} dalam 10 syif`))+btn('goal2',t('Save more someday','Simpan lebih banyak suatu hari nanti')));
  }else if(s.phase==='order'){
   const packedCount=totalPacked(), allPacked=isOrderPacked();
   const orderRows=o.items.map(it=>row(`${fruit(it.product)} (${rm(it.unit)} ${t('sell','jual')} · ${rm(it.buy)} ${t('cost','kos')} · +${it.unsold} ${t('reserve','stok')})`,`${s.packed[it.product]||0} / ${it.qty}`)).join('');
   const budgetChoices=[{act:'budget-correct',val:o.stockPaid},{act:'budget-cogs',val:o.cogs},{act:'budget-sales',val:o.sales}];
   const rot=s.seed%3;
   const rotated=budgetChoices.map((_,i)=>budgetChoices[(i+rot)%3]);
   headHtml=h(t('Pack order & budget','Bungkus pesanan & bajet'));
   scrollHtml=p(t(`AI Order for ${destLabel(m)}: pack the exact ${o.totalQty}-fruit basket into the crate, then verify wholesale procurement cash needed against your operating budget.`,`Pesanan AI untuk ${destLabel(m)}: bungkus tepat ${o.totalQty} biji buah ke dalam peti, kemudian sahkan tunai belian stok borong daripada bajet operasi.`))+ticket(row(t('Target basket','Sasaran bakul'),`${o.totalQty} ${t('items','biji')} · ${destLabel(m)}`)+orderRows+row(t('Packed total','Jumlah dibungkus'),`${packedCount} / ${o.totalQty}`)+row(t('Assigned budget','Bajet diperuntukkan'),rm(l.budgetAssigned)))+p(`<small>${t('Bab 10 rule: 1 extra reserve unit per fruit stays unsold Asset Inventory (not COGS), though cash pays for all stocked units now.','Peraturan Bab 10: 1 unit simpanan tambahan bagi setiap jenis buah kekal sebagai Aset Inventori belum dijual (bukan KBD), namun tunai membayar semua stok yang dibeli.')}</small>`)+choices(Object.keys(SHIFT_FRUITS).map(k=>btn('pack-'+k,fruit(k),'option',allPacked||s.budgetChecked)).join(''),'grid')+(allPacked&&!s.budgetChecked?`<p><strong>${t(`Confirm total wholesale stock payment (sold + ${o.items.length} reserve units):`,`Sahkan jumlah bayaran stok borong (dijual + ${o.items.length} unit simpanan):`)}</strong></p>`+choices(rotated.map(c=>btn(c.act,rm(c.val))).join(''),'stack'):'');
   footActs=act(btn('pack-undo',t('Remove last fruit','Keluarkan buah terakhir'),'option',packedCount===0||s.budgetChecked)+btn('seal',t('Seal & plan delivery','Tutup bungkusan dan rancang laluan'),'primary',!allPacked||!s.budgetChecked));
  }else if(s.phase==='route'){
   const atEnd=s.path.at(-1)===m.end, hops=s.path.slice(1).map((b,i)=>mapStep(m,s.path[i],b)), onPath=k=>s.path.includes(k);
   const distLabel=hops.length>1?`${hops.join(' + ')} = ${kmNow} km`:`${kmNow} km`;
   const budgetLeft=Math.round((l.budgetAfterStock-l.fuel)*100)/100;
   const nodeTag=k=>k===m.start?`${k} (${t('Shop','Kedai')})`:k===m.end?`${k} (${m.destType==='school'?t('School','Sekolah'):t('House','Rumah')})`:k;
   headHtml=h(t('Find the shortest route','Cari laluan terpendek'))+`<p class="skin-badge">${t('Map skin','Tema peta')}: <strong>${skinLabel(m.skin)}</strong> · ${t('Start','Mula')} <b>${m.start}</b> → ${destLabel(m)}</p>`;
   scrollHtml=p(atEnd?t(`Ready to dispatch: ${destLabel(m)} reached. Fuel bill: ${kmNow} km × ${rm(o.rate)}/km = ${rm(l.fuel)}. Dispatch or undo to try another route.`,`Sedia untuk dihantar: ${destLabel(m)} dicapai. Kos bahan api: ${kmNow} km × ${rm(o.rate)}/km = ${rm(l.fuel)}. Hantar van atau undur untuk cuba laluan lain.`):t(`Click an adjacent road or vertex from ${m.start} to ${destLabel(m)}. Active hops glow green. Click Undo or re-click a green vertex/road to step back.`,`Klik jalan atau bucu bersebelahan dari ${m.start} ke ${destLabel(m)}. Laluan aktif menyala hijau. Klik Undur atau klik semula bucu/jalan hijau untuk berpatah balik.`))+routeMap2d(m,s.path)+ticket(row(t('Route','Laluan'),s.path.join(' → '))+row(t('Distance × rate','Jarak × kadar'),`${distLabel} × ${rm(o.rate)}/km = ${rm(l.fuel)}`)+row(t('Fuel budget left','Baki bajet bahan api'),rm(budgetLeft)))+choices(Object.keys(m.nodes).map(k=>`<button type="button" data-act="node-${k}" class="${onPath(k)?'option active-node':'option'}" aria-pressed="${onPath(k)}" ${busy||(atEnd&&!onPath(k))?'disabled':''}>${nodeTag(k)}</button>`).join(''),'grid')+`<p class="map-key"><small>${t('Map key: orange = start (A) · red = destination (F) · glowing green = active road · — two-way · → one-way','Petunjuk peta: jingga = mula (A) · merah = destinasi (F) · hijau bercahaya = laluan aktif · — dua hala · → sehala')}</small></p>`+`<details><summary>${t('Road distances & directions','Jarak dan arah jalan')}</summary>${m.edges.map(e=>row(edgeText(e),`${e.km} km`)).join('')}</details>`+act(btn('mission',t('Chapter 5: Dispatch challenge','Bab 5: Cabaran penghantaran'),'option',busy)+btn('workshop',t('Inspect junctions & subgraphs','Periksa simpang dan subgraf'),'option',busy));
   footActs=act(btn('undo',t('Undo','Undur'),'option',s.path.length===1||busy)+btn('drive',busy?t('Van on the road…','Van dalam perjalanan…'):t('Dispatch van','Hantar van'),'primary',!atEnd||busy));
  }else if(s.phase==='graphAudit'){
   const ap=s.auditPuzzle, dLabel=difficultyLabel(ap.difficulty,lang);
   const auditPrompt=ap.difficulty==='easy'
     ? t(`Undirected graph: count n(V), n(E), degree of highlighted hub ${ap.hub}, and Σd(v) = 2|E|.`,`Graf tak terarah: kira n(V), n(E), darjah hab ${ap.hub} yang diserlahkan, dan Σd(v) = 2|E|.`)
     : ap.difficulty==='medium'
       ? t(`Directed one-way permits: count n(E), in-degree and out-degree at hub ${ap.hub} (two-way roads add 1 to each), and Σd(v) = 2|E|.`,`Permit sehala: kira n(E), darjah masuk dan darjah keluar di hab ${ap.hub} (jalan dua hala tambah 1 setiap satu), dan Σd(v) = 2|E|.`)
       : t(`Roadworks closure (×): exclude the closed road! Count active open edges, d_in and d_out at hub ${ap.hub}, and Σd(v) = 2 × active edges.`,`Kerja jalan ditutup (×): kecualikan jalan bertanda ×! Kira tepi aktif dibuka, d_in dan d_out di hab ${ap.hub}, serta Σd(v) = 2 × tepi aktif.`);
   const checkGrade=feedback?.error?gradeDegreeAudit(ap,s.auditValues):null;
   const inputsHtml=ap.fieldOrder.map(fk=>{
     const v=Number.isFinite(s.auditValues?.[fk])?s.auditValues[fk]:'';
     const cls=checkGrade?(checkGrade.fields[fk]?'audit-field field-ok':'audit-field field-err'):'audit-field';
     return `<label class="${cls}"><span>${fieldPrompt(fk,ap.hub,lang)}</span><input type="number" min="0" step="1" inputmode="numeric" data-audit-ans="${fk}" value="${v}"></label>`;
   }).join('');
   headHtml=h(t('Vertex & degree audit','Audit bucu & darjah'))+`<p class="difficulty-badge">${t('Difficulty','Tahap')}: <strong>${dLabel}</strong> · ${t('Day','Hari')} ${s.day}</p>`;
   scrollHtml=p(auditPrompt)+renderGraphGameSvg({puzzle:ap,lang,interactive:false,showWeights:false})+`<div class="audit-inputs">${inputsHtml}</div>`+act(btn('open-gg-audit',t('Practice other difficulty','Latih tahap lain'),'option',busy));
   footActs=act(btn('check-audit',t('Check audit','Semak audit'),'primary'));
  }else if(s.phase==='subgraph'){
   const sp=s.subgraphPuzzle, dLabel=difficultyLabel(sp.difficulty,lang);
   const sgPrompt=sp.difficulty==='easy'
     ? t(`Induced Subgraph: click roads or buttons whose endpoints both lie inside zone {${sp.zone.join(', ')}}.`,`Subgraf Teraruh: klik jalan atau butang yang kedua-dua hujungnya berada dalam zon {${sp.zone.join(', ')}}.`)
     : sp.difficulty==='medium'
       ? t('Simple Graph Repair: select the 2 faulty records (1 self-loop and 1 duplicate parallel edge) to REMOVE so the network is a simple graph.','Baiki Graf Mudah: pilih 2 rekod rosak (1 gelung dan 1 tepi berbilang) untuk DIBUANG supaya rangkaian menjadi graf mudah.')
       : t(`Minimum Spanning Tree: select ${sp.vertices.length-1} cycle-free roads connecting all 6 vertices with minimum total km.`,`Pokok Rentangan Minimum: pilih ${sp.vertices.length-1} jalan tanpa kitaran yang menghubungkan kesemua 6 bucu dengan jumlah km minimum.`);
   const sel=s.subgraphSelected||[];
   const selKm=sel.reduce((acc,idx)=>acc+(Number(sp.edges[idx]?.km)||0),0);
   const sgSummary=sp.difficulty==='hard'
     ? row(t('Selected / target','Dipilih / sasaran'),`${sel.length} / ${sp.vertices.length-1} · ${selKm} km`)
     : row(t('Selected edges','Tepi dipilih'),`${sel.length}`);
   const edgeBtns=sp.edges.map((e,i)=>{
     const arrow=e.oneWay?'→':'–';
     const lbl=e.a===e.b?`${e.a}–${e.b} (${t('loop','gelung')})`:e.faulty==='parallel'?`${e.a}${arrow}${e.b} (${t('dup','berbilang')})`:sp.difficulty==='hard'?`${e.a}${arrow}${e.b} · ${e.km} km`:`${e.a}${arrow}${e.b}`;
     const active=sel.includes(i);
     return `<button type="button" data-act="sg-edge-${i}" class="option" aria-pressed="${active}">${i+1}. ${lbl}</button>`;
   }).join('');
   headHtml=h(t('Subgraph & tree builder','Pembina subgraf & pokok'))+`<p class="difficulty-badge">${t('Difficulty','Tahap')}: <strong>${dLabel}</strong> · ${t('Day','Hari')} ${s.day}</p>`;
   scrollHtml=p(sgPrompt)+renderGraphGameSvg({puzzle:sp,selectedIds:sel,lang,interactive:true,edgeAttrPrefix:'sg-edge',useDataAct:true,showWeights:sp.difficulty==='hard'})+ticket(sgSummary)+`<div class="edge-toggle-grid">${edgeBtns}</div>`+act(btn('open-gg-subgraph',t('Practice other difficulty','Latih tahap lain'),'option',busy));
   footActs=act(btn('check-subgraph',t('Check subgraph','Semak subgraf'),'primary'));
  }else if(s.phase==='tree'){
   const vCount=Object.keys(m.nodes).length, needE=vCount-1;
   headHtml=h(t('Connect the neighbourhood','Hubungkan kejiranan'));
   scrollHtml=p(t(`Plan coverage for a batch of deliveries, not one van journey. Choose roads that connect all ${vCount} vertices (${needE} edges) without a cycle. Ignore traffic direction for this undirected plan.`,`Rancang liputan penghantaran berkelompok, bukan satu perjalanan van. Pilih jalan yang menghubungkan semua ${vCount} bucu (${needE} tepi) tanpa kitaran. Abaikan arah trafik untuk pelan graf tak terarah ini.`))+ticket(row(t('Edges selected','Tepi dipilih'),`${s.selected.length} / ${needE}`))+choices(m.edges.map((e,i)=>`<button class="edge ${s.selected.includes(i)?'active':''}" data-act="edge-${i}" aria-pressed="${s.selected.includes(i)}">${edgeText(e,true)} · ${e.km} km</button>`).join(''),'grid')+act(btn('mission',t('Chapter 5: Dispatch challenge','Bab 5: Cabaran penghantaran'),'option',busy)+btn('workshop',t('Inspect junctions & subgraphs','Periksa simpang dan subgraf'),'option',busy));
   footActs=act(btn('tree',t('Check network','Semak rangkaian'),'primary'));
  }else if(s.phase==='ledger'){
   const q=s.book===0,correct=q?l.cash:l.reserve,opts=q?[l.profit,l.cash,l.sales]:[l.reserve,l.sales+l.passive,Math.round((l.sales+l.passive)*50)/100];
   headHtml=h(t('Close the till','Tutup kaunter'));
   scrollHtml=p(q?t('How much cash did the shop gain or lose today, before transferring savings? Include the full cash payment for stock.','Berapakah pertambahan atau pengurangan tunai hari ini sebelum pindahan simpanan? Kira seluruh bayaran tunai untuk stok.'):t('Transfer 10% of today’s total income to the emergency fund. How much should you move?','Pindahkan 10% daripada jumlah pendapatan hari ini ke dana kecemasan. Berapakah jumlah pindahan?'))+ticket(row(t(`Sales (${o.totalQty} items) · active income`,`Jualan (${o.totalQty} biji) · pendapatan aktif`),rm(l.sales))+row(t('Kiosk-space rent received · passive income','Sewa tapak kiosk diterima · pendapatan pasif'),rm(l.passive))+row(t('Rent · fixed expense','Sewa · perbelanjaan tetap'),rm(l.fixed))+row(t('Stock bought · variable expense','Belian stok · perbelanjaan tidak tetap'),rm(l.stockPaid))+row(t('Fuel · variable expense','Bahan api · perbelanjaan tidak tetap'),rm(l.fuel)))+p(t(`${o.items.length} unsold reserve units worth ${rm(l.inventory)} remain Asset Inventory (not COGS). Cost of goods sold: ${rm(l.cost)}.`,`${o.items.length} unit simpanan belum dijual bernilai ${rm(l.inventory)} kekal sebagai Aset Inventori (bukan KBD). Kos Barang Dijual: ${rm(l.cost)}.`))+choices(opts.map(n=>btn(`book-${n===correct?'correct':'wrong'}`,rm(n))).join(''));
  }else if(s.phase==='result'){
   const evalRes=evaluateShift(s),{mastery,shiftPassed,shiftTotal,maxShiftMarks,shiftPercent}=evalRes,b=m.optimal;
   const loc=lang==='en'?'en-MY':'ms-MY';
   headHtml=shiftPassed?h(t('Shift complete','Syif selesai')):h(t('Shift below 60% — repeat whole shift','Syif di bawah 60% — ulang keseluruhan syif'));
   const statusBanner=shiftPassed?p(t(`${mastery.passedChecks} of ${mastery.totalChecks} first-attempt checks correct (${mastery.percent}% · Passed · Min 60%). Stage pass mark: 600/1000 (60%).`,`${mastery.passedChecks} daripada ${mastery.totalChecks} semakan betul pada percubaan pertama (${mastery.percent}% · Lulus · Min 60%). Markah lulus peringkat: 600/1000 (60%).`)):`<p class="notice error" role="status">${t(`Shift mastery is ${mastery.percent}% (${mastery.passedChecks} of ${mastery.totalChecks} checks), below the 60% pass mark. You must repeat this whole shift before opening the next day. Shift marks are not banked on a failed shift.`,`Penguasaan syif ialah ${mastery.percent}% (${mastery.passedChecks} daripada ${mastery.totalChecks} semakan), di bawah markah lulus 60%. Anda mesti mengulang keseluruhan syif ini sebelum membuka hari seterusnya. Markah syif tidak dimasukkan ke jumlah kumulatif apabila syif gagal.`)}</p>`;
   const topics={goal:t('savings targets','matlamat simpanan'),order:t('fruit budgeting','bajet belian buah'),route:t('weighted routes','laluan berpemberat'),graphAudit:t('vertex & degree calculation','pengiraan bucu & darjah'),subgraph:t('subgraphs & simple graphs','subgraf & graf mudah'),tree:t('tree connectivity','keterhubungan pokok'),cash:t('cash flow','aliran tunai'),save:t('emergency savings','simpanan kecemasan')};
   const stageNames={goal:t('Budget','Bajet'),order:t('Pack','Bungkus'),route:t('Route','Laluan'),graphAudit:t('Graph audit','Audit graf'),subgraph:t('Subgraph','Subgraf'),tree:t('Network','Rangkaian'),cash:t('Cash flow','Aliran tunai'),save:t('Savings','Simpanan')};
   const checkNames={goal:t('Savings target','Matlamat simpanan'),order:t('Order packing & wholesale budget','Bungkusan & bajet borong'),route:t('Shortest route','Laluan terpendek'),graphAudit:t('Vertex & degree audit','Audit bucu & darjah'),subgraph:t('Subgraph & min-tree','Subgraf & pokok minimum'),tree:t('Tree','Pokok'),cash:t('Cash flow','Aliran tunai'),save:t('Emergency transfer','Pindahan dana kecemasan')};
   const rev=summary(s.attempts).review[0];
   const shiftTotalLabel=shiftPassed?`${shiftTotal.toLocaleString(loc)} / ${maxShiftMarks.toLocaleString(loc)} (${shiftPercent}%)`:`${shiftTotal.toLocaleString(loc)} / ${maxShiftMarks.toLocaleString(loc)} (${t('not banked','tidak dikredit')})`;
   scrollHtml=statusBanner+ticket(row(t('Map skin','Tema peta'),skinLabel(m.skin))+row(t('Your route','Laluan anda'),`${s.path.join(' → ')} · ${kmNow} km`)+row(t('Shortest route','Laluan terpendek'),`${b.path.join(' → ')} · ${b.km} km`)+row(t('Unsold inventory asset','Aset inventori belum dijual'),rm(l.inventory))+row(t('Operating profit','Untung operasi'),rm(l.profit))+row(t('Net cash flow','Aliran tunai bersih'),`${rm(l.cash)} · ${l.cash===0?t('balanced','seimbang'):l.cash<0?t('deficit','kurangan'):t('surplus','lebihan')}`)+row(t('Cash left after savings','Perubahan tunai selepas simpanan'),rm(l.available))+row(t('Emergency fund to date','Dana kecemasan terkumpul'),rm(s.bank+l.reserve)))+ticket(STAGE_KEYS.map((k,i)=>{const v=Number.isFinite(s.stageMarks?.[k])?s.stageMarks[k]:0;return row(`${String(i+1).padStart(2,'0')} · ${stageNames[k]}`,`${v}/1000 (${markPercent(v)}%)`)}).join('')+row(t('Shift total','Jumlah syif'),shiftTotalLabel)+row(t('Cumulative total','Jumlah kumulatif'),earnedScore(s).toLocaleString(loc)))+`<details><summary>${t('Review the eight checks','Semak lapan tugasan')}</summary>${STAGE_KEYS.map((k,i)=>row(`${String(i+1).padStart(2,'0')} · ${checkNames[k]}`,s.points[k]?t('Correct','Betul'):t('Review','Ulang kaji'))).join('')}</details>`+(rev?p(t('Practise next: ','Latihan seterusnya: ')+topics[rev]+'.'):'');
   const finishCta=shiftPassed?btn('next',t('Open next shift','Buka syif seterusnya'),'primary'):btn('repeat-shift',t('Repeat whole shift','Ulang keseluruhan syif'),'primary');
   footActs=act(finishCta+btn('leaderboard',t('Leaderboard','Papan pendahulu'),'option'));
  }

  const stageMarkHtml=key!=='result'?`<small class="score-note">${t(`Stage marks: ${value}/1000 (${markPercent(value)}%) · Pass: 600 (60%).`,`Markah peringkat: ${value}/1000 (${markPercent(value)}%) · Lulus: 600 (60%).`)}</small>`:'';
  const scoreText=t('Checked decisions count toward score. Undo is practice.','Keputusan disemak dikira dalam skor. Undur ialah latihan.');
  const noticeHtml=feedback?`<p class="notice ${feedback.error?'error':'success'}" role="status">${feedback[lang]}</p>`:'';
  footHtml=noticeHtml+footActs+scoreStrip(s.attempts,t)+stageMarkHtml+`<small class="score-note">${scoreText}${s.partialScore?t(' Attempt counts start from this update.',' Kiraan percubaan bermula dari kemas kini ini.'):''}</small>`;
 }

 panel.innerHTML=`${dockBarHtml()}<div class="panel-head">${headHtml}</div><div class="panel-scroll-wrap"><div class="panel-scroll">${scrollHtml}</div></div><div class="panel-foot">${footHtml}</div>`;
 panel.dataset.phase=s.phase;
 if(sameView&&prevDetailsOpen){const d=panel.querySelector('.panel-scroll details');if(d)d.open=true}
 if(dockTab==='settings')audio.mountControls($('#dock-audio-mount'));
 const restoreScroll=()=>{
  const nextScrollEl=panel.querySelector('.panel-scroll');
  if(!nextScrollEl)return;
  const maxTop=Math.max(0,nextScrollEl.scrollHeight-nextScrollEl.clientHeight);
  const targetTop=sameView?Math.min(prevScrollTop,maxTop):0;
  const prevBeh=nextScrollEl.style.scrollBehavior;
  nextScrollEl.style.scrollBehavior='auto';
  nextScrollEl.scrollTop=targetTop;
  nextScrollEl.style.scrollBehavior=prevBeh;
 };
 restoreScroll();
 if(dockTab==='leaderboard'){leaderboardUi.renderInto($('#dock-leaderboard-mount'),{compact:true}).then(()=>{if(sameView)restoreScroll()})}
 else leaderboardUi.clearInlineMount();
 bindPanelScrollCue();

 if(!focus&&previousAction)panel.querySelector(`[data-act="${previousAction}"]:not(:disabled)`)?.focus({preventScroll:true});
 else if(!focus&&prevSetting)panel.querySelector(`[data-dock-setting="${prevSetting}"]:not(:disabled)`)?.focus({preventScroll:true});
 if(focus){const title=panel.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true})}if(innerWidth<=960){if(sceneCollapsed)panel.scrollIntoView({block:'start'});else window.scrollTo({top:0})}}
 else if(sameView&&(innerWidth<=960||document.documentElement.dataset.layout!=='desktop')&&Math.abs(window.scrollY-prevWindowY)>1){
  window.scrollTo({top:prevWindowY,behavior:'instant'});
 }
 lastRenderPhase=s.phase;lastRenderDockTab=dockTab;lastRenderBook=s.book;lastRenderLocked=curLocked;
 world?.setState({...s,atHome,phase:atHome?'goal':s.phase,product:o.items[0].product,basket:s.packed,packed:totalPacked(),lang});
}

function node(id){
  if(s.phase!=='route'||busy||!passed(marks(s.stageErrors?.route||0)))return;
  const idx=s.path.indexOf(id);
  if(idx!==-1){
    if(idx===s.path.length-1&&s.path.length>1){s.path.pop();audio.play('undo')}
    else if(idx<s.path.length-1){s.path=s.path.slice(0,idx+1);audio.play('undo')}
    feedback=null;render();return;
  }
  const a=s.path.at(-1);
  if(a===s.map.end){
    audio.play('error');
    notice('Destination reached. Click Undo or re-click a green vertex/road to edit.','Destinasi dicapai. Klik Undur atau klik semula bucu/jalan hijau untuk ubah.',true);
  }else if(!hasEdgeBetween(s.map,a,id)){
    audio.play('error');
    notice('No direct road exists. Choose an adjacent node.','Tiada jalan terus. Pilih bucu bersebelahan.',true);
  }else if(mapStep(s.map,a,id)===null){
    audio.play('error');
    notice('One-way street: follow the arrow direction.','Jalan sehala: ikut arah anak panah.',true);
  }else{
    s.path.push(id);feedback=null;audio.play('routeStep');
  }
  render();
}
function routeEdge(edgeIdx){
  if(s.phase!=='route'||busy||!passed(marks(s.stageErrors?.route||0)))return;
  const e=s.map.edges[edgeIdx];if(!e)return;
  for(let j=1;j<s.path.length;j++){
    const u=s.path[j-1],v=s.path[j];
    if((e.a===u&&e.b===v)||(!e.oneWay&&e.b===u&&e.a===v)){
      s.path=s.path.slice(0,j);feedback=null;audio.play('undo');render();return;
    }
  }
  const cur=s.path.at(-1);
  const next=e.a===cur?e.b:e.b===cur?e.a:null;
  if(next)node(next);
  else{audio.play('error');notice('No direct road exists from your current node. Choose an adjacent road or node.','Tiada jalan terus dari bucu semasa. Pilih jalan atau bucu bersebelahan.',true);render()}
}
function edge(i){if(s.phase!=='tree'||busy||!passed(marks(s.stageErrors?.tree||0)))return;const added=!s.selected.includes(i);s.selected=added?[...s.selected,i]:s.selected.filter(x=>x!==i);audio.play(added?'edgeSelect':'edgeDeselect');feedback=null;render()}

panel.addEventListener('input',event=>{
  const key=event.target?.dataset?.auditAns;
  if(!key)return;
  s.auditValues??={};
  s.auditValues[key]=event.target.value===''?null:Number(event.target.value);
});
panel.addEventListener('keydown',event=>{
  if(event.key!=='Enter'&&event.key!==' ')return;
  const sgEdge=event.target?.closest?.('.gg-edge[data-sg-svg-edge]');
  if(!sgEdge)return;
  event.preventDefault();
  sgEdge.dispatchEvent(new MouseEvent('click',{bubbles:true}));
});
panel.addEventListener('click',event=>{
 const dt=event.target.closest('[data-dock-tab]');
 if(dt){
  const nextTab=dt.dataset.dockTab;
  dockTab=['guide','settings','leaderboard'].includes(nextTab)?nextTab:'task';
  if(dockTab==='guide')dockGuidePage=Math.max(0,phases.indexOf(s.phase));
  panelCollapsed=false;
  audio.play('click');
  applyPanelState(true);
  render(true);
  return;
 }
 const dg=event.target.closest('[data-dock-guide]');
 if(dg){
  const v=dg.dataset.dockGuide;
  if(v==='prev')dockGuidePage=Math.max(0,dockGuidePage-1);
  else if(v==='next')dockGuidePage=Math.min(LESSONS.length-1,dockGuidePage+1);
  else dockGuidePage=Math.max(0,Math.min(LESSONS.length-1,Number(v)||0));
  audio.play('click');
  render();
  return;
 }
 const ds=event.target.closest('[data-dock-setting]');
 if(ds){
  const actKey=ds.dataset.dockSetting;
  if(actKey==='theme'){toggleTheme();return}
  if(actKey==='lang'){setLanguage(lang==='en'?'bm':'en');return}
  if(actKey==='view'){viewMode=nextViewMode(viewMode);try{localStorage.setItem('shop-route-view-mode',viewMode)}catch{}audio.play('click');render();return}
  if(actKey==='fullscreen'){toggleFullscreen();return}
  if(actKey==='3d'){sceneCollapsed=!sceneCollapsed;audio.play('click');render();return}
  if(actKey==='privacy'){toggleLeaderboardPrivacy();return}
 }
 const rn=event.target.closest('[data-route-node]');if(rn&&!busy){node(rn.dataset.routeNode);return}
 const re=event.target.closest('[data-route-edge]');if(re&&!busy){routeEdge(Number(re.dataset.routeEdge));return}
 const sgSvg=event.target.closest('[data-sg-svg-edge]');
 if(sgSvg&&!busy&&s.phase==='subgraph'&&passed(marks(s.stageErrors?.subgraph||0))){
  const idx=Number(sgSvg.dataset.sgSvgEdge);
  s.subgraphSelected??=[];
  const adding=!s.subgraphSelected.includes(idx);
  s.subgraphSelected=adding?[...s.subgraphSelected,idx]:s.subgraphSelected.filter(x=>x!==idx);
  audio.play(adding?'edgeSelect':'edgeDeselect');
  feedback=null;
  render();
  return;
 }
 const b=event.target.closest('[data-act]');if(!b||b.disabled||busy)return;const a=b.dataset.act,o=s.order,m=s.map;feedback=null;
 if(a==='repeat-shift'){audio.stopVan(false);generation++;busy=false;const diff=difficultyForDay(s.day);s={day:s.day,bank:s.bank,carriedScore:s.carriedScore,seed:s.seed,order:s.order,map:s.map,phase:'goal',packed:{},budgetChecked:false,path:[m.start],auditPuzzle:generateDegreeAuditCase({map:s.map,seed:s.seed,difficulty:diff}),auditValues:{},subgraphPuzzle:generateSubgraphCase({map:s.map,seed:(s.seed+17)>>>0,difficulty:diff}),subgraphSelected:[],selected:[],points:{},miss:{},attempts:{},stageErrors:{},stageMarks:{},goal:false,book:0,done:false};calculator?.resetShift?.();audio.play('shopOpen');enter('goal');showShiftBanner();return}
 if(a==='retry-stage'){const key=stageKey();applyStageRetry(s,key);if(key==='route')s.path=[m.start];if(key==='graphAudit')s.auditValues={};if(key==='subgraph')s.subgraphSelected=[];if(key==='tree')s.selected=[];if(key==='order'){s.packed={};s.budgetChecked=false}notice('Stage reset to 1000/1000 for this retry. First-attempt check remains marked for review.','Peringkat ditetapkan semula ke 1000/1000 untuk percubaan ulang ini. Semakan percubaan pertama kekal bertanda ulang kaji.');audio.play('shopOpen');render(true);return}
 if(!passed(marks(s.stageErrors?.[stageKey()]||0))&&a!=='workshop'&&a!=='leaderboard'&&a!=='open-gg-audit'&&a!=='open-gg-subgraph')return;
 if(a==='mission'){openMission();return}
 if(a==='open-gg-audit'){graphGamesDesk.open('degreeAudit',difficultyForDay(s.day));return}
 if(a==='open-gg-subgraph'){graphGamesDesk.open('subgraph',difficultyForDay(s.day));return}
 if(a==='workshop'){guide.open(s.phase,true,true);return}
 if(a==='leaderboard'){leaderboardUi.open(b);return}
 if(a.startsWith('goal')){
  const l=shiftLedger(o,m.optimal.km);
  mark('goal',a==='goal0');
  if(a==='goal0'){audio.play('success');enter('order');syncLeaderboardProgress();return}
  audio.play(passed(marks(s.stageErrors?.goal||0))?'error':'shiftFail');
  notice(`Use a measurable amount and a deadline: ${rm(l.reserve)} per shift × 10 shifts.`,`Gunakan jumlah yang boleh diukur dan tempoh masa: ${rm(l.reserve)} setiap syif × 10 syif.`,true);
 }
 else if(a==='pack-undo'){
  const last=o.items.map(it=>it.product).reverse().find(k=>(s.packed[k]||0)>0);
  if(last){s.packed[last]--;audio.play('undo')}
 }
 else if(a.startsWith('pack-')){
  const product=a.slice(5), line=o.items.find(it=>it.product===product);
  if(!line){penalize('order');audio.play(passed(marks(s.stageErrors?.order||0))?'error':'shiftFail');notice('That fruit is not on this order. Check the order list.','Buah ini tiada dalam pesanan. Semak senarai pesanan.',true)}
  else if((s.packed[product]||0)>=line.qty){penalize('order');audio.play(passed(marks(s.stageErrors?.order||0))?'error':'shiftFail');notice(`You already packed all ${line.qty} ${fruit(product)}.`,`Anda sudah membungkus kesemua ${line.qty} ${fruit(product)}.`,true)}
  else{s.packed[product]=(s.packed[product]||0)+1;if(isOrderPacked()){audio.play('success');notice('All fruits packed! Now confirm the wholesale stock payment below.','Semua buah dibungkus! Sahkan jumlah bayaran stok borong di bawah.')}else audio.play('pack')}
 }
 else if(a.startsWith('budget-')){
  const ok=a==='budget-correct';mark('order',ok);
  if(ok){s.budgetChecked=true;audio.play('cashRegister');notice(`Wholesale budget verified (${rm(o.stockPaid)}). Ready to seal the crate!`,`Bajet stok borong disahkan (${rm(o.stockPaid)}). Sedia untuk menutup bungkusan!`)}
  else{audio.play(passed(marks(s.stageErrors?.order||0))?'error':'shiftFail');if(a==='budget-cogs')notice('Include the unsold reserve units too—cash pays for all stock bought, though unsold fruit remains inventory asset.','Kira unit simpanan juga—tunai membayar semua stok yang dibeli, walaupun baki stok kekal sebagai aset inventori.',true);
  else notice('Retail sales revenue is not procurement cost. Sum (quantity + 1 reserve) × wholesale cost per fruit.','Hasil jualan bukan kos belian. Jumlahkan (kuantiti + 1 simpanan) × kos borong setiap buah.',true)}
 }
 else if(a==='seal'){s.stageMarks??={};if(!Number.isFinite(s.stageMarks.order))s.stageMarks.order=marks(s.stageErrors?.order||0);audio.play('seal');enter('route');syncLeaderboardProgress();return}
 else if(a.startsWith('node-'))return node(a.slice(5));
 else if(a==='undo'){if(s.path.length>1){s.path.pop();audio.play('undo')}}
 else if(a==='drive'){
  const cmp=compareRoute(m,s.path,o.rate);
  mark('route',cmp.isOptimal);
  if(!cmp.isOptimal){
   audio.play(passed(marks(s.stageErrors?.route||0))?'error':'shiftFail');
   notice(`Your route took ${cmp.actualKm} km. An alternate route through vertex ${cmp.pivot} (d(${cmp.pivot}) = ${cmp.pivotDegree}) takes ${cmp.optimalKm} km, saving ${cmp.kmGap} km (${rm(cmp.fuelDiff)} in fuel). Undo and compare.`,`Laluan anda mengambil ${cmp.actualKm} km. Laluan alternatif melalui bucu ${cmp.pivot} (d(${cmp.pivot}) = ${cmp.pivotDegree}) hanya ${cmp.optimalKm} km, menjimatkan ${cmp.kmGap} km (${rm(cmp.fuelDiff)} bahan api). Undur dan bandingkan.`,true);
   render();return;
  }
  busy=true;const token=generation;audio.startVan();render();const done=()=>{if(token!==generation){audio.stopVan(false);return}busy=false;audio.stopVan(true);enter('graphAudit');syncLeaderboardProgress()};if(world)world.drive([...s.path],done);else done();return;
 }
 else if(a==='check-audit'){
  const res=gradeDegreeAudit(s.auditPuzzle,s.auditValues);mark('graphAudit',res.ok);
  if(res.ok){audio.play('success');enter('subgraph');syncLeaderboardProgress();return}
  audio.play(passed(marks(s.stageErrors?.graphAudit||0))?'error':'shiftFail');
  const wrongEn=s.auditPuzzle.fieldOrder.filter(k=>!res.fields[k]).map(k=>fieldPrompt(k,s.auditPuzzle.hub,'en'));
  const wrongBm=s.auditPuzzle.fieldOrder.filter(k=>!res.fields[k]).map(k=>fieldPrompt(k,s.auditPuzzle.hub,'bm'));
  notice(`Recheck: ${wrongEn.join(', ')}. Every open edge adds 2 to Σd(v).`,`Semak semula: ${wrongBm.join(', ')}. Setiap tepi terbuka menyumbang 2 kepada Σd(v).`,true);
 }
 else if(a.startsWith('sg-edge-')){
  const idx=Number(a.slice(8));
  s.subgraphSelected??=[];
  const adding=!s.subgraphSelected.includes(idx);
  s.subgraphSelected=adding?[...s.subgraphSelected,idx]:s.subgraphSelected.filter(x=>x!==idx);
  audio.play(adding?'edgeSelect':'edgeDeselect');
 }
 else if(a==='check-subgraph'){
  const res=gradeSubgraphCase(s.subgraphPuzzle,s.subgraphSelected);mark('subgraph',res.ok);
  if(res.ok){audio.play('success');enter('tree');syncLeaderboardProgress();return}
  audio.play(passed(marks(s.stageErrors?.subgraph||0))?'error':'shiftFail');
  notice(res.explanation.en,res.explanation.bm,true);
 }
 else if(a.startsWith('edge-'))return edge(Number(a.slice(5)));
 else if(a==='tree'){
  const ok=isValidSpanningTree(m,s.selected);mark('tree',ok);
  if(ok){audio.play('success');enter('ledger');syncLeaderboardProgress();return}
  audio.play(passed(marks(s.stageErrors?.tree||0))?'error':'shiftFail');
  const need=Object.keys(m.nodes).length-1;
  notice(`A tree must reach every vertex using exactly ${need} edges. Remove a cycle or reconnect a missing vertex.`,`Pokok mesti menghubungkan setiap bucu dengan tepat ${need} tepi. Buang kitaran atau sambungkan bucu yang tertinggal.`,true);
 }
 else if(a.startsWith('book-')){
  const ok=a==='book-correct';mark(s.book===0?'cash':'save',ok);
  if(ok){
    if(s.book===1){
      const shiftPassed=evaluateShift(s).shiftPassed;
      audio.play(shiftPassed?'shiftComplete':'shiftFail');
      enter('result');
      syncLeaderboardProgress({shiftPassed});
      return;
    }
    audio.play('cashRegister');s.book=1;
    render();
    syncLeaderboardProgress();
    return;
  }
  else{
    audio.play(passed(marks(s.stageErrors?.[stageKey()]||0))?'error':'shiftFail');
    if(!s.book)notice('Cash flow = all cash received − all cash paid. Unsold stock still used cash.','Aliran tunai = semua penerimaan tunai − semua bayaran tunai. Stok yang belum dijual tetap menggunakan tunai.',true);
    else notice('Add sales and kiosk-space rent received, then divide by ten.','Jumlahkan hasil jualan dan sewa tapak kiosk yang diterima, kemudian bahagikan dengan sepuluh.',true);
  }
 }
 else if(a==='next'&&s.phase==='result'&&evaluateShift(s).shiftPassed){
  const prev=s;generation++;s=fresh(s.day+1,s.bank+shiftLedger(o,mapDistance(m,s.path)).reserve,earnedScore(s),prev);calculator?.resetShift?.();audio.play('shopOpen');enter('goal');showShiftBanner();syncLeaderboardProgress();return;
 }
 render();
});

const audio=createAudioController({language:()=>lang});
const calculator=createCalculatorUi({language:()=>lang,onSfx:n=>audio?.play?.(n)});
const openAdaptive=adaptiveDesk(()=>lang,n=>audio?.play?.(n),calculator);
$('#adaptive-practice').onclick=openAdaptive;
const openMission=dispatchDesk(()=>lang,n=>audio?.play?.(n));$('#chapter-mission').onclick=openMission;
const graphGamesDesk=createGraphGamesDesk({getLang:()=>lang,onSfx:n=>audio?.play?.(n)});
$('#game-degree-audit')?.addEventListener('click',()=>graphGamesDesk.open('degreeAudit','easy'));
$('#game-subgraph-builder')?.addEventListener('click',()=>graphGamesDesk.open('subgraph','easy'));
const guide=createFieldbook({language:()=>lang,getMap:()=>s.map,onSfx:n=>audio?.play?.(n)});

let bannerTimer=null, dayPulseTimer=null;
const shiftBanner=document.createElement('div');
shiftBanner.id='shift-banner';
shiftBanner.className='shift-banner';
shiftBanner.setAttribute('role','status');
shiftBanner.setAttribute('aria-live','polite');
shiftBanner.hidden=true;
document.body.append(shiftBanner);

function hideShiftBanner(){
  clearTimeout(bannerTimer);
  clearTimeout(dayPulseTimer);
  bannerTimer=null;
  dayPulseTimer=null;
  shiftBanner.hidden=true;
  shiftBanner.innerHTML='';
  $('#day')?.classList.remove('day-pop');
}

function showShiftBanner(){
  clearTimeout(bannerTimer);
  clearTimeout(dayPulseTimer);
  const copy=shiftBannerCopy({day:s.day,skinName:skinLabel(s.map.skin),lang});
  shiftBanner.innerHTML=`<div class="shift-banner-card">
    <span class="shift-banner-badge"><span class="shift-banner-bell" aria-hidden="true">🔔</span> ${copy.badge.replace(/^🔔\s*/,'')}</span>
    <strong class="shift-banner-title">${copy.title}</strong>
    <span class="shift-banner-sub">${copy.subtitle}</span>
  </div>`;
  shiftBanner.hidden=false;
  const card=shiftBanner.querySelector('.shift-banner-card');
  if(card){void card.offsetWidth;card.classList.add('is-animating')}
  const dayEl=$('#day');
  if(dayEl){
    dayEl.classList.remove('day-pop');
    void dayEl.offsetWidth;
    dayEl.classList.add('day-pop');
  }
  dayPulseTimer=setTimeout(()=>$('#day')?.classList.remove('day-pop'),950);
  bannerTimer=setTimeout(hideShiftBanner,2600);
}

// Unified Escape / Pause / Settings Game Menu (appended after #fieldbook to keep dialog order clean)
let menuTab='menu', menuSourceEl=null, restoreMenuFocus=true;
const gameMenu=document.createElement('dialog');
gameMenu.id='game-menu';
gameMenu.className='game-menu-dialog';
gameMenu.setAttribute('aria-labelledby','game-menu-title');
gameMenu.innerHTML=`
  <div class="book-head">
    <strong id="game-menu-title">Menu permainan</strong>
    <div class="book-tools">
      <button type="button" id="menu-tab-main" aria-pressed="true">Menu</button>
      <button type="button" id="menu-tab-settings" aria-pressed="false">Tetapan</button>
      <button type="button" id="menu-close">Tutup</button>
    </div>
  </div>
  <div class="book-body game-menu-body">
    <div id="menu-pane-main" class="game-menu-pane">
      <div id="menu-player-card" class="menu-player-card" hidden>
        <strong id="menu-player-name"></strong>
        <span id="menu-player-score"></span>
      </div>
      <div class="game-menu-stack">
        <button type="button" id="menu-resume" class="primary" hidden></button>
        <button type="button" id="menu-open-settings"></button>
        <button type="button" id="fullscreen-btn"></button>
        <button type="button" id="help" data-en="How to play" data-bm="Cara bermain">Cara bermain</button>
        <button type="button" id="menu-leaderboard"></button>
        <button type="button" id="restart" hidden data-en="Restart shift" data-bm="Mula semula syif">Mula semula syif</button>
        <button type="button" id="to-menu" hidden data-bm="Menu utama" data-en="Main menu">Menu utama</button>
        <button type="button" id="menu-login" hidden></button>
        <button type="button" id="menu-logout" hidden></button>
      </div>
      <p class="menu-credit"><small>CSC536 · <span data-en="Form 4 Mathematics · Chapters 5 &amp; 10" data-bm="Matematik Tingkatan 4 · Bab 5 &amp; 10">Matematik Tingkatan 4 · Bab 5 &amp; 10</span></small></p>
    </div>
    <div id="menu-pane-settings" class="game-menu-pane" hidden>
      <section class="settings-section">
        <h3 id="settings-display-head"></h3>
        <div class="settings-row-grid">
          <div class="settings-item">
            <span id="settings-theme-label"></span>
            <button id="settings-theme-btn" type="button"></button>
          </div>
          <div class="settings-item">
            <span id="settings-lang-label"></span>
            <button id="lang" type="button">EN</button>
          </div>
          <div class="settings-item">
            <span id="settings-view-label"></span>
            <button id="view-mode" type="button" class="view-mode-btn"></button>
          </div>
          <div class="settings-item">
            <span id="settings-screen-label"></span>
            <button id="settings-fullscreen-btn" type="button"></button>
          </div>
          <div class="settings-item" id="settings-3d-row">
            <span id="settings-3d-label"></span>
            <button id="settings-3d-btn" type="button"></button>
          </div>
          <div class="settings-item" id="settings-privacy-row" hidden>
            <span id="settings-privacy-label"></span>
            <button id="settings-privacy-btn" type="button"></button>
          </div>
        </div>
      </section>
      <section class="settings-section">
        <div class="settings-audio-head">
          <h3 id="settings-audio-head"></h3>
          <button id="audio-btn" type="button" class="audio-btn"></button>
        </div>
        <div id="game-menu-audio"></div>
      </section>
      <div class="actions game-menu-foot-actions">
        <button type="button" id="menu-back"></button>
        <button type="button" id="menu-settings-close" class="primary"></button>
      </div>
    </div>
  </div>`;
document.body.append(gameMenu);

function syncGameMenu(){
  const hudBtn=$('#game-menu-btn');
  if(hudBtn){
    const lbl=gameMenuButtonLabel(lang);
    hudBtn.textContent=lbl.text;
    hudBtn.setAttribute('aria-label',lbl.ariaLabel);
    hudBtn.setAttribute('aria-expanded',String(gameMenu.open));
  }
  const inSettings=menuTab==='settings';
  const titleEl=$('#game-menu-title');
  if(titleEl)titleEl.textContent=inSettings?t('Settings','Tetapan'):t('Game menu','Menu permainan');
  $('#menu-tab-main').textContent=t('Menu','Menu');
  $('#menu-tab-main').setAttribute('aria-pressed',String(!inSettings));
  $('#menu-tab-settings').textContent=t('Settings','Tetapan');
  $('#menu-tab-settings').setAttribute('aria-pressed',String(inSettings));
  $('#menu-close').textContent=t('Close','Tutup');
  $('#menu-close').setAttribute('aria-label',t('Close game menu (Esc)','Tutup menu permainan (Esc)'));
  $('#menu-pane-main').hidden=inSettings;
  $('#menu-pane-settings').hidden=!inSettings;

  const signed=profiles.signedIn();
  const card=$('#menu-player-card');
  if(card){
    card.hidden=!signed;
    if(signed){
      $('#menu-player-name').textContent=profiles.name();
      $('#menu-player-score').textContent=t(`Score: ${earnedScore(s).toLocaleString('en-MY')}`,`Skor: ${earnedScore(s).toLocaleString('ms-MY')}`);
    }
  }
  $('#menu-resume').hidden=atHome;
  $('#menu-resume').textContent=t('Resume game','Sambung permainan');
  $('#menu-open-settings').textContent=t('Settings (Theme, Audio, Language, Display)','Tetapan (Tema, Bunyi, Bahasa, Paparan)');
  $('#menu-leaderboard').textContent=t('Leaderboard','Papan pendahulu');
  const fsSupported=Boolean(document.documentElement.requestFullscreen);
  const fsText=fullscreenLabel(Boolean(document.fullscreenElement),lang);
  ['#fullscreen-btn','#settings-fullscreen-btn'].forEach(sel=>{
    const el=$(sel);if(!el)return;
    el.hidden=!fsSupported;
    el.textContent=fsText;
  });
  $('#menu-login').hidden=signed;
  $('#menu-login').textContent=t('Login / Register','Log masuk / Daftar');
  $('#menu-logout').hidden=!signed;
  $('#menu-logout').textContent=t('Log out','Log keluar');

  $('#settings-display-head').textContent=t('Appearance, Language & Display','Tema, Bahasa & Paparan');
  $('#settings-theme-label').textContent=t('Theme','Tema warna');
  $('#settings-lang-label').textContent=t('Language','Bahasa');
  $('#settings-view-label').textContent=t('Screen layout','Mod paparan');
  $('#settings-screen-label').textContent=t('Window','Skrin');
  $('#settings-3d-label').textContent=t('3D Scene','Paparan 3D');
  const s3dRow=$('#settings-3d-row');
  if(s3dRow)s3dRow.hidden=atHome;
  const s3dBtn=$('#settings-3d-btn');
  if(s3dBtn){
    const lbl=sceneToggleLabel(sceneCollapsed,lang);
    s3dBtn.textContent=lbl.text;
    s3dBtn.setAttribute('aria-label',lbl.ariaLabel);
    s3dBtn.setAttribute('aria-pressed',String(sceneCollapsed));
  }
  const sprRow=$('#settings-privacy-row'),sprBtn=$('#settings-privacy-btn'),sprLbl=$('#settings-privacy-label');
  if(sprRow&&sprBtn&&sprLbl){
    sprRow.hidden=!signed;
    sprBtn.disabled=!signed;
    sprLbl.textContent=t('Leaderboard name','Nama di papan pendahulu');
    if(signed){
      const vis=profiles.showName();
      sprBtn.textContent=vis?t('Name visible','Nama dipaparkan'):t('Name hidden','Nama disembunyikan');
      sprBtn.setAttribute('aria-pressed',String(!vis));
    }
  }
  $('#settings-audio-head').textContent=t('Audio & Volume','Bunyi & Kelantangan');
  $('#menu-back').textContent=t('Back to menu','Kembali ke menu');
  $('#menu-settings-close').textContent=t('Done','Selesai');
  $('#lang').textContent=t('Bahasa Melayu','English');
  $('#lang').setAttribute('aria-label',t('Tukar kepada Bahasa Melayu','Switch to English'));
  document.querySelectorAll('#game-menu [data-en][data-bm]').forEach(el=>el.textContent=el.dataset[lang]);
  applyTheme();
  audio.paintButton();
  audio.mountControls($('#game-menu-audio'));
  applyViewMode();
}

function openGameMenu(tab='menu',triggerEl=null){
  menuSourceEl=triggerEl??$('#game-menu-btn')??document.activeElement;
  menuTab=tab==='settings'?'settings':'menu';
  restoreMenuFocus=true;
  audio.unlock();
  audio.play('modalOpen');
  syncGameMenu();
  if(!gameMenu.open)gameMenu.showModal();
  const focusSel=menuTab==='settings'?'#settings-theme-btn':atHome?'#menu-open-settings':'#menu-resume';
  gameMenu.querySelector(focusSel)?.focus({preventScroll:true});
}

function closeGameMenu({restoreFocus=true,silent=false}={}){
  if(!gameMenu.open)return;
  restoreMenuFocus=restoreFocus;
  if(!silent)audio.play('modalClose');
  gameMenu.close();
}

async function toggleFullscreen(){
  audio.play('click');
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen?.();
  }catch{}
  syncGameMenu();
  if(!atHome&&dockTab==='settings')render();
}

gameMenu.addEventListener('close',()=>{
  const hudBtn=$('#game-menu-btn');
  if(hudBtn)hudBtn.setAttribute('aria-expanded','false');
  if(restoreMenuFocus)menuSourceEl?.focus?.();
  restoreMenuFocus=true;
});
document.addEventListener('fullscreenchange',()=>{syncGameMenu();if(!atHome&&dockTab==='settings')render()});

async function toggleLeaderboardPrivacy(){
  if(!profiles.signedIn())return;
  const next=!profiles.showName();
  profiles.setShowName(next);
  await leaderboardClient.setPrivacy({showName:next},profiles.session());
  audio.play('click');
  syncGameMenu();
  await leaderboardUi.refresh();
  if(!atHome&&dockTab==='settings')render();
}

$('#theme-toggle').onclick=toggleTheme;
$('#settings-theme-btn').onclick=toggleTheme;
$('#settings-privacy-btn').onclick=toggleLeaderboardPrivacy;
$('#panel-toggle').onclick=togglePanel;
$('#game-menu-btn').onclick=e=>openGameMenu('menu',e.currentTarget);
$('#home-settings').onclick=e=>openGameMenu('settings',e.currentTarget);
$('#home-leaderboard').onclick=e=>leaderboardUi.open(e.currentTarget);
$('#menu-leaderboard').onclick=()=>{closeGameMenu({restoreFocus:false,silent:true});leaderboardUi.open($('#game-menu-btn'))};
$('#menu-tab-main').onclick=()=>{menuTab='menu';audio.play('click');syncGameMenu();$('#menu-pane-main button:not([hidden])')?.focus({preventScroll:true})};
$('#menu-tab-settings').onclick=()=>{menuTab='settings';audio.play('click');syncGameMenu();$('#settings-theme-btn')?.focus({preventScroll:true})};
$('#menu-open-settings').onclick=()=>{menuTab='settings';audio.play('click');syncGameMenu();$('#settings-theme-btn')?.focus({preventScroll:true})};
$('#menu-back').onclick=()=>{menuTab='menu';audio.play('click');syncGameMenu();$('#menu-pane-main button:not([hidden])')?.focus({preventScroll:true})};
$('#menu-close').onclick=()=>closeGameMenu();
$('#menu-settings-close').onclick=()=>closeGameMenu();
$('#menu-resume').onclick=()=>closeGameMenu();
$('#fullscreen-btn').onclick=toggleFullscreen;
$('#settings-fullscreen-btn').onclick=toggleFullscreen;
$('#settings-3d-btn').onclick=()=>{sceneCollapsed=!sceneCollapsed;audio.play('click');applyViewMode();syncGameMenu()};
$('#menu-login').onclick=()=>{closeGameMenu({restoreFocus:false,silent:true});$('#login')?.click()};
$('#menu-logout').onclick=()=>{closeGameMenu({restoreFocus:false,silent:true});$('#logout')?.click()};

function setLanguage(nextLang){
  lang=nextLang==='en'?'en':'bm';
  try{localStorage.setItem('shop-route-lang',lang)}catch{}
  audio.play('click');
  render();
  calculator?.refreshLang?.();
  leaderboardUi.refresh();
  loaderUi.refreshLang();
  graphGamesDesk.refresh();
}
$('#home-lang-switch')?.addEventListener('click',e=>{
  const btn=e.target.closest('[data-home-lang]');
  if(btn)setLanguage(btn.dataset.homeLang);
});
$('#lang').addEventListener('click',()=>setLanguage(lang==='en'?'bm':'en'));
$('#view-mode').addEventListener('click',()=>{viewMode=nextViewMode(viewMode);try{localStorage.setItem('shop-route-view-mode',viewMode)}catch{}audio.play('click');applyViewMode();syncGameMenu()});
$('#toggle-scene').addEventListener('click',()=>{sceneCollapsed=!sceneCollapsed;audio.play('click');applyViewMode();syncGameMenu()});
window.addEventListener('resize',applyViewMode);
window.visualViewport?.addEventListener?.('resize',applyViewMode);
if(typeof ResizeObserver==='function')new ResizeObserver(applyViewMode).observe(document.documentElement);
['(max-width: 640px)','(max-width: 960px)'].forEach(q=>window.matchMedia?.(q)?.addEventListener?.('change',applyViewMode));

window.addEventListener('keydown',e=>{
  const openDlg=document.querySelector('dialog[open]');
  if(loaderUi.isVisible()&&!openDlg)return;
  if(e.key==='Escape'){
    if(calculator?.isOpen?.()){e.preventDefault();calculator.close({restoreFocus:true});return}
    const action=shouldToggleGameMenuOnEscape({activeDialogId:openDlg?.id||openDlg?.className||'',menuOpen:gameMenu.open});
    if(action==='open'){e.preventDefault();openGameMenu('menu')}
    else if(action==='close'){e.preventDefault();closeGameMenu()}
    return;
  }
  const tag=document.activeElement?.tagName;
  const inInput=tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||Boolean(document.activeElement?.isContentEditable);
  if(shouldTogglePanelOnKey({key:e.key,inInput,hasOpenDialog:Boolean(openDlg),atHome,layout:document.documentElement.dataset.layout||'desktop'})){
    e.preventDefault();
    togglePanel();
  }
});

$('#restart').addEventListener('click',()=>{if(!confirm(t('Start over at day 1 and reset your score and emergency fund?','Mula semula pada hari pertama dan tetapkan semula skor serta dana kecemasan?')))return;closeGameMenu({restoreFocus:false,silent:true});audio.stopVan(false);generation++;busy=false;dockTab='task';s=fresh(1,0,0,s);calculator?.resetShift?.();audio.play('shopOpen');enter('goal');showShiftBanner()});
$('#calc-toggle-btn')?.addEventListener('click',e=>calculator.toggle(e.currentTarget));
$('#audio-btn').onclick=()=>{audio.toggleMute();if(!audio.state().muted)audio.play('click');syncGameMenu()};
$('#login')?.addEventListener('click',()=>audio.play('click'));
$('#logout')?.addEventListener('click',()=>audio.play('click'));
$('#help').onclick=()=>{closeGameMenu({restoreFocus:false,silent:true});guide.open(atHome?'goal':s.phase,false,!atHome)};$('#home-guide').onclick=()=>guide.open('goal',false,false);$('#home-lab').onclick=()=>guide.open('route',true,false);
$('#to-menu').onclick=()=>{if(busy)return;hideShiftBanner();calculator?.close?.({restoreFocus:false,silent:true});closeGameMenu({restoreFocus:false,silent:true});atHome=true;dockTab='task';audio.play('click');render();$('#home-title').focus()};$('#start-shift').onclick=()=>{atHome=false;started=true;dockTab='task';audio.play('shopOpen');render(true);if(s.phase==='goal')showShiftBanner()};

window.shopRouteShift=()=>({day:s.day,seed:s.seed,phase:s.phase,order:s.order,map:s.map,packed:s.packed,budgetChecked:s.budgetChecked,path:s.path,auditPuzzle:s.auditPuzzle,subgraphPuzzle:s.subgraphPuzzle,stageMarks:s.stageMarks,stageErrors:s.stageErrors,points:s.points,miss:s.miss,carriedScore:s.carriedScore,earnedScore:earnedScore(s)});
window.shopRouteCalc=()=>calculator.state();
window.shopRouteViewMode=()=>({mode:viewMode,effective:resolveEffectiveLayout(viewMode,document.documentElement.clientWidth||window.innerWidth,document.documentElement.clientHeight||window.innerHeight),sceneCollapsed});
window.shopRouteAudio=()=>audio.state();
window.shopRouteMenu=()=>({open:gameMenu.open,tab:menuTab,fullscreen:Boolean(document.fullscreenElement)});
window.shopRouteTheme=()=>({theme,panelCollapsed,dockTab});
window.shopRouteLeaderboard=()=>({open:leaderboardUi.isOpen(),board:leaderboardUi.board(),mode:leaderboardClient.mode(),signedIn:profiles.signedIn(),showName:profiles.showName(),anonTag:profiles.anonTag()});
window.shopRouteBanner=()=>({visible:!shiftBanner.hidden,text:shiftBanner.textContent.replace(/\s+/g,' ').trim()});
window.shopRouteLoader=()=>loaderUi.state();
window.shopRouteGraphGame=()=>graphGamesDesk.state();
render();
try{const {mountWorld}=await import('./world.js?v=13');world=await mountWorld($('#stage'),{onNode:node,onEdge:edge,onRouteEdge:routeEdge,onAssetProgress:(key,loaded,total)=>{loadingTracker.updateAsset(key,loaded,total);loaderUi.render()},onAssetDone:key=>{loadingTracker.completeAsset(key);loaderUi.render()},onStage:stageName=>{if(stageName==='scenes'){loadingTracker.markScenesBuilt();loaderUi.render()}},onProgress:(i,n)=>{progress=[i,n];$('#scene-status').textContent=t(`Opening models ${i} / ${n}…`,`Memuatkan model ${i} / ${n}…`)}});world.setTheme(theme);loading=false;render();world.renderOnce();loadingTracker.markFirstFrame();loaderUi.render();await loaderUi.complete();window.shopRouteScene=()=>world.summary();render()}catch(e){failed=true;loading=false;console.error('3D scene:',e);loadingTracker.markFailed(String(e?.message||e));loaderUi.showError();render()}
