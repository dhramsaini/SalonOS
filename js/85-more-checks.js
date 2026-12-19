// ── More checks and helpers (test build) ──
//  #3  Errors say how to fix them, with a button to the right page (toasts) / a "How to fix" line (pop-ups).
//  #1  Bank charges far too high for the month's revenue — flagged in the P&L Expense check.
//  #2  Vendors: fill State and ledger group from GSTIN / defaults in one go.
//  #5  Dashboard: bills due in the next 7 days, overdue, MSME bills past 45 days.
//  #8/9 Tally: month-wise sent / not sent / changed, with what changed.
//  #10 Month-End Close: Expense check and "sent to Tally" steps.
//  #12 Budgets per expense line.
//  #13 Grids remember their filter boxes.  #15 Ctrl+K also finds bills, bank lines and vendors.

// ═════════ #3 How to fix ═════════
function fxSid(){const n=window.__salonosNav;const s=n&&n.selectedSalon;return s==null?null:(typeof s==='object'?s.id:s);}
function fxTab(tab,label){const sid=fxSid();return sid==null?null:{label,href:linkOutlet(sid,tab)};}
function fxPage(page,label){return{label,href:'#page/'+page};}
const FX_RULES=[
  [/Party GSTIN is missing|GSTIN (first|is missing)/i,'Open the vendor (Vendors → Master Vendor List, double-click it), enter its GSTIN and save — then the GST boxes open.',()=>[fxTab('vendors','Open Vendors')]],
  [/registered in .* but State is|State must match/i,'Choose the State that matches the first two digits of the GSTIN, or correct the GSTIN.',()=>[fxTab('vendors','Open Vendors')]],
  [/Udyam|MSME/i,'Enter the Udyam number as UDYAM-XX-00-0000000, or untick MSME.',()=>[]],
  [/Bank ledger/i,'Tally Export → Ledgers tab: type the bank ledger name exactly as it is in Tally.',()=>[fxTab('tally-export','Open Tally Export')]],
  [/Tally ledger for|ledger name|Ledgers tab/i,'Tally Export → Ledgers: give each SalonOS name its Tally ledger (or let SalonOS create it).',()=>[fxTab('tally-export','Open Tally Ledgers')]],
  [/connector|Tally answered|company .* not open|no company is open|Tally sync failed|Failed to fetch|port 9000/i,'Start the SalonOS Tally Connector on the Tally computer and open your company in Tally, then try again.',()=>[fxTab('tally-export','Open Tally Connector help')]],
  [/already (marked as )?sent to|can.t be sent twice/i,'It is already in Tally. Only if it was deleted from Tally: Tally Export → Vouchers → Mark as not sent (needs a reason).',()=>[fxTab('tally-export','Open Tally Export')]],
  [/approval limit|not approved yet|needs approval/i,'A Super Admin approves it (Review Centre), or the limit is changed in Controls.',()=>[fxPage('controls','Open Controls')]],
  [/month is locked|is locked|locked for|backdat/i,'Pick a date in an open month, or ask a Super Admin to unlock the month (Master Settings → locks).',()=>[fxPage('settings','Open Master Settings')]],
  [/already entered for this vendor|duplicate/i,'Open the invoice that is already there instead of entering it again (search the Invoice No. in Vendors → Invoices).',()=>[fxTab('vendors','Open Invoices')]],
  [/bank statement|statement not uploaded|No bank/i,'Upload the bank statement for that month in Bank → Upload Statement.',()=>[fxTab('bank-upload','Open Upload Statement')]],
  [/Attendance .*Final|Month Final/i,'Mark the month Final on its own sheet first.',()=>[fxTab('attendance','Open Attendance'),fxTab('daily-sales','Open Daily Sales')]],
  [/Incentive Working/i,'Lock the Incentive Working for the month first.',()=>[fxTab('incentive-working','Open Incentive Working')]],
  [/Salary/i,'Approve or lock the Salary Working for the month first.',()=>[fxTab('salary-working','Open Salary Working')]],
  [/permission|not allowed|no access|Only a Super Admin/i,'Ask a Super Admin to give your user this permission (User Management).',()=>[fxPage('users','Open User Management')]],
  [/GST|GSTIN/i,'Check the outlet’s GSTIN in Master Sheet → Outlets, and the vendor’s GSTIN on the vendor.',()=>[fxPage('master-sheet','Open Master Sheet'),fxTab('vendors','Open Vendors')]],
  [/ledger|Category/i,'Pick the ledger on the invoice; new ledgers and groups can be added from the same drop-down.',()=>[]],
];
function fixHintFor(msg){const m=String(msg||'');if(!m)return null;
  for(const[re,hint,links]of FX_RULES){if(re.test(m)){let L=[];try{L=(links()||[]).filter(Boolean);}catch(e){}return{hint,links:L};}}
  return null;}
