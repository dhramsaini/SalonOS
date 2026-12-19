// ═════════════════════════════════════════════════════════════════════════════════════════════
// Final months can't change (Controls → Data entry → finalFreeze, on by default, outlet-wise).
// Once a month's Salary is approved/locked, its Incentive is approved/locked, its Daily Sales & Exp
// is marked Final, or its P&L is marked Final, nothing may change what those show:
//   1. Frozen results — the month's Salary Working, Incentive Working and P&L figures are saved at
//      the moment they become final (or the first time they're read after this release) and used
//      from then on, so a later change anywhere (Master Salary, incentive rules, a report import,
//      a recurring bill…) can't alter them. Unlocking / un-finalizing (Super Admin, with a reason)
//      drops the saved figures and they're worked out live again.
//   2. Blocked entries — billing, advances, posts into Daily Sales & Exp and salary changes dated in
//      a final month are refused for everyone, Super Admin included (unlock first).
// Store: salonos_final_snap_outlet_<id> = {'YYYY-MM':{sw:[rows],iw:[rows],pl:{…},at:{sw,iw,pl}}}.
// ═════════════════════════════════════════════════════════════════════════════════════════════
const FF_MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
let FF_LIVE=0;
function ffOn(sid){return sid!=null&&typeof controlOn==='function'&&controlOn('finalFreeze',sid);}
function ffYm(y,m){return y+'-'+String(m+1).padStart(2,'0');}
function ffParts(v){const s=String(v||'');const x=s.match(/^(\d{4})-(\d{2})/);return x?{y:Number(x[1]),m:Number(x[2])-1}:null;}
// ── which parts of a month are final ──
function ffSalaryFinal(sid,y,m){const r=typeof monthLockRecordFor==='function'?monthLockRecordFor(sid,y,m):null;return !!(r&&r.locked);}
function ffIncFinal(sid,y,m){return typeof isIWEffectiveLockedFor==='function'&&isIWEffectiveLockedFor(sid,y,m);}
function ffDseFinal(sid,y,m){return typeof isManagerFinalMonth==='function'&&isManagerFinalMonth(sid,'dse',y,m);}
function ffPnlFinal(sid,y,m){try{const p=calToFYMI(y,m);return typeof isPnlFinal==='function'&&isPnlFinal(sid,p.fy,p.mi);}catch(e){return false;}}
function ffManualLock(sid,y,m){const r=typeof monthLockRecordFor==='function'?monthLockRecordFor(sid,y,m):null;return !!(r&&r.locked&&(r.source==='manual'||r.source==='pnl-final'));}
// ── Before a month's P&L can be marked Final, its Salary Working, Incentive Working and Daily Sales
// & Exp must each be locked. Returns '' when all three are, else a message naming the ones that
// aren't and how to lock each. Used by P&L → ✓ Mark as Final and the bank ✅ Close tab. ──
function pnlSheetsUnlocked(sid,y,m){
  const out=[];
  if(!ffSalaryFinal(sid,y,m))out.push({sheet:'Salary Working',how:'Salary Working → ✓ Approve All (or 🔒 Lock Entire Month)'});
  if(!ffIncFinal(sid,y,m))out.push({sheet:'Incentive Working',how:'Incentive Working → ✓ Approve All (or 🔒 Lock Entire Month)'});
  if(!ffDseFinal(sid,y,m))out.push({sheet:'Daily Sales & Exp',how:'Daily Sales & Exp → tick Mark Month Final'});
  try{if(typeof bmaBankMonthIssues==='function')out.push(...bmaBankMonthIssues(sid,y,m));}catch(e){} // bank lines all mapped, balance unbroken (js/79)
  return out;
}
function pnlSheetsLockedMessage(sid,y,m){
  const L=pnlSheetsUnlocked(sid,y,m);if(!L.length)return'';
  return 'The '+FF_MON[m]+' '+y+' P&L can’t be marked Final yet — '+L.map(x=>x.sheet).join(', ')+' '+(L.length===1?'is':'are')+' not ready. Finish '+(L.length===1?'it':'them')+' first:\n• '+L.map(x=>x.how).join('\n• ');
}
// letters: S salary approved/locked · M month locked by hand or by P&L Final · I incentive · D Daily Sales & Exp · P P&L
const FF_AREAS={billing:'MDP',advance:'SIDP',dsePost:'MDP',pay:'SIP'};
// Returns [why, where to undo it, screen name, direct link] — or '' when nothing in those parts is final.
function ffWhy(sid,y,m,letters){
  const L=String(letters||'SIDP');const nm=FF_MON[m]+' '+y;const at=tab=>linkOutlet(sid,tab,y,m);
  if(L.includes('P')&&ffPnlFinal(sid,y,m))return['the P&L for '+nm+' is marked Final','P&L (Monthly) → '+nm+' → ↩ Un-finalize','P&L',at('outlet-pnl')];
  if(L.includes('D')&&ffDseFinal(sid,y,m))return['Daily Sales & Exp for '+nm+' is marked Final','Daily Sales & Exp → '+nm+' → untick 🔒 Month Final','Daily Sales & Exp',at('daily-sales')];
  if(L.includes('S')&&ffSalaryFinal(sid,y,m))return['Salary for '+nm+' is approved and locked','Salary Working → '+nm+' → 🔓 Unlock month (or Master Sheet → 🔒 Months)','Salary Working',at('salary-working')];
  if(L.includes('M')&&ffManualLock(sid,y,m))return[nm+' is locked','Master Sheet → 🔒 Months → '+nm,'Master Sheet','#page/master-sheet'];
  if(L.includes('I')&&ffIncFinal(sid,y,m))return['Incentive for '+nm+' is approved and locked','Incentive Working → '+nm+' → 🔓 Unlock Incentive Working','Incentive Working',at('incentive-working')];
  return'';
}
// The message to show, or '' when allowed. dateOrYm: 'YYYY-MM-DD' or 'YYYY-MM'.
function ffBlock(sid,dateOrYm,area){
  if(!ffOn(sid))return'';const p=ffParts(dateOrYm);if(!p)return'';const why=ffWhy(sid,p.y,p.m,FF_AREAS[area]||'SIDP');if(!why)return'';
  if(typeof controlHit==='function')controlHit('finalFreeze',sid,'b');
  return msgLink('Not allowed — '+why[0]+', so nothing that changes it can be entered or edited. To make a change, a Super Admin has to un-finalize / unlock '+FF_MON[p.m]+' first (with a reason): '+why[1]+'. Setting: Master Settings → Controls → Data entry → Final months can’t change.',
    [{label:'Open '+why[2],href:why[3]},{label:'Open setting',href:'#controls/finalFreeze'}]);
}

