// ═════════════════════════════════════════════════════════════════════════════════════════════
// Front desk review fixes (Billing, Appointments, Clients).
//  · A cancelled bill undoes what it did: stock, points, package / voucher / session / advance use,
//    no-show fees, coupon use, referral credit, and memberships / packages / vouchers sold on it.
//  · An edited bill: what the old bill did is undone and the new bill's effects are applied, so stock,
//    points and package balances follow the edit. Undoing a cancel applies the bill again.
//  · Everything a bill does is tagged with its number, so it can be found and undone.
// ═════════════════════════════════════════════════════════════════════════════════════════════
// The fields of a bill that change what it does; an edit of anything else (notes, rating, staff) redoes nothing.
function fdBillEffectSig(b){if(!b)return'';return JSON.stringify([b.status,fdP10(b.phone),b.date,(b.items||[]).map(it=>[it.name,it.type,Number(it.qty)||0,Number(it.rate)||0,it.sessionPkgId||'',it.feeId||'']),
  Number(b.packagePaid)||0,Number(b.voucherPaid)||0,b.voucherCode||'',Number(b.pointsUsed)||0,(b.advanceIds||[]).join(','),b.couponCode||'',b.voucherSale?b.voucherSale.code:'',Number(b.discount)||0]);}
// Undo what bill `bill` did. `next` = the edited bill that replaces it (memberships / vouchers it still sells stay).
function fdReverseBill(sid,bill,next){
  const id=bill&&bill.id;if(!id)return[];const out=[];const tag='Bill '+id;const p=fdP10(bill.phone);const why=next?' (edited)':' (cancelled)';
  // stock — the net of every movement tagged with this bill
  try{if(typeof loadInvLog==='function'&&typeof logInvMove==='function'){const log=loadInvLog(sid).filter(x=>x&&x.bill===id);const net={};const nm={};
    log.forEach(x=>{const k=String(x.itemId);net[k]=(net[k]||0)+(FD_MOVE_SIGN[x.type]||0)*(Number(x.qty)||0);nm[k]=x.name;});
    const S=fdStock(sid);let ch=false,n=0;Object.keys(net).forEach(k=>{const q=Math.round(net[k]*100)/100;if(!q)return;const s=S.find(z=>String(z.id)===k);
      logInvMove(sid,s||{id:k,name:nm[k]||''},q<0?'return':'issue',Math.abs(q),null,{bill:id,date:bill.date,reversal:true,note:tag+why});n++;
      if(s){s.qty=Math.round(((Number(s.qty)||0)-q)*100)/100;ch=true;}});
    if(ch)fdSaveStock(sid,S);if(n)out.push('stock of '+n+' item(s) put back');}}catch(e){}
  // points and package balance kept on the client
  try{const c=fdClients(sid).find(x=>p.length===10&&fdP10(x.phone)===p);
    if(c)['points','packageBalance'].forEach(f=>{const net=(c[f+'Log']||[]).filter(x=>x.note===tag||x.note===tag+' reversed').reduce((s,x)=>s+(Number(x.delta)||0),0);
      if(Math.abs(net)>=0.01&&typeof fdClientAdjust==='function'){fdClientAdjust(sid,c.phone,f,-net,tag+' reversed');out.push(f==='points'?Math.round(-net)+' points':FD_M(-net)+' package balance');}});}catch(e){}
  // package / session use; memberships & packages sold on this bill
  try{if(typeof saveMemberships==='function'){let L=fdMemberships(sid);let ch=false;
    L.forEach(m=>{const r0=(m.redemptions||[]).length,s0=(m.sessionsUsed||[]).length;m.redemptions=(m.redemptions||[]).filter(r=>!(r.note===tag||r.note==='Session · '+tag||r.bill===id));
      m.sessionsUsed=(m.sessionsUsed||[]).filter(s=>s.bill!==id);if(m.redemptions.length!==r0||m.sessionsUsed.length!==s0)ch=true;});
    const keep=next?(next.items||[]).filter(it=>it.type==='Membership'||it.type==='Package').map(it=>it.name):[];
    const sold=L.filter(m=>m.bill===id&&!keep.includes(m.plan));
    if(sold.length){const used=sold.filter(m=>(m.redemptions||[]).length||(m.sessionsUsed||[]).length);L=L.filter(m=>!sold.includes(m));ch=true;
      out.push(sold.length+' membership / package sold on it removed'+(used.length?' — ⚠ '+used.length+' had already been used on other bills':''));
      const tiers=sold.filter(m=>m.type==='Membership').map(m=>m.plan);
      if(tiers.length)fdSaveClients(sid,fdClients(sid).map(c=>fdP10(c.phone)===p&&tiers.includes(c.tier)?{...c,tier:'None',tierValidTill:''}:c));}
    if(ch)saveMemberships(sid,L);}}catch(e){}
  // gift vouchers used / sold
  try{if(typeof fdVouchers==='function'){let V=fdVouchers(sid);let ch=false;
    V.forEach(v=>{const n0=(v.redemptions||[]).length;v.redemptions=(v.redemptions||[]).filter(r=>r.bill!==id);if(v.redemptions.length!==n0)ch=true;});
    const keepCode=next&&next.voucherSale?next.voucherSale.code:null;const sold=V.filter(v=>v.bill===id&&v.code!==keepCode);
    if(sold.length){const used=sold.filter(v=>(v.redemptions||[]).length);V=V.filter(v=>!sold.includes(v));ch=true;out.push('voucher '+sold.map(v=>v.code).join(', ')+' withdrawn'+(used.length?' — ⚠ it had already been used':''));}
    if(ch)fdSaveVouchers(sid,V);}}catch(e){}
  // advances adjusted in it are open again
  try{if(typeof fdAdvances==='function'){const A=fdAdvances(sid);let n=0;A.forEach(a=>{if(a.usedBill===id){delete a.usedBill;n++;}});if(n){fdSaveAdvances(sid,A);if(!next)out.push(n+' advance(s) open again');}}}catch(e){}
  // no-show fees charged on it are pending again
  try{const F=(bill.items||[]).filter(it=>it.feeId);if(F.length&&p.length===10){const C=fdClients(sid);const i=C.findIndex(c=>fdP10(c.phone)===p);
    if(i>=0){const have=new Set((C[i].pendingFees||[]).map(f=>f.id));const add=F.filter(it=>!have.has(it.feeId)).map(it=>({id:it.feeId,date:bill.date,service:it.feeService||'',amount:(Number(it.qty)||1)*(Number(it.rate)||0)}));
      if(add.length){C[i]={...C[i],pendingFees:[...(C[i].pendingFees||[]),...add]};fdSaveClients(sid,C);}}}}catch(e){}
  // coupon use
  try{if(typeof fdCoupons==='function'){const L=fdCoupons(sid);let ch=false;L.forEach(c=>{const n0=(c.uses||[]).length;c.uses=(c.uses||[]).filter(u=>u.bill!==id);if(c.uses.length!==n0)ch=true;});if(ch)fdSaveCoupons(sid,L);}}catch(e){}
  // referral credit given because of this (first) bill
  try{const C=fdClients(sid);const me=C.find(c=>c.referralRewarded===id);if(me){const ref=C.find(c=>c.id===me.referredBy);let amt=0;
    fdSaveClients(sid,C.map(c=>{if(c.id===me.id){const x={...c};delete x.referralRewarded;return x;}
      if(ref&&c.id===ref.id){const cr=(c.referralCredits||[]).filter(r=>r.for===me.name);const last=cr[cr.length-1];amt=last?Number(last.amount)||0:0;return{...c,referralCredits:(c.referralCredits||[]).filter(r=>r!==last)};}return c;}));
    if(ref&&amt&&typeof fdClientAdjust==='function'){fdClientAdjust(sid,ref.phone,'packageBalance',-amt,'Referral reversed: '+me.name);out.push('referral credit to '+ref.name+' withdrawn');}}}catch(e){}
  if(out.length)try{logAuditEvent(sid,{entity:'Bill',entityId:id,action:next?'Effects redone':'Effects reversed',summary:out.join(' · ')});}catch(e){}
  return out;
}
// Edit: undo the old bill's effects and apply the new bill's (only when something that matters changed).
function fdRedoBill(sid,old,next){
  if(!old||!next||fdBillEffectSig(old)===fdBillEffectSig(next))return[];
  const back=fdReverseBill(sid,old,next);let fwd=[];FD_REDO=true;try{fwd=fdAfterBillSaved(sid,next,true)||[];}catch(e){}finally{FD_REDO=false;}
  try{if(typeof billCollSync==='function')billCollSync(sid);}catch(e){}return back.length||fwd.length?['stock, points and package updated for the edit']:[];
}
// Undo a cancel: the bill does again what it did when it was made.
function fdReapplyBill(sid,bill){let out=[];FD_REDO=true;try{out=fdAfterBillSaved(sid,bill,true)||[];}catch(e){}finally{FD_REDO=false;}return out;}

