// ── Owner tools (test build) ──
// #1 Tally catch-up · #2 bank-charge day drill-down · #3 bulk bill attach · #4 cash book check ·
// #5 vendor rate watch · #6 TDS check · #7 GSTR-2B month status · #8 owner report · #9 outlet
// comparison · #10 30-day cash card · #11 bill change history · #13 last-bill suggestion · #14 offline banner
const OT_M=['January','February','March','April','May','June','July','August','September','October','November','December'];
const otR=n=>'₹'+Math.round(Math.abs(Number(n)||0)).toLocaleString('en-IN');
const otYm=(y,m)=>y+'-'+String(m+1).padStart(2,'0');

// ═════════ #1 Tally catch-up: send a month in batches of 50, stop at the first error ═════════
function TallyCatchup({sid,ym,conn,onClose,onDone}){
  const h=React.createElement;const [st,setSt]=useState({phase:'ready',sent:0,err:'',left:0});
  const p=loadTallyPushed(sid);const inM=d=>(tallyIsoOf(d)||'').slice(0,7)===ym;
  const bills=loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice'&&inM(i.bookingDate||i.invoiceDate)&&!p.inv[i.id]);
  const bank=loadBankStatementRows(sid).filter(r=>(r.debit||r.credit)&&inM(r.transactionDate)&&!p.bank[r.id]&&!(typeof bankTallyHeld==='function'&&bankTallyHeld(sid,r)));
  const map=loadTallyLedgerMap(sid);const gap=typeof mbTallyGap==='function'?mbTallyGap(sid,map,bank):[];
  const problems=[];if(!map.bankLedger&&bank.length)problems.push('The Bank ledger name is not set (Ledgers tab).');if(gap.length)problems.push('No Tally ledger yet for: '+gap.slice(0,6).join(', ')+(gap.length>6?' …':'')+' (Ledgers tab).');
  
  const label=OT_M[Number(ym.slice(5))-1]+' '+ym.slice(0,4);const soft=accSoftOf(sid);
  const run=async()=>{setSt({phase:'sending',sent:0,err:'',left:bills.length+bank.length});
    const items=[...bills.map(i=>({k:'inv',id:i.id})),...bank.map(r=>({k:'bank',id:r.id}))];let sent=0;
    for(let i=0;i<items.length;i+=50){const chunk=items.slice(i,i+50);const only={inv:new Set(chunk.filter(x=>x.k==='inv').map(x=>x.id)),bank:new Set(chunk.filter(x=>x.k==='bank').map(x=>x.id))};
      try{const res=await tallySyncVouchers(sid,conn,{company:conn.company,only});sent+=res.sent;
        if(res.failed.length){const e0=res.failed[0];setSt({phase:'stopped',sent,err:typeof e0==='string'?e0:(e0&&(e0.error||e0.msg||e0.message))||JSON.stringify(e0),left:items.length-sent});try{addTallyLog(sid,{action:'Catch-up '+label,sent,errors:res.failed.length,detail:res.failed.slice(0,5)});}catch(e){}return;}
        setSt(s=>({...s,sent,left:items.length-sent}));}
      catch(e){setSt({phase:'stopped',sent,err:e.message||String(e),left:items.length-sent});return;}}
    try{addTallyLog(sid,{action:'Catch-up '+label,sent,errors:0});}catch(e){}setSt({phase:'done',sent,err:'',left:0});onDone&&onDone();};
  const fx=st.err&&typeof fixHintFor==='function'?fixHintFor(st.err):null;
  return h('div',{className:'modal-overlay',onClick:()=>st.phase!=='sending'&&onClose()},h('div',{className:'modal',style:{width:560},onClick:e=>e.stopPropagation()},
    h('div',{className:'modal-title'},'📤 Send '+label+' to '+soft),
    h('div',{style:{display:'flex',gap:10,marginBottom:12}},
      [['Bills',bills.length],['Bank lines',bank.length]].map(([t,n])=>h('div',{key:t,style:{flex:1,padding:10,borderRadius:10,background:'var(--bg3)'}},h('div',{style:{fontSize:11.5,color:'var(--text3)'}},t+' not sent'),h('div',{style:{fontSize:20,fontWeight:700}},n)))),
    problems.length>0&&st.phase==='ready'&&h('div',{style:{padding:'8px 10px',borderRadius:8,background:'rgba(224,82,82,0.07)',border:'1px solid rgba(224,82,82,0.35)',fontSize:12.5,marginBottom:10}},
      h('b',null,'Fix first:'),problems.map((x,i)=>h('div',{key:i},'• '+x))),
    st.phase==='ready'&&h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:10}},'Keep '+soft+' open with the company loaded and the connector running. Entries go in batches of 50; each one is marked as sent the moment '+soft+' accepts it, so a stop half-way never sends anything twice.'),
    st.phase!=='ready'&&h('div',{style:{marginBottom:10}},
      h('div',{style:{height:8,borderRadius:4,background:'var(--bg3)',overflow:'hidden'}},h('div',{style:{height:'100%',width:Math.round(st.sent/Math.max(1,st.sent+st.left)*100)+'%',background:'var(--green)'}})),
      h('div',{style:{fontSize:12.5,marginTop:6}},st.phase==='sending'?'Sending… '+st.sent+' sent, '+st.left+' to go':st.phase==='done'?'✓ Done — '+st.sent+' sent to '+soft+'.':'Stopped after '+st.sent+' sent — '+st.left+' left.')),
    st.err&&h('div',{style:{padding:'8px 10px',borderRadius:8,background:'rgba(224,82,82,0.07)',fontSize:12.5,marginBottom:10}},h('b',null,soft+' said: '),st.err,fx&&h('div',{style:{marginTop:4}},'💡 How to fix: '+fx.hint)),
    h('div',{className:'modal-actions'},
      h('button',{className:'btn btn-ghost',disabled:st.phase==='sending',onClick:onClose},st.phase==='done'?'Close':'Cancel'),
      st.phase!=='done'&&h('button',{className:'btn btn-primary',disabled:st.phase==='sending'||problems.length>0||!(bills.length+bank.length),onClick:run},st.phase==='stopped'?'Try the rest again':'Send '+(bills.length+bank.length)+' entries'))));
}

