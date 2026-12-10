// Fleet bridge status: the main window. Everything shown here comes from status files, so every value is escaped.
{
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let STALE_MIN=45, DOWN_MIN=120, FADE_MIN=20;
let showDone=false;
let marked={};
const isMarked=p=>Object.prototype.hasOwnProperty.call(marked,p.id)&&marked[p.id]===String(p.updated||'');
// finished = the report says done, or you marked it complete: the same rule the app uses for its finished chime
const isDone=p=>p.done===true||isMarked(p);
const gone=p=>isDone(p)&&(Date.now()-(Date.parse(p.updated)||0))/60000>FADE_MIN;
let acked={}, snoozed={}, history={}, update=null, power=null, powerHint=null, powerSet=false, justUpdated=null, sound=true;
const powerOut=()=>!!(power&&power.until>Date.now());
// The words follow the theme: a starship bridge, a supercar's pit wall, a flight-control room, the shop floor, or plain.
const WORDS={bridge:{status:'Bridge status',eta:'Warp to live',log:"Captain's log",crew:'Away team',none:'No away team deployed',deck1:'Engineering decks',deck2:'Science and operations',title:'Fleet // Bridge status',
   newm:'New mission',brief:'Status report',run:'under way',need:'requests orders',by:'arriving',calm:'All decks quiet.',hello:'Captain. ',ping:'Hail the fleet',power:'Warp core',tag:'Yellow alert',off:'Warp core offline',head:'Dilithium depleted',back:'Warp power in',body:'Claude usage is used up. The fleet is holding position on reserve power; nothing is lost, and every project picks up when power returns.',hold:'Fleet holds the fleet on reserve power and tells you when it is back.',quiet:'All consoles went quiet at',all:'All consoles',cards:'Consoles'},
 cockpit:{status:'Telemetry',eta:'Lap to live',log:'Pit log',crew:'Pit crew',none:'No pit crew out',deck1:'Garage',deck2:'Pit wall',title:'Fleet // Cockpit',
   newm:'New run',brief:'Radio check',run:'on track',need:'needs you on the radio',by:'in at',calm:'Track is clear.',hello:'Box box. ',ping:'Radio the pits',power:'Fuel',tag:'Box box',off:'Out of fuel',head:'Running on fumes',back:'Refuelled in',body:'Claude usage is used up. Every car is parked in the pits; nothing is lost, and each one rolls back out when the tank fills.',hold:'Fleet parks every car and tells you when the tank is full again.',quiet:'Every car went quiet at',all:'All cars',cards:'Gauges'},
 mission:{status:'Mission status',eta:'T-minus',log:'Flight log',crew:'Flight crew',none:'No crew on console',deck1:'Flight',deck2:'Ground',title:'Fleet // Mission Control',
   newm:'New mission',brief:'Status check',run:'on console',need:'needs a go from you',by:'nominal for',calm:'All consoles quiet.',hello:'Flight. ',ping:'Poll consoles',power:'Power',tag:'Hold',off:'Count on hold',head:'Power budget spent',back:'Count resumes in',body:'Claude usage is used up. Every flight is holding; nothing is lost, and the count picks up when power is back.',hold:'Fleet holds the count and calls it when power is back.',quiet:'Every console went quiet at',all:'All consoles',cards:'Consoles'},
 andon:{status:'Status',eta:'Done by',log:'Notes',crew:'Crew',none:'Nobody on it',deck1:'Shop floor',deck2:'Office',title:'Fleet // Shop Floor',
   newm:'New job',brief:'Brief me',run:'running',need:'needs you',by:'done by',calm:'Nothing running.',hello:'',ping:'Check in',power:'Usage',tag:'Line down',off:'Out of Claude usage',head:'Waiting on usage',back:'Back up in',body:'Claude usage is used up. Every job is parked where it stopped; nothing is lost, and work picks up when usage comes back.',hold:'Fleet parks the jobs and tells you when usage is back.',quiet:'Everything went quiet at',all:'All jobs',cards:'Board'},
 minimal:{status:'Status',eta:'Due',log:'Log',crew:'Helpers',none:'No helpers',deck1:'Claude Code',deck2:'Chats and projects',title:'Fleet',
   newm:'New',brief:'Brief me',run:'running',need:'needs you',by:'done by',calm:'Nothing running.',hello:'',ping:'Check in',power:'Usage',tag:'Paused',off:'Out of Claude usage',head:'Out of usage',back:'Back in',body:'Claude usage is used up. Nothing is lost; every project picks up where it stopped when usage comes back.',hold:'Fleet waits and tells you when usage is back.',quiet:'Everything went quiet at',all:'All projects',cards:'Cards'}};
// The second line of the clock: a stardate on the bridge, plain words elsewhere.
function clockLine(n){const d=n.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'});
  return theme==='bridge'?'Stardate '+stardate():theme==='cockpit'?d.toUpperCase():theme==='mission'?'Day '+String(Math.floor((n-new Date(n.getFullYear(),0,1))/864e5)+1).padStart(3,'0')+' · UTC '+String(n.getUTCHours()).padStart(2,'0')+':'+String(n.getUTCMinutes()).padStart(2,'0'):d}
const wd=k=>(WORDS[theme]||WORDS.bridge)[k];
const isCode=p=>p.kind==='code'||(p.kind!=='chat'&&/^https:\/\/claude\.ai\/code\//.test(String(p.chat||'')));
const chatOf=p=>typeof p.chat==='string'&&/^https:\/\/claude\.ai\//.test(p.chat)?p.chat:'';
const isSnoozed=p=>{const z=snoozed[p.id];return !!(z&&z.text===String(p.waiting||'')&&z.until>Date.now())};
const isAcked=p=>acked[p.id]===String(p.waiting||'');
let dense=false,color='classic',carRGB='255 45 45';
let pinned={}, summary=null, query='', etas={};
let projects=[], open={}, typed={}, view='consoles', theme='bridge', motion=true, dismissed={}, build=null, armed=null;
const TABS=['status','reply','log','alerts'],TABN={status:'Status',reply:'Reply',log:'Log',alerts:'Alerts'};
const route=()=>{let h='';try{h=decodeURIComponent(location.hash.slice(1))}catch{}const [id,t]=h.split('/');return{id:id||'',tab:TABS.includes(t)?t:'status'}};
const go=(id,tab)=>{location.hash=encodeURIComponent(id)+(tab&&tab!=='status'?'/'+tab:'')};
let replies={},drafts={},rmsg={};
const isHidden=p=>Object.prototype.hasOwnProperty.call(dismissed,p.id)&&dismissed[p.id]===String(p.updated||'');

/* starfield */
const cv=$('sky'),cx=cv.getContext('2d');let stars=[];
function size(){cv.width=Math.ceil(innerWidth/2);cv.height=Math.ceil(innerHeight/2);stars=Array.from({length:120},()=>({x:Math.random()*2-1,y:Math.random()*2-1,z:Math.random()}))}
size();addEventListener('resize',size);
// 30 frames a second is plenty for a backdrop. Stars are batched into a few brightness steps (one path each)
// instead of one stroke call per star, and the radar sweeps turn by CSS, not by script.
const STEPS=6;let lastF=0;
// Decoration runs only while Fleet is the window you are using; on a second screen it holds still and costs nothing.
// Decoration runs whenever Fleet is on screen (on a second screen too) and stops only when it is hidden or minimised.
let focused=!document.hidden;const setFocus=f=>{focused=f;document.documentElement.dataset.focus=f?'on':'off'};
setFocus(focused);document.addEventListener('visibilitychange',()=>setFocus(!document.hidden));
(function warp(ts){requestAnimationFrame(warp);
 if(!motion||!focused||document.hidden||!(theme==='cockpit'||(theme==='bridge'&&color!=='daylight')))return;
 if(ts-lastF<41)return;const dt=Math.min(.1,(ts-lastF)/1000||.041);lastF=ts;
 cx.fillStyle='rgba(5,6,12,.35)';cx.fillRect(0,0,cv.width,cv.height);const w=cv.width/2,h=cv.height/2;
 const paths=Array.from({length:STEPS},()=>new Path2D());
 for(const s of stars){const pz=s.z;s.z-=.21*dt;if(s.z<=.02){s.z=1;s.x=Math.random()*2-1;s.y=Math.random()*2-1;continue}
  const k=Math.min(STEPS-1,Math.floor((1-s.z)*STEPS)),P=paths[k];
  P.moveTo(w+s.x/pz*w*.25,h+s.y/pz*h*.25);P.lineTo(w+s.x/s.z*w*.25,h+s.y/s.z*h*.25)}
 for(let k=0;k<STEPS;k++){const b=(k+.5)/STEPS;cx.strokeStyle=(theme==='cockpit'?'rgb('+carRGB+' / ':'rgba(220,225,255,')+b.toFixed(2)+')';cx.lineWidth=b*.9;cx.stroke(paths[k])}
})(0);

/* time helpers */
const hm=d=>d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
function ago(ms){const m=Math.round(ms/60000);if(m<1)return'just now';if(m<60)return m+' min ago';const h=Math.floor(m/60);return h+' h '+(m%60)+' min ago'}
function stardate(){const D=new Date();return (D.getFullYear()-1900)+'.'+String(Math.floor((D-new Date(D.getFullYear(),0,1))/864e5)).padStart(3,'0')}
function hash(s){let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))|0;return Math.abs(h)}

function linkState(p){
  if(isDone(p))return'ok';
  if(powerOut()&&p.link!=='down')return'power';
  if(p.link==='down')return'down';
  const t=Date.parse(p.updated);if(!t)return'down';
  const m=(Date.now()-t)/60000;return m>DOWN_MIN?'down':m>STALE_MIN?'stale':'ok'}

/* decisions: a project's Claude can offer choices; a tap answers, with five seconds to undo before it goes */
const dec=p=>window.FleetCore?FleetCore.cleanDecision(p.decision):null;
let pend={};   // id -> { key, label, until, timer }: a tapped choice waiting out its undo time
function lastChoice(p){const seen=Date.parse(p.reply_seen)||0,r=(replies[p.id]||[]).filter(x=>x.choice),l=r[r.length-1];return l?{key:l.choice,read:seen>=Date.parse(l.at)}:null}
function decHTML(p,big){const d=dec(p);if(!d||(!big&&isAcked(p)))return '';const pd=pend[p.id],lc=lastChoice(p);
  if(pd)return '<div class="dec pend" data-dec="'+esc(p.id)+'" role="status"><span>Sending <b>'+esc(pd.key+': '+pd.label)+'</b> in <i data-cd="'+pd.until+'">5</i> s</span><button class="ob" data-undo>Undo</button></div>';
  return '<div class="dec'+(big?' big':'')+'" data-dec="'+esc(p.id)+'" role="group" aria-label="'+esc(d.q||'Choose one')+'">'+(big&&d.q?'<div class="dq">'+esc(d.q)+'</div>':'')+
   d.options.map(o=>'<button class="opt'+(o.recommended?' rec':'')+(lc&&lc.key===o.key?' picked':'')+'" data-opt="'+esc(o.key)+'"'+(lc&&lc.key===o.key?' aria-pressed="true"':'')+'><b>'+esc(o.key)+'</b><span>'+esc(o.label)+(o.recommended?'<em>Recommended</em>':'')+(big&&o.detail?'<small>'+esc(o.detail)+'</small>':'')+'</span></button>').join('')+
   (lc?'<div class="dsent">'+(lc.read?'✓ Claude has your choice: '+esc(lc.key)+'.':'Sent: '+esc(lc.key)+'. Tap another to change it.')+'</div>':'')+'</div>'}
function choose(id,key){const p=projects.find(x=>x.id===id),d=p&&dec(p),o=d&&d.options.find(x=>x.key===key);if(!o)return;
  if(pend[id])clearTimeout(pend[id].timer);
  pend[id]={key:o.key,label:o.label,until:Date.now()+5000,timer:setTimeout(()=>commit(id),5000)};render()}
