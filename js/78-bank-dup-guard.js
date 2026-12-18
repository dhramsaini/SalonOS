// Bank statement upload — duplicate guard (Bank → Upload Statement).
// Decides which uploaded lines are already in the statement, so a line never comes in twice:
//   1. same date, narration, debit, credit and closing balance (spaces / case / "13,500.00" vs 13500 ignored)
//   2. same bank reference / UTR (6+ characters) on the same date for the same amount
//   3. when either side has no closing balance: same date, narration and amount
// Matching is one-for-one: two genuine identical payments on one day stay two lines unless the
// statement already holds two of them. Also spots a file that was uploaded before (same lines,
// whatever its name) and a statement that belongs to another outlet.
const BDG_LOG='salonos_bank_upload_log';
function bdgNorm(s){return String(s==null?'':s).toLowerCase().replace(/[^a-z0-9]/g,'');}
function bdgAmt(n){const v=Number(String(n==null?'':n).replace(/[^0-9.\-]/g,''));return isFinite(v)?Math.round(v*100):0;}
function bdgBal(r){const s=String(r&&r.closingBalance!=null?r.closingBalance:'').trim();return s&&/\d/.test(s)?String(bdgAmt(s)):'';}
function bdgIso(d){try{return(typeof toISO==='function'?toISO(d):'')||String(d||'');}catch(e){return String(d||'');}}
function bdgLoose(r){return bdgIso(r.transactionDate)+'|'+bdgNorm(r.description)+'|'+bdgAmt(r.debit)+'|'+bdgAmt(r.credit);}
function bdgStrong(r){return bdgLoose(r)+'|'+bdgBal(r);}
function bdgRef(r){const f=bdgNorm(r.refNo);return f.length>=6&&!/^0+$/.test(f)?f+'|'+bdgIso(r.transactionDate)+'|'+(bdgAmt(r.debit)||bdgAmt(r.credit)):'';}
function bdgCount(list,keyFn){const m=new Map();(list||[]).forEach(r=>{const k=keyFn(r);if(k)m.set(k,(m.get(k)||0)+1);});return m;}
function bdgTake(m,k){if(!k||!(m.get(k)>0))return false;m.set(k,m.get(k)-1);return true;}

// {fresh:[rows to add], dups:[{r,why}]}
function bankDupSplit(existing,imported){
  const strong=bdgCount(existing,bdgStrong),ref=bdgCount(existing,bdgRef);
  const looseAll=bdgCount(existing,bdgLoose),looseNoBal=bdgCount((existing||[]).filter(r=>bdgBal(r)===''),bdgLoose);
  const fresh=[],dups=[];
  (imported||[]).forEach(r=>{
    if(bdgTake(strong,bdgStrong(r))){bdgTake(looseAll,bdgLoose(r));dups.push({r,why:'same date, narration, amount and balance'});return;}
    if(bdgTake(ref,bdgRef(r))){bdgTake(looseAll,bdgLoose(r));dups.push({r,why:'same reference / UTR, date and amount'});return;}
    if(bdgBal(r)===''?bdgTake(looseAll,bdgLoose(r)):bdgTake(looseNoBal,bdgLoose(r))){dups.push({r,why:'same date, narration and amount (no balance to compare)'});return;}
    fresh.push(r);});
  return{fresh,dups};
}
// Content fingerprint of a statement file: the same lines give the same mark, whatever the file is called.
function bankFileSig(imported){const ks=(imported||[]).map(bdgStrong).sort().join('\n');let h=5381;for(let i=0;i<ks.length;i++)h=((h*33)^ks.charCodeAt(i))>>>0;return(imported||[]).length+'-'+h.toString(36);}
function bankUploadLog(sid){try{const v=JSON.parse(cachedLocalGet(outletKey(BDG_LOG,sid))||'[]');return Array.isArray(v)?v:[];}catch(e){return[];}}
function bankUploadLogAdd(sid,entry){const L=bankUploadLog(sid);L.push(entry);safeLocalSet(outletKey(BDG_LOG,sid),JSON.stringify(L.slice(-150)));}
// Another outlet already holding most of these lines (a statement uploaded into the wrong outlet).
function bankOtherOutletOverlap(sid,imported){
  const withBal=(imported||[]).filter(r=>bdgBal(r)!=='');if(withBal.length<5||typeof SALONS==='undefined'||typeof bankRowsFor!=='function')return null;
  let best=null;SALONS.forEach(s=>{if(!s||String(s.id)===String(sid))return;let rs=[];try{rs=bankRowsFor(s.id)||[];}catch(e){}if(!rs.length)return;
    const have=new Set(rs.map(bdgStrong));const hits=withBal.filter(r=>have.has(bdgStrong(r))).length;
    if(hits>=5&&hits>=withBal.length*0.5&&(!best||hits>best.hits))best={name:String(s.name||'').trim(),hits,of:withBal.length};});
  return best;
}
// Everything the upload needs to decide, in one call.
function bankDupGuard(sid,existing,imported){
  const split=bankDupSplit(existing,imported);const sig=bankFileSig(imported);
  const before=bankUploadLog(sid).filter(e=>e&&e.sig===sig).pop()||null;
  return{...split,sig,sameFile:before,otherOutlet:split.fresh.length?bankOtherOutletOverlap(sid,split.fresh):null,
    mappedDups:split.dups.length};
}
function bankDupLines(dups,n){return(dups||[]).slice(0,n||8).map(d=>'• '+(d.r.transactionDate||'')+'  '+String(d.r.description||'').slice(0,46)+'  '+(Number(d.r.debit)?'Dr '+Number(d.r.debit).toLocaleString('en-IN'):'Cr '+(Number(d.r.credit)||0).toLocaleString('en-IN'))).join('\n')+((dups||[]).length>(n||8)?'\n… and '+((dups||[]).length-(n||8))+' more':'');}
