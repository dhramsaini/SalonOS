// ════════════════════════════════════════════════════════════════════════════════════════════════
// Bank lines for loans, capital and fixed assets → their own Tally ledger (Controls → Bank mapping →
// bankTallyLedger). Natures: Secured Loan, Unsecured Loan (received or repaid), Capital Introduced,
// Drawings, Fixed Asset Purchase / Sale (and Loan Principal). Each goes to its Tally group (Secured
// Loans, Unsecured Loans, Capital Account, Fixed Assets); the line can name its own ledger — e.g.
// “Nisha Yadav” under Unsecured Loans — kept on the line as tallyLedger. Suggestions: the party in the
// narration, ledgers used before for that nature, and ledgers already in Tally under that group.
// ════════════════════════════════════════════════════════════════════════════════════════════════
const BL_NATURES=new Set(['Secured Loan','Unsecured Loan','Capital Introduced','Drawings','Fixed Asset Purchase','Fixed Asset Sale','Loan Principal','Other']); // Other: any ledger you create
/* The outlet's accounting software (Outlet → Accounting software used): Tally (or none named — Tally's
   groups are the default) shows Tally's own ledger list; any other software a plain ledger name box. */
function blIsTally(sid){try{const d=typeof accDef==='function'&&typeof accSoftOf==='function'?accDef(accSoftOf(sid)):null;return!d||d.family==='tally';}catch(e){return true;}}
function blSoftName(sid){return blIsTally(sid)?'Tally':(typeof accSoftLabel==='function'?accSoftLabel(sid):'your accounting software');}
function blOn(sid){return typeof controlOn!=='function'||controlOn('bankTallyLedger',sid);}
// The party named in a NEFT / IMPS / RTGS / UPI narration ("NEFT/KKBK…/NISHA YADAV/KKBK…" → "Nisha Yadav").
function blParty(desc){
  const segs=String(desc||'').split(/[\/|:-]/).map(s=>s.trim()).filter(Boolean);
  const skip=/^(NEFT|IMPS|RTGS|UPI|INB|MB|IB|TRF|TO|FROM|BY|CR|DR|NACH|ACH|ECS|CHQ|CLG|INF|INFT|P2A|P2M|ITDTAX|REFUND|SALARY|SAL)$/i;
  const cand=segs.filter(s=>/^[A-Za-z][A-Za-z .&]{2,}$/.test(s)&&!skip.test(s)&&!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(s));
  const best=cand.sort((a,b)=>b.replace(/[^A-Za-z]/g,'').length-a.replace(/[^A-Za-z]/g,'').length)[0]||'';
  return best.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()).replace(/\s+/g,' ').trim();
}
const BL_GROUP={'Secured Loan':'Secured Loans','Unsecured Loan':'Unsecured Loans','Capital Introduced':'Capital Account','Drawings':'Capital Account','Fixed Asset Purchase':'Fixed Assets','Fixed Asset Sale':'Fixed Assets','Loan Principal':'Secured Loans'};
function blSuggestions(sid,nature){
  const used=new Set();
  try{blOwn(sid).filter(l=>nature==='Other'||l.group===(BL_GROUP[nature]||l.group)).forEach(l=>used.add(l.name));}catch(e){}
  (loadBankStatementRows(sid)||[]).forEach(r=>{if(r&&r.nature===nature&&String(r.tallyLedger||'').trim())used.add(String(r.tallyLedger).trim());});
  try{const c=typeof loadTallyLedgerCache==='function'?loadTallyLedgerCache(sid):null;const g=String(BL_GROUP[nature]||'').toLowerCase();
    (c&&c.ledgers||[]).forEach(l=>{if(g&&String(l.parent||'').toLowerCase()===g)used.add(l.name);});}catch(e){}
  return[...used].sort();
}
// Choosing one of these natures in the mapping window asks for the ledger (the line leaves the list once
// mapped): {tallyLedger} or {} — Cancel keeps the general ledger of that type.
function blAsk(sid,nature,row){
  if(!BL_NATURES.has(nature)||!blOn(sid))return{};
  if(nature==='Other'&&!window.confirm('Post this line to a ledger of your own in '+blSoftName(sid)+' (instead of Suspense)?'))return{};
  const def=String((row&&row.tallyLedger)||'')||blParty(row&&row.description)||'';const sug=blSuggestions(sid,nature);
  const sw=blSoftName(sid);const v=window.prompt(sw+' ledger for this '+nature+' line (under '+(BL_GROUP[nature]||'its group')+') — e.g. the lender’s or partner’s name.'+(sug.length?'\nUsed before: '+sug.slice(0,6).join(', '):'')+'\nLeave blank for the general “'+((TALLY_NATURE_LEDGERS[nature]||[])[0]||nature)+'” ledger.',def);
  if(v==null)return{};const nm=String(v).trim();if(nm&&!blOwnFind(loadTallyLedgerMap(sid),nm)){let g=BL_GROUP[nature];if(!g){g=window.prompt('Which Tally group is “'+nm+'” under?\n'+BL_GROUPS.join(', '),'Indirect Expenses');if(g==null)return{};g=BL_GROUPS.find(x=>x.toLowerCase()===String(g).trim().toLowerCase())||String(g).trim()||'Indirect Expenses';}blOwnAdd(sid,nm,g);}return{tallyLedger:nm};
}
function BankLedgerField({sid,row,onSet}){
  const h=React.createElement;const [nw,setNw]=useState(false);if(!row||!BL_NATURES.has(row.nature)||!blOn(sid))return null;
  const party=blParty(row.description);const cur=String(row.tallyLedger||'');const listId='bl-'+String(row.id).replace(/\W/g,'');const sug=blSuggestions(sid,row.nature);
  const sw=blSoftName(sid);const grpOf=nm=>((blOwnFind(loadTallyLedgerMap(sid),nm)||{}).group)||BL_GROUP[row.nature]||'';
  /* Tally with its ledger list read: one search box over Tally's ledgers (the current one shown in it). */
  const TL=blIsTally(sid)?blTallyLedgers(sid):[];
  if(TL.length){const hit=cur?TL.find(l=>String(l.name).trim().toLowerCase()===cur.trim().toLowerCase()):null;
    return h('div',{'data-bl-field':'tally',style:{display:'flex',flexDirection:'column',gap:3,marginTop:4,minWidth:160},onClick:e=>e.stopPropagation()},
      h(TallyLedgerCombo,{ledgers:TL,width:220,value:cur,label:'Tally ledger for this line',placeholder:'🔍 Tally ledger'+(BL_GROUP[row.nature]?' ('+BL_GROUP[row.nature]+')':''),
        onPick:l=>{if(!blOwnFind(loadTallyLedgerMap(sid),l.name))blOwnAdd(sid,l.name,l.parent||BL_GROUP[row.nature]);onSet(l.name);}}),
      h('div',{style:{display:'flex',gap:4,flexWrap:'wrap',alignItems:'center'}},
        !cur&&party&&h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:10.5,padding:'1px 6px'},onClick:()=>onSet(party)},'Use “'+party+'”'),
        h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:10.5,padding:'1px 6px'},title:'A ledger Tally does not have yet — created in Tally on the next send',onClick:()=>setNw(true)},'+ New ledger')),
      cur&&h('span',{style:{fontSize:10.5,color:hit?'var(--green)':'#b45309',fontWeight:600}},hit?'✓ In Tally'+(hit.parent?' · '+hit.parent:''):'New in Tally — created under '+(grpOf(cur)||'its group')+' on the next send'),
      nw&&h(BlNewLedger,{sid,nature:row.nature,defName:cur?'':party,onDone:nm=>onSet(nm),onClose:()=>setNw(false)}));}
  return h('div',{'data-bl-field':'text',style:{display:'flex',flexDirection:'column',gap:3,marginTop:4,minWidth:160}},
    h('input',{key:cur,className:'form-control',list:listId,style:{padding:'4px 7px',fontSize:11.5},defaultValue:cur,placeholder:sw+' ledger'+(BL_GROUP[row.nature]?' ('+BL_GROUP[row.nature]+')':' (any group)'),title:'The '+sw+' ledger this line posts to, under '+(BL_GROUP[row.nature]||'its group')+' — e.g. the lender’s or partner’s name. Blank: the general “'+row.nature+'” ledger.',
      onBlur:e=>{const v=e.target.value.trim();if(v!==cur){if(v&&!blOwnFind(loadTallyLedgerMap(sid),v))blOwnAdd(sid,v,BL_GROUP[row.nature]);onSet(v);}},onKeyDown:e=>{if(e.key==='Enter')e.target.blur();}}),
    h('datalist',{id:listId},sug.map(n=>h('option',{key:n,value:n}))),
    !cur&&party&&h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:10.5,padding:'1px 6px',alignSelf:'flex-start'},onClick:()=>onSet(party)},'Use “'+party+'”'),
    h('button',{type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:10.5,padding:'1px 6px',alignSelf:'flex-start'},onClick:()=>setNw(true)},'+ New ledger'),
    cur&&h('span',{style:{fontSize:10.5,color:'var(--text3)'}},'→ '+sw+': '+cur+(grpOf(cur)?' ('+grpOf(cur)+')':'')),
    nw&&h(BlNewLedger,{sid,nature:row.nature,defName:cur?'':party,onDone:nm=>onSet(nm),onClose:()=>setNw(false)}));
}