// Pop-ups (window.alert) get the same "How to fix" line.
(function fxWrapAlert(){if(typeof window==='undefined'||window.__fxAlert)return;const orig=window.alert.bind(window);window.__fxAlert=orig;
  window.alert=function(msg){const s=String(msg==null?'':msg);let fx=null;if(!/How to fix/.test(s)&&/can.t|cannot|not |missing|first|locked|invalid|failed|error|already|must|need|please/i.test(s))fx=fixHintFor(s);
    return orig(fx?s+'\n\n💡 How to fix: '+fx.hint+(fx.links.length?' ('+fx.links.map(l=>l.label.replace(/^Open /,'')).join(' / ')+')':''):s);};})();

// ═════════ #1 Bank charges far too high ═════════
function pewBankChargeWarn(sid,year,month){
  try{const L=operatingExpensesFor(sid,year,month).lines.find(l=>/Bank Charges/i.test(l.name));if(!L||L.amt<=0)return null;
    const g=typeof plRevenueGrossFor==='function'?plRevenueGrossFor(sid,year,month):null;const rev=g&&typeof g==='object'?Object.values(g).reduce((t,v)=>t+(Number(v)||0),0):(Number(g)||0);
    const pct=rev>0?L.amt/rev*100:100;if(pct<5&&L.amt<200000)return null;
    return{amt:L.amt,rev,pct:Math.round(pct*10)/10};}catch(e){return null;}
}

// ═════════ #2 Fill State and ledger group ═════════
function vendorFillPlan(sid,vendors){
  return(vendors||[]).map(v=>{const ch={};const c=gstStateCodeOf(v.gst);
    if(c&&!String(v.state||'').trim())ch.state=c==='28'?'Andhra Pradesh':GST_STATE_CODES[c];
    if(!v.ledgerGroup&&typeof accVendorDefault==='function'&&accVendorDefault(sid)){ch.ledgerGroup=accVendorDefault(sid);ch.ledgerSoftware=accSoftOf(sid);}
    return Object.keys(ch).length?{v,ch}:null;}).filter(Boolean);
}
function VendorFillButton({sid,vendors,setVendors}){
  const h=React.createElement;const plan=vendorFillPlan(sid,vendors);if(!plan.length)return null;
  const run=()=>{const lines=plan.slice(0,15).map(p=>'• '+p.v.name+': '+Object.entries(p.ch).filter(([k])=>k!=='ledgerSoftware').map(([k,v])=>(k==='state'?'State ':'Ledger group ')+v).join(', ')).join('\n');
    if(!window.confirm('Fill these '+plan.length+' vendor(s)?\n\n'+lines+(plan.length>15?'\n• …':'')+'\n\nState comes from the GSTIN; ledger group is the default for vendors. You can change any vendor afterwards.'))return;
    const by={};plan.forEach(p=>{by[p.v.id]=p.ch;});setVendors(prev=>prev.map(v=>by[v.id]?{...v,...by[v.id]}:v));
    try{logAuditEvent(sid,{entity:'Vendor',entityId:'bulk',action:'Filled State / ledger group',summary:plan.length+' vendor(s): '+plan.slice(0,10).map(p=>p.v.name).join(', ')});}catch(e){}};
  return h('button',{className:'btn btn-ghost btn-sm',onClick:run,title:'Store the State from each GSTIN and the default ledger group, for vendors that don’t have them yet'},'✨ Fill State & ledger group ('+plan.length+')');
}

