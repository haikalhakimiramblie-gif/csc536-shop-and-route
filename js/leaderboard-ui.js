/** Bilingual Competitive Leaderboard UI (Modal Dialog + Inline Desktop Drawer). */

import {formatAnonName,formatLevelBadge} from '../mjs/leaderboard.mjs?v=1';

function el(tag, className, text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined&&text!==null)node.textContent=String(text);
  return node;
}

export function createLeaderboardUi({client,profiles,language,onSfx,onPrivacyChange}){
  const t=(en,bm)=>language()==='en'?en:bm;
  let activeBoard='mark';
  let inlineMount=null;
  let returnFocusEl=null;
  let renderSeq=0;

  const dialog=document.createElement('dialog');
  dialog.id='leaderboard-dialog';
  dialog.className='leaderboard-dialog';
  dialog.setAttribute('aria-labelledby','leaderboard-title');

  const head=el('div','book-head');
  const title=el('strong');
  title.id='leaderboard-title';
  const closeBtn=el('button','lb-close');
  closeBtn.type='button';
  head.append(title,closeBtn);

  const body=el('div','lb-dialog-body');
  const modalMount=el('div','lb-modal-mount');
  modalMount.style.display='flex';
  modalMount.style.flexDirection='column';
  modalMount.style.flex='1 1 auto';
  modalMount.style.minHeight='0';
  body.append(modalMount);
  dialog.append(head,body);
  document.body.append(dialog);

  closeBtn.onclick=()=>{onSfx?.('modalClose');dialog.close()};
  dialog.addEventListener('close',()=>{
    returnFocusEl?.focus?.();
    returnFocusEl=null;
  });

  function syncDialogHeader(){
    title.textContent=t('Leaderboard','Papan pendahulu');
    closeBtn.textContent=t('Close','Tutup');
    closeBtn.setAttribute('aria-label',t('Close leaderboard (Esc)','Tutup papan pendahulu (Esc)'));
  }

  async function handlePrivacyToggle(){
    if(!profiles.signedIn())return;
    const next=!profiles.showName();
    profiles.setShowName(next);
    await client.setPrivacy({showName:next},profiles.session());
    onSfx?.('click');
    onPrivacyChange?.(next);
    await refresh();
  }

  function buildGuestBanner(){
    const box=el('div','lb-guest-banner');
    box.setAttribute('role','status');
    const copy=el('div','lb-guest-copy');
    copy.append(
      el('strong',null,t('Guest mode is not ranked','Mod tetamu tidak direkodkan')),
      el('span',null,t(
        'Guest progress stays local and the Show/Hide Name privacy control is locked. Log in or register to compete.',
        'Kemajuan tetamu tidak dihantar ke carta dan kawalan papar/sembunyi nama dikunci. Log masuk atau daftar untuk bersaing.'
      ))
    );
    const cta=el('button','lb-guest-cta',t('Login / Register','Log masuk / Daftar'));
    cta.type='button';
    cta.dataset.lb='login';
    cta.onclick=()=>{
      onSfx?.('click');
      if(dialog.open)dialog.close();
      profiles.openLogin?.(false);
    };
    box.append(copy,cta);
    return box;
  }

  function buildPrivacyBar(){
    const lang=language();
    const visible=profiles.showName();
    const anonHandle=formatAnonName(profiles.anonTag(),lang);
    const bar=el('div','lb-privacy-bar');
    const info=el('div','lb-privacy-info');
    const currentDisplay=visible?profiles.name():anonHandle;
    info.append(
      el('strong',null,t(`Displayed as: ${currentDisplay}`,`Dipaparkan sebagai: ${currentDisplay}`)),
      el('span',null,visible
        ?t(`Anonymous ID when hidden: ${anonHandle}`,`ID tanpa nama jika disembunyikan: ${anonHandle}`)
        :t('Your real nickname is hidden from everyone.','Nama samaran sebenar anda disembunyikan daripada semua pemain.')
      )
    );
    const btn=el('button','lb-privacy-btn',visible?t('Hide name','Sembunyikan nama'):t('Show name','Tunjuk nama'));
    btn.type='button';
    btn.dataset.lb='privacy';
    btn.setAttribute('aria-pressed',String(!visible));
    btn.onclick=handlePrivacyToggle;
    bar.append(info,btn);
    return bar;
  }

  function buildRows(boardData){
    const lang=language();
    const loc=lang==='en'?'en-MY':'ms-MY';
    const wrap=el('div','lb-list-wrap');
    if(!boardData.rows.length){
      wrap.append(el('p','lb-empty',t(
        'No ranked shifts yet. Register and complete a stage to claim #1!',
        'Belum ada rekod carta lagi. Daftar dan lengkapkan satu peringkat untuk menduduki #1!'
      )));
      return wrap;
    }
    const ul=el('ol','lb-list');
    for(const row of boardData.rows){
      const li=el('li',row.isSelf?'lb-row is-self':'lb-row');
      li.dataset.playerId=row.playerId;

      const rankClass=row.rank<=3?`lb-rank-badge rank-${row.rank}`:'lb-rank-badge';
      const badge=el('span',rankClass,`#${row.rank}`);

      const player=el('div','lb-player');
      const line=el('div','lb-player-line');
      line.append(el('span','lb-player-name',row.publicName));
      if(row.isSelf)line.append(el('span','lb-self-tag',t('You','Anda')));

      const meta=el('div','lb-meta');
      meta.append(
        el('span','lb-level-pill',formatLevelBadge(row.highestDay,row.highestStage,lang)),
        el('span',null,t(`Accuracy ${row.bestAccuracy}%`,`Ketepatan ${row.bestAccuracy}%`))
      );
      player.append(line,meta);

      const scoreCol=el('div','lb-score-col');
      scoreCol.append(
        el('span','lb-score-val',Number(row.bestScore).toLocaleString(loc)),
        el('span','lb-score-sub',activeBoard==='level'
          ?formatLevelBadge(row.highestDay,row.highestStage,lang)
          :t('marks','markah')
        )
      );

      li.append(badge,player,scoreCol);
      ul.append(li);
    }
    wrap.append(ul);
    return wrap;
  }

  function buildMyRankBar(boardData){
    if(!profiles.signedIn())return null;
    const lang=language();
    const loc=lang==='en'?'en-MY':'ms-MY';
    const bar=el('div','lb-my-rank');
    bar.setAttribute('aria-live','polite');
    if(!boardData.me){
      bar.append(
        el('span',null,t('Your Rank','Kedudukan Anda')),
        el('strong',null,t('Pass 1 stage to rank','Lulus 1 peringkat untuk masuk carta'))
      );
      return bar;
    }
    const me=boardData.me;
    const label=el('span',null,`${t('Your Rank','Kedudukan Anda')}: #${me.rank} / ${boardData.totalPlayers}`);
    const val=el('strong',null,`${me.publicName} · ${Number(me.bestScore).toLocaleString(loc)} · ${formatLevelBadge(me.highestDay,me.highestStage,lang)}`);
    bar.append(label,val);
    return bar;
  }

  async function renderTarget(container,{compact=false}={}){
    if(!container)return;
    const seq=++renderSeq;
    const lang=language();
    const viewerId=profiles.signedIn()?profiles.playerId():null;
    const data=await client.getBoard({board:activeBoard,lang,viewerPlayerId:viewerId,limit:50});
    if(seq!==renderSeq&&!compact)return;

    const root=el('div',compact?'lb-root is-compact':'lb-root');

    const tabs=el('div','lb-tabs');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label',t('Leaderboard categories','Kategori papan pendahulu'));

    const markTab=el('button',null,t('Highest Mark','Markah Tertinggi'));
    markTab.type='button';
    markTab.setAttribute('role','tab');
    markTab.dataset.lbTab='mark';
    markTab.setAttribute('aria-selected',String(activeBoard==='mark'));
    markTab.onclick=()=>{activeBoard='mark';onSfx?.('click');refresh()};

    const levelTab=el('button',null,t('Highest Level','Tahap Tertinggi'));
    levelTab.type='button';
    levelTab.setAttribute('role','tab');
    levelTab.dataset.lbTab='level';
    levelTab.setAttribute('aria-selected',String(activeBoard==='level'));
    levelTab.onclick=()=>{activeBoard='level';onSfx?.('click');refresh()};

    tabs.append(markTab,levelTab);
    root.append(tabs);

    if(profiles.signedIn())root.append(buildPrivacyBar());
    else root.append(buildGuestBanner());

    root.append(buildRows(data));
    const myRank=buildMyRankBar(data);
    if(myRank)root.append(myRank);

    container.replaceChildren(root);
  }

  async function refresh(){
    syncDialogHeader();
    const tasks=[];
    if(dialog.open)tasks.push(renderTarget(modalMount,{compact:false}));
    if(inlineMount&&document.body.contains(inlineMount))tasks.push(renderTarget(inlineMount,{compact:true}));
    await Promise.all(tasks);
  }

  async function open(triggerEl=null){
    returnFocusEl=triggerEl??document.activeElement;
    syncDialogHeader();
    onSfx?.('modalOpen');
    if(!dialog.open)dialog.showModal();
    await renderTarget(modalMount,{compact:false});
    dialog.querySelector('[data-lb-tab]')?.focus({preventScroll:true});
  }

  function close(){
    if(dialog.open)dialog.close();
  }

  async function renderInto(container,{compact=true}={}){
    inlineMount=container;
    await renderTarget(container,{compact});
  }

  function clearInlineMount(){
    inlineMount=null;
  }

  return {
    open,
    close,
    refresh,
    renderInto,
    clearInlineMount,
    isOpen:()=>dialog.open,
    board:()=>activeBoard,
    setBoard:next=>{activeBoard=next==='level'?'level':'mark'}
  };
}
