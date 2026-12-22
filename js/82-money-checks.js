// Money checks for Bank, Vendors and Collection, plus MSME details on vendors and outlets.
//  Bank → Mapping → 📊 Checks: cash deposits reaching the bank, cheque register, 30-day cash
//    forecast, monthly bank reconciliation statement (BRS) with sign-off, transfers between
//    outlets. (Bulk change of many lines sits on All lines — BankBulkBar.)
//  Vendors → Payables & Checks: ageing and due dates, MSME 45-day rule (sec. 43B(h)), payment run
//    into the Bank Payment file, GSTR-2B match, vendor statement match, vendor master check, spend watch.
//  Collection → Collection Checks: card/UPI settlement tracker, charge (MDR) check, three-way day
//    calendar, credit sales ageing, reasons for differences, refunds & cancelled bills.
const MC_M=n=>(Number(n)<0?'−':'')+'₹'+Math.abs(Math.round(Number(n)||0)).toLocaleString('en-IN');
function mcIso(d){try{return String(toISO(d)||'').slice(0,10);}catch(e){return'';}}
function mcToday(){return localTodayIso();}
function mcAdd(iso,n){const d=new Date(iso+'T00:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function mcDiff(a,b){return Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/864e5);} // days from a to b
function mcDmy(iso){return String(iso||'').split('-').reverse().join('/');}
function mcGet(sid,k,def){try{const v=JSON.parse(cachedLocalGet(outletKey(k,sid))||'null');return v==null?def:v;}catch(e){return def;}}
function mcSet(sid,k,v){safeLocalSet(outletKey(k,sid),JSON.stringify(v));}
function mcAudit(sid,action,summary){try{logAuditEvent(sid,{entity:'Money checks',entityId:action,action,summary});}catch(e){}}
const MC_MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function mcName(s){return String((s&&s.name)||'').split('—')[0].trim();}

// ── Small UI helpers ──
function McCard({title,sub,right,children}){const h=React.createElement;return h('div',{className:'card',style:{marginBottom:14}},
  h('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:sub?2:8}},h('div',{style:{fontWeight:700,fontSize:14.5}},title),right?h('div',{style:{marginLeft:'auto',display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}},right):null),
  sub?h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:10}},sub):null,children);}
function mcTable(head,rows,opts){const h=React.createElement;const o=opts||{};const R=new Set(o.right||[]);
  return h('div',{style:{maxHeight:o.max||340,overflow:'auto'}},h('table',{'data-no-mcards':'',style:{width:'100%',fontSize:12.5,borderCollapse:'collapse'}},
    h('thead',null,h('tr',{style:{background:'var(--th-bg)'}},head.map((x,i)=>h('th',{key:i,style:{textAlign:R.has(i)?'right':'left',padding:'5px 7px',fontSize:11.5,whiteSpace:'nowrap',position:'sticky',top:0,background:'var(--th-bg)'}},x)))),
    h('tbody',null,rows.map((r,j)=>h('tr',{key:j,style:{borderTop:'1px solid var(--border)',background:r.__bg}},(r.cells||r).map((c,i)=>h('td',{key:i,style:{padding:'5px 7px',textAlign:R.has(i)?'right':'left',verticalAlign:'top'}},c))))),
    o.foot?h('tfoot',null,h('tr',{style:{borderTop:'2px solid var(--border)',fontWeight:700}},o.foot.map((c,i)=>h('td',{key:i,style:{padding:'5px 7px',textAlign:R.has(i)?'right':'left'}},c)))):null));}
function mcStat(label,val,color,title){const h=React.createElement;return h('div',{title,style:{padding:'7px 12px',border:'1px solid var(--border)',borderRadius:8,minWidth:120}},h('div',{style:{fontSize:11.5,color:'var(--text3)'}},label),h('div',{style:{fontSize:17,fontWeight:700,color:color||'var(--text)'}},val));}
function mcStats(list){return React.createElement('div',{style:{display:'flex',gap:10,flexWrap:'wrap',marginBottom:10}},list.filter(Boolean));}
function mcEmpty(t,ok){return React.createElement('div',{style:{fontSize:12.5,color:ok?'var(--green)':'var(--text3)'}},t);}
function mcTag(t,kind){const C={red:['rgba(220,38,38,.12)','var(--red)'],amber:['rgba(217,119,6,.14)','#b45309'],green:['rgba(22,163,74,.12)','var(--green)'],grey:['var(--bg3)','var(--text3)']}[kind||'grey'];
  return React.createElement('span',{style:{background:C[0],color:C[1],borderRadius:10,padding:'1px 8px',fontSize:11.5,fontWeight:600,whiteSpace:'nowrap'}},t);}
async function mcReadSheet(file){const buf=await file.arrayBuffer();const wb=XLSX.read(buf,{type:'array',cellDates:false});return wb.SheetNames.map(n=>({name:n,rows:XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:''})}));}
function mcNum(v){const s=String(v==null?'':v).replace(/[₹,\s]/g,'').replace(/^\((.*)\)$/,'-$1');const n=Number(s);return isNaN(n)?0:n;}
function mcDateCell(v){const s=String(v||'').trim();if(!s)return'';if(/^\d{5}$/.test(s)){const d=new Date(Math.round((Number(s)-25569)*864e5));return d.toISOString().slice(0,10);}
  const m=s.match(/^(\d{1,2})[\/\-. ]([A-Za-z]{3}|\d{1,2})[\/\-. ](\d{2,4})/);if(m){const mon=isNaN(m[2])?MC_MON.findIndex(x=>x.toLowerCase()===m[2].slice(0,3).toLowerCase())+1:Number(m[2]);let y=Number(m[3]);if(y<100)y+=2000;
    if(mon>=1&&mon<=12)return y+'-'+String(mon).padStart(2,'0')+'-'+String(Number(m[1])).padStart(2,'0');}return mcIso(s);}
function mcInvKey(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^0+/,'');}

// ════════════ MSME details (vendors and outlets) ════════════
const MSME_TYPES=['Micro','Small','Medium'];
const MSME_RE=/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
function msmeNoOk(n){return MSME_RE.test(String(n||'').toUpperCase().trim());}
function MsmeField({form,setForm,who}){
  const h=React.createElement;const yes=form.msme==='Yes';const no=String(form.msmeNo||'');
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  return h('div',{style:{background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'10px 12px',margin:'8px 0 12px'}},
    h('div',{className:'form-row cols2',style:{marginBottom:yes?8:0}},
      h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'Is this '+(who||'vendor')+' registered as MSME?'),
        h('select',{className:'form-control',value:yes?'Yes':'No',onChange:e=>setForm(f=>({...f,msme:e.target.value,...(e.target.value==='Yes'?{}:{msmeNo:'',msmeType:''})}))},h('option',{value:'No'},'No'),h('option',{value:'Yes'},'Yes — MSME (Udyam registered)'))),
      yes?h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'MSME category *'),
        h('select',{className:'form-control',value:form.msmeType||'',onChange:e=>set('msmeType',e.target.value)},h('option',{value:''},'— choose —'),MSME_TYPES.map(t=>h('option',{key:t,value:t},t)))):null),
    yes?h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'MSME (Udyam) Registration Number *'),
      h('input',{className:'form-control',value:no,placeholder:'UDYAM-KR-03-0012345',style:{textTransform:'uppercase'},maxLength:19,onChange:e=>set('msmeNo',e.target.value.toUpperCase().replace(/\s/g,''))}),
      h('div',{style:{fontSize:10.5,marginTop:3,color:no&&!msmeNoOk(no)?'var(--orange)':'var(--text3)'}},
        no&&!msmeNoOk(no)?'⚠ The Udyam number looks like UDYAM-XX-00-0000000 (state code, district code, 7 digits).'
        :who==='vendor'||!who?(form.msmeType==='Medium'?'Medium enterprises are not covered by the 45-day payment rule.':'Micro and Small: invoices must be paid within 45 days (15 days if no credit terms were agreed), or the expense is not allowed that year — sec. 43B(h).'):'Shown on documents and used for MSME benefits.')):null);
}
// Before saving a vendor / outlet. Returns true to go ahead.
function msmeSaveOk(form){
  if(!form||form.msme!=='Yes')return true;
  if(!String(form.msmeNo||'').trim()){window.alert('Enter the MSME (Udyam) Registration Number, or set MSME to “No”.');return false;}
  if(!form.msmeType){window.alert('Choose the MSME category (Micro, Small or Medium).');return false;}
  if(!msmeNoOk(form.msmeNo))return window.confirm('“'+form.msmeNo+'” does not look like a Udyam number (UDYAM-XX-00-0000000). Save it anyway?');
  return true;
}