// ═════════ #5 Payments due ═════════
function dueBalanceOf(inv){const paid=(inv.payments||[]).reduce((t,p)=>t+(Number(p.paidAmount)||0),0);return Math.round(((Number(inv.amount)||0)-paid)*100)/100;}
function duePlan(sid){
  const today=localTodayIso();const in7=(()=>{const d=new Date();d.setDate(d.getDate()+7);return d.toISOString().slice(0,10);})();
  const vendors=loadVendors(sid)||[];const vOf=id=>vendors.find(v=>v.id===id)||{};
  const open=loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice'&&i.docNature!=='Credit Note'&&i.docNature!=='Debit Note'&&dueBalanceOf(i)>0.5);
  const iso=d=>tallyIsoOf(d)||'';
  const rows=open.map(i=>{const due=iso(i.dueDate)||iso(i.invoiceDate);const v=vOf(i.vendorId);const inv=iso(i.invoiceDate);
    const msmeDays=v.msme&&inv?Math.round((new Date(today)-new Date(inv))/86400000):0;
    return{i,v,due,bal:dueBalanceOf(i),overdue:due&&due<today,soon:due&&due>=today&&due<=in7,msmeLate:!!v.msme&&msmeDays>45,msmeDays};});
  return{overdue:rows.filter(r=>r.overdue),soon:rows.filter(r=>r.soon),msme:rows.filter(r=>r.msmeLate)};
}
function DuePaymentsCard({salon,onNavTab}){
  const h=React.createElement;const sid=salon&&salon.id;const [open,setOpen]=useState(false);if(sid==null)return null;
  let p;try{p=duePlan(sid);}catch(e){return null;}
  const sum=a=>a.reduce((t,r)=>t+r.bal,0);if(!p.overdue.length&&!p.soon.length&&!p.msme.length)return null;
  const R=n=>'₹'+Math.round(n).toLocaleString('en-IN');const dmy=d=>d?d.split('-').reverse().join('/'):'';
  const box=(t,a,c)=>h('div',{style:{flex:'1 1 160px',padding:'10px 12px',borderRadius:10,border:'1px solid '+c,background:'var(--bg3)'}},
    h('div',{style:{fontSize:11.5,color:'var(--text3)'}},t),h('div',{style:{fontSize:18,fontWeight:700}},R(sum(a))),h('div',{style:{fontSize:11.5,color:'var(--text2)'}},a.length+' invoice'+(a.length===1?'':'s')));
  const list=[...p.msme.map(r=>({...r,tag:'MSME '+r.msmeDays+' days'})),...p.overdue.filter(r=>!r.msmeLate).map(r=>({...r,tag:'Overdue since '+dmy(r.due)})),...p.soon.map(r=>({...r,tag:'Due '+dmy(r.due)}))];
  return h('div',{className:'card',style:{marginBottom:16}},
    h('div',{style:{display:'flex',alignItems:'center',gap:10,marginBottom:10,flexWrap:'wrap'}},h('b',null,'💳 Payments to arrange'),
      h('span',{style:{fontSize:12,color:'var(--text3)'}},'Total '+R(sum(p.overdue)+sum(p.soon))+' (overdue + next 7 days)'),
      onNavTab&&h('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},onClick:()=>onNavTab('vendors')},'Open invoices →')),
    h('div',{style:{display:'flex',gap:10,flexWrap:'wrap'}},box('Overdue',p.overdue,'rgba(224,82,82,0.45)'),box('Due in the next 7 days',p.soon,'rgba(240,160,40,0.45)'),box('MSME invoices past 45 days',p.msme,'rgba(224,82,82,0.6)')),
    p.msme.length>0&&h('div',{style:{fontSize:11.5,color:'var(--red)',marginTop:8}},'⚠ MSME suppliers must be paid within 45 days (MSMED Act; unpaid amounts are not allowed as expense under section 43B(h) until paid).'),
    h('button',{className:'btn btn-ghost btn-sm',style:{marginTop:8},onClick:()=>setOpen(o=>!o)},open?'▲ Hide invoices':'▼ Show invoices ('+list.length+')'),
    open&&h('div',{style:{overflowX:'auto',marginTop:6}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
      h('tbody',null,list.slice(0,40).map((r,k)=>h('tr',{key:k,style:{borderBottom:'1px solid var(--border)'}},
        h('td',{style:{padding:'5px 6px'}},r.v.name||r.i.vendorId),h('td',{style:{padding:'5px 6px',fontFamily:'monospace',fontSize:11}},r.i.invoiceNo),
        h('td',{style:{padding:'5px 6px',color:r.msmeLate||r.overdue?'var(--red)':'var(--orange)'}},r.tag),h('td',{style:{padding:'5px 6px',textAlign:'right',fontWeight:600}},R(r.bal))))))));
}

// ═════════ #8 / #9 Tally month report ═════════
function tallyInvSnap(inv){return{no:inv.invoiceNo||'',date:inv.bookingDate||inv.invoiceDate||'',amount:Number(inv.amount)||0,ledger:inv.category||'',vendor:inv.vendorId||'',gst:(Number(inv.igst)||0)+(Number(inv.cgst)||0)+(Number(inv.sgst)||0)};}
function tallyBankSnap(r){return{date:r.transactionDate||'',amount:(Number(r.debit)||0)-(Number(r.credit)||0),desc:String(r.description||'').slice(0,60),nature:r.nature||'',vendor:r.vendorOverride||''};}
const TSNAP_LABEL={no:'Invoice No',date:'Date',amount:'Amount',ledger:'Ledger',vendor:'Vendor',gst:'GST',desc:'Description',nature:'Nature'};
function tallySnapDiff(a,b){if(!a)return null;const out=[];Object.keys(b).forEach(k=>{if(String(a[k])!==String(b[k]))out.push((TSNAP_LABEL[k]||k)+': '+(a[k]===''?'—':a[k])+' → '+(b[k]===''?'—':b[k]));});return out;}
function TallyMonthReport({sid,onSend,onCatchup}){
  const h=React.createElement;const [open,setOpen]=useState(false);const [det,setDet]=useState(null);
  const data=useMemo(()=>{const p=loadTallyPushed(sid);const by={};const add=(ym,k,kind,label,diff)=>{const o=by[ym]=by[ym]||{ym,inv:{sent:0,new:0,changed:0},bank:{sent:0,new:0,changed:0},changes:[]};o[kind][k]++;if(k==='changed')o.changes.push({label,diff});};
    loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice').forEach(i=>{const ym=(tallyIsoOf(i.bookingDate||i.invoiceDate)||'').slice(0,7);if(!ym)return;const e=p.inv[i.id];
      add(ym,e?(e.sig===tallyInvSig(i)?'sent':'changed'):'new','inv','Invoice '+(i.invoiceNo||i.id),e&&e.sig!==tallyInvSig(i)?(e.snap?tallySnapDiff(e.snap,tallyInvSnap(i)):null):null);});
    loadBankStatementRows(sid).filter(r=>r.debit||r.credit).forEach(r=>{const ym=(tallyIsoOf(r.transactionDate)||'').slice(0,7);if(!ym)return;const e=p.bank[r.id];
      add(ym,e?(e.sig===tallyBankSig(r)?'sent':'changed'):'new','bank','Bank '+r.transactionDate+' '+String(r.description||'').slice(0,30),e&&e.sig!==tallyBankSig(r)?(e.snap?tallySnapDiff(e.snap,tallyBankSnap(r)):null):null);});
    return Object.values(by).sort((a,b)=>b.ym.localeCompare(a.ym)).slice(0,12);},[sid,open]);
  const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];const lbl=ym=>M[Number(ym.slice(5))-1]+' '+ym.slice(0,4);
  const cell=(o,c)=>h('span',null,h('b',{style:{color:'var(--green)'}},o.sent),' / ',h('b',{style:{color:o.new?'var(--orange)':'var(--text3)'}},o.new),o.changed?h('span',{style:{color:'var(--red)',fontWeight:700}},' / ⚠'+o.changed):null);
  const soft=accSoftOf(sid);
  return h('div',{className:'card',style:{marginBottom:14}},
    h('div',{style:{display:'flex',alignItems:'center',gap:10,cursor:'pointer'},onClick:()=>setOpen(o=>!o)},h('b',null,'📅 Sent to '+soft+' — by month'),
      h('span',{style:{fontSize:12,color:'var(--text3)'}},'sent / not sent / ⚠ changed after sending'),h('span',{style:{marginLeft:'auto',fontSize:12,color:'var(--text3)'}},open?'▲ Hide':'▼ Show')),
    open&&h('div',{style:{marginTop:10,overflowX:'auto'}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
      h('thead',null,h('tr',null,['Month','Bills','Bank lines','',''].map((t,i)=>h('th',{key:i,style:{textAlign:'left',padding:'6px',borderBottom:'1px solid var(--border)',color:'var(--text3)',fontSize:11.5}},t)))),
      h('tbody',null,data.map(o=>h(React.Fragment,{key:o.ym},
        h('tr',{style:{borderBottom:'1px solid var(--border)'}},h('td',{style:{padding:'6px',fontWeight:600}},lbl(o.ym)),h('td',{style:{padding:'6px'}},cell(o.inv)),h('td',{style:{padding:'6px'}},cell(o.bank)),
          h('td',{style:{padding:'6px'}},(o.inv.new+o.bank.new)>0&&onSend?h('span',{style:{display:'inline-flex',gap:6}},onCatchup&&h('button',{className:'btn btn-primary btn-sm',title:'Send all of this month in batches of 50, stopping at the first error',onClick:()=>onCatchup(o.ym)},'📤 Send the '+(o.inv.new+o.bank.new)+' not sent'),h('button',{className:'btn btn-ghost btn-sm',title:'Open this month on the Vouchers tab to pick entries',onClick:()=>onSend(o.ym)},'Review →')):h('span',{style:{color:'var(--green)',fontSize:12}},'✓ all sent')),
          h('td',{style:{padding:'6px'}},o.changes.length>0&&h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setDet(det===o.ym?null:o.ym)},(det===o.ym?'▲':'▼')+' What changed ('+o.changes.length+')'))),
        det===o.ym&&h('tr',null,h('td',{colSpan:5,style:{padding:'4px 6px 10px',background:'rgba(224,82,82,0.05)'}},
          h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:4}},'Edited in SalonOS after they were sent — make the same change in '+soft+', then Tally Export → Vouchers → Mark as already in Tally to clear it.'),
          o.changes.map((c,k)=>h('div',{key:k,style:{fontSize:12,padding:'2px 0'}},h('b',null,c.label),': ',c.diff&&c.diff.length?c.diff.join(' · '):h('span',{style:{color:'var(--text3)'}},'details not recorded (sent before change-tracking was added)')))))))))));
}

