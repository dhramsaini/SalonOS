// Bank → Mapping → 📤 Send to Tally: one click sends a month's mapped bank lines to Tally, after
// every ledger name they use (bank account, vendors, bank types, your own ledgers) is checked against
// the names in Tally. A name Tally doesn't have must be mapped to a Tally ledger (saved in the
// outlet's Tally ledger map, the same one Tally Export → Ledgers uses) or, by choice, created in
// Tally — until then nothing is sent. Sending reuses tallySyncVouchers (js/02): each line once,
// Tally's answer recorded per line, nothing created that wasn't chosen here (opts.createNames).
function tnsNorm(s){return String(s||'').toLowerCase().replace(/&/g,' and ').replace(/\b(m\/s|ms|messrs|pvt|private|ltd|limited|llp|the|a\/c|ac|account)\b/g,' ').replace(/[^a-z0-9]+/g,'');}
function tnsBigrams(s){const o=new Map();for(let i=0;i<s.length-1;i++){const b=s.slice(i,i+2);o.set(b,(o.get(b)||0)+1);}return o;}
function tnsDice(x,y){if(x.length<2||y.length<2)return x===y?1:0;const A=tnsBigrams(x),B=tnsBigrams(y);let n=0;A.forEach((c,k)=>{n+=Math.min(c,B.get(k)||0);});return 2*n/((x.length-1)+(y.length-1));}
// Short form: the shorter word's letters appear in order in the longer one, same first letter (Recv → Receivable, Mktg → Marketing).
function tnsAbbr(w,v){const [s,l]=w.length<=v.length?[w,v]:[v,w];if(s.length<3||s[0]!==l[0]||/\d/.test(s+l))return false;let i=0;for(const ch of l){if(ch===s[i])i++;if(i===s.length)return true;}return false;}
const TNS_STOP=new Set(['m','s','ms','messrs','pvt','private','ltd','limited','llp','the','a','c','ac','account','and','of']);
function tnsWords(s){return String(s||'').toLowerCase().replace(/&/g,' ').split(/[^a-z0-9]+/).filter(w=>w&&!TNS_STOP.has(w));}
// Word by word (so “Card Settlement Receivable” is not taken for “UPI Settlement Receivable”):
// same word 1, a short form of it 0.9 (Recv / Receivable), a near spelling by letters; same letters overall 0.97.
function tnsScore(a,b){
  const x=tnsNorm(a),y=tnsNorm(b);if(!x||!y)return 0;if(x===y)return 0.97;
  const A=tnsWords(a),B=tnsWords(b);if(!A.length||!B.length)return 0;
  const one=(w,L)=>L.reduce((m,v)=>Math.max(m,w===v?1:(w.length>=3&&v.length>=3&&(w.startsWith(v)||v.startsWith(w)))?0.9:tnsAbbr(w,v)?0.85:(()=>{const d=tnsDice(w,v);return d>=0.75?d*0.9:0;})()),0);
  const s=(A.reduce((t,w)=>t+one(w,B),0)+B.reduce((t,w)=>t+one(w,A),0))/(A.length+B.length);
  return Math.round(Math.min(0.95,s)*100)/100;
}
// Tally ledgers most like a name, best first (a ledger in the expected group is preferred).
function tnsSuggest(name,ledgers,parent){
  const g=String(parent||'').toLowerCase();
  return(ledgers||[]).map(l=>{let s=tnsScore(name,l.name);if(s>0&&g&&String(l.parent||'').toLowerCase()===g)s=Math.min(0.99,s+0.05);return{name:l.name,parent:l.parent,score:s};})
    .filter(x=>x.score>=0.6).sort((a,b)=>b.score-a.score).slice(0,6);
}
// This month's bank lines and what happens to each: {ready, notMapped, held, sent, changed}.
function tnsLines(sid,fromIso,toIso){
  const vendors=loadVendors(sid)||[];const pushed=loadTallyPushed(sid);
  const inM=(bankRowsFor(sid)||[]).filter(r=>{if(!r||!(Number(r.debit)>0||Number(r.credit)>0))return false;const i=tallyIsoOf(r.transactionDate);return i&&i>=fromIso&&i<=toIso;});
  const out={ready:[],notMapped:[],held:[],sent:[],changed:[]};
  inM.forEach(r=>{const p=pushed.bank[r.id];
    if(p){(p.sig===tallyBankSig(r)?out.sent:out.changed).push(r);return;}
    if(typeof bankTallyHeld==='function'&&bankTallyHeld(sid,r)){out.held.push(r);return;}
    if(bankLineProblem(r,vendors)){out.notMapped.push(r);return;}
    out.ready.push(r);});
  return out;
}
// Every ledger name the lines will post to: [{key, kind, name, parent, vendorId, nature, acct, lines}].
// kind: bank (main bank ledger) · bankAcct (another account, js/64) · vendor · nature · own (js/71) · suspense
function tnsNeeds(sid,rows,map){
  const vendors=loadVendors(sid)||[];const m=map||loadTallyLedgerMap(sid);
  const vName=id=>{const v=vendors.find(x=>x.id===id);return(m.vendors&&m.vendors[id])||(v?v.name:String(id));};
  const by=new Map();const add=(key,o,r)=>{const e=by.get(key)||{key,...o,lines:0,rows:[]};e.lines++;if(r)e.rows.push(r);by.set(key,e);};
  (rows||[]).forEach(r=>{
    const bl=(typeof tallyRowBankLedger==='function'?tallyRowBankLedger(m,r):'')||m.bankLedger||'';
    if(r.acct&&r.acct!=='primary'&&m.bankLedgers&&m.bankLedgers[r.acct])add('acct|'+r.acct,{kind:'bankAcct',name:bl,parent:'Bank Accounts',acct:r.acct,sid},r);
    else add('bank',{kind:'bank',name:bl,parent:'Bank Accounts',sid},r);
    const parts=tallyBankSplitParts(r,vendors,vName,m)||[{...tallyBankCounterparty(r,vendors,vName,m),nature:r.nature}];
    const seen=new Set();parts.forEach(cp=>{let key,o;
      if(cp.kind==='vendor'){key='v|'+cp.vendorId;const v=vendors.find(x=>x.id===cp.vendorId);o={kind:'vendor',name:cp.ledger,parent:'Sundry Creditors',vendorId:cp.vendorId,label:v?v.name:''};}
      else if(cp.kind==='suspense'){key='suspense';o={kind:'suspense',name:cp.ledger,parent:cp.parent};}
      else if(cp.nature&&cp.ledger===tallyNatureLedgerName(m,cp.nature)){key='n|'+cp.nature;o={kind:'nature',name:cp.ledger,parent:cp.parent,nature:cp.nature};}
      else{key='own|'+String(cp.ledger).toLowerCase();o={kind:'own',name:cp.ledger,parent:cp.parent,nature:cp.nature};}
      if(seen.has(key))return;seen.add(key);add(key,o,r);});
  });
  return[...by.values()];
}
// Each name against Tally's list: adds status 'ok' (same name — Tally ignores case) or 'missing' + suggestions.
function tnsCheck(needs,ledgers){
  const have=new Map((ledgers||[]).map(l=>[String(l.name).trim().toLowerCase(),l]));
  return(needs||[]).map(n=>{const hit=n.name&&have.get(String(n.name).trim().toLowerCase());
    if(hit)return{...n,status:'ok',tally:hit.name,tallyParent:hit.parent};
    let sugg=n.name?tnsSuggest(n.name,ledgers,n.parent):[];
    if(n.kind==='bank'||n.kind==='bankAcct'){const bk=(ledgers||[]).filter(l=>/bank|o\.?d\b|occ|cash credit/i.test(String(l.parent||''))&&!/cash-in-hand/i.test(String(l.parent||'')));
      const fromInfo=n.sid!=null&&typeof tallyBankLedgerSuggestions==='function'?tallyBankLedgerSuggestions(n.sid,ledgers).map(s=>({name:s.name,parent:s.parent,score:Math.min(0.9,s.score),why:s.why})):[];
      const seen=new Set();sugg=[...fromInfo,...sugg,...bk.map(l=>({name:l.name,parent:l.parent,score:0.6}))].filter(s=>!seen.has(s.name)&&seen.add(s.name)).slice(0,8);}
    return{...n,status:'missing',sugg};});
}
const TNS_KIND={bank:'Bank account',bankAcct:'Other bank account',vendor:'Vendor',nature:'Bank type',own:'Your ledger',suspense:'Not classified'};
// Saves the chosen Tally names into the outlet's ledger map. choices: {key: 'create' | Tally ledger name}.
// Returns the names to create in Tally (Set).
function tnsApply(sid,checked,choices){
  const map=loadTallyLedgerMap(sid);const create=new Set();let mapped=0;
  checked.filter(n=>n.status==='missing').forEach(n=>{const c=choices[n.key];if(!c)return;
    if(c==='create'){create.add(n.name);return;}
    if(n.kind==='vendor'){map.vendors={...(map.vendors||{}),[n.vendorId]:c};}
    else if(n.kind==='nature'){map.natures={...(map.natures||{}),[n.nature]:c};}
    else if(n.kind==='bank'){map.bankLedger=c;}
    else if(n.kind==='bankAcct'){map.bankLedgers={...(map.bankLedgers||{}),[n.acct]:c};}
    else return;mapped++;});
  if(mapped)saveTallyLedgerMap(map,sid);
  if(mapped)try{logAuditEvent(sid,{entity:'Tally',entityId:'ledger-map',action:'Names mapped to Tally',summary:mapped+' software name(s) mapped to Tally ledgers before sending bank lines'});}catch(e){}
  return create;
}
function tnsMonthRange(ym){const [y,m]=ym.split('-').map(Number);const last=new Date(y,m,0).getDate();return[ym+'-01',ym+'-'+String(last).padStart(2,'0')];}

