// ── UI/UX pass (test build) ──
// Text size switch · in-app message window instead of browser alerts · checks strip (outlet
// dashboard + P&L) · phone helpers (cards, bottom action bar) · Master Dashboard group overview.
const UX_M=['January','February','March','April','May','June','July','August','September','October','November','December'];
const uxR=n=>'₹'+Math.round(Math.abs(Number(n)||0)).toLocaleString('en-IN');
const uxL=n=>{const a=Math.abs(Number(n)||0);return(a>=1e5?'₹'+(a/1e5).toFixed(2)+'L':uxR(a));};

// ═════════ Text size (this device only) ═════════
const UX_SIZES=[100,110,120,130];
function uxFontScale(){const v=Number(localStorage.getItem('salonos_textsize'))||100;return UX_SIZES.includes(v)?v:100;}
function uxApplyFontScale(v){try{document.documentElement.style.setProperty('--ux-zoom',String(v/100));document.body.classList.toggle('ux-zoomed',v!==100);}catch(e){}}
function uxNextFontScale(){const v=uxFontScale();const n=UX_SIZES[(UX_SIZES.indexOf(v)+1)%UX_SIZES.length];localStorage.setItem('salonos_textsize',String(n));uxApplyFontScale(n);if(typeof _addToast==='function')_addToast('Text size '+n+'%','info',1800);return n;}
(function(){if(typeof document==='undefined')return;const go=()=>uxApplyFontScale(uxFontScale());if(document.body)go();else document.addEventListener('DOMContentLoaded',go);})();