// ═════════ #2 Bank charges by day ═════════
function bankChargeDays(sid,year,month){
  const rows=collectionRowsForMonth(sid,year,month);if(!rows.length)return[];
  let inc={wallet:true,district:true,luzo:true,online:true};try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_cs_card_include_cols',sid)));if(v&&typeof v==='object')inc=v;}catch(e){}
  const by={};rows.forEach(r=>{const d=by[r.invoiceDate]=by[r.invoiceDate]||{card:0,upi:0};d.card+=(Number(r.card)||0)+['wallet','district','luzo','online'].reduce((t,k)=>t+(inc[k]?(Number(r[k])||0):0),0);d.upi+=Number(r.upi)||0;});
  const bank=loadBankSettlementsByDate(sid);
  return Object.keys(by).map(dmy=>{const c=by[dmy],b=bank[dmy]||{card:0,upi:0};const coll=c.card+c.upi,got=(b.card||0)+(b.upi||0);const diff=coll-got;
    return{dmy,iso:tallyIsoOf(dmy),coll,got,diff,pct:coll?Math.round(diff/coll*100):0,missing:coll>0&&got===0};}).sort((a,b)=>String(a.iso).localeCompare(String(b.iso)));
}
function BankChargeDays({sid,year,month}){
  const h=React.createElement;const [open,setOpen]=useState(false);const days=useMemo(()=>{try{return bankChargeDays(sid,year,month);}catch(e){return[];}},[sid,year,month]);
  if(!days.length)return null;const miss=days.filter(d=>d.missing);const odd=days.filter(d=>!d.missing&&Math.abs(d.pct)>=10&&Math.abs(d.diff)>=500);
  return h('div',{style:{marginTop:6}},
    h('div',{style:{fontSize:12.5}},miss.length?'Likely cause: '+miss.length+' day'+(miss.length===1?'':'s')+' have card / UPI sales but no bank settlement found ('+otR(miss.reduce((t,d)=>t+d.diff,0))+'). Usually the bank statement for those days isn’t uploaded, or the settlement lines aren’t mapped as Card / UPI Settlement.':odd.length?odd.length+' day(s) where the bank received 10%+ less than card / UPI sales.':'Day by day, settlements look normal.'),
    h('button',{className:'btn btn-ghost btn-sm',style:{marginTop:4},onClick:()=>setOpen(o=>!o)},open?'▲ Hide days':'▼ Show day by day'),
    open&&h('div',{style:{maxHeight:260,overflowY:'auto',marginTop:4}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12}},
      h('thead',null,h('tr',null,['Date','Card + UPI sales','Reached bank','Short by',''].map((t,i)=>h('th',{key:i,style:{textAlign:'left',padding:'4px 6px',color:'var(--text3)',borderBottom:'1px solid var(--border)'}},t)))),
      h('tbody',null,days.map(d=>h('tr',{key:d.dmy,style:{background:d.missing?'rgba(224,82,82,0.07)':Math.abs(d.pct)>=10?'rgba(240,160,40,0.07)':undefined}},
        h('td',{style:{padding:'3px 6px'}},d.dmy),h('td',{style:{padding:'3px 6px'}},otR(d.coll)),h('td',{style:{padding:'3px 6px'}},otR(d.got)),
        h('td',{style:{padding:'3px 6px',fontWeight:600,color:d.diff>0?'var(--red)':'var(--green)'}},(d.diff<0?'−':'')+otR(d.diff)+(d.coll?' ('+d.pct+'%)':'')),
        h('td',{style:{padding:'3px 6px',fontSize:11,color:'var(--red)'}},d.missing?'no settlement found':'')))))));
}

