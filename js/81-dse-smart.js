// Daily Sales & Exp, made easier to read (js/05 mounts these):
//  · DseTodayPanel — the chosen day at a glance (sales, collection, expenses, cash in hand, each
//    against the usual), what is still left for the day, and plain-language alerts.
//  · DseGroupPeriodTotals — expenses rolled up by Expense Group for any From–To period, with each
//    group's items, share of the total and of sales, average per day and the previous period.
//  · Day-end check for Salon Managers at Sign Out (EodLogoutModal, mounted by App in js/14):
//    Attendance, Daily Sales & Exp and Vendor Invoices for today — done, or a reason to leave anyway.
const DSS_M=n=>'₹'+Math.round(Number(n)||0).toLocaleString('en-IN');
function dssIso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function dssAdd(iso,n){const d=new Date(iso+'T00:00:00');d.setDate(d.getDate()+n);return dssIso(d);}
function dssDays(from,to){const out=[];for(let i=from;i<=to&&out.length<800;i=dssAdd(i,1))out.push(i);return out;}
function dssDmy(iso){return String(iso||'').split('-').reverse().join('/');}
function dssLoad(key,sid,def){try{const v=JSON.parse(cachedLocalGet(outletKey(key,sid))||'null');return v==null?def:v;}catch(e){return def;}}
// Signed expense of one row on one day — Penalties are money recovered from staff, so they reduce the total (same as the sheet's Final Total Exp.).
function dssRowAmt(data,iso,ri){const v=Number(((data||{})[iso]||{})[ri])||0;return EXPENSE_ROWS[ri]&&EXPENSE_ROWS[ri].name==='Penalties'?-v:v;}
function dssDayExp(data,iso){return EXPENSE_ROWS.reduce((t,r,ri)=>t+dssRowAmt(data,iso,ri),0);}
function dssDaySale(sales,iso){const d=(sales||{})[iso]||{};const n=k=>Number(d[k])||0;return n(0)+n(1)+n(2)+n(3)+n(4)+n(14)+n(15)+n(16)+n(19)+n(20);} // cash, card, UPI, Luzo, credit sale, apps (js/05 IDX_*)