// ═════════ #10 Month-End Close steps ═════════
(function mcExtend(){if(typeof monthCloseStepsFor!=='function'||window.__mcExt)return;window.__mcExt=true;const base=monthCloseStepsFor;
  window.monthCloseStepsFor=monthCloseStepsFor=function(sid,year,month){const steps=base(sid,year,month);const at=Math.max(0,steps.findIndex(s=>s.key==='pnl'));const add=[];
    try{const a=pewAnalyse(sid,year,month);const miss=a.missing.filter(x=>!x.ok);add.push({key:'expense-check',label:'Expense check — nothing missing',tab:'outlet-pnl',done:miss.length===0,detail:miss.length?miss.length+' likely missing: '+miss.slice(0,3).map(x=>x.name).join(', '):(a.moves.length?a.moves.length+' big change(s) to look at':'')});}catch(e){}
    try{const p=loadTallyPushed(sid);const ym=year+'-'+String(month+1).padStart(2,'0');const inM=d=>(tallyIsoOf(d)||'').slice(0,7)===ym;
      const bills=loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice'&&inM(i.bookingDate||i.invoiceDate));const bank=loadBankStatementRows(sid).filter(r=>(r.debit||r.credit)&&inM(r.transactionDate));
      const left=bills.filter(i=>!p.inv[i.id]).length+bank.filter(r=>!p.bank[r.id]).length;
      add.push({key:'tally',label:'Invoices and bank lines sent to '+accSoftOf(sid),tab:'tally-export',done:(bills.length+bank.length)>0&&left===0,detail:(bills.length+bank.length)?left?left+' of '+(bills.length+bank.length)+' not sent yet':'All '+(bills.length+bank.length)+' sent':'Nothing to send'});}catch(e){}
    steps.splice(at,0,...add);return steps;};})();