// ── frozen results ──
function ffKey(sid){return outletKey('salonos_final_snap',sid);}
const FF_CACHE={};
function ffAll(sid){const raw=cachedLocalGet(ffKey(sid))||'{}';const c=FF_CACHE[sid];if(c&&c.raw===raw)return c.v;let v={};try{v=JSON.parse(raw)||{};}catch(e){}FF_CACHE[sid]={raw,v};return v;}
function ffGet(sid,y,m,kind){const r=ffAll(sid)[ffYm(y,m)];return r&&r[kind]!=null?JSON.parse(JSON.stringify(r[kind])):null;}
function ffSet(sid,y,m,kind,val){const A=JSON.parse(JSON.stringify(ffAll(sid)));const k=ffYm(y,m);const r=A[k]=A[k]||{};r[kind]=val;r.at={...(r.at||{}),[kind]:new Date().toISOString()};safeLocalSet(ffKey(sid),JSON.stringify(A));}
function ffDrop(sid,y,m,kind){const A=JSON.parse(JSON.stringify(ffAll(sid)));const k=ffYm(y,m);if(!A[k]||A[k][kind]==null)return;delete A[k][kind];if(A[k].at)delete A[k].at[kind];if(!['sw','iw','pl'].some(x=>A[k][x]!=null))delete A[k];safeLocalSet(ffKey(sid),JSON.stringify(A));}
function ffLive(fn){FF_LIVE++;try{return fn();}finally{FF_LIVE--;}}
const FF_KIND={sw:ffSalaryFinal,iw:ffIncFinal,pl:ffPnlFinal};
// When it became final — the row approvals that go with a lock are written a moment after it, so
// the figures are saved only once the lock is a few seconds old.
const FF_SETTLE_MS=6000;
function ffFinalAt(kind,sid,y,m){try{
  if(kind==='sw'){const r=monthLockRecordFor(sid,y,m);return r&&r.at?Date.parse(r.at):0;}
  if(kind==='iw'){const a=monthLockRecordFor(sid,y,m),b=typeof iwAutoLockRecordFor==='function'?iwAutoLockRecordFor(sid,y,m):null;return Math.max(a&&a.locked&&a.at?Date.parse(a.at):0,b&&b.locked&&b.at?Date.parse(b.at):0);}
  const p=calToFYMI(y,m);const r=loadPnlFinal(sid)[p.fy+'|'+p.mi];return r&&r.at?Date.parse(r.at):0;}catch(e){return 0;}}