async function commit(id){const pd=pend[id];if(!pd)return;delete pend[id];let r;try{r=await window.fleet.sendReply(id,'','',pd.key)}catch(e){r={ok:false,error:String(e)}}
  rmsg[id]=r.ok?(r.handed==='chat'?'Your choice is copied and the chat is opening in Claude: paste it with Ctrl+V.':'Sent '+pd.key+': '+pd.label+'. Claude picks it up at its next check.'):'Not sent: '+(r.error||'unknown error');
  $('pane').__h='';render()}
function undo(id){const pd=pend[id];if(pd){clearTimeout(pd.timer);delete pend[id];render()}}
// one listener for every decision on the page; it runs first, so a tap on an option never also opens or focuses the card
document.addEventListener('click',e=>{const b=e.target.closest('[data-opt],[data-undo]'),box=b&&b.closest('[data-dec]');if(!box)return;e.stopPropagation();e.preventDefault();
  if(b.hasAttribute('data-undo'))undo(box.dataset.dec);else choose(box.dataset.dec,b.dataset.opt)},true);

// Waiting on Dave, unless he closed that alert (it comes back when the question changes).
const isWait=p=>!!(p.waiting&&String(p.waiting).trim())&&!isAcked(p);
let sized={};   // id -> 'mini' | 'full': a console you shrank or opened, overriding the Compact switch
const isMini=p=>!route().id&&(sized[p.id]?sized[p.id]==='mini':dense);
// one status light per console, with its word beside it (never colour alone)
function lampOf(p){const ls=linkState(p);return isWait(p)?['r','INPUT']:isDone(p)?['g','DONE']:notAnswering(p)?['r','NO ANSWER']:ls==='ok'?['g','OK']:ls==='power'?['y','RESERVE']:ls==='stale'?['y','QUIET']:['r','DOWN']}
// ETAs you can trust: when this one will likely land, from how this project's ETAs have turned out before.
const FC=window.FleetCore;
// Voice: Fleet reads alerts and briefings aloud in each theme's own voice (Windows' built-in voices, nothing online).
let speakOn=false;
function voiceOf(){const vs=(window.speechSynthesis&&speechSynthesis.getVoices())||[],en=vs.filter(v=>/^en/i.test(v.lang)),f=re=>en.find(v=>re.test(v.name));
  const fem=f(/zira|aria|jenny|female|samantha|susan|hazel/i),mal=f(/david|guy|mark|male|george|daniel/i);
  return theme==='bridge'?{v:fem||en[0],rate:.95,pitch:1.05}:theme==='cockpit'?{v:mal||en[0],rate:1.15,pitch:.9}:theme==='mission'?{v:mal||en[0],rate:1,pitch:.8}:{v:en[0],rate:1,pitch:1}}
function say(text,done){try{if(!window.speechSynthesis||!text||!sound){if(done)done();return}const o=voiceOf(),parts=(String(text).slice(0,1600).match(/[^.!?]+[.!?]*/g)||[]).map(t=>t.trim()).filter(Boolean);let last=null;
  for(const t of parts){const u=new SpeechSynthesisUtterance(t);if(o.v)u.voice=o.v;u.rate=o.rate;u.pitch=o.pitch;speechSynthesis.speak(u);last=u}if(last&&done)last.onend=last.onerror=()=>done();else if(done)done()}catch{if(done)done()}}
let briefing=false;
function labelBrief(){if(typeof briefBtn==='undefined')return;setIco(briefBtn,briefing?'stop':'speaker',briefing?'Stop':wd('brief'));briefBtn.setAttribute('aria-pressed',String(briefing));briefBtn.classList.toggle('talking',briefing)}
function stopTalk(){try{if(window.speechSynthesis)speechSynthesis.cancel()}catch{}briefing=false;labelBrief()}
const sent=t=>String(t).trim().replace(/[\s.!?:;,]+$/,'')+'.';
function briefText(){const live=projects.filter(p=>!isHidden(p)&&!isDone(p)),wt=live.filter(isWait),run=live.filter(p=>!isWait(p)),na=live.filter(notAnswering);
  const parts=[wd('hello')+(live.length?run.length+' '+wd('run')+(wt.length?', '+wt.length+' waiting on you':'')+'.':wd('calm'))];
  for(const p of wt.slice(0,4))parts.push(sent((p.name||p.id)+' '+wd('need')+': '+String(p.waiting).slice(0,140)));
  for(const p of run.slice(0,5)){const L=likelyOf(p),eta=Date.parse(p.eta);parts.push(String(p.step||'working').slice(0,90).replace(/[\s.!?:;,]+$/,'').replace(/^/,(p.name||p.id)+': ')+(L?', '+wd('by')+' '+hm(new Date(L.at)):eta>Date.now()?', '+wd('by')+' '+hm(new Date(eta)):'')+'.')}
  if(na.length)parts.push(na.map(p=>p.name||p.id).join(' and ')+(na.length>1?' are':' is')+' not answering.');
  return parts.join(' ')}
let spokenWait=null;
window.FleetBrief=()=>briefText();   // the words Brief me reads, for the tests
function likelyOf(p){if(isDone(p))return null;const st=etas[p.id],eta=Date.parse(p.eta);if(st&&eta&&eta>=Date.now())return FC.etaLikely(st,st.given,eta,Date.now());
  if(isWait(p))return null;const P=FC.etaPace(history[p.id]||[],p.pct,p.updated);return P&&P.at>Date.now()?{at:P.at,pace:P}:null}
function likelyHTML(p){const L=likelyOf(p),st=etas[p.id];if(!L)return '';if(L.pace){const P=L.pace,m=Math.max(1,Math.round((Date.parse(p.updated)-P.from)/60000));return '<div class="sub likely" title="'+esc('Fleet worked this out itself: '+P.p0+'% to '+P.p1+'% took '+m+' min')+'">Likely '+esc(hm(new Date(L.at)))+'<span class="why"> · at its pace ('+(P.p1-P.p0)+'% in '+m+' min)</span></div>'}const near=Math.abs(L.at-Date.parse(p.eta))<5*60000;
  return '<div class="sub likely" title="'+esc('From '+st.n+' finished job'+(st.n>1?'s':'')+(st.own?' of this project':' across the fleet')+': half of them landed between '+hm(new Date(L.lo))+' and '+hm(new Date(L.hi)))+'">'+(near?'On track for ':'Likely ')+esc(hm(new Date(L.at)))+'<span class="why"> · '+esc(FC.etaHabit(st))+(st.own?'':' across the fleet')+'</span></div>'}
// After a hail: is this ETA fresh? asking, confirmed, moved, or no answer yet
function hailHTML(p){if(isDone(p))return '';const r=(replies[p.id]||[]).filter(x=>x.ping),c=r[r.length-1],h=c?Date.parse(c.at):0;if(!h||Date.now()-h>45*60000)return '';
  const upd=Date.parse(p.updated)||0;if(upd<h)return '<div class="sub hail ask">Asked for a fresh ETA at '+esc(hm(new Date(h)))+'…</div>';
  const before=(history[p.id]||[]).filter(e=>Date.parse(e.at)<h).pop(),was=before&&Date.parse(before.eta),now=Date.parse(p.eta);
  if(!now)return '<div class="sub hail">Answered at '+esc(hm(new Date(upd)))+', no ETA given</div>';
  if(!was||Math.abs(now-was)<2*60000)return '<div class="sub hail ok">ETA confirmed '+esc(hm(new Date(upd)))+'</div>';
  const d=Math.round((now-was)/60000),m=Math.abs(d),t=m>=90?(m/60).toFixed(1).replace(/\.0$/,'')+' h':m+' min';
  return '<div class="sub hail mv">ETA moved '+t+(d>0?' later':' earlier')+' at '+esc(hm(new Date(upd)))+'</div>'}
function etaHTML(p){const upd=Date.parse(p.updated),eta=Date.parse(p.eta);
  return isDone(p)?'<div class="eta fin">Complete</div><div class="sub etasub">'+(upd?'Finished '+esc(hm(new Date(upd))):'')+'</div>'
   :'<div class="eta" data-eta="'+(eta||'')+'" data-upd="'+(upd||'')+'">--:--:--</div><div class="sub etasub">'+(eta?'ETA '+esc(hm(new Date(eta))):'No ETA')+'</div>'+likelyHTML(p)+hailHTML(p)}
function waitHTML(p){return isWait(p)?'<div class="ft w"><span>⏸ Waiting on you: '+esc(p.waiting)+(isSnoozed(p)?' <em>(snoozed until '+esc(hm(new Date(snoozed[p.id].until)))+')</em>':'')+'</span><button class="ob" data-reply>Reply</button></div>'+decHTML(p,false):''}
// "Last report 10:05 (6 min ago)": the minutes are filled in by the clock, so the console is not rebuilt every minute
// A quiet console says whether Fleet has asked for news, and when nobody answers, offers the chat (a stopped session hears nothing else).
// A quiet project Fleet asked for news more than six minutes ago, with no report since: its session has likely stopped.
function notAnswering(p){if(isDone(p)||isWait(p)||!['stale','down'].includes(linkState(p)))return false;const r=(replies[p.id]||[]).filter(x=>x.ping),c=r[r.length-1],at=c?Date.parse(c.at):0;return at>(Date.parse(p.updated)||0)&&Date.now()-at>6*60000}
// A Claude that keeps posting but never reads its notes: it posted 10+ minutes after a note and its reply_seen is still older.
function unreadNote(p){const seen=Date.parse(p.reply_seen)||0,upd=Date.parse(p.updated)||0;return (replies[p.id]||[]).filter(r=>{const t=Date.parse(r.at)||0;return t>seen&&upd-t>10*60000}).pop()||null}
function notesHTML(p){const r=unreadNote(p);if(!r)return '';const chat=chatOf(p);
  return '<div class="chk late nr"><span>Your note from '+esc(hm(new Date(r.at)))+' has not been read, though Claude has posted since. In its chat, type /fleet.</span>'+(chat?'<button class="chip go" data-wake="/fleet" title="Copies /fleet and opens the chat: paste it and press Enter">Open chat</button>':'')+'</div>'}
function checkHTML(p){if(isDone(p)||isWait(p)||!['stale','down'].includes(linkState(p)))return '';
  const r=(replies[p.id]||[]).filter(x=>x.ping),c=r[r.length-1],at=c?Date.parse(c.at):0,upd=Date.parse(p.updated)||0;
  if(!at||at<upd)return '<div class="chk"><span>No report for a while.</span><button class="chip" data-check>Ask for an update</button></div>';
  const late=Date.now()-at>6*60000,chat=chatOf(p);
  return '<div class="chk'+(late?' late':'')+'"><span>'+(c.auto?'Fleet asked':'Asked')+' for an update at '+esc(hm(new Date(at)))+'. '+(late?'No answer: its session may have stopped.':'Waiting for its answer.')+'</span>'+
   (late&&chat?'<button class="chip go" data-wake title="Copies p and opens the chat: paste it and press Enter">Open chat</button>':'')+(late?'<button class="chip" data-check>Ask again</button>':'')+'</div>'}
function updHTML(p){const upd=Date.parse(p.updated);return checkHTML(p)+notesHTML(p)+'<div class="upd">Last report '+(upd?esc(hm(new Date(upd)))+' (<span data-ago="'+upd+'"></span>)':'never')+(p._source?' · via '+(p._source==='drive'?'Google Drive':p._source==='local'?'Fleet Link (this PC)':'GitHub'):'')+'</div>'}
const pinBtn=p=>'<button class="pin'+(pinned[p.id]?' on':'')+'" data-pin aria-pressed="'+!!pinned[p.id]+'" title="'+(pinned[p.id]?'Unpin':'Pin to the top (under anything waiting on you)')+'">'+ico(pinned[p.id]?'starf':'star')+'<span class="sr">'+(pinned[p.id]?'Unpin':'Pin to the top')+'</span></button>';
const cact=(p,solo)=>'<div class="cact">'+pinBtn(p)+sizeBtn(p)+(solo?'':'<button class="pop" data-solo title="Focus: show only this console">'+ico('focus')+'<span class="sr">Focus</span></button>')+'<button class="x" data-x title="Close this console (it comes back when the project reports again)">'+ico('x')+'<span class="sr">Close</span></button></div>';
const cbtns=p=>cact(p,!!route().id);
const sizeBtn=p=>route().id?'':'<button class="more" data-more aria-expanded="'+!isMini(p)+'" title="'+(isMini(p)?'Show the whole console':'Shrink to one line')+'">'+ico(isMini(p)?'down':'up')+'<span class="sr">'+(isMini(p)?'More':'Less')+'</span></button>';
const conCls=p=>{const ls=linkState(p);return (isDone(p)?' fin':'')+(isWait(p)?' wait':'')+(ls!=='ok'&&!isWait(p)?' stale':'')};

