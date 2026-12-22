// Bank mapping automation and control (Bank → Mapping). Builds on the matching in js/32, js/72, js/73.
//  1 Missing bank details — vendors / staff without account no. or IFSC (account no. + IFSC is the surest match)
//  2 Payment files waiting for their bank debit (recorded by Bank Payment, matched by Reconcile)
//  3 Automation switches for this outlet, at a glance (Controls)
//  4 Suggested rules — the same payee mapped the same way in 2+ months; approve to make the rule
//  5 Expected payments — recurring payments and statutory dues not seen this month
//  6 Split templates — a payment always split the same way (rent + maintenance, charge + GST)
//  7 Mapped by — how and by whom each line was mapped (bmaMappedBy, used by the All lines grid)
//  8 Accuracy — share of suggestions accepted; Sure needs a higher score when it drops (js/72 rcSureAt)
//  9 Bank lines in the P&L lock (js/60 pnlSheetsUnlocked → bmaBankMonthIssues)
// 10 Vendor advances need a second person when Controls → rcApproveAbove is on (js/10)
// 11 Today's exceptions across outlets, to copy or send on WhatsApp
const BMA_M=n=>'₹'+Math.round(Number(n)||0).toLocaleString('en-IN');
const BMA_IFSC=/^[A-Z]{4}0[A-Z0-9]{6}$/;
function bmaYm(d){try{return String(toISO(d)||'').slice(0,7);}catch(e){return'';}}
function bmaStore(sid,k,def){try{const v=JSON.parse(cachedLocalGet(outletKey(k,sid))||'null');return v==null?def:v;}catch(e){return def;}}
function bmaSave(sid,k,v){safeLocalSet(outletKey(k,sid),JSON.stringify(v));}

// ── 1 ──
function bmaMissingDetails(sid){
  const rows=bankRowsFor(sid)||[];const vendors=(loadVendors(sid)||[]).filter(v=>v&&v.status!=='Inactive');const emps=(loadEmployees(sid)||[]).filter(e=>e&&e.status!=='Inactive');
  const paidV={},paidE={};rows.forEach(r=>{if(!r||!(Number(r.debit)>0))return;const vn=typeof bankLineVendorName==='function'?bankLineVendorName(r,vendors):(r.vendorOverride&&r.vendorOverride!=='__none__'?r.vendorOverride:'');if(vn)paidV[vn]=(paidV[vn]||0)+1;
    (Array.isArray(r.linkedEmployeePay)?r.linkedEmployeePay:[]).forEach(l=>{paidE[l.employeeId]=(paidE[l.employeeId]||0)+1;});});
  const gap=x=>{const g=[];if(String(x.accountNo||'').replace(/\D/g,'').length<6)g.push('account no.');if(!BMA_IFSC.test(String(x.ifsc||'').toUpperCase().trim()))g.push('IFSC');return g;};
  const out=[];vendors.forEach(v=>{const g=gap(v);if(g.length)out.push({kind:'Vendor',name:v.name,missing:g,paid:paidV[v.name]||0});});
  emps.forEach(e=>{const g=gap(e);if(g.length)out.push({kind:'Staff',name:e.name,missing:g,paid:paidE[e.id]||0});});
  return out.sort((a,b)=>b.paid-a.paid||a.name.localeCompare(b.name));
}
// ── 2 ──
function bmaPayouts(sid){const L=typeof rcLoadPayouts==='function'?rcLoadPayouts(sid):[];const now=Date.now();
  const pending=L.filter(p=>!p.matched),late=pending.filter(p=>now-new Date(p.at).getTime()>3*864e5);
  return{all:L.length,matched:L.length-pending.length,pending,late};}