// ════════════ Vendors ════════════
function mcTermDays(v){if(typeof vendorTermDays==='function')return vendorTermDays(v);const t=String((v&&v.terms)||'30 days');if(/advance|immediate/i.test(t))return 0;const n=parseInt(t,10);return isNaN(n)?30:n;}
/* View-only on this outlet's bank (js/33): alert and stop. */
function mcRO(sid){if(typeof bankMapReadOnly==='function'&&bankMapReadOnly(sid)){window.alert('View only — you can’t change this outlet’s bank records.');return true;}return false;}
function mcEsc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);}
function mcPaid(inv){return(inv.payments||[]).reduce((s,p)=>s+(Number(p.paidAmount)||0),0);}
// Unpaid bills with dates: [{inv, vendor, bal, billIso, dueIso, age, overdue, msme:{limit,dueIso,left}|null}]
function mcOpenBills(sid){
  const vendors=loadVendors(sid)||[];const today=mcToday();
  return(loadVendorInvoices(sid)||[]).filter(i=>i&&i.docNature!=='Performa Invoice'&&!(typeof isReducingNote==='function'&&isReducingNote(i))).map(inv=>{
    const bal=Math.round(((Number(inv.amount)||0)-mcPaid(inv))*100)/100;if(bal<=0.5)return null;
    const v=vendors.find(x=>x.id===inv.vendorId);const billIso=mcIso(inv.bookingDate||inv.invoiceDate);if(!billIso)return null;
    const td=mcTermDays(v);const dueIso=mcIso(inv.dueDate)||mcAdd(billIso,td);
    const isMsme=v&&v.msme==='Yes'&&v.msmeType!=='Medium';const lim=isMsme?(td>0?Math.min(td,45):15):0;
    return{inv,vendor:v,bal,billIso,dueIso,age:mcDiff(billIso,today),overdue:mcDiff(dueIso,today),msme:isMsme?{limit:lim,dueIso:mcAdd(billIso,lim),left:mcDiff(today,mcAdd(billIso,lim))}:null};
  }).filter(Boolean);
}
let BPAY_PICK_ONCE=null; // {sid, ids} — bills to tick when Bank Payment Template opens (js/08)
function VendorAgeingPanel({sid,onNavTab}){
  const h=React.createElement;const bills=mcOpenBills(sid);const [pick,setPick]=useState(()=>new Set());const [show,setShow]=useState('week');
  const by={};bills.forEach(b=>{const k=b.vendor?b.vendor.id:b.inv.vendorId;const e=by[k]=by[k]||{name:b.vendor?b.vendor.name:String(k),terms:b.vendor?b.vendor.terms||'30 days':'—',b:[0,0,0,0],tot:0,od:0};
    e.b[b.age<=30?0:b.age<=60?1:b.age<=90?2:3]+=b.bal;e.tot+=b.bal;if(b.overdue>0)e.od+=b.bal;});
  const rows=Object.values(by).sort((a,b)=>b.tot-a.tot);const T=[0,1,2,3].map(i=>rows.reduce((t,r)=>t+r.b[i],0));const tot=T.reduce((a,b)=>a+b,0);
  const week=bills.filter(b=>b.overdue>=-7).sort((a,b)=>b.overdue-a.overdue);const list=show==='week'?week:bills.slice().sort((a,b)=>b.overdue-a.overdue);
  const pickedAmt=bills.filter(b=>pick.has(b.inv.id||b.inv.invoiceNo)).reduce((t,b)=>t+b.bal,0);
  const run=()=>{BPAY_PICK_ONCE={sid,ids:[...pick]};if(onNavTab)onNavTab('bank-payment');};
  return h('div',null,
    McCard({title:'📆 Vendor ageing',sub:'Unpaid bills by how old they are (from the booking date). Credit days come from each vendor’s Payment Terms.',children:
      rows.length?h('div',null,mcStats([mcStat('Total unpaid',MC_M(tot),'var(--red)'),mcStat('Overdue',MC_M(rows.reduce((t,r)=>t+r.od,0)),'#b45309'),mcStat('Older than 90 days',MC_M(T[3]),T[3]?'var(--red)':undefined),mcStat('Vendors',rows.length)]),
        mcTable(['Vendor','Terms','0–30 days','31–60','61–90','90+','Total','Overdue'],rows.map(r=>[r.name,r.terms,...r.b.map(x=>x?MC_M(x):'—'),h('b',null,MC_M(r.tot)),r.od?h('span',{style:{color:'var(--red)'}},MC_M(r.od)):'—']),{right:[2,3,4,5,6,7],foot:['Total','',...T.map(MC_M),MC_M(tot),'']})):mcEmpty('✓ No unpaid vendor invoices.',true)}),
    McCard({title:'💸 Payment run — invoices due',sub:'Tick the invoices to pay; they go into a Bank Payment Template file with the amounts filled in. When the bank debit appears, Reconcile links it to these invoices.',
      right:[h('select',{key:'s',className:'form-control',style:{width:'auto'},value:show,onChange:e=>setShow(e.target.value)},h('option',{value:'week'},'Overdue + due in 7 days'),h('option',{value:'all'},'All unpaid invoices')),
        h('button',{key:'b',className:'btn btn-primary btn-sm',disabled:!pick.size,onClick:run},'🏧 Make payment file ('+pick.size+(pick.size?' · '+MC_M(pickedAmt):'')+')')],
      children:list.length?mcTable(['',`Vendor`,'Bill no.','Bill date','Due','Status','Unpaid'],list.map(b=>{const id=b.inv.id||b.inv.invoiceNo;const noBank=!(b.vendor&&b.vendor.accountNo&&b.vendor.ifsc);
        return[h('input',{type:'checkbox',checked:pick.has(id),disabled:noBank,title:noBank?'Add this vendor’s bank account and IFSC first':'',onChange:e=>setPick(p=>{const n=new Set(p);e.target.checked?n.add(id):n.delete(id);return n;})}),
          (b.vendor?b.vendor.name:'—')+(b.msme?' · MSME':''),b.inv.invoiceNo||'—',mcDmy(b.billIso),mcDmy(b.dueIso),
          b.overdue>0?mcTag(b.overdue+' days overdue','red'):b.overdue===0?mcTag('due today','amber'):mcTag('due in '+(-b.overdue)+' days','grey'),MC_M(b.bal)];}),{right:[6]}):mcEmpty('Nothing due in the next 7 days.',true)}));
}
function MsmePanel({sid}){
  const h=React.createElement;const vendors=loadVendors(sid)||[];const ms=vendors.filter(v=>v.msme==='Yes');const bills=mcOpenBills(sid).filter(b=>b.msme);
  const crossed=bills.filter(b=>b.msme.left<0),soon=bills.filter(b=>b.msme.left>=0&&b.msme.left<=7);
  const noNo=ms.filter(v=>!msmeNoOk(v.msmeNo));const t=new Date();const fyEnd=(t.getMonth()>=3?t.getFullYear()+1:t.getFullYear())+'-03-31';
  return McCard({title:'🏭 MSME 45-day rule',sub:'Micro and Small vendors must be paid within the agreed credit days (at most 45; 15 if none agreed). An invoice still unpaid past that on 31 March is not allowed as an expense for the year (Income-tax sec. 43B(h)) — it is allowed only in the year it is paid.',children:
    h('div',null,mcStats([mcStat('MSME vendors',ms.length),mcStat('Past the limit',crossed.length+' · '+MC_M(crossed.reduce((a,b)=>a+b.bal,0)),crossed.length?'var(--red)':'var(--green)'),
        mcStat('Reaching it in 7 days',soon.length+' · '+MC_M(soon.reduce((a,b)=>a+b.bal,0)),soon.length?'#b45309':undefined),mcStat('Days to 31 March',mcDiff(mcToday(),fyEnd))]),
      !ms.length?mcEmpty('No vendor is marked MSME yet. Edit a vendor → “Is this vendor registered as MSME?” → Yes, and enter the Udyam number.'):null,
      noNo.length?h('div',{style:{fontSize:12.5,color:'#b45309',marginBottom:8}},'⚠ MSME without a valid Udyam number: '+noNo.map(v=>v.name).join(', ')):null,
      crossed.length||soon.length?mcTable(['Vendor','Category','Bill no.','Bill date','Pay by','Status','Unpaid'],crossed.concat(soon).map(b=>[b.vendor.name,b.vendor.msmeType||'—',b.inv.invoiceNo||'—',mcDmy(b.billIso),mcDmy(b.msme.dueIso),
        b.msme.left<0?mcTag((-b.msme.left)+' days past','red'):mcTag(b.msme.left+' days left','amber'),MC_M(b.bal)]),{right:[6]}):ms.length?mcEmpty('✓ No MSME invoice is past or near its limit.',true):null)});
}
// GSTR-2B (download from the GST portal → Returns → GSTR-2B → Excel) against vendor bills.
function mcParse2b(sheets){
  const out=[];sheets.forEach(s=>{const R=s.rows;const hi=R.findIndex(r=>r.some(c=>/gstin of supplier/i.test(c))&&r.some(c=>/invoice number|note number|invoice no/i.test(c)));if(hi<0)return;
    const H=R[hi].map(c=>String(c).toLowerCase());const H2=(R[hi+1]||[]).map(c=>String(c).toLowerCase());const col=re=>{let i=H.findIndex(c=>re.test(c));if(i<0)i=H2.findIndex(c=>re.test(c));return i;};
    const cG=col(/gstin of supplier/),cN=col(/trade|legal name/),cI=col(/invoice number|note number|invoice no/),cD=col(/invoice date|note date/),cV=col(/invoice value|note value/),cT=col(/taxable value/),cIg=col(/integrated tax/),cCg=col(/central tax/),cSg=col(/state\/ut tax|state tax/);
    for(let i=hi+1;i<R.length;i++){const r=R[i];const g=String(r[cG]||'').trim().toUpperCase();if(!/^[0-9]{2}[A-Z0-9]{13}$/.test(g))continue;
      out.push({gstin:g,name:r[cN]||'',inv:String(r[cI]||'').trim(),date:mcDateCell(r[cD]),value:mcNum(r[cV]),taxable:mcNum(r[cT]),tax:mcNum(r[cIg])+mcNum(r[cCg])+mcNum(r[cSg]),sheet:s.name});}});
  return out;
}
function Gstr2bPanel({sid}){
  const h=React.createElement;const [res,setRes]=useState(null);const [err,setErr]=useState('');const [tab,setTab]=useState('notIn2b');
  const load=async f=>{setErr('');try{const L=mcParse2b(await mcReadSheet(f));if(!L.length){setErr('No invoice rows found — use the Excel downloaded from GSTR-2B (B2B sheet).');return;}
    const dates=L.map(x=>x.date).filter(Boolean).sort();const from=dates[0].slice(0,7)+'-01',to=dates[dates.length-1];
    const vendors=loadVendors(sid)||[];const vg=id=>{const v=vendors.find(x=>x.id===id);return v?String(v.gst||'').toUpperCase().trim():'';};
    const books=(loadVendorInvoices(sid)||[]).filter(i=>i&&i.docNature!=='Performa Invoice'&&(Number(i.igst)||0)+(Number(i.cgst)||0)+(Number(i.sgst)||0)>0).map(i=>({i,g:vg(i.vendorId),k:mcInvKey(i.invoiceNo),d:mcIso(i.invoiceDate),tax:(Number(i.igst)||0)+(Number(i.cgst)||0)+(Number(i.sgst)||0),amt:Number(i.amount)||0}))
      .filter(b=>b.d&&b.d>=mcAdd(from,-45)&&b.d<=to);
    const used=new Set();const matched=[],differs=[],notInBooks=[];
    L.forEach(x=>{const k=mcInvKey(x.inv);let b=books.find(b=>!used.has(b)&&b.g===x.gstin&&b.k===k)||books.find(b=>!used.has(b)&&b.g===x.gstin&&Math.abs(b.amt-x.value)<=1&&b.d===x.date);
      if(!b){notInBooks.push(x);return;}used.add(b);(Math.abs(b.tax-x.tax)>1?differs:matched).push({x,b});});
    const notIn2b=books.filter(b=>!used.has(b)&&b.d>=from);
    setRes({n:L.length,from,to,matched,differs,notInBooks,notIn2b,file:f.name});if(typeof gstr2bSaveSummary==='function')gstr2bSaveSummary(sid,{to,file:f.name,matched,differs,notInBooks,notIn2b});}catch(e){setErr('Could not read the file: '+e.message);}};
  const vName=id=>{const v=(loadVendors(sid)||[]).find(x=>x.id===id);return v?v.name:id;};
  return McCard({title:'🧾 GSTR-2B match',sub:'Upload the GSTR-2B Excel from the GST portal. Invoices with GST that are not in 2B mean the input credit is not available yet — follow up with the vendor before claiming it.',
    right:h('label',{className:'btn btn-primary btn-sm',style:{cursor:'pointer'}},'⬆ Upload GSTR-2B',h('input',{type:'file',accept:'.xlsx,.xls',style:{display:'none'},onChange:e=>{const f=e.target.files&&e.target.files[0];if(f)load(f);e.target.value='';}})),
    children:err?h('div',{style:{color:'var(--red)',fontSize:12.5}},err):!res?mcEmpty('Nothing loaded yet. The file is read here only — nothing is saved.'):h('div',null,
      h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:8}},res.file+' · '+res.n+' invoices · '+mcDmy(res.from)+' – '+mcDmy(res.to)),
      mcStats([mcStat('Matched',res.matched.length,'var(--green)'),mcStat('GST amount differs',res.differs.length,res.differs.length?'#b45309':undefined),mcStat('Invoice entered, not in 2B',res.notIn2b.length+' · GST '+MC_M(res.notIn2b.reduce((a,b)=>a+b.tax,0)),res.notIn2b.length?'var(--red)':undefined),
        mcStat('In 2B, no invoice entered',res.notInBooks.length+' · GST '+MC_M(res.notInBooks.reduce((a,b)=>a+b.tax,0)),res.notInBooks.length?'#b45309':undefined)]),
      h('div',{style:{display:'flex',gap:6,marginBottom:8}},[['notIn2b','Not in 2B'],['notInBooks','No bill entered'],['differs','Amount differs'],['matched','Matched']].map(([k,l])=>h('button',{key:k,className:'btn btn-sm '+(tab===k?'btn-primary':'btn-ghost'),onClick:()=>setTab(k)},l))),
      tab==='notIn2b'?mcTable(['Vendor','GSTIN','Bill no.','Date','GST'],res.notIn2b.map(b=>[vName(b.i.vendorId),b.g||mcTag('no GSTIN','amber'),b.i.invoiceNo,mcDmy(b.d),MC_M(b.tax)]),{right:[4]})
      :tab==='notInBooks'?mcTable(['Supplier','GSTIN','Invoice','Date','Value','GST'],res.notInBooks.map(x=>[x.name,x.gstin,x.inv,mcDmy(x.date),MC_M(x.value),MC_M(x.tax)]),{right:[4,5]})
      :mcTable(['Supplier','Invoice','Date','GST in 2B','GST in books'],res[tab].map(({x,b})=>[x.name||vName(b.i.vendorId),x.inv,mcDmy(x.date),MC_M(x.tax),MC_M(b.tax)]),{right:[3,4]}))});
}
// Vendor's own ledger (Excel/CSV) against this software's bills and payments for that vendor.
function VendorStatementPanel({sid}){
  const h=React.createElement;const vendors=(loadVendors(sid)||[]).filter(v=>v.status!=='Inactive').sort((a,b)=>a.name.localeCompare(b.name));
  const [vid,setVid]=useState('');const [res,setRes]=useState(null);const [err,setErr]=useState('');
  const load=async f=>{setErr('');setRes(null);if(!vid){setErr('Choose the vendor first.');return;}
    try{const sh=await mcReadSheet(f);let L=[];
      sh.forEach(s=>{const R=s.rows;const hi=R.findIndex(r=>r.some(c=>/date/i.test(c))&&r.some(c=>/debit|credit|amount|dr\b|cr\b/i.test(c)));if(hi<0)return;const H=R[hi].map(c=>String(c).toLowerCase());
        const cD=H.findIndex(c=>/date/.test(c)),cP=H.findIndex(c=>/particular|narration|description|details|ref|voucher|bill/.test(c)),cDr=H.findIndex(c=>/^debit|^dr\b|debit amount/.test(c)),cCr=H.findIndex(c=>/^credit|^cr\b|credit amount/.test(c));
        for(let i=hi+1;i<R.length;i++){const r=R[i];const d=mcDateCell(r[cD]);if(!d)continue;const dr=cDr>=0?mcNum(r[cDr]):0,cr=cCr>=0?mcNum(r[cCr]):0;if(!dr&&!cr)continue;L.push({d,text:String(cP>=0?r[cP]:r.join(' ')),dr,cr});}});
      if(!L.length){setErr('No lines with a date and a debit/credit were found in this file.');return;}
      // In the vendor's books our bills are debits (we owe them) and our payments are credits.
      const invs=(loadVendorInvoices(sid)||[]).filter(i=>i.vendorId===vid&&i.docNature!=='Performa Invoice');
      const pays=invs.flatMap(i=>(i.payments||[]).map(p=>({d:mcIso(p.paidDate||p.date),amt:Number(p.paidAmount)||0,inv:i.invoiceNo})));
      const from=L.map(x=>x.d).sort()[0],to=L.map(x=>x.d).sort().slice(-1)[0];
      const usedI=new Set(),usedP=new Set();const theirBillsMissing=[],theirPaysMissing=[];
      L.forEach(x=>{if(x.dr>0){const k=mcInvKey(x.text);const i=invs.find(i=>!usedI.has(i)&&mcInvKey(i.invoiceNo)&&k.includes(mcInvKey(i.invoiceNo)))||invs.find(i=>!usedI.has(i)&&Math.abs((Number(i.amount)||0)-x.dr)<=1&&Math.abs(mcDiff(mcIso(i.invoiceDate),x.d))<=7);
          if(i){usedI.add(i);if(Math.abs((Number(i.amount)||0)-x.dr)>1)theirBillsMissing.push({...x,note:'amount differs: ours '+MC_M(i.amount)});}else theirBillsMissing.push({...x,note:'invoice not entered here'});}
        else if(x.cr>0){const p=pays.find(p=>!usedP.has(p)&&Math.abs(p.amt-x.cr)<=1&&p.d&&Math.abs(mcDiff(p.d,x.d))<=7);if(p)usedP.add(p);else theirPaysMissing.push({...x,note:'payment not recorded here'});}});
      const oursMissing=invs.filter(i=>!usedI.has(i)&&mcIso(i.invoiceDate)>=from&&mcIso(i.invoiceDate)<=to);
      const paysMissing=pays.filter(p=>!usedP.has(p)&&p.d>=from&&p.d<=to);
      const theirBal=L.reduce((t,x)=>t+x.dr-x.cr,0);const ourBal=invs.reduce((t,i)=>t+(Number(i.amount)||0)-mcPaid(i),0);
      setRes({from,to,n:L.length,theirBillsMissing,theirPaysMissing,oursMissing,paysMissing,theirBal,ourBal});}catch(e){setErr('Could not read the file: '+e.message);}};
  return McCard({title:'📒 Vendor statement match',sub:'Ask the vendor for their ledger of your account (Excel), choose the vendor and upload it. Lists invoices or payments that are on one side only, and amounts that differ.',
    right:[h('select',{key:'v',className:'form-control',style:{width:'auto',maxWidth:230},value:vid,onChange:e=>{setVid(e.target.value);setRes(null);}},h('option',{value:''},'— choose vendor —'),vendors.map(v=>h('option',{key:v.id,value:v.id},v.name))),
      h('label',{key:'u',className:'btn btn-primary btn-sm',style:{cursor:'pointer',opacity:vid?1:.5}},'⬆ Upload their ledger',h('input',{type:'file',accept:'.xlsx,.xls,.csv',style:{display:'none'},disabled:!vid,onChange:e=>{const f=e.target.files&&e.target.files[0];if(f)load(f);e.target.value='';}}))],
    children:err?h('div',{style:{color:'var(--red)',fontSize:12.5}},err):!res?mcEmpty('The file is read here only — nothing is saved.'):h('div',null,
      mcStats([mcStat('Their balance',MC_M(res.theirBal)),mcStat('Our unpaid total',MC_M(res.ourBal)),mcStat('Difference',MC_M(res.theirBal-res.ourBal),Math.abs(res.theirBal-res.ourBal)>1?'var(--red)':'var(--green)','Their balance covers only the period in their file')]),
      mcTable(['Side','Date','Details','Amount','What to do'],[
        ...res.theirBillsMissing.map(x=>['Their bill',mcDmy(x.d),String(x.text).slice(0,50),MC_M(x.dr),x.note]),
        ...res.theirPaysMissing.map(x=>['Their receipt',mcDmy(x.d),String(x.text).slice(0,50),MC_M(x.cr),x.note]),
        ...res.oursMissing.map(i=>['Our bill',mcDmy(mcIso(i.invoiceDate)),i.invoiceNo,MC_M(i.amount),'not in their ledger — send them a copy']),
        ...res.paysMissing.map(p=>['Our payment',mcDmy(p.d),'against '+(p.inv||'—'),MC_M(p.amt),'not in their ledger — share the UTR'])],{right:[3]}))});
}
function VendorMasterCheck({sid}){
  const h=React.createElement;const V=(loadVendors(sid)||[]).filter(v=>v.status!=='Inactive');const issues=[];
  const norm=s=>String(s||'').toLowerCase().replace(/\b(m\/s|pvt|private|ltd|limited|llp|the)\b/g,'').replace(/[^a-z0-9]/g,'');
  V.forEach(v=>{const g=String(v.gst||'').toUpperCase().trim();
    if(g&&typeof isValidGSTINFormat==='function'&&!isValidGSTINFormat(g))issues.push([v.name,'GSTIN is not valid',g]);
    if(g&&v.pan&&g.slice(2,12)!==String(v.pan).toUpperCase())issues.push([v.name,'PAN does not match the GSTIN',v.pan+' vs '+g.slice(2,12)]);
    if(!v.pan&&!g)issues.push([v.name,'No PAN or GSTIN','TDS needs a PAN (else 20%)']);
    if(!(v.accountNo&&v.ifsc))issues.push([v.name,'No bank account / IFSC','Can’t go in a payment file']);
    if(v.msme==='Yes'&&!msmeNoOk(v.msmeNo))issues.push([v.name,'MSME without a valid Udyam number',v.msmeNo||'blank']);});
  const dupe=(key,label)=>{const m={};V.forEach(v=>{const k=key(v);if(k)(m[k]=m[k]||[]).push(v.name);});Object.entries(m).forEach(([k,n])=>{if(n.length>1)issues.push([n.join(' · '),label,k.length>20?'':k]);});};
  dupe(v=>norm(v.name),'Same vendor entered twice?');dupe(v=>String(v.gst||'').toUpperCase().trim(),'Same GSTIN on two vendors');dupe(v=>String(v.accountNo||'').replace(/\s/g,''),'Same bank account on two vendors');
  return McCard({title:'🔍 Vendor master check',sub:'Active vendors with details missing, wrong or repeated. Fix them in Vendors → Edit.',children:issues.length?mcTable(['Vendor','Problem','Details'],issues):mcEmpty('✓ All active vendors look complete.',true)});
}
function SpendWatchPanel({sid}){
  const h=React.createElement;const t=new Date();const ym=(y,m)=>y+'-'+String(m+1).padStart(2,'0');
  const months=[1,2,3,4].map(k=>{const d=new Date(t.getFullYear(),t.getMonth()-k,1);return ym(d.getFullYear(),d.getMonth());});// last full month first
  const vendors=loadVendors(sid)||[];const g={};
  (loadVendorInvoices(sid)||[]).forEach(i=>{if(!i||i.docNature==='Performa Invoice')return;const m=mcIso(i.invoiceDate).slice(0,7);if(!months.includes(m))return;const k=i.vendorId+'|'+(i.category||'');
    const e=g[k]=g[k]||{vid:i.vendorId,cat:i.category||'—',m:{},n:{}};e.m[m]=(e.m[m]||0)+(Number(i.taxable)||Number(i.amount)||0);e.n[m]=(e.n[m]||0)+1;});
  const rows=Object.values(g).map(e=>{const last=e.m[months[0]]||0;const prev=months.slice(1).map(m=>e.m[m]||0);const seen=prev.filter(Boolean);const avg=seen.length?seen.reduce((a,b)=>a+b,0)/seen.length:0;
    const perBill=e.n[months[0]]?last/e.n[months[0]]:0;const prevBills=months.slice(1).reduce((t,m)=>t+(e.n[m]||0),0);const prevPer=prevBills?months.slice(1).reduce((t,m)=>t+(e.m[m]||0),0)/prevBills:0;
    return{...e,last,avg,seen:seen.length,perBill,prevPer};}).filter(r=>r.seen>=2&&r.avg>=1000&&(r.last>r.avg*1.25||(r.perBill&&r.prevPer&&r.perBill>r.prevPer*1.15))).sort((a,b)=>(b.last-b.avg)-(a.last-a.avg));
  const vn=id=>{const v=vendors.find(x=>x.id===id);return v?v.name:id;};const [y,m]=months[0].split('-');
  return McCard({title:'📈 Spend & rate watch',sub:'Vendors whose invoices in '+MC_MON[Number(m)-1]+' '+y+' are 25%+ above their usual month, or whose average invoice went up 15%+ — a rate rise or extra quantity worth asking about. (Invoices don’t carry item rates, so this compares invoice amounts before GST.)',
    children:rows.length?mcTable(['Vendor','Category','Last month','Usual month','Change','Avg invoice now','Avg bill before'],rows.map(r=>[vn(r.vid),r.cat,MC_M(r.last),MC_M(r.avg),mcTag('+'+Math.round((r.last/r.avg-1)*100)+'%',r.last>r.avg*1.5?'red':'amber'),MC_M(r.perBill),MC_M(r.prevPer)]),{right:[2,3,4,5,6]}):mcEmpty('✓ No vendor’s spend or invoice size jumped last month.',true)});
}
function VendorChecksTab({salon,onNavTab}){
  const h=React.createElement;const sid=salon&&salon.id;if(sid==null)return null;
  return h('div',{className:'fade-in'},h('div',{className:'section-header'},h('div',null,h('div',{className:'page-title'},'Payables & Checks'),h('div',{className:'page-sub'},'What is due, MSME limits, payment run, GST and vendor matching — for '+mcName(salon)))),
    h(VendorAgeingPanel,{sid,onNavTab}),h(MsmePanel,{sid}),typeof TdsCheck==='function'&&h(TdsCheck,{sid}),h(Gstr2bPanel,{sid}),h(VendorStatementPanel,{sid}),h(VendorMasterCheck,{sid}),h(SpendWatchPanel,{sid}));
}