// Compact: one line per project (light, name, step, progress, ETA), and the question with its options when it waits on you
function mini(p){const pct=Math.max(0,Math.min(100,Number(p.pct)||0)),[lc,lw]=lampOf(p);
  return '<section class="con mini'+conCls(p)+'" data-id="'+esc(p.id)+'">'+
   '<div class="mrow"><span class="lamp lamp-'+lc+'"><i aria-hidden="true"'+(lc==='r'&&isWait(p)?' class="bl"':'')+'></i>'+lw+'</span>'+
   '<div class="mnm"><b>'+esc(p.name||p.id)+'</b><span>'+esc(p.step||'Standing by')+'</span></div>'+
   (isDone(p)?'':'<div class="mpct"><span>'+pct+'%</span><i class="mbar"><i style="width:'+pct+'%"></i></i></div>')+
   '<div class="meta">'+etaHTML(p)+'</div>'+sizeBtn(p)+
   '<button class="x" data-x title="Close this console (it comes back when the project reports again)" aria-label="Close">'+ico('x')+'</button></div>'+
   waitHTML(p)+'</section>'}

// Supercar: an instrument cluster. A gauge for progress, shift lights, the stage as a gear, warning lamps you can tap.
function gauge(pct){const a0=135,sw=270,pt=(a,r)=>[100+r*Math.cos(a*Math.PI/180),100+r*Math.sin(a*Math.PI/180)],f=n=>n.toFixed(1);
  const arc=(r,a1,a2)=>{const [x1,y1]=pt(a1,r),[x2,y2]=pt(a2,r);return 'M'+f(x1)+' '+f(y1)+'A'+r+' '+r+' 0 '+(a2-a1>180?1:0)+' 1 '+f(x2)+' '+f(y2)};
  let t='';for(let i=0;i<=50;i++){const a=a0+sw*i/50,m=i%5===0,[x1,y1]=pt(a,80),[x2,y2]=pt(a,m?68:74);t+='<line x1="'+f(x1)+'" y1="'+f(y1)+'" x2="'+f(x2)+'" y2="'+f(y2)+'" class="'+(m?'tk m':'tk')+(i>=40?' hot':'')+'"/>'}
  for(let v=0;v<=100;v+=20){const [x,y]=pt(a0+sw*v/100,55);t+='<text x="'+f(x)+'" y="'+f(y+4)+'" class="gn">'+v+'</text>'}
  const ang=a0+sw*pct/100,[nx,ny]=pt(ang,72);
  return '<svg viewBox="0 0 200 200"><path d="'+arc(88,a0,a0+sw)+'" class="trk"/>'+(pct>0?'<path d="'+arc(88,a0,Math.max(a0+1,ang))+'" class="val"/>':'')+t+
   '<line x1="100" y1="100" x2="'+f(nx)+'" y2="'+f(ny)+'" class="ndl"/><circle cx="100" cy="100" r="7" class="hub"/>'+
   '<text x="100" y="146" class="gv">'+pct+'</text><text x="100" y="166" class="gl">% DONE</text></svg>'}
function car(p){const pct=Math.max(0,Math.min(100,Number(p.pct)||0)),ls=linkState(p),ws=Array.isArray(p.workers)?p.workers:[],act=ws.filter(w=>w.state!=='done').length;
  const st=Array.isArray(p.stages)?p.stages:[],now=st.findIndex(x=>x.state==='now'),done=st.filter(x=>x.state==='done').length,gear=now>=0?now+1:st.length&&done===st.length?st.length:st.length?done+1:0;
  const lit=Math.round(pct/100*12);let rv='';for(let i=0;i<12;i++)rv+='<i class="rv '+(i<7?'g':i<10?'y':'r')+(i<lit?' on':'')+'"></i>';
  const lamp=(on,c,k,label)=>'<button class="pl lp'+(on?' on '+c:'')+(on&&c==='r'&&k==='wait'?' bl':'')+'" data-d="'+k+'">'+label+'</button>';
  return '<section class="con car'+conCls(p)+'" data-id="'+esc(p.id)+'">'+
   cbtns(p)+
   '<div class="dash"><div class="gauge" role="img" aria-label="'+pct+'% done">'+gauge(pct)+'</div>'+
    '<div class="cl"><div class="sub">'+esc(p.name||p.id)+' // '+wd('status')+'</div><div class="ttl">'+esc(p.step||'Standing by')+'</div>'+
     '<div class="revs" aria-hidden="true">'+rv+'</div>'+
     (st.length?'<div class="st">'+st.map(x=>'<span class="'+(x.state==='done'?'dn':x.state==='now'?'nw bl':'')+'">'+esc(x.name)+'</span>').join('')+'</div>':'')+
     '<div class="log" data-log></div>'+(p.next?'<div class="nx">Next // '+esc(p.next)+'</div>':'')+'</div>'+
    '<div class="rd">'+(st.length?'<div class="gear"><small>Stage</small><b>'+gear+'</b><small>of '+st.length+'</small></div>':'')+
     '<div class="sub">'+esc(p.eta_label||wd('eta'))+'</div>'+etaHTML(p)+'</div></div>'+
   '<div class="lamps">'+lamp(isWait(p),'r','wait','INPUT')+lamp(true,ls==='ok'?'g':ls==='stale'||ls==='power'?'y':'r','link',notAnswering(p)?'NO ANSWER':ls==='ok'?'LINK':ls==='power'?'RESERVE':ls==='stale'?'QUIET':'NO LINK')+
    lamp(act>0,'c','crew','CREW '+act)+lamp(!!p.live,'g','rel','REL '+esc(p.live||'—'))+lamp(!!p.building,'w','bld','NEXT '+esc(p.building||'—'))+lamp(isDone(p),'g','link','FINISH')+'</div>'+
   '<div class="det'+(open[p.id]?' on':'')+'" data-det>'+esc(open[p.id]||'')+'</div>'+waitHTML(p)+updHTML(p)+'</section>'}

// Mission Control: a terminal readout
function term(p){const pct=Math.max(0,Math.min(100,Number(p.pct)||0)),n=Math.round(pct/5),[lc,lw]=lampOf(p),st=Array.isArray(p.stages)?p.stages:[],ws=Array.isArray(p.workers)?p.workers:[];
  const row=(k,v)=>'<div class="tr"><span class="tk">'+k+'</span><span class="tv">'+v+'</span></div>';
  return '<section class="con term'+conCls(p)+'" data-id="'+esc(p.id)+'">'+cbtns(p)+
   '<div class="tt"><b>&gt; '+esc(p.name||p.id)+'</b><span class="ts ts-'+lc+'">['+lw+']</span></div>'+
   row('STEP',esc(p.step||'Standing by')+(isWait(p)||isDone(p)?'':'<i class="cur bl" aria-hidden="true"></i>'))+
   row('PROGRESS','<span class="tpb">[<b>'+'#'.repeat(n)+'</b><i>'+'-'.repeat(20-n)+'</i>]</span> '+pct+'%')+
   row(isDone(p)?'STATUS':esc(String(p.eta_label||wd('eta')).toUpperCase()),isDone(p)?'COMPLETE':etaHTML(p).replace(/<div/g,'<span').replace(/<\/div>/g,'</span>'))+
   (st.length?row('STAGES',st.map(x=>(x.state==='done'?'[x]':x.state==='now'?'[&gt;]':'[ ]')+' '+esc(x.name)).join(' &nbsp;')):'')+
   (ws.length?row('CREW',ws.map(w=>esc(w.name)+(w.state==='done'?'':' *')).join(', ')):'')+
   (p.live||p.building?row('BUILD',(p.live?'live '+esc(p.live):'')+(p.live&&p.building?' · ':'')+(p.building?'next '+esc(p.building):'')):'')+
   '<div class="log" data-log></div><div class="det'+(open[p.id]?' on':'')+'" data-det>'+esc(open[p.id]||'')+'</div>'+waitHTML(p)+updHTML(p)+'</section>'}
// Shop Floor: an andon board. The state is told three ways at once: the thick edge, the tint, and the word.
function board(p){const pct=Math.max(0,Math.min(100,Number(p.pct)||0)),ls=linkState(p);
  const [k,word]=isWait(p)?['blk','WAITING ON YOU']:isDone(p)?['rdy','DONE']:notAnswering(p)?['idle','NOT ANSWERING']:ls==='ok'?['run','RUNNING']:ls==='stale'||ls==='power'?['idle','QUIET']:['idle','NO REPORT'];
  return '<section class="con board st-'+k+conCls(p)+'" data-id="'+esc(p.id)+'">'+cbtns(p)+
   '<div class="bs">'+word+'</div><div class="bn">'+esc(p.name||p.id)+'</div><div class="bstep">'+esc(p.step||'Standing by')+'</div>'+
   '<div class="bnums"><div class="bpct">'+(isDone(p)?'✓':pct+'<small>%</small>')+'</div><div class="beta">'+etaHTML(p)+'</div></div>'+
   (isDone(p)?'':'<div class="bbar"><i style="width:'+pct+'%"></i></div>')+waitHTML(p)+updHTML(p)+'</section>'}
// Minimal: a plain card
function plain(p){const pct=Math.max(0,Math.min(100,Number(p.pct)||0)),[lc,lw]=lampOf(p),st=Array.isArray(p.stages)?p.stages:[],act=(Array.isArray(p.workers)?p.workers:[]).filter(w=>w.state!=='done').length;
  return '<section class="con plain'+conCls(p)+'" data-id="'+esc(p.id)+'">'+cbtns(p)+
   '<div class="pn1">'+esc(p.name||p.id)+(p.building?' · '+esc(p.building):'')+'</div><div class="pst">'+esc(p.step||'Standing by')+'</div>'+
   (isDone(p)?'':'<div class="pbar"><i style="width:'+pct+'%"></i></div>')+
   '<div class="pmeta"><span class="lamp lamp-'+lc+'"><i aria-hidden="true"'+(lc==='r'&&isWait(p)?' class="bl"':'')+'></i>'+lw+'</span>'+(isDone(p)?'':'<span>'+pct+'%</span>')+
    '<span>'+etaHTML(p).replace(/<div/g,'<span').replace(/<\/div>/g,'</span>')+'</span>'+(act?'<span>'+act+' working</span>':'')+'</div>'+
   (st.length?'<div class="pst2">'+st.map(x=>'<span class="'+(x.state==='done'?'dn':x.state==='now'?'nw':'')+'">'+esc(x.name)+'</span>').join('')+'</div>':'')+
   (p.log?'<div class="log" data-log></div>':'')+waitHTML(p)+updHTML(p)+'</section>'}