// ═════════ In-app message window (replaces the browser's alert box) ═════════
function uxShowMessage(msg){
  const text=String(msg==null?'':msg).replace(/\n*💡 How to fix:[\s\S]*$/,'').trim();
  const isErr=/\b(can['’]?t|cannot|not allowed|missing|first|locked|failed|error|invalid|must|no |not |only )/i.test(text);
  const fx=isErr&&typeof fixHintFor==='function'?fixHintFor(text):null;
  const m=text.match(/^([^\n]{6,120}?[.!?])(\s+|\n)([\s\S]+)$/);const title=m?m[1]:(text.length<=120&&!/\n/.test(text)?text:(isErr?'Check this':'Message'));const body=m?m[3]:(title===text?'':text);
  const ov=document.createElement('div');ov.className='ux-msg-ov';
  const box=document.createElement('div');box.className='ux-msg';box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');
  const head=document.createElement('div');head.className='ux-msg-head';
  const ic=document.createElement('div');ic.className='ux-msg-ic '+(isErr?'err':'info');ic.textContent=isErr?'!':'i';
  const tw=document.createElement('div');const t=document.createElement('div');t.className='ux-msg-title';t.textContent=title;tw.appendChild(t);
  if(body){const b=document.createElement('div');b.className='ux-msg-body';b.textContent=body;tw.appendChild(b);}
  head.append(ic,tw);box.appendChild(head);
  if(fx&&fx.hint){const f=document.createElement('div');f.className='ux-msg-fix';const s=document.createElement('b');s.textContent='How to fix: ';f.append(s,document.createTextNode(fx.hint));box.appendChild(f);}
  const act=document.createElement('div');act.className='ux-msg-act';
  const close=()=>{ov.remove();document.removeEventListener('keydown',key,true);};
  const key=e=>{if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();e.stopPropagation();close();}};
  const ok=document.createElement('button');ok.className='btn btn-ghost';ok.textContent=fx&&fx.links&&fx.links.length?'Back':'OK';ok.onclick=close;act.appendChild(ok);
  ((fx&&fx.links)||[]).slice(0,2).forEach((l,i)=>{const a=document.createElement('button');a.className='btn '+(i===0?'btn-primary':'btn-ghost');a.textContent=l.label+' →';a.onclick=()=>{close();location.hash=l.href.replace(/^#/,'');};act.appendChild(a);});
  box.appendChild(act);ov.appendChild(box);ov.addEventListener('click',e=>{if(e.target===ov)close();});
  document.body.appendChild(ov);document.addEventListener('keydown',key,true);setTimeout(()=>{try{(act.lastChild||ok).focus();}catch(e){}},30);
}
(function(){if(typeof window==='undefined'||window.__uxAlert)return;window.__uxAlert=true;window.__nativeAlert=window.__nativeAlert||window.alert.bind(window);
  window.alert=function(msg){try{if(!document.body)return window.__nativeAlert(msg);uxShowMessage(msg);}catch(e){window.__nativeAlert(msg);}};})();

// ═════════ Checks strip ═════════
// items: [{key,label,tone:'red'|'amber'|'green',title,open:()=>element | onClick}]
function ChecksStrip({items,right,title}){
  const h=React.createElement;const [open,setOpen]=useState(null);const list=(items||[]).filter(Boolean);
  const cur=list.find(x=>x.key===open);
  return h('div',{className:'ux-checks'},
    h('div',{className:'ux-checks-row'},
      h('span',{className:'ux-checks-lbl'},title||'Checks'),
      list.map(x=>h('button',{key:x.key,type:'button',className:'ux-chip ux-'+x.tone+(open===x.key?' on':''),title:x.title||'',
        onClick:()=>{if(x.onClick){x.onClick();return;}if(x.open)setOpen(o=>o===x.key?null:x.key);}},
        x.tone==='green'?'✓ ':x.tone==='red'?'⚠ ':'',x.label,x.open?h('span',{className:'ux-chev'},open===x.key?' ▴':' ▾'):x.onClick?h('span',{className:'ux-chev'},' →'):null)),
      right&&h('span',{style:{marginLeft:'auto',display:'flex',gap:6}},right)),
    cur&&cur.open&&h('div',{className:'ux-checks-open'},cur.open()));
}
const uxTry=(f,d)=>{try{return f();}catch(e){return d;}};
function OutletChecksStrip({salon,onNavTab}){
  const h=React.createElement;const sid=salon&&salon.id;
  const S=useMemo(()=>{if(sid==null)return null;const t=new Date();const pm=t.getMonth()===0?{y:t.getFullYear()-1,m:11}:{y:t.getFullYear(),m:t.getMonth()-1};
    const F=uxTry(()=>mcForecast(sid),null);let cash=null;if(F&&F.bal){cash=(Number(F.bal.b)||0)+F.inPerDay*30-F.out.reduce((a,x)=>a+x.amt,0)-F.overdue.reduce((a,x)=>a+x.amt,0);}
    const due=uxTry(()=>duePlan(sid),null);const cb=uxTry(()=>cashBookDays(sid,60),[]);const tds=uxTry(()=>tdsPlan(sid),null);const pew=uxTry(()=>pewAnalyse(sid,pm.y,pm.m),null);
    const p=uxTry(()=>loadTallyPushed(sid),{inv:{},bank:{}});const from=new Date(t.getFullYear(),t.getMonth()-2,1).toISOString().slice(0,7);
    const inR=d=>(tallyIsoOf(d)||'')>=from;const bills=uxTry(()=>loadVendorInvoices(sid),[]).filter(i=>i.docNature!=='Performa Invoice'&&inR(i.bookingDate||i.invoiceDate));
    const notSent=bills.filter(i=>!(p.inv||{})[i.id]).length+uxTry(()=>loadBankStatementRows(sid),[]).filter(r=>(r.debit||r.credit)&&inR(r.transactionDate)&&!(p.bank||{})[r.id]).length;
    return{cash,due,cbNeg:cb.filter(x=>x.bal<-1).length,cbHas:cb.length>0,tdsBad:tds?tds.list.filter(x=>x.noTds.length).length:0,noCopy:bills.filter(i=>!i.attachment).length,notSent,pew,pm};},[sid]);
  if(!S)return null;
  const od=S.due?S.due.overdue:[];const odAmt=od.reduce((t,r)=>t+r.bal,0);const miss=S.pew?S.pew.missing.filter(x=>!x.ok).length:0;
  const items=[
    S.cash!=null&&{key:'cash',tone:S.cash<0?'red':'green',label:S.cash<0?'Cash short '+uxR(S.cash)+' in 30 days':'Cash OK for 30 days',open:()=>h(CashOutlookCard,{salon,onNavTab})},
    S.due&&{key:'due',tone:od.length?'red':'green',label:od.length?od.length+' invoices overdue · '+uxL(odAmt):'No overdue invoices',open:()=>h(DuePaymentsCard,{salon,onNavTab})},
    S.cbHas&&{key:'cb',tone:S.cbNeg?'amber':'green',label:S.cbNeg?S.cbNeg+' cash book days':'Cash book OK',open:()=>h(CashBookCheck,{sid})},
    S.noCopy>0&&{key:'copy',tone:'amber',label:S.noCopy+' invoices without copy',title:'Last 3 months — attach them in bulk on Vendors → Invoices',onClick:()=>onNavTab&&onNavTab('vendors')},
    {key:'tally',tone:S.notSent?'amber':'green',label:S.notSent?S.notSent+' not sent to '+(typeof accSoftOf==='function'?accSoftOf(sid):'Tally'):'All sent to Tally',title:'Last 3 months',onClick:()=>onNavTab&&onNavTab('tally-export')},
    {key:'tds',tone:S.tdsBad?'red':'green',label:S.tdsBad?S.tdsBad+' TDS gaps':'TDS',open:()=>h(TdsCheck,{sid})},
    S.pew&&{key:'exp',tone:miss?'amber':'green',label:miss?miss+' expenses missing ('+UX_M[S.pm.m].slice(0,3)+')':'Expenses complete',title:'Expense check for '+UX_M[S.pm.m]+' — open the P&L to see it',onClick:()=>onNavTab&&onNavTab('outlet-pnl')}];
  return h('div',{className:'card',style:{marginBottom:16,padding:'12px 14px'}},h(ChecksStrip,{items,title:'Checks — tap one to open it'}));
}
function PnlChecksStrip({salon,period,onNavTab}){
  const h=React.createElement;const sid=salon&&salon.id;const cal=sid!=null&&typeof periodToCalendar==='function'?periodToCalendar(period):null;
  const S=useMemo(()=>{if(!cal)return null;const a=uxTry(()=>pewAnalyse(sid,cal.year,cal.month),null);const v=uxTry(()=>pvcRows(sid,cal.year,cal.month),[]);
    let over=0;uxTry(()=>{const B=pnlBudgets(sid);const L=operatingExpensesFor(sid,cal.year,cal.month).lines||[];L.forEach(l=>{const b=Number(B[l.name])||0;if(b>0&&Number(l.amt)>b)over++;});},0);
    return{a,vBad:v.filter(r=>!r.ok).length,vAll:v.length,over};},[sid,cal&&cal.year,cal&&cal.month]);
  if(!S)return null;const a=S.a;const miss=a?a.missing.filter(x=>!x.ok).length:0;const moves=a?a.moves.length:0;
  const watch=()=>h(PnlExpenseWatch,{salon,period,onNavTab});
  const items=[
    {key:'vb',tone:S.vBad?'red':'green',label:S.vBad?S.vBad+' vendor bills not in P&L':'Vendor bills',open:()=>h(PnlVendorBillCheck,{salon,period,onNavTab})},
    a&&a.bankWarn&&{key:'bank',tone:'red',label:'Bank charges '+a.bankWarn.pct+'% of revenue',open:watch},
    a&&{key:'miss',tone:miss?'amber':'green',label:miss?miss+' expenses missing':'Nothing missing',open:watch},
    a&&moves>0&&{key:'mv',tone:'amber',label:moves+' big changes',open:watch},
    a&&a.noAttach&&a.noAttach.length>0&&{key:'att',tone:'amber',label:a.noAttach.length+' without copy',open:watch},
    {key:'bud',tone:S.over?'amber':'green',label:S.over?'Budget: '+S.over+' over':'Budget',open:watch}];
  return h('div',{className:'card',style:{marginBottom:12,padding:'12px 14px'}},h(ChecksStrip,{items,title:'Checks',right:typeof OwnerReportButton==='function'?h(OwnerReportButton,{salon,period}):null}));
}

// ═════════ Phone helpers ═════════
function useIsPhone(){const q='(max-width: 640px)';const [p,setP]=useState(()=>typeof matchMedia==='function'&&matchMedia(q).matches);
  useEffect(()=>{if(typeof matchMedia!=='function')return;const m=matchMedia(q);const f=()=>setP(m.matches);m.addEventListener?m.addEventListener('change',f):m.addListener(f);return()=>{m.removeEventListener?m.removeEventListener('change',f):m.removeListener(f);};},[]);return p;}
function PhoneActionBar({actions}){
  const h=React.createElement;const phone=useIsPhone();if(!phone)return null;
  return h('div',{className:'ux-phonebar'},(actions||[]).filter(Boolean).map(a=>h('button',{key:a.label,type:'button',onClick:a.onClick},h('span',{className:'ux-pb-ic'},a.icon),a.label)));
}

// ═════════ Master Dashboard — group overview ═════════
function uxOutletMonth(s,y,m){
  const {fy,mi}=calToFYMI(y,m);const P=uxTry(()=>plBuild(s.id,fy,mi),null);const rev=P?Number(P.revenue)||0:0;
  const emp=P?((P.sections.find(x=>/Employee/.test(x.sec))||{}).tot||0):0;const issues=[];
  const bw=uxTry(()=>pewBankChargeWarn(s.id,y,m),null);if(bw)issues.push({tone:'red',t:'Bank charges wrong',d:'Bank settlements missing or not mapped — charges '+bw.pct+'% of revenue',tab:'collection-sheet'});
  const gsum=(yy,mm)=>uxTry(()=>{const g=plRevenueGrossFor(s.id,yy,mm);return g&&typeof g==='object'?Object.values(g).reduce((t,v)=>t+(Number(v)||0),0):Number(g)||0;},0);
  const started=rev>0||[1,2,3].some(k=>{const d=new Date(y,m-k,1);return gsum(d.getFullYear(),d.getMonth())>0;});
  if(!started)return{s,name:String(s.name).split('—')[0].replace(/^Cut & Style\s+/,'').trim(),notStarted:true};
  if(!rev)issues.push({tone:'amber',t:'No sales entered',d:'No sales entered for '+UX_M[m],tab:'daily-sales'});
  const due=uxTry(()=>duePlan(s.id),null);const od=due?due.overdue:[];if(od.length)issues.push({tone:'amber',t:od.length+' overdue invoices',d:od.length+' invoices overdue — '+uxR(od.reduce((t,r)=>t+r.bal,0)),tab:'vendor-checks'});
  const pew=rev?uxTry(()=>pewAnalyse(s.id,y,m),null):null;const miss=pew?pew.missing.filter(x=>!x.ok):[];if(miss.length)issues.push({tone:'amber',t:miss[0].name+' missing',d:miss.map(x=>x.name).slice(0,3).join(', ')+' not booked for '+UX_M[m],tab:'outlet-pnl'});
  return{s,name:String(s.name).split('—')[0].replace(/^Cut & Style\s+/,'').trim(),rev,emp,ebitda:P?Number(P.ebitda)||0:0,final:uxTry(()=>isPnlFinal(s.id,fy,mi),false),issues};
}
function GroupOverviewCard({accessibleSalons,onOpenOutletTab}){
  const h=React.createElement;const t=new Date();const [cal,setCal]=useState({y:t.getMonth()===0?t.getFullYear()-1:t.getFullYear(),m:(t.getMonth()+11)%12});
  const salons=(accessibleSalons||[]).filter(s=>s.status==='Active');
  const all=useMemo(()=>salons.map(s=>uxTry(()=>uxOutletMonth(s,cal.y,cal.m),null)).filter(Boolean),[cal.y,cal.m,salons.length]);
  const rows=all.filter(r=>!r.notStarted),idle=all.filter(r=>r.notStarted);
  const rev=rows.reduce((a,r)=>a+r.rev,0),emp=rows.filter(r=>r.rev>0).reduce((a,r)=>a+r.emp,0),withSales=rows.filter(r=>r.rev>0).length,fin=rows.filter(r=>r.final).length;
  const attention=rows.filter(r=>r.issues.some(i=>i.tone==='red')||r.issues.length>=2||(!r.rev));
  const doFirst=[];const byT={};rows.forEach(r=>r.issues.filter(i=>i.tone==='red'||/No sales/.test(i.t)).forEach(i=>{(byT[i.t]=byT[i.t]||{i,list:[]}).list.push(r);}));
  Object.values(byT).forEach(g=>doFirst.push({tone:g.i.tone,text:(g.i.tone==='red'?'Bank settlements missing for '+UX_M[cal.m]+' — ':g.i.t+' — ')+g.list.map(r=>r.name).join(', '),open:g.list[0],tab:g.i.tab}));
  uxTry(()=>rows.forEach(r=>{const F=mcForecast(r.s.id);if(!F||!F.bal)return;const end=(Number(F.bal.b)||0)+F.inPerDay*30-F.out.reduce((a,x)=>a+x.amt,0)-F.overdue.reduce((a,x)=>a+x.amt,0);
    if(end<0)doFirst.push({tone:'red',text:r.name+' cash short '+uxR(end)+' in the next 30 days',open:r,tab:'outlet-dashboard'});}),0);
  const shift=k=>{const d=new Date(cal.y,cal.m+k,1);setCal({y:d.getFullYear(),m:d.getMonth()});};
  const open=(r,tab)=>onOpenOutletTab&&onOpenOutletTab(r.s,tab||'outlet-dashboard');
  const metric=(l,v,s,c)=>h('div',{className:'ux-metric'},h('div',{className:'ux-metric-l'},l),h('div',{className:'ux-metric-v',style:c?{color:c}:undefined},v),h('div',{className:'ux-metric-s'},s));
  const worst=r=>r.issues.find(i=>i.tone==='red')||r.issues[0];
  return h('div',{className:'card',style:{marginBottom:16}},
    h('div',{style:{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:12}},h('b',{style:{fontSize:15}},'All outlets'),
      h('div',{className:'fd-date'},h('button',{onClick:()=>shift(-1),'aria-label':'Previous month'},'‹'),h('span',{className:'lbl'},UX_M[cal.m].slice(0,3)+' '+cal.y),h('button',{onClick:()=>shift(1),'aria-label':'Next month'},'›'))),
    h('div',{className:'ux-metrics'},
      metric('Group revenue',uxL(rev),withSales+' outlet'+(withSales===1?'':'s')+' with sales'),
      metric('Employee cost',rev?Math.round(emp/rev*1000)/10+'%':'—','of revenue'),
      metric('P&L final',fin+' of '+rows.length,fin<rows.length?'months not closed':'all closed',fin<rows.length?'var(--orange)':'var(--green)'),
      metric('Needs attention',String(attention.length),'outlets',attention.length?'var(--red)':'var(--green)')),
    doFirst.length>0&&h('div',{className:'ux-dofirst'},h('div',{style:{fontWeight:600,marginBottom:4}},'Do these first'),
      doFirst.slice(0,5).map((d,i)=>h('div',{key:i,className:'ux-dofirst-row'},h('span',null,d.text),h('button',{type:'button',className:'ux-link',onClick:()=>open(d.open,d.tab)},'Open →')))),
    h('div',{className:'table-wrap'},h('table',{className:'ux-otable'},
      h('thead',null,h('tr',null,h('th',null,'Outlet'),h('th',{style:{textAlign:'right'}},'Revenue'),h('th',{style:{textAlign:'right'}},'EBITDA'),h('th',null,'P&L'),h('th',null,'Status'))),
      h('tbody',null,rows.slice().sort((a,b)=>b.rev-a.rev).map(r=>{const w=worst(r);const pct=r.rev?Math.round(r.ebitda/r.rev*1000)/10:null;
        return h('tr',{key:r.s.id,onClick:()=>open(r,'outlet-dashboard'),style:{cursor:'pointer'},title:'Open '+r.name},
          h('td',{style:{fontWeight:600}},r.name),h('td',{style:{textAlign:'right'}},r.rev?uxR(r.rev):'—'),
          h('td',{style:{textAlign:'right',color:pct==null?'var(--text3)':pct<0?'var(--red)':'var(--green)'}},pct==null?'—':pct+'%'),
          h('td',null,r.final?h('span',{className:'ux-pill ux-green'},'Final'):h('span',{className:'ux-pill ux-gray'},'Draft')),
          h('td',null,w?h('span',{className:'ux-pill ux-'+w.tone,title:w.d},w.t):h('span',{className:'ux-pill ux-green'},'✓ OK')));})))),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:6}},'Click an outlet to open its dashboard.'+(idle.length?' No sales in the last 4 months (not counted above): '+idle.map(r=>r.name).join(', ')+'.':'')));
}