// ════════════ Bank ════════════
function mcSales(sid){return mcGet(sid,'salonos_daily_sales_collection_data',{})||{};}
function mcIsCashDep(r){return Number(r.credit)>0&&(r.nature==='Cash Deposit'||(!r.nature&&/cash\s*dep|\bcdm\b|by cash|csh\s*dep|cash-dep/i.test(String(r.description||''))));}
// Daily Sales “Bank Deposit” (cash taken to the bank) matched to Cash Deposit credits in the statement.
function mcCashDeposits(sid,days){
  const today=mcToday();const from=mcAdd(today,-(days||60));const S=mcSales(sid);
  const dse=Object.keys(S).filter(d=>d>=from&&d<=today&&Number((S[d]||{})[11])>0).sort().map(d=>({d,amt:Number(S[d][11])}));
  const bank=(bankRowsFor(sid)||[]).filter(mcIsCashDep).map(r=>({r,d:mcIso(r.transactionDate),amt:Number(r.credit)})).filter(x=>x.d&&x.d>=mcAdd(from,-3));
  const used=new Set();const hit=new Map();
  /* Exact amounts first for every day, so a near-amount guess never takes another day's own deposit. */
  dse.forEach(x=>{const b=bank.find(b=>!used.has(b)&&Math.abs(b.amt-x.amt)<=1&&mcDiff(x.d,b.d)>=0&&mcDiff(x.d,b.d)<=5);if(b){used.add(b);hit.set(x,[b,'ok']);}});
  dse.forEach(x=>{if(hit.has(x))return;const b=bank.find(b=>!used.has(b)&&mcDiff(x.d,b.d)>=0&&mcDiff(x.d,b.d)<=3);if(b){used.add(b);hit.set(x,[b,'differs']);}});
  const out=dse.map(x=>{const hb=hit.get(x);const b=hb?hb[0]:null;const age=mcDiff(x.d,today);return{...x,b,st:b?hb[1]:age<=2?'wait':'missing',age};});
  const extra=bank.filter(b=>!used.has(b)&&b.d>=from);
  return{list:out,extra};
}
function CashDepositCheck({sid}){
  const h=React.createElement;const {list,extra}=mcCashDeposits(sid,60);const miss=list.filter(x=>x.st==='missing'),dif=list.filter(x=>x.st==='differs');
  const L=list.slice().reverse();
  return McCard({title:'💵 Cash deposits reaching the bank',sub:'Each “Bank Deposit” entered in Daily Sales & Exp is looked for as a Cash Deposit credit in the statement within 5 days. Last 60 days.',children:
    list.length||extra.length?h('div',null,mcStats([mcStat('Deposits entered',list.length+' · '+MC_M(list.reduce((t,x)=>t+x.amt,0))),mcStat('Not found in bank',miss.length+' · '+MC_M(miss.reduce((t,x)=>t+x.amt,0)),miss.length?'var(--red)':'var(--green)'),
        mcStat('Amount differs',dif.length,dif.length?'#b45309':undefined),mcStat('In bank, not in Daily Sales',extra.length,extra.length?'#b45309':undefined)]),
      mcTable(['Deposit date','Amount (Daily Sales)','Bank date','Bank amount','Status'],[...L.map(x=>[mcDmy(x.d),MC_M(x.amt),x.b?mcDmy(x.b.d):'—',x.b?MC_M(x.b.amt):'—',
        x.st==='ok'?mcTag('✓ reached'+(x.b&&x.b.d!==x.d?' after '+mcDiff(x.d,x.b.d)+'d':''),'green'):x.st==='differs'?mcTag('differs by '+MC_M(x.b.amt-x.amt),'amber'):x.st==='wait'?mcTag('waiting','grey'):mcTag('not in bank · '+x.age+' days','red')]),
        ...extra.map(b=>[mcDmy(b.d),'—',mcDmy(b.d),MC_M(b.amt),mcTag('not entered in Daily Sales','amber')])],{right:[1,3]})):mcEmpty('No bank deposits entered in Daily Sales & Exp in the last 60 days.')});
}
// ── Cheque register ──
function mcCheques(sid){const v=mcGet(sid,'salonos_cheque_register',[]);return Array.isArray(v)?v:[];}
function mcChequeStatus(sid,list){
  const rows=(bankRowsFor(sid)||[]).filter(r=>Number(r.debit)>0).slice().sort((a,b)=>String(mcIso(a.transactionDate)).localeCompare(String(mcIso(b.transactionDate))));const used=new Set();const today=mcToday();const got=new Map();
  const amtOk=(r,c)=>Math.abs(Number(r.debit)-Number(c.amount))<=1&&mcIso(r.transactionDate)>=c.date;
  const live=list.filter(c=>c.status!=='cancelled');
  /* Cheque number first for every cheque, then (oldest cheque first) amount + a cheque / clearing narration. */
  live.forEach(c=>{const no=String(c.no||'').replace(/\D/g,'');if(no.length<4)return;const r=rows.find(r=>!used.has(r.id)&&amtOk(r,c)&&(String(r.refNo||'').replace(/\D/g,'').endsWith(no)||String(r.description||'').includes(no)));if(r){used.add(r.id);got.set(c,r);}});
  live.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).forEach(c=>{if(got.has(c))return;const r=rows.find(r=>!used.has(r.id)&&amtOk(r,c)&&/chq|cheque|clg|clearing/i.test(String(r.description||'')));if(r){used.add(r.id);got.set(c,r);}});
  return list.map(c=>{if(c.status==='cancelled')return{...c,st:'cancelled'};const r=got.get(c);
    if(r)return{...c,st:'cleared',on:mcIso(r.transactionDate)};const age=mcDiff(c.date,today);return{...c,st:age>90?'stale':'issued',age};});
}
function ChequeRegister({sid}){
  const h=React.createElement;const [k,setK]=useState(0);const list=mcChequeStatus(sid,mcCheques(sid));const [f,setF]=useState({no:'',date:mcToday(),payee:'',amount:''});
  const save=L=>{mcSet(sid,'salonos_cheque_register',L);setK(x=>x+1);};
  const add=()=>{if(mcRO(sid))return;if(!String(f.no).trim()||!(Number(f.amount)>0)||!f.payee.trim()){window.alert('Enter cheque no., payee and amount.');return;}
    save([...mcCheques(sid),{id:'CQ'+Date.now().toString(36),no:String(f.no).trim(),date:f.date,payee:f.payee.trim(),amount:Number(f.amount),status:'issued',by:(currentSessionUser()||{}).name||'',at:new Date().toISOString()}]);mcAudit(sid,'Cheque issued','Cheque '+f.no+' to '+f.payee+' '+MC_M(f.amount));setF({no:'',date:mcToday(),payee:'',amount:''});};
  const cancel=c=>{if(mcRO(sid))return;if(!window.confirm('Mark cheque '+c.no+' ('+c.payee+', '+MC_M(c.amount)+') as cancelled?'))return;save(mcCheques(sid).map(x=>x.id===c.id?{...x,status:'cancelled',cancelledOn:mcToday()}:x));mcAudit(sid,'Cheque cancelled','Cheque '+c.no);};
  /* A cheque entered by mistake (wrong number / amount) — remove it; it can be added again correctly. */
  const del=c=>{if(mcRO(sid))return;if(!window.confirm('Delete cheque '+c.no+' ('+c.payee+', '+MC_M(c.amount)+') entered by mistake? Use Cancel instead for a cheque that was really issued.'))return;save(mcCheques(sid).filter(x=>x.id!==c.id));mcAudit(sid,'Cheque deleted','Cheque '+c.no+' '+c.payee+' '+MC_M(c.amount));};
  const pend=list.filter(c=>c.st==='issued'||c.st==='stale');const stale=list.filter(c=>c.st==='stale');
  const inp=(key,ph,ext)=>h('input',{className:'form-control',style:{width:ext&&ext.w||120},placeholder:ph,type:ext&&ext.type||'text',value:f[key],onChange:e=>setF(x=>({...x,[key]:e.target.value}))});
  return McCard({title:'🧾 Cheque register',sub:'Note each cheque you issue. It clears by itself when the bank debit appears (cheque no. or amount). Older than 90 days and not cleared = stale: cancel or reissue it.',children:h('div',{key:k},
    h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',marginBottom:10}},inp('no','Cheque no.',{w:110}),inp('date','',{type:'date',w:150}),inp('payee','Payee',{w:190}),inp('amount','Amount',{type:'number',w:110}),h('button',{className:'btn btn-primary btn-sm',onClick:add},'＋ Add cheque')),
    mcStats([mcStat('Not cleared',pend.length+' · '+MC_M(pend.reduce((t,c)=>t+Number(c.amount),0)),pend.length?'#b45309':undefined),mcStat('Stale (90+ days)',stale.length,stale.length?'var(--red)':undefined),mcStat('Cleared',list.filter(c=>c.st==='cleared').length,'var(--green)')]),
    list.length?mcTable(['Cheque','Issued','Payee','Amount','Status',''],list.slice().reverse().map(c=>[c.no,mcDmy(c.date),c.payee,MC_M(c.amount),
      c.st==='cleared'?mcTag('✓ cleared '+mcDmy(c.on),'green'):c.st==='cancelled'?mcTag('cancelled','grey'):c.st==='stale'?mcTag('stale · '+c.age+' days','red'):mcTag('not cleared · '+c.age+' days','amber'),
      c.st==='issued'||c.st==='stale'?h('span',{style:{display:'flex',gap:4}},h('button',{className:'btn btn-ghost btn-sm',onClick:()=>cancel(c)},'Cancel'),h('button',{className:'btn btn-ghost btn-sm','data-cq-del':c.id,title:'Entered by mistake',onClick:()=>del(c)},'Delete')):'']),{right:[3]}):mcEmpty('No cheques noted yet.'))});
}
// ── 30-day cash forecast ──
function mcBankBalance(sid){const rows=bankRowsFor(sid)||[];try{if(typeof mbLatestBalance==='function'){const b=mbLatestBalance(sid,rows);if(b)return b;}}catch(e){}
  const L=rows.map(r=>({iso:mcIso(r.transactionDate),b:r.closingBalance})).filter(x=>x.iso&&x.b!==''&&x.b!=null&&!isNaN(mcNum(x.b))).sort((a,b)=>a.iso.localeCompare(b.iso));return L.length?{b:mcNum(L[L.length-1].b),iso:L[L.length-1].iso}:null;}