// ═════════ #3 Attach bills in bulk ═════════
const otNormNo=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^0+/,'');
function BulkAttach({sid,invoices,setInvoices}){
  const h=React.createElement;const [items,setItems]=useState(null);const [busy,setBusy]=useState('');
  const need=invoices.filter(i=>!i.attachment&&i.docNature!=='Performa Invoice');
  const vendors=loadVendors(sid)||[];const vName=id=>(vendors.find(v=>v.id===id)||{}).name||id;
  const read=async files=>{const out=[];for(const f of files){setBusy('Reading '+f.name+' ('+(out.length+1)+' of '+files.length+')');let p={};
      try{const ext=(f.name.split('.').pop()||'').toLowerCase();let text=ext==='pdf'?await pdfToText(f,()=>{}):'';if(ext!=='pdf'||text.replace(/\s/g,'').length<40)text=await imgToText(f,()=>{});p=parseInvoice(text,vendors)||{};}catch(e){}
      const no=otNormNo(p.invoiceNo);const fileNo=otNormNo(f.name.replace(/\.[^.]+$/,''));
      let m=need.find(i=>no&&otNormNo(i.invoiceNo)===no)||need.find(i=>fileNo&&fileNo.length>=3&&fileNo.includes(otNormNo(i.invoiceNo))&&otNormNo(i.invoiceNo).length>=3)
        ||need.find(i=>p.vendorId&&i.vendorId===p.vendorId&&p.amount&&Math.abs(Number(i.amount)-Number(p.amount))<2);
      out.push({f,read:p,pick:m?m.id:'',how:m?(no&&otNormNo(m.invoiceNo)===no?'invoice no.':p.amount&&Math.abs(Number(m.amount)-Number(p.amount))<2?'vendor + amount':'file name'):''});}
    setBusy('');setItems(out);};
  const save=()=>{const go=(items||[]).filter(x=>x.pick);if(!go.length)return;setBusy('Attaching…');let done=0,fail=[];const recs={};
    go.forEach(x=>readFileAsAttachment(x.f,rec=>{recs[x.pick]=rec;done++;fin();},err=>{fail.push(x.f.name+(err==='size'?' (over 4MB)':''));done++;fin();}));
    function fin(){if(done<go.length)return;setInvoices(prev=>prev.map(i=>recs[i.id]?{...i,attachment:recs[i.id]}:i));
      try{logAuditEvent(sid,{entity:'Vendor Invoice',entityId:'bulk-attach',action:'Invoices attached',summary:Object.keys(recs).length+' invoice copy(ies) attached'});}catch(e){}
      setBusy('');setItems(null);window.alert(Object.keys(recs).length+' invoice copy(ies) attached.'+(fail.length?'\n\nNot attached: '+fail.join(', ')+'. Attach a smaller copy (max 4MB).':''));}};
  if(!need.length)return null;
  return h(React.Fragment,null,
    h('label',{className:'btn btn-ghost btn-sm',style:{cursor:'pointer'},title:'Pick many invoice photos / PDFs — each is read and matched to its invoice'},'📎 Attach invoices in bulk ('+need.length+' without copy)',
      h('input',{type:'file',multiple:true,accept:'image/*,.pdf',style:{display:'none'},onChange:e=>{const fs=[...(e.target.files||[])];e.target.value='';if(fs.length)read(fs);}})),
    (items||busy)&&h('div',{className:'modal-overlay',onClick:()=>!busy&&setItems(null)},h('div',{className:'modal',style:{width:760,maxWidth:'96vw'},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'📎 Attach invoice copies'),
      busy?h('div',{style:{padding:20,fontSize:13}},'⏳ '+busy):h('div',null,
        h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:8}},'Each file was read in your browser and matched by invoice number, vendor + amount, or file name. Check each match and change it if needed.'),
        h('div',{style:{maxHeight:'55vh',overflowY:'auto'}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},h('tbody',null,items.map((x,k)=>h('tr',{key:k,style:{borderBottom:'1px solid var(--border)'}},
          h('td',{style:{padding:6,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},title:x.f.name},'📄 '+x.f.name,h('div',{style:{fontSize:11,color:'var(--text3)'}},[x.read.invoiceNo&&'No. '+x.read.invoiceNo,x.read.amount&&otR(x.read.amount)].filter(Boolean).join(' · ')||'could not read details')),
          h('td',{style:{padding:6}},h('select',{className:'form-control',style:{fontSize:12,padding:'4px 6px'},value:x.pick,onChange:e=>{const v=e.target.value;setItems(a=>a.map((y,j)=>j===k?{...y,pick:v}:y));}},
            h('option',{value:''},'— don’t attach —'),need.map(i=>h('option',{key:i.id,value:i.id},vName(i.vendorId)+' · '+i.invoiceNo+' · '+otR(i.amount)+' · '+(i.invoiceDate||''))))),
          h('td',{style:{padding:6,fontSize:11,color:x.how?'var(--green)':'var(--orange)'}},x.how?'matched by '+x.how:'pick the invoice'))))))),
      !busy&&h('div',{className:'modal-actions'},h('button',{className:'btn btn-ghost',onClick:()=>setItems(null)},'Cancel'),h('button',{className:'btn btn-primary',disabled:!items.some(x=>x.pick),onClick:save},'Attach '+items.filter(x=>x.pick).length)))));
}

// ═════════ #4 Cash book check ═════════
function cashBookDays(sid,days){
  let coll={},exp={};try{coll=JSON.parse(cachedLocalGet(outletKey('salonos_daily_sales_collection_data',sid))||'{}');}catch(e){}try{exp=JSON.parse(cachedLocalGet(outletKey('salonos_daily_sales_data',sid))||'{}');}catch(e){}
  const dep=EXPENSE_ROWS.findIndex(r=>/Bank Deposit/i.test(r.name));const list=[];const t=new Date();
  for(let k=days;k>=1;k--){const d=new Date(t);d.setDate(t.getDate()-k);const iso=d.toISOString().slice(0,10);const cash=Number((coll[iso]||{})[0])||0;const e=exp[iso]||{};
    let spent=0,deposit=0;Object.keys(e).forEach(i=>{const v=Number(e[i])||0;if(Number(i)===dep)deposit+=v;else spent+=v;});if(!cash&&!spent&&!deposit)continue;list.push({iso,cash,spent,deposit});}
  let run=0;list.forEach(x=>{run+=x.cash-x.spent-x.deposit;x.bal=run;});return list;
}
function CashBookCheck({sid}){
  const h=React.createElement;const [open,setOpen]=useState(false);const L=useMemo(()=>{try{return cashBookDays(sid,60);}catch(e){return[];}},[sid]);if(!L.length)return null;
  const neg=L.filter(x=>x.bal<-1);const last=L[L.length-1];
  return h('div',{className:'card',style:{marginBottom:14}},
    h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}},h('b',null,'💵 Cash book check — last 60 days'),
      neg.length?h('span',{className:'badge badge-red'},neg.length+' day(s) with more cash out than in'):h('span',{className:'badge badge-green'},'✓ cash never went below zero'),
      h('span',{style:{fontSize:12,color:'var(--text3)'}},'Cash that should be in hand now: '+otR(last.bal)),
      h('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},onClick:()=>setOpen(o=>!o)},open?'▲ Hide':'▼ Show days')),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:4}},'Cash sales − cash expenses − bank deposits, day after day (from Daily Sales & Exp). It can’t go below zero: a negative day means a cash sale is missing or an expense / deposit is entered twice. Count the cash in the drawer and compare with “should be in hand”.'),
    open&&h('div',{style:{maxHeight:300,overflowY:'auto',marginTop:6}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12}},
      h('thead',null,h('tr',null,['Date','Cash sales','Cash expenses','Deposited','In hand'].map((t,i)=>h('th',{key:i,style:{textAlign:'left',padding:'4px 6px',color:'var(--text3)',borderBottom:'1px solid var(--border)'}},t)))),
      h('tbody',null,L.slice().reverse().map(x=>h('tr',{key:x.iso,style:{background:x.bal<-1?'rgba(224,82,82,0.07)':undefined}},h('td',{style:{padding:'3px 6px'}},x.iso.split('-').reverse().join('/')),
        h('td',{style:{padding:'3px 6px'}},otR(x.cash)),h('td',{style:{padding:'3px 6px'}},otR(x.spent)),h('td',{style:{padding:'3px 6px'}},otR(x.deposit)),
        h('td',{style:{padding:'3px 6px',fontWeight:600,color:x.bal<-1?'var(--red)':undefined}},(x.bal<0?'−':'')+otR(x.bal))))))));
}