// ── 4 ──
const BMA_NO_RULE=new Set(['UPI Settlement','Card Settlement','Cash Deposit','Sales','Salary','Incentive','Daily Incentive','Advance Salary','Split','Refund','Transfer']);
function bmaPayeeKey(desc){const n=typeof rcPayeeName==='function'?rcPayeeName(desc):'';const k=String(n||'').trim();return k.length>=4?k:'';}
function bmaSuggestedRules(sid){
  const rows=bankRowsFor(sid)||[];const rules=loadBankRules(sid);const dismissed=new Set(bmaStore(sid,'salonos_bank_rule_dismissed',[]));const g={};
  rows.forEach(r=>{if(!r)return;const nat=String(r.nature||'').trim();if(!nat||BMA_NO_RULE.has(nat)||r.natureRule)return;const side=Number(r.credit)>0?'Credit':'Debit';
    const payee=bmaPayeeKey(r.description);if(!payee)return;const vn=nat==='Vendor Payment'?(r.vendorOverride&&r.vendorOverride!=='__none__'?r.vendorOverride:''):'';
    if(nat==='Vendor Payment'&&!vn)return;const k=side+'|'+payee.toLowerCase()+'|'+nat+'|'+vn;const e=g[k]=g[k]||{side,payee,nature:nat,vendorOverride:vn,months:new Set(),n:0,total:0,sample:r};
    e.months.add(bmaYm(r.transactionDate));e.n++;e.total+=Number(r.debit)||Number(r.credit)||0;});
  return Object.entries(g).filter(([k,e])=>e.months.size>=2&&!dismissed.has(k)&&!matchBankRule(sid,e.sample,rules)).map(([k,e])=>({key:k,...e,months:e.months.size})).sort((a,b)=>b.n-a.n);
}
function bmaApproveRule(sid,s){addBankRule(sid,{side:s.side,contains:s.payee,nature:s.nature,...(s.vendorOverride?{vendorOverride:s.vendorOverride}:{}),auto:true});}
function bmaRestoreRule(sid,key){bmaSave(sid,'salonos_bank_rule_dismissed',bmaStore(sid,'salonos_bank_rule_dismissed',[]).filter(k=>k!==key));}
function bmaDismissRule(sid,s){const d=bmaStore(sid,'salonos_bank_rule_dismissed',[]);d.push(s.key);bmaSave(sid,'salonos_bank_rule_dismissed',d.slice(-300));}
// ── 5 ──
function bmaExpected(sid){const t=new Date();let rec=[];try{rec=typeof bankRecurringExpected==='function'?bankRecurringExpected(sid,t.getFullYear(),t.getMonth()):[];}catch(e){}
  let dues=[];try{const today=localTodayIso();dues=(typeof allDueItemsFor==='function'?allDueItemsFor(sid):[]).filter(d=>d&&!d.paid&&Number(d.amount)>0&&String(d.dueDate||d.due||'')&&String(toISO(d.dueDate||d.due)||'')<today);}catch(e){}
  return{recurring:rec,late:rec.filter(r=>r.late),dues};}
// ── 6 ──
const BMA_TPL='salonos_bank_split_templates';
function bmaTemplates(sid){const v=bmaStore(sid,BMA_TPL,[]);return Array.isArray(v)?v:[];}
function bmaTemplateFromRow(sid,r,name){const sp=typeof bankRowSplits==='function'?bankRowSplits(r):null;const amt=Number(r.debit)||Number(r.credit)||0;if(!sp||!amt)return'This line has no complete split to copy.';
  const parts=(r.splits||[]).map(s=>({nature:s.nature,vendorOverride:s.vendorOverride||'',pct:Math.round((Number(s.amount)||0)/amt*1e8)/1e6}));
  const L=bmaTemplates(sid).filter(t=>t.payee!==bmaPayeeKey(r.description)||t.side!==(Number(r.credit)>0?'Credit':'Debit'));
  L.push({id:'ST'+Date.now().toString(36),name:name||bmaPayeeKey(r.description)||'Split',payee:bmaPayeeKey(r.description),side:Number(r.credit)>0?'Credit':'Debit',parts,by:typeof bmapUser==='function'?bmapUser():'',at:new Date().toISOString()});
  bmaSave(sid,BMA_TPL,L);return'';}
function bmaTemplateFor(sid,r,list){if(!r||String(r.nature||'').trim())return null;const side=Number(r.credit)>0?'Credit':'Debit';const p=bmaPayeeKey(r.description);if(!p)return null;
  return(list||bmaTemplates(sid)).find(t=>t.side===side&&t.payee&&t.payee.toLowerCase()===p.toLowerCase())||null;}