// Clients: points, package balance, dues, advances or a running membership on a client being deleted
function fdClientHoldings(sid,c){const p=fdP10(c&&c.phone);const L=[];if(!c)return L;
  if(Number(c.points)>0)L.push(Math.round(c.points)+' points');if(Number(c.packageBalance)>0)L.push(FD_M(c.packageBalance)+' package balance');
  if(p.length===10){try{const pk=fdPackageLeft(sid,c.phone);if(pk>0)L.push(FD_M(pk)+' left on a package');}catch(e){}
    try{const m=fdActiveMembership(sid,c.phone);if(m)L.push('membership '+(m.plan||'')+' till '+String(m.validTill||'').split('-').reverse().join('/'));}catch(e){}
    try{const d=typeof fdClientDue==='function'?fdClientDue(sid,c.phone):0;if(d>0)L.push(FD_M(d)+' due from them');}catch(e){}
    try{const a=typeof fdOpenAdvances==='function'?fdOpenAdvances(sid,c.phone).reduce((s,x)=>s+x.amount,0):0;if(a>0)L.push(FD_M(a)+' advance held');}catch(e){}}
  return L;}
// Clients: the client's mobile changes — bookings, memberships, packages, advances, vouchers and bills move with them.
function fdMoveClientPhone(sid,from,to,name){const a=fdP10(from),b=fdP10(to);if(a.length!==10||b.length!==10||a===b)return 0;let n=0;
  try{const L=fdBills(sid);let ch=false;L.forEach(x=>{if(fdP10(x.phone)===a){x.phone=b;ch=true;n++;}});if(ch)safeLocalSet(outletKey('salonos_billing_invoices',sid),JSON.stringify(L));}catch(e){}
  try{const B=fdLoadBook(sid);let ch=false;Object.keys(B).forEach(k=>(B[k]||[]).forEach(x=>{if(fdP10(x.phone)===a){x.phone=b;ch=true;n++;}}));if(ch)fdSaveBook(sid,B);}catch(e){}
  try{if(typeof saveMemberships==='function'){const L=fdMemberships(sid);let ch=false;L.forEach(m=>{if(fdP10(m.phone)===a){m.phone=b;ch=true;n++;}});if(ch)saveMemberships(sid,L);}}catch(e){}
  try{if(typeof fdAdvances==='function'){const L=fdAdvances(sid);let ch=false;L.forEach(x=>{if(fdP10(x.phone)===a){x.phone=b;ch=true;n++;}});if(ch)fdSaveAdvances(sid,L);}}catch(e){}
  try{if(typeof fdVouchers==='function'){const L=fdVouchers(sid);let ch=false;L.forEach(v=>{if(v.phone&&fdP10(v.phone)===a){v.phone=b;ch=true;n++;}});if(ch)fdSaveVouchers(sid,L);}}catch(e){}
  try{logAuditEvent(sid,{entity:'Client',entityId:b,action:'Mobile changed',summary:(name||'')+': '+a+' → '+b+' · '+n+' record(s) moved'});}catch(e){}
  try{if(typeof billCollSync==='function')billCollSync(sid);}catch(e){}return n;}