// ═════════ #5 Vendor rate watch (bill form) ═════════
function BillRateWatch({sid,form,invoices,editId}){
  const h=React.createElement;if(!form||!form.vendorId||form.vendorId==='__new__')return null;
  const amt=Number(form.amount)||((Number(form.taxable)||0)+(Number(form.igst)||0)+(Number(form.cgst)||0)+(Number(form.sgst)||0)+(Number(form.freight)||0)+(Number(form.roundOff)||0));if(!(amt>0))return null;
  const past=(invoices||[]).filter(i=>i.id!==editId&&String(i.vendorId)===String(form.vendorId)&&i.docNature!=='Performa Invoice'&&i.docNature!=='Credit Note'&&i.docNature!=='Debit Note'&&(!form.category||i.category===form.category)&&Number(i.amount)>0)
    .sort((a,b)=>String(tallyIsoOf(b.invoiceDate)).localeCompare(String(tallyIsoOf(a.invoiceDate)))).slice(0,6);
  if(past.length<2)return null;const s=past.map(i=>Number(i.amount)).sort((a,b)=>a-b);const med=s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2;
  const d=amt-med;const pct=Math.round(d/med*100);if(pct<10||d<500)return null;
  return h('div',{style:{background:'rgba(240,160,40,0.09)',border:'1px solid rgba(240,160,40,0.4)',borderRadius:8,padding:'7px 10px',fontSize:12.5,margin:'-4px 0 12px'}},
    '📈 This invoice ('+otR(amt)+') is '+pct+'% higher than this vendor’s usual '+otR(med)+' (last '+past.length+' invoices: '+past.map(i=>otR(i.amount)).join(', ')+'). Check the rate / quantity before saving.');
}
// #13 Same as last bill — a one-click fill of the figures
function LastBillChip({form,setForm,invoices,editId}){
  const h=React.createElement;if(!form||!form.vendorId||form.vendorId==='__new__'||editId!=null)return null;if(Number(form.taxable)||Number(form.amount))return null;
  const last=(invoices||[]).filter(i=>String(i.vendorId)===String(form.vendorId)&&i.docNature!=='Performa Invoice'&&Number(i.amount)>0).sort((a,b)=>String(tallyIsoOf(b.invoiceDate)).localeCompare(String(tallyIsoOf(a.invoiceDate))))[0];
  if(!last)return null;const f=k=>Number(last[k])||0;
  return h('div',{style:{fontSize:12,margin:'-4px 0 12px',display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}},
    h('span',{style:{color:'var(--text3)'}},'Last invoice '+(last.invoiceNo||'')+' ('+(last.invoiceDate||'')+'): taxable '+otR(f('taxable'))+(f('cgst')?' + CGST '+otR(f('cgst'))+' + SGST '+otR(f('sgst')):'')+(f('igst')?' + IGST '+otR(f('igst')):'')+' = '+otR(f('amount'))),
    h('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:()=>setForm(x=>({...x,taxable:String(f('taxable')||''),cgst:String(f('cgst')||''),sgst:String(f('sgst')||''),igst:String(f('igst')||''),freight:String(f('freight')||''),roundOff:String(f('roundOff')||'')}))},'↺ Use same amounts'));
}

// ═════════ #6 TDS check ═════════
// Thresholds (Income-tax Act, from 1 Apr 2025): 194C contractor ₹30,000 one bill or ₹1,00,000 a year;
// 194J professional ₹50,000 a year; 194I rent ₹50,000 a month; 194H commission ₹20,000 a year.
const TDS_RULES={'194C':{label:'194C Contractor',year:100000,single:30000,rate:'1% / 2%'},'194J':{label:'194J Professional',year:50000,rate:'10%'},'194I':{label:'194I Rent',month:50000,rate:'10%'},'194H':{label:'194H Commission',year:20000,rate:'2%'}};
function tdsSectionGuess(v,cat){const s=String(v.tdsSection||'').match(/194[A-Z]/i);if(s)return s[0].toUpperCase();const c=String(cat||v.cat||'');
  if(/rent/i.test(c))return'194I';if(/professional|consult|legal|audit|advis/i.test(c+' '+v.name))return'194J';if(/commission|brokerage/i.test(c))return'194H';if(/housekeep|maint|repair|drycl|laundry|security|contract|labour|transport/i.test(c))return'194C';return'';}
function tdsPlan(sid){
  const t=new Date();const fyStart=(t.getMonth()>=3?t.getFullYear():t.getFullYear()-1)+'-04-01';const vendors=loadVendors(sid)||[];
  const bills=loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice'&&(tallyIsoOf(i.bookingDate||i.invoiceDate)||'')>=fyStart);
  const out=[];vendors.forEach(v=>{const vb=bills.filter(i=>i.vendorId===v.id);if(!vb.length)return;const sec=tdsSectionGuess(v,vb[0].category);const rule=TDS_RULES[sec];if(!rule)return;
    const base=i=>Number(i.taxable)||Number(i.amount)||0;const tot=vb.reduce((s,i)=>s+base(i),0);const byM={};vb.forEach(i=>{const m=(tallyIsoOf(i.bookingDate||i.invoiceDate)||'').slice(0,7);byM[m]=(byM[m]||0)+base(i);});
    const crossed=(rule.year&&tot>rule.year)||(rule.single&&vb.some(i=>base(i)>rule.single))||(rule.month&&Object.values(byM).some(x=>x>rule.month));if(!crossed)return;
    const noTds=vb.filter(i=>!(Number(i.tdsAmt)>0));out.push({v,sec,rule,tot,n:vb.length,noTds,setOnVendor:!!v.tdsApplicable});});
  const due={};bills.forEach(i=>{const a=Number(i.tdsAmt)||0;if(!a)return;const m=(tallyIsoOf(i.bookingDate||i.invoiceDate)||'').slice(0,7);due[m]=(due[m]||0)+a;});
  return{list:out.sort((a,b)=>b.noTds.length-a.noTds.length),due,fyStart};
}
function TdsCheck({sid}){
  const h=React.createElement;let P;try{P=tdsPlan(sid);}catch(e){return null;}const months=Object.keys(P.due).sort().slice(-4);
  const bad=P.list.filter(x=>x.noTds.length);
  return h('div',{className:'card',style:{marginBottom:14}},
    h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}},h('b',null,'🧮 TDS check — this financial year'),
      bad.length?h('span',{className:'badge badge-red'},bad.length+' vendor(s) over the limit with invoices without TDS'):h('span',{className:'badge badge-green'},'✓ no gaps found')),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',margin:'4px 0 8px'}},'Section is taken from the vendor’s TDS setting, else guessed from its ledger (Rent → 194I, Professional → 194J, contract work → 194C). Limits from 1 Apr 2025: 194C ₹30,000 an invoice / ₹1,00,000 a year · 194J ₹50,000 a year · 194I ₹50,000 a month · 194H ₹20,000 a year. Confirm with your tax adviser.'),
    P.list.length>0&&h('div',{style:{overflowX:'auto'}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
      h('thead',null,h('tr',null,['Vendor','Section','Invoices this year','Without TDS','TDS on vendor'].map((t,i)=>h('th',{key:i,style:{textAlign:'left',padding:'5px 6px',color:'var(--text3)',borderBottom:'1px solid var(--border)'}},t)))),
      h('tbody',null,P.list.map(x=>h('tr',{key:x.v.id,style:{borderBottom:'1px solid var(--border)'}},h('td',{style:{padding:'5px 6px',fontWeight:600}},x.v.name),h('td',{style:{padding:'5px 6px'}},x.rule.label),
        h('td',{style:{padding:'5px 6px'}},otR(x.tot)+' · '+x.n),h('td',{style:{padding:'5px 6px',color:x.noTds.length?'var(--red)':'var(--green)',fontWeight:600}},x.noTds.length?x.noTds.length+' invoice(s): '+x.noTds.slice(0,3).map(i=>i.invoiceNo).join(', ')+(x.noTds.length>3?' …':''):'✓'),
        h('td',{style:{padding:'5px 6px'}},x.setOnVendor?'✓ on':!x.noTds.length?'✓ deducted on each invoice':h('span',{style:{color:'var(--orange)'}},'off — turn it on in the vendor'))))))),
    months.length>0&&h('div',{style:{marginTop:8,fontSize:12.5}},h('b',null,'TDS deducted on invoices (pay by the 7th of next month): '),months.map(m=>OT_M[Number(m.slice(5))-1].slice(0,3)+' '+otR(P.due[m])).join(' · ')));
}