function bmaTemplatePatch(t,r){const amt=Number(r.debit)||Number(r.credit)||0;let left=Math.round(amt*100)/100;
  const splits=t.parts.map((p,i)=>{const a=i===t.parts.length-1?left:Math.round(amt*p.pct)/100;left=Math.round((left-a)*100)/100;return{nature:p.nature,amount:a,vendorOverride:p.vendorOverride||''};});
  return{nature:'Split',splits,aiTagged:false};}
// ── 7 ──
function bmaJournalIndex(sid){const by={};(typeof bankMapJournal==='function'?bankMapJournal(sid):[]).forEach(e=>{if(e&&!e.undone)by[e.rowId]=e;});return by;}
function bmaMappedBy(r,jIdx){
  if(!r||!(String(r.nature||'').trim()||r.linkedInvoice))return{how:'',text:'—'};
  const e=jIdx&&jIdx[r.id];const lab=e?String(e.labels[e.labels.length-1]||''):'';
  let how=e?(/^Auto: /.test(lab)?'Auto':/^Reconcile: /.test(lab)?'Reconcile':/^✨ /.test(lab)?'Suggestion':/^Advance to vendor/.test(lab)?'Advance':'Manual'):r.natureRule?'Rule':r.aiTagged?'Auto (import)':'Manual';
  if(r.vendorAdvance&&!r.linkedInvoice)how='Advance';
  const when=e?new Date(e.lastAt||e.at).toLocaleDateString('en-GB'):'';return{how,by:e?(e.lastBy||e.by||''):'',when,text:how+(e?' · '+(e.lastBy||e.by||'')+' · '+when:'')};}
// ── 8 ──
function bmaAccuracyAll(){return(typeof bankSeeOutlets==='function'?bankSeeOutlets():[]).map(s=>({s,a:typeof rcAccuracy==='function'?rcAccuracy(s.id):null}));}
// ── 9 ──
function bmaBankMonthIssues(sid,y,m){
  const rows=(bankRowsFor(sid)||[]).filter(r=>r&&(Number(r.debit)>0||Number(r.credit)>0));if(!rows.length)return[]; // outlet doesn't use bank statements
  const ym=y+'-'+String(m+1).padStart(2,'0');const inM=rows.filter(r=>bmaYm(r.transactionDate)===ym);const out=[];
  const first=rows.map(r=>bmaYm(r.transactionDate)).filter(Boolean).sort()[0]||'';if(!inM.length&&ym<first)return[]; // before this outlet's first statement
  if(!inM.length)return[{sheet:'Bank Statement',how:'Bank → Upload Statement → upload the '+RPT_MONTHS[m]+' '+y+' statement'}];
  const un=typeof unmappedBankLinesFor==='function'?unmappedBankLinesFor(sid,y,m,rows):[];
  if(un.length)out.push({sheet:'Bank Mapping ('+un.length+' unmapped line'+(un.length===1?'':'s')+')',how:'Bank → Mapping → map the '+un.length+' line'+(un.length===1?'':'s')+' of '+RPT_MONTHS[m]});
  let br=[];try{br=typeof rcBalanceBreaks==='function'?rcBalanceBreaks(inM):[];}catch(e){}
  if(br.length)out.push({sheet:'Bank balance ('+br.length+' break'+(br.length===1?'':'s')+')',how:'Bank → Mapping → To map / reconcile → ⚖ Balance breaks (a line is missing or doubled)'});
  return out;
}
// ── 11 ──
function bmaExceptions(sid){
  const rows=bankRowsFor(sid)||[];const vendors=loadVendors(sid)||[];const today=new Date();const age=r=>{const i=toISO(r.transactionDate);return i?Math.floor((today-new Date(i+'T00:00:00'))/864e5):0;};
  const un=rows.filter(r=>r&&(Number(r.debit)>0||Number(r.credit)>0)&&bankLineProblem(r,vendors));const old=un.filter(r=>age(r)>3);
  const big=un.filter(r=>(Number(r.debit)||Number(r.credit))>=50000);let dups=0;try{dups=Object.keys(bankDuplicateMap(sid,rows)||{}).length;}catch(e){}
  const ex=bmaExpected(sid);return{unmapped:un.length,old:old.length,oldAmt:old.reduce((t,r)=>t+(Number(r.debit)||Number(r.credit)||0),0),oldest:old.reduce((m,r)=>Math.max(m,age(r)),0),big:big.length,dups,late:ex.late.length,dues:ex.dues.length};
}
function bmaExceptionsText(list){const d=new Date().toLocaleDateString('en-GB');
  return'Bank exceptions — '+d+'\n'+list.map(({s,e})=>'\n'+String(s.name||'').trim()+':'+(e.old?'\n• '+e.old+' unmapped line'+(e.old===1?'':'s')+' older than 3 days ('+BMA_M(e.oldAmt)+', oldest '+e.oldest+' days)':'')+(e.big?'\n• '+e.big+' unmapped line'+(e.big===1?'':'s')+' of ₹50,000+':'')+(e.dups?'\n• '+e.dups+' possible duplicate line'+(e.dups===1?'':'s'):'')+(e.late?'\n• '+e.late+' expected payment'+(e.late===1?'':'s')+' not seen':'')+(e.dues?'\n• '+e.dues+' statutory due'+(e.dues===1?'':'s')+' past the due date':'')).join('\n');}