// Appointments: bookings of a stylist who is off that day (leave / absent / week off marked after booking)
function fdBookingsOnLeave(sid,days){const B=fdLoadBook(sid);const t=fdTodayIso();const end=localIsoOf(new Date(Date.now()+(days||14)*864e5));const out=[];
  Object.keys(B).forEach(k=>{const [s0,d]=k.split('|');if(Number(s0)!==Number(sid)||d<t||d>end)return;let staff=null;
    (B[k]||[]).forEach(a=>{if(a.block||!['Booked','Confirmed'].includes(a.status)||a.billId)return;staff=staff||fdStaff(sid,d);const s=staff.find(x=>fdApIs(a,x));if(s&&fdStaffOff(sid,s,d))out.push({date:d,a,why:fdStaffOff(sid,s,d)});});});
  return out.sort((x,y)=>(x.date+x.a.start).localeCompare(y.date+y.a.start));}
// Appointments: can this stylist do this service? (menu item's “Done by”, empty = everyone)
function fdCanDo(sid,service,s){if(!s)return true;const m=typeof fdMenuItem==='function'?fdMenuItem(sid,service):null;const by=m&&(m.doneBy||m.staffIds||m.roles);
  if(!by||(Array.isArray(by)&&!by.length))return true;const L=Array.isArray(by)?by.map(String):String(by).split(',').map(x=>x.trim()).filter(Boolean);
  return L.includes(String(s.id))||L.includes(s.name)||(!!s.role&&L.some(x=>x.toLowerCase()===String(s.role).toLowerCase()));}
