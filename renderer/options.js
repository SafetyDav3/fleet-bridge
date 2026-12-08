// Fleet bridge status: the Options window.
{
const keys=['speak','lightUrl','pushAnswer','phoneCopy','summaryOn','summaryAt','autoCheck','theme','color','view','motion','startWithWindows','startHidden','alwaysOnTop','notifications','sound','soundName','volume','remindMinutes','quietOn','quietFrom','quietTo','doneChime','pushTopic','pushAfterMinutes','pushDetail','pushOpens','pushServer','checkUpdates','openChatIn','pollSeconds','staleMinutes','downMinutes','fadeMinutes','repo','driveFolder'];
const el=id=>document.getElementById(id);
const COLOR_NAMES={classic:'Classic',deep:'Deep space',redalert:'Red alert',daylight:'Daylight',rosso:'Rosso red',blue:'Racing blue',green:'Green',amber:'Amber',white:'White',dark:'Dark',light:'Light'};
let THEMES={};
// the colour chips for a theme, with the picked one pressed
function colours(theme,pick){const list=THEMES[theme]||[];const c=list.includes(pick)?pick:list[0];
  el('color').innerHTML=list.map(k=>'<button type="button" data-v="'+k+'" aria-pressed="'+(k===c)+'">'+(COLOR_NAMES[k]||k)+'</button>').join('');return c}
window.fleet.getSettings().then(({settings,themes,version,build})=>{THEMES=themes||{};colours(settings.theme,settings.color);document.documentElement.dataset.theme=settings.theme||'bridge';document.documentElement.dataset.color=settings.color||'';
  for(const k of keys){const e=el(k);if(e.classList.contains('chips'))e.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===settings[k])));else if(e.type==='checkbox')e.checked=!!settings[k];else e.value=settings[k]}
  el('volLabel').textContent=settings.volume+'%';
  el('ver').textContent='Fleet bridge status v'+version+' · build '+((build&&build.build)||'dev')+(build&&build.commit?' ('+build.commit+')':'')});
el('save').onclick=async()=>{const s={};for(const k of keys){const e=el(k);s[k]=e.classList.contains('chips')?(e.querySelector('[aria-pressed=true]')||{}).dataset?.v:e.type==='checkbox'?e.checked:e.value}
  await window.fleet.setSettings(s);el('msg').textContent='Saved.';setTimeout(()=>el('msg').textContent='',2000)};
// Theme, view and motion change the bridge the moment you pick them; the rest waits for Save.
document.querySelectorAll('.chips').forEach(g=>g.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;e.preventDefault();g.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));if(g.id==='openChatIn')chatTo();
  if(g.id==='theme'){const c=colours(b.dataset.v);window.fleet.setView({theme:b.dataset.v,color:c});document.documentElement.dataset.theme=b.dataset.v;document.documentElement.dataset.color=c}
  if(g.id==='color'){window.fleet.setView({color:b.dataset.v});document.documentElement.dataset.color=b.dataset.v}
  if(g.id==='view')window.fleet.setView({view:b.dataset.v})}));
el('motion').addEventListener('change',()=>window.fleet.setView({motion:el('motion').checked}));
el('quit').onclick=()=>window.fleet.quit();
window.fleet.getSettings().then(r=>{const L=r&&r.link;if(!L)return;el('linkState').textContent=L.posting?'On: '+L.posting+' project'+(L.posting>1?'s':'')+' posted through it this week.':'Not in use yet. Get it, then upload the zip as a plugin in the Claude app (Plugins, Upload).';el('getLink').onclick=e=>{e.preventDefault();window.fleet.openUrl?window.fleet.openUrl(L.download):window.open(L.download)}});
el('checkNow').onclick=async e=>{e.preventDefault();const b=el('checkNow');b.disabled=true;el('chkMsg').textContent='Checking…';let r;try{r=await window.fleet.refresh()}catch(x){r={ok:false,error:String(x)}}
  el('chkMsg').textContent=!r.ok?'Cannot reach the reports: '+(r.error||'link down'):r.update?'Fleet '+r.update+' is ready: Update now is on the bridge.':r.changed?r.changed+' new report'+(r.changed>1?'s':'')+'.':'Up to date.';b.disabled=false};
const sign=async()=>{const r=await window.fleet.signInState();el('signState').textContent=r.ok?'Yes, through the '+r.how+'.':r.error};sign();
const chatTo=async()=>{const r=await window.fleet.chatTarget(),e=el('chatTo'),b=el('openChatIn').querySelector('[aria-pressed=true]');if(!e)return;e.textContent=(b?b.dataset.v==='browser':r.browser)?'Opens in your browser.':r.app?'Found the Claude app ('+r.how+'); chats open there.':'Claude app not found on this PC, so chats open in your browser.'};chatTo();
el('saveToken').onclick=async e=>{e.preventDefault();el('tokMsg').textContent='Checking it with GitHub…';const r=await window.fleet.setToken(el('ghToken').value);el('ghToken').value='';el('tokMsg').textContent=r.ok?'Saved. Fleet is signed in.':r.error;sign()};
el('testPush').onclick=async e=>{e.preventDefault();el('pushMsg').textContent='Save first, then test. Sending…';const r=await window.fleet.testPush();el('pushMsg').textContent=r.ok?'Sent. Check your phone.':'Not sent: '+r.error};
window.fleet.getSettings().then(({settings})=>{el('phoneLink').textContent=(settings.phoneUrl||'').replace(/^https:\/\//,'')});
el('sendPhone').onclick=async e=>{e.preventDefault();el('phoneMsg').textContent='Sending…';const r=await window.fleet.testPush('phone');el('phoneMsg').textContent=r.ok?'Sent. Tap it on your phone.':'Not sent: '+r.error+(/topic/i.test(r.error||'')?' (set an ntfy topic below first)':'')};
const vol=()=>el('volLabel').textContent=el('volume').value+'%';el('volume').addEventListener('input',vol);
el('testSound').onclick=e=>{e.preventDefault();const name=(el('soundName').querySelector('[aria-pressed=true]')||{}).dataset?.v||'console';window.fleetSound.play(name,Number(el('volume').value))};
}