// ── Period totals by Expense Group ──
function dseGroupTotals(sid,data,sales,from,to){
  const days=dssDays(from,to);const groups={};let total=0,saleTotal=0,active=0;
  days.forEach(iso=>{let any=false;EXPENSE_ROWS.forEach((r,ri)=>{if(!expenseRowVisibleFor(r,sid))return;const a=dssRowAmt(data,iso,ri);if(!a)return;any=true;
      const g=groups[r.group]=groups[r.group]||{group:r.group,amount:0,items:{},days:new Set()};g.amount+=a;g.items[r.name]=(g.items[r.name]||0)+a;g.days.add(iso);total+=a;});
    if(any)active++;saleTotal+=dssDaySale(sales,iso);});
  const list=Object.values(groups).map(g=>({...g,days:g.days.size,items:Object.entries(g.items).map(([name,amount])=>({name,amount})).sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount))})).sort((a,b)=>b.amount-a.amount);
  return{list,total,saleTotal,days:days.length,active};
}
function DseGroupPeriodTotals({salonId,data,sales,anchorIso}){
  const h=React.createElement;
  const a=anchorIso||dssIso(new Date());
  const [from,setFrom]=useState(a.slice(0,8)+'01');const [to,setTo]=useState(a);
  const [open,setOpen]=useState({});const [showPrev,setShowPrev]=useState(true);
  useEffect(()=>{setFrom(a.slice(0,8)+'01');setTo(a);},[salonId]);
  const ok=from&&to&&from<=to;
  const cur=useMemo(()=>ok?dseGroupTotals(salonId,data,sales,from,to):null,[salonId,data,sales,from,to]);
  const len=ok?dssDays(from,to).length:0;const pTo=ok?dssAdd(from,-1):'';const pFrom=ok?dssAdd(from,-len):'';
  const prev=useMemo(()=>ok?dseGroupTotals(salonId,data,sales,pFrom,pTo):null,[salonId,data,sales,pFrom,pTo]);
  const prevOf=g=>{const p=prev&&prev.list.find(x=>x.group===g);return p?p.amount:0;};
  const chg=(n,p)=>{if(!p&&!n)return h('span',{style:{color:'var(--text3)'}},'—');if(!p)return h('span',{style:{color:'var(--red)'}},'new');const pc=Math.round((n-p)/Math.abs(p)*100);
    return h('span',{style:{color:Math.abs(pc)<10?'var(--text3)':pc>0?'var(--red)':'var(--green)'}},(pc>0?'▲ +':pc<0?'▼ ':'')+pc+'%');};
  const today=dssIso(new Date());const t=new Date();
  const Q=[['This month',()=>[today.slice(0,8)+'01',today]],['Last month',()=>{const d=new Date(t.getFullYear(),t.getMonth(),0);return[dssIso(new Date(d.getFullYear(),d.getMonth(),1)),dssIso(d)];}],
    ['Last 7 days',()=>[dssAdd(today,-6),today]],['Last 30 days',()=>[dssAdd(today,-29),today]],
    ['This FY',()=>{const y=t.getMonth()>=3?t.getFullYear():t.getFullYear()-1;return[y+'-04-01',today];}]];
  const pct=(n,d)=>d?(Math.round(n/d*1000)/10)+'%':'—';
  const exportXl=()=>{if(!cur||typeof XLSX==='undefined')return;const rows=[['Expense Group','Item','Amount','% of expenses','% of sales','Avg per day','Previous period','Change %']];
    cur.list.forEach(g=>{const p=prevOf(g.group);rows.push([g.group,'',Math.round(g.amount),cur.total?Math.round(g.amount/cur.total*1000)/10:'',cur.saleTotal?Math.round(g.amount/cur.saleTotal*1000)/10:'',Math.round(g.amount/len),Math.round(p),p?Math.round((g.amount-p)/Math.abs(p)*100):'']);
      g.items.forEach(i=>rows.push(['',i.name,Math.round(i.amount)]));});
    rows.push(['Total','',Math.round(cur.total),100,cur.saleTotal?Math.round(cur.total/cur.saleTotal*1000)/10:'',Math.round(cur.total/len),Math.round(prev?prev.total:0)]);
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Expense groups');
    XLSX.writeFile(wb,'Expense groups '+String(outletSettings(salonId).name||'').split('—')[0].trim()+' '+dssDmy(from).replace(/\//g,'-')+' to '+dssDmy(to).replace(/\//g,'-')+'.xlsx');};
  const th=(x,r)=>h('th',{style:{textAlign:r?'right':'left',padding:'6px 8px',fontSize:11.5,whiteSpace:'nowrap'}},x);
  const td=(x,r,st)=>h('td',{style:{textAlign:r?'right':'left',padding:'6px 8px',whiteSpace:'nowrap',...(st||{})}},x);
  return h('div',{className:'card',style:{marginBottom:16}},
    h('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:10}},
      h('div',{style:{fontWeight:700,fontSize:15}},'📊 Expenses by group — selected period'),
      h('div',{style:{marginLeft:'auto',display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}},
        h('span',{style:{fontSize:12,color:'var(--text3)'}},'From'),h('input',{type:'date',className:'form-control',style:{width:'auto'},value:from,max:to||undefined,onChange:e=>e.target.value&&setFrom(e.target.value)}),
        h('span',{style:{fontSize:12,color:'var(--text3)'}},'to'),h('input',{type:'date',className:'form-control',style:{width:'auto'},value:to,min:from||undefined,onChange:e=>e.target.value&&setTo(e.target.value)}),
        typeof XLSX!=='undefined'?h('button',{className:'btn btn-ghost btn-sm',disabled:!cur||!cur.list.length,onClick:exportXl},'⬇ Excel'):null)),
    h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',marginBottom:10}},Q.map(([l,f])=>{const [qf,qt]=f();const on=qf===from&&qt===to;return h('button',{key:l,className:'btn btn-sm '+(on?'btn-primary':'btn-ghost'),onClick:()=>{setFrom(qf);setTo(qt);}},l);}),
      h('label',{style:{fontSize:12,display:'flex',gap:4,alignItems:'center',marginLeft:8,color:'var(--text2)'}},h('input',{type:'checkbox',checked:showPrev,onChange:e=>setShowPrev(e.target.checked)}),'Compare with the previous '+len+' day'+(len===1?'':'s'))),
    !ok?h('div',{style:{color:'var(--red)',fontSize:12.5}},'The From date must be on or before the To date.')
    :!cur.list.length?h('div',{style:{fontSize:12.5,color:'var(--text3)'}},'No expenses entered between '+dssDmy(from)+' and '+dssDmy(to)+'.')
    :h('div',null,
      h('div',{style:{display:'flex',gap:10,flexWrap:'wrap',marginBottom:12}},
        [['Total expenses',DSS_M(cur.total),'var(--red)'],['Sales in the period',DSS_M(cur.saleTotal),'var(--green)'],['Expenses ÷ sales',pct(cur.total,cur.saleTotal),cur.saleTotal&&cur.total/cur.saleTotal>0.25?'var(--red)':'var(--text)'],
          ['Average per day',DSS_M(cur.total/len),'var(--text)'],['Days with expenses',cur.active+' of '+len,'var(--text)']].concat(showPrev&&prev?[['Previous period',DSS_M(prev.total),'var(--text2)']]:[])
          .map(([l,v,c])=>h('div',{key:l,style:{padding:'8px 12px',border:'1px solid var(--border)',borderRadius:8,minWidth:130}},h('div',{style:{fontSize:11.5,color:'var(--text3)'}},l),h('div',{style:{fontSize:17,fontWeight:700,color:c}},v)))),
      h('div',{style:{overflowX:'auto'}},h('table',{'data-no-mcards':'',style:{width:'100%',borderCollapse:'collapse',fontSize:13}},
        h('thead',null,h('tr',{style:{background:'var(--th-bg)'}},th('Expense group'),th('Amount',1),th('Share',0),th('% of sales',1),th('Avg / day',1),showPrev?th('Previous',1):null,showPrev?th('Change',1):null)),
        h('tbody',null,cur.list.flatMap(g=>{const share=cur.total?Math.max(0,g.amount/cur.total):0;const p=prevOf(g.group);const isOpen=!!open[g.group];
          return[h('tr',{key:g.group,style:{borderTop:'1px solid var(--border)',cursor:'pointer'},onClick:()=>setOpen(o=>({...o,[g.group]:!o[g.group]})),title:'Show the items in this group'},
              td(h('span',null,h('span',{style:{display:'inline-block',width:14,color:'var(--text3)'}},isOpen?'▾':'▸'),h('b',null,g.group),g.amount<0?h('span',{style:{fontSize:11,color:'var(--text3)'}},'  (recovered from staff — reduces the total)'):null)),
              td(DSS_M(g.amount),1,{fontWeight:700,color:g.amount<0?'var(--green)':undefined}),
              td(h('div',{style:{display:'flex',alignItems:'center',gap:6,minWidth:150}},h('div',{style:{flex:1,height:8,background:'var(--bg3)',borderRadius:4,overflow:'hidden'}},h('div',{style:{width:Math.round(share*100)+'%',height:'100%',background:'var(--accent)'}})),h('span',{style:{fontSize:11.5,width:44,textAlign:'right'}},pct(g.amount,cur.total)))),
              td(pct(g.amount,cur.saleTotal),1),td(DSS_M(g.amount/len),1),showPrev?td(DSS_M(p),1,{color:'var(--text3)'}):null,showPrev?td(chg(g.amount,p),1):null),
            ...(isOpen?g.items.map(i=>h('tr',{key:g.group+'|'+i.name,style:{background:'var(--bg3)'}},td(h('span',{style:{paddingLeft:22,color:'var(--text2)'}},i.name)),td(DSS_M(i.amount),1,{color:'var(--text2)'}),td(h('span',{style:{fontSize:11.5,color:'var(--text3)'}},pct(i.amount,g.amount)+' of group')),td(''),td(DSS_M(i.amount/len),1,{color:'var(--text3)'}),showPrev?td(''):null,showPrev?td(''):null)):[])];})),
        h('tfoot',null,h('tr',{style:{borderTop:'2px solid var(--border)',fontWeight:700}},td('Total ('+cur.list.length+' groups · '+dssDmy(from)+' – '+dssDmy(to)+')'),td(DSS_M(cur.total),1),td('100%'),td(pct(cur.total,cur.saleTotal),1),td(DSS_M(cur.total/len),1),showPrev?td(DSS_M(prev.total),1):null,showPrev?td(chg(cur.total,prev.total),1):null))))));
}

// ── Day-end status for one outlet (also used at Sign Out) ──
function dseEodStatus(sid,iso){
  const [y,m,d]=iso.split('-').map(Number);
  const dow=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date(y,m-1,d).getDay()];
  const att=typeof loadAttendance==='function'?loadAttendance(sid):{};
  const emps=(loadEmployees(sid)||[]).filter(e=>e&&e.status==='Active'&&e.weeklyOff!==dow&&!(e.joiningDate&&String(toISO(e.joiningDate)||'')>iso));
  const notMarked=emps.filter(e=>{const r=att[e.id+'_'+y+'_'+(m-1)];return !(r&&r.days&&r.days[d-1]);});
  const sales=dssLoad('salonos_daily_sales_collection_data',sid,{});const exp=dssLoad('salonos_daily_sales_data',sid,{});
  const sale=dssDaySale(sales,iso);const expAmt=dssDayExp(exp,iso);
  const invs=(loadVendorInvoices(sid)||[]).filter(i=>i&&i.enteredAt&&dssIso(new Date(i.enteredAt))===iso);
  return{attendance:{done:emps.length>0&&!notMarked.length,total:emps.length,marked:emps.length-notMarked.length,missing:notMarked.map(e=>e.name)},
    sales:{done:sale>0,amount:sale},expenses:{amount:expAmt,entered:Object.values(exp[iso]||{}).some(v=>String(v==null?'':v)!=='')},invoices:{count:invs.length,amount:invs.reduce((t,i)=>t+(Number(i.amount)||0),0)}};
}
function dseEodLog(sid){const v=dssLoad('salonos_eod_logout',sid,{});return v&&typeof v==='object'?v:{};}
function dseEodRecord(sid,iso,rec){const all=dseEodLog(sid);const L=(all[iso]||[]).concat([rec]).slice(-10);all[iso]=L;
  const cut=dssAdd(dssIso(new Date()),-120);Object.keys(all).forEach(k=>{if(k<cut)delete all[k];});safeLocalSet(outletKey('salonos_eod_logout',sid),JSON.stringify(all));}

// ── The chosen day at a glance ──
function DseTodayPanel({salonId,iso,data,sales,closingOf,isToday}){
  const h=React.createElement;
  const sale=dssDaySale(sales,iso),exp=dssDayExp(data,iso);
  const prevDays=[];for(let i=1;i<=28&&prevDays.length<7;i++){const p=dssAdd(iso,-i);if(dssDaySale(sales,p)>0)prevDays.push(p);}
  const avg=f=>prevDays.length?prevDays.reduce((t,p)=>t+f(p),0)/prevDays.length:0;
  const avgSale=avg(p=>dssDaySale(sales,p)),avgExp=avg(p=>dssDayExp(data,p));
  const coll=(()=>{const d=(sales||{})[iso]||{};const n=k=>Number(d[k])||0;return n(0)+n(1)+n(2)+n(3)+n(14)+n(15)+n(16)+n(19)+n(20)+n(5);})();
  let closing=null;try{closing=closingOf?closingOf(iso):null;}catch(e){}
  const vs=(n,a,goodUp)=>{if(!a)return h('span',{style:{color:'var(--text3)'}},'no earlier days to compare');const pc=Math.round((n-a)/a*100);const good=goodUp?pc>=0:pc<=0;
    return h('span',{style:{color:Math.abs(pc)<10?'var(--text3)':good?'var(--green)':'var(--red)'}},(pc>=0?'▲ ':'▼ ')+Math.abs(pc)+'% vs usual '+DSS_M(a));};
  const st=dseEodStatus(salonId,iso);
  // Plain-language alerts
  const alerts=[];
  if(sale>0&&exp/sale>0.25)alerts.push(['🔴','Expenses are '+Math.round(exp/sale*100)+'% of sales today ('+DSS_M(exp)+' of '+DSS_M(sale)+').']);
  EXPENSE_ROWS.forEach((r,ri)=>{if(!expenseRowVisibleFor(r,salonId)||r.name==='Penalties')return;const a=dssRowAmt(data,iso,ri);if(a<500)return;
    let n=0,s=0;for(let i=1;i<=30;i++){const v=dssRowAmt(data,dssAdd(iso,-i),ri);if(v){n++;s+=v;}}
    if(n>=3&&a>2*(s/n))alerts.push(['🟠',r.name+' is '+DSS_M(a)+' today — usually about '+DSS_M(s/n)+' when spent. Check the bill.']);
    else if(n===0&&a>=2000)alerts.push(['🟠',r.name+' '+DSS_M(a)+' — not spent in the last 30 days. Check the bill.']);});
  const wk=dssAdd(iso,-7);const lw=dssDaySale(sales,wk);if(sale>0&&lw>0&&sale<lw*0.7)alerts.push(['🟠','Sales are '+Math.round((1-sale/lw)*100)+'% lower than last '+['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date(iso+'T00:00:00').getDay()]+' ('+DSS_M(lw)+').']);
  const cc=typeof loadCashCounts==='function'?(loadCashCounts(salonId)||{})[iso]:null;const cnt=((sales||{})[iso]||{})[17];if(cnt!=null&&cnt!==''&&closing!=null&&Math.abs(Number(cnt)-closing)>=1)alerts.push(['🔴','Cash counted ('+DSS_M(cnt)+') is '+(Number(cnt)<closing?'short':'more')+' by '+DSS_M(Math.abs(Number(cnt)-closing))+' against the books.']);
  else if(cc&&cc.diff)alerts.push(['🔴','Cash counted is '+(cc.diff<0?'short':'more')+' by '+DSS_M(Math.abs(cc.diff))+' against the books.']);
  if(closing!=null&&closing<0)alerts.push(['🔴','Cash in hand is below zero ('+DSS_M(closing)+') — an entry is missing or wrong.']);
  const steps=[[st.sales.done,'Sales entered',st.sales.done?DSS_M(st.sales.amount):'not entered yet'],
    [st.expenses.entered,'Expenses entered',st.expenses.entered?DSS_M(st.expenses.amount):'none yet — leave blank only if nothing was spent'],
    [st.attendance.done,'Attendance marked',st.attendance.total?st.attendance.marked+' of '+st.attendance.total+' staff'+(st.attendance.missing.length?' · left: '+st.attendance.missing.slice(0,4).join(', ')+(st.attendance.missing.length>4?'…':''):''):'no active staff working today'],
    [st.invoices.count>0,'Vendor invoices entered today',st.invoices.count?st.invoices.count+' invoice'+(st.invoices.count===1?'':'s')+' · '+DSS_M(st.invoices.amount):'none — fine if no bill came today']];
  const eod=(dseEodLog(salonId)[iso]||[]).slice(-1)[0];
  const Card=(label,val,sub,color)=>h('div',{className:'metric-card '+color,style:{minWidth:0}},h('div',{className:'metric-label'},label),h('div',{className:'metric-value'},val),h('div',{style:{fontSize:11.5,marginTop:4}},sub));
  return h('div',{style:{marginBottom:16}},
    h('div',{style:{fontWeight:700,fontSize:14,margin:'0 0 8px'}},(isToday?'Today':'Day')+' at a glance — '+new Date(iso+'T00:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short',year:'numeric'})),
    h('div',{className:'grid4',style:{marginBottom:10}},
      Card('Sales',DSS_M(sale),vs(sale,avgSale,true),'green'),Card('Collection',DSS_M(coll),h('span',{style:{color:'var(--text3)'}},'cash + card + UPI + apps + dues recovered'),'blue'),
      Card('Expenses',DSS_M(exp),vs(exp,avgExp,false),'amber'),Card('Cash in hand (closing)',closing==null?'—':DSS_M(closing),h('span',{style:{color:'var(--text3)'}},'opening + cash in − cash out − expenses'),closing!=null&&closing<0?'red':'teal')),
    h('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',gap:10}},
      h('div',{className:'card',style:{margin:0,padding:12}},h('div',{style:{fontWeight:700,fontSize:13,marginBottom:6}},'✅ What is done for the day'),
        steps.map(([done,l,s],i)=>h('div',{key:i,style:{display:'flex',gap:8,fontSize:12.5,padding:'3px 0'}},h('span',null,done?'✅':i===3||i===1?'⬜':'⚠️'),h('b',{style:{minWidth:170}},l),h('span',{style:{color:'var(--text2)'}},s))),
        eod?h('div',{style:{fontSize:11.5,color:eod.pending&&eod.pending.length?'#b45309':'var(--green)',marginTop:6}},'Manager’s sign-out check: '+eod.by+' at '+new Date(eod.at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+' — '+(eod.pending&&eod.pending.length?'left with '+eod.pending.join(', ')+' pending'+(eod.reason?' (“'+eod.reason+'”)':''):'everything done')):null),
      h('div',{className:'card',style:{margin:0,padding:12}},h('div',{style:{fontWeight:700,fontSize:13,marginBottom:6}},'💡 Things to check'),
        alerts.length?alerts.slice(0,6).map(([ic,t],i)=>h('div',{key:i,style:{display:'flex',gap:8,fontSize:12.5,padding:'3px 0'}},h('span',null,ic),h('span',null,t))):h('div',{style:{fontSize:12.5,color:'var(--green)'}},'✓ Nothing unusual for this day.'))));
}

// ── Sign Out day-end check for Salon Managers ──
function eodNeedsCheck(user){return !!user&&user.role==='Salon Manager';}
function EodLogoutModal({user,salons,onLogout,onCancel,onGo}){
  const h=React.createElement;const iso=dssIso(new Date());
  const outlets=(salons||[]).filter(s=>s&&s.status!=='Inactive');
  const [conf,setConf]=useState({});const [reason,setReason]=useState('');const [anyway,setAnyway]=useState(false);
  const rows=outlets.map(s=>{const st=dseEodStatus(s.id,iso);const c=conf[s.id]||{};
    const items=[{k:'att',label:'Attendance',done:st.attendance.done||st.attendance.total===0,detail:st.attendance.total?st.attendance.marked+' of '+st.attendance.total+' staff marked'+(st.attendance.missing.length?' — left: '+st.attendance.missing.slice(0,5).join(', ')+(st.attendance.missing.length>5?'…':''):''):'no staff working today',tab:'attendance'},
      {k:'dse',label:'Daily Sales & Exp.',done:st.sales.done&&(st.expenses.entered||!!c.noExp),detail:(st.sales.done?'Sales '+DSS_M(st.sales.amount):'Sales not entered')+' · '+(st.expenses.entered?'Expenses '+DSS_M(st.expenses.amount):'no expenses entered'),
        confirm:st.sales.done&&!st.expenses.entered?['noExp','Nothing was spent today']:null,tab:'daily-sales'},
      {k:'inv',label:'Vendor Invoices',done:!!c.inv,detail:st.invoices.count?st.invoices.count+' invoice'+(st.invoices.count===1?'':'s')+' entered today ('+DSS_M(st.invoices.amount)+')':'no invoices entered today',
        confirm:['inv',st.invoices.count?'Every invoice received today is entered':'No vendor bill came today'],tab:'vendors'}];
    return{s,items,pending:items.filter(i=>!i.done)};});
  const pending=rows.flatMap(r=>r.pending.map(i=>i.label+(rows.length>1?' ('+String(r.s.name||'').split('—')[0].trim()+')':'')));
  const finish=(left)=>{rows.forEach(r=>{const p=r.pending.map(i=>i.label);try{dseEodRecord(r.s.id,iso,{by:user.name||user.email||'',at:new Date().toISOString(),pending:p,reason:left?reason.trim():''});}catch(e){}
      if(left&&p.length)try{logAuditEvent(r.s.id,{entity:'Day-end check',entityId:iso,action:'Signed out with work pending',summary:p.join(', ')+' not done — reason: '+reason.trim()});}catch(e){}});onLogout();};
  return h('div',{className:'modal-overlay',style:{zIndex:3000}},
    h('div',{className:'modal',style:{maxWidth:640,width:'94vw',maxHeight:'90vh',overflowY:'auto'}},
      h('div',{className:'modal-header'},h('div',{className:'modal-title'},'🌙 Before you sign out — today’s work'),h('button',{className:'btn btn-ghost btn-sm',onClick:onCancel},'✕')),
      h('div',{style:{fontSize:12.5,color:'var(--text2)',marginBottom:12}},'Have you updated these for '+new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'})+'?'),
      rows.map(r=>h('div',{key:r.s.id,className:'card',style:{padding:12,marginBottom:10}},
        rows.length>1?h('div',{style:{fontWeight:700,marginBottom:6}},String(r.s.name||'').trim()):null,
        r.items.map(i=>h('div',{key:i.k,style:{display:'flex',gap:10,alignItems:'flex-start',padding:'6px 0',borderTop:'1px solid var(--border)'}},
          h('span',{style:{fontSize:18,lineHeight:1}},i.done?'✅':'⚠️'),
          h('div',{style:{flex:1}},h('div',{style:{fontWeight:600}},i.label),h('div',{style:{fontSize:12,color:'var(--text3)'}},i.detail),
            i.confirm?h('label',{style:{display:'flex',gap:6,alignItems:'center',fontSize:12.5,marginTop:4,cursor:'pointer'}},h('input',{type:'checkbox',checked:!!(conf[r.s.id]||{})[i.confirm[0]],onChange:e=>setConf(c=>({...c,[r.s.id]:{...(c[r.s.id]||{}),[i.confirm[0]]:e.target.checked}}))}),i.confirm[1]):null),
          !i.done?h('button',{className:'btn btn-ghost btn-sm',onClick:()=>onGo(r.s,i.tab)},'Open →'):null)))),
      !pending.length?h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8,marginTop:6}},h('button',{className:'btn btn-ghost',onClick:onCancel},'Stay'),h('button',{className:'btn btn-primary',onClick:()=>finish(false)},'✓ All done — Sign out'))
      :h('div',{style:{marginTop:6}},
        h('div',{style:{fontSize:12.5,color:'#b45309',marginBottom:8}},'Still pending: '+pending.join(', ')+'.'),
        anyway?h('div',null,h('textarea',{className:'form-control',rows:2,placeholder:'Why are these left for today? (the Super Admin sees this)',value:reason,onChange:e=>setReason(e.target.value),style:{width:'100%',marginBottom:8}}),
          h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8}},h('button',{className:'btn btn-ghost',onClick:()=>setAnyway(false)},'Back'),h('button',{className:'btn btn-danger',disabled:reason.trim().length<5,onClick:()=>finish(true)},'Sign out with work pending')))
        :h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8}},h('button',{className:'btn btn-ghost',onClick:()=>setAnyway(true)},'Sign out anyway…'),h('button',{className:'btn btn-primary',onClick:onCancel},'Stay and finish')))));
}