if(typeof fdSaveBook!=='function')var fdSaveBook=function(sid,B){safeLocalSet(fdBookKey(sid),JSON.stringify(B||{}));};
// Appointments: the book is one stored value — the bill archive now also moves bookings older than the same cut-off
// to the cloud (month by month), so the book stops growing. No-shows are kept on the client as a count.
const FD_APPT_ARCH='salonos_billarchive_appts_';
(function(){if(typeof fdArchiveOldBills!=='function')return;const base=fdArchiveOldBills;fdArchiveOldBills=async function(sid,months){const r=await base(sid,months);
  const cut=new Date();cut.setDate(1);cut.setMonth(cut.getMonth()-(Number(months)||3));const cutIso=localIsoOf(cut);
  const B=fdLoadBook(sid);const by={};const days=[];Object.keys(B).forEach(k=>{const d=String(k.split('|')[1]||'');if(!d||d>=cutIso)return;
    const L=B[k]||[];if(L.some(a=>['Booked','Confirmed','In chair'].includes(a.status)&&!a.billId&&!a.block))return; // an open booking keeps its day here
    days.push(k);const ym=d.slice(0,7);(by[ym]=by[ym]||[]).push(...L.map(a=>({...a,id:k+'#'+a.id,apptId:a.id,day:d})));});
  if(!days.length)return{...r,appts:0};let n=0;
  for(const ym of Object.keys(by)){await fdArchiveWrite(outletKey(FD_APPT_ARCH+ym,sid),by[ym]);n+=by[ym].length;}
  const C=fdClients(sid);let ch=false;Object.values(by).forEach(L=>L.forEach(a=>{if(a.status!=='No-show')return;const p=fdP10(a.phone);const c=C.find(x=>p.length===10&&fdP10(x.phone)===p);if(c){c.archNoShows=(Number(c.archNoShows)||0)+1;ch=true;}}));if(ch)fdSaveClients(sid,C);
  const B2=fdLoadBook(sid);days.forEach(k=>{delete B2[k];});fdSaveBook(sid,B2);
  try{logAuditEvent(sid,{entity:'Appointment',entityId:'archive',action:'Bookings archived',summary:n+' booking(s) before '+cutIso+' moved to the cloud archive'});}catch(e){}
  return{...r,appts:n};};})();
(function(){if(typeof fdArchiveMonths!=='function')return;const base=fdArchiveMonths;fdArchiveMonths=async function(sid){return(await base(sid)).filter(m=>/^\d{4}-\d{2}$/.test(m));};})();
(function(){if(typeof noShowCount!=='function')return;const base=noShowCount;noShowCount=function(sid,phone){const n=base(sid,phone);try{const p=fdP10(phone);const c=p.length===10?fdClients(sid).find(x=>fdP10(x.phone)===p):null;return n+(Number(c&&c.archNoShows)||0);}catch(e){return n;}};})();