// ⬇ Excel for Tally import — the month's ready lines as Tally Prime voucher rows (same file as
// Tally Export → Vouchers Excel). Nothing is marked as sent: after importing, mark them on Tally Export.
function tnsDownloadExcel(sid,rows,ym){
  const map=loadTallyLedgerMap(sid);const vendors=loadVendors(sid)||[];
  if(!map.bankLedger){window.alert('Enter the bank’s Tally ledger name first.\n\nHow to fix: Tally Export → Ledgers → Bank ledger.');return;}
  const vName=id=>{const v=vendors.find(x=>x.id===id);return(map.vendors&&map.vendors[id])||(v?v.name:String(id));};
  const entries=tallyVoucherEntries({bankRows:rows,vendors,vName,cName:x=>x,map});
  if(!entries.length){window.alert('No bank lines ready for Tally in this month.');return;}
  const s=(SALONS.find(x=>x.id===sid)||{}).name||'Outlet';const tag=s.replace(/[^A-Za-z0-9]+/g,'_');
  XLSX.writeFile(buildTallyVouchersWorkbook(entries,tag.slice(0,6).toUpperCase()),'Tally_Bank_'+tag+'_'+ym+'.xlsx');
  try{logAuditEvent(sid,{action:'Downloaded bank lines Excel for Tally',period:ym,lines:rows.length});}catch(e){}
}
// Re-map in the software: the chosen bank lines (by id) as the Bank mapping window lists them, so their
// type / vendor can be changed there with the usual approvals, journal and undo.
function tnsRemapList(sid,ids){
  const want=new Set(ids||[]);
  return(bankRowsFor(sid)||[]).filter(r=>r&&want.has(r.id)).map(r=>{const credit=Number(r.credit)>0;
    return{id:r.id,date:r.transactionDate,description:r.description||'',credit:credit?Number(r.credit)||0:0,debit:credit?0:Number(r.debit)||0,side:credit?'Credit':'Debit',
      nature:String(r.nature||'').trim(),cradleeDate:r.cradleeDate||'',vendorOverride:r.vendorOverride||'',problem:'Mapped as '+(String(r.nature||'').trim()||'—')+' — change it here'};});
}
function tnsOpenRemap(sid,ids,label,onDone){
  if(typeof UnmappedLinesPopup!=='function'){window.alert('The Bank mapping window is not available here — re-map the lines in Bank Statement.');return;}
  const el=document.createElement('div');document.body.appendChild(el);const root=ReactDOM.createRoot(el);
  const close=()=>{root.unmount();el.remove();onDone&&onDone();};
  root.render(React.createElement(UnmappedLinesPopup,{sid,getList:()=>tnsRemapList(sid,ids),title:'✏ Re-map in the software — '+label,
    intro:'Change the type or vendor of these '+ids.length+' bank line'+(ids.length===1?'':'s')+'. Close this window to go back to Send to Tally; the name check is refreshed.',onClose:close,onNavTab:null}));
}
// ── Bank mapping: the Tally ledger each line posts to, beside “Mapped to” ──
// The line as it will be once the suggested mapping is accepted (vendor bills → that vendor; salary /
// incentive / advance payouts → their type; a patch → its fields).
function tnsRowAfter(row,s){
  const r={...(row||{})};const a=s&&s.apply;if(!a)return r;
  if(a.type==='patch'&&a.patch)return{...r,...a.patch};
  if(a.type==='link'&&a.plan&&a.plan.vendor)return{...r,nature:'Vendor Payment',vendorOverride:a.plan.vendor.name,linkedInvoice:''};
  if(a.type==='pay'&&a.plan){const L=a.plan.lines||[];return{...r,nature:L.some(l=>Number(l.salaryAmt)>0)?'Salary':'Incentive',vendorOverride:''};}
  if(a.type==='advance')return{...r,nature:'Advance Salary',vendorOverride:''};
  return r;
}
// {ledger, parent, kind, vendorId, nature, tally (Tally's own name when it has it), inTally (null = Tally not read)}
function tnsTallyFor(sid,row,s){
  try{
    const map=loadTallyLedgerMap(sid)||{};const vendors=loadVendors(sid)||[];
    const vName=id=>{const v=vendors.find(x=>x.id===id);return(map.vendors&&map.vendors[id])||(v?v.name:String(id));};
    const r=tnsRowAfter(row,s);if(!r.nature&&!r.vendorOverride&&!r.linkedInvoice)return null;
    const cp=tallyBankCounterparty(r,vendors,vName,map);if(!cp||!cp.ledger)return null;
    const c=typeof loadTallyLedgerCache==='function'?loadTallyLedgerCache(sid):null;const L=(c&&c.ledgers)||[];
    const hit=L.find(l=>String(l.name).trim().toLowerCase()===String(cp.ledger).trim().toLowerCase());
    return{...cp,tally:hit?hit.name:'',inTally:L.length?!!hit:null};
  }catch(e){return null;}
}
// Maps the software name to a Tally ledger (the same map Send to Tally uses), so both post to one name.
function tnsMapToTally(sid,cp,tallyName){
  if(!cp||!tallyName)return false;const map=loadTallyLedgerMap(sid)||{};
  if(cp.kind==='vendor'&&cp.vendorId!=null)map.vendors={...(map.vendors||{}),[cp.vendorId]:tallyName};
  else if(cp.kind==='nature'&&cp.nature)map.natures={...(map.natures||{}),[cp.nature]:tallyName};
  else return false;
  saveTallyLedgerMap(map,sid);
  try{logAuditEvent(sid,{entity:'Tally',entityId:'ledger-map',action:'Name mapped to Tally',summary:(cp.kind==='vendor'?'Vendor':'Bank type')+' “'+cp.ledger+'” → Tally “'+tallyName+'”'});}catch(e){}
  return true;
}
// “UPI Settlement → Upi Sales ✓”: a bank type with the Tally ledger it posts to (Map ticked as… list).
function tnsNatureTallyLabels(sid,natures){
  const out={};try{const map=loadTallyLedgerMap(sid)||{};const c=typeof loadTallyLedgerCache==='function'?loadTallyLedgerCache(sid):null;const L=(c&&c.ledgers)||[];
    const have=new Map(L.map(l=>[String(l.name).trim().toLowerCase(),l.name]));
    (natures||[]).forEach(n=>{const led=tallyNatureLedgerName(map,n);if(!led){out[n]=n;return;}const hit=have.get(String(led).trim().toLowerCase());
      out[n]=n+'  →  Tally: '+(hit||led)+(L.length?(hit?'  ✓':'  (not in Tally)'):'');});
  }catch(e){}return out;
}
// Map ticked lines straight to a Tally ledger: the bank type already posting to it, else the vendor whose
// Tally ledger it is, else “Other” posted to that ledger (kept in Your ledgers for Tally, under Tally's group).
// → {nature, extra, own:{name,group}|null, how} or {error}.
function tnsResolveTallyPick(sid,l){
  if(!l||!l.name)return{error:'Pick a Tally ledger.'};const nm=String(l.name).trim().toLowerCase();
  const map=loadTallyLedgerMap(sid)||{};
  const nat=Object.keys(TALLY_NATURE_LEDGERS||{}).find(n=>String(tallyNatureLedgerName(map,n)).trim().toLowerCase()===nm);
  if(nat)return{nature:nat,extra:{},own:null,how:'as '+nat};
  const vendors=loadVendors(sid)||[];const v=vendors.find(x=>String((map.vendors&&map.vendors[x.id])||x.name).trim().toLowerCase()===nm);
  if(v)return{nature:'Vendor Payment',extra:{vendorOverride:v.name},own:null,how:'as Vendor Payment to '+v.name};
  if(typeof blOn==='function'&&!blOn(sid))return{error:'“'+l.name+'” is not linked to a bank type or vendor. Switch on Master Settings → Controls → Bank mapping → Tally ledger for loans, capital and fixed assets to post lines to any Tally ledger.'};
  return{nature:'Other',extra:{tallyLedger:l.name},own:{name:l.name,group:l.parent||'Suspense A/c'},how:'as Other → Tally ledger '+l.name};
}
function TallyLedgerTag({sid,row,sugg}){
  const h=React.createElement;const [,t]=useState(0);const [edit,setEdit]=useState(false);
  const cp=tnsTallyFor(sid,row,sugg);if(!cp)return null;
  const stop=e=>e.stopPropagation();
  const canMap=cp.kind==='vendor'||cp.kind==='nature';
  const c=typeof loadTallyLedgerCache==='function'?loadTallyLedgerCache(sid):null;const L=((c&&c.ledgers)||[]).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  return h('div',{onClick:stop,style:{marginTop:5,fontSize:11.5,display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}},
    h('span',{style:{color:'var(--text3)'}},'Tally:'),
    cp.inTally?h('span',{style:{color:'var(--green)',fontWeight:600},title:'Tally has this ledger — the line posts to it'},'✓ '+cp.tally+(cp.parent?' · '+cp.parent:''))
    :h('span',{style:{color:cp.inTally===false?'#b45309':'var(--text2)',fontWeight:600},title:cp.inTally===false?'Tally has no ledger of this name — map it to Tally’s ledger':'Read ledgers from Tally to check this name'},cp.ledger+(cp.inTally===false?' — not in Tally':'')),
    canMap&&L.length>0&&!edit?h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:11,padding:'1px 7px'},onClick:e=>{stop(e);setEdit(true);}},cp.inTally?'Change':'Map to Tally ledger'):null,
    edit&&typeof TallyLedgerCombo==='function'?h(TallyLedgerCombo,{ledgers:L,width:240,label:'Tally ledger for '+cp.ledger,placeholder:'🔍 Search '+L.length+' Tally ledgers',
      onPick:l=>{if(tnsMapToTally(sid,cp,l.name)){setEdit(false);t(x=>x+1);}}}):null,
    edit?h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:11,padding:'1px 7px'},onClick:e=>{stop(e);setEdit(false);}},'Cancel'):null);
}
// Vendor payments about to go to Tally with no invoice linked (Controls → askInvoiceOnVendor): [{rowId,vendorId}].
function tnsNoInvoice(sid,rows,vendors){
  vendors=vendors||loadVendors(sid)||[];
  return(rows||[]).filter(r=>r&&r.nature==='Vendor Payment'&&Number(r.debit)>0&&!r.linkedInvoice&&!r.splits).map(r=>{
    const vo=String(r.vendorOverride||'');if(vo==='__none__'||vo.startsWith('EMP:'))return null;
    const v=vo?vendors.find(x=>x&&x.name===vo):(typeof findVendorMatch==='function'?findVendorMatch(r.description,vendors):null);
    return v?{rowId:r.id,vendorId:v.id}:null;}).filter(Boolean);
}
function TallyBankSendModal({sid,onClose}){
  const h=React.createElement;const {toast}=useToast();
  /* ⛶ Full screen (remembered on this device), and the scroll buttons of an opened list of lines. */
  const [tnsFull,setTnsFull]=useState(()=>{try{return localStorage.getItem('salonos_tns_full')==='1';}catch(e){return false;}});
  const toggleFull=()=>setTnsFull(f=>{const n=!f;try{localStorage.setItem('salonos_tns_full',n?'1':'0');}catch(e){}return n;});
  const linesBoxRef=useRef(null);
  const linesScroll=(dx,dy)=>{const el=linesBoxRef.current;if(!el)return;el.scrollBy({left:dx*Math.max(120,el.clientWidth*0.8),top:dy*Math.max(80,el.clientHeight*0.85),behavior:'smooth'});};
  const linesJump=end=>{const el=linesBoxRef.current;if(!el)return;el.scrollTo({top:end?el.scrollHeight:0,behavior:'smooth'});};
  const prevYm=(()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');})();
  const [ym,setYm]=useState(prevYm);
  const [conn,setConn]=useState({state:'checking',msg:'Looking for the SalonOS Tally Connector…'});
  const [cfg,setCfg]=useState(()=>loadTallyConnectorCfg());
  const [ledgers,setLedgers]=useState(()=>{const c=loadTallyLedgerCache(sid);return c?c.ledgers:[];});
  const [ledgersAt,setLedgersAt]=useState(()=>{const c=loadTallyLedgerCache(sid);return c?c.fetchedAt:'';});
  const [choices,setChoices]=useState({});
  const [showOk,setShowOk]=useState(false);const [openKey,setOpenKey]=useState(null);
  const [invQ,setInvQ]=useState([]);const [invSkip,setInvSkip]=useState(false);
  const [busy,setBusy]=useState('');const [prog,setProg]=useState(null);const [result,setResult]=useState(null);const [tick,setTick]=useState(0);
  const read=async()=>{
    let c=loadTallyConnectorCfg();
    if(c.disconnected){setConn({state:'off',msg:'Tally is disconnected on this computer — Tally Export → Settings → Connect.'});return;}
    setConn({state:'checking',msg:'Looking for the SalonOS Tally Connector…'});
    try{const f=await tallyFindConnector(c);if(f.url!==String(c.url||'').replace(/\/+$/,'')){c={...c,url:f.url};saveTallyConnectorCfg(c);}setCfg(c);
      if(!f.status.tallyReachable){setConn({state:'off',msg:'The connector is running, but Tally is not answering — open Tally and your company, then ↻ Read again.'});return;}
      if(typeof tlQueueFlushAll==='function')await tlQueueFlushAll(c,true);
      const rr=await tallyReadLedgersFor(c);const L=rr.ledgers;
      if(!L.length){setConn({state:'off',msg:tallyNotOpenMsg(c.company,rr.companies)+' Choose the company in Tally Integration.'});return;}
      if(rr.company!==(c.company||'')){c={...c,company:rr.company};saveTallyConnectorCfg(c);setCfg(c);}
      const cache={ledgers:L,company:c.company||'',fetchedAt:new Date().toISOString()};saveTallyLedgerCache(sid,cache);setLedgers(L);setLedgersAt(cache.fetchedAt);
      setConn({state:'ok',msg:'Connected to Tally'+(c.company?' — '+c.company:'')+' · '+L.length+' ledgers read just now'});
    }catch(e){setConn({state:'off',msg:e.notRunning?'The SalonOS Tally Connector is not running on this computer — set it up once in Tally Export → Settings, open Tally, then ↻ Read again.':(e.message||String(e))});}
  };
  useEffect(()=>{read();/* eslint-disable-next-line */},[]);
  const [fromIso,toIso]=tnsMonthRange(ym);
  const lines=useMemo(()=>tnsLines(sid,fromIso,toIso),[sid,ym,tick]);
  const checked=useMemo(()=>tnsCheck(tnsNeeds(sid,lines.ready,loadTallyLedgerMap(sid)),ledgers),[sid,lines,ledgers,tick]);
  // A close match (85%+) is filled in for you, marked “suggested” — it is saved only when you send or save.
  useEffect(()=>{const pre={};checked.forEach(n=>{if(n.status==='missing'&&n.sugg&&n.sugg[0]&&n.sugg[0].score>=0.85&&!['own','suspense'].includes(n.kind))pre[n.key]=n.sugg[0].name;});setChoices(pre);},[checked]);
  const missing=checked.filter(n=>n.status==='missing');const ok=checked.filter(n=>n.status==='ok');
  const open=missing.filter(n=>!choices[n.key]);
  const money=x=>'₹'+(Math.round((Number(x)||0)*100)/100).toLocaleString('en-IN',{minimumFractionDigits:2});
  const sum=(L,k)=>L.reduce((t,r)=>t+(Number(r[k])||0),0);
  const askInv=typeof controlOn==='function'&&controlOn('askInvoiceOnVendor',sid)&&typeof RcInvoiceAsk==='function';
  const noInv=useMemo(()=>askInv?tnsNoInvoice(sid,lines.ready):[],[sid,lines,askInv,tick]);
  const live=conn.state==='ok';
  const canSend=live&&lines.ready.length>0&&!open.length&&!busy&&ledgers.length>0;
  const saveOnly=()=>{const c=tnsApply(sid,checked,choices);toast('Name mapping saved'+(c.size?' ('+c.size+' marked to create in Tally when sent)':''),'success');setTick(x=>x+1);};
  const send=async()=>{
    if(noInv.length&&!invSkip){setInvQ(noInv);return;}
    const creates=missing.filter(n=>choices[n.key]==='create').map(n=>n.name);
    const maps=missing.filter(n=>choices[n.key]&&choices[n.key]!=='create');
    if(!window.confirm('Send '+lines.ready.length+' bank line'+(lines.ready.length===1?'':'s')+' of '+RPT_MONTHS[Number(ym.slice(5))-1]+' '+ym.slice(0,4)+' to Tally'+(cfg.company?' (company “'+cfg.company+'”)':'')+'?\n\n'
      +(maps.length?'Names mapped to Tally ledgers (saved for next time):\n'+maps.map(n=>'• '+n.name+' → '+choices[n.key]).join('\n')+'\n\n':'')
      +(creates.length?'New ledgers that will be CREATED in Tally:\n'+creates.map(n=>'• '+n).join('\n')+'\n\n':'')
      +'Each line is sent once; lines already in Tally are skipped.'))return;
    setBusy('send');setResult(null);
    try{
      const createNames=tnsApply(sid,checked,choices);
      // Last check, on the map just saved and Tally's list read again: every name must now be in Tally or chosen to create.
      const L=parseTallyLedgersDetailed(await tallySend(cfg,buildTallyLedgerListRequestXml(cfg.company)));
      const again=tnsCheck(tnsNeeds(sid,lines.ready,loadTallyLedgerMap(sid)),L).filter(n=>n.status==='missing'&&!createNames.has(n.name));
      if(again.length)throw new Error('These names are still not in Tally: '+again.map(n=>n.name).join(', ')+' — nothing was sent.');
      const res=await tallySyncVouchers(sid,cfg,{from:fromIso,to:toIso,company:cfg.company,only:{bank:new Set(lines.ready.map(r=>r.id))},createNames,onProgress:(d,t)=>setProg({d,t})});
      try{addTallyLog(sid,{action:'Bank one-click send',period:RPT_MONTHS[Number(ym.slice(5))-1]+' '+ym.slice(0,4),sent:res.sent,created:res.ledgersCreated,errors:res.failed.length,detail:res.failed.slice(0,10)});}catch(e){}
      setResult(res);toast('Tally: '+res.sent+' bank line'+(res.sent===1?'':'s')+' sent'+(res.ledgersCreated?', '+res.ledgersCreated+' ledger(s) created':'')+(res.failed.length?', '+res.failed.length+' rejected':''),res.failed.length?'warning':'success');
    }catch(e){toast(e.message||String(e),'error');setResult({error:e.message||String(e)});}
    setBusy('');setProg(null);setTick(x=>x+1);
  };
  const ledgerOpts=useMemo(()=>[...ledgers].sort((a,b)=>a.name.localeCompare(b.name)),[ledgers]);
  const picker=n=>{
    if(n.kind==='suspense')return h('span',{style:{color:'var(--red)',fontSize:12}},'Lines with no vendor or type — map them in All lines first');
    const v=choices[n.key]||'';const setV=x=>setChoices(c=>{const o={...c};if(x)o[n.key]=x;else delete o[n.key];return o;});
    const sug=n.sugg||[];const isSug=v&&v!=='create'&&sug[0]&&sug[0].name===v&&sug[0].score>=0.85;
    return h('div',{style:{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}},
      h('select',{className:'form-control',style:{width:'100%',minWidth:160,maxWidth:340,borderColor:v?undefined:'var(--red)'},value:v,onChange:e=>setV(e.target.value)},
        h('option',{value:''},'— choose the Tally ledger —'),
        sug.length&&n.kind!=='own'?h('optgroup',{label:'Closest names in Tally'},sug.map(s=>h('option',{key:'s'+s.name,value:s.name},s.name+'  ('+Math.round(s.score*100)+'%'+(s.parent?' · '+s.parent:'')+')'))):null,
        n.kind!=='own'?h('optgroup',{label:'All Tally ledgers'},ledgerOpts.map(l=>h('option',{key:l.name,value:l.name},l.name+(l.parent?' · '+l.parent:'')))):null,
        n.name?h('option',{value:'create'},'➕ Create “'+n.name+'” in Tally ('+(n.parent||'')+')'):null),
      isSug?h('span',{className:'bsm-badge bsm-check',title:'Filled in because the names are close — check it'},'suggested'):null,
      n.kind==='own'&&!v?h('span',{style:{fontSize:11,color:'var(--text3)'}},'or rename it in Setup → Your ledgers'):null);
  };
  // A name opens the bank lines behind it (and their ✏ Re-map) — for names still to map and for those already matched.
  const nameCell=n=>(n.rows||[]).length?h('button',{type:'button','data-tns-open':n.key,title:openKey===n.key?'Hide the lines':'Show the '+n.lines+' bank line'+(n.lines===1?'':'s')+' behind this name',onClick:()=>setOpenKey(k=>k===n.key?null:n.key),
                  style:{background:'none',border:0,padding:0,font:'inherit',fontWeight:600,color:'var(--accent)',cursor:'pointer',textAlign:'left',textDecoration:'underline dotted'}},(openKey===n.key?'▾ ':'▸ ')+(n.name||'(no bank ledger set)')):(n.name||'(no bank ledger set)');
  const linesRow=n=>openKey===n.key&&(n.rows||[]).length?h('tr',null,h('td',{colSpan:4,style:{padding:'2px 6px 10px 24px'}},
                n.kind!=='bank'&&n.kind!=='bankAcct'?h('div',{style:{display:'flex',gap:8,alignItems:'center',margin:'2px 0 6px'}},
                  h('button',{type:'button',className:'btn btn-ghost btn-sm','data-tns-remap':n.key,disabled:!!busy,title:'Change the type or vendor of these lines in the software (Bank mapping window)',onClick:()=>tnsOpenRemap(sid,n.rows.map(r=>r.id),n.name||'',()=>setTick(x=>x+1))},'✏ Re-map these '+n.rows.length+' line'+(n.rows.length===1?'':'s')+' in the software'),
                  h('span',{style:{fontSize:11,color:'var(--text3)'}},'or ✏ one line below')):null,
                (()=>{const sb=(lab,title,fn,k)=>h('button',{type:'button',key:k,className:'btn btn-ghost btn-sm','data-tns-scroll':k,title,style:{padding:'2px 9px',fontSize:12,minWidth:34},onClick:fn},lab);
                  return h('div',{style:{display:'flex',gap:4,alignItems:'center',flexWrap:'wrap',margin:'2px 0 6px'}},
                    h('span',{style:{fontSize:11,color:'var(--text3)',marginRight:2}},'Scroll'),
                    sb('◀','Left to right: move left',()=>linesScroll(-1,0),'l'),sb('▶','Right to left: move right',()=>linesScroll(1,0),'r'),
                    sb('▲','Up',()=>linesScroll(0,-1),'u'),sb('▼','Down',()=>linesScroll(0,1),'d'),
                    sb('⤒','To the first line',()=>linesJump(false),'t'),sb('⤓','To the last line',()=>linesJump(true),'b'),
                    h('button',{type:'button',className:'btn btn-ghost btn-sm','data-tns-full':'1',style:{padding:'2px 9px',fontSize:12,marginLeft:6},title:tnsFull?'Back to the normal window':'Open this window full screen',onClick:toggleFull},tnsFull?'🗗 Exit full screen':'⛶ Full screen'));})(),
                h('div',{ref:linesBoxRef,'data-tns-linesbox':n.key,style:{maxHeight:tnsFull?'calc(100vh - 260px)':300,minHeight:tnsFull?240:undefined,overflow:'auto',border:'1px solid var(--border)',borderRadius:8}},h('table',{'data-no-mcards':'','data-tns-lines':n.key,style:{width:'100%',minWidth:680,fontSize:11.5,borderCollapse:'collapse'}},
                  h('thead',null,h('tr',null,['Date','Description','Type','Debit','Credit',''].map((x,i)=>h('th',{key:i,style:{textAlign:i>2&&i<5?'right':'left',padding:'4px 8px',fontSize:11,position:'sticky',top:0,background:'var(--bg2)'}},x)))),
                  h('tbody',null,n.rows.slice().sort((a,b)=>String(tallyIsoOf(a.transactionDate)).localeCompare(String(tallyIsoOf(b.transactionDate)))).map((r,i)=>h('tr',{key:r.id||i,style:{borderTop:'1px solid var(--border)'}},
                    h('td',{style:{padding:'3px 8px',whiteSpace:'nowrap'}},r.transactionDate||''),
                    h('td',{style:{padding:'3px 8px',minWidth:200,overflowWrap:'anywhere',wordBreak:'break-word'}},r.description||''),
                    h('td',{style:{padding:'3px 8px',color:'var(--text3)'}},r.nature||''),
                    h('td',{style:{padding:'3px 8px',textAlign:'right'}},Number(r.debit)>0?money(Number(r.debit)):''),
                    h('td',{style:{padding:'3px 8px',textAlign:'right'}},Number(r.credit)>0?money(Number(r.credit)):''),
                    h('td',{style:{padding:'3px 4px',whiteSpace:'nowrap'}},n.kind!=='bank'&&n.kind!=='bankAcct'?h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:11,padding:'1px 6px'},disabled:!!busy,title:'Re-map this line in the software',onClick:()=>tnsOpenRemap(sid,[r.id],r.description||'',()=>setTick(x=>x+1))},'✏ Re-map'):null)))),
                  h('tfoot',null,h('tr',{style:{borderTop:'1px solid var(--border)',fontWeight:700}},h('td',{colSpan:3,style:{padding:'4px 8px'}},n.rows.length+' line'+(n.rows.length===1?'':'s')),
                    h('td',{style:{padding:'4px 8px',textAlign:'right'}},money(n.rows.reduce((t,r)=>t+(Number(r.debit)||0),0))),h('td',{style:{padding:'4px 8px',textAlign:'right'}},money(n.rows.reduce((t,r)=>t+(Number(r.credit)||0),0))),h('td',null))))))):null;
  const Stat=(n,l,c,title)=>h('div',{title,style:{padding:'6px 12px',border:'1px solid var(--border)',borderRadius:8,minWidth:110}},h('div',{style:{fontSize:18,fontWeight:700,color:c||'var(--text)'}},n),h('div',{style:{fontSize:11.5,color:'var(--text3)'}},l));
  return h('div',{className:'modal-overlay',style:tnsFull?{padding:0,alignItems:'stretch',justifyContent:'stretch'}:undefined,onClick:e=>{if(e.target===e.currentTarget&&!busy)onClose();}},
    h('div',{className:'modal','data-tns-modal':tnsFull?'full':'1',style:{maxWidth:980,width:'96vw',maxHeight:'92vh',overflowY:'auto',...(tnsFull?{width:'100vw',maxWidth:'100vw',height:'100vh',maxHeight:'100vh',borderRadius:0,margin:0,transform:'none',animation:'none'}:{})}},
      h('div',{className:'modal-header'},h('div',{className:'modal-title'},'📤 Send bank lines to Tally'),h('div',{style:{display:'flex',gap:6,alignItems:'center'}},
        h('button',{type:'button',className:'btn btn-ghost btn-sm',title:tnsFull?'Back to the normal window':'Open this window full screen',onClick:toggleFull},tnsFull?'🗗 Exit full screen':'⛶ Full screen'),
        h('button',{className:'btn btn-ghost btn-sm',disabled:!!busy,onClick:onClose},'✕'))),
      h('div',{style:{padding:'4px 2px'}},
        h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',padding:'8px 12px',borderRadius:8,marginBottom:12,background:live?'rgba(22,163,74,.08)':conn.state==='checking'?'var(--bg3)':'rgba(220,38,38,.07)',fontSize:12.5}},
          h('span',null,live?'🟢':conn.state==='checking'?'⏳':'🔴'),h('span',{style:{flex:1}},conn.msg,!live&&ledgers.length&&ledgersAt?h('div',{style:{fontSize:11.5,color:'var(--text3)'}},'Names below are checked against the list read from Tally on '+new Date(ledgersAt).toLocaleString('en-GB')+' — sending needs Tally connected.'):null),
          h('button',{className:'btn btn-ghost btn-sm',disabled:!!busy||conn.state==='checking',onClick:read},'↻ Read again')),
        h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',marginBottom:12}},
          h('label',{style:{fontSize:13,fontWeight:600}},'Month '),h('input',{type:'month',className:'form-control',style:{width:170},value:ym,onChange:e=>e.target.value&&setYm(e.target.value)}),
          Stat(lines.ready.length,'ready to send','var(--accent)','Mapped, not in Tally yet · Dr '+money(sum(lines.ready,'debit'))+' · Cr '+money(sum(lines.ready,'credit'))),
          Stat(lines.notMapped.length,'not mapped yet',lines.notMapped.length?'#b45309':undefined,'Map these in All lines first; they are not sent'),
          lines.held.length?Stat(lines.held.length,'waiting for review','#b45309','Controls → Maker-checker: tick Checked in 🔍 Review'):null,
          Stat(lines.sent.length,'already in Tally','var(--green)'),
          lines.changed.length?Stat(lines.changed.length,'changed after sending','var(--red)','Not sent again — correct them in Tally'):null),
        noInv.length?h('div',{'data-tns-noinv':noInv.length,style:{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',fontSize:12.5,margin:'0 0 10px',padding:'8px 12px',borderRadius:8,background:'rgba(224,165,48,0.12)'}},
          h('span',{style:{flex:1,minWidth:220}},'🧾 ',h('b',null,noInv.length+' vendor payment'+(noInv.length===1?'':'s')),' in this send '+(noInv.length===1?'has':'have')+' no invoice linked'+(invSkip?' — you chose to send without linking.':'. Link them before sending.')),
          h('button',{type:'button',className:'btn btn-primary btn-sm',disabled:!!busy,onClick:()=>setInvQ(noInv)},'Link invoices'),
          !invSkip?h('button',{type:'button',className:'btn btn-ghost btn-sm',disabled:!!busy,title:'Send these payments without an invoice (on account)',onClick:()=>setInvSkip(true)},'Send without'):null):null,
        h('div',{style:{fontWeight:700,fontSize:14,margin:'6px 0'}},'Name check — software name vs Tally name'),
        !ledgers.length?h('div',{style:{fontSize:12.5,color:'var(--text3)',marginBottom:10}},'Connect to Tally to read its ledger names.')
        :!checked.length?h('div',{style:{fontSize:12.5,color:'var(--text3)',marginBottom:10}},'No lines to send this month.')
        :h('div',null,
          h('div',{style:{fontSize:12.5,marginBottom:8}},h('b',{style:{color:'var(--green)'}},'✓ '+ok.length+' name'+(ok.length===1?'':'s')+' match Tally'),' ',
            ok.length?h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setShowOk(x=>!x)},showOk?'Hide':'Show'):null,
            missing.length?h('b',{style:{color:open.length?'var(--red)':'var(--green)',marginLeft:10}},missing.length+' not in Tally'+(open.length?' — '+open.length+' still to map':' — all mapped')):null),
          showOk?h('table',{'data-no-mcards':'',style:{width:'100%',fontSize:12,marginBottom:10}},h('tbody',null,ok.map(n=>h(React.Fragment,{key:n.key},h('tr',{style:{borderTop:'1px solid var(--border)'}},h('td',{style:{padding:'3px 6px',width:130,color:'var(--text3)'}},TNS_KIND[n.kind]),h('td',{style:{padding:'3px 6px'}},nameCell(n)),h('td',{style:{padding:'3px 6px'}},'= '+n.tally+(n.tallyParent?' · '+n.tallyParent:'')),h('td',{style:{padding:'3px 6px',textAlign:'right',color:'var(--text3)'}},n.lines+' line'+(n.lines===1?'':'s'))),linesRow(n))))):null,
          missing.length?h('table',{'data-no-mcards':'',style:{width:'100%',fontSize:12.5,borderCollapse:'collapse'}},
            h('thead',null,h('tr',null,['Type','Name in software','Lines','Name in Tally'].map((x,i)=>h('th',{key:i,style:{textAlign:'left',padding:'5px 6px',fontSize:11.5}},x)))),
            h('tbody',null,missing.map(n=>h(React.Fragment,{key:n.key},h('tr',{style:{borderTop:'1px solid var(--border)',background:choices[n.key]?undefined:'rgba(220,38,38,.05)'}},
              h('td',{style:{padding:'5px 6px',color:'var(--text3)'}},TNS_KIND[n.kind]+(n.nature&&n.kind!=='nature'?' · '+n.nature:'')),
              h('td',{style:{padding:'5px 6px',fontWeight:600}},nameCell(n)),
              h('td',{style:{padding:'5px 6px'}},n.lines),
              h('td',{style:{padding:'5px 6px'}},picker(n))),
              linesRow(n))))):null),
        result?h('div',{style:{marginTop:12,padding:'8px 12px',borderRadius:8,background:result.error||result.failed&&result.failed.length?'rgba(220,38,38,.07)':'rgba(22,163,74,.08)',fontSize:12.5}},
          result.error?result.error:h('div',null,h('b',null,result.sent+' line'+(result.sent===1?'':'s')+' sent to Tally'+(result.ledgersCreated?', '+result.ledgersCreated+' ledger(s) created':'')),
            result.failed.length?h('div',null,result.failed.length+' rejected by Tally:',result.failed.slice(0,10).map((f,i)=>h('div',{key:i},'• '+f))):null)):null,
        h('div',{style:{display:'flex',gap:8,justifyContent:'flex-end',alignItems:'center',marginTop:14,flexWrap:'wrap'}},
          prog?h('span',{style:{fontSize:12,color:'var(--text3)'}},'Sending '+prog.d+' of '+prog.t+'…'):null,
          lines.ready.length?h('button',{type:'button',className:'btn btn-ghost',disabled:!!busy,title:'Without the Tally Connector: an Excel of these '+lines.ready.length+' lines in Tally’s voucher import format (Gateway of Tally → Import → Vouchers)',onClick:()=>tnsDownloadExcel(sid,lines.ready,ym)},'⬇ Excel for Tally import'):null,
          !canSend&&!busy?h('span',{style:{fontSize:12,color:'var(--text3)'}},!live?'Tally must be connected to send.':!lines.ready.length?'Nothing ready to send this month.':open.length?'Map every name first ('+open.length+' left).':''):null,
          missing.length&&ledgers.length?h('button',{className:'btn btn-ghost',disabled:!!busy||!Object.keys(choices).length,onClick:saveOnly},'Save name mapping only'):null,
          h('button',{className:'btn btn-primary'+(busy?' btn-loading':''),disabled:!canSend,onClick:send},'📤 Send '+lines.ready.length+' line'+(lines.ready.length===1?'':'s')+' to Tally')))),
    invQ.length>0&&h(RcInvoiceAsk,{key:invQ[0].rowId,sid,ask:invQ[0],more:invQ.length-1,onClose:()=>{setInvQ(q=>q.slice(1));setTick(x=>x+1);},onSkipAll:()=>{setInvQ([]);setTick(x=>x+1);}}));
}
function TallyBankSendButton({sid}){
  const [open,setOpen]=useState(false);const h=React.createElement;
  const u=typeof currentSessionUser==='function'?currentSessionUser():null;
  if(typeof userCanEditSheet==='function'&&u&&!userCanEditSheet(u,sid,'tally-export'))return null; // same right as Tally Export
  return h(React.Fragment,null,h('button',{type:'button',className:'btn btn-primary btn-sm',style:{marginLeft:'auto',alignSelf:'center'},title:'Check names against Tally, then send this month’s mapped lines',onClick:()=>setOpen(true)},'📤 Send to Tally'),
    open?h(TallyBankSendModal,{sid,onClose:()=>setOpen(false)}):null);
}