function card(p){
  if(isMini(p))return mini(p);
  if(theme==='cockpit')return car(p);
  if(theme==='mission')return term(p);
  if(theme==='andon')return board(p);
  if(theme==='minimal')return plain(p);
  const solo=route().id;
  const id=esc(p.id), ls=linkState(p), wait=isWait(p);
  const pct=Math.max(0,Math.min(100,Number(p.pct)||0)), lit=Math.round(pct/5);
  let seg='';for(let i=0;i<20;i++)seg+='<div class="sg'+(i<lit?' on':'')+(i===lit-1&&pct<100?' bl':'')+'"></div>';
  const stages=(Array.isArray(p.stages)?p.stages:[]).map(s=>'<span class="'+(s.state==='done'?'dn':s.state==='now'?'nw bl':'')+'">'+esc(s.name)+'</span>').join('');
  const ws=Array.isArray(p.workers)?p.workers:[];
  // A working helper is a contact: it lights up as the sweep crosses it, then fades until the next pass. Its phase is
  // where the sweep's bright edge reaches it (clockwise from 12 o'clock, 3 s a turn); finished ones sit grey and still.
  const blips=ws.map((w,i)=>{const h=hash(w.name+i),deg=h%360,a=deg*Math.PI/180,r=14+(h%28),on=w.state!=='done';return '<circle cx="'+(50+r*Math.cos(a)).toFixed(1)+'" cy="'+(50+r*Math.sin(a)).toFixed(1)+'" r="4" fill="'+(on?'#7ee08a':'#5d6b62')+'"'+(on?' class="bp" data-ph="'+Math.round((deg+90)%360/360*3000)+'"':'')+'/>'}).join('');
  // finished helpers first, working ones last: the list sits scrolled to the bottom, so the live ones show and the done ones fade off the top
  const crew=ws.length?[...ws.filter(w=>w.state==='done'),...ws.filter(w=>w.state!=='done')].map(w=>'<div class="cr'+(w.state==='done'?' done':'')+'"><i'+(w.state==='done'?'':' class="bl"')+'></i>'+esc(w.name)+(w.state==='done'?' ✓':'')+'</div>').join(''):'<div class="cr done">'+wd('none')+'</div>';
  const linkLbl=notAnswering(p)?'NO ANSWER':ls==='ok'?'LINK OK':ls==='power'?'RESERVE PWR':ls==='stale'?'LINK STALE':'LINK DOWN', linkCls=ls==='ok'?'g':ls==='stale'||ls==='power'?'y':'r';
  const upd=Date.parse(p.updated);
  let ft;
  if(wait)ft='<div class="ft w"><span>⏸ Waiting on you: '+esc(p.waiting)+(isSnoozed(p)?' <em>(snoozed until '+esc(hm(new Date(snoozed[p.id].until)))+')</em>':'')+'</span>'+'<button class="ob" data-reply>Reply</button></div>'+decHTML(p,false);
  else if(ls==='power')ft='<div class="ft s">Holding position on reserve power. Warp returns at '+esc(hm(new Date(power.until)))+'.</div>';
  else if(ls!=='ok')ft='<div class="ft s">'+(ls==='stale'?'Comms quiet on this console.':'Link down. Last report '+(upd?'<span data-ago="'+upd+'"></span>':'unknown')+'.')+'</div>';
  else if(pct>=100&&!p.building)ft='<div class="ft">Mission complete. Standing by, Captain.</div>';
  else ft='<div class="ft">All systems nominal. No input required, Captain.</div>';
  const eta=Date.parse(p.eta);
  return '<section class="con'+(isDone(p)?' fin':'')+(wait?' wait':'')+(ls!=='ok'&&!wait?' stale':'')+'" data-id="'+id+'">'+
   cact(p,solo)+'<div class="el"></div><div class="tb"></div>'+
   '<div class="side">'+
    '<button class="pl a" data-d="rel">REL '+esc(p.live||'—')+'</button>'+
    '<button class="pl b" data-d="bld">NEXT '+esc(p.building||'—')+'</button>'+
    '<button class="pl c" data-d="crew">SWARM '+ws.filter(w=>w.state!=='done').length+'</button>'+
    '<button class="pl '+linkCls+'" data-d="link">'+linkLbl+'</button>'+
    (wait?'<button class="pl r bl" data-d="wait">INPUT REQ</button>':'')+
    ((history[p.id]||[]).length>1?'<button class="pl c" data-d="hist">LOG '+history[p.id].length+'</button>':'')+
    (p.code?'<button class="pl a fill" data-d="code">'+esc(p.code)+'</button>':'<div class="pl a fill lc" aria-hidden="true"><span>'+String(hash(p.id)%90+10)+'-'+String(hash(p.id+'.')%9000+1000)+'</span></div>')+
   '</div>'+
   '<div class="main">'+
    '<div class="top"><div><div class="sub">'+esc(p.name||p.id)+' // '+wd('status')+'</div><div class="ttl">'+esc(p.step||'Standing by')+'</div></div>'+
    '<div><div class="sub" style="text-align:right">'+esc(p.eta_label||wd('eta'))+'</div>'+(isDone(p)?'<div class="eta fin">Complete</div><div class="sub" style="text-align:right">'+(upd?'Finished '+esc(hm(new Date(upd))):'')+'</div>'
     :'<div class="eta" data-eta="'+(eta||'')+'" data-upd="'+(upd||'')+'">--:--:--</div><div class="sub etasub" style="text-align:right">'+(eta?'ETA '+esc(hm(new Date(eta))):'No ETA')+'</div>'+likelyHTML(p).replace('class="sub likely"','class="sub likely" style="text-align:right"')+hailHTML(p).replace(/class="sub hail/,'style="text-align:right" class="sub hail'))+'</div></div>'+
    '<div class="body"><div class="lf">'+
    '<div class="seg">'+seg+'</div><div class="pct">'+pct+'% complete</div>'+
    (stages?'<div class="st">'+stages+'</div>':'')+
    '<div class="log" data-log></div>'+
    (p.next?'<div class="nx">Next heading // '+esc(p.next)+'</div>':'')+
    '</div><div class="rt">'+
    '<div class="sub">'+wd('crew')+' // '+esc(p.building||'current work')+'</div>'+
    '<div class="crew"><div class="radar" aria-hidden="true">'+(ws.some(w=>w.state!=='done')?'<i class="sw"></i>':'')+'<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="#8fb8ff" stroke-opacity=".45"/><circle cx="50" cy="50" r="28" fill="none" stroke="#8fb8ff" stroke-opacity=".25"/>'+blips+'</svg></div><div class="crewl"><div class="crewi" data-crewl>'+crew+'</div></div></div>'+
    '</div></div>'+
    '<div class="det'+(open[p.id]?' on':'')+'" data-det>'+esc(open[p.id]||'')+'</div>'+
    ft+
    updHTML(p)+
   '</div>'+
   '<div class="eb"></div><div class="bb"></div></section>'}

function detail(p,k){
  const ws=(p.workers||[]).map(w=>w.name+(w.state==='done'?' (done)':' (active)')).join(', ');
  const up=Date.parse(p.updated);
  return {rel:'Live now: '+(p.live||'none')+(p.live_at?' since '+hm(new Date(p.live_at)):'')+'.',
   bld:'Building: '+(p.building||'nothing')+'. Current step: '+(p.step||'')+'.'+(p.changed?' What changed: '+p.changed:''),
   crew:ws?wd('crew')+': '+ws+'.':wd('none')+'.',
   link:'Last report '+(up?hm(new Date(up))+', '+ago(Date.now()-up):'never')+'. Stale after '+STALE_MIN+' min with no update, down after '+DOWN_MIN+' min.',
   wait:'Waiting on you: '+(p.waiting||''),
   hist:'Recent reports, newest first:\n'+(history[p.id]||[]).slice().reverse().map(h=>hm(new Date(h.at))+' · '+(h.waiting?'⏸ '+h.waiting:h.step||'')+(h.pct!=null?' · '+h.pct+'%':'')).join('\n'),
   code:(p.name||'')+(p.next?' · Next: '+p.next:'')}[k]||''}


function stateOf(p){const ls=linkState(p),wait=isWait(p);return{ls,wait,done:isDone(p),pct:Math.max(0,Math.min(100,Number(p.pct)||0)),eta:Date.parse(p.eta),upd:Date.parse(p.updated)}}
function msgOf(p,S){if(S.wait)return['w','⏸ Waiting on you: '+p.waiting];if(S.ls==='power')return['s','Holding on reserve power'];if(S.ls==='stale')return['s','No report for a while'];if(S.ls==='down')return['s','Link down'];if(S.done)return['','Mission complete'];return['','All systems nominal']}
function tile(p){const S=stateOf(p),[mc,mt]=msgOf(p,S);
  return '<article class="tile'+(S.wait?' wait':'')+(S.ls!=='ok'&&!S.wait?' stale':'')+(S.done?' fin':'')+'" data-id="'+esc(p.id)+'" tabindex="0">'+
   '<button class="x" data-x title="Close (comes back when the project reports again)" aria-label="Close">'+ico('x')+'</button>'+pinBtn(p)+
   '<h3>'+esc(p.name||p.id)+(p.building?' // '+esc(p.building):'')+'</h3><div class="ttl">'+esc(p.step||'Standing by')+'</div>'+
   '<div class="mbar"><i style="width:'+S.pct+'%"></i></div>'+
   '<div class="trow"><span>'+S.pct+'% · '+(Array.isArray(p.workers)?p.workers.filter(w=>w.state!=='done').length:0)+' working</span><span>'+(S.eta&&!S.done?'ETA '+esc(hm(new Date(S.eta)))+' ':'')+(S.done?'<b class="eta fin">Done</b>':'<b class="eta" data-eta="'+(S.eta||'')+'" data-upd="'+(S.upd||'')+'"></b>')+'</span></div>'+
   '<div class="tmsg '+mc+'">'+esc(mt)+(S.wait?'<button class="ob" data-reply>Reply</button>':'')+'</div></article>'}
function row(p){const S=stateOf(p),[mc,mt]=msgOf(p,S);
  return '<div class="row'+(S.wait?' wait':'')+(S.ls!=='ok'&&!S.wait?' stale':'')+(S.done?' fin':'')+'" data-id="'+esc(p.id)+'" tabindex="0">'+
   '<span class="dot '+(S.wait?'w':S.ls==='stale'?'s':S.ls==='down'?'d':'')+'"></span>'+
   '<div class="nm">'+esc(p.name||p.id)+'<small>'+esc(p.building||p.code||'')+'</small></div>'+
   '<div class="sp'+(S.wait?' w':'')+'" title="'+esc(S.wait?mt:p.step||'')+'">'+esc(S.wait?mt:p.step||'Standing by')+'</div>'+
   '<div class="bc"><div class="mbar"><i style="width:'+S.pct+'%"></i></div><div class="lr" style="text-align:left">'+S.pct+'%</div></div>'+
   (S.done?'<div class="ce eta fin">Done</div>':'<div class="ce eta" data-eta="'+(S.eta||'')+'" data-upd="'+(S.upd||'')+'"></div>')+
   '<div class="lr">'+(S.upd?'Report '+esc(hm(new Date(S.upd))):'No report')+'</div>'+
   '<div class="ra">'+(S.wait?'<button class="ob" data-reply>Reply</button>':'')+'<button class="x" data-x title="Close (comes back when the project reports again)" aria-label="Close">'+ico('x')+'</button></div></div>'}
function hiddenBar(){
  const hid=projects.filter(isHidden);const el=$('hidBar');
  if(!hid.length){el.innerHTML='';return}
  el.innerHTML='<div><button class="chip" id="tgHid">'+(showHid?'Hide':'Show')+' '+hid.length+' closed</button></div>'+(showHid?hid.map(p=>'<div class="hl" data-id="'+esc(p.id)+'"><b>'+esc(p.name||p.id)+'</b><span>'+esc(p.step||'')+'</span><button class="chip" data-restore>Show again</button><button class="chip danger'+(armed===p.id?' arm':'')+'" data-remove>'+(armed===p.id?'Click again to remove for good':'Remove from fleet')+'</button></div>').join(''):'')}
let showHid=false;
// Out of Claude usage: yellow alert, warp core offline, a countdown to when power returns.
const CRYSTAL='<svg viewBox="0 0 64 96" aria-hidden="true"><path d="M32 2 58 30 32 94 6 30Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M6 30h52M32 2 20 30l12 64 12-64Z" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".7"/><path class="charge" d="M32 2 58 30 32 94 6 30Z"/></svg>';
function estimateReset(){
  const all=[];for(const id of Object.keys(history))for(const h of history[id]||[]){const t=Date.parse(h.at);if(t)all.push(t)}
  for(const p of projects){const t=Date.parse(p.updated);if(t)all.push(t)}
  if(!all.length)return null;
  const last=Math.max(...all),first=Math.min(...all.filter(t=>t>last-5*36e5));
  const d=new Date(first+5*36e5);if(d.getMinutes()||d.getSeconds()){d.setMinutes(0,0,0);d.setHours(d.getHours()+1)}
  return d.getTime()>Date.now()?d.getTime():null}
const hhmm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
let powerHidden=false;
function showPower(){const el=$('power');
  const keep=$('pwAt')&&$('pwAt').value;
  if(powerOut()&&!powerSet){const u=new Date(power.until),left=power.until-Date.now(),total=Math.max(1,power.until-(power.since||power.until-3*36e5)),f=Math.max(0,Math.min(1,1-left/total));
    if(powerHidden){el.className='warp slim on';el.innerHTML='<span class="k"><b class="bl">'+wd('tag')+'</b> // '+wd('off')+'</span><span>'+wd('back')+' <b class="eta" data-eta="'+power.until+'"></b> at '+esc(hm(u))+'</span><button class="chip" data-pw-show>Show</button>';el.__ask='';return}
    el.className='warp on';el.style.setProperty('--charge',f.toFixed(3));
    el.innerHTML='<div class="core">'+CRYSTAL+'<span>'+Math.round(f*100)+'%</span></div>'+
     '<div class="wtx"><div class="k"><b class="bl">'+wd('tag')+'</b> // '+wd('off')+'</div><div class="h">'+wd('head')+'</div>'+
     '<div class="s">'+wd('body')+'</div></div>'+
     '<div class="wcd"><div class="k">'+wd('back')+'</div><div class="eta" data-eta="'+power.until+'"></div><div class="s">at '+esc(hm(u))+(u.toDateString()!==new Date().toDateString()?' '+esc(u.toLocaleDateString([],{weekday:'short'})):'')+'</div>'+
     '<div class="wb"><button class="chip" data-pw-edit>Change time</button><button class="chip" data-pw-clear>Power is back</button></div></div><button class="wx" data-pw-hide title="Fold this to one line" aria-label="Fold">'+ico('x')+'</button>';
  }else if(powerSet||powerHint){
    if(el.classList.contains('ask')&&el.__ask===(powerSet?'set':'hint'))return;   // already asking: leave what is being typed alone
    el.__ask=powerSet?'set':'hint';
    const est=estimateReset();
    el.className='warp ask on';
    el.innerHTML='<div class="wtx"><div class="k">'+(powerHint?wd('quiet')+' '+esc(hm(new Date(powerHint.since))):wd('power'))+'</div><div class="h">'+(powerHint?'Out of Claude usage?':'When does your usage reset?')+'</div>'+
     '<div class="s">'+(est?'Filled in from when your projects started this usage window: '+esc(hm(new Date(est)))+'. If Claude showed a different time, change it. ':'Set the reset time Claude showed you. ')+wd('hold')+'</div></div>'+
     '<div class="wset"><div class="wb">'+[1,2,3,5].map(h=>'<button class="chip" data-pw-in="'+h+'">In '+h+' h</button>').join('')+'</div>'+
     '<div class="wb"><label>At <input type="time" id="pwAt"></label><button class="chip go" data-pw-at>Set</button><button class="chip" data-pw-no>'+(powerHint&&!powerSet?'No, still running':'Cancel')+'</button></div></div>';
    $('pwAt').value=keep||(est?hhmm(est):'');
    el.insertAdjacentHTML('beforeend','<button class="wx" data-pw-no title="Close" aria-label="Close">'+ico('x')+'</button>');
  }else{el.className='warp';el.innerHTML=''}
  if(!el.classList.contains('ask'))el.__ask=''}
function showUpdate(){const el=$('upd');if(!update){el.innerHTML=justUpdated?'<span>Updated to Fleet '+esc(justUpdated.to)+' (from '+esc(justUpdated.from)+').</span> <button class="chip" data-seen>OK</button>':'';return}
  el.innerHTML=update.state==='error'?'<span>Update failed: '+esc(update.error)+'</span> <button class="chip" data-install>Try again</button>'
   :update.state==='downloading'?'<span>Downloading Fleet '+esc(update.version)+'… it restarts by itself when it is installed.</span>'
   :'<span>Fleet '+esc(update.version)+' is ready'+(update.notes?': '+esc(update.notes):'')+'</span> <button class="chip go" data-install>Update now</button>'}
// Update the grid in place: a console whose markup is unchanged keeps its DOM node, so focus, hover and a click
// that is half-way through all survive a status update. Returns the nodes that were made new.
function patch(g,items,make){
  const old=new Map();for(const el of [...g.children]){if(el.dataset&&el.dataset.id)old.set(el.dataset.id,el);else el.remove()}
  const made=new Set();
  items.forEach((p,i)=>{const html=make(p);let el=old.get(p.id);old.delete(p.id);
    if(!el||el.__h!==html){const t=document.createElement('template');t.innerHTML=html;const n=t.content.firstElementChild;n.__h=html;if(el)el.replaceWith(n);el=n;made.add(n)}
    if(g.children[i]!==el)g.insertBefore(el,g.children[i]||null)});
  for(const el of old.values())el.remove();
  return made}
// A project's ETA record: what it promised for each finished job against how long it really took.
function etaRecordHTML(p){const st=etas[p.id];if(!st)return '';const jobs=(st.jobs||[]).slice().reverse();const d=ms=>{const m=Math.round(ms/60000);return m>=90?(m/60).toFixed(1).replace(/\.0$/,'')+' h':m+' min'};
  return '<h2 class="ph2">ETA record</h2><p class="phow">'+esc(FC.etaHabit(st).replace(/^./,c=>c.toUpperCase()))+', from '+st.n+' finished job'+(st.n>1?'s':'')+(st.own?'':' across the fleet (this project has fewer than 3 yet)')+'. Fleet uses this for the Likely time.</p>'+
   (jobs.length?'<ul class="hist erec">'+jobs.map(j=>'<li><span>'+esc(when(j.end))+'</span>'+esc(j.key||'Job')+' · promised '+d(j.promised||0)+', took '+d(j.took||0)+' <b class="'+(j.ratio<0.85?'early':j.ratio>1.15?'late':'ontime')+'">'+(j.ratio<0.85?'early':j.ratio>1.15?'late':'on time')+'</b></li>').join('')+'</ul>':'')}
// When everything lands: a bar per project from now to its likely finish, with the promised time marked.
function landHTML(){const now=Date.now(),rows=projects.filter(p=>!isHidden(p)&&!isDone(p)&&Date.parse(p.eta)).map(p=>{const eta=Date.parse(p.eta),L=likelyOf(p);return {p,eta,L,end:Math.max(eta,L?L.hi:0)}}).sort((a,b)=>(a.L?a.L.at:a.eta)-(b.L?b.L.at:b.eta));
  if(!rows.length)return '';const span=Math.min(12*36e5,Math.max(36e5,Math.max(...rows.map(r=>r.end))-now)),x=t=>Math.max(0,Math.min(100,(t-now)/span*100));
  const ticks=[],h0=Math.ceil(now/36e5)*36e5,step=span>6*36e5?2*36e5:36e5;for(let t=h0;t<=now+span;t+=step)ticks.push('<i style="left:'+x(t)+'%"><em>'+esc(hm(new Date(t)))+'</em></i>');   // on the hour
  return '<section class="land" aria-label="When everything lands"><h2 class="ph2">When everything lands</h2><div class="lscale">'+ticks.join('')+'</div>'+rows.map(({p,eta,L})=>{const late=eta<now;
    return '<div class="lrow" data-go="'+esc(p.id)+'"><b>'+esc(p.name||p.id)+'</b><div class="ltrack">'+
     (L?'<span class="lband" style="left:'+x(L.lo)+'%;width:'+Math.max(.8,x(L.hi)-x(L.lo))+'%"></span><span class="lbar" style="width:'+x(L.at)+'%"></span>':'<span class="lbar" style="width:'+x(eta)+'%"></span>')+
     '<span class="lpro" style="left:'+x(eta)+'%" title="Promised '+esc(hm(new Date(eta)))+'"></span></div><span class="lwhen">'+(late?'<em class="late">Late: was '+esc(hm(new Date(eta)))+'</em>':(L?'<b>'+esc(hm(new Date(L.at)))+'</b> <small>promised '+esc(hm(new Date(eta)))+'</small>':esc(hm(new Date(eta)))))+'</span></div>'}).join('')+'</section>'}
// Inbox: every question waiting on you, from every project, answered in one place. Keys: up/down (or j/k) to move,
// 1 to 6 to choose, r to reply in words. A choice still has its 5-second undo.
let inboxSel=0;
function inboxHTML(){const ws=projects.filter(p=>!isHidden(p)&&isWait(p)).sort((a,b)=>(Date.parse(a.updated)||0)-(Date.parse(b.updated)||0));
  if(!ws.length)return '<section class="inbox"><div class="empty">Nothing is waiting on you. Every project is working or done.</div></section>';
  inboxSel=Math.min(inboxSel,ws.length-1);
  return '<section class="inbox" aria-label="Inbox"><p class="ihelp">'+ws.length+' waiting on you, oldest first. <kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>1</kbd>–<kbd>6</kbd> or the letter to choose, <kbd>R</kbd> to reply.</p>'+
   ws.map((p,i)=>{const d=FC.cleanDecision(p.decision);return '<article class="iq'+(i===inboxSel?' sel':'')+'" data-id="'+esc(p.id)+'" data-i="'+i+'" tabindex="-1"><header><b>'+esc(p.name||p.id)+'</b><span>waiting '+esc(when(Date.parse(p.updated)))+'</span></header>'+
     '<p class="iw">'+esc(p.waiting)+'</p>'+decHTML(p,false)+(d?'':'')+'<div class="ia"><button class="ob" data-reply>Reply'+(d?' in words':'')+'</button></div></article>'}).join('')+'</section>'}
// Today: every report, answer and check-in from today across all projects, newest first, under a live summary.
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate()};
function todayHTML(){const now=Date.now(),day=dayKey(now),isToday=t=>dayKey(Date.parse(t)||0)===day,nm=id=>{const p=projects.find(x=>x.id===id);return p?(p.name||p.id):id};
  const ev=[];
  for(const id of Object.keys(history)){const h=history[id]||[];h.forEach((e,i)=>{if(!isToday(e.at))return;const prev=h[i-1]||{};
    const tags=[];if(e.done&&!prev.done)tags.push(['fin','Finished']);if(e.waiting&&e.waiting!==prev.waiting)tags.push(['ask','Asked you: '+e.waiting]);if(e.live&&prev.live!==undefined&&e.live!==prev.live)tags.push(['rel','Live: '+e.live]);
    if(!tags.length&&e.step===prev.step&&e.pct===prev.pct)return;
    ev.push({at:Date.parse(e.at),id,tags,step:e.step,pct:e.pct})})}
  for(const id of Object.keys(replies))for(const r of replies[id]||[])if(isToday(r.at))ev.push({at:Date.parse(r.at),id,you:r.ping?(r.auto?'Fleet asked for an update':'You asked for an update'):'You: '+r.text});
  ev.sort((a,b)=>b.at-a.at);
  const live=projects.filter(p=>!isHidden(p)),fin=live.filter(p=>isDone(p)&&isToday(p.updated)),wt=live.filter(isWait),run=live.filter(p=>!isDone(p)&&!isWait(p)&&isToday(p.updated)),na=live.filter(notAnswering);
  const list=a=>a.map(p=>'<button class="tn" data-go="'+esc(p.id)+'">'+esc(p.name||p.id)+'</button>').join(' ');
  return landHTML()+'<section class="today" aria-label="Today">'+
   '<div class="tsum"><div class="tcnt"><b>'+fin.length+'</b><span>finished</span></div><div class="tcnt w"><b>'+wt.length+'</b><span>waiting on you</span></div><div class="tcnt"><b>'+run.length+'</b><span>at work</span></div>'+(na.length?'<div class="tcnt w"><b>'+na.length+'</b><span>not answering</span></div>':'')+
    '<div class="tnames">'+(wt.length?'<div><em>Waiting on you</em> '+list(wt)+'</div>':'')+(fin.length?'<div><em>Finished</em> '+list(fin)+'</div>':'')+(na.length?'<div><em>Not answering</em> '+list(na)+'</div>':'')+'</div>'+
    '<div class="tlast">'+(summary&&summary.at?'Daily summary sent at '+esc(hm(new Date(summary.at)))+(dayKey(Date.parse(summary.at))===day?'':' ('+esc(new Date(summary.at).toLocaleDateString([],{weekday:'short'}))+')'):'The daily summary goes out at the time set in Options.')+'</div></div>'+
   (ev.length?'<ol class="tlog">'+ev.slice(0,200).map(e=>'<li data-go="'+esc(e.id)+'"><time>'+esc(hm(new Date(e.at)))+'</time><b>'+esc(nm(e.id))+'</b><span>'+
     (e.you?'<i class="you">'+esc(e.you)+'</i>':(e.tags.map(([k,t])=>'<i class="'+k+'">'+esc(t)+'</i>').join('')+(e.tags.some(t=>t[0]==='ask')?'':esc(e.step||'')+(e.pct!=null&&e.pct!==''?' <small>'+e.pct+'%</small>':''))))+'</span></li>').join('')+'</ol>'
    :'<div class="empty">Nothing reported yet today.</div>')+'</section>'}
function render(){
  const g=$('grid');
  const {id:solo,tab}=route();
  let list=solo?projects.filter(p=>p.id===solo):projects.filter(p=>!isHidden(p));
  const fin=solo?[]:list.filter(gone);if(!solo&&!showDone)list=list.filter(p=>!gone(p));
  $('doneBar').innerHTML=fin.length&&!((view==='today'||view==='inbox')&&!solo)?'<button id="tgDone">'+(showDone?'Hide':'Show')+' '+fin.length+' completed</button>':'';
  const qq=query.trim().toLowerCase();if(!solo&&qq)list=list.filter(p=>[p.name,p.id,p.step,p.waiting,p.log,p.building,p.live,p.next].some(v=>String(v||'').toLowerCase().includes(qq)));
  const sorted=[...list].sort((a,b)=>(!!b.waiting-!!a.waiting)||(!!pinned[b.id]-!!pinned[a.id])||(isDone(a)-isDone(b))||String(a.name||a.id).localeCompare(String(b.name||b.id)));
  $('back').classList.toggle('on',!!solo);
  const sp=solo&&projects.find(p=>p.id===solo);
  $('ptabs').innerHTML=sp?TABS.map(t=>'<button class="chip" role="tab" data-tab="'+t+'" aria-selected="'+(t===tab)+'">'+TABN[t]+(t==='reply'&&sp.waiting?' <b class="bl">●</b>':'')+'</button>').join(''):'';
  const paneOn=!!(sp&&tab!=='status');$('pane').classList.toggle('on',paneOn);$('decks').classList.toggle('off',paneOn);
  if(paneOn)pane(sp,tab);else if($('pane').__h){$('pane').__h='';$('pane').innerHTML=''}
  let fresh=null;const g2=$('grid2');g2.innerHTML='';$('deck1').classList.remove('on');$('deck2').classList.remove('on');
  if((view==='today'||view==='inbox')&&!solo){const h=view==='today'?todayHTML():inboxHTML();if(g.__h!==h){g.__h=h;g.className='grid tdy';g.innerHTML=h}}
  else if(!sorted.length){g.__h='';g.innerHTML='<div class="empty">'+(solo?'No console named '+esc(solo)+' is reporting.':(feed.ok?'No operations reporting right now. A project shows up here when its Claude posts its first status.':'No reports to show until Fleet can reach your status feed.'))+'</div>'}
  else{g.__h='';const v=solo?'consoles':view,make=v==='tiles'?tile:v==='list'?row:card,cls=n=>v==='tiles'?'tiles':v==='list'?'list':'grid'+(n===1?' one':'');
    // Claude Code sessions on the top deck, chats and Cowork projects on the one below (only split when both have some)
    const A=solo?sorted:sorted.filter(isCode),B=solo?[]:sorted.filter(p=>!isCode(p)),split=A.length&&B.length;
    const top=split||A.length?A:B;
    g.className=cls(top.length);fresh=patch(g,top,make);
    if(split){g2.className=cls(B.length);for(const n of patch(g2,B,make))fresh.add(n);$('deck1').classList.add('on');$('deck2').classList.add('on')}}
  hiddenBar();
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  const db=$('denseBtn');if(db){db.setAttribute('aria-pressed',String(dense));db.hidden=view!=='consoles'}
  {const q=$('q');if(q)q.hidden=!(query||projects.filter(p=>!isHidden(p)).length>=6)||view==='today'||view==='inbox'||!!solo}
  {const ib=document.querySelector('.tbar [data-view=inbox]');if(ib){const n=projects.filter(p=>!isHidden(p)&&isWait(p)).length;ib.textContent='Inbox'+(n?' ('+n+')':'')}}
  $('ttl').textContent=wd('title');setIco(warpBtn,'bolt',wd('power'));labelCheck();labelBrief();newBtn.textContent=wd('newm');$('backBtn').textContent='← '+wd('all');{const cb=document.querySelector('.tbar [data-view=consoles]');if(cb)cb.textContent=wd('cards')}$('deck1').querySelector('span').textContent=wd('deck1');$('deck2').querySelector('span').textContent=wd('deck2');
  $('decks').querySelectorAll('.con').forEach(el=>{if(fresh&&!fresh.has(el))return;const cl=el.querySelector('[data-crewl]');if(cl)requestAnimationFrame(()=>{cl.scrollTop=cl.scrollHeight;crewFade(cl)})});
  $('decks').querySelectorAll('.con').forEach(el=>{if(fresh&&!fresh.has(el))return;const p=projects.find(x=>x.id===el.dataset.id),L=el.querySelector('[data-log]');if(!L)return;
    const txt=wd('log')+': '+(p.log||'No entries.');
    if(typed[p.id]===txt||!motion){typed[p.id]=txt;L.textContent=txt}else{typed[p.id]=txt;let i=0;(function ty(){if(!L.isConnected)return;L.textContent=txt.slice(0,i)+(i<txt.length?'▌':'');if(i++<txt.length)setTimeout(ty,22)})()}});
  const w=sorted.filter(p=>p.waiting&&String(p.waiting).trim());
  const al=$('alert');
  const wa=w.filter(p=>!isAcked(p)&&!isSnoozed(p)&&!(p.id===solo&&tab!=='status'));   // the project's own screen already shows its question
  if(wa.length){al.classList.add('on');al.innerHTML=wa.map(p=>{const t='⏸ Waiting on you: '+(p.name||p.id)+': '+p.waiting;return '<div class="al" data-id="'+esc(p.id)+'"><span title="'+esc(t)+'">'+esc(t)+'</span>'+
    '<button class="ab" data-reply>Reply</button><button class="ab" data-snooze="15" title="Hide this alert for 15 minutes">Snooze 15 min</button><button class="ab" data-snooze="60" title="Hide this alert for an hour">1 h</button>'+
    '<button class="ax" title="Close this alert, here and on its console (it comes back if the question changes; Reply still has it)" aria-label="Close alert">'+ico('x')+'</button></div>'}).join('')}else{al.classList.remove('on');al.innerHTML=''}
  w.forEach(p=>{if(isAcked(p))document.querySelectorAll('[data-id="'+CSS.escape(p.id)+'"].wait').forEach(e=>e.classList.add('ack'))});
  const st=sorted.filter(p=>linkState(p)!=='ok').length;
  $('cnt').textContent=(solo?'Single console // ':'')+(sorted.length-sorted.filter(isDone).length)+' running'+(sorted.filter(isDone).length?' · '+sorted.filter(isDone).length+' finished':'')+' · '+(w.length?w.length+' need you':'none need you')+(st?' · '+st+' quiet':'')+(sorted.filter(notAnswering).length?' · '+sorted.filter(notAnswering).length+' not answering':'')+(qq?' · showing '+sorted.length+' for “'+query.trim()+'”':'');
  document.title=(wa.length?'⏸ ':'')+'Fleet bridge status'+(build?' '+build.version+' (build '+build.build+')':'');
  tick()}

$('doneBar').addEventListener('click',e=>{if(e.target.id==='tgDone'){showDone=!showDone;render()}});
addEventListener('hashchange',render);
$('alert').addEventListener('click',e=>{const al=e.target.closest('.al');if(!al)return;const id=al.dataset.id,p=projects.find(q=>q.id===id);if(!p)return;
  if(e.target.closest('[data-reply]')){go(id,'reply');return}
  const z=e.target.closest('[data-snooze]');if(z){const m=Number(z.dataset.snooze);snoozed[id]={text:String(p.waiting||''),until:Date.now()+m*60000};window.fleet.snooze(id,p.waiting,m);render();return}
  if(!e.target.closest('.ax'))return;acked[id]=String(p.waiting||'');window.fleet.ack(id,p.waiting);render()});
const el_reset=()=>{$('power').__ask='';$('power').classList.remove('ask')};
$('power').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  const set=t=>{power={until:t,since:Date.now()};powerSet=false;powerHidden=false;el_reset();window.fleet.setPower(t);showPower();render()};
  if(b.dataset.pwIn)set(Date.now()+Number(b.dataset.pwIn)*36e5);
  else if(b.hasAttribute('data-pw-at')){const v=$('pwAt').value;if(!/^\d\d:\d\d$/.test(v)){$('pwAt').focus();return}const [h,m]=v.split(':').map(Number),d=new Date();d.setHours(h,m,0,0);if(d<=new Date())d.setDate(d.getDate()+1);set(d.getTime())}
  else if(b.hasAttribute('data-pw-no')){if(powerHint){window.fleet.powerHintNo(powerHint.since);powerHint=null}powerSet=false;el_reset();showPower()}
  else if(b.hasAttribute('data-pw-edit')){powerSet=true;el_reset();showPower()}
  else if(b.hasAttribute('data-pw-hide')){powerHidden=true;showPower()}
  else if(b.hasAttribute('data-pw-show')){powerHidden=false;showPower()}
  else if(b.hasAttribute('data-pw-clear')){power=null;window.fleet.setPower(0);showPower();render()}});