function ffSettled(kind,sid,y,m){const t=ffFinalAt(kind,sid,y,m);return !t||Date.now()-t>=FF_SETTLE_MS;}
function ffFrozen(kind,sid,y,m,live){
  if(FF_LIVE||!ffOn(sid)||!FF_KIND[kind](sid,y,m))return live();
  const s=ffGet(sid,y,m,kind);if(s!=null)return s;
  const v=ffLive(live);if(!ffSettled(kind,sid,y,m))return v;try{if(v!=null)ffSet(sid,y,m,kind,v);}catch(e){}return v;
}
function ffCaptureSoon(sid,y,m,kind){setTimeout(()=>{if(FF_KIND[kind](sid,y,m)&&!ffStatus(sid,y,m)[kind])ffCapture(sid,y,m,kind);},FF_SETTLE_MS+500);}
function ffCapture(sid,y,m,kind){if(!ffOn(sid))return;try{if(kind==='sw')ffSet(sid,y,m,'sw',ffLive(()=>_ffSW(sid,y,m)));else if(kind==='iw')ffSet(sid,y,m,'iw',ffLive(()=>_ffIW(sid,y,m)));else{const p=calToFYMI(y,m);ffSet(sid,y,m,'pl',ffLive(()=>_ffPL(sid,p.fy,p.mi)));}}catch(e){}}
// Has the month got saved figures? (shown on the Controls page / for checks)
function ffStatus(sid,y,m){const r=ffAll(sid)[ffYm(y,m)]||{};return{sw:!!r.sw,iw:!!r.iw,pl:!!r.pl,at:r.at||{}};}

const _ffSW=typeof swWorkingsFor==='function'?swWorkingsFor:null;
const _ffIW=typeof incWorkingsFor==='function'?incWorkingsFor:null;
const _ffPL=typeof plBuild==='function'?plBuild:null;
if(_ffSW)swWorkingsFor=function(sid,y,m){return ffFrozen('sw',sid,y,m,()=>_ffSW(sid,y,m));};
if(_ffIW)incWorkingsFor=function(sid,y,m){return ffFrozen('iw',sid,y,m,()=>_ffIW(sid,y,m));};
if(_ffPL)plBuild=function(sid,fy,mi){const c=typeof periodToCalendar==='function'?periodToCalendar({fy,mi}):null;if(!c)return _ffPL(sid,fy,mi);return ffFrozen('pl',sid,c.year,c.month,()=>_ffPL(sid,fy,mi));};