// ═════════ #12 Budgets ═════════
function pnlBudgets(sid){try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_pnl_budget',sid))||'{}');return v&&typeof v==='object'?v:{};}catch(e){return{};}}
function pnlBudgetSet(sid,line,amt){const b=pnlBudgets(sid);if(Number(amt)>0)b[line]=Math.round(Number(amt));else delete b[line];safeLocalSet(outletKey('salonos_pnl_budget',sid),JSON.stringify(b));
  try{logAuditEvent(sid,{entity:'P&L',entityId:'budget',action:'Budget set',summary:line+' → '+(Number(amt)>0?'₹'+Math.round(amt):'removed')});}catch(e){}}
function PnlBudgetBox({sid,year,month}){
  const h=React.createElement;const [open,setOpen]=useState(false);const [,t]=useState(0);const b=pnlBudgets(sid);
  let lines=[];try{lines=operatingExpensesFor(sid,year,month).lines;}catch(e){}
  const set=Object.keys(b).length;const over=lines.filter(l=>b[l.name]&&l.amt>b[l.name]);const R=n=>'₹'+Math.round(n).toLocaleString('en-IN');
  return h('div',{style:{marginTop:12,borderTop:'1px dashed var(--border)',paddingTop:10}},
    h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}},h('b',{style:{fontSize:12.5}},'🎯 Budget vs actual'),
      set?(over.length?h('span',{className:'badge badge-red'},over.length+' over budget'):h('span',{className:'badge badge-green'},'✓ within budget')):h('span',{style:{fontSize:11.5,color:'var(--text3)'}},'no budgets set yet'),
      h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(o=>!o)},open?'▲ Hide':(set?'▼ Show / edit':'＋ Set monthly budgets'))),
    open&&h('div',{style:{overflowX:'auto',marginTop:6}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
      h('thead',null,h('tr',null,['Expense','Monthly budget','This month','Difference'].map((x,i)=>h('th',{key:i,style:{textAlign:'left',padding:'5px 6px',color:'var(--text3)',fontSize:11.5,borderBottom:'1px solid var(--border)'}},x)))),
      h('tbody',null,lines.filter(l=>l.amt>0||b[l.name]).map(l=>{const bud=b[l.name]||0;const d=l.amt-bud;return h('tr',{key:l.name,style:{borderBottom:'1px solid var(--border)'}},
        h('td',{style:{padding:'4px 6px'}},l.name),
        h('td',{style:{padding:'4px 6px'}},h('input',{type:'number',className:'form-control',style:{width:120,padding:'4px 8px',fontSize:12},defaultValue:bud||'',placeholder:'—',onBlur:e=>{if(Number(e.target.value||0)!==bud){pnlBudgetSet(sid,l.name,e.target.value);t(x=>x+1);}}})),
        h('td',{style:{padding:'4px 6px'}},R(l.amt)),
        h('td',{style:{padding:'4px 6px',fontWeight:600,color:!bud?'var(--text3)':d>0?'var(--red)':'var(--green)'}},bud?(d>0?'▲ over by '+R(d)+' ('+Math.round(d/bud*100)+'%)':'▼ '+R(-d)+' under'):'—'));})))));
}

