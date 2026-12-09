import {makeAnonTag} from '../mjs/leaderboard.mjs?v=1';

// Local classroom profiles are scoped to one browser profile and loopback origin.
const prefix='shop-route.profile.v1:';
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const unhex=s=>new Uint8Array(s.match(/../g).map(v=>parseInt(v,16)));
async function verifier(secret,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},key,256))}

export function localProfiles({t,restore,reset,onAuthChange}){
 let id=null,alias='',showOnBoard=true,tag='',token='',warning=false;
 const $=s=>document.querySelector(s), key=n=>prefix+n.toLowerCase();
 function session(){return id?{signedIn:true,isGuest:false,playerId:id,displayName:alias,showName:showOnBoard,anonTag:tag,authToken:token}:{signedIn:false,isGuest:true}}
 function paint(){$('#login').hidden=!!id;$('#logout').hidden=!id;$('#account-note').textContent=id?(warning?t('Save failed. Keep this tab open.','Gagal menyimpan. Jangan tutup tab ini.'):t(`Signed in: ${alias}. Shift autosaves in this browser.`,`Log masuk: ${alias}. Syif disimpan automatik dalam pelayar ini.`)):''}
 function save(s,started){if(!id||!started)return;try{localStorage.setItem(key(id)+':shift',JSON.stringify({v:1,state:s}));warning=false}catch{warning=true}paint()}
 function setShowName(next){
  if(!id||typeof next!=='boolean')return false;
  showOnBoard=next;
  try{
   const raw=localStorage.getItem(key(id));
   if(raw){
    const rec=JSON.parse(raw);
    rec.showName=next;
    rec.anonTag=rec.anonTag||tag||makeAnonTag(id);
    localStorage.setItem(key(id),JSON.stringify(rec));
   }
   warning=false;
  }catch{warning=true}
  paint();
  return true;
 }
 function open(register){
  const d=document.createElement('dialog');
  d.className='account-dialog';
  d.setAttribute('aria-labelledby','account-title');
  const title=register?t('Register','Daftar'):t('Login','Log masuk');
  const privacyField=register?`<label class="account-check"><input type="checkbox" name="showName" checked><span>${t('Show nickname on leaderboard','Tunjuk nama di papan pendahulu')}</span></label>`:'';
  d.innerHTML=`<div class="entry-head"><strong>Shop-and-Route</strong><button type="button" class="form-lang">${t('Bahasa Melayu','English')}</button></div><div class="entry-grid"><form><div class="form-title"><h2 id="account-title">${title}</h2><button type="button" class="cancel" aria-label="${t('Close','Tutup')}">×</button></div><p>${register?t('Create a local player profile. No email needed.','Cipta profil pemain setempat tanpa e-mel.'):t('Continue your saved shift on this computer.','Sambung syif tersimpan pada komputer ini.')}</p><label>${t('Player nickname','Nama samaran pemain')}<input name="alias" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" autocomplete="username" autofocus placeholder="${t('Enter your nickname','Masukkan nama samaran')}" title="${t('3–24 letters, digits or underscores','3–24 huruf, angka atau garis bawah')}"></label><label>${t('Game password','Kata laluan permainan')}<input name="secret" type="password" required minlength="8" maxlength="128" autocomplete="${register?'new-password':'current-password'}" placeholder="${register?t('At least 8 characters','Sekurang-kurangnya 8 aksara'):t('Enter your password','Masukkan kata laluan')}"></label>${privacyField}<p role="status"></p><div class="entry-actions"><button class="primary" type="submit">${register?t('Create profile','Cipta profil'):title}</button><button type="button" id="${register?'back-login':'register'}" class="switch-form">${register?t('Already registered? Log in','Sudah berdaftar? Log masuk'):t('New player? Register','Pemain baharu? Daftar')}</button></div></form><figure><img src="./assets/entry/${register?'route':'shop'}.webp" width="680" height="525" alt="${register?t('Delivery map with weighted roads','Peta penghantaran dengan jalan berpemberat'):t('Isometric grocery shop','Kedai runcit isometrik')}"><figcaption><strong>${register?t('The delivery district','Zon penghantaran'):t('The grocery counter','Kaunter kedai runcit')}</strong><span>${register?'02':'01'} / 02</span></figcaption></figure></div>`;
  document.body.append(d);
  d.addEventListener('close',()=>{d.remove();if(!document.querySelector('dialog[open]')&&!$('#login').hidden)$('#login').focus()},{once:true});
  d.querySelector('.cancel').onclick=()=>d.close();
  d.querySelector('.switch-form').onclick=()=>{d.close();open(!register)};
  const f=d.querySelector('form'),submit=f.querySelector('[type=submit]'),message=f.querySelector('[role=status]');
  d.querySelector('.form-lang').onclick=()=>{const vals=[f.elements.alias.value,f.elements.secret.value,register?Boolean(f.elements.showName?.checked):true];d.close();$('#lang').click();const next=open(register);next.elements.alias.value=vals[0];next.elements.secret.value=vals[1];if(next.elements.showName)next.elements.showName.checked=vals[2]};
  d.showModal();
  f.onsubmit=async e=>{
   e.preventDefault();
   if(submit.disabled)return;
   submit.disabled=true;
   const nick=f.elements.alias.value.trim(),n=nick.toLowerCase(),secret=f.elements.secret.value;
   try{
    let record=JSON.parse(localStorage.getItem(key(n)));
    if(register&&record){message.textContent=t('Nickname already registered. Choose another or log in.','Nama samaran sudah didaftarkan. Pilih nama lain atau log masuk.');return}
    if(register){
     const salt=crypto.getRandomValues(new Uint8Array(16));
     const showPref=f.elements.showName?Boolean(f.elements.showName.checked):true;
     record={alias:nick,salt:hex(salt),hash:await verifier(secret,salt),showName:showPref,anonTag:makeAnonTag(n)};
     if(!d.open)return;
     localStorage.setItem(key(n),JSON.stringify(record));
    }else{
     if(!record||await verifier(secret,unhex(record.salt))!==record.hash){message.textContent=t('Nickname or password is incorrect.','Nama samaran atau kata laluan tidak betul.');return}
     let changed=false;
     if(typeof record.showName!=='boolean'){record.showName=true;changed=true}
     if(!record.anonTag){record.anonTag=makeAnonTag(n);changed=true}
     if(changed)localStorage.setItem(key(n),JSON.stringify(record));
    }
    if(!d.open)return;
    const saved=JSON.parse(localStorage.getItem(key(n)+':shift'));
    id=n;alias=record.alias;showOnBoard=Boolean(record.showName);tag=record.anonTag;token=record.hash;warning=false;
    d.close();
    restore(saved?.v===1?saved.state:null);
    paint();
    onAuthChange?.(session(),saved?.v===1?saved.state:null);
   }catch{message.textContent=t('Local profile storage is unavailable or damaged. Try your usual browser and game address.','Storan profil tidak tersedia atau rosak. Cuba pelayar dan alamat permainan yang biasa digunakan.')}finally{submit.disabled=false}
  };
  return f;
 }
 $('#login').onclick=()=>open(false);
 $('#logout').onclick=()=>{id=null;alias='';showOnBoard=true;tag='';token='';warning=false;reset();paint();onAuthChange?.(session(),null)};
 return {paint,save,signedIn:()=>!!id,isGuest:()=>!id,playerId:()=>id,name:()=>alias,showName:()=>showOnBoard,anonTag:()=>tag,authToken:()=>token,session,setShowName,openLogin:open};
}