// ── Your own ledgers under these groups — kept in the outlet's Tally ledger map (map.ownLedgers =
// [{name, group}]) so every Tally create / sync makes the missing ones (tallyExtraLedgers). ──
const BL_GROUPS=['Secured Loans','Unsecured Loans','Capital Account','Fixed Assets','Loans & Advances (Asset)','Investments','Deposits (Asset)','Current Assets','Current Liabilities','Sundry Creditors','Sundry Debtors','Duties & Taxes','Provisions','Indirect Expenses','Direct Expenses','Indirect Incomes','Direct Incomes','Bank Accounts','Cash-in-Hand','Suspense A/c'];
function blOwn(sid){try{const m=loadTallyLedgerMap(sid)||{};return Array.isArray(m.ownLedgers)?m.ownLedgers.filter(l=>l&&l.name):[];}catch(e){return[];}}
function blOwnFind(map,name){const n=String(name||'').trim().toLowerCase();return((map&&map.ownLedgers)||[]).find(l=>l&&String(l.name).trim().toLowerCase()===n)||null;}
function blOwnAdd(sid,name,group){
  const nm=String(name||'').trim();if(!nm)return null;const m=loadTallyLedgerMap(sid)||{};const list=Array.isArray(m.ownLedgers)?m.ownLedgers.slice():[];
  const i=list.findIndex(l=>String(l.name).trim().toLowerCase()===nm.toLowerCase());
  if(i>=0)list[i]={...list[i],group:group||list[i].group};else list.push({name:nm,group:group||'Unsecured Loans',at:new Date().toISOString()});
  saveTallyLedgerMap({...m,ownLedgers:list},sid);return nm;
}
function blOwnRemove(sid,name){const m=loadTallyLedgerMap(sid)||{};saveTallyLedgerMap({...m,ownLedgers:(m.ownLedgers||[]).filter(l=>String(l.name).toLowerCase()!==String(name).toLowerCase())},sid);}
function blUsedBy(sid,name){const n=String(name||'').toLowerCase();return(loadBankStatementRows(sid)||[]).filter(r=>r&&String(r.tallyLedger||'').toLowerCase()===n).length;}
// Tally's own ledgers (read in Tally Integration → Ledgers), for picking an existing one instead of
// creating a new one. blLinkToTally renames a ledger of yours to the chosen Tally ledger (taking its
// group) and moves the bank lines that used the old name to it.
function blTallyLedgers(sid){try{const c=typeof loadTallyLedgerCache==='function'?loadTallyLedgerCache(sid):null;return((c&&c.ledgers)||[]).filter(l=>l&&l.name).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name)));}catch(e){return[];}}
function blGroupOptions(cur){return cur&&!BL_GROUPS.some(g=>g.toLowerCase()===String(cur).toLowerCase())?[cur,...BL_GROUPS]:BL_GROUPS;}
function blLinkToTally(sid,oldName,tl){
  if(!tl||!tl.name)return false;const m=loadTallyLedgerMap(sid)||{};const list=Array.isArray(m.ownLedgers)?m.ownLedgers.slice():[];
  const lo=String(oldName).trim().toLowerCase(),ln=String(tl.name).trim().toLowerCase();
  const i=list.findIndex(l=>l&&String(l.name).trim().toLowerCase()===lo);if(i<0)return false;
  const grp=tl.parent||list[i].group;const j=list.findIndex((l,k)=>k!==i&&l&&String(l.name).trim().toLowerCase()===ln);
  if(j>=0){list[j]={...list[j],group:grp};list.splice(i,1);}else list[i]={...list[i],name:tl.name,group:grp};
  saveTallyLedgerMap({...m,ownLedgers:list},sid);
  if(lo!==ln){const rows=loadBankStatementRows(sid)||[];let n=0;const next=rows.map(r=>r&&String(r.tallyLedger||'').trim().toLowerCase()===lo?(n++,{...r,tallyLedger:tl.name}):r);if(n)saveBankStatementRows(next,sid);}
  return true;
}
// A search box over all of Tally's ledgers: type part of a name or group, pick with the mouse or
// ↑ ↓ Enter. Only ledgers from Tally's list can be picked.
function TallyLedgerCombo({ledgers,onPick,placeholder,width,label,value}){
  const h=React.createElement;const [q,setQ]=useState('');const [open,setOpen]=useState(false);const [hi,setHi]=useState(0);
  const all=Array.isArray(ledgers)?ledgers:[];const t=q.trim().toLowerCase();
  const list=t?all.filter(l=>String(l.name).toLowerCase().includes(t)||String(l.parent||'').toLowerCase().includes(t)):all;
  const shown=list.slice(0,300);
  const pick=l=>{setOpen(false);setQ('');setHi(0);onPick&&onPick(l);};
  return h('div',{style:{position:'relative',width:width||250}},
    h('input',{className:'form-control',style:{fontSize:11.5,padding:'4px 8px'},'aria-label':label||'Tally ledger',value:open?q:(value||''),disabled:!all.length&&!value,
      placeholder:all.length?(placeholder||'🔍 Search '+all.length+' Tally ledgers'):'— Read ledgers from Tally first —',
      onFocus:()=>{setQ('');setOpen(true);},onBlur:()=>setTimeout(()=>{setOpen(false);setQ('');},150),onChange:e=>{setQ(e.target.value);setOpen(true);setHi(0);},
      onKeyDown:e=>{if(e.key==='ArrowDown'){e.preventDefault();setOpen(true);setHi(i=>Math.min(i+1,shown.length-1));}
        else if(e.key==='ArrowUp'){e.preventDefault();setHi(i=>Math.max(i-1,0));}
        else if(e.key==='Enter'){e.preventDefault();const l=shown[hi]||shown[0];if(l&&(open||t))pick(l);}
        else if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();setOpen(false);}}}),
    open&&all.length>0&&h('div',{role:'listbox',style:{position:'absolute',top:'100%',left:0,minWidth:'100%',width:340,maxWidth:'80vw',zIndex:5000,marginTop:2,background:'var(--bg2)',border:'1px solid var(--border)',borderRadius:8,boxShadow:'0 8px 24px rgba(0,0,0,.18)',maxHeight:280,overflowY:'auto'}},
      shown.length?shown.map((l,i)=>h('div',{key:l.name,role:'option','aria-selected':i===hi,onMouseDown:e=>{e.preventDefault();pick(l);},onMouseEnter:()=>setHi(i),
          style:{padding:'5px 10px',fontSize:12,cursor:'pointer',display:'flex',justifyContent:'space-between',gap:10,background:i===hi?'var(--bg3)':'transparent'}},
          h('span',null,l.name),h('span',{style:{fontSize:11,color:'var(--text3)',whiteSpace:'nowrap'}},l.parent||''))):
        h('div',{style:{padding:'8px 10px',fontSize:12,color:'var(--text3)'}},'No Tally ledger matches “'+q+'”'),
      list.length>shown.length&&h('div',{style:{padding:'6px 10px',fontSize:11,color:'var(--text3)'}},'Showing 300 of '+list.length+' — type more to narrow')));
}
function BlTallyPick({sid,onPick,width,label,value}){
  return React.createElement(TallyLedgerCombo,{ledgers:blTallyLedgers(sid),onPick,width,label,value});
}
// Reads Tally's ledger list for the outlet through the SalonOS Tally Connector → {ok, msg}.
async function blReadTallyLedgers(sid,opts){
  let c=loadTallyConnectorCfg();
  if(c.disconnected)return{ok:false,msg:'Tally is disconnected on this computer — Tally Export → Settings → Connect.'};
  try{const f=await tallyFindConnector(c);if(f.url!==String(c.url||'').replace(/\/+$/,'')){c={...c,url:f.url};saveTallyConnectorCfg(c);}
    if(!f.status.tallyReachable)return{ok:false,msg:'The connector is running, but Tally is not answering — open Tally and your company, then try again.'};
    /* ledgers saved while Tally was closed go in first, so the read below includes them */
    if(!(opts&&opts.noFlush)&&typeof tlQueueFlushAll==='function')await tlQueueFlushAll(c,true);
    const r=await tallyReadLedgersFor(c);const L=r.ledgers;
    if(!L.length)return{ok:false,msg:tallyNotOpenMsg(c.company,r.companies),companies:r.companies};
    if(r.company!==(c.company||'')){c={...c,company:r.company};saveTallyConnectorCfg(c);}
    saveTallyLedgerCache(sid,{ledgers:L,company:r.company||'',fetchedAt:new Date().toISOString()});
    return{ok:true,msg:'Read '+L.length+' ledgers from Tally'+(r.company?' ('+r.company+')':r.openCompany?' ('+r.openCompany+' — the company open in Tally; Tally Integration now uses the one open in Tally)':'')+'.'};
  }catch(e){return{ok:false,msg:e&&e.notRunning?'The SalonOS Tally Connector is not running on this computer — set it up in Tally Export → Settings, open Tally, then try again.':((e&&e.message)||String(e))};}
}
// "+ New ledger": name and group; returns the name through onDone.
function BlNewLedger({sid,nature,defName,onDone,onClose}){
  const h=React.createElement;const [name,setName]=useState(defName||'');const [win,setWin]=useState(false);const [group,setGroup]=useState(BL_GROUP[nature]||(nature==='Other'?'Indirect Expenses':'Unsecured Loans'));
  const save=()=>{const nm=blOwnAdd(sid,name,group);if(!nm){window.alert('Type the ledger name.');return;}onDone&&onDone(nm);onClose&&onClose();};
  return h('div',{className:'modal-overlay',style:{zIndex:4000},onClick:e=>{e.stopPropagation();onClose&&onClose();}},
    h('div',{className:'modal',style:{maxWidth:420},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'📒 New ledger for Tally'),
      h('div',{className:'form-group'},h('label',null,'Existing ledger in Tally'),h(BlTallyPick,{sid,width:'100%',label:'Existing ledger in Tally',onPick:l=>{setName(l.name);if(l.parent)setGroup(l.parent);}}),
        h('div',{style:{fontSize:11,color:'var(--text3)',marginTop:3}},'Pick one to use it as it is in Tally, or type a new name below.')),
      h('div',{className:'form-group'},h('label',{htmlFor:'bl-nm'},'Ledger name'),h('input',{id:'bl-nm',className:'form-control',autoFocus:true,value:name,placeholder:'e.g. Nisha Yadav',onChange:e=>setName(e.target.value),onKeyDown:e=>{if(e.key==='Enter')save();}})),
      h('div',{className:'form-group'},h('label',{htmlFor:'bl-gr'},'Under (Tally group)'),h('select',{id:'bl-gr',className:'form-control',value:group,onChange:e=>setGroup(e.target.value)},blGroupOptions(group).map(g=>h('option',{key:g,value:g},g)))),
      h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:12}},'Created in Tally under this group the next time ledgers are created or vouchers are sent (Tally Export)',
        typeof TallyLedgerCreateWindow==='function'?h(React.Fragment,null,' — or ',h('a',{href:'#','data-bl-tallywin':'1',onClick:e=>{e.preventDefault();setWin(true);}},'create it in Tally now (Ledger Creation)'),'.'):'.'),
      win?h(TallyLedgerCreateWindow,{sid,prefill:{name,group},onClose:()=>setWin(false),onCreated:(n,g)=>{const nm=blOwnAdd(sid,n,g);onDone&&onDone(nm||n);onClose&&onClose();}}):null,
      h('div',{style:{display:'flex',gap:8,justifyContent:'flex-end'}},h('button',{className:'btn btn-ghost btn-sm',onClick:()=>onClose&&onClose()},'Cancel'),h('button',{className:'btn btn-primary btn-sm',onClick:save},'Create ledger'))));
}
// 📒 Ledgers button (bank mapping window): the same list in a window.
function BlLedgersButton({sid}){
  const h=React.createElement;const [open,setOpen]=useState(false);if(sid==null||!blOn(sid))return null;
  return h(React.Fragment,null,h('button',{className:'btn btn-ghost btn-sm',title:'Create and manage your own Tally ledgers',onClick:()=>setOpen(true)},'📒 Ledgers'),
    open&&h('div',{className:'modal-overlay',style:{zIndex:3500},onClick:e=>{e.stopPropagation();setOpen(false);}},
      h('div',{className:'modal',style:{maxWidth:720,maxHeight:'85vh',overflowY:'auto'},onClick:e=>e.stopPropagation()},
        h(BlLedgerManager,{sid}),h('div',{style:{textAlign:'right'}},h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(false)},'Close')))));
}
// Tally Export → Ledgers: the list, with add / change group / remove.
function BlLedgerManager({sid,inTally,onChanged}){
  const h=React.createElement;const [,t]=useState(0);const [adding,setAdding]=useState(false);const [rd,setRd]=useState(null);if(sid==null||!blOn(sid))return null;
  const list=blOwn(sid);const by={};list.forEach(l=>{(by[l.group]=by[l.group]||[]).push(l);});
  const ch=()=>{t(x=>x+1);onChanged&&onChanged();};
  return h('div',{className:'card',style:{marginBottom:14}},
    h('div',{style:{display:'flex',alignItems:'center',gap:8,marginBottom:8}},h('b',{style:{fontSize:13}},'📒 Your ledgers for Tally'),
      h('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},disabled:rd==='busy',title:'Fill the Tally ledger lists below from Tally',onClick:async()=>{setRd('busy');const r=await blReadTallyLedgers(sid);setRd(r);ch();}},rd==='busy'?'Reading…':'⟳ Read ledgers from Tally'),
      h('button',{className:'btn btn-primary btn-sm',onClick:()=>setAdding(true)},'+ New ledger')),
    rd&&rd!=='busy'&&h('div',{style:{fontSize:12,marginBottom:6,color:rd.ok?'var(--green)':'var(--orange)'}},rd.msg,
      !rd.ok&&(rd.companies||[]).length>0&&h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',marginTop:5,alignItems:'center'}},h('span',{style:{color:'var(--text2)'}},'Read from:'),
        rd.companies.map(co=>h('button',{key:co,className:'btn btn-ghost btn-sm',title:'Use this Tally company on this computer (Tally Integration → Company) and read its ledgers',onClick:async()=>{saveTallyConnectorCfg({...loadTallyConnectorCfg(),company:co});setRd('busy');const r=await blReadTallyLedgers(sid);setRd(r);ch();}},co)))),
    (()=>{const c=typeof loadTallyLedgerCache==='function'?loadTallyLedgerCache(sid):null;return c&&c.ledgers&&c.ledgers.length?h('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:6}},c.ledgers.length+' Tally ledgers'+(c.company?' ('+c.company+')':'')+' · read '+new Date(c.fetchedAt).toLocaleString('en-IN')):null;})(),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:8}},'Lenders, partners, owners, assets — or any ledger under any group. Choose them on bank lines mapped as a loan, capital, drawings, fixed asset or Other. Pick a ledger from Tally’s list to use the one already there; missing ones are created in Tally with the other ledgers.'),
    !list.length&&h('div',{style:{fontSize:12,color:'var(--text3)'}},'None yet.'),
    Object.keys(by).sort().map(g=>h('div',{key:g,style:{marginBottom:8}},h('div',{style:{fontSize:11,fontWeight:700,color:'var(--text2)',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:4}},g),
      by[g].map(l=>{const it=inTally?inTally(l.name):null;const used=blUsedBy(sid,l.name);return h('div',{key:l.name,style:{display:'flex',alignItems:'center',gap:10,padding:'4px 0',fontSize:12.5,flexWrap:'wrap'}},
        h('span',{style:{minWidth:200}},l.name),
        it!==null&&h('span',{style:{fontSize:11,color:it?'var(--green)':'var(--orange)'}},it?'✓ in Tally':'will be created'),
        h('span',{style:{fontSize:11,color:'var(--text3)'}},used?used+' bank line(s)':''),
        h('div',{style:{marginLeft:'auto'}},h(BlTallyPick,{sid,value:it?l.name:'',label:'Tally ledger for '+l.name,onPick:tl=>{if(String(tl.name).toLowerCase()===String(l.name).toLowerCase()&&tl.parent===l.group)return;if(!window.confirm('Use Tally’s ledger “'+tl.name+'”'+(tl.parent?' ('+tl.parent+')':'')+' in place of “'+l.name+'”?'+(used?'\n'+used+' bank line(s) move to it.':'')+'\nNo new ledger is created in Tally for it.'))return;blLinkToTally(sid,l.name,tl);ch();}})),
        h('button',{className:'btn btn-ghost btn-sm',style:{color:'var(--red)'},onClick:()=>{if(used){window.alert(l.name+' is used on '+used+' bank line(s) — change those lines first.');return;}if(window.confirm('Remove '+l.name+' from this list?')){blOwnRemove(sid,l.name);ch();}}},'Remove'));}))),
    adding&&h(BlNewLedger,{sid,nature:'Unsecured Loan',onDone:ch,onClose:()=>setAdding(false)}));
}
if(typeof HELP_TOPICS!=='undefined'&&Array.isArray(HELP_TOPICS)&&!HELP_TOPICS.some(t=>t.title==='Loans, capital and fixed assets in the bank'))HELP_TOPICS.push({title:'Loans, capital and fixed assets in the bank',body:[
  '<b>Natures</b>: Secured Loan, Unsecured Loan (money received or repaid), Capital Introduced, Drawings, Fixed Asset Purchase and Fixed Asset Sale — in Bank Statement and the bank mapping window.',
  '<b>Tally ledger</b>: after choosing one of them, type the ledger — e.g. the lender’s name — or click “Use …” for the party in the narration. It posts to Tally under Secured Loans, Unsecured Loans, Capital Account or Fixed Assets, and the ledger is created there if missing.',
  '<b>P&L</b>: these lines are not income or expense.',
  '<b>Switch</b>: Master Settings → Controls → Bank mapping → Tally ledger for loans, capital and fixed assets.'
]});