// ═════════ #7 GSTR-2B month status (summary kept from the last upload) ═════════
function gstr2bSummaries(sid){try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_gstr2b_summary',sid))||'{}');return v&&typeof v==='object'?v:{};}catch(e){return{};}}
function gstr2bSaveSummary(sid,res){try{const m=gstr2bSummaries(sid);const ym=String(res.to||'').slice(0,7);if(!ym)return;
  m[ym]={at:new Date().toISOString(),file:res.file,matched:res.matched.length,differs:res.differs.length,notIn2b:res.notIn2b.length,taxAtRisk:Math.round(res.notIn2b.reduce((t,b)=>t+(b.tax||0),0)),notInBooks:res.notInBooks.length};
  safeLocalSet(outletKey('salonos_gstr2b_summary',sid),JSON.stringify(m));}catch(e){}}

// ═════════ #8 Owner report ═════════
function ownerReportData(sid,year,month){
  const {fy,mi}=calToFYMI(year,month);const P=plBuild(sid,fy,mi);const pm=month===0?{y:year-1,m:11}:{y:year,m:month-1};const pp=calToFYMI(pm.y,pm.m);let Q=null;try{Q=plBuild(sid,pp.fy,pp.mi);}catch(e){}
  const empOf=X=>{if(!X)return null;const sec=X.sections.find(s=>/Employee/.test(s.sec));return sec?sec.tot||0:0;};const emp=empOf(P),qEmp=empOf(Q);const issues=[];
  try{const a=pewAnalyse(sid,year,month);a.missing.filter(x=>!x.ok).slice(0,2).forEach(x=>issues.push('Missing this month: '+x.name+' (usually '+otR(x.usual)+')'));a.moves.slice(0,2).forEach(x=>issues.push(x.name+' '+(x.dPrev>0?'up':'down')+' '+otR(x.dPrev)+' vs last month'));if(a.bankWarn)issues.unshift('Bank charges '+a.bankWarn.pct+'% of revenue — check Collection Reco');}catch(e){}
  let pay=null;try{const d=duePlan(sid);pay={overdue:d.overdue.reduce((t,r)=>t+r.bal,0),n:d.overdue.length,msme:d.msme.length};}catch(e){}
  let cash=null;try{const b=typeof mcBankBalance==='function'?mcBankBalance(sid):null;cash=b?Number(b.b)||0:null;}catch(e){}
  return{P,Q,emp,qEmp,issues:issues.slice(0,3),pay,cash,label:OT_M[month]+' '+year};
}
function OwnerReportButton({salon,period}){
  const h=React.createElement;const [open,setOpen]=useState(false);const sid=salon&&salon.id;const cal=sid!=null&&typeof periodToCalendar==='function'?periodToCalendar(period):null;if(!cal)return null;
  let D=null;if(open){try{D=ownerReportData(sid,cal.year,cal.month);}catch(e){D={err:e.message};}}
  const name=String(salon.name||'').split('—')[0].trim();
  const line=(k,v,q)=>h('tr',null,h('td',{style:{padding:'5px 8px'}},k),h('td',{style:{padding:'5px 8px',textAlign:'right',fontWeight:600}},otR(v)),h('td',{style:{padding:'5px 8px',textAlign:'right',color:'var(--text3)'}},q==null?'':otR(q)));
  const text=()=>{if(!D||D.err)return'';const P=D.P;return['*'+name+' — '+D.label+'*','Revenue: '+otR(P.revenue),'Employee cost: '+otR(D.emp),'Other expenses: '+otR(P.opex-D.emp),'EBITDA: '+(P.ebitda<0?'−':'')+otR(P.ebitda)+(P.revenue?' ('+Math.round(P.ebitda/P.revenue*100)+'%)':''),
    D.pay?'Overdue invoices: '+otR(D.pay.overdue)+' ('+D.pay.n+')':'',D.issues.length?'Check: '+D.issues.join('; '):''].filter(Boolean).join('\n');};
  const print=()=>{const w=window.open('','_blank');if(!w)return;const el=document.getElementById('owner-report-body');w.document.write('<html><head><title>'+name+' '+D.label+'</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}table{border-collapse:collapse;width:100%}td{padding:6px 8px;border-bottom:1px solid #ddd}</style></head><body>'+el.innerHTML+'</body></html>');w.document.close();w.focus();w.print();};
  return h(React.Fragment,null,
    h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(true),title:'One-page summary for the owner — print / PDF or WhatsApp'},'📄 Owner report'),
    open&&h('div',{className:'modal-overlay',onClick:()=>setOpen(false)},h('div',{className:'modal',style:{width:560},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'📄 Owner report — '+name),
      D&&D.err?h('div',{style:{color:'var(--red)'}},'Could not build the report: '+D.err):D&&h('div',{id:'owner-report-body'},
        h('h3',{style:{margin:'0 0 8px'}},name+' — '+D.label),
        h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:13}},h('tbody',null,
          h('tr',null,h('td',null),h('td',{style:{textAlign:'right',fontSize:11,color:'var(--text3)',padding:'0 8px'}},'This month'),h('td',{style:{textAlign:'right',fontSize:11,color:'var(--text3)',padding:'0 8px'}},'Last month')),
          line('Revenue',D.P.revenue,D.Q&&D.Q.revenue),line('Direct cost',D.P.direct,D.Q&&D.Q.direct),line('Employee cost',D.emp,D.qEmp),line('Other expenses',D.P.opex-D.emp,D.Q&&D.qEmp!=null?D.Q.opex-D.qEmp:null),
          h('tr',{style:{background:'var(--bg3)'}},h('td',{style:{padding:'6px 8px',fontWeight:700}},'EBITDA'),h('td',{style:{padding:'6px 8px',textAlign:'right',fontWeight:700,color:D.P.ebitda<0?'var(--red)':'var(--green)'}},(D.P.ebitda<0?'−':'')+otR(D.P.ebitda)+(D.P.revenue?' ('+Math.round(D.P.ebitda/D.P.revenue*100)+'%)':'')),h('td',{style:{padding:'6px 8px',textAlign:'right',color:'var(--text3)'}},D.Q?(D.Q.ebitda<0?'−':'')+otR(D.Q.ebitda):'')))),
        h('div',{style:{marginTop:10,fontSize:12.5}},D.cash!=null&&h('div',null,'🏦 Bank balance (latest statement): '+otR(D.cash)),D.pay&&h('div',null,'💳 Overdue vendor invoices: '+otR(D.pay.overdue)+' ('+D.pay.n+')'+(D.pay.msme?' · '+D.pay.msme+' MSME past 45 days':''))),
        D.issues.length>0&&h('div',{style:{marginTop:10,fontSize:12.5}},h('b',null,'Top things to check'),D.issues.map((x,i)=>h('div',{key:i},(i+1)+'. '+x)))),
      h('div',{className:'modal-actions'},h('button',{className:'btn btn-ghost',onClick:()=>setOpen(false)},'Close'),
        D&&!D.err&&h('a',{className:'btn btn-ghost',href:'https://wa.me/?text='+encodeURIComponent(text()),target:'_blank',rel:'noopener noreferrer'},'WhatsApp'),
        D&&!D.err&&h('button',{className:'btn btn-primary',onClick:print},'🖨 Print / PDF')))));
}

