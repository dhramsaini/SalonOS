// ── P&L: likely missing expenses and big month-on-month changes ──
// Shown on the P&L screen for the selected month, and asked once more at P&L Final.
//  • Missing: an expense line that had an amount in most of the last 4 months but is ₹0 now, and a
//    vendor who sent a bill in each of the last 3 months but none this month (rent, electricity,
//    internet …). Each shows the usual amount and a button to go and add it. "Not needed this month"
//    hides it for that month (kv salonos_pnl_missing_ok_outlet_<id> {ym:{key:{by,at}}}).
//  • Big changes: lines that moved sharply from last month or from the average of the 3 months
//    before (at least ₹1,000 and the % limit of Controls → P&L line notes, default 30%).
const PEW_MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
function pewShift(y,m,k){const t=y*12+m+k;return{y:Math.floor(t/12),m:((t%12)+12)%12};}
function pewYm(y,m){return y+'-'+String(m+1).padStart(2,'0');}
function pewR(n){return'₹'+Math.round(Math.abs(n)).toLocaleString('en-IN');}
function pewMedian(a){const s=a.filter(x=>x>0).sort((p,q)=>p-q);if(!s.length)return 0;const i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;}
function pewOkMap(sid){try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_pnl_missing_ok',sid))||'{}');return v&&typeof v==='object'?v:{};}catch(e){return{};}}
function pewSetOk(sid,ym,key,on){const m=pewOkMap(sid);m[ym]={...(m[ym]||{})};
  if(on)m[ym][key]={by:(typeof currentSessionUser==='function'&&(currentSessionUser()||{}).name)||'',at:new Date().toISOString()};else delete m[ym][key];
  safeLocalSet(outletKey('salonos_pnl_missing_ok',sid),JSON.stringify(m));
  try{logAuditEvent(sid,{entity:'P&L',entityId:ym,action:on?'Marked not needed this month':'Un-marked not needed',summary:key});}catch(e){}}
function pewLimit(sid){return typeof bpLimitPct==='function'?bpLimitPct(sid):30;}

// Everything the panel and the Final check need, for one month.
function pewAnalyse(sid,year,month){
  if(typeof operatingExpensesFor!=='function')return{missing:[],moves:[]};
  const ym=pewYm(year,month);const back=[1,2,3,4,5,6].map(k=>pewShift(year,month,-k));
  const cur=operatingExpensesFor(sid,year,month).lines;
  const hist=back.map(p=>{const L=operatingExpensesFor(sid,p.y,p.m).lines;const o={};L.forEach(l=>{o[l.name]=l.amt;});return o;});
  const names=new Set(cur.map(l=>l.name));hist.forEach(o=>Object.keys(o).forEach(n=>names.add(n)));
  const curOf=n=>(cur.find(l=>l.name===n)||{}).amt||0;
  // Months that have any expense at all — months before the outlet started using SalonOS don't count.
  const active=hist.map(o=>Object.values(o).some(v=>v>0));const act4=[0,1,2,3].filter(i=>active[i]);const act3=[0,1,2].filter(i=>active[i]);
  const missing=[],moves=[];const lim=pewLimit(sid);
  names.forEach(n=>{
    const c=curOf(n);const last4=hist.slice(0,4).map(o=>o[n]||0);const seen=act4.filter(i=>last4[i]>0).length;
    // Missing: in every month with data (at least 2), or 3 of the last 4 — and in last month or the one before.
    const regular=act4.length>=2&&(seen===act4.length||seen>=3);
    if(c===0&&regular&&(last4[0]>0||last4[1]>0)){
      const lastIdx=hist.findIndex(o=>(o[n]||0)>0);const lp=back[lastIdx];
      missing.push({key:'line:'+n,kind:'line',name:n,usual:Math.round(pewMedian(hist.map(o=>o[n]||0))),seen,of:act4.length,lastSeen:lp?PEW_MONTHS[lp.m].slice(0,3)+' '+lp.y:''});
    }
    const prev=last4[0];const avg3=act3.length?Math.round(act3.reduce((t,i)=>t+last4[i],0)/act3.length):0;
    const dPrev=c-prev,dAvg=c-avg3;const pPrev=prev?Math.round(dPrev/Math.abs(prev)*100):(c?100:0);const pAvg=avg3?Math.round(dAvg/Math.abs(avg3)*100):(c?100:0);
    const bigPrev=active[0]&&Math.abs(dPrev)>=1000&&Math.abs(pPrev)>=lim,bigAvg=act3.length>=2&&Math.abs(dAvg)>=1000&&Math.abs(pAvg)>=lim;
    if((bigPrev||bigAvg)&&!(c===0&&missing.some(x=>x.name===n)))moves.push({name:n,cur:c,prev,avg3,dPrev,pPrev,dAvg,pAvg,bigPrev,bigAvg});
  });
  // Vendors with a bill in each of the last 3 months but none this month.
  try{
    const invs=loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice'&&i.docNature!=='Credit Note'&&i.docNature!=='Debit Note');
    const vendors=loadVendors(sid)||[];const by={};
    invs.forEach(i=>{const iso=tallyIsoOf(i.bookingDate||i.invoiceDate);if(!iso)return;const k=iso.slice(0,7);(by[i.vendorId]=by[i.vendorId]||{})[k]=((by[i.vendorId]||{})[k]||0)+(Number(i.amount)||0);});
    const want=[1,2,3].map(k=>{const p=pewShift(year,month,-k);return pewYm(p.y,p.m);});
    Object.keys(by).forEach(vid=>{const v=vendors.find(x=>x.id===vid);if(!v||v.status==='Inactive')return;const m=by[vid];
      if(m[ym])return;if(!want.every(k=>m[k]>0))return;
      const amts=Object.keys(m).sort().slice(-6).map(k=>m[k]);
      missing.push({key:'vendor:'+vid,kind:'vendor',name:v.name,vendorId:vid,usual:Math.round(pewMedian(amts)),seen:3,lastSeen:(()=>{const p=pewShift(year,month,-1);return PEW_MONTHS[p.m].slice(0,3)+' '+p.y;})(),cat:v.cat||''});});
  }catch(e){}
  const ok=pewOkMap(sid)[ym]||{};
  missing.forEach(x=>{x.ok=!!ok[x.key];});
  missing.sort((a,b)=>(a.ok-b.ok)||(b.usual-a.usual));
  moves.sort((a,b)=>Math.max(Math.abs(b.dPrev),Math.abs(b.dAvg))-Math.max(Math.abs(a.dPrev),Math.abs(a.dAvg)));
  // Same month last year, bills without an attachment, bank charges too high for revenue.
  try{const ly=operatingExpensesFor(sid,year-1,month).lines;moves.forEach(x=>{const l=ly.find(q=>q.name===x.name);x.ly=l?l.amt:0;});}catch(e){}
  let noAttach=[];try{noAttach=loadVendorInvoices(sid).filter(i=>i.docNature!=='Performa Invoice'&&(tallyIsoOf(i.bookingDate||i.invoiceDate)||'').slice(0,7)===ym&&!i.attachment);}catch(e){}
  const bankWarn=typeof pewBankChargeWarn==='function'?pewBankChargeWarn(sid,year,month):null;
  return{missing,moves,ym,lim,noAttach,bankWarn};
}

function PnlExpenseWatch({salon,period,onNavTab}){
  const h=React.createElement;const sid=salon&&salon.id;const [open,setOpen]=useState(true);const [tick,setTick]=useState(0);
  const cal=sid!=null&&typeof periodToCalendar==='function'?periodToCalendar(period):null;
  const a=useMemo(()=>cal?pewAnalyse(sid,cal.year,cal.month):null,[sid,cal&&cal.year,cal&&cal.month,tick]);
  if(!a)return null;
  const mon=PEW_MONTHS[cal.month]+' '+cal.year;const open_=a.missing.filter(x=>!x.ok);
  const notes=(typeof bpNotes==='function'?bpNotes(sid)[a.ym]:null)||{};
  const go=x=>{if(!onNavTab)return;if(x.kind==='vendor')onNavTab('vendors');else onNavTab(/rent|electric|internet|telephone|water|maintenance/i.test(x.name)&&typeof SALON_TABS!=='undefined'&&SALON_TABS.some(t=>t.id==='recurring-expenses')?'recurring-expenses':'daily-sales');};
  const th={textAlign:'left',padding:'6px 8px',fontSize:11.5,color:'var(--text3)',fontWeight:600,borderBottom:'1px solid var(--border)'};
  const td={padding:'6px 8px',fontSize:12.5,borderBottom:'1px solid var(--border)',whiteSpace:'nowrap'};
  const pct=(p,d)=>h('span',{style:{color:d>0?'var(--red)':'var(--green)',fontWeight:600}},(d>0?'▲ +':'▼ −')+pewR(d)+' ('+(p>0?'+':'')+p+'%)');
  return h('div',{className:'card',style:{marginBottom:14,border:'1px solid '+(open_.length?'rgba(240,160,40,0.5)':'var(--border)')}},
    h('div',{style:{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',cursor:'pointer'},onClick:()=>setOpen(o=>!o)},
      h('b',{style:{fontSize:13}},'🔎 Expense check — '+mon),
      open_.length?h('span',{className:'badge badge-amber'},open_.length+' likely missing'):h('span',{className:'badge badge-green'},'✓ nothing missing'),
      (()=>{const n=new Date();return n.getFullYear()===cal.year&&n.getMonth()===cal.month;})()&&h('span',{style:{fontSize:11.5,color:'var(--text3)'}},'month still running — some invoices may not have come yet'),
      a.moves.length>0&&h('span',{className:'badge badge-red'},a.moves.length+' big change'+(a.moves.length===1?'':'s')),
      a.bankWarn&&h('span',{className:'badge badge-red'},'bank charges '+a.bankWarn.pct+'% of revenue'),
      a.noAttach&&a.noAttach.length>0&&h('span',{className:'badge badge-amber'},a.noAttach.length+' invoice'+(a.noAttach.length===1?'':'s')+' without attachment'),
      h('span',{style:{marginLeft:'auto',fontSize:12,color:'var(--text3)'}},open?'▲ Hide':'▼ Show')),
    open&&h('div',{style:{marginTop:10}},
      a.bankWarn&&h('div',{style:{marginBottom:12,padding:'8px 10px',borderRadius:8,background:'rgba(224,82,82,0.07)',border:'1px solid rgba(224,82,82,0.35)',fontSize:12.5}},
        h('b',null,'⚠ Bank Charges look wrong: '+pewR(a.bankWarn.amt)+' = '+a.bankWarn.pct+'% of revenue ('+pewR(a.bankWarn.rev)+').'),
        h('div',{style:{marginTop:3,color:'var(--text2)'}},'Card / UPI charges are normally 0–3% of revenue. This line comes from Collection Reco → Reco of Actual Bank Charges: check the collection and bank figures entered there for this month.'),
        typeof BankChargeDays==='function'&&h(BankChargeDays,{sid,year:cal.year,month:cal.month}),
        onNavTab&&h('button',{className:'btn btn-ghost btn-sm',style:{marginTop:6},onClick:()=>onNavTab('collection-sheet')},'Open Collection Reco →')),
      a.noAttach&&a.noAttach.length>0&&h('div',{style:{marginBottom:12,fontSize:12.5}},h('b',null,'📎 Invoices without the invoice copy attached: '),a.noAttach.slice(0,8).map(i=>i.invoiceNo).join(', ')+(a.noAttach.length>8?' …':''),
        onNavTab&&h('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:8},onClick:()=>onNavTab('vendors')},'Attach →')),
      a.missing.length>0&&h('div',{style:{marginBottom:14}},
        h('div',{style:{fontSize:12.5,fontWeight:700,marginBottom:4}},'Likely missing this month'),
        h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:6}},'Came every month before, but nothing is booked for '+mon+'. Add the invoice or entry — or mark it not needed if it really didn’t happen.'),
        h('div',{style:{overflowX:'auto'}},h('table',{style:{width:'100%',borderCollapse:'collapse'}},
          h('thead',null,h('tr',null,['Expense / vendor','Usual amount','Last seen','',''].map((t,i)=>h('th',{key:i,style:th},t)))),
          h('tbody',null,a.missing.map(x=>h('tr',{key:x.key,style:{opacity:x.ok?0.55:1}},
            h('td',{style:td},x.kind==='vendor'?'🧾 '+x.name+' (bill)':'📄 '+x.name,x.kind==='vendor'&&x.cat?h('span',{style:{fontSize:10.5,color:'var(--text3)',marginLeft:6}},x.cat):null),
            h('td',{style:td},'≈ '+pewR(x.usual)),
            h('td',{style:td},x.lastSeen+(x.kind==='line'?' · '+x.seen+' of '+x.of+' months before':' · every month')),
            h('td',{style:td},!x.ok&&onNavTab&&h('button',{className:'btn btn-primary btn-sm',onClick:()=>go(x)},x.kind==='vendor'?'＋ Add invoice':'＋ Add entry')),
            h('td',{style:td},h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{pewSetOk(sid,a.ym,x.key,!x.ok);setTick(t=>t+1);}},x.ok?'↩ Needed after all':'✓ Not needed this month')))))))),
      a.moves.length>0&&h('div',null,
        h('div',{style:{fontSize:12.5,fontWeight:700,marginBottom:4}},'Big changes'),
        h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:6}},'Moved '+a.lim+'% or more (and ₹1,000 or more) from last month or from the 3-month average. Check the entries before marking P&L Final. The % limit is in Controls → P&L line notes.'),
        h('div',{style:{overflowX:'auto'}},h('table',{style:{width:'100%',borderCollapse:'collapse'}},
          h('thead',null,h('tr',null,['Expense','This month','Last month','vs last month','3-month avg','vs average','Same month last year','Reason'].map((t,i)=>h('th',{key:i,style:th},t)))),
          h('tbody',null,a.moves.map(x=>h('tr',{key:x.name},
            h('td',{style:{...td,fontWeight:600}},x.name),h('td',{style:td},pewR(x.cur)),h('td',{style:td},pewR(x.prev)),
            h('td',{style:{...td,background:x.bigPrev?(x.dPrev>0?'rgba(224,82,82,0.08)':'rgba(76,175,125,0.08)'):undefined}},x.dPrev?(x.prev?pct(x.pPrev,x.dPrev):h('span',{style:{color:'var(--red)',fontWeight:600}},'new · +'+pewR(x.dPrev))):'—'),
            h('td',{style:td},pewR(x.avg3)),
            h('td',{style:{...td,background:x.bigAvg?(x.dAvg>0?'rgba(224,82,82,0.08)':'rgba(76,175,125,0.08)'):undefined}},x.dAvg?(x.avg3?pct(x.pAvg,x.dAvg):h('span',{style:{color:'var(--red)',fontWeight:600}},'new · +'+pewR(x.dAvg))):'—'),
            h('td',{style:td},x.ly?pewR(x.ly)+' ('+(x.cur>=x.ly?'+':'−')+Math.abs(Math.round((x.cur-x.ly)/x.ly*100))+'%)':h('span',{style:{color:'var(--text3)'}},'—')),
            h('td',{style:{...td,whiteSpace:'normal',maxWidth:260,color:notes[x.name]?'var(--text2)':'var(--text3)'}},notes[x.name]?notes[x.name].text:(typeof bpOn==='function'&&bpOn('pnlLineNotes',sid)?'— add it on the line in the P&L below':'—')))))))),
      typeof PnlBudgetBox==='function'&&h(PnlBudgetBox,{sid,year:cal.year,month:cal.month}))
  );
}