// ── Worked-out months kept until something changes ──
// Salary Working, Incentive Working and the P&L of a month are asked for many times while screens
// draw (the Dashboard alone builds 18 P&Ls). Each result is kept until any saved value changes
// (storeVersion), the day changes or another user signs in, and every caller gets its own copy
// (structuredClone), exactly as the saved final figures above are handed out. Not used while a
// live figure is being worked out (ffLive) or under a plan snapshot (_lsOverlay).
const FF_MEMO={v:-1,day:'',u:null,m:new Map()};
function ffMemo(kind,key,fn){
  if(FF_LIVE||(typeof _lsOverlay!=='undefined'&&_lsOverlay)||typeof structuredClone!=='function')return fn();
  let u=null;try{u=sessionStorage.getItem('salonos_user');}catch(e){}const day=new Date().toDateString();
  if(FF_MEMO.v!==storeVersion()||FF_MEMO.day!==day||FF_MEMO.u!==u){FF_MEMO.v=storeVersion();FF_MEMO.day=day;FF_MEMO.u=u;FF_MEMO.m=new Map();}
  const k=kind+'|'+key;const hit=FF_MEMO.m.get(k);
  if(hit){try{return structuredClone(hit.val);}catch(e){return fn();}}
  const v0=storeVersion();const val=fn();
  if(storeVersion()!==v0)return val; /* something was saved while it was worked out (e.g. final figures) — keep nothing */
  try{FF_MEMO.m.set(k,{val:structuredClone(val)});}catch(e){}
  return val;
}
{const sw0=swWorkingsFor,iw0=incWorkingsFor,pl0=plBuild;
  if(typeof sw0==='function')swWorkingsFor=function(sid,y,m){return ffMemo('sw',sid+'|'+y+'|'+m,()=>sw0(sid,y,m));};
  if(typeof iw0==='function')incWorkingsFor=function(sid,y,m){return ffMemo('iw',sid+'|'+y+'|'+m,()=>iw0(sid,y,m));};
  if(typeof pl0==='function')plBuild=function(sid,fy,mi){return ffMemo('pl',sid+'|'+fy+'|'+mi,()=>pl0(sid,fy,mi));};}

// Save the figures the moment a month becomes final; drop them when it is opened again.
if(typeof setMonthLockFor==='function'){const _o=setMonthLockFor;
  setMonthLockFor=function(sid,y,m,locked){const r=_o.apply(this,arguments);
    if(locked){ffCaptureSoon(sid,y,m,'sw');if(ffIncFinal(sid,y,m))ffCaptureSoon(sid,y,m,'iw');}
    else{ffDrop(sid,y,m,'sw');if(!ffIncFinal(sid,y,m))ffDrop(sid,y,m,'iw');}
    return r;};}
if(typeof setIWLockFor==='function'){const _o=setIWLockFor;
  setIWLockFor=function(sid,y,m,locked){const r=_o.apply(this,arguments);if(locked)ffCaptureSoon(sid,y,m,'iw');else if(!ffIncFinal(sid,y,m))ffDrop(sid,y,m,'iw');return r;};}
if(typeof setPnlFinal==='function'){const _o=setPnlFinal;
  setPnlFinal=function(sid,fy,mi,final){const r=_o.apply(this,arguments);const c=periodToCalendar({fy,mi});if(c){if(final)ffCaptureSoon(sid,c.year,c.month,'pl');else ffDrop(sid,c.year,c.month,'pl');}return r;};}

// ── Help & Guide topic ──
if(typeof HELP_TOPICS!=='undefined'&&Array.isArray(HELP_TOPICS)&&!HELP_TOPICS.some(t=>t.title==='Final months can’t change'))HELP_TOPICS.push({title:'Final months can’t change',body:[
  '<b>When a month is final</b>: its Salary is approved and locked, its Incentive is approved and locked, its Daily Sales & Exp is marked Final, or its P&L is marked Final.',
  '<b>Figures are frozen</b>: the month’s Salary Working, Incentive Working and P&L figures are saved a few seconds after it becomes final. A later change anywhere (Master Salary, incentive rules, a report import, a recurring invoice) doesn’t alter them.',
  '<b>Entries are refused</b>: invoices, advances, posts into Daily Sales & Exp and salary changes dated in a final month are refused for everyone, Super Admin included.',
  '<b>To correct a final month</b>: a Super Admin un-finalizes or unlocks it, with a reason that goes to the Audit Log. The saved figures are dropped and worked out again; finalize it again when done.',
  '<b>Switch</b>: Master Settings → 🎛 Controls → Data entry → Final months (all outlets or outlet-wise).'
]});
