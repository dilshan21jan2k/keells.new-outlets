/* ============================================================
   KEELLS NEW OUTLET TRACKER — Auth guard
   guardApp() protects an app page: redirects to auth.html when
   signed out, paints the header chip, enforces block/kick in real
   time (incl. timed blocks), and wires the profile menu.
   ============================================================ */

import { auth, onAuthStateChanged, signOut,
         updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "./firebase.js";
import { getUserProfile, saveUserProfile, watchUserProfile, blockState } from "./db.js";

const LS = { name:'kt_name', role:'kt_role', avatar:'kt_avatar', first:'kt_first', last:'kt_last' };
const esc = s => String(s??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function cacheProfile(p){
  try {
    localStorage.setItem(LS.name,  p.displayName || p.firstName || 'User');
    localStorage.setItem(LS.role,  p.role   || '');
    localStorage.setItem(LS.avatar,p.avatar || 'av1');
    localStorage.setItem(LS.first, p.firstName || '');
    localStorage.setItem(LS.last,  p.lastName  || '');
  } catch(_){}
}
export function cachedProfile(){
  try { return {
    displayName: localStorage.getItem(LS.name)  || '',
    role:        localStorage.getItem(LS.role)  || '',
    avatar:      localStorage.getItem(LS.avatar)|| 'av1',
    firstName:   localStorage.getItem(LS.first) || '',
    lastName:    localStorage.getItem(LS.last)  || '',
  }; } catch(_){ return { displayName:'', role:'', avatar:'av1', firstName:'', lastName:'' }; }
}
export function clearProfileCache(){ try { Object.values(LS).forEach(k => localStorage.removeItem(k)); } catch(_){} }

function shortName(p){
  const first=(p.firstName||'').trim(), last=(p.lastName||'').trim();
  if (first) return last ? `${first} ${last[0].toUpperCase()}.` : first;
  const dn=(p.displayName||'').trim(); if(!dn) return 'User';
  const parts=dn.split(/\s+/); return parts.length>1 ? `${parts[0]} ${parts[parts.length-1][0].toUpperCase()}.` : parts[0];
}

export function paintHeader(p){
  const nameEl = document.querySelector('.app-user-name');
  const roleEl = document.querySelector('.app-user-role');
  const avEl   = document.querySelector('.app-user-avatar');
  if (nameEl) nameEl.textContent = shortName(p);
  if (roleEl) roleEl.textContent = p.role || 'Team member';
  if (avEl && window.rfAvatar) avEl.innerHTML = window.rfAvatar(p.avatar||'av1');
}

/* ---- profile menu + edit modal styles ---- */
function injectStyles(){
  if (document.getElementById('kt-auth-css')) return;
  const st=document.createElement('style'); st.id='kt-auth-css';
  st.textContent = `
  .userpill{position:relative;}
  .userpill.open .app-user-btn{border-radius:18px 18px 0 0;border-bottom-color:transparent;background:#fff;}
  .app-user-chev{transition:transform .18s;}
  .userpill.open .app-user-chev{transform:rotate(180deg);}
  .kt-menu{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid var(--border,#e9ece9);border-top:none;
    border-radius:0 0 18px 18px;box-shadow:0 16px 34px rgba(10,40,30,.14);padding:6px;z-index:1200;opacity:0;transform:translateY(-6px);
    pointer-events:none;transition:opacity .16s,transform .16s;}
  .kt-menu.open{opacity:1;transform:translateY(0);pointer-events:auto;}
  .kt-menu button{display:flex;align-items:center;gap:10px;width:100%;border:none;background:none;text-align:left;
    padding:10px 12px;border-radius:9px;font:inherit;font-size:13px;font-weight:600;color:var(--text,#18221e);cursor:pointer;}
  .kt-menu button:hover{background:var(--green-50,#f1f8ee);color:var(--green-dark,#09523f);}
  .kt-menu button.kt-danger:hover{background:#fdecea;color:#c0392b;}
  .kt-menu svg{width:16px;height:16px;}
  .kt-avs-wrap{display:flex;align-items:center;gap:8px;}
  .kt-avs{display:flex;flex-wrap:nowrap;gap:10px;overflow-x:auto;scroll-behavior:smooth;flex:1;padding:4px 2px;scrollbar-width:none;}
  .kt-avs::-webkit-scrollbar{display:none;}
  .kt-avs-nav{flex:0 0 auto;width:32px;height:32px;border-radius:50%;border:1px solid var(--border,#dfe5e1);background:#fff;color:var(--green-dark,#09523f);
    font-size:18px;line-height:1;font-weight:700;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:border-color .14s,background .14s;}
  .kt-avs-nav:hover{border-color:var(--green,#60bb47);background:var(--green-50,#f1f8ee);}
  .kt-av{width:46px;height:46px;border-radius:50%;overflow:hidden;cursor:pointer;border:2px solid transparent;flex:0 0 auto;background:#e7efe9;transition:border-color .12s,transform .12s;}
  .kt-av img{width:100%;height:100%;object-fit:cover;display:block;}
  .kt-av:hover{border-color:var(--green-200,#bfe3c9);transform:translateY(-2px);}
  .kt-av.sel{border-color:var(--green,#60bb47);box-shadow:0 0 0 2px rgba(96,187,71,.25);}
  .kt-ov{position:fixed;inset:0;background:rgba(8,30,22,.22);z-index:1300;display:flex;align-items:center;justify-content:center;
    padding:24px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;pointer-events:none;transition:opacity .18s;}
  .kt-ov.open{opacity:1;pointer-events:auto;}
  .kt-modal{width:min(560px,calc(100vw - 40px));background:#fff;border-radius:18px;padding:24px 30px;
    box-shadow:0 24px 60px rgba(5,30,20,.3);transform:translateY(14px) scale(.985);transition:transform .18s;}
  .kt-ov.open .kt-modal{transform:none;}
  .kt-modal h3{margin:0 0 2px;font-size:18px;}
  .kt-modal .kt-sub{margin:0 0 18px;font-size:12.5px;color:var(--text-muted,#6c7771);}
  .kt-field{margin-bottom:12px;}
  .kt-field label{display:block;font-size:11.5px;font-weight:700;color:var(--text-muted,#6c7771);margin-bottom:5px;}
  .kt-field input{width:100%;box-sizing:border-box;height:40px;border-radius:10px;border:1px solid var(--border,#dfe5e1);
    padding:0 14px;font:inherit;font-size:13.5px;outline:none;transition:border .14s;background:#fff;}
  .kt-field input:focus{border-color:var(--green,#60bb47);}
  .kt-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
  .kt-msg{font-size:12px;font-weight:600;border-radius:9px;padding:0;max-height:0;overflow:hidden;transition:all .2s;}
  .kt-msg.show{max-height:60px;padding:9px 13px;margin-bottom:12px;}
  .kt-msg.err{background:#fdecea;color:#c0392b;} .kt-msg.okay{background:#e7f6ec;color:#1c7a40;}
  .kt-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px;}
  .kt-btn{height:38px;padding:0 20px;border-radius:10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;
    border:1px solid var(--border,#dfe5e1);background:#fff;color:var(--text,#18221e);}
  .kt-btn--primary{background:var(--green-dark,#09523f);border-color:var(--green-dark,#09523f);color:#fff;}
  .kt-btn--primary:disabled{opacity:.6;cursor:default;}`;
  document.head.appendChild(st);
}

const I = {
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  out:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

function buildMenu(){
  injectStyles();
  let menu=document.getElementById('kt-menu'); if(menu) return menu;
  menu=document.createElement('div'); menu.id='kt-menu'; menu.className='kt-menu';
  menu.innerHTML=`<button id="kt-m-edit">${I.user} Edit Profile</button>
                  <button id="kt-m-out" class="kt-danger">${I.out} Sign Out</button>`;
  (document.getElementById('userpill')||document.body).appendChild(menu);
  return menu;
}

function openEditProfile(uid, profile){
  injectStyles();
  let ov=document.getElementById('kt-edit-ov'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.id='kt-edit-ov'; ov.className='kt-ov';
  ov.innerHTML=`<div class="kt-modal">
    <h3>Edit Profile</h3><p class="kt-sub">Update how you appear across the tracker.</p>
    <div class="kt-grid2">
      <div class="kt-field"><label>First Name</label><input id="kt-e-first" value="${esc(profile.firstName||'')}"></div>
      <div class="kt-field"><label>Last Name</label><input id="kt-e-last" value="${esc(profile.lastName||'')}"></div>
    </div>
    <div class="kt-field"><label>Avatar</label>
      <div class="kt-avs-wrap">
        <button type="button" class="kt-avs-nav" id="kt-av-prev" aria-label="Previous avatars">&#8249;</button>
        <div class="kt-avs" id="kt-avs"></div>
        <button type="button" class="kt-avs-nav" id="kt-av-next" aria-label="More avatars">&#8250;</button>
      </div>
    </div>
    <div class="kt-field"><label>Role</label><input id="kt-e-role" placeholder="e.g. Projects Analyst" value="${esc(profile.role||'')}"></div>
    <div class="kt-msg" id="kt-pw-msg"></div>
    <div class="kt-grid2">
      <div class="kt-field"><label>New password</label><input id="kt-e-pass" type="password" placeholder="Leave blank to keep" autocomplete="new-password"></div>
      <div class="kt-field"><label>Current password</label><input id="kt-e-curr" type="password" placeholder="Required to change" autocomplete="current-password"></div>
    </div>
    <div class="kt-actions"><button class="kt-btn" id="kt-e-cancel">Cancel</button>
      <button class="kt-btn kt-btn--primary" id="kt-e-save">Save Changes</button></div>
  </div>`;
  document.body.appendChild(ov);
  requestAnimationFrame(()=>ov.classList.add('open'));
  // avatar picker
  let selAv = profile.avatar || 'av1';
  const avWrap = ov.querySelector('#kt-avs');
  const order = (window.RF_AVATAR_ORDER || ['av1']);
  avWrap.innerHTML = order.map(id => `<div class="kt-av${id===selAv?' sel':''}" data-av="${id}">${window.rfAvatar?window.rfAvatar(id,46):''}</div>`).join('');
  avWrap.querySelectorAll('.kt-av').forEach(el => el.onclick = () => { selAv = el.dataset.av; avWrap.querySelectorAll('.kt-av').forEach(x => x.classList.toggle('sel', x===el)); });
  ov.querySelector('#kt-av-prev').onclick = () => avWrap.scrollBy({left:-200,behavior:'smooth'});
  ov.querySelector('#kt-av-next').onclick = () => avWrap.scrollBy({left: 200,behavior:'smooth'});
  requestAnimationFrame(() => { const sel = avWrap.querySelector('.kt-av.sel'); if (sel) avWrap.scrollLeft = sel.offsetLeft - avWrap.clientWidth/2 + sel.offsetWidth/2; });
  const close=()=>{ov.classList.remove('open');setTimeout(()=>ov.remove(),200);};
  ov.querySelector('#kt-e-cancel').onclick=close;
  ov.addEventListener('click',e=>{if(e.target===ov)close();});
  ov.querySelector('#kt-e-save').onclick=async()=>{
    const btn=ov.querySelector('#kt-e-save'), pwMsg=ov.querySelector('#kt-pw-msg');
    const show=(t,ok)=>{pwMsg.className='kt-msg show '+(ok?'okay':'err');pwMsg.textContent=t;};
    const p1=ov.querySelector('#kt-e-pass').value, curr=ov.querySelector('#kt-e-curr').value;
    if(p1){ if(p1.length<6) return show('New password must be at least 6 characters.');
            if(!curr) return show('Enter your current password to change it.'); }
    btn.disabled=true; btn.textContent='Saving…';
    const first=ov.querySelector('#kt-e-first').value.trim(), last=ov.querySelector('#kt-e-last').value.trim();
    const patch={ firstName:first, lastName:last,
      displayName:`${first} ${last}`.trim()||'User',
      role:ov.querySelector('#kt-e-role').value.trim(), avatar:selAv };
    try{
      if(p1){ const u=auth.currentUser; const cred=EmailAuthProvider.credential(u.email,curr);
        await reauthenticateWithCredential(u,cred); await updatePassword(u,p1); }
      await saveUserProfile(uid,patch); cacheProfile({...profile,...patch}); paintHeader({...profile,...patch}); close();
    }catch(e){ btn.disabled=false; btn.textContent='Save Changes';
      if(e&&(e.code==='auth/wrong-password'||e.code==='auth/invalid-credential')) return show('Your current password is incorrect.');
      show('Could not save changes. Please try again.'); }
  };
}

export function guardApp(){
  document.addEventListener('DOMContentLoaded', () => paintHeader(cachedProfile()));
  onAuthStateChanged(auth, async (user) => {
    if (!user){ clearProfileCache(); location.replace('auth.html'); return; }
    let profile = await getUserProfile(user.uid);
    if (!profile){ await signOut(auth).catch(()=>{}); clearProfileCache(); location.replace('auth.html'); return; }
    const bs0 = blockState(profile);
    if (bs0.blocked){ await signOut(auth).catch(()=>{}); clearProfileCache(); location.replace('auth.html?blocked=1'); return; }
    cacheProfile(profile); paintHeader(profile);

    watchUserProfile(user.uid, p => {
      if (!p){ signOut(auth).finally(()=>{ clearProfileCache(); location.replace('auth.html'); }); return; }
      profile=p; cacheProfile(p); paintHeader(p);
      const bs=blockState(p);
      if (bs.blocked || p.kicked){
        signOut(auth).finally(()=>{ clearProfileCache(); location.replace('auth.html'+(bs.blocked?'?blocked=1':'')); });
      }
    });

    const wire=()=>{
      const moreBtn=document.querySelector('.app-user-btn');
      if(!moreBtn) return;
      const menu=buildMenu();
      const pill=document.getElementById('userpill');
      const setOpen=o=>{ menu.classList.toggle('open',o); pill&&pill.classList.toggle('open',o); };
      moreBtn.addEventListener('click',e=>{e.stopPropagation();setOpen(!menu.classList.contains('open'));});
      document.addEventListener('click',()=>setOpen(false));
      menu.addEventListener('click',e=>e.stopPropagation());
      menu.querySelector('#kt-m-edit').onclick=()=>{setOpen(false);openEditProfile(user.uid,profile);};
      menu.querySelector('#kt-m-out').onclick=async()=>{setOpen(false);
        try{await signOut(auth);}finally{clearProfileCache();location.replace('auth.html');}};
    };
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',wire); else wire();
  });
}