// ── UI for Mapping → ⚙ Setup & history ──
function BmaCard({title,sub,children,right}){const h=React.createElement;return h('div',{className:'card',style:{marginBottom:14}},
  h('div',{style:{display:'flex',alignItems:'center',gap:8,marginBottom:sub?2:8}},h('div',{style:{fontWeight:700,fontSize:14}},title),right&&h('div',{style:{marginLeft:'auto'}},right)),
  sub&&h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:10}},sub),children);}
function bmaTable(head,rows,right){const h=React.createElement;return h('div',{style:{maxHeight:260,overflowY:'auto'}},h('table',{'data-no-mcards':'',style:{width:'100%',fontSize:12.5,borderCollapse:'collapse'}},
  h('thead',null,h('tr',null,head.map((x,i)=>h('th',{key:i,style:{textAlign:(right||[]).includes(i)?'right':'left',padding:'4px 6px',fontSize:11.5}},x)))),
  h('tbody',null,rows.map((r,j)=>h('tr',{key:j,style:{borderTop:'1px solid var(--border)'}},r.map((c,i)=>h('td',{key:i,style:{padding:'4px 6px',textAlign:(right||[]).includes(i)?'right':'left'}},c)))))));}
const BMA_SWITCHES=[['bankAutoMapImport','Map Sure lines automatically on upload'],['rcAutoApply','Apply Reconcile “Sure” matches after upload'],['bankAutoRules','Apply your rules on upload'],
  ['bankRecurringWatch','Watch expected recurring payments'],['rcApproveAbove','Second person above a limit (and every vendor advance)'],['monthFinalNeedsMapping','Month Final needs every bank line mapped'],['bankDupWarning','Warn about possible duplicates']];