// ═════════ #13 Grids remember their filter boxes ═════════
function gridMemKey(id){const n=window.__salonosNav;return'sos_gridf_'+(n&&n.salonTab||'')+'_'+id;}
function gridMemGet(id){try{const v=JSON.parse(localStorage.getItem(gridMemKey(id))||'{}');return v&&typeof v==='object'?v:{};}catch(e){return{};}}
function gridMemSet(id,v){try{const clean={};Object.keys(v||{}).forEach(k=>{if(String(v[k]||'').trim())clean[k]=v[k];});if(Object.keys(clean).length)localStorage.setItem(gridMemKey(id),JSON.stringify(clean));else localStorage.removeItem(gridMemKey(id));}catch(e){}}

// ═════════ #15 Ctrl+K finds bills, bank lines and vendors ═════════
function appDataSearch(q){
  const sid=fxSid();const s=String(q||'').trim().toLowerCase();if(sid==null||s.length<3)return[];const out=[];const nav=window.__salonosNav;
  const go=(tab,key,val)=>()=>{try{sessionStorage.setItem(key,val);}catch(e){}nav.setSalonTab(tab);};
  try{const V=loadVendors(sid)||[];const vName=id=>(V.find(v=>v.id===id)||{}).name||id;
    loadVendorInvoices(sid).forEach(i=>{const txt=(i.invoiceNo+' '+vName(i.vendorId)+' '+i.amount+' '+(i.desc||'')).toLowerCase();if(txt.includes(s)&&out.length<12)
      out.push({label:'🧾 '+i.invoiceNo+' — '+vName(i.vendorId)+' · ₹'+Math.round(i.amount).toLocaleString('en-IN')+' · '+(i.invoiceDate||''),group:'Bills',run:go('vendors','sos_jump_inv',i.invoiceNo||'')});});
    V.forEach(v=>{if((v.name+' '+(v.gst||'')+' '+(v.phone||'')).toLowerCase().includes(s)&&out.length<18)out.push({label:'🏷 '+v.name+(v.gst?' · '+v.gst:''),group:'Vendors',run:go('vendors','sos_jump_inv',v.name)});});
    loadBankStatementRows(sid).forEach(r=>{const txt=(r.description+' '+(r.refNo||'')+' '+(r.debit||r.credit)+' '+r.transactionDate).toLowerCase();if(txt.includes(s)&&out.length<26)
      out.push({label:'🏦 '+r.transactionDate+' · '+String(r.description||'').slice(0,50)+' · ₹'+Math.round(r.debit||r.credit).toLocaleString('en-IN'),group:'Bank lines',run:go('bank-statement','sos_jump_bank',r.refNo||String(r.description||'').slice(0,30))});});
  }catch(e){}
  return out;
}

