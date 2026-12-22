// ═══════════════════════════════════════════════════════════════════════════════════════════
// Money & owner view — payables ageing with a pay-this-week list (Vendors → ⏱ Ageing), bank
// reconciliation status across outlets (Dashboard → 🏦 Bank Reco), year-on-year card and budget
// pace strip (Outlet Dashboard), health score trend (Outlet Ranking). Alerts follow Master
// Settings → 🎛 Controls (all outlets / outlet-wise).
// ═══════════════════════════════════════════════════════════════════════════════════════════
const MO_M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const moMoney=n=>(Number(n)<0?'−':'')+'₹'+Math.round(Math.abs(Number(n)||0)).toLocaleString('en-IN');
const moIso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const moDmy=iso=>iso?String(iso).slice(8,10)+'/'+String(iso).slice(5,7)+'/'+String(iso).slice(0,4):'—';
function moInvIso(v){const p=parseInvoiceDateFlexible(v);return p?p.y+'-'+String(p.m).padStart(2,'0')+'-'+String(p.d).padStart(2,'0'):'';}

// ── Payables ageing ──
// As on a date: payments made after it are not counted, a bill dated after it is left out (as on today: kept, age 0).
// Age from the invoice date; due = the due date, else invoice date + the vendor's payment terms (as in Vendors).
// Credit / Debit Notes and advances not yet adjusted reduce what each vendor is owed (Net payable), as in the vendor list.
// opts.invoices / opts.vendors: the screen's own lists (so the panel shows the change just made).
function payablesAgeingFor(sid,asOnIso,opts){
  opts=opts||{};const today=moIso(new Date());const asOn=asOnIso||today;const t=new Date(asOn+'T00:00:00');const now=asOn>=today;
  const vendors=opts.vendors||loadVendors(sid)||[];const all=(opts.invoices||loadVendorInvoices(sid)||[]).filter(i=>i&&i.docNature!=='Performa Invoice');
  const note=i=>typeof isReducingNote==='function'&&isReducingNote(i);
  const paidBy=i=>(i.payments||[]).reduce((s,x)=>{const d=moInvIso(x.paidDate);return d&&d>asOn?s:s+(Number(x.paidAmount)||0);},0);
  const vOf=id=>vendors.find(x=>String(x.id)===String(id))||{name:id};
  const by={},bills=[];const R=n=>Math.round(n*100)/100;
  const row=(vid)=>by[vid]||(by[vid]={vendorId:vid,name:vOf(vid).name,b:[0,0,0,0],bills:0,less:0,total:0,net:0,overdue:0,count:0,nextDue:''});
  all.forEach(i=>{const bal=R((Number(i.amount)||0)-paidBy(i));const d=moInvIso(i.invoiceDate||i.bookingDate);if(d&&d>asOn&&!now)return;
    const v=vOf(i.vendorId);
    if(note(i)){if(bal< -0.5)row(i.vendorId).less+=-bal;return;}
    if(!(bal>0.5))return;
    const age=d?Math.max(0,Math.floor((t-new Date(d+'T00:00:00'))/864e5)):0;
    const due=moInvIso(i.dueDate)||(d&&typeof vendorDueFromTerms==='function'?vendorDueFromTerms(d,v):'');
    const r=row(i.vendorId);const k=age<=30?0:age<=60?1:age<=90?2:3;const balR=Math.round(bal);r.b[k]+=balR;r.bills+=balR;r.count++;
    if(due&&due<asOn)r.overdue+=balR;if(due&&due>=asOn&&(!r.nextDue||due<r.nextDue))r.nextDue=due;
    const ap=typeof invoiceNeedsApproval==='function'&&invoiceNeedsApproval(i,sid);
    bills.push({id:i.id,vendor:v.name,vendorId:i.vendorId,invoiceNo:i.invoiceNo||'',date:d,due,dueAuto:!moInvIso(i.dueDate),age,bal,needsApproval:!!ap,bank:!!(v.accountNo&&v.ifsc)});});
  // Advances paid to a vendor and not yet adjusted: today as in the vendor list; on a past date, from the bank lines up to it.
  try{if(now){const adv=typeof vendorAdvancesFor==='function'?vendorAdvancesFor(sid):{};Object.keys(adv).forEach(vid=>{if(adv[vid]>0.5)row(vid).less+=adv[vid];});}
    else{(typeof bankRowsFor==='function'?bankRowsFor(sid):[]).forEach(r=>{if(!r||!r.vendorAdvance||r.linkedInvoice)return;const bd=moInvIso(r.transactionDate);if(!bd||bd>asOn)return;
      const v=vendors.find(x=>x.name===r.vendorOverride);if(!v)return;const used=all.reduce((s,i)=>s+(i.payments||[]).filter(p=>p.linkId==='bank-'+r.id&&!(moInvIso(p.paidDate)>asOn)).reduce((a,p)=>a+(Number(p.paidAmount)||0),0),0);
      const left=R((Number(r.vendorAdvance.amount)||Number(r.debit)||0)-used);if(left>0.5)row(v.id).less+=left;});}}catch(e){}
  // Whole rupees, so every row and the Total row add up as shown.
  const rows=Object.values(by).map(r=>{const b=r.b.map(Math.round);const bills=b.reduce((x,y)=>x+y,0);const less=Math.round(r.less);
    return{...r,b,bills,less,total:bills,net:bills-less,overdue:Math.round(r.overdue)};}).filter(r=>r.count||r.less).sort((a,b)=>b.net-a.net);
  const tot=[0,1,2,3].map(k=>rows.reduce((s,r)=>s+r.b[k],0));const total=tot.reduce((a,b)=>a+b,0);const less=rows.reduce((s,r)=>s+r.less,0);
  const week=moIso(new Date(t.getTime()+7*864e5));
  const payWeek=bills.filter(x=>x.due&&x.due<=week).sort((a,b)=>a.due.localeCompare(b.due));
  return{rows,tot,total,less,net:total-less,overdue:rows.reduce((s,r)=>s+r.overdue,0),bills,payWeek,asOn};
}
function PayablesAgeingPanel({salon,invoices,vendors}){
  const h=React.createElement;const {toast}=useToast();const sid=salon&&salon.id;
  const [asOn,setAsOn]=useState(moIso(new Date()));
  const A=payablesAgeingFor(sid,asOn,{invoices,vendors});
  const HEAD=['Vendor','Bills','0–30 days','31–60 days','61–90 days','Over 90 days','Bills total','Less notes & advances','Net payable','Overdue','Next due'];
  const exp=async()=>{try{await afDownloadXlsx('Payables ageing',[['As on '+moDmy(asOn)],HEAD,
      ...A.rows.map(r=>[r.name,r.count,...r.b,r.total,r.less?-r.less:0,r.net,r.overdue,moDmy(r.nextDue)]),['Total','',...A.tot,A.total,A.less?-A.less:0,A.net,A.overdue,''],[],
      ['Pay this week (due by '+moDmy(moIso(new Date(new Date(asOn+'T00:00:00').getTime()+7*864e5)))+')'],['Vendor','Invoice','Invoice date','Due date','Balance','Bank details','Approval'],
      ...A.payWeek.map(x=>[x.vendor,x.invoiceNo,moDmy(x.date),moDmy(x.due)+(x.dueAuto?' (terms)':''),Math.round(x.bal),x.bank?'Yes':'Missing',x.needsApproval?'Needs approval':''])],'Payables_Ageing_'+rptFile(rptShort(salon))+'_'+asOn+'.xlsx');}catch(e){toast(e.message||String(e),'error');}};
  const card=(l,v,c)=>h('div',{className:'metric-card '+c},h('div',{className:'metric-label'},l),h('div',{className:'metric-value',style:{fontSize:18}},moMoney(v)));
  const th=(t,i)=>h('th',{key:i,style:i?{textAlign:'right'}:null},t);const td=(v,st)=>h('td',{style:{textAlign:'right',...(st||{})}},v);
  return h('div',null,
    h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'flex-end',gap:10,flexWrap:'wrap',marginBottom:12}},
      h('div',null,h('div',{style:{fontWeight:700,fontSize:15}},'Payables ageing'),h('div',{style:{fontSize:12,color:'var(--text3)'}},'Unpaid vendor invoices as on the date (payments after it not counted), by age from the invoice date; overdue by the due date, else the vendor’s payment terms; credit / debit notes and unadjusted advances reduce the net payable.')),
      h('div',{style:{display:'flex',gap:8,alignItems:'flex-end'}},h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'As on'),h('input',{type:'date',className:'form-control',value:asOn,onChange:e=>setAsOn(e.target.value||moIso(new Date()))})),
        h('button',{className:'btn btn-ghost btn-sm',onClick:exp},'⬇ Excel'))),
    h('div',{className:'grid4',style:{marginBottom:12}},card('Net payable',A.net,'blue'),card('Overdue',A.overdue,'red'),card('Over 60 days',A.tot[2]+A.tot[3],'amber'),card('Due in next 7 days',A.payWeek.filter(x=>x.due>=A.asOn).reduce((s,x)=>s+x.bal,0),'teal')),
    h('div',{className:'card',style:{padding:0,marginBottom:14}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,HEAD.map(th))),
      h('tbody',null,A.rows.length?A.rows.map(r=>h('tr',{key:r.vendorId},h('td',null,r.name),td(r.count),...r.b.map((v,k)=>td(v?moMoney(v):'—',k>=2&&v?{color:'var(--red)',fontWeight:600}:null)),td(moMoney(r.total)),td(r.less?moMoney(-r.less):'—',r.less?{color:'#15803d'}:null),td(moMoney(r.net),{fontWeight:700}),td(r.overdue?moMoney(r.overdue):'—',r.overdue?{color:'var(--red)'}:null),td(moDmy(r.nextDue))))
        :h('tr',null,h('td',{colSpan:HEAD.length,style:{textAlign:'center',color:'var(--text3)',padding:20}},'Nothing unpaid.')),
        A.rows.length>0&&h('tr',{style:{fontWeight:700,background:'var(--bg3)'}},h('td',null,'Total'),td(''),...A.tot.map(v=>td(moMoney(v))),td(moMoney(A.total)),td(A.less?moMoney(-A.less):'—'),td(moMoney(A.net)),td(moMoney(A.overdue)),td(''))))))
    ,h('div',{style:{fontWeight:700,fontSize:14,margin:'4px 0 8px'}},'Pay this week — overdue and due in the next 7 days'),
    h('div',{className:'card',style:{padding:0}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,['Vendor','Invoice','Invoice date','Due','Balance','Bank details'].map(th))),
      h('tbody',null,A.payWeek.length?A.payWeek.map(x=>h('tr',{key:x.id},h('td',null,x.vendor,x.needsApproval?h('span',{className:'badge badge-amber',style:{marginLeft:6},title:'Above the approval limit — a Super Admin has to approve it before it can be paid'},'Needs approval'):null),td(x.invoiceNo),td(moDmy(x.date)),
          td(moDmy(x.due)+(x.dueAuto?' *':''),x.due<A.asOn?{color:'var(--red)',fontWeight:600}:null),td(moMoney(x.bal),{fontWeight:600}),td(x.bank?'✓':'Missing',x.bank?{color:'var(--green)'}:{color:'var(--orange)'})))
        :h('tr',null,h('td',{colSpan:6,style:{textAlign:'center',color:'var(--text3)',padding:16}},'Nothing due in the next 7 days.')))))),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:6}},'* no due date on the bill: invoice date + the vendor’s payment terms. Pay them together from Bank Payment → Vendor payments (one transfer per vendor), then record the payment on Invoices & Payments.'));
}
// Strip in Vendors when bills are overdue or due within 7 days (Controls → Payables due alert).
function PayablesDueStrip({salon}){
  const h=React.createElement;const sid=salon&&salon.id;
  if(!sid||!controlOn('payablesDueAlert',sid))return null;
  const A=payablesAgeingFor(sid);const due=A.payWeek.filter(x=>x.due>=A.asOn).reduce((s,x)=>s+x.bal,0);
  if(!A.overdue&&!due)return null;
  return h('div',{style:{background:'rgba(224,165,48,0.1)',border:'1px solid rgba(224,165,48,0.4)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:12,fontSize:12.5}},
    '⏱ ',A.overdue?h('b',{style:{color:'var(--red)'}},moMoney(A.overdue)+' overdue'):null,A.overdue&&due?' · ':'',due?h('b',null,moMoney(due)+' due in the next 7 days'):null,' — see ⏱ Ageing.');
}

// ── Bank reconciliation status ──
function bankRecoStatusFor(sid,year,month){
  const rows=(loadBankStatementRows(sid)||[]).map(r=>({...r,iso:toISO(r.transactionDate)})).filter(r=>r.iso);
  const pre=year+'-'+String(month+1).padStart(2,'0');const m=rows.filter(r=>r.iso.startsWith(pre));
  const done=r=>!!(r.linkedInvoice||String(r.nature||'').trim());
  const old=moIso(new Date(Date.now()-7*864e5));
  const open=m.filter(r=>!done(r)),stale=rows.filter(r=>!done(r)&&r.iso<=old&&(Number(r.debit)||Number(r.credit)));
  const last=rows.length?rows.map(r=>r.iso).sort().pop():'';
  return{lines:m.length,done:m.length-open.length,open:open.length,openAmt:open.reduce((s,r)=>s+(Number(r.debit)||0)+(Number(r.credit)||0),0),
    pct:m.length?Math.round((m.length-open.length)/m.length*100):null,stale:stale.length,staleAmt:stale.reduce((s,r)=>s+(Number(r.debit)||0)+(Number(r.credit)||0),0),last};
}
function BankRecoBoard({accessibleSalons,onOpenOutletTab}){
  const h=React.createElement;const [cal,setCal]=useState({year:new Date().getFullYear(),month:new Date().getMonth()});
  const list=(accessibleSalons||[]).filter(s=>s&&s.id!=null&&s.status!=='Inactive').map(s=>({s,r:bankRecoStatusFor(s.id,cal.year,cal.month)}));
  const lastMonthEnd=moIso(new Date(new Date().getFullYear(),new Date().getMonth(),0));
  return h('div',null,
    h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:12}},
      h('div',null,h('div',{className:'page-title'},'Bank reconciliation status'),h('div',{className:'page-sub'},'Bank lines explained (linked to an invoice or given a Nature) for the month, lines still open after 7 days, and how recent the last statement is')),
      afMonthPicker(cal,setCal)),
    h('div',{className:'card',style:{padding:0}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,['Outlet','Bank lines','Explained','% done','Open this month','Open over 7 days (any month)','Last statement date',''].map((t,i)=>h('th',{key:i,style:i&&i<7?{textAlign:'right'}:null},t)))),
      h('tbody',null,list.map(({s,r})=>h('tr',{key:s.id},
        h('td',{style:{fontWeight:600}},rptShort(s)),
        h('td',{style:{textAlign:'right'}},r.lines),h('td',{style:{textAlign:'right'}},r.done),
        h('td',{style:{textAlign:'right',fontWeight:700,color:r.pct==null?'var(--text3)':r.pct>=95?'var(--green)':r.pct>=75?'var(--orange)':'var(--red)'}},r.pct==null?'—':r.pct+'%'),
        h('td',{style:{textAlign:'right'}},r.open?r.open+' · '+moMoney(r.openAmt):'—'),
        h('td',{style:{textAlign:'right',color:r.stale?'var(--red)':''}},r.stale?r.stale+' · '+moMoney(r.staleAmt):'—'),
        h('td',{style:{textAlign:'right',color:!r.last||r.last<lastMonthEnd?'var(--orange)':''}},r.last?moDmy(r.last):'Never imported'),
        h('td',null,onOpenOutletTab&&h('button',{className:'btn btn-ghost btn-sm',onClick:()=>onOpenOutletTab(s,'bank-statement')},'Open')))))))),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:6}},'Orange date = no statement imported up to the end of last month.'),
    h(BankMappingAgeingBoard,{accessibleSalons,onOpenOutletTab,cal}));
}
// Unmapped bank lines by age across outlets + mapping productivity (Controls → bankAgeingBoard, outlet-wise)
function BankMappingAgeingBoard({accessibleSalons,onOpenOutletTab,cal}){
  const h=React.createElement;const [cfOutlet,setCfOutlet]=useState('all');const [,setT]=useState(0);
  const outs=(accessibleSalons||[]).filter(s=>s&&s.id!=null&&s.status!=='Inactive'&&controlOn('bankAgeingBoard',s.id));
  if(!outs.length)return null;
  const list=outs.map(s=>({s,a:bankUnmappedAgeing(s.id),rv:bankReviewProgress(s.id,cal.year,cal.month),hs:bankHealthScore(s.id,cal.year,cal.month),sla:bankMappingSla(s.id,cal.year,cal.month),
    nudge:controlOn('bankUnmappedNudge',s.id)?bankUnmappedOlderThan(s.id,controlLimit('bankUnmappedNudge',s.id)||7):null}));
  const from=new Date(cal.year,cal.month,1).getTime(),to=new Date(cal.year,cal.month+1,1).getTime()-1;
  const prod={};outs.forEach(s=>bankMappingProductivity(s.id,from,to).forEach(x=>{const k=x.user;const z=prod[k]=prod[k]||{user:k,mapped:0,fromSugg:0,auto:0,changed:0,undone:0,checked:0,outlets:new Set()};
    ['mapped','fromSugg','auto','changed','undone','checked'].forEach(f=>z[f]+=x[f]||0);if(x.mapped||x.checked)z.outlets.add(rptShort(s));}));
  const P=Object.values(prod).sort((a,b)=>b.mapped-a.mapped);
  const cell=(n,amt,col)=>h('td',{style:{textAlign:'right',color:n?col:'var(--text3)',fontWeight:n?600:400}},n?n+' · '+moMoney(amt):'—');
  const tot=k=>list.reduce((t,x)=>t+x.a[k].n,0);
  const nudgedKey=sid=>'salonos_bank_nudged_'+sid;const nudgedAt=sid=>{try{return Number(localStorage.getItem(nudgedKey(sid)))||0;}catch(e){return 0;}};
  const doNudge=(s,info)=>{const url=bankNudgeUrl(s,info,controlLimit('bankUnmappedNudge')||7);if(!url){window.alert('Add the outlet phone number in Master Sheet → Outlets first.');return;}
    window.open(url,'_blank','noopener');try{localStorage.setItem(nudgedKey(s.id),String(Date.now()));}catch(e){}try{logAuditEvent(s.id,{entity:'Bank Statement',entityId:'nudge',action:'WhatsApp nudge',summary:info.n+' unmapped line(s)'});}catch(e){}setT(t=>t+1);};
  const alerts=outs.flatMap(s=>loadBankChangeAlerts(s.id).filter(a=>!a.seen).map(a=>({...a,s})));const isSA=isSuperAdminUser(currentSessionUser());
  const fc=outs.map(s=>({s,f:bankCashForecast(s.id,30),warn:controlOn('cashForecastAlert',s.id)?controlLimit('cashForecastAlert',s.id):null}));
  const ratios=outs.map(s=>({s,r:bankOutletRatios(s.id,cal.year,cal.month)}));const RK=['salary','rent','power','bank','fees'];const RL={salary:'Salary & incentive',rent:'Rent',power:'Electricity',bank:'Bank charges',fees:'Card / UPI fees'};
  const maxOf=k=>Math.max(...ratios.map(x=>x.r.pct[k]==null?-1:x.r.pct[k]));
  const prevM=new Date(new Date().getFullYear(),new Date().getMonth()-1,1);const opKey='salonos_bank_onepager_sent_'+prevM.getFullYear()+'-'+String(prevM.getMonth()+1).padStart(2,'0');
  const opSent=(()=>{try{return !!localStorage.getItem(opKey);}catch(e){return true;}})();const opDue=new Date().getDate()>=3&&!opSent&&outs.some(s=>controlOn('bankOnePagerReminder',s.id));
  const markOp=()=>{try{localStorage.setItem(opKey,String(Date.now()));}catch(e){}setT(t=>t+1);};
  const shareOp=()=>{const ph0=(outletSettings(outs[0].id)||{}).ownerPhone||'';let ph=typeof waNumber==='function'?waNumber(ph0):'';
    if(!ph){const typed=window.prompt('Owner’s WhatsApp number:','');ph=typeof waNumber==='function'?waNumber(typed):String(typed||'').replace(/\D/g,'');if(!ph)return;}
    window.open('https://wa.me/'+ph+'?text='+encodeURIComponent(bankOnePagerText(outs,cal.year,cal.month)),'_blank','noopener');markOp();};
  const spark=(series,low)=>{if(!series||series.length<2)return null;const mn=Math.min(...series,low==null?Infinity:low),mx=Math.max(...series);const sp=Math.max(1,mx-mn);
    const pts=series.map((v,i)=>(i/(series.length-1)*118+1).toFixed(1)+','+(27-(v-mn)/sp*25).toFixed(1)).join(' ');
    return h('svg',{viewBox:'0 0 120 28',style:{width:120,height:28,display:'block'}},low!=null&&low>mn&&h('line',{x1:0,x2:120,y1:27-(low-mn)/sp*25,y2:27-(low-mn)/sp*25,stroke:'#c0392b',strokeDasharray:'3 2',strokeWidth:1}),h('polyline',{points:pts,fill:'none',stroke:'#2f5fe0',strokeWidth:1.6}));};
  const cfSids=cfOutlet==='all'?outs.map(s=>s.id):[Number(cfOutlet)||cfOutlet];const cf=bankCashFlow(cfSids,cal.year,cal.month,6);
  const mLbl=ym=>RPT_MONTHS[Number(ym.slice(5,7))-1].slice(0,3)+' '+ym.slice(2,4);const mx=Math.max(1,...cf.net.map(v=>Math.abs(v)));
  const money=v=>v?(v<0?'-':'')+moMoney(Math.abs(v)):'—';
  return h('div',{style:{marginTop:18}},
    opDue&&h('div',{style:{background:'rgba(47,95,224,0.07)',border:'1px solid rgba(47,95,224,0.3)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:12,fontSize:12.5,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}},
      '🧾 ',h('b',null,RPT_MONTHS[prevM.getMonth()]+' '+prevM.getFullYear()+' bank one-pager'),' has not been sent to the owner yet — pick that month above, then print or share it.',h('button',{className:'btn btn-ghost btn-sm',onClick:markOp},'Mark as sent')),
    h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',marginBottom:10}},
      h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{if(printBankOnePager(outs,cal.year,cal.month))markOp();}},'🧾 One-pager for '+RPT_MONTHS[cal.month]+' '+cal.year),
      h('button',{className:'btn btn-ghost btn-sm',onClick:shareOp},'📲 Share summary on WhatsApp'),
      h('button',{className:'btn btn-ghost btn-sm',title:'Printable quarterly review: health, money in / out, exceptions, payment speed',onClick:()=>printBankQuarterDeck(outs,cal.year,cal.month)},'📊 Quarterly review')),
    alerts.length>0&&h('div',{className:'card',style:{padding:'10px 14px',marginBottom:14,borderColor:'rgba(192,57,43,0.4)'}},
      h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}},h('b',null,'🔔 Checked / Final bank lines changed ('+alerts.length+')'),
        isSA&&h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{outs.forEach(s=>markBankChangeAlertsSeen(s.id,null));setT(t=>t+1);}},'Mark all seen')),
      h('div',{className:'table-wrap'},h('table',null,h('tbody',null,alerts.slice(-20).reverse().map(a=>h('tr',{key:a.id},h('td',null,rptShort(a.s)),h('td',null,a.date),h('td',{style:{textAlign:'right'}},moMoney(a.amount)),
        h('td',null,a.what+' ('+a.why+')'),h('td',{style:{color:'var(--text3)',fontSize:12}},a.by+' · '+new Date(a.at).toLocaleString('en-GB',DMY_DT)),
        h('td',null,isSA&&h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{markBankChangeAlertsSeen(a.s.id,[a.id]);setT(t=>t+1);}},'Seen')))))))),
    h('div',{className:'page-title',style:{fontSize:18}},'Unmapped bank lines by age'),
    h('div',{className:'page-sub',style:{marginBottom:8}},'Every month, counted from the bank date to today. “Checked” is the second-person review and Health the mapping health score (mapped 40%, checked 20%, ageing 25%, exceptions 15%) for '+RPT_MONTHS[cal.month]+' '+cal.year+'.'),
    h('div',{className:'card',style:{padding:0}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,['Outlet','0–7 days','8–30 days','Over 30 days','Oldest','Checked','On time','Health',''].map((t,i)=>h('th',{key:i,style:i&&i<8?{textAlign:'right'}:null},t)))),
      h('tbody',null,list.map(({s,a,rv,hs,nudge,sla})=>h('tr',{key:s.id},h('td',{style:{fontWeight:600}},rptShort(s)),cell(a.a.n,a.a.amt,'var(--text)'),cell(a.b.n,a.b.amt,'var(--orange)'),cell(a.c.n,a.c.amt,'var(--red)'),
        h('td',{style:{textAlign:'right',color:'var(--text3)'}},a.oldest?moDmy(a.oldest):'—'),
        h('td',{style:{textAlign:'right',color:rv.total&&rv.pct<100?'var(--orange)':'var(--green)'}},rv.total?rv.done+'/'+rv.total+' ('+rv.pct+'%)':'—'),
        h('td',{style:{textAlign:'right',color:sla?(sla.pct>=90?'var(--green)':sla.pct>=70?'var(--orange)':'var(--red)'):'var(--text3)'},title:sla?'Mapped within '+sla.days+' day(s): '+sla.on+' on time, '+sla.late+' late':'Turn on the mapping time target in Controls'},sla?sla.pct+'%':'—'),
        h('td',{style:{textAlign:'right',fontWeight:700,color:hs.score>=90?'var(--green)':hs.score>=70?'var(--orange)':'var(--red)'},title:'Mapped '+hs.mapped+'% · checked '+hs.reviewed+'% · ageing '+hs.ageing+' · '+hs.exceptions+' exception(s)'},hs.score),
        h('td',{style:{whiteSpace:'nowrap'}},onOpenOutletTab&&(a.a.n+a.b.n+a.c.n)>0&&h('button',{className:'btn btn-ghost btn-sm',onClick:()=>onOpenOutletTab(s,'bank-statement')},'Map'),
          nudge&&nudge.n>0&&h('button',{className:'btn btn-ghost btn-sm',title:nudgedAt(s.id)?'Last nudged '+new Date(nudgedAt(s.id)).toLocaleString('en-GB',DMY_DT):'Send a WhatsApp reminder to the outlet phone',onClick:()=>doNudge(s,nudge)},'📲 Nudge ('+nudge.n+')'+(nudgedAt(s.id)&&Date.now()-nudgedAt(s.id)<864e5?' ✓':''))))),
        list.length>1&&h('tr',{key:'tot',style:{fontWeight:700}},h('td',null,'All outlets'),...['a','b','c'].map(k=>h('td',{key:k,style:{textAlign:'right'}},tot(k)||'—')),h('td'),h('td'),h('td'),h('td'),h('td')))))),
    h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'flex-end',gap:8,flexWrap:'wrap',marginTop:18}},
      h('div',null,h('div',{className:'page-title',style:{fontSize:18}},'Cash flow by Nature — 6 months to '+RPT_MONTHS[cal.month]+' '+cal.year),
        h('div',{className:'page-sub'},'From the bank statement: money in less money out for each Nature (split lines by part). Unmapped lines show as “(not mapped)”.')),
      h('select',{className:'form-control',style:{width:'auto'},value:cfOutlet,onChange:e=>setCfOutlet(e.target.value)},h('option',{value:'all'},'All outlets'),outs.map(s=>h('option',{key:s.id,value:String(s.id)},rptShort(s))))),
    h('div',{className:'card',style:{padding:'10px 14px',marginTop:8}},
      h('svg',{viewBox:'0 0 600 120',style:{width:'100%',height:120,display:'block'},role:'img','aria-label':'Net cash flow by month'},
        h('line',{x1:0,x2:600,y1:60,y2:60,stroke:'currentColor',strokeOpacity:0.2}),
        cf.months.map((ym,i)=>{const v=cf.net[i];const hgt=Math.round(Math.abs(v)/mx*52);const x0=i*100+25;
          return h('g',{key:ym},h('rect',{x:x0,width:50,y:v>=0?60-hgt:60,height:Math.max(1,hgt),rx:4,fill:v>=0?'#2e7d32':'#c0392b',opacity:0.85},h('title',null,mLbl(ym)+': net '+money(v))),
            h('text',{x:x0+25,y:118,textAnchor:'middle',fontSize:11,fill:'currentColor',opacity:0.7},mLbl(ym)));})),
      h('div',{className:'table-wrap',style:{marginTop:6}},h('table',null,
        h('thead',null,h('tr',null,h('th',null,'Nature'),cf.months.map(ym=>h('th',{key:ym,style:{textAlign:'right'}},mLbl(ym))))),
        h('tbody',null,cf.rows.map(e=>h('tr',{key:e.nature},h('td',{style:{color:e.nature==='(not mapped)'?'var(--red)':undefined}},e.nature),e.net.map((v,i)=>h('td',{key:i,style:{textAlign:'right',color:v>0?'var(--green)':v<0?'var(--red)':'var(--text3)'}},money(v))))),
          h('tr',{style:{fontWeight:700}},h('td',null,'Money in'),cf.tin.map((v,i)=>h('td',{key:i,style:{textAlign:'right'}},money(v)))),
          h('tr',{style:{fontWeight:700}},h('td',null,'Money out'),cf.tout.map((v,i)=>h('td',{key:i,style:{textAlign:'right'}},money(v)))),
          h('tr',{style:{fontWeight:700}},h('td',null,'Net'),cf.net.map((v,i)=>h('td',{key:i,style:{textAlign:'right',color:v>=0?'var(--green)':'var(--red)'}},money(v)))))))),
    h('div',{className:'page-title',style:{fontSize:18,marginTop:18}},'Bank balance forecast — next 30 days'),
    h('div',{className:'page-sub',style:{marginBottom:8}},'From the last closing balance in the statement: average daily settlements in, regular payments (rent, salary, EMIs …) and unpaid invoices by due date out. A guide, not a promise.'),
    h('div',{className:'card',style:{padding:0}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,['Outlet','Balance (as of)','In per day','Payments due','Lowest point','30 days on',''].map((t,i)=>h('th',{key:i,style:i&&i<6?{textAlign:'right'}:null},t)))),
      h('tbody',null,fc.map(({s,f,warn})=>h('tr',{key:s.id},h('td',{style:{fontWeight:600}},rptShort(s)),
        !f?h('td',{colSpan:6,style:{color:'var(--text3)'}},'No closing balance in the statement yet'):h(React.Fragment,null,
          h('td',{style:{textAlign:'right'}},moMoney(f.start),h('div',{style:{fontSize:11,color:'var(--text3)'}},f.startDate)),h('td',{style:{textAlign:'right'}},moMoney(f.inflowDay)),
          h('td',{style:{textAlign:'right'},title:f.outs.slice(0,12).map(z=>z.date.toLocaleDateString('en-GB',DMY_D)+' '+z.label+' ₹'+z.amount.toLocaleString('en-IN')).join('\n')},moMoney(f.payments),h('div',{style:{fontSize:11,color:'var(--text3)'}},f.outs.length+' item(s)')),
          h('td',{style:{textAlign:'right',fontWeight:700,color:warn!=null&&f.min<warn?'var(--red)':f.min<0?'var(--red)':'var(--text)'}},(f.min<0?'-':'')+moMoney(Math.abs(f.min)),h('div',{style:{fontSize:11,color:'var(--text3)',fontWeight:400}},f.minDate.toLocaleDateString('en-GB',DMY_D)),
            warn!=null&&f.min<warn&&h('div',{style:{fontSize:11,color:'var(--red)'}},'⚠ below '+moMoney(warn))),
          h('td',{style:{textAlign:'right'}},(f.end<0?'-':'')+moMoney(Math.abs(f.end))),h('td',null,spark(f.series,warn))))))))),
    h('div',{className:'page-title',style:{fontSize:18,marginTop:18}},'Outlet comparison — '+RPT_MONTHS[cal.month]+' '+cal.year),
    h('div',{className:'page-sub',style:{marginBottom:8}},'Costs paid from the bank as % of sales (Cradlee cash + card + UPI). Card / UPI fees = card and UPI sales of the month less their settlements. Highest in each column in red.'),
    h('div',{className:'card',style:{padding:0}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,h('th',null,'Outlet'),h('th',{style:{textAlign:'right'}},'Sales'),RK.map(k=>h('th',{key:k,style:{textAlign:'right'}},RL[k])))),
      h('tbody',null,ratios.map(({s,r})=>h('tr',{key:s.id},h('td',{style:{fontWeight:600}},rptShort(s)),h('td',{style:{textAlign:'right'}},r.sales?moMoney(r.sales):'—'),
        RK.map(k=>{const v=r.pct[k];const top=ratios.length>1&&v!=null&&v>0&&v===maxOf(k);return h('td',{key:k,style:{textAlign:'right',color:top?'var(--red)':undefined,fontWeight:top?700:400},title:r.vals[k]?moMoney(r.vals[k]):''},v==null?'—':v+'%');}))))))),
    h('div',{className:'page-title',style:{fontSize:18,marginTop:18}},'Mapping by person — '+RPT_MONTHS[cal.month]+' '+cal.year),
    h('div',{className:'page-sub',style:{marginBottom:8}},'From the mapping pop-up: lines mapped, how many came from a suggestion or were mapped automatically on import, suggestions changed by hand, undone, and lines checked in review.'),
    !P.length?h('div',{className:'card',style:{fontSize:12.5,color:'var(--text3)'}},'No mapping recorded for this month yet.')
    :h('div',{className:'card',style:{padding:0}},h('div',{className:'table-wrap'},h('table',null,
      h('thead',null,h('tr',null,['Person','Lines mapped','From a suggestion','Automatic','Suggestions changed','Undone','Lines checked','Outlets'].map((t,i)=>h('th',{key:i,style:i&&i<7?{textAlign:'right'}:null},t)))),
      h('tbody',null,P.map(x=>h('tr',{key:x.user},h('td',{style:{fontWeight:600}},x.user),...['mapped','fromSugg','auto','changed','undone','checked'].map(k=>h('td',{key:k,style:{textAlign:'right'}},x[k]||'—')),
        h('td',{style:{fontSize:12,color:'var(--text3)'}},[...x.outlets].join(', ')))))))));
}
function BankStaleStrip({salonId}){
  const h=React.createElement;if(!salonId||!controlOn('bankRecoAlert',salonId))return null;
  const r=bankRecoStatusFor(salonId,new Date().getFullYear(),new Date().getMonth());if(!r.stale)return null;
  return h('div',{style:{background:'rgba(224,82,82,0.08)',border:'1px solid rgba(224,82,82,0.35)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:12,fontSize:12.5}},
    '🏦 ',h('b',null,r.stale+' bank line'+(r.stale===1?'':'s')),' ('+moMoney(r.staleAmt)+') older than 7 days have no Nature and are not linked — filter Nature = (blank) to clear them.');
}

// ── Year on year (Outlet Dashboard) ──
function YoyCard({salon,period}){
  const h=React.createElement;const sid=salon&&salon.id;if(sid==null)return null;
  const c=periodToCalendar(period)||{year:new Date().getFullYear(),month:new Date().getMonth()};
  const get=(y,m)=>{try{const f=calToFYMI(y,m);return plBuild(sid,f.fy,f.mi);}catch(e){return null;}};
  const a=get(c.year,c.month),b=get(c.year-1,c.month);if(!a)return null;
  const ch=(x,y)=>y?((x-y)/Math.abs(y)*100):null;
  const item=(l,x,y,cost)=>{const p=ch(x,y);const good=p==null?null:cost?p<=0:p>=0;
    return h('div',{style:{flex:'1 1 150px',minWidth:0}},h('div',{style:{fontSize:11,color:'var(--text3)',textTransform:'uppercase'}},l),
      h('div',{style:{fontWeight:700,fontSize:17}},moMoney(x)),h('div',{style:{fontSize:12,color:'var(--text3)'}},'last year '+(y?moMoney(y):'—'),
        p!=null&&h('span',{style:{marginLeft:6,fontWeight:700,color:good?'var(--green)':'var(--red)'}},(p>=0?'▲ ':'▼ ')+Math.abs(Math.round(p))+'%')));};
  const has=b&&(b.revenue||b.ebitda);
  return h('div',{className:'card',style:{marginBottom:16}},
    h('div',{className:'card-title'},'📆 '+MO_M[c.month]+' '+c.year+' against '+MO_M[c.month]+' '+(c.year-1)),
    has?h('div',{style:{display:'flex',gap:14,flexWrap:'wrap'}},item('Revenue',a.revenue,b.revenue),item('Employee cost',(a.sections[2]||{}).tot||0,(b.sections[2]||{}).tot||0,true),item('EBITDA',a.ebitda,b.ebitda),item('Profit before tax',a.pbt,b.pbt))
      :h('div',{style:{fontSize:12.5,color:'var(--text3)'}},'No figures for '+MO_M[c.month]+' '+(c.year-1)+' — enter last year’s totals in Previous Months P&L to compare.'));
}
// ── Budget pace strip (Outlet Dashboard) ──
function BudgetPaceStrip({salon}){
  const h=React.createElement;const sid=salon&&salon.id;if(sid==null||!controlOn('budgetAlert',sid))return null;
  const t=new Date();let ov=[];try{const r=mtdPnlFor(sid,t.getFullYear(),t.getMonth());ov=budgetOverruns(sid,r,calToFYMI(t.getFullYear(),t.getMonth()).fy);}catch(e){return null;}
  if(!ov.length)return null;
  return h('div',{style:{background:'rgba(224,165,48,0.1)',border:'1px solid rgba(224,165,48,0.4)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:12,fontSize:12.5}},
    '📊 Against budget so far this month: ',ov.slice(0,4).map((o,i)=>h('span',{key:i},i?' · ':'',h('b',null,o.name),' '+moMoney(o.mtd)+(o.rev?' (behind pace ':' (pace ')+moMoney(o.pace)+')')),ov.length>4?' · +'+(ov.length-4)+' more':'');
}
// ── Health trend: last 6 months' scores as a mini bar row ──
function healthTrendFor(sid,y,m){
  const out=[];for(let k=5;k>=0;k--){const d=new Date(y,m-k,1);let sc=null;try{const r=outletHealthFor(sid,d.getFullYear(),d.getMonth());sc=r?r.score:null;}catch(e){}out.push({label:MO_M[d.getMonth()],score:sc});}
  return out;
}
function HealthSpark({trend}){
  const h=React.createElement;
  return h('span',{style:{display:'inline-flex',alignItems:'flex-end',gap:2,height:22},title:trend.map(t=>t.label+': '+(t.score==null?'—':t.score)).join(' · ')},
    trend.map((t,i)=>h('span',{key:i,style:{width:6,height:Math.max(2,Math.round((t.score||0)/100*22)),borderRadius:1,background:t.score==null?'var(--border)':t.score>=80?'var(--green)':t.score>=60?'var(--orange)':'var(--red)'}})));
}