$('upd').addEventListener('click',e=>{if(e.target.closest('[data-seen]')){justUpdated=null;window.fleet.seenUpdated();showUpdate();return}if(e.target.closest('[data-install]')){e.target.disabled=true;e.target.textContent='Downloading…';window.fleet.installUpdate()}});
$('decks').addEventListener('keydown',e=>{if(e.key==='Enter'){const t=e.target.closest('.tile,.row,.con');if(t&&e.target===t)go(t.dataset.id)}});
addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();fullBtn.onclick()}else if(e.key==='Escape'&&route().id&&!document.fullscreenElement&&!e.target.closest('textarea')){window.history.replaceState(null,'',location.pathname+location.search);render()}});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;window.fleet.setView({view});if(location.hash)window.history.replaceState(null,'',location.pathname);render()});
$('denseBtn').onclick=()=>{dense=!dense;sized={};window.fleet.setView({dense});render()};
$('ptabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)go(route().id,b.dataset.tab)});
$('hidBar').addEventListener('click',async e=>{
  if(e.target.id==='tgHid'){showHid=!showHid;armed=null;hiddenBar();return}
  const h=e.target.closest('.hl');if(!h)return;const id=h.dataset.id;
  if(e.target.closest('[data-restore]')){delete dismissed[id];window.fleet.restore(id);render();return}
  if(e.target.closest('[data-remove]')){if(armed!==id){armed=id;hiddenBar();return}armed=null;e.target.textContent='Removing…';const r=await window.fleet.removeProject(id);if(!r.ok)$('note').textContent='Could not remove '+id+': '+r.error;}
});
$('grid').addEventListener('click',e=>{const t=e.target.closest('[data-go]');if(t&&$('grid').classList.contains('tdy'))go(t.dataset.go)});
document.addEventListener('keydown',e=>{if(view!=='inbox'||route().id||/INPUT|TEXTAREA|SELECT/.test((e.target&&e.target.tagName)||''))return;const items=[...document.querySelectorAll('.inbox .iq')];if(!items.length)return;
  if(e.key==='ArrowDown'||e.key==='j'){inboxSel=Math.min(items.length-1,inboxSel+1);e.preventDefault()}else if(e.key==='ArrowUp'||e.key==='k'){inboxSel=Math.max(0,inboxSel-1);e.preventDefault()}
  else if(/^[1-6a-f]$/i.test(e.key)){const n=/\d/.test(e.key)?Number(e.key)-1:e.key.toLowerCase().charCodeAt(0)-97,b=items[inboxSel]&&items[inboxSel].querySelectorAll('[data-opt]')[n];if(b)b.click();e.preventDefault();return}
  else if(e.key==='r'||e.key==='R'){const b=items[inboxSel]&&items[inboxSel].querySelector('[data-reply]');if(b)b.click();e.preventDefault();return}else return;
  items.forEach((x,i)=>x.classList.toggle('sel',i===inboxSel));items[inboxSel].scrollIntoView({block:'nearest'})});
$('mgo').addEventListener('click',async e=>{e.preventDefault();const where=(document.querySelector('input[name=mwhere]:checked')||{}).value||'code';
  const r=await window.fleet.newMission({name:$('mname').value,task:$('mtask').value,where});
  if(!r.ok){$('mmsg').textContent=r.error;return}
  $('mmsg').textContent=r.where==='chat'?'Opened a new chat with the task filled in. It is on the bridge now as '+r.id+'.':'Opened Claude Code. The task is on your clipboard: paste it into a new session. It is on the bridge now as '+r.id+'.';
  setTimeout(()=>{const d=$('mdlg');if(d&&d.open)d.close();$('mname').value='';$('mtask').value=''},3500)});
$('mcancel').addEventListener('click',e=>{e.preventDefault();$('mdlg').close()});
$('q').addEventListener('input',e=>{query=e.target.value;render()});
$('q').addEventListener('keydown',e=>{if(e.key==='Escape'){query='';e.target.value='';render()}});
$('backBtn').addEventListener('click',()=>{window.history.replaceState(null,'',location.pathname+location.search);render()});
$('decks').addEventListener('click',e=>{
  const card=e.target.closest('[data-id]');if(!card)return;const id=card.dataset.id,p=projects.find(q=>q.id===id);if(!p)return;const solo=route().id===id;
  if(e.target.closest('[data-reply]')){go(id,'reply');return}
  if(e.target.closest('[data-check]')){const b=e.target.closest('[data-check]');b.disabled=true;b.textContent='Asking…';window.fleet.checkIn([id]).then(r=>{if(!r.ok){b.disabled=false;b.textContent='Not sent: try again';b.title=r.error||''}}).catch(()=>{b.disabled=false;b.textContent='Not sent: try again'});return}
  if(e.target.closest('[data-wake]')){try{navigator.clipboard.writeText(e.target.closest('[data-wake]').dataset.wake||'p')}catch{}window.fleet.openChat(id);return}
  if(e.target.closest('[data-pin]')){window.fleet.pin(id,!pinned[id]);return}
  if(e.target.closest('[data-x]')){window.fleet.dismiss(id,p.updated||'');dismissed[id]=String(p.updated||'');if(solo)window.history.replaceState(null,'',location.pathname);render();return}
  if(e.target.closest('[data-solo]')){go(id);return}
  if(e.target.closest('[data-more]')){sized[id]=isMini(p)?'full':'mini';render();return}
  const b=e.target.closest('.pl');
  if(b){const k=b.dataset.d;if(k==='wait'){go(id,'reply');return}if(k==='hist'){go(id,'log');return}
    const m=detail(p,k);if(!solo){open[id]=m;go(id);return}
    const d=card.querySelector('[data-det]');if(open[id]===m){delete open[id];d.classList.remove('on')}else{open[id]=m;d.textContent=m;d.classList.add('on')}return}
  if(!solo&&!e.target.closest('button,a,input,textarea'))go(id)});

// The project screen: its own tabs, so a project can be run from here once it has been started in Claude.
const when=t=>{const d=new Date(t);return hm(d)+(d.toDateString()!==new Date().toDateString()?' '+d.toLocaleDateString([],{weekday:'short'}):'')};
function pane(p,tab){
  const el=$('pane'),wait=!!(p.waiting&&String(p.waiting).trim()),sent=(replies[p.id]||[]).slice().reverse();
  const seen=Date.parse(p.reply_seen)||0,nc=Date.parse(p.next_check),hasChat=!!chatOf(p);
  const listen=!!p.listening&&!(nc&&nc<Date.now()-10*60000);
  let h='<div class="ph"><div><div class="sub">'+esc(p.name||p.id)+(p.building?' // '+esc(p.building):'')+'</div><div class="ttl">'+esc(p.step||'Standing by')+'</div></div></div>';
  if(tab==='reply'){
    const how=wait?(listen?'Claude is waiting for you and checks for your answer'+(nc?' next at '+esc(when(nc)):' every few minutes')+'.':hasChat?'Claude has stopped to wait. Send copies your answer and opens the chat in Claude: paste it there with Ctrl+V.':'Claude has stopped to wait and is not checking for replies.')
      :isDone(p)?(hasChat?'This work is finished. Send copies your message and opens the chat so you can start the next round.':'This work is finished.')
      :'Claude is working. Your message reaches it at its next step.';
    const dd=wait&&dec(p);
    h+=(wait?'<div class="pq w">⏸ Claude asks: '+esc(p.waiting)+'</div>':'')+'<p class="phow">'+how+'</p>'+
     (dd?decHTML(p,true)+'<p class="phow">'+(dd.other?'Or answer in your own words:':'Or send a note with your choice:')+'</p>':'')+
     '<textarea id="rtxt" rows="5" placeholder="Type your answer or new instructions for Claude" aria-label="Message to Claude"></textarea>'+
     '<div class="wb"><button class="btn or" data-send>Send to Claude</button>'+(hasChat?'<button class="btn gh" data-paste title="Copy the message and open this chat in Claude">Copy and open chat</button>':'')+'<span class="rmsg" role="status">'+esc(rmsg[p.id]||'')+'</span></div>'+
     (sent.length?'<h2 class="ph2">Sent</h2><ul class="sent">'+sent.map(r=>{const t=Date.parse(r.at);return '<li><span>'+esc(when(t))+'</span><span class="tx">'+esc(r.text)+'</span><b class="'+(seen>=t?'ok':'')+'">'+(seen>=t?'✓ Claude has it':r.via==='chat'?'Copied to the chat':'Waiting for Claude to pick it up')+'</b></li>'}).join('')+'</ul>':'');
  }else if(tab==='log'){
    const hs=(history[p.id]||[]).slice().reverse(),st=Array.isArray(p.stages)?p.stages:[];
    h+='<div class="plog">'+esc(wd('log')+': '+(p.log||'No entries.'))+'</div>'+(p.changed?'<p><b>Changed:</b> '+esc(p.changed)+'</p>':'')+(p.next?'<p><b>Next:</b> '+esc(p.next)+'</p>':'')+
     (st.length?'<h2 class="ph2">Stages</h2><ol class="stg">'+st.map(x=>'<li class="'+(x.state==='done'?'dn':x.state==='now'?'nw':'')+'">'+esc(x.name)+'</li>').join('')+'</ol>':'')+
     etaRecordHTML(p)+'<h2 class="ph2">Reports</h2>'+(hs.length?'<ul class="hist">'+hs.map(x=>'<li><span>'+esc(when(Date.parse(x.at)))+'</span>'+esc(x.waiting?'⏸ '+x.waiting:x.step||'')+(x.pct!=null?' · '+esc(x.pct)+'%':'')+'</li>').join('')+'</ul>':'<p class="phow">No reports kept yet.</p>');
  }else{
    const z=isSnoozed(p)?snoozed[p.id]:null;
    h+=(wait?'<div class="pq w">⏸ '+esc(p.waiting)+'</div>':'<p class="phow">Nothing is waiting on you here.</p>')+
     (z?'<p class="phow">Alert snoozed until '+esc(hm(new Date(z.until)))+'.</p>':'')+
     '<div class="wb">'+(wait?'<button class="btn gh" data-psnooze="15">Snooze 15 min</button><button class="btn gh" data-psnooze="60">Snooze 1 h</button><button class="btn gh" data-pack>Dismiss this alert</button>':'')+
     (hasChat?'<button class="btn gh" data-pchat>Open chat in Claude</button>':'')+
     (isMarked(p)?'<button class="btn gh" data-punmark>Undo Mark complete</button>':p.done===true?'':'<button class="btn gh" data-pmark title="For work that finished without its Claude saying so. Only on this PC; the next report from the project replaces it.">Mark complete</button>')+
     '<button class="btn gh" data-phide>Close this console</button></div>'+
     (isMarked(p)?'<p class="phow">You marked this complete. It shows as done until the project reports again.</p>':'')+
     '<p class="phow">A dismissed alert comes back when Claude asks something new. A closed console comes back when the project reports again.</p>';
  }
  if(el.__h===h)return;
  const ta=$('rtxt'),had=ta&&document.activeElement===ta,pos=ta&&[ta.selectionStart,ta.selectionEnd];
  el.__h=h;el.innerHTML=h;
  const nt=$('rtxt');if(nt){nt.value=drafts[p.id]||'';if(had){nt.focus();nt.setSelectionRange(pos[0],pos[1])}}}
$('pane').addEventListener('input',e=>{if(e.target.id==='rtxt')drafts[route().id]=e.target.value});
$('pane').addEventListener('keydown',e=>{if(e.target.id==='rtxt'&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();sendIt('')}});
async function sendIt(how){const id=route().id,ta=$('rtxt'),text=(ta&&ta.value||'').trim();if(!text){rmsg[id]='Type a message first.';ta&&ta.focus();render();return}
  const btns=$('pane').querySelectorAll('[data-send],[data-paste]');btns.forEach(b=>b.disabled=true);rmsg[id]='Sending…';$('pane').querySelector('.rmsg').textContent=rmsg[id];
  let r;try{r=await window.fleet.sendReply(id,text,how)}catch(e){r={ok:false,error:String(e)}}
  btns.forEach(b=>b.disabled=false);
  if(r.ok){drafts[id]='';if(ta)ta.value='';rmsg[id]=r.handed==='chat'?'Copied, and the chat is opening in Claude: paste with Ctrl+V and press Enter.':'Sent'+(r.saved==='drive'?' through Google Drive':'')+'. Claude picks it up at its next check.'}
  else rmsg[id]='Not sent: '+(r.error||'unknown error');
  $('pane').__h='';render()}
$('pane').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const id=route().id,p=projects.find(q=>q.id===id);if(!p)return;
  if(b.hasAttribute('data-send'))sendIt('');else if(b.hasAttribute('data-paste'))sendIt('paste');
  else if(b.dataset.psnooze){const m=Number(b.dataset.psnooze);snoozed[id]={text:String(p.waiting||''),until:Date.now()+m*60000};window.fleet.snooze(id,p.waiting,m);render()}
  else if(b.hasAttribute('data-pack')){acked[id]=String(p.waiting||'');window.fleet.ack(id,p.waiting);render()}
  else if(b.hasAttribute('data-pchat'))window.fleet.openChat(id);
  else if(b.hasAttribute('data-pmark')){marked[id]=String(p.updated||'');window.fleet.markDone(id,p.updated||'');render()}
  else if(b.hasAttribute('data-punmark')){delete marked[id];window.fleet.markDone(id,null);render()}
  else if(b.hasAttribute('data-phide')){window.fleet.dismiss(id,p.updated||'');dismissed[id]=String(p.updated||'');window.history.replaceState(null,'',location.pathname);render()}});