// ═════════ #4 Bulk: suggest a bank line for every unpaid bill ═════════
function bulkBankPlan(sid,invoices,needsApproval){
  const vendors=loadVendors(sid)||[];const rows=loadBankStatementRows(sid);
  const free=rows.filter(r=>Number(r.debit)>0&&!r.linkedInvoice&&!(r.linkedInvoices&&r.linkedInvoices.length));
  const bills=invoices.filter(i=>i.docNature!=='Performa Invoice'&&i.docNature!=='Credit Note'&&i.docNature!=='Debit Note'&&dueBalanceOf(i)>0.5&&!(needsApproval&&needsApproval(i)));
  const opts=[];
  bills.forEach(i=>{const bal=dueBalanceOf(i);const d0=tallyIsoOf(i.invoiceDate)||'';const v=vendors.find(x=>x.id===i.vendorId);
    free.forEach(r=>{if(Math.abs(Number(r.debit)-bal)>=1)return;const d=tallyIsoOf(r.transactionDate)||'';if(d0&&d&&d<d0)return;
      const days=d0&&d?Math.round((new Date(d)-new Date(d0))/86400000):0;if(days>150)return;
      const named=!!(v&&typeof findVendorMatch==='function'&&findVendorMatch(r.description,[v]));opts.push({i,r,v,named,days,score:(named?1000:0)-days});});});
  opts.sort((a,b)=>b.score-a.score);const usedB=new Set(),usedR=new Set(),out=[];
  opts.forEach(o=>{if(usedB.has(o.i.id)||usedR.has(o.r.id))return;usedB.add(o.i.id);usedR.add(o.r.id);out.push(o);});
  return out;
}
function BulkBankMatch({sid,invoices,setInvoices,needsApproval,isLocked,invoiceKeyFor,onBankChange}){
  const h=React.createElement;const [open,setOpen]=useState(false);const [pick,setPick]=useState(null);
  const plan=useMemo(()=>{try{return bulkBankPlan(sid,invoices,needsApproval);}catch(e){return[];}},[sid,invoices,open]);
  useEffect(()=>{setPick(new Set(plan.filter(o=>o.named).map(o=>o.i.id)));},[plan]);
  if(!plan.length)return null;const R=n=>'₹'+Math.round(n).toLocaleString('en-IN');const sel=pick||new Set();
  const accept=()=>{const go=plan.filter(o=>sel.has(o.i.id));if(!go.length)return;
    const locked=go.filter(o=>isLocked&&isLocked(tallyIsoOf(o.r.transactionDate)));if(locked.length){window.alert(locked.length+' payment date(s) fall in a locked month: '+locked.slice(0,4).map(o=>o.i.invoiceNo).join(', ')+'. Untick them, or unlock the month first.');return;}
    if(!window.confirm('Record '+go.length+' payment(s) from the bank statement and map each bank line to its invoice?\n\n'+go.slice(0,10).map(o=>'• '+(o.v?o.v.name:o.i.vendorId)+' '+o.i.invoiceNo+' ← '+o.r.transactionDate+' '+R(o.r.debit)).join('\n')+(go.length>10?'\n• …':'')))return;
    const snapInv=invoices,snapBank=loadBankStatementRows(sid);
    setInvoices(prev=>prev.map(inv=>{const o=go.find(x=>x.i.id===inv.id);if(!o)return inv;const ps=inv.payments||[];
      return{...inv,payments:[...ps,{id:nextPrefixedId(ps,'PMT-',3),paidAmount:Number(o.r.debit),paidDate:tallyIsoOf(o.r.transactionDate),mode:'Bank Transfer',ref:o.r.refNo||'',note:'Mapped from bank statement (bulk)',linkId:'bank-'+o.r.id}]};}));
    const fresh=loadBankStatementRows(sid);const map={};go.forEach(o=>{map[String(o.r.id)]=invoiceKeyFor(o.i);});
    const upd=fresh.map(r=>map[String(r.id)]?{...r,linkedInvoice:map[String(r.id)]}:r);saveBankStatementRows(upd,sid);onBankChange&&onBankChange(upd);
    try{logAuditEvent(sid,{entity:'Vendor Payment',entityId:'bulk-bank',action:'Mapped from bank statement',summary:go.length+' invoice(s): '+go.slice(0,10).map(o=>o.i.invoiceNo).join(', ')});}catch(e){}
    setOpen(false);if(_addToast)_addToast(go.length+' payment(s) recorded and mapped to the bank statement.','success',4000);
    if(typeof otOfferUndo==='function'){const ii=new Set(go.map(o=>o.i.id)),bb=new Set(go.map(o=>String(o.r.id)));const u1=otUndoInvoices(snapInv,ii,setInvoices),u2=otUndoBank(sid,snapBank,bb,onBankChange);otOfferUndo(go.length+' bank payment(s) mapped',()=>{u1();u2();},sid);}};
  return h('div',{style:{marginBottom:12}},
    h('button',{className:'btn btn-ghost btn-sm',style:{border:'1px solid rgba(74,158,255,0.45)',color:'var(--blue)',fontWeight:600},onClick:()=>setOpen(o=>!o)},'🔗 '+plan.length+' unpaid invoice'+(plan.length===1?'':'s')+' match a bank payment '+(open?'▲':'▼')),
    open&&h('div',{className:'card',style:{marginTop:8,padding:12}},
      h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:8}},'Same amount as the balance, paid on or after the invoice date. Ticked = the bank line also names the vendor. Tick the right ones and press Record.'),
      h('div',{style:{maxHeight:320,overflowY:'auto'}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
        h('tbody',null,plan.map(o=>h('tr',{key:o.i.id,style:{borderBottom:'1px solid var(--border)'}},
          h('td',{style:{padding:'5px'}},h('input',{type:'checkbox',checked:sel.has(o.i.id),onChange:()=>setPick(p=>{const n=new Set(p);n.has(o.i.id)?n.delete(o.i.id):n.add(o.i.id);return n;})})),
          h('td',{style:{padding:'5px'}},h('b',null,o.v?o.v.name:o.i.vendorId),h('div',{style:{fontSize:11,color:'var(--text3)'}},o.i.invoiceNo+' · '+(o.i.invoiceDate||'')+' · balance '+R(dueBalanceOf(o.i)))),
          h('td',{style:{padding:'5px'}},'←'),
          h('td',{style:{padding:'5px'}},h('div',null,o.r.transactionDate+' · '+R(o.r.debit)),h('div',{style:{fontSize:11,color:'var(--text3)',maxWidth:340,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},title:o.r.description},o.r.description)),
          h('td',{style:{padding:'5px'}},o.named?h('span',{className:'badge badge-green'},'name + amount'):h('span',{className:'badge badge-amber'},'amount only'))))))),
      h('div',{style:{display:'flex',gap:8,marginTop:10}},h('button',{className:'btn btn-primary btn-sm',disabled:!sel.size,onClick:accept},'Record '+sel.size+' payment(s)'),h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(false)},'Close'))));
}