// ═════════ #9 Outlet comparison ═════════
function OutletCompareCard({accessibleSalons}){
  const h=React.createElement;const t=new Date();const [cal,setCal]=useState({y:t.getMonth()===0?t.getFullYear()-1:t.getFullYear(),m:(t.getMonth()+11)%12});const [open,setOpen]=useState(false);
  const rows=useMemo(()=>{if(!open)return[];return(accessibleSalons||SALONS||[]).map(s=>{try{const {fy,mi}=calToFYMI(cal.y,cal.m);const P=plBuild(s.id,fy,mi);if(!P||!(P.revenue>0))return null;
    const op=(P.sections.find(x=>/Operating/.test(x.sec))||{lines:[]}).lines;const amt=re=>op.filter(l=>re.test(l.name)).reduce((t,l)=>t+(Number(l.amt)||0),0);const emp=(P.sections.find(x=>/Employee/.test(x.sec))||{}).tot||0;
    const pc=v=>Math.round(v/P.revenue*1000)/10;return{name:String(s.name).split('—')[0].trim(),rev:P.revenue,rent:pc(amt(/^Rent|DG Rent/)),emp:pc(emp),prod:pc(P.direct||0),elec:pc(amt(/Electric/)),ebitda:pc(P.ebitda)};}catch(e){return null;}}).filter(Boolean);},[open,cal.y,cal.m]);
  const cols=[['rent','Rent'],['emp','Employee cost'],['prod','Products / direct'],['elec','Electricity'],['ebitda','EBITDA']];
  const avg=k=>rows.length?rows.reduce((t,r)=>t+r[k],0)/rows.length:0;
  const shift=k=>{const d=new Date(cal.y,cal.m+k,1);setCal({y:d.getFullYear(),m:d.getMonth()});};
  return h('div',{className:'card',style:{marginBottom:16}},
    h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}},h('b',null,'🏪 Outlet comparison — cost per ₹100 of revenue'),
      h('div',{className:'fd-date'},h('button',{onClick:()=>shift(-1)},'‹'),h('span',{className:'lbl'},OT_M[cal.m].slice(0,3)+' '+cal.y),h('button',{onClick:()=>shift(1)},'›')),
      h('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},onClick:()=>setOpen(o=>!o)},open?'▲ Hide':'▼ Compare')),
    open&&(rows.length?h('div',{style:{overflowX:'auto',marginTop:8}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
      h('thead',null,h('tr',null,['Outlet','Revenue',...cols.map(c=>c[1]+' %')].map((x,i)=>h('th',{key:i,style:{textAlign:i?'right':'left',padding:'5px 8px',color:'var(--text3)',borderBottom:'1px solid var(--border)'}},x)))),
      h('tbody',null,rows.map(r=>h('tr',{key:r.name,style:{borderBottom:'1px solid var(--border)'}},h('td',{style:{padding:'5px 8px',fontWeight:600}},r.name),h('td',{style:{padding:'5px 8px',textAlign:'right'}},otR(r.rev)),
        cols.map(([k])=>{const a=avg(k);const hi=k==='ebitda'?r[k]<a-5:r[k]>a*1.3&&r[k]-a>2;return h('td',{key:k,style:{padding:'5px 8px',textAlign:'right',fontWeight:hi?700:400,color:hi?'var(--red)':undefined,background:hi?'rgba(224,82,82,0.07)':undefined}},r[k]+'%');}))),
        h('tr',{style:{color:'var(--text3)'}},h('td',{style:{padding:'5px 8px'}},'Average'),h('td'),cols.map(([k])=>h('td',{key:k,style:{padding:'5px 8px',textAlign:'right'}},Math.round(avg(k)*10)/10+'%')))))):h('div',{style:{marginTop:8,fontSize:12.5,color:'var(--text3)'}},'No outlet has revenue for '+OT_M[cal.m]+' '+cal.y+'.')));
}