function crewFade(cl){cl.classList.toggle('fd',cl.scrollTop>2)}
$('decks').addEventListener('scroll',e=>{if(e.target.matches&&e.target.matches('[data-crewl]'))crewFade(e.target)},true);
function tick(){
  document.querySelectorAll('[data-ago]').forEach(e=>{const t=ago(Date.now()-Number(e.dataset.ago));if(e.textContent!==t)e.textContent=t});
  document.querySelectorAll('[data-cd]').forEach(e=>{e.textContent=String(Math.max(0,Math.ceil((Number(e.dataset.cd)-Date.now())/1000)))});
  const n=new Date();$('clk').textContent=hm(n);$('sdt').textContent=clockLine(n);
  // Ahead of the ETA: a countdown. Past it: LATE and by how much, and the line under it says why, so a stale
  // estimate reads as stale instead of a timer counting up for hours.
  document.querySelectorAll('.eta[data-eta]').forEach(e=>{const t=Number(e.dataset.eta);if(!t){e.textContent='--:--';return}let x=Math.round((t-Date.now())/1000);const late=x<0;x=Math.abs(x);
    const hms=(x/3600|0)+':'+String((x%3600)/60|0).padStart(2,'0')+':'+String(x%60).padStart(2,'0');
    e.classList.toggle('late',late);
    if(!late||e.closest('.warp')){e.textContent=hms;return}
    e.textContent='Late '+(x>=3600?(x/3600|0)+' h '+String((x%3600)/60|0).padStart(2,'0'):((x/60|0)||1)+' min');
    const sub=e.parentElement&&e.parentElement.querySelector('.etasub'),u=Number(e.dataset.upd);
    if(sub)sub.textContent='ETA was '+hm(new Date(t))+(u&&u<t?' · no report since':' · not re-estimated')})}