// Asked at P&L Final (js/13): list what still looks missing, so it isn't finalised by mistake.
function pewFinalOk(sid,year,month){
  let a;try{a=pewAnalyse(sid,year,month);}catch(e){return true;}
  if(a.bankWarn&&!window.confirm('Bank Charges for '+PEW_MONTHS[month]+' are '+pewR(a.bankWarn.amt)+' — '+a.bankWarn.pct+'% of revenue. That usually means a wrong figure in Collection Reco.\n\nMark P&L Final anyway?'))return false;
  if(a.noAttach&&a.noAttach.length&&!window.confirm(a.noAttach.length+' invoice(s) of this month have no invoice copy attached ('+a.noAttach.slice(0,5).map(i=>i.invoiceNo).join(', ')+(a.noAttach.length>5?' …':'')+').\n\nTo fix: Vendors → Invoices → Attach on each invoice.\n\nMark P&L Final anyway?'))return false;
  const miss=a.missing.filter(x=>!x.ok);if(!miss.length)return true;
  return window.confirm(miss.length+' expense'+(miss.length===1?'':'s')+' that came every month '+(miss.length===1?'is':'are')+' missing in '+PEW_MONTHS[month]+' '+year+':\n\n'
    +miss.slice(0,8).map(x=>'• '+x.name+(x.kind==='vendor'?' (bill)':'')+' — usually '+pewR(x.usual)).join('\n')+(miss.length>8?'\n• …':'')
    +'\n\nTo fix: add the invoice / entry, or press “Not needed this month” in the Expense check box above the P&L.\n\nMark P&L Final anyway?');
}