function mcForecast(sid){
  const today=mcToday();const end=mcAdd(today,30);const out=[];
  const overdue=[];const advLeft={...(typeof vendorAdvancesFor==='function'?vendorAdvancesFor(sid):{})};const bills=mcOpenBills(sid).sort((a,b)=>a.dueIso.localeCompare(b.dueIso));
  const billVendors=new Set();const billCats=new Set();
  bills.forEach(b=>{/* an advance already paid to the vendor is set off against its bills, oldest due first */
    const vid=b.vendor?b.vendor.id:b.inv.vendorId;const a=Math.min(advLeft[vid]||0,b.bal);if(a>0){advLeft[vid]-=a;b={...b,bal:Math.round((b.bal-a)*100)/100};}if(b.bal<=0.5)return;
    if(b.vendor)billVendors.add(String(b.vendor.name).toLowerCase());if(b.inv.category)billCats.add(String(b.inv.category).toLowerCase());
    const na=typeof invoiceNeedsApproval==='function'&&invoiceNeedsApproval(b.inv,sid);
    const x={d:b.dueIso<today?today:b.dueIso,what:'Vendor invoice '+(b.inv.invoiceNo||'')+' — '+(b.vendor?b.vendor.name:'')+(a>0?' (after advance '+MC_M(a)+')':'')+(na?' · awaiting approval':''),amt:b.bal,kind:'Vendor'};if(b.dueIso<today)overdue.push({...x,kind:'Vendor (overdue)'});else if(b.dueIso<=end)out.push(x);});
  try{(allDueItemsFor(sid)||[]).forEach(d=>{if(!d||d.paid||d.status==='done'||!(Number(d.amount)>0))return;const due=mcIso(d.dueDate||d.due);if(!due||due>end)return;if(/vendor/i.test(String(d.type||d.category||''))||/^vendor|^vinv/i.test(String(d.id||'')))return;
    out.push({d:due<today?today:due,what:String(d.label||d.title||d.type||'Due')+(d.period?' '+d.period:''),amt:Number(d.amount),kind:'Statutory / salary'});});}catch(e){}
  try{const t=new Date();(bankRecurringExpected(sid,t.getFullYear(),t.getMonth())||[]).forEach(r=>{if(r.pendingId||/vendor/i.test(r.nature))return;
    /* Salary and statutory payments come from the dues above, and a payee with an open bill from the bills — not twice. */
    if(/^(Salary|Incentive|Daily Incentive|Advance Salary)$/.test(r.nature)||/\b(PF|EPF|ESI|ESIC|TDS|GST|Professional Tax|PT)\b/i.test(r.nature))return;
    const who=String(r.who||'').toLowerCase();if(billCats.has(String(r.nature).toLowerCase())||[...billVendors].some(v=>v&&(who.includes(v)||v.includes(who))))return;const d=mcAdd(today.slice(0,8)+'01',r.day-1);out.push({d:d<today?today:d,what:'Usual '+r.nature+' — '+String(r.who).slice(0,30),amt:r.amount,kind:'Recurring'});});}catch(e){}
  const rows=bankRowsFor(sid)||[];const from=mcAdd(today,-30);const inc=rows.filter(r=>{const i=mcIso(r.transactionDate);return i>=from&&i<=today&&Number(r.credit)>0&&/Settlement|Cash Deposit|Collection/.test(String(r.nature||''));}).reduce((t,r)=>t+Number(r.credit),0);
  return{out:out.sort((a,b)=>a.d.localeCompare(b.d)),overdue,inPerDay:inc/30,bal:mcBankBalance(sid)};
}
function CashForecast({sid}){
  const h=React.createElement;const F0=mcForecast(sid);const [withOd,setWithOd]=useState(false);const F={...F0,out:withOd?F0.overdue.concat(F0.out):F0.out};const today=mcToday();const B=F.bal?F.bal.b:0;const odT=F0.overdue.reduce((t,x)=>t+x.amt,0);
  const weeks=[[0,7],[8,14],[15,21],[22,30]].map(([a,b])=>{const o=F.out.filter(x=>{const n=mcDiff(today,x.d);return n>=a&&n<=b;}).reduce((t,x)=>t+x.amt,0);return{a,b,o,i:F.inPerDay*(b-a+1)};});
  let run=B;const W=weeks.map(w=>{run=run-w.o+w.i;return{...w,end:run};});const low=W.find(w=>w.end<0);
  return McCard({title:'🔮 Cash forecast — next 30 days',sub:'Bank balance today, minus invoices, dues and usual payments coming up, plus money usually coming in (card/UPI settlements and cash deposits, last 30 days’ average).',children:
    !F.bal?mcEmpty('No closing balance in the statement yet — upload a statement with a balance column.'):h('div',null,
      low?h('div',{style:{background:'rgba(220,38,38,.08)',border:'1px solid rgba(220,38,38,.3)',borderRadius:8,padding:'8px 12px',marginBottom:10,fontSize:12.5,color:'var(--red)'}},'⚠ The balance may go below zero around days '+low.a+'–'+low.b+' ('+MC_M(low.end)+'). Arrange funds or move payments.'):null,
      mcStats([mcStat('Bank balance ('+mcDmy(F.bal.iso)+')',MC_M(B)),mcStat('Going out (30 days)',MC_M(F.out.reduce((t,x)=>t+x.amt,0)),'var(--red)'),mcStat('Usually coming in',MC_M(F.inPerDay*30),'var(--green)'),mcStat('Invoices already overdue',F0.overdue.length+' · '+MC_M(odT),odT?'#b45309':undefined,'Not paid by their due date — not counted unless ticked below'),mcStat('Expected on day 30',MC_M(W[3].end),W[3].end<0?'var(--red)':undefined)]),
      F0.overdue.length?h('label',{style:{display:'flex',gap:6,alignItems:'center',fontSize:12.5,marginBottom:8,cursor:'pointer'}},h('input',{type:'checkbox',checked:withOd,onChange:e=>setWithOd(e.target.checked)}),'Also pay the '+F0.overdue.length+' overdue invoices ('+MC_M(odT)+') this week — check Vendors → Payables first, some may already be paid but not linked'):null,
      mcTable(['Days','Going out','Coming in (usual)','Balance at end'],W.map(w=>['Day '+w.a+'–'+w.b,MC_M(w.o),MC_M(w.i),h('b',{style:{color:w.end<0?'var(--red)':undefined}},MC_M(w.end))]),{right:[1,2,3],max:200}),
      F.out.length?h('details',{style:{marginTop:8}},h('summary',{style:{cursor:'pointer',fontSize:12.5}},'What is going out ('+F.out.length+')'),mcTable(['Date','What','Type','Amount'],F.out.map(x=>[mcDmy(x.d),x.what,x.kind,MC_M(x.amt)]),{right:[3]})):null)});
}
// ── Bank reconciliation statement ──
function BankBrs({sid,salon}){
  const h=React.createElement;const t=new Date();const pm=new Date(t.getFullYear(),t.getMonth()-1,1);
  const [ym,setYm]=useState(pm.getFullYear()+'-'+String(pm.getMonth()+1).padStart(2,'0'));const [k,setK]=useState(0);
  const [y,m]=ym.split('-').map(Number);const end=ym+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0');
  const rows=bankRowsFor(sid)||[];const bal=(()=>{try{if(typeof mbLatestBalance==='function')return mbLatestBalance(sid,rows,end);}catch(e){}return null;})();
  const un=typeof unmappedBankLinesFor==='function'?unmappedBankLinesFor(sid,y,m-1,rows):[];
  const chq=mcChequeStatus(sid,mcCheques(sid)).filter(c=>c.date<=end&&c.st!=='cancelled'&&!(c.st==='cleared'&&c.on<=end));
  /* cash in transit: any deposit up to month end not credited by then (an earlier month's too) */
  const dep=mcCashDeposits(sid,400).list.filter(x=>x.d<=end&&!(x.b&&x.b.d<=end));
  const depT=dep.reduce((s,x)=>s+x.amt,0),chqT=chq.reduce((s,c)=>s+Number(c.amount),0);const books=bal?bal.b+depT-chqT:null;
  const so=(mcGet(sid,'salonos_brs_signoff',{})||{})[ym];
  const isSA=typeof isSuperAdminUser==='function'&&isSuperAdminUser(currentSessionUser());

  /* Signed off, but the bank balance or the unmapped lines have changed since. */
  const changed=so&&((so.bank!=null&&bal&&Math.abs(so.bank-bal.b)>0.5)||(so.unmapped!=null&&so.unmapped!==un.length));
  const reopen=()=>{if(!isSA){window.alert('Only a Super Admin can reopen a signed-off BRS.');return;}if(!window.confirm('Reopen the BRS of '+ym+' for a fresh sign-off?'))return;const all=mcGet(sid,'salonos_brs_signoff',{})||{};delete all[ym];mcSet(sid,'salonos_brs_signoff',all);mcAudit(sid,'BRS reopened',ym);setK(x=>x+1);};
  const sign=()=>{if(mcRO(sid))return;if(un.length&&!window.confirm(un.length+' line(s) of this month are still unmapped. Sign off anyway?'))return;const all=mcGet(sid,'salonos_brs_signoff',{})||{};const u=currentSessionUser()||{};all[ym]={by:u.name||u.email||'',at:new Date().toISOString(),bank:bal?bal.b:null,books,unmapped:un.length};mcSet(sid,'salonos_brs_signoff',all);mcAudit(sid,'BRS signed off',ym+' bank '+MC_M(bal?bal.b:0));setK(x=>x+1);};
  const print=()=>{const tr=(a,b,c)=>'<tr><td>'+a+'</td><td>'+(b||'')+'</td><td style="text-align:right">'+(c||'')+'</td></tr>';const w=window.open('','_blank');if(!w)return;
    w.document.write('<html><head><title>BRS '+ym+'</title><style>body{font-family:Arial;padding:24px;font-size:13px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px 8px}h2{margin:0}</style></head><body><h2>Bank Reconciliation Statement</h2><p>'+mcEsc(mcName(salon))+' — as on '+mcDmy(end)+'</p><table>'
      +tr('<b>Balance as per bank statement</b>','',bal?MC_M(bal.b):'—')+tr('Add: cash deposited, not yet credited by the bank',dep.map(x=>mcDmy(x.d)+' '+MC_M(x.amt)).join(', '),MC_M(depT))+tr('Less: cheques issued, not yet presented',mcEsc(chq.map(c=>c.no+' '+c.payee+' '+MC_M(c.amount)).join(', ')),MC_M(chqT))
      +tr('<b>Balance as per books</b>','',books!=null?MC_M(books):'—')+tr('Unmapped bank lines this month',String(un.length),MC_M(un.reduce((s,x)=>s+x.credit-x.debit,0)))+'</table><br><p>Prepared by: ________________ &nbsp;&nbsp; Checked by: '+(so?mcEsc(so.by)+' on '+new Date(so.at).toLocaleDateString('en-GB'):'________________')+'</p></body></html>');w.document.close();w.print();};
  return McCard({title:'⚖ Bank reconciliation statement (BRS)',sub:'Bank balance at month end, adjusted for cash in transit and cheques not yet presented, with the month’s unmapped lines. Print it and sign it off each month.',
    right:[h('input',{key:'m',type:'month',className:'form-control',style:{width:160},value:ym,onChange:e=>e.target.value&&setYm(e.target.value)}),h('button',{key:'p',className:'btn btn-ghost btn-sm',onClick:print},'🖨 Print'),
      so?h('span',{key:'s',style:{display:'flex',gap:6,alignItems:'center'}},mcTag(changed?'⚠ changed since sign-off by '+so.by:'✓ signed off by '+so.by,changed?'amber':'green'),isSA?h('button',{className:'btn btn-ghost btn-sm','data-brs-reopen':'1',onClick:reopen},'Reopen'):null):h('button',{key:'s',className:'btn btn-primary btn-sm',onClick:sign},'✓ Sign off')],
    children:h('div',{key:k},changed?h('div',{'data-brs-changed':'1',style:{fontSize:12.5,color:'#b45309',marginBottom:8}},'⚠ Since the sign-off'+(so.bank!=null&&bal&&Math.abs(so.bank-bal.b)>0.5?' the bank balance moved from '+MC_M(so.bank)+' to '+MC_M(bal.b):'')+(so.unmapped!=null&&so.unmapped!==un.length?(so.bank!=null&&bal&&Math.abs(so.bank-bal.b)>0.5?' and':'')+' unmapped lines went from '+so.unmapped+' to '+un.length:'')+' — check and sign off again (a Super Admin can reopen it).'):null,mcTable(['','Details','Amount'],[['Balance as per bank statement',bal?'last balance on or before '+mcDmy(end):'no balance in the statement',bal?MC_M(bal.b):'—'],
      ['Add: cash deposited, not yet in the bank',dep.length?dep.map(x=>mcDmy(x.d)+' '+MC_M(x.amt)).join(', '):'none',MC_M(depT)],['Less: cheques not yet presented',chq.length?chq.map(c=>c.no+' '+c.payee).join(', '):'none',MC_M(chqT)],
      {cells:[h('b',null,'Balance as per books'),'',h('b',null,books!=null?MC_M(books):'—')]},{cells:['Unmapped lines this month',un.length?un.length+' line(s) — map them in All lines':'✓ none',un.length?MC_M(un.reduce((s,x)=>s+x.credit-x.debit,0)):'—'],__bg:un.length?'rgba(217,119,6,.07)':undefined}],{right:[2]}))});
}
// ── Transfers between outlets ──
function mcTransferPairs(sid){
  const today=mcToday();const from=mcAdd(today,-120);const open=r=>r&&(!r.nature||r.nature==='Transfer')&&!r.transferPair;const mine=(bankRowsFor(sid)||[]).filter(r=>open(r)&&mcIso(r.transactionDate)>=from);
  const others=(typeof bankOtherOutlets==='function'?bankOtherOutlets(sid):[]).map(s=>({s,rows:(bankRowsFor(s.id)||[]).filter(r=>open(r)&&mcIso(r.transactionDate)>=mcAdd(from,-3))}));
  const used=new Set();const out=[];
  mine.forEach(r=>{const out1=Number(r.debit)>0;const amt=out1?Number(r.debit):Number(r.credit);if(!(amt>0))return;const d=mcIso(r.transactionDate);
    /* Same amount on the other side within 2 days; the closest date wins, and a narration naming a transfer / the other outlet is marked. */
    let best=null;for(const o of others){o.rows.forEach(x=>{if(used.has(o.s.id+'|'+x.id)||Math.abs((out1?Number(x.credit):Number(x.debit))-amt)>0.5)return;const gap=Math.abs(mcDiff(d,mcIso(x.transactionDate)));if(gap>2)return;
      if(!best||gap<best.gap)best={x,o:o.s,gap};});}
    if(best){used.add(best.o.id+'|'+best.x.id);const nm=mcName(best.o).toLowerCase().split(/\s+/).filter(w=>w.length>3);const txt=(String(r.description||'')+' '+String(best.x.description||'')).toLowerCase();
      out.push({r,x:best.x,o:best.o,out:out1,amt,hint:/self|own a\/?c|transfer|trf|inter/i.test(txt)||nm.some(w=>txt.includes(w))});}});
  return out;
}
function TransferPairs({sid}){
  const h=React.createElement;const [k,setK]=useState(0);const L=mcTransferPairs(sid);
  const mark=p=>{const ym1=mcIso(p.r.transactionDate).slice(0,7),ym2=mcIso(p.x.transactionDate).slice(0,7);
    if(typeof rcLocked==='function'&&(rcLocked(sid,ym1)||rcLocked(p.o.id,ym2))){window.alert('One of these months is signed off — reopen it first.');return;}
    {const ob=typeof bankOtherLineBlocker==='function'?bankOtherLineBlocker(p.o.id,(bankRowsFor(p.o.id)||[]).find(x=>x.id===p.x.id)):'';if(ob){window.alert('The line of '+mcName(p.o)+' can’t be changed — '+ob+'.');return;}}
    const gx=typeof bankRowGuard==='function'?bankRowGuard(sid,(bankRowsFor(sid)||[]).find(x=>x.id===p.r.id)||p.r,'Transfer','mark it as a transfer'):{};if(gx===null)return;
    if(!window.confirm('Mark both lines as Transfer?\n\n'+mcDmy(mcIso(p.r.transactionDate))+' '+(p.out?'paid out ':'received ')+MC_M(p.amt)+' here\n'+mcDmy(mcIso(p.x.transactionDate))+' '+(p.out?'received in ':'paid out of ')+mcName(p.o)))return;
    try{journalBankMapping(sid,p.r,'Transfer pair');journalBankMapping(p.o.id,p.x,'Transfer pair');}catch(e){}
    saveBankLineMapping(sid,p.r.id,{nature:'Transfer',transferPair:p.o.id+'|'+p.x.id,...(gx||{})});saveBankLineMapping(p.o.id,p.x.id,{nature:'Transfer',transferPair:sid+'|'+p.r.id});
    mcAudit(sid,'Transfer paired',MC_M(p.amt)+' with '+mcName(p.o));setK(x=>x+1);};
  return McCard({title:'🔁 Transfers between outlets',sub:'A payment out of this outlet’s account and the same amount received by another outlet you can see, within 2 days (lines with no Nature or Transfer). “Amount only” pairs share just the amount and date — compare both narrations before marking.',children:h('div',{key:k},
    L.length?mcTable(['Date','Here','Amount','Other outlet','Their date','Narration here','Their narration',''],L.map(p=>[mcDmy(mcIso(p.r.transactionDate)),p.out?'Paid out':'Received',MC_M(p.amt),h('span',null,mcName(p.o),p.hint?' ':'',p.hint?mcTag('likely','green'):mcTag('amount only','amber')),mcDmy(mcIso(p.x.transactionDate)),String(p.r.description||'').slice(0,40),String(p.x.description||'').slice(0,40),
      h('button',{className:'btn btn-primary btn-sm',onClick:()=>mark(p)},'✓ Mark as transfer')]),{right:[2]}):mcEmpty('No matching transfers found in the last 120 days.'))});
}
function BankChecksPanel({sid,salon}){const h=React.createElement;return h('div',null,h(CashDepositCheck,{sid}),h(CashForecast,{sid}),h(BankBrs,{sid,salon}),h(ChequeRegister,{sid}),h(TransferPairs,{sid}));}
// ── All lines: change many lines at once ──
function BankBulkBar({sid,ids,rows,natures,update,onDone}){
  const h=React.createElement;const [nat,setNat]=useState('');const [ven,setVen]=useState('');const vendors=(loadVendors(sid)||[]).filter(v=>v.status!=='Inactive').sort((a,b)=>a.name.localeCompare(b.name));
  const apply=()=>{if(!nat&&!ven)return;const L=rows.filter(r=>ids.includes(r.id));
    if(!window.confirm('Change '+L.length+' line(s)?'+(nat?'\nNature → '+nat:'')+(ven?'\nVendor → '+ven:'')+'\n\nEach can be undone from Reconcile → Recent changes.'))return;
    L.forEach(r=>{try{journalBankMapping(sid,r,'Bulk: '+(nat||'')+(ven?' · '+ven:''));}catch(e){}if(nat){update(r.id,'nature',nat);if(r.aiTagged)update(r.id,'aiTagged',false);}if(ven)update(r.id,'vendorOverride',ven);});
    mcAudit(sid,'Bulk change',L.length+' bank lines'+(nat?' → '+nat:'')+(ven?' · '+ven:''));if(onDone)onDone();};
  return h('span',{style:{display:'inline-flex',gap:6,alignItems:'center',flexWrap:'wrap',padding:'3px 8px',border:'1px solid var(--accent)',borderRadius:8,background:'rgba(47,95,224,.06)'}},
    h('b',{style:{fontSize:12}},'Change '+ids.length+' lines:'),
    h('select',{className:'form-control',style:{width:'auto',fontSize:12,padding:'3px 6px'},value:nat,onChange:e=>setNat(e.target.value)},h('option',{value:''},'Nature…'),natures.filter(Boolean).map(n=>h('option',{key:n,value:n},n))),
    h('select',{className:'form-control',style:{width:'auto',maxWidth:180,fontSize:12,padding:'3px 6px'},value:ven,onChange:e=>setVen(e.target.value)},h('option',{value:''},'Vendor…'),vendors.map(v=>h('option',{key:v.id,value:v.name},v.name))),
    h('button',{className:'btn btn-primary btn-sm',disabled:!nat&&!ven,onClick:apply},'Apply'));
}