setInterval(()=>{tick();if(power&&power.until<=Date.now()){power=null;showPower();render()}else if(powerOut()){const c=$('power').querySelector('.core span');if(c){const f=Math.max(0,Math.min(1,1-(power.until-Date.now())/Math.max(1,power.until-(power.since||power.until-3*36e5))));c.textContent=Math.round(f*100)+'%';$('power').style.setProperty('--charge',f.toFixed(3))}}},1000);
let lastStale='';setInterval(()=>{const k=projects.map(p=>linkState(p)+gone(p)).join();if(k!==lastStale){lastStale=k;render()}},20000);



// A rebuilt console's radar sweep and its contacts join the running beat instead of starting over.
const BEAT={sw:3000,bl:900};
new MutationObserver(ms=>{const t=performance.now();for(const m of ms)for(const n of m.addedNodes){if(n.nodeType!==1)continue;
  for(const e of [n,...n.querySelectorAll('.sw,.bl,.bp')]){const k=e.classList&&(e.classList.contains('sw')?'sw':e.classList.contains('bl')?'bl':e.classList.contains('bp')?'bp':'');if(!k)continue;
    // a contact's ping lands when the sweep reaches it: the same beat, shifted by its angle (always a negative delay, so it never waits)
    e.style.animationDelay=(k==='bp'?(((Number(e.dataset.ph)||0)-t%3000)%3000+3000)%3000-3000:-(t%BEAT[k]))+'ms'}}}).observe(document.body,{childList:true,subtree:true});