// ═════════ #10 30-day cash on the dashboard ═════════
function CashOutlookCard({salon,onNavTab}){
  const h=React.createElement;const sid=salon&&salon.id;if(sid==null||typeof mcForecast!=='function')return null;let F;try{F=mcForecast(sid);}catch(e){return null;}
  if(!F.bal)return null;const bal=Number(F.bal.b)||0;const out=F.out.reduce((t,x)=>t+x.amt,0)+F.overdue.reduce((t,x)=>t+x.amt,0);const inn=F.inPerDay*30;const end=bal+inn-out;
  return h('div',{className:'card',style:{marginBottom:16,border:'1px solid '+(end<0?'rgba(224,82,82,0.5)':'var(--border)')}},
    h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}},h('b',null,'📆 Cash in the next 30 days'),
      end<0?h('span',{className:'badge badge-red'},'shortfall of '+otR(end)):h('span',{className:'badge badge-green'},'enough cash'),
      onNavTab&&h('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},onClick:()=>onNavTab('bank-statement')},'Details →')),
    h('div',{style:{fontSize:12.5,marginTop:6,color:'var(--text2)'}},'Bank now '+otR(bal)+(F.bal.iso?' (statement of '+String(F.bal.iso).split('-').reverse().join('/')+')':'')+' + expected collections '+otR(inn)+' − invoices, salary, rent & dues '+otR(out)+' = '+(end<0?'−':'')+otR(end)+' in 30 days.'+(end<0?' Arrange funds or move some payments.':'')));
}

// ═════════ #11 Bill change history ═════════
const INV_HIST_FIELDS={invoiceNo:'Invoice No',invoiceDate:'Invoice date',bookingDate:'Booking date',amount:'Amount',taxable:'Taxable',igst:'IGST',cgst:'CGST',sgst:'SGST',category:'Ledger',ledgerGroup:'Ledger group',vendorId:'Vendor',docNature:'Doc nature',dueDate:'Due date',desc:'Description'};
function invChangeList(a,b){if(!a||!b)return[];const out=[];Object.keys(INV_HIST_FIELDS).forEach(k=>{const x=a[k]==null?'':String(a[k]),y=b[k]==null?'':String(b[k]);if(x!==y&&!(Number(x)===Number(y)&&x!==''&&y!==''))out.push(INV_HIST_FIELDS[k]+': '+(x||'—')+' → '+(y||'—'));});
  const pa=(a.payments||[]).length,pb=(b.payments||[]).length;if(pa!==pb)out.push('Payments: '+pa+' → '+pb);if(!!a.attachment!==!!b.attachment)out.push(b.attachment?'Invoice copy attached':'Invoice copy removed');return out;}
