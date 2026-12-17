// ════════════════════════════════════════════════════════════════════════════════════════════════
// Collection data protection (Collection Summary and Collection Reco share one store:
// salonos_cradlee_collection_rows_outlet_<id>, every imported month in one list).
//  1. "Replace" import replaces only the months that are in the file; every other month stays.
//  2. A locked month keeps its collection rows: a whole-month lock (Master Sheet → 🔒 Months) or a
//     Final P&L blocks deleting, clearing, replacing or re-importing that month's rows.
//  3. Undo: rows removed by Delete, Delete Selected, Clear Data or a Replace import are kept for
//     90 days (last 30 removals) in salonos_collection_deleted_outlet_<id>; "↩ Undo last delete"
//     puts the latest batch back, "🗂 Deleted rows" lists every batch.
//  4. Before rows are removed by hand, a message says which months, days and ₹ go.
// ════════════════════════════════════════════════════════════════════════════════════════════════
const COLL_MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
// 'YYYY-MM' of a collection row (InvoiceDate is DD/MM/YYYY), '' when it has no proper date.
function collMonthOf(r){const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(r&&r.invoiceDate||'').trim());return m?m[3]+'-'+m[2]:'';}
function collMonthLabel(ym){const p=String(ym||'').split('-');return p.length===2?COLL_MON[Number(p[1])-1]+' '+p[0]:'Undated rows';}
// Same months that lock Vendors by default: a whole-month lock from Master Sheet → 🔒 Months, or a
// Final P&L. Salary / Incentive approval locks don't touch collection data.
function isCollectionMonthLockedFor(sid,ym){
  const p=String(ym||'').split('-');if(p.length!==2||sid==null)return false;
  const y=Number(p[0]),m=Number(p[1])-1;
  const rec=typeof monthLockRecordFor==='function'?monthLockRecordFor(sid,y,m):null;
  if(rec&&rec.locked&&(rec.source==='pnl-final'||(rec.source==='manual'&&!rec.from)))return true;
  return typeof ffPnlFinal==='function'&&ffPnlFinal(sid,y,m);
}
// Splits rows into those that may be removed and those in a locked month.
function collSplitLocked(sid,rows){
  const free=[],locked=[];(rows||[]).forEach(r=>(isCollectionMonthLockedFor(sid,collMonthOf(r))?locked:free).push(r));
  return{free,locked,lockedMonths:[...new Set(locked.map(collMonthOf))].sort()};
}
// "October 2026: 31 days, ₹17,19,941" per month, for messages.
function collSummaryLines(rows){
  const by={};(rows||[]).forEach(r=>{const k=collMonthOf(r);const b=by[k]||(by[k]={days:new Set(),total:0});b.days.add(r.invoiceDate);b.total+=Number(r.total)||0;});
  return Object.keys(by).sort().map(k=>collMonthLabel(k)+': '+by[k].days.size+' day'+(by[k].days.size===1?'':'s')+', ₹'+Math.round(by[k].total).toLocaleString('en-IN'));
}
function collLockedNote(months){return months.length?' '+months.map(collMonthLabel).join(', ')+(months.length===1?' is':' are')+' locked, so '+(months.length===1?'its':'their')+' rows were left as they are.':'';}
// Asks before rows are removed by hand. Returns true to go ahead.
function collConfirmRemoval(rows,action){
  if(!rows||!rows.length)return true;
  return window.confirm(action+' will remove '+rows.length+' collection row'+(rows.length===1?'':'s')+':\n\n'+collSummaryLines(rows).join('\n')+'\n\nYou can put them back with “↩ Undo last delete”. Continue?');
}
// ── Undo bin ──
function cdKey(sid){return outletKey('salonos_collection_deleted',sid);}
function cdLoad(sid){
  try{const v=JSON.parse(cachedLocalGet(cdKey(sid))||'[]');const cut=Date.now()-90*864e5;return(Array.isArray(v)?v:[]).filter(b=>b&&Array.isArray(b.rows)&&b.rows.length&&new Date(b.at).getTime()>=cut);}catch(e){return[];}
}
function cdSave(sid,list){safeLocalSet(cdKey(sid),JSON.stringify(list.slice(-30)));}
function cdStash(sid,rows,why){
  if(sid==null||!rows||!rows.length)return;
  const by=(typeof currentSessionUser==='function'&&(currentSessionUser()||{}).name)||'';
  cdSave(sid,[...cdLoad(sid),{id:'CD'+Date.now().toString(36),at:new Date().toISOString(),by,why:why||'Deleted',rows:rows.map(r=>({...r}))}]);
  try{logAuditEvent(sid,{entity:'Collection',entityId:'rows',action:'Deleted',summary:rows.length+' collection row'+(rows.length===1?'':'s')+' removed ('+(why||'Deleted')+'): '+collSummaryLines(rows).join('; ')+' — can be restored from 🗂 Deleted rows'});}catch(e){}
}
const cdKeyOf=r=>[r.centerName,r.invoiceDate,r.cash,r.card,r.upi,r.wallet,r.district,r.luzo,r.online,r.total].join('|');
// Puts a batch back into rows; a row already there again (same centre, date and amounts) is skipped.
function cdMerge(cur,batchRows){
  const ids=new Set(cur.map(r=>r.id)),keys=new Set(cur.map(cdKeyOf));let nid=cur.reduce((m,r)=>Math.max(m,Number(r.id)||0),0)+1;
  const add=[];let skipped=0;
  batchRows.forEach(r=>{if(keys.has(cdKeyOf(r))){skipped++;return;}const row=ids.has(r.id)?{...r,id:nid++}:{...r};ids.add(row.id);keys.add(cdKeyOf(row));add.push(row);});
  return{next:[...cur,...add],restored:add.length,skipped};
}
function CollectionUndoBar({sid,rows,setRows,onMessage}){
  const h=React.createElement;const [open,setOpen]=useState(false);const [,t]=useState(0);
  if(sid==null)return null;const bin=cdLoad(sid);if(!bin.length)return null;
  const restore=b=>{
    const m=cdMerge(rows,b.rows);setRows(m.next);cdSave(sid,cdLoad(sid).filter(x=>x.id!==b.id));t(x=>x+1);
    try{logAuditEvent(sid,{entity:'Collection',entityId:'rows',action:'Restored',summary:m.restored+' collection row'+(m.restored===1?'':'s')+' restored ('+b.why+')'});}catch(e){}
    const msg='Restored '+m.restored+' row'+(m.restored===1?'':'s')+(m.skipped?' · '+m.skipped+' already there again, skipped':'')+'.';
    if(onMessage)onMessage(msg);else if(typeof toast==='function')toast(msg,'success');
  };
  const last=bin[bin.length-1];const when=b=>new Date(b.at).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
  const R=n=>'₹'+Math.round(Number(n)||0).toLocaleString('en-IN');
  return h(React.Fragment,null,
    h('button',{className:'btn btn-ghost btn-sm',title:'Put back the '+last.rows.length+' row'+(last.rows.length===1?'':'s')+' removed by '+last.why+' ('+when(last)+')',onClick:()=>restore(last)},'↩ Undo last delete ('+last.rows.length+')'),
    h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(true)},'🗂 Deleted rows ('+bin.reduce((t,b)=>t+b.rows.length,0)+')'),
    open&&h('div',{className:'modal-overlay',onClick:()=>setOpen(false)},
      h('div',{className:'modal',style:{maxWidth:760,maxHeight:'82vh',overflowY:'auto'},onClick:e=>e.stopPropagation()},
        h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6}},
          h('div',{className:'modal-title',style:{marginBottom:0,paddingBottom:0,border:'none'}},'🗂 Deleted collection rows'),
          h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(false)},'✕ Close')),
        h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:12}},'Rows removed in the last 90 days, newest first. Restore puts a whole removal back; rows already there again are skipped.'),
        cdLoad(sid).slice().reverse().map(b=>h('div',{key:b.id,style:{border:'1px solid var(--border)',borderRadius:'var(--r)',padding:10,marginBottom:10}},
          h('div',{style:{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:6}},
            h('b',{style:{fontSize:12.5}},b.rows.length+' row'+(b.rows.length===1?'':'s')+' · '+b.why),
            h('span',{style:{fontSize:11.5,color:'var(--text3)'}},when(b)+(b.by?' · by '+b.by:'')),
            h('button',{className:'btn btn-primary btn-sm',style:{marginLeft:'auto'},onClick:()=>restore(b)},'↩ Restore')),
          h('div',{style:{fontSize:11.5,color:'var(--text2)',marginBottom:6}},collSummaryLines(b.rows).join(' · ')),
          h('div',{className:'table-wrap'},h('table',{style:{fontSize:11.5}},
            h('thead',null,h('tr',null,['Date','Centre','Cash','Card','UPI','Total'].map(x=>h('th',{key:x},x)))),
            h('tbody',null,b.rows.slice(0,8).map((r,i)=>h('tr',{key:i},h('td',null,r.invoiceDate||''),h('td',null,r.centerName||''),
              ['cash','card','upi','total'].map(k=>h('td',{key:k,style:{textAlign:'right'}},R(r[k])))))))),
          b.rows.length>8&&h('div',{style:{fontSize:11,color:'var(--text3)',marginTop:4}},'… and '+(b.rows.length-8)+' more'))))));
}
if(typeof HELP_TOPICS!=='undefined'&&Array.isArray(HELP_TOPICS)&&!HELP_TOPICS.some(t=>t.title==='Collection data is protected'))HELP_TOPICS.push({title:'Collection data is protected',body:[
  '<b>Replace</b>: importing with “Replace” replaces only the months in that file — every other month stays.',
  '<b>Locked months</b>: a month locked in Master Sheet → 🔒 Months, or with a Final P&L, keeps its collection rows; they can’t be deleted, cleared or replaced until it is unlocked.',
  '<b>Undo</b>: “↩ Undo last delete” puts back the rows removed last (Delete, Delete Selected, Clear Data or a Replace import). “🗂 Deleted rows” lists every removal of the last 90 days.'
]});