/* live feed from the app */
let feed={ok:false,error:'Connecting…'};
// Icons for the round buttons: plain strokes in the button's own colour, no icon font or library.
const ICO={speaker:'<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',belloff:'<path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l2 2H8"/><path d="M10 20a2 2 0 0 0 4 0M3 3l18 18"/>',
  bolt:'<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>',max:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',min:'<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  game:'<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".9" fill="currentColor"/><circle cx="18" cy="13.5" r=".9" fill="currentColor"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',

  star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',starf:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor"/>',
  up:'<path d="m6 15 6-6 6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',focus:'<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>'};
const ico=n=>'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+ICO[n]+'</svg>';
// A round icon button keeps its words for screen readers (and tests) in a hidden span, and as its tooltip.
function setIco(b,n,label){b.innerHTML=ico(n)+'<span class="sr">'+esc(label)+'</span>';b.title=label+(b.dataset.tip?': '+b.dataset.tip:'')}
function itool(n,label,fn,extra=''){const b=tool(label,'gh ib '+extra,fn);setIco(b,n,label);return b}
function tool(label,cls,fn){const b=document.createElement('button');b.className='btn '+cls;b.textContent=label;b.onclick=fn;$('tools').appendChild(b);return b}
// Check in: ask the projects' Claudes for a fresh status.
// (Refresh moved to Options as "Check now": Fleet already looks every few seconds by itself.)
const quietOnes=()=>projects.filter(p=>!isDone(p)&&!isWait(p)&&!gone(p)&&['stale','down'].includes(linkState(p)));
// Always on the toolbar. With projects gone quiet it asks just those; with none quiet it asks every one still at work.
const workingOnes=()=>projects.filter(p=>!isDone(p)&&!isWait(p)&&!gone(p));
const checkBtn=tool('Check in','gh',async()=>{if(checkBtn.disabled)return;const q=quietOnes(),ids=(q.length?q:workingOnes()).map(p=>p.id);
  if(!ids.length){checkBtn.textContent='Nobody at work';checkBtn.disabled=true;setTimeout(()=>{checkBtn.disabled=false;labelCheck()},2500);return}
  checkBtn.disabled=true;checkBtn.textContent='Asking…';
  let r;try{r=await window.fleet.checkIn(ids)}catch(e){r={ok:false,error:String(e)}}
  checkBtn.textContent=r.ok?'Asked '+r.sent:'Not sent';checkBtn.title=r.ok?'Each one answers at its next check; a stopped session cannot, and its console offers the chat':(r.error||'');
  setTimeout(()=>{checkBtn.disabled=false;labelCheck()},2500)});
checkBtn.id='checkBtn';checkBtn.title='Ask for a fresh status: the quiet projects, or every one at work when none is quiet';
function labelCheck(){const n=quietOnes().length;if(!checkBtn.disabled)checkBtn.textContent=wd('ping')+(n>1?' ('+n+')':'')}
const warpBtn=itool('bolt','Warp core',()=>{if(powerOut()){powerHidden=false;showPower()}else{powerSet=!powerSet;el_reset();showPower()}$('power').scrollIntoView({block:'nearest'})});
warpBtn.dataset.tip='Claude usage ran out? Set when it comes back, and Fleet counts down to it';setIco(warpBtn,'bolt','Warp core');
const muteBtn=itool('bell','Sound on',()=>{sound=!sound;if(!sound)stopTalk();labelMute();muteBtn.setAttribute('aria-pressed',String(!sound));window.fleet.setMute(!sound)});
muteBtn.id='muteBtn';function labelMute(){setIco(muteBtn,sound?'bell':'belloff',sound?'Sound on':'Sound off');muteBtn.title=(sound?'Sound on':'Sound off')+': alert sounds and the voice (notifications still show)';muteBtn.setAttribute('aria-pressed',String(!sound))}
const fullBtn=itool('max','Full screen',()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else document.documentElement.requestFullscreen().catch(()=>{})});

addEventListener('fullscreenchange',()=>{const on=!!document.fullscreenElement;setIco(fullBtn,on?'min':'max',on?'Exit full screen (F11)':'Full screen (F11)');fullBtn.setAttribute('aria-pressed',String(on))});
const briefBtn=itool('speaker','Brief me',()=>{if(briefing){stopTalk();return}if(!sound){setIco(briefBtn,'belloff','Sound is off');setTimeout(labelBrief,1800);return}briefing=true;labelBrief();say(briefText(),()=>{briefing=false;labelBrief()})});briefBtn.id='briefBtn';briefBtn.title='Read out where every project stands (click again to stop)';
const newBtn=tool('New mission','gh',()=>{const d=$('mdlg');if(d&&!d.open){$('mmsg').textContent='';d.showModal();$('mname').focus()}});newBtn.id='newBtn';newBtn.title='Start a new project that reports to Fleet from its first minute';
const gameBtn=itool('game','Games',()=>window.FleetGames&&window.FleetGames.open());
gameBtn.title='Games: they pause when a project needs you';
window.fleetGo=(id,tab)=>go(id,tab);
const optBtn=itool('gear','Options',()=>window.fleet.openOptions(),'or');
// The toolbar in a set order: the two things you do, then the round icons.
{const T=$('tools'),sep=document.createElement('span');sep.className='tsep';sep.setAttribute('aria-hidden','true');for(const b of [checkBtn,newBtn,sep,briefBtn,warpBtn,muteBtn,fullBtn,gameBtn,optBtn])T.appendChild(b)}
// When Fleet cannot reach the status feed, say so plainly, with the two ways out, instead of an empty bridge.
function showNote(){const n=$('note');
  if(!feed.ok){const h='<b>Fleet cannot see your projects right now.</b> <span>'+esc(feed.error||'Link down.')+(feed.at?' Showing the last reports, from '+esc(hm(new Date(feed.at)))+'.':'')+'</span><span class="nb"><button class="chip go" data-opts>Open Options</button><button class="chip" data-retry>Try again</button></span>';
    if(n.__h!==h){n.__h=h;n.className='down';n.innerHTML=h;n.querySelector('[data-opts]').onclick=()=>window.fleet.openOptions();n.querySelector('[data-retry]').onclick=()=>window.fleet.refresh()}return}
  n.__h='';n.className=feed.warn?'warn':'';n.textContent=feed.warn?'GitHub feed: '+feed.warn+' Showing Drive reports only.':''}
window.fleet.onStatus(({etas:et,pinned:pn,summary:sm,projects:list,feed:f,settings:st,dismissed:dm,marked:mk,acked:ak,build:bd,snoozed:sz,replies:rp,history:hs,update:up,power:pw,powerHint:ph,justUpdated:ju})=>{
  if(sz)snoozed={...sz};if(rp)replies=rp;if(hs)history=hs;update=up||null;showUpdate();power=pw||null;powerHint=ph||null;showPower();justUpdated=ju||null;sound=!st||st.sound!==false;showUpdate();labelMute();muteBtn.setAttribute('aria-pressed',String(!sound));
  projects=list||[];feed=f||feed;
  if(st){STALE_MIN=st.staleMinutes;DOWN_MIN=st.downMinutes;FADE_MIN=st.fadeMinutes;view=st.view||'consoles';theme=st.theme||'bridge';color=st.color||'';dense=st.dense===true;document.documentElement.dataset.color=color;motion=st.motion!==false;document.documentElement.dataset.theme=theme;document.documentElement.dataset.color=color;carRGB=(getComputedStyle(document.documentElement).getPropertyValue('--carrgb')||'255 45 45').trim()||'255 45 45';document.documentElement.dataset.motion=motion?'on':'off'}
  pinned=pn||{};summary=sm||null;etas=et||{};
  if(st){speakOn=st.speak===true}
  {const now=new Set((list||[]).filter(p=>p.waiting&&!p.done&&!(sz&&sz[p.id]&&sz[p.id].until>Date.now())).map(p=>p.id));   // speak a question the moment it arrives
   if(spokenWait&&speakOn)for(const p of (list||[]))if(now.has(p.id)&&!spokenWait.has(p.id))say(wd('hello')+(p.name||p.id)+' needs you. '+String(p.waiting).slice(0,160));
   spokenWait=now}
  if(dm)dismissed={...dm};if(mk)marked={...mk};if(ak)acked={...ak};if(bd){build=bd;$('bld').textContent='v'+bd.version+' · build '+bd.build}
  showNote();
  if(window.FleetGames)window.FleetGames.watch(projects.filter(p=>isWait(p)&&!isAcked(p)&&!isSnoozed(p)).map(p=>({id:p.id,name:p.name,waiting:String(p.waiting)})));
  lastStale=projects.map(p=>linkState(p)+gone(p)).join();render()});
window.fleetSoundOn=()=>sound;
window.fleet.onChime(c=>window.fleetSound.play(c.name,c.volume));
tick();
}