// ════════════ Collection ════════════
const MC_PROV=[['Pine Labs',/pine/i],['Razorpay',/razorpay|rzp/i],['Paytm',/paytm/i],['PhonePe',/phonepe/i],['BharatPe',/bharatpe/i],['Mswipe',/mswipe/i],['Ezetap',/ezetap|razorpay pos/i],['Innoviti',/innoviti/i],['HDFC',/hdfc/i],['ICICI',/icici/i],['Axis',/axis/i],['SBI',/sbi|state bank/i],['Kotak',/kotak/i],['Yes Bank',/yes ?bank/i]];
function mcProvider(desc){if(/^UPI\/CR\//i.test(String(desc||'').trim()))return'Direct UPI';const x=MC_PROV.find(([,re])=>re.test(String(desc||'')));return x?x[0]:'Other';}
// Sales by mode for a day — POS (Cradlee) when imported, else Daily Sales & Exp.
function mcDaySales(sid,cmpByIso,iso){const r=cmpByIso[iso];if(!r)return null;const s=r.hasC?r.c:r.e;return{cash:s.cash,card:s.card,upi:s.upi,src:r.hasC?'POS':'Daily Sales',pos:r.ct,dse:r.et,hasC:r.hasC,hasD:r.hasD};}
function mcCmpMap(sid,from,to){const m={};let d=new Date(from.slice(0,7)+'-01T00:00:00');const e=new Date(to+'T00:00:00');
  while(d<=e){try{(collectionComparisonRowsFor(sid,d.getFullYear(),d.getMonth())||[]).forEach(r=>{m[r.iso]=r;});}catch(x){}d=new Date(d.getFullYear(),d.getMonth()+1,1);}return m;}
function mcSettled(sid,from,to){const m={};(bankRowsFor(sid)||[]).forEach(r=>{if(!(Number(r.credit)>0)||!/^(Card|UPI) Settlement$/.test(String(r.nature||'')))return;const d=mcIso(r.cradleeDate)||mcIso(r.transactionDate);if(!d||d<from||d>to)return;
  const e=m[d]=m[d]||{card:0,upi:0,prov:{}};const k=r.nature==='Card Settlement'?'card':'upi';e[k]+=Number(r.credit);const p=mcProvider(r.description);e.prov[p]=(e.prov[p]||0)+Number(r.credit);});return m;}
// Last date the bank statement covers — days after it are “statement not uploaded”, not short.
function mcLastStmt(sid){return(bankRowsFor(sid)||[]).map(r=>mcIso(r.transactionDate)).filter(Boolean).sort().slice(-1)[0]||'';}
function mcMdr(sid){const v=mcGet(sid,'salonos_mdr_agreed',{});return{card:v.card!=null?Number(v.card):2,upi:v.upi!=null?Number(v.upi):0};}
function SettlementTracker({sid}){
  const h=React.createElement;const today=mcToday();const [days,setDays]=useState(30);const from=mcAdd(today,-days);
  const cmp=mcCmpMap(sid,from,today);const set=mcSettled(sid,from,mcAdd(today,5));const mdr=mcMdr(sid);const last=mcLastStmt(sid);
  const list=[];for(let d=mcAdd(today,-1);d>=from;d=mcAdd(d,-1)){const s=mcDaySales(sid,cmp,d);if(!s||!(s.card+s.upi))continue;const st=set[d]||{card:0,upi:0,prov:{}};
    const expCard=s.card*(1-mdr.card/100),expUpi=s.upi*(1-mdr.upi/100);const gap=(expCard+expUpi)-(st.card+st.upi);const age=mcDiff(d,today);
    list.push({d,s,st,gap,age,status:Math.abs(gap)<=Math.max(10,(s.card+s.upi)*0.005)?'ok':gap<0?'over':(!last||mcAdd(d,2)>last)&&!(st.card+st.upi)?'nostmt':age<=2?'wait':'short'});}
  const short=list.filter(x=>x.status==='short');const prov={};Object.values(set).forEach(e=>Object.entries(e.prov).forEach(([p,a])=>{prov[p]=(prov[p]||0)+a;}));
  return McCard({title:'💳 Card / UPI settlement tracker',sub:'Card and UPI sales of each day (POS if imported, else Daily Sales) against the settlements credited for that sale date (bank line “Date as per Cradlee”), after the agreed charges. Settlements usually arrive in 1–2 days.',
    right:h('select',{className:'form-control',style:{width:'auto'},value:days,onChange:e=>setDays(Number(e.target.value))},[15,30,60,90].map(n=>h('option',{key:n,value:n},'Last '+n+' days'))),
    children:list.length?h('div',null,last&&last<mcAdd(today,-3)?h('div',{style:{fontSize:12.5,color:'#b45309',marginBottom:8}},'⚠ The bank statement is uploaded only up to '+mcDmy(last)+' — upload the newer statement to check later days.'):null,mcStats([mcStat('Card + UPI sales',MC_M(list.reduce((t,x)=>t+x.s.card+x.s.upi,0))),mcStat('Settled',MC_M(list.reduce((t,x)=>t+x.st.card+x.st.upi,0)),'var(--green)'),
        mcStat('Short / not settled',short.length+' days · '+MC_M(short.reduce((t,x)=>t+x.gap,0)),short.length?'var(--red)':'var(--green)'),
        Object.keys(prov).length?mcStat('Settled by',Object.entries(prov).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([p,a])=>p+' '+MC_M(a)).join(' · ')):null]),
      mcTable(['Sale date','Source','Card sale','UPI sale','Settled card','Settled UPI','Gap after charges','Status'],list.map(x=>({cells:[mcDmy(x.d),x.s.src,MC_M(x.s.card),MC_M(x.s.upi),MC_M(x.st.card),MC_M(x.st.upi),MC_M(x.gap),
        x.status==='ok'?mcTag('✓ settled','green'):x.status==='nostmt'?mcTag('statement not uploaded','grey'):x.status==='wait'?mcTag('waiting','grey'):x.status==='over'?mcTag('more than expected','amber'):mcTag('short · '+x.age+' days','red')],__bg:x.status==='short'?'rgba(220,38,38,.05)':undefined})),{right:[2,3,4,5,6]})):mcEmpty('No card or UPI sales in this period.')});
}
function ChargeCheck({sid}){
  const h=React.createElement;const [k,setK]=useState(0);const mdr=mcMdr(sid);const [card,setCard]=useState(String(mdr.card));const [upi,setUpi]=useState(String(mdr.upi));
  const last=mcLastStmt(sid);const t=new Date();const months=[0,1,2,3,4,5].map(i=>{const d=new Date(t.getFullYear(),t.getMonth()-i,1);return{y:d.getFullYear(),m:d.getMonth()};});
  const rows=months.map(({y,m})=>{const ym=y+'-'+String(m+1).padStart(2,'0');const end=ym+'-'+String(new Date(y,m+1,0).getDate()).padStart(2,'0');let cs=0,us=0;
    try{(collectionComparisonRowsFor(sid,y,m)||[]).forEach(r=>{const s=r.hasC?r.c:r.e;cs+=s.card;us+=s.upi;});}catch(e){}const st=mcSettled(sid,ym+'-01',end);let cc=0,uu=0;Object.values(st).forEach(e=>{cc+=e.card;uu+=e.upi;});
    const full=!!last&&last>=mcAdd(end,2)&&(bankRowsFor(sid)||[]).some(r=>mcIso(r.transactionDate).startsWith(ym));
    return{ym,y,m,cs,us,cc,uu,full,cp:full&&cs?(cs-cc)/cs*100:null,up:full&&us?(us-uu)/us*100:null};}).filter(r=>r.cs||r.us);
  const save=()=>{mcSet(sid,'salonos_mdr_agreed',{card:Number(card)||0,upi:Number(upi)||0});mcAudit(sid,'Charge rates set','Card '+card+'% · UPI '+upi+'%');setK(x=>x+1);};
  const flag=(p,a)=>p==null?'—':h('span',{style:{color:p>a+0.3?'var(--red)':p<-0.5?'#b45309':'var(--green)',fontWeight:600}},(Math.round(p*100)/100)+'%');
  return McCard({title:'🏷 Charge (MDR) check',sub:'Charges actually taken = sales − settlements, as a % of sales, against the rate agreed with your card / UPI provider. Red = charged more than agreed (+0.3%). A month whose settlements are not all in yet looks high.',
    right:[h('span',{key:'a',style:{fontSize:12}},'Agreed: card'),h('input',{key:'c',type:'number',step:'0.01',className:'form-control',style:{width:80},value:card,onChange:e=>setCard(e.target.value)}),h('span',{key:'b',style:{fontSize:12}},'% · UPI'),
      h('input',{key:'u',type:'number',step:'0.01',className:'form-control',style:{width:80},value:upi,onChange:e=>setUpi(e.target.value)}),h('span',{key:'p',style:{fontSize:12}},'%'),h('button',{key:'s',className:'btn btn-ghost btn-sm',disabled:Number(card)===mdr.card&&Number(upi)===mdr.upi,onClick:save},'Save rates')],
    children:h('div',{key:k},rows.length?mcTable(['Month','Card sales','Card settled','Card charges','UPI sales','UPI settled','UPI charges'],rows.map(r=>[MC_MON[r.m]+' '+r.y+(r.full?'':' '),MC_M(r.cs),MC_M(r.cc),r.full?flag(r.cp,mdr.card):mcTag('statement not complete','grey'),MC_M(r.us),MC_M(r.uu),r.full?flag(r.up,mdr.upi):mcTag('statement not complete','grey')]),{right:[1,2,3,4,5,6]}):mcEmpty('No card or UPI sales in the last 6 months.'))});
}
function ThreeWayCalendar({sid}){
  const h=React.createElement;const t=new Date();const [ym,setYm]=useState(t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0'));const [sel,setSel]=useState(null);
  const [y,m]=ym.split('-').map(Number);let rows=[];try{rows=collectionComparisonRowsFor(sid,y,m-1)||[];}catch(e){}const end=ym+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0');
  const set=mcSettled(sid,ym+'-01',end);const mdr=mcMdr(sid);const today=mcToday();const last=mcLastStmt(sid);
  const cell=r=>{const st=set[r.iso]||{card:0,upi:0};const s=r.hasC?r.c:r.e;const cu=s.card+s.upi;const bank=st.card+st.upi;const exp=s.card*(1-mdr.card/100)+s.upi*(1-mdr.upi/100);
    const posOk=!r.hasC||!r.hasD||Math.abs(r.ct-r.et)<=50;const bankOk=!cu||Math.abs(exp-bank)<=Math.max(10,cu*0.005);const future=r.iso>=today;const age=mcDiff(r.iso,today);
    const noSt=(!last||mcAdd(r.iso,2)>last)&&!bank;const col=future||(!r.hasC&&!r.hasD)?'grey':noSt&&posOk?'grey':posOk&&bankOk?'green':!bankOk&&posOk&&age<=2?'amber':'red';return{st,s,cu,bank,exp,posOk,bankOk,col,noSt};};
  const first=new Date(y,m-1,1).getDay();const C={green:'rgba(22,163,74,.16)',amber:'rgba(217,119,6,.18)',red:'rgba(220,38,38,.16)',grey:'var(--bg3)'};
  const selR=sel&&rows.find(r=>r.iso===sel);const sc=selR&&cell(selR);
  return McCard({title:'🗓 Three-way day check — POS · Daily Sales · Bank',sub:'Green: POS and Daily Sales agree and card/UPI reached the bank. Amber: bank settlement still on its way. Red: something differs — click the day.',
    right:h('input',{type:'month',className:'form-control',style:{width:160},value:ym,onChange:e=>{if(e.target.value){setYm(e.target.value);setSel(null);}}}),
    children:h('div',null,h('div',{style:{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:4,maxWidth:760}},
      ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>h('div',{key:d,style:{fontSize:11,fontWeight:700,color:'var(--text3)',textAlign:'center'}},d)),
      Array.from({length:first}).map((_,i)=>h('div',{key:'b'+i})),
      rows.map(r=>{const c=cell(r);return h('button',{key:r.iso,type:'button',onClick:()=>setSel(r.iso),style:{background:C[c.col],border:sel===r.iso?'2px solid var(--accent)':'1px solid var(--border)',borderRadius:8,padding:'5px 6px',textAlign:'left',cursor:'pointer',minHeight:56,color:'var(--text)'}},
        h('div',{style:{fontWeight:700,fontSize:12}},Number(r.iso.slice(8))),h('div',{style:{fontSize:10.5,color:'var(--text2)'}},r.hasC||r.hasD?MC_M(r.hasC?r.ct:r.et):''),!c.posOk?h('div',{style:{fontSize:10,color:'var(--red)'}},'POS ≠ DSE'):c.noSt&&c.cu?h('div',{style:{fontSize:10,color:'var(--text3)'}},'no statement'):!c.bankOk&&c.col!=='grey'?h('div',{style:{fontSize:10,color:c.col==='amber'?'#b45309':'var(--red)'}},'bank'):null);})),
      selR?h('div',{style:{marginTop:10,padding:10,border:'1px solid var(--border)',borderRadius:8,fontSize:12.5}},h('b',null,mcDmy(selR.iso)),
        mcTable(['','Cash','Card','UPI','Total'],[['POS (Cradlee)',...(selR.hasC?[selR.c.cash,selR.c.card,selR.c.upi,selR.ct].map(MC_M):['—','—','—','not imported'])],['Daily Sales & Exp',...(selR.hasD?[selR.e.cash,selR.e.card,selR.e.upi,selR.et].map(MC_M):['—','—','—','not entered'])],
          ['Bank (settled for this date)','—',MC_M(sc.st.card),MC_M(sc.st.upi),MC_M(sc.bank)+' (expected '+MC_M(sc.exp)+')']],{right:[1,2,3,4],max:200})):null)});
}
function CreditSalesAgeing({sid}){
  const h=React.createElement;const E=mcGet(sid,'salonos_daily_sales_collection_entrydata',{})||{};const sold={},rec={};const today=mcToday();
  Object.keys(E).forEach(d=>{(((E[d]||{})[4])||[]).forEach(e=>{const k=String(e.invoiceNo||'').trim()||('?'+d);const x=sold[k]=sold[k]||{inv:k,person:e.personName||'',d,amt:0};x.amt+=Number(e.amount)||0;if(d<x.d)x.d=d;});
    (((E[d]||{})[5])||[]).forEach(e=>{const k=String(e.invoiceNo||'').trim();if(k)rec[k]=(rec[k]||0)+(Number(e.amount)||0);});});
  const L=Object.values(sold).map(x=>({...x,due:Math.round((x.amt-(rec[x.inv]||0))*100)/100,age:mcDiff(x.d,today)})).filter(x=>x.due>0.5).sort((a,b)=>b.age-a.age);
  const band=[0,0,0,0];L.forEach(x=>{band[x.age<=30?0:x.age<=60?1:x.age<=90?2:3]+=x.due;});
  const outlet=mcName(outletSettings(sid));
  const wa=x=>window.open('https://wa.me/?text='+encodeURIComponent('Dear '+(x.person||'Customer')+', a friendly reminder from '+outlet+': ₹'+Math.round(x.due).toLocaleString('en-IN')+' is pending against invoice '+x.inv+' dated '+mcDmy(x.d)+'. Kindly pay at your earliest convenience. Thank you!'),'_blank','noopener');
  return McCard({title:'🧾 Credit sales — still to recover',sub:'“Outstanding Sale” entries in Daily Sales & Exp less the “Outstanding Recovery” against the same invoice number. Send a polite reminder on WhatsApp.',children:
    L.length?h('div',null,mcStats([mcStat('To recover',MC_M(L.reduce((t,x)=>t+x.due,0)),'var(--red)'),mcStat('0–30 days',MC_M(band[0])),mcStat('31–60',MC_M(band[1])),mcStat('61–90',MC_M(band[2]),band[2]?'#b45309':undefined),mcStat('90+ days',MC_M(band[3]),band[3]?'var(--red)':undefined)]),
      mcTable(['Bill no.','Client','Sold on','Days','Still due',''],L.map(x=>[x.inv.startsWith('?')?'—':x.inv,x.person||'—',mcDmy(x.d),x.age>60?mcTag(x.age+' days','red'):x.age+' days',MC_M(x.due),h('button',{className:'btn btn-ghost btn-sm',onClick:()=>wa(x)},'📲 Remind')]),{right:[4]})):mcEmpty('✓ No credit sales waiting to be recovered.',true)});
}
// ── Refunds & cancelled bills ──
function mcRefunds(sid){const v=mcGet(sid,'salonos_refund_register',[]);return Array.isArray(v)?v:[];}
const MC_REASONS=['Refund to client','Tip given out of sales','Paid by another mode (wrong mode)','Card/UPI short settlement','Entry mistake — corrected','Invoice cancelled','Other'];
function DiffReasons({sid}){
  const h=React.createElement;const [k,setK]=useState(0);const t=new Date();const ms=[0,1].map(i=>{const d=new Date(t.getFullYear(),t.getMonth()-i,1);return[d.getFullYear(),d.getMonth()];});
  let flagged=[];let limit=0;ms.forEach(([y,m])=>{try{const s=collectionDiffStatusFor(sid,y,m);if(s.applicable){flagged=flagged.concat(s.flagged);limit=s.limit;}}catch(e){}});
  const reasons=typeof loadCollectionDiffReasons==='function'?loadCollectionDiffReasons(sid):{};const refunds=mcRefunds(sid);const [pick,setPick]=useState({});const [note,setNote]=useState({});
  const save=iso=>{const p=pick[iso];if(!p)return;const n=String(note[iso]||'').trim();if(p==='Other'&&!n){window.alert('Write what happened for “Other”.');return;}
    const all=loadCollectionDiffReasons(sid);all[iso]=p+(n?' — '+n:'');safeLocalSet(outletKey('salonos_collection_cmp_reasons',sid),JSON.stringify(all));mcAudit(sid,'Collection difference explained',iso+': '+all[iso]);setK(x=>x+1);};
  const L=flagged.slice().sort((a,b)=>b.iso.localeCompare(a.iso));const open=L.filter(r=>!String(reasons[r.iso]||'').trim());
  return McCard({title:'✍ Reasons for differences',sub:'Days this month and last month where POS and Daily Sales differ by more than ₹'+Number(limit||0).toLocaleString('en-IN')+' (Controls). Pick a reason for each — the same reasons show in P&L → Collection Comparison.',children:h('div',{key:k},
    L.length?h('div',null,h('div',{style:{fontSize:12.5,marginBottom:8,color:open.length?'var(--red)':'var(--green)'}},open.length?open.length+' day(s) still need a reason':'✓ Every difference has a reason'),
      mcTable(['Date','POS','Daily Sales','Difference (POS − Daily Sales, by mode)','Reason'],L.map(r=>{const has=String(reasons[r.iso]||'').trim();const rf=refunds.filter(x=>x.date===r.iso);
        const md=['cash','card','upi'].map(k=>[k,r.c[k]-r.e[k]]).filter(([,v])=>Math.abs(v)>=1).map(([k,v])=>k.toUpperCase()+' '+(v>0?'+':'−')+MC_M(Math.abs(v)).slice(1));
        return[mcDmy(r.iso),MC_M(r.ct),MC_M(r.et),h('div',null,MC_M(r.ct-r.et),md.length?h('div',{style:{fontSize:11,color:'var(--text3)'}},md.join(' · ')):null),has?h('span',null,mcTag('✓','green'),' '+has):h('div',{style:{display:'flex',gap:4,flexWrap:'wrap'}},
          h('select',{className:'form-control',style:{width:'auto',fontSize:12},value:pick[r.iso]||(rf.length?'Refund to client':''),onChange:e=>setPick(p=>({...p,[r.iso]:e.target.value}))},h('option',{value:''},'— reason —'),MC_REASONS.map(x=>h('option',{key:x,value:x},x))),
          h('input',{className:'form-control',style:{width:160,fontSize:12},placeholder:rf.length?'refund '+MC_M(rf.reduce((t,x)=>t+Number(x.amount),0))+' that day':'note',value:note[r.iso]||'',onChange:e=>setNote(n=>({...n,[r.iso]:e.target.value}))}),
          h('button',{className:'btn btn-primary btn-sm',disabled:!(pick[r.iso]||rf.length),onClick:()=>{if(!pick[r.iso]&&rf.length)pick[r.iso]='Refund to client';save(r.iso);}},'Save'))];}),{right:[1,2,3]})):mcEmpty('✓ No days over the limit (or no POS import yet).',true))});
}
function RefundRegister({sid}){
  const h=React.createElement;const [k,setK]=useState(0);const L=mcRefunds(sid);const [f,setF]=useState({date:mcToday(),billNo:'',client:'',amount:'',mode:'Cash',kind:'Refund',reason:''});
  const add=()=>{if(!(Number(f.amount)>0)||!String(f.reason).trim()){window.alert('Enter the amount and the reason.');return;}const u=currentSessionUser()||{};
    mcSet(sid,'salonos_refund_register',[...L,{...f,id:'RF'+Date.now().toString(36),amount:Number(f.amount),by:u.name||u.email||'',at:new Date().toISOString()}]);mcAudit(sid,f.kind+' recorded',(f.billNo||'—')+' '+MC_M(f.amount)+' — '+f.reason);
    setF({date:mcToday(),billNo:'',client:'',amount:'',mode:'Cash',kind:'Refund',reason:''});setK(x=>x+1);};
  const del=x=>{if(!window.confirm('Remove this entry?'))return;mcSet(sid,'salonos_refund_register',L.filter(y=>y.id!==x.id));mcAudit(sid,'Refund entry removed',(x.billNo||'—')+' '+MC_M(x.amount));setK(y=>y+1);};
  const ym=mcToday().slice(0,7);const thisM=L.filter(x=>String(x.date).startsWith(ym));
  const I=(key,ph,w,type)=>h('input',{className:'form-control',style:{width:w},placeholder:ph,type:type||'text',value:f[key],onChange:e=>setF(x=>({...x,[key]:e.target.value}))});
  const S=(key,opts,w)=>h('select',{className:'form-control',style:{width:w||'auto'},value:f[key],onChange:e=>setF(x=>({...x,[key]:e.target.value}))},opts.map(o=>h('option',{key:o},o)));
  return McCard({title:'↩ Refunds & cancelled invoices',sub:'Note every refund and cancelled invoice, so it is explained and does not look like a short collection.',children:h('div',{key:k},
    h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',marginBottom:10}},S('kind',['Refund','Cancelled bill']),I('date','',150,'date'),I('billNo','Bill no.',110),I('client','Client',150),I('amount','Amount',100,'number'),S('mode',['Cash','Card','UPI','Bank Transfer']),I('reason','Reason',200),h('button',{className:'btn btn-primary btn-sm',onClick:add},'＋ Add')),
    mcStats([mcStat('This month',thisM.length+' · '+MC_M(thisM.reduce((t,x)=>t+Number(x.amount),0)),thisM.length?'#b45309':undefined),mcStat('Refunds',thisM.filter(x=>x.kind==='Refund').length),mcStat('Cancelled invoices',thisM.filter(x=>x.kind==='Cancelled bill').length)]),
    L.length?mcTable(['Date','Type','Bill no.','Client','Mode','Amount','Reason','By',''],L.slice().reverse().slice(0,100).map(x=>[mcDmy(x.date),x.kind,x.billNo||'—',x.client||'—',x.mode,MC_M(x.amount),x.reason,x.by,h('button',{className:'btn btn-ghost btn-sm',onClick:()=>del(x)},'✕')]),{right:[5]}):mcEmpty('Nothing noted yet.'))});
}
function CollectionChecksTab({salon}){
  const h=React.createElement;const sid=salon&&salon.id;if(sid==null)return null;
  return h('div',{className:'fade-in'},h('div',{className:'section-header'},h('div',null,h('div',{className:'page-title'},'Collection Checks'),h('div',{className:'page-sub'},'Are card/UPI sales reaching the bank, at the right charges, and is every difference explained — '+mcName(salon)))),
    h(SettlementTracker,{sid}),h(ThreeWayCalendar,{sid}),h(ChargeCheck,{sid}),h(DiffReasons,{sid}),h(CreditSalesAgeing,{sid}),h(RefundRegister,{sid}));
}