function BankAutomationPanel({sid,onNavTab}){
  const h=React.createElement;const [k,setK]=useState(0);const re=()=>setK(x=>x+1);const {toast}=useToast();
  const miss=bmaMissingDetails(sid);const po=bmaPayouts(sid);const sugg=bmaSuggestedRules(sid);const ex=bmaExpected(sid);const tpls=bmaTemplates(sid);
  const rows=bankRowsFor(sid)||[];const splitRows=rows.filter(r=>r&&r.nature==='Split'&&typeof bankRowSplits==='function'&&bankRowSplits(r)).slice(-30).reverse();
  const acc=typeof rcAccuracy==='function'?rcAccuracy(sid):null;const sureAt=typeof rcSureAt==='function'?Math.round(rcSureAt(sid)*100):90;
  const outlets=(typeof bankSeeOutlets==='function'?bankSeeOutlets():[]).filter(s=>(bankRowsFor(s.id)||[]).length);
  const exAll=outlets.map(s=>({s,e:bmaExceptions(s.id)})).filter(x=>x.e.old||x.e.big||x.e.dups||x.e.late||x.e.dues);
  const exText=bmaExceptionsText(exAll);
  const on=id=>typeof controlOn==='function'&&controlOn(id,sid);
  const ro=()=>typeof mcRO==='function'&&mcRO(sid);const dismissed=bmaStore(sid,'salonos_bank_rule_dismissed',[]);
  return h('div',{key:k},
    BmaCard({title:'⚙ Automation switches for this outlet',sub:'Change them in Master Settings → 🎛 Controls → Bank mapping (per outlet or for all).',children:
      h('div',{style:{display:'flex',flexWrap:'wrap',gap:6}},BMA_SWITCHES.map(([id,l])=>h('span',{key:id,className:'bsm-badge '+(on(id)?'bsm-sure':'bsm-done'),style:{fontSize:11.5,padding:'4px 9px'}},(on(id)?'● On · ':'○ Off · ')+l)))}),
    BmaCard({title:'📈 Suggestion accuracy',sub:'Share of suggestions accepted this month. When it falls below 85% (20+ answers), a match needs 5 points more to count as Sure.',children:
      h('div',{style:{fontSize:13}},acc?h('span',null,h('b',{style:{color:acc.pct>=85?'var(--green)':'#b45309'}},acc.pct+'%'),' of '+acc.n+' suggestions accepted · Sure from '+sureAt+'%'):'No suggestions answered yet this month · Sure from '+sureAt+'%',
        h('div',{style:{marginTop:8}},bmaTable(['Outlet','Accepted','Answers'],bmaAccuracyAll().filter(x=>x.a).map(x=>[String(x.s.name||'').trim(),x.a.pct+'%',x.a.n]),[1,2])))}),
    BmaCard({title:'📋 Today’s exceptions — all outlets',sub:'Old unmapped lines, large unmapped amounts, possible duplicates, expected payments not seen and statutory dues past their date.',
      right:exAll.length?h('div',{style:{display:'flex',gap:6}},
        h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{try{navigator.clipboard.writeText(exText);toast('Copied','success');}catch(e){window.prompt('Copy this:',exText);}}},'⧉ Copy'),
        h('button',{className:'btn btn-primary btn-sm',onClick:()=>window.open('https://wa.me/?text='+encodeURIComponent(exText),'_blank','noopener')},'📲 WhatsApp')):null,
      children:exAll.length?bmaTable(['Outlet','Unmapped > 3 days','₹50k+ unmapped','Duplicates','Expected not seen','Dues overdue'],exAll.map(({s,e})=>[String(s.name||'').trim(),e.old?e.old+' · '+BMA_M(e.oldAmt)+' · '+e.oldest+'d':'—',e.big||'—',e.dups||'—',e.late||'—',e.dues||'—']),[1,2,3,4,5]):h('div',{style:{fontSize:12.5,color:'var(--green)'}},'✓ Nothing needs attention today.')}),
    BmaCard({title:'🏦 Missing bank details ('+miss.length+')',sub:'Account number + IFSC make a payment match Sure; without them only the name is compared. Fill them in Vendors / Master Salary.',children:
      miss.length?bmaTable(['Type','Name','Missing','Bank payments'],miss.slice(0,60).map(x=>[x.kind,x.name,x.missing.join(' + '),x.paid||'—']),[3]):h('div',{style:{fontSize:12.5,color:'var(--green)'}},'✓ Every active vendor and employee has an account no. and IFSC.')}),
    BmaCard({title:'🧾 Payment files waiting for their bank debit',sub:'Payments in files made in Bank Payment Template link by themselves when the debit appears (Reconcile, Sure).',children:
      h('div',null,h('div',{style:{fontSize:13,marginBottom:6}},po.all?po.matched+' of '+po.all+' payments matched to the statement'+(po.late.length?' · ':''):'No payment files made yet.',po.late.length?h('b',{style:{color:'#b45309'}},po.late.length+' not seen after 3 days'):null),
        po.pending.length?bmaTable(['Made on','Payee','For','Amount'],po.pending.slice(-30).reverse().map(p=>[new Date(p.at).toLocaleDateString('en-GB'),p.name||p.payee||'—',p.what||p.kind||'',BMA_M(p.amount)]),[3]):null)}),
    BmaCard({title:'📏 Suggested rules ('+sugg.length+')',sub:'The same payee mapped the same way in 2 or more months. Approve to make a rule — new lines are then mapped on upload (Controls → Apply your rules).',children:h('div',null,
      sugg.length?bmaTable(['Side','Payee (narration has)','Map as','Months','Lines',''],sugg.slice(0,40).map(s=>[s.side,s.payee,s.nature+(s.vendorOverride?' · '+s.vendorOverride:''),s.months,s.n,
        h('span',{style:{display:'flex',gap:4}},h('button',{className:'btn btn-primary btn-sm',onClick:()=>{if(ro())return;bmaApproveRule(sid,s);toast('Rule made: '+s.payee+' → '+s.nature,'success');re();}},'✓ Make rule'),
          h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{if(ro())return;bmaDismissRule(sid,s);re();}},'Not a rule'))]),[3,4]):h('div',{style:{fontSize:12.5,color:'var(--text3)'}},'No new rules to suggest.'),
      /* Dismissed by mistake? Bring it back. */
      dismissed.length?h('details',{style:{marginTop:8}},h('summary',{style:{cursor:'pointer',fontSize:12}},'Marked “Not a rule” ('+dismissed.length+')'),
        bmaTable(['Side','Payee','Map as',''],dismissed.slice().reverse().slice(0,60).map(k=>{const [sd,py,nt,vn]=String(k).split('|');return[sd,py,nt+(vn?' · '+vn:''),h('button',{className:'btn btn-ghost btn-sm','data-rule-restore':k,onClick:()=>{if(ro())return;bmaRestoreRule(sid,k);re();}},'↶ Suggest again')];}))):null)}),
    BmaCard({title:'📅 Expected payments this month',sub:'Paid in 3 of the last 4 months at a steady amount, plus statutory dues past their date.',children:
      h('div',null,ex.recurring.length?bmaTable(['Nature','Payee','Usual','Day','Status'],ex.recurring.map(r=>[r.nature,String(r.who).slice(0,40),BMA_M(r.amount),r.day,h('span',{style:{color:r.late?'var(--red)':'var(--text2)'}},r.status)]),[2,3]):h('div',{style:{fontSize:12.5,color:'var(--text3)'}},'Nothing recurring expected yet (needs 3 months of mapped lines).'),
        ex.dues.length?h('div',{style:{marginTop:8}},bmaTable(['Due','Type','Amount'],ex.dues.slice(0,20).map(d=>[String(d.dueDate||d.due||''),d.type||d.label||'',BMA_M(d.amount)]),[2])):null)}),
    BmaCard({title:'✂ Split templates ('+tpls.length+')',sub:'Save how a payment is split once; the same payee’s next line is offered the same split in Suggested match.',children:
      h('div',null,tpls.length?bmaTable(['Payee','Split',''],tpls.map(t=>[t.name,t.parts.map(p=>p.nature+' '+(Math.round(p.pct*100)/100)+'%').join(' + '),h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{if(ro())return;bmaSave(sid,BMA_TPL,tpls.filter(x=>x.id!==t.id));re();}},'Remove')])):null,
        splitRows.length?h('div',{style:{marginTop:8}},h('div',{style:{fontSize:11.5,fontWeight:700,color:'var(--text3)',margin:'4px 0'}},'SAVE FROM A SPLIT LINE'),bmaTable(['Date','Narration','Split',''],splitRows.map(r=>[r.transactionDate,String(r.description||'').slice(0,40),(r.splits||[]).map(s=>s.nature).join(' + '),
          h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{if(ro())return;const e=bmaTemplateFromRow(sid,r);if(e)toast(e,'warning');else{toast('Template saved','success');re();}}},'＋ Save as template')]))):h('div',{style:{fontSize:12,color:'var(--text3)',marginTop:6}},'Split a line in All lines first (Nature → Split); it then shows here to save.'))}));
}