function invHistoryLog(sid,inv,changes){if(!changes.length)return;try{logAuditEvent(sid,{entity:'Bill change',entityId:String(inv.id),action:'Changed',summary:(inv.invoiceNo||'')+': '+changes.join(' · ')});}catch(e){}}
function BillHistoryButton({sid,inv,startOpen,onClose}){
  const vnm=((loadVendors(sid)||[]).find(v=>v.id===inv.vendorId)||{}).name||'';
  const h=React.createElement;const [open,setOpen0]=useState(!!startOpen);const setOpen=v=>{setOpen0(v);if(!v&&onClose)onClose();};
  const L=open?loadAuditLog(sid).filter(e=>(e.entity==='Bill change'&&String(e.entityId)===String(inv.id))||(e.entity==='Vendor Invoice'&&(String(e.entityId)===String(inv.id)||(e.entityId===inv.invoiceNo&&vnm&&String(e.summary||'').indexOf(vnm)===0)))):[];
  return h(React.Fragment,null,!startOpen&&h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{padding:'2px 6px',fontSize:12},title:'Who changed what on this invoice',onClick:()=>setOpen(true)},'🕘'),
    open&&h('div',{className:'modal-overlay',onClick:()=>setOpen(false)},h('div',{className:'modal',style:{width:560},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'🕘 History — invoice '+(inv.invoiceNo||'')),
      L.length?h('div',{style:{maxHeight:'60vh',overflowY:'auto'}},L.map((e,i)=>h('div',{key:i,style:{padding:'7px 0',borderBottom:'1px solid var(--border)',fontSize:12.5}},
        h('div',{style:{color:'var(--text3)',fontSize:11.5}},new Date(e.ts).toLocaleString('en-GB')+' · '+(e.user||'')+(e.role?' ('+e.role+')':'')+' · '+e.action),h('div',null,e.summary)))):h('div',{style:{fontSize:12.5,color:'var(--text3)'}},'No changes recorded yet. Changes made from now on are listed here with the old and new value.'),
      h('div',{className:'modal-actions'},h('button',{className:'btn btn-ghost',onClick:()=>setOpen(false)},'Close')))));
}

// ═════════ #14 Offline banner ═════════
(function offlineBanner(){if(typeof window==='undefined'||window.__offBanner)return;window.__offBanner=true;
  const el=document.createElement('div');el.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:8px;z-index:3000;padding:8px 14px;border-radius:10px;font:600 12.5px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.18);display:none;max-width:92vw;text-align:center';
  const show=()=>{const n=typeof loadCloudPending==='function'?loadCloudPending().length:0;
    if(!navigator.onLine){el.style.display='block';el.style.background='#7a1f1f';el.style.color='#fff';el.textContent='📴 You’re offline — keep working. Entries are kept on this device'+(n?' ('+n+' waiting)':'')+' and go to the cloud when the internet is back. Don’t clear the browser or log out.';}
    else if(n&&el.dataset.was==='off'){el.style.display='block';el.style.background='#1f6b3a';el.style.color='#fff';el.textContent='🔄 Back online — sending '+n+' saved change(s) to the cloud…';setTimeout(show,4000);}
    else el.style.display='none';el.dataset.was=navigator.onLine?'on':'off';};
  const start=()=>{document.body.appendChild(el);show();window.addEventListener('online',show);window.addEventListener('offline',show);setInterval(()=>{if(el.style.display!=='none')show();},5000);};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();})();

// ═════════ #12 Undo for bulk actions (3 minutes) ═════════
function otOfferUndo(label,restore,sid){if(typeof document==='undefined')return;const old=document.getElementById('ot-undo');if(old)old.remove();
  const el=document.createElement('div');el.id='ot-undo';el.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:2500;background:#222;color:#fff;padding:9px 12px 9px 16px;border-radius:12px;font:13px system-ui,sans-serif;display:flex;gap:12px;align-items:center;box-shadow:0 6px 24px rgba(0,0,0,.3);max-width:94vw';
  const t=document.createElement('span');t.textContent='✓ '+label;const b=document.createElement('button');b.textContent='↶ Undo';b.style.cssText='background:#fff;color:#222;border:0;border-radius:8px;padding:5px 12px;font-weight:700;cursor:pointer';
  const x=document.createElement('button');x.textContent='✕';x.title='Close';x.style.cssText='background:none;color:#bbb;border:0;cursor:pointer;font-size:14px';
  let left=180;const cd=document.createElement('span');cd.style.cssText='color:#aaa;font-size:11.5px';const tick=setInterval(()=>{left--;cd.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');if(left<=0)close();},1000);
  const close=()=>{clearInterval(tick);el.remove();};
  b.onclick=()=>{try{restore();try{if(sid!=null)logAuditEvent(sid,{entity:'Undo',entityId:'bulk',action:'Undone',summary:label});}catch(e){}if(typeof _addToast==='function')_addToast('Undone: '+label,'info',3500);}catch(e){window.alert('Could not undo: '+e.message);}close();};
  x.onclick=close;el.append(t,cd,b,x);document.body.appendChild(el);}
// Undo helpers for the three bulk actions
function otUndoInvoices(snapList,ids,setInvoices){const keep={};snapList.forEach(i=>{if(ids.has(i.id))keep[i.id]=i;});return()=>setInvoices(prev=>prev.map(i=>keep[i.id]?keep[i.id]:i));}
function otUndoBank(sid,snapRows,ids,onChange){const keep={};snapRows.forEach(r=>{if(ids.has(String(r.id)))keep[String(r.id)]=r;});return()=>{const now=loadBankStatementRows(sid).map(r=>keep[String(r.id)]?keep[String(r.id)]:r);saveBankStatementRows(now,sid);onChange&&onChange(now);};}
function otUndoSent(sid,kind,ids){return()=>{const p=loadTallyPushed(sid);if(!p[kind])return;ids.forEach(id=>{delete p[kind][id];});saveTallyPushed(sid,p);};}
