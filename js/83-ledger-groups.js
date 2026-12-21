// Accounting software per outlet, and the ledger group each vendor and each bill goes under.
//  Outlet Add/Edit → "Accounting software used" (Tally Prime, Busy, Zoho Books, QuickBooks …).
//  Vendor Add/Edit and every bill → "Ledger group" with that software's own group names,
//  pre-filled with the usual choice (vendor → Sundry Creditors / Accounts Payable; Rent → Indirect
//  Expenses; Purchase of Cosmetic → Purchase Accounts; Fixed Assets → Fixed Assets …).
//  A group picked for a category is remembered for the next bill of that category (per outlet).
//  Tally export creates the vendor and expense ledgers under these groups.
// Roles: payable, indirect, direct, purchase, fixed, curAsset, advance, duties.
const ACC_SOFTWARE={
  'Tally Prime':{family:'tally',payable:'Sundry Creditors',indirect:'Indirect Expenses',direct:'Direct Expenses',purchase:'Purchase Accounts',fixed:'Fixed Assets',curAsset:'Current Assets',advance:'Loans & Advances (Asset)',duties:'Duties & Taxes',
    vendor:['Sundry Creditors','Current Liabilities','Provisions','Loans & Advances (Asset)','Duties & Taxes'],expense:['Indirect Expenses','Direct Expenses','Purchase Accounts','Fixed Assets','Current Assets','Loans & Advances (Asset)','Duties & Taxes']},
  'Tally ERP 9':{same:'Tally Prime'},
  'Busy':{family:'busy',payable:'Sundry Creditors',indirect:'Expenses (Indirect/Admn.)',direct:'Expenses (Direct/Mfg.)',purchase:'Purchase',fixed:'Fixed Assets',curAsset:'Current Assets',advance:'Loans & Advances (Asset)',duties:'Duties & Taxes',
    vendor:['Sundry Creditors','Current Liabilities','Provisions/Expenses Payable','Loans & Advances (Asset)'],expense:['Expenses (Indirect/Admn.)','Expenses (Direct/Mfg.)','Purchase','Fixed Assets','Current Assets','Loans & Advances (Asset)','Duties & Taxes']},
  'Marg ERP':{family:'marg',payable:'Sundry Creditors',indirect:'Indirect Expenses',direct:'Direct Expenses',purchase:'Purchase Accounts',fixed:'Fixed Assets',curAsset:'Current Assets',advance:'Loans & Advances (Asset)',duties:'Duties & Taxes',
    vendor:['Sundry Creditors','Current Liabilities','Provisions'],expense:['Indirect Expenses','Direct Expenses','Purchase Accounts','Fixed Assets','Current Assets','Duties & Taxes']},
  'Zoho Books':{family:'zoho',payable:'Accounts Payable',indirect:'Expense',direct:'Cost of Goods Sold',purchase:'Cost of Goods Sold',fixed:'Fixed Asset',curAsset:'Other Current Asset',advance:'Other Current Asset',duties:'Other Current Liability',
    vendor:['Accounts Payable','Other Current Liability'],expense:['Expense','Cost of Goods Sold','Other Expense','Fixed Asset','Other Current Asset']},
  'QuickBooks':{family:'qb',payable:'Accounts Payable (A/P)',indirect:'Expenses',direct:'Cost of Goods Sold',purchase:'Cost of Goods Sold',fixed:'Fixed Assets',curAsset:'Other Current Assets',advance:'Other Current Assets',duties:'Other Current Liabilities',
    vendor:['Accounts Payable (A/P)','Other Current Liabilities'],expense:['Expenses','Cost of Goods Sold','Other Expense','Fixed Assets','Other Current Assets']},
  'Xero':{family:'xero',payable:'Accounts Payable',indirect:'Overhead',direct:'Direct Costs',purchase:'Direct Costs',fixed:'Fixed Asset',curAsset:'Current Asset',advance:'Prepayment',duties:'Current Liability',
    vendor:['Accounts Payable','Current Liability'],expense:['Overhead','Expense','Direct Costs','Fixed Asset','Current Asset','Prepayment']},
  'SAP Business One':{family:'sap',payable:'Accounts Payable',indirect:'Operating Expenses',direct:'Cost of Sales',purchase:'Cost of Sales',fixed:'Fixed Assets',curAsset:'Current Assets',advance:'Advances to Suppliers',duties:'Tax Payable',
    vendor:['Accounts Payable','Other Current Liabilities'],expense:['Operating Expenses','Cost of Sales','Other Expenses','Fixed Assets','Current Assets']},
  'Other':{family:'other',payable:'Sundry Creditors',indirect:'Indirect Expenses',direct:'Direct Expenses',purchase:'Purchases',fixed:'Fixed Assets',curAsset:'Current Assets',advance:'Advances',duties:'Duties & Taxes',
    vendor:['Sundry Creditors','Current Liabilities'],expense:['Indirect Expenses','Direct Expenses','Purchases','Fixed Assets','Current Assets']},
};
// Complete group / account-type lists, as each software ships them (heading → groups).
const ACC_ALL_GROUPS={
  tally:[['Capital & Liabilities',['Capital Account','Reserves & Surplus','Loans (Liability)','Bank OD A/c','Secured Loans','Unsecured Loans','Current Liabilities','Duties & Taxes','Provisions','Sundry Creditors','Branch / Divisions','Suspense A/c']],
    ['Assets',['Fixed Assets','Investments','Current Assets','Bank Accounts','Cash-in-Hand','Deposits (Asset)','Loans & Advances (Asset)','Stock-in-Hand','Sundry Debtors','Misc. Expenses (ASSET)']],
    ['Income & Expenses',['Sales Accounts','Purchase Accounts','Direct Incomes','Direct Expenses','Indirect Incomes','Indirect Expenses']]],
  busy:[['Capital & Liabilities',['Capital Account','Reserves & Surplus','Loans (Liability)','Bank O/D Account','Secured Loans','Unsecured Loans','Current Liabilities','Duties & Taxes','Provisions/Expenses Payable','Sundry Creditors','Suspense Account','Profit & Loss']],
    ['Assets',['Fixed Assets','Investments','Current Assets','Bank Accounts','Cash-in-Hand','Securities & Deposits (Asset)','Loans & Advances (Asset)','Stock-in-hand','Sundry Debtors','Pre-operative Expenses']],
    ['Income & Expenses',['Revenue Accounts','Sale','Purchase','Income (Direct/Opr.)','Income (Indirect)','Expenses (Direct/Mfg.)','Expenses (Indirect/Admn.)']]],
  marg:[['Capital & Liabilities',['Capital Account','Reserves & Surplus','Loans (Liability)','Bank OD A/c','Secured Loans','Unsecured Loans','Current Liabilities','Duties & Taxes','Provisions','Sundry Creditors','Suspense A/c']],
    ['Assets',['Fixed Assets','Investments','Current Assets','Bank Accounts','Cash-in-Hand','Deposits (Asset)','Loans & Advances (Asset)','Stock-in-Hand','Sundry Debtors','Misc. Expenses (Asset)']],
    ['Income & Expenses',['Sales Accounts','Purchase Accounts','Direct Incomes','Direct Expenses','Indirect Incomes','Indirect Expenses']]],
  zoho:[['Liabilities & Equity',['Accounts Payable','Other Current Liability','Credit Card','Non Current Liability','Other Liability','Output Tax','Equity']],
    ['Assets',['Fixed Asset','Other Current Asset','Cash','Bank','Stock','Payment Clearing','Input Tax','Intangible Asset','Non Current Asset','Deferred Tax Asset','Other Asset','Accounts Receivable']],
    ['Income & Expenses',['Income','Other Income','Expense','Cost of Goods Sold','Other Expense']]],
  qb:[['Liabilities & Equity',['Accounts Payable (A/P)','Credit Card','Other Current Liabilities','Long Term Liabilities','Equity']],
    ['Assets',['Bank','Accounts Receivable (A/R)','Other Current Assets','Fixed Assets','Other Assets']],
    ['Income & Expenses',['Income','Other Income','Cost of Goods Sold','Expenses','Other Expense']]],
  xero:[['Liabilities & Equity',['Accounts Payable','Current Liability','Liability','Non-current Liability','Equity']],
    ['Assets',['Bank','Current Asset','Fixed Asset','Inventory','Non-current Asset','Prepayment']],
    ['Income & Expenses',['Revenue','Sales','Other Income','Direct Costs','Expense','Overhead','Depreciation']]],
  sap:[['Liabilities & Capital',['Accounts Payable','Other Current Liabilities','Long-Term Liabilities','Capital and Reserves','Tax Payable']],
    ['Assets',['Fixed Assets','Current Assets','Advances to Suppliers','Cash and Bank','Inventory','Accounts Receivable']],
    ['Income & Expenses',['Turnover','Cost of Sales','Operating Expenses','Other Expenses','Non-Operating Income and Expenditure','Taxation and Extraordinary Items']]],
  other:[['Capital & Liabilities',['Capital Account','Reserves & Surplus','Loans (Liability)','Secured Loans','Unsecured Loans','Current Liabilities','Duties & Taxes','Provisions','Sundry Creditors']],
    ['Assets',['Fixed Assets','Investments','Current Assets','Bank Accounts','Cash-in-Hand','Deposits (Asset)','Loans & Advances (Asset)','Stock-in-Hand','Sundry Debtors']],
    ['Income & Expenses',['Sales Accounts','Purchases','Direct Incomes','Direct Expenses','Indirect Incomes','Indirect Expenses']]]};
const ACC_SOFT_NAMES=Object.keys(ACC_SOFTWARE);
function accDef(name){const d=ACC_SOFTWARE[name];return d&&d.same?ACC_SOFTWARE[d.same]:d||null;}
// No software chosen (or None) → Tally groups are used, so every outlet asks for a ledger group.
function accSoftOf(sid){let s='';try{s=String((outletSettings(sid)||{}).accSoftware||'');}catch(e){}return s&&s!=='None'&&ACC_SOFTWARE[s]?s:'Tally Prime';}
// True only when the outlet itself names a software (blank / None → Tally groups, but not named).
function accChosen(sid){let s='';try{s=String((outletSettings(sid)||{}).accSoftware||'');}catch(e){}return!!s&&s!=='None'&&!!ACC_SOFTWARE[s];}
function accFieldLabel(sid){return accChosen(sid)?'Ledger group in '+accSoftLabel(sid)+' *':'Ledger group *';}
function accSoftLabel(sid){const s=accSoftOf(sid);if(s==='Other'){const o=String((outletSettings(sid)||{}).accSoftwareOther||'').trim();return o||'your accounting software';}return s;}
function accActive(sid){const s=accSoftOf(sid);return!!s&&s!=='None'&&!!accDef(s);}
// Which role a bill category belongs to.
function accRoleForCategory(cat){const c=String(cat||'');
  if(c==='Fixed Assets')return'fixed';
  if(/^Purchase|Stock|Consumable|Raw Material|Food Purchase|Beverage/i.test(c))return'purchase';
  if(/Royalty|Commission to/i.test(c))return'direct';
  return'indirect';}
function accGroupMap(sid){try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_ledger_group_map',sid))||'{}');return v&&typeof v==='object'?v:{};}catch(e){return{};}}
function accRemember(sid,cat,group){if(!cat||!group||!accActive(sid))return;const m=accGroupMap(sid);const key=accSoftOf(sid)+'|'+cat;if(m[key]===group)return;m[key]=group;safeLocalSet(outletKey('salonos_ledger_group_map',sid),JSON.stringify(m));}
function accVendorDefault(sid){const d=accDef(accSoftOf(sid));return d?d.payable:'';}
function accCatDefault(sid,cat){const s=accSoftOf(sid);const d=accDef(s);if(!d)return'';const m=accGroupMap(sid);return m[s+'|'+cat]||d[accRoleForCategory(cat)]||d.indirect;}
// Group names offered: the software's list plus any custom names already used in this outlet.
function accGroupSections(sid){const d=accDef(accSoftOf(sid));return d?(ACC_ALL_GROUPS[d.family]||ACC_ALL_GROUPS.other):[];}
function accGroupList(sid,kind){const d=accDef(accSoftOf(sid));if(!d)return[];const base=[].concat(...accGroupSections(sid).map(s=>s[1]));
  try{if(kind==='vendor')(loadVendors(sid)||[]).forEach(v=>{if(v.ledgerGroup&&!base.includes(v.ledgerGroup))base.push(v.ledgerGroup);});
    else{const s=accSoftOf(sid);Object.entries(accGroupMap(sid)).forEach(([k,g])=>{if(k.startsWith(s+'|')&&g&&!base.includes(g))base.push(g);});}}catch(e){}
  return base;}

// ── Outlet form: which accounting software ──
function AccSoftwareField({form,setForm}){
  const h=React.createElement;const s=form.accSoftware||'';const d=accDef(s);
  return h('div',{style:{background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'10px 12px',margin:'8px 0 12px'}},
    h('div',{className:'form-row cols2',style:{marginBottom:0}},
      h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'Accounting software used'),
        h('select',{className:'form-control',value:s,onChange:e=>setForm(f=>({...f,accSoftware:e.target.value}))},
          h('option',{value:''},'— choose —'),ACC_SOFT_NAMES.map(n=>h('option',{key:n,value:n},n==='Other'?'Other (type name)':n)),h('option',{value:'None'},'None — books not kept in software'))),
      s==='Other'?h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'Software name'),
        h('input',{className:'form-control',value:form.accSoftwareOther||'',placeholder:'e.g. Vyapar, Miracle',onChange:e=>setForm(f=>({...f,accSoftwareOther:e.target.value}))})):null),
    h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:5}},d?'Vendors and invoices will ask for a ledger group using '+(s==='Other'?'your software':s)+'’s names — e.g. vendors under “'+d.payable+'”, rent under “'+d.indirect+'”, cosmetics under “'+d.purchase+'”.'
      :'Not chosen — vendors and invoices use Tally’s ledger groups (Sundry Creditors, Indirect Expenses, Purchase Accounts …).'));
}

// ── Vendor and bill forms: the ledger group ──
// kind 'vendor' (form.ledgerGroup on the vendor) or 'expense' (form.ledgerGroup on the bill, follows category).
// New groups added here (name + the group it sits under), per outlet. Tally export creates them first.
function accCustomGroups(sid){try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_custom_ledger_groups',sid))||'[]');return Array.isArray(v)?v.filter(g=>g&&g.name&&g.parent):[];}catch(e){return[];}}
function accAddCustomGroup(sid,name,parent){const L=accCustomGroups(sid);const u=(typeof currentSessionUser==='function'&&currentSessionUser())||{};
  L.push({name,parent,soft:accSoftOf(sid),by:u.name||u.email||'',at:new Date().toISOString()});safeLocalSet(outletKey('salonos_custom_ledger_groups',sid),JSON.stringify(L));
  try{logAuditEvent(sid,{entity:'Ledger group',entityId:name,action:'Group added',summary:name+' under '+parent});}catch(e){}}
function accAllGroupNames(sid){return[].concat(...accGroupSections(sid).map(s=>s[1])).concat(accCustomGroups(sid).filter(g=>!g.soft||g.soft===accSoftOf(sid)).map(g=>g.name));}
function NewGroupForm({sid,onAdd,onCancel}){
  const h=React.createElement;const [name,setName]=useState('');const [parent,setParent]=useState('');const secs=accGroupSections(sid);const mine=accCustomGroups(sid).filter(g=>!g.soft||g.soft===accSoftOf(sid));
  const add=()=>{const n=name.trim().replace(/\s+/g,' ');if(!n){window.alert('Enter the new group’s name.');return;}if(!parent){window.alert('Choose the group it sits under.');return;}
    if(accAllGroupNames(sid).some(g=>g.toLowerCase()===n.toLowerCase())){window.alert('A group named “'+n+'” already exists — pick it from the list.');return;}
    accAddCustomGroup(sid,n,parent);onAdd(n);};
  return h('div',{style:{border:'1px solid var(--accent)',borderRadius:8,padding:'8px 10px',background:'rgba(47,95,224,.05)'}},
    h('div',{style:{fontSize:12,fontWeight:700,marginBottom:6}},'＋ New group'),
    h('div',{style:{display:'flex',gap:6,flexWrap:'wrap'}},
      h('input',{className:'form-control',style:{flex:'1 1 160px'},autoFocus:true,placeholder:'Group name, e.g. Salon Consumables',value:name,onChange:e=>setName(e.target.value),onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();add();}}}),
      h('select',{className:'form-control',style:{flex:'1 1 160px'},value:parent,onChange:e=>setParent(e.target.value)},h('option',{value:''},'— under which group? —'),
        secs.map(([head,gs])=>h('optgroup',{key:head,label:head},gs.map(g=>h('option',{key:g,value:g},g)))),mine.length?h('optgroup',{label:'Your own groups'},mine.map(g=>h('option',{key:g.name,value:g.name},g.name))):null)),
    h('div',{style:{display:'flex',gap:6,justifyContent:'flex-end',marginTop:6}},h('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:onCancel},'Cancel'),h('button',{type:'button',className:'btn btn-primary btn-sm',onClick:add},'Add group')),
    h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:4}},'Saved for this outlet. Send to Tally / Tally Export creates this group in Tally before the ledgers that use it.'));
}
// ── Vendor ↔ Tally ledger (books kept in Tally): the vendor's ledger is picked from Tally's own ledgers,
// or created in Tally from here. The name is kept in the outlet's ledger map (map.vendors[id]); its group
// comes from Tally. Saved with the vendor (accVendorTallySave).
function accVendorTallyName(sid,form){if(form&&form.tallyLedger!==undefined)return form.tallyLedger||'';
  try{const m=loadTallyLedgerMap(sid)||{};return(form&&form.id&&m.vendors&&m.vendors[form.id])||'';}catch(e){return'';}}
function accVendorTallySave(sid,id,v){if(!v||v.tallyLedger===undefined||!id)return v;const o={...v};const nm=String(o.tallyLedger||'').trim();delete o.tallyLedger;
  try{const m=loadTallyLedgerMap(sid)||{};m.vendors={...(m.vendors||{})};if(nm)m.vendors[id]=nm;else delete m.vendors[id];saveTallyLedgerMap(m,sid);
    try{logAuditEvent(sid,{entity:'Vendor',entityId:String(id),action:'Tally ledger',summary:(o.name||id)+' → '+(nm||'(own name)')});}catch(e){}}catch(e){}
  return o;}
// party: a vendor ledger (GSTIN, bill-wise on); otherwise a plain ledger (an expense ledger for bills).
function accVendorLedgerXml(name,group,gst,party){if(party===undefined)party=true;
  let grp=[];try{grp=typeof accTallyGroupXml==='function'?accTallyGroupXml([group]):[];}catch(e){}
  return tallyEnvelope('All Masters','<TALLYMESSAGE xmlns:UDF="TallyUDF">'+grp.join('')+'<LEDGER NAME="'+escapeTallyXml(name)+'" ACTION="Create"><PARENT>'+escapeTallyXml(group)+'</PARENT>'
    +(party?(gst?'<PARTYGSTIN>'+escapeTallyXml(gst)+'</PARTYGSTIN><GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>':'<GSTREGISTRATIONTYPE>Unregistered</GSTREGISTRATIONTYPE>')+'<ISBILLWISEON>Yes</ISBILLWISEON>':'')
    +'</LEDGER></TALLYMESSAGE>');}
// "Ledger as per Tally Prime": search Tally's ledgers, or create one in Tally (through the connector).
// value: the linked Tally name ('' = none) · onSet(name, group) · own: the name used when nothing is linked.
function AccTallyLedgerField({sid,value,onSet,own,defGroup,gst,party,label,hint,style}){
  const h=React.createElement;const soft=accSoftOf(sid);const [,bump]=useState(0);const [msg,setMsg]=useState(null);const [busy,setBusy]=useState('');
  const [nw,setNw]=useState(null);
  const ledgers=typeof blTallyLedgers==='function'?blTallyLedgers(sid):[];
  const val=value||'';const hit=val?ledgers.find(l=>String(l.name).trim().toLowerCase()===val.trim().toLowerCase()):null;
  const def=defGroup||accVendorDefault(sid)||'Sundry Creditors';const secs=accGroupSections(sid);const mine=accCustomGroups(sid).filter(g=>!g.soft||g.soft===soft);
  const tallyGroups=[...new Set(ledgers.map(l=>l.parent).filter(Boolean))].sort();
  const pick=l=>{setMsg(null);onSet(l.name,l.parent||def);};
  const read=async()=>{setBusy('read');setMsg(null);const r=typeof blReadTallyLedgers==='function'?await blReadTallyLedgers(sid):{ok:false,msg:'Not available here.'};setBusy('');setMsg(r.ok?{ok:true,t:'Read '+((typeof blTallyLedgers==='function'?blTallyLedgers(sid):[]).length)+' ledgers from Tally.'}:{ok:false,t:r.msg});bump(x=>x+1);};
  const create=async()=>{const name=String(nw.name||'').trim().replace(/\s+/g,' ');const group=nw.group||def;
    if(!name){setMsg({ok:false,t:'Enter the ledger name.'});return;}
    const ex=ledgers.find(l=>String(l.name).trim().toLowerCase()===name.toLowerCase());
    if(ex){pick(ex);setNw(null);setMsg({ok:true,t:'“'+ex.name+'” is already in Tally — linked to it.'});return;}
    const keep=t=>{onSet(name,group);setNw(null);setMsg({ok:false,t});};
    let c=loadTallyConnectorCfg();if(c.disconnected){keep('Tally is not connected on this computer — “'+name+'” is kept and is created in Tally at the next Send to Tally / Tally Export.');return;}
    setBusy('create');
    try{const fc=await tallyFindConnector(c);if(fc.url!==String(c.url||'').replace(/\/+$/,'')){c={...c,url:fc.url};saveTallyConnectorCfg(c);}
      if(!fc.status.tallyReachable)throw new Error('Tally is not answering');
      ACC_GROUP_SID=sid;const res=parseTallyImportResult(await tallySend(c,accVendorLedgerXml(name,group,String(gst||'').trim().toUpperCase(),party!==false)));
      if(res.errors||res.exceptions)throw new Error('Tally refused it'+(res.lineErrors&&res.lineErrors.length?': '+res.lineErrors.join('; '):''));
      try{logAuditEvent(sid,{entity:'Tally ledger',entityId:name,action:'Created in Tally',summary:name+' under '+group+(own?' (for '+own+')':'')});}catch(e){}
      if(typeof blReadTallyLedgers==='function')await blReadTallyLedgers(sid);
      onSet(name,group);setNw(null);setMsg({ok:true,t:'✓ Ledger “'+name+'” created in Tally under '+group+'.'});bump(x=>x+1);}
    catch(e){keep('Could not create it in Tally now ('+(e.message||e)+') — “'+name+'” is kept and is created at the next Send to Tally / Tally Export.');}
    setBusy('');};
  const grpOpts=g=>h('option',{key:g,value:g},g);
  return h('div',{className:'form-group','data-acc-tally':'1',style},
    h('label',null,label||'Ledger as per Tally Prime *'),
    nw?h('div',{style:{border:'1px solid var(--accent)',borderRadius:8,padding:'8px 10px',background:'rgba(47,95,224,.05)'}},
        h('div',{style:{fontSize:12,fontWeight:700,marginBottom:6}},'＋ New ledger in Tally'),
        h('input',{className:'form-control','data-vt-newname':'1',style:{marginBottom:6},placeholder:'Ledger name in Tally',value:nw.name,onChange:e=>setNw({...nw,name:e.target.value})}),
        h('select',{className:'form-control',value:nw.group,onChange:e=>setNw({...nw,group:e.target.value})},
          tallyGroups.length?h('optgroup',{label:'Groups in your Tally'},tallyGroups.map(grpOpts)):null,
          secs.map(([head,gs])=>h('optgroup',{key:head,label:head},gs.filter(g=>!tallyGroups.includes(g)).map(grpOpts))),
          mine.length?h('optgroup',{label:'Your own groups'},mine.filter(g=>!tallyGroups.includes(g.name)).map(g=>grpOpts(g.name))):null,
          !tallyGroups.includes(nw.group)&&![].concat(...secs.map(x=>x[1])).includes(nw.group)&&!mine.some(g=>g.name===nw.group)&&nw.group?grpOpts(nw.group):null),
        h('div',{style:{display:'flex',gap:6,justifyContent:'flex-end',marginTop:6}},h('button',{type:'button',className:'btn btn-ghost btn-sm',disabled:!!busy,onClick:()=>setNw(null)},'Cancel'),
          h('button',{type:'button',className:'btn btn-primary btn-sm'+(busy==='create'?' btn-loading':''),disabled:!!busy,onClick:create},'Create in Tally')),
        h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:4}},'Created straight in Tally Prime through the SalonOS Tally Connector'+(party!==false&&gst?' (with GSTIN '+gst+')':'')+'.'))
      :h(React.Fragment,null,
        h(TallyLedgerCombo,{ledgers,value:val,width:'100%',label:label||'Ledger as per Tally Prime',placeholder:ledgers.length?'🔍 Search '+ledgers.length+' Tally ledgers':'— Read ledgers from Tally first —',onPick:pick}),
        h('div',{style:{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:4,fontSize:11}},
          val?(hit?h('span',{style:{color:'var(--green)'}},'✓ In Tally · under '+(hit.parent||'—')):h('span',{style:{color:'#b26a00'}},'“'+val+'” is not in Tally yet — created at the next Send to Tally / Tally Export'))
            :h('span',{style:{color:'var(--text3)'}},'Not linked — Tally uses '+(own?'“'+own+'”':'the name in SalonOS')+'.'),
          val?h('a',{href:'#',onClick:e=>{e.preventDefault();onSet('',null);}},'✕ unlink'):null,
          h('a',{href:'#','data-vt-new':'1',onClick:e=>{e.preventDefault();setMsg(null);setNw({name:val&&!hit?val:(own||''),group:def});}},'＋ New ledger in Tally'),
          h('a',{href:'#',onClick:e=>{e.preventDefault();if(!busy)read();}},busy==='read'?'Reading…':'⟳ Read ledgers from Tally')),
        hint?h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},hint):null),
    msg?h('div',{style:{fontSize:11,marginTop:4,color:msg.ok?'var(--green)':'#b26a00'}},msg.t):null);
}
function VendorTallyLedgerField({sid,form,setForm}){const soft=accSoftOf(sid);
  return React.createElement(AccTallyLedgerField,{sid,value:accVendorTallyName(sid,form),own:form.name||'',defGroup:form.ledgerGroup||accVendorDefault(sid),gst:form.gst,party:true,
    onSet:(n,g)=>setForm(f=>({...f,tallyLedger:n,...(g?{ledgerGroup:g,ledgerSoftware:soft}:{})}))});}
// Bills: the expense ledger ("Rent") ↔ its Tally ledger, kept per outlet in map.categories[ledger]; saved with the bill (accFillGroup).
function accCatTallyName(sid,form,cat){if(form&&form.__tallyCat!==undefined)return form.__tallyCat||'';try{const m=loadTallyLedgerMap(sid)||{};return(cat&&m.categories&&m.categories[cat])||'';}catch(e){return'';}}
function accCatTallySave(sid,cat,nm){if(!cat||nm===undefined)return;try{const m=loadTallyLedgerMap(sid)||{};m.categories={...(m.categories||{})};const v=String(nm||'').trim();
  if((m.categories[cat]||'')===v)return;if(v)m.categories[cat]=v;else delete m.categories[cat];saveTallyLedgerMap(m,sid);
  try{logAuditEvent(sid,{entity:'Ledger',entityId:cat,action:'Tally ledger',summary:cat+' → '+(v||'(own name)')});}catch(e){}}catch(e){}}
function LedgerGroupField({sid,form,setForm,kind,category}){
  const h=React.createElement;const on=accActive(sid);const picked=useRef(false);const prevCat=useRef(category);const [adding,setAdding]=useState(false);const soft=accSoftOf(sid);
  const def=!on?'':kind==='vendor'?accVendorDefault(sid):(category?accCatDefault(sid,category):'');
  // Pre-fill: vendors when blank; bills follow the category until the user picks a group by hand.
  useEffect(()=>{if(!on||!def)return;const catChanged=prevCat.current!==category;prevCat.current=category;
    if(!form.ledgerGroup||(kind!=='vendor'&&catChanged&&!picked.current))setForm(f=>({...f,ledgerGroup:def,ledgerSoftware:soft}));},[on,def,category]);
  if(!on)return null;
  if(kind==='vendor'&&accTallyOn(sid)&&typeof TallyLedgerCombo==='function')return h(VendorTallyLedgerField,{sid,form,setForm});
  const list=accGroupList(sid,kind);const val=form.ledgerGroup||def||'';if(val&&!list.includes(val))list.push(val);
  const secs=accGroupSections(sid);const inSec=new Set([].concat(...secs.map(s=>s[1])));const cg=accCustomGroups(sid);const under=n=>{const g=cg.find(x=>x.name===n);return g?' — under '+g.parent:'';};
  const extra=list.concat(cg.filter(g=>!g.soft||g.soft===soft).map(g=>g.name)).filter((g,i,a)=>!inSec.has(g)&&a.indexOf(g)===i);
  const opt=g=>h('option',{key:g,value:g},g+under(g)+(g===def?'  (usual)':''));
  const set=v=>{picked.current=true;setForm(f=>({...f,ledgerGroup:v,ledgerSoftware:soft}));};
  return h('div',{className:'form-group'},
    h('label',null,accFieldLabel(sid)),
    adding?h(NewGroupForm,{sid,onAdd:n=>{setAdding(false);set(n);},onCancel:()=>setAdding(false)})
      :h('select',{className:'form-control',value:val,onChange:e=>{if(e.target.value==='__new__')setAdding(true);else set(e.target.value);}},
        secs.map(([head,gs])=>h('optgroup',{key:head,label:head},gs.map(opt))),extra.length?h('optgroup',{label:'Your own groups'},extra.map(opt)):null,h('option',{value:'__new__'},'＋ Add new group…')),
    h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},kind==='vendor'?'The group this vendor’s ledger sits under in your books.':category?'Group for “'+category+'” expenses. Your choice is remembered for the next '+category+' bill.':'Choose the Ledger first.'));
}
// Before saving a vendor or a bill: fill the usual group if left blank, and clean helper fields.
function accFillGroup(sid,obj,kind,category){if(!obj)return obj;const o={...obj};delete o.__catAuto;delete o.__catAutoNote;
  if(o.__tallyCat!==undefined){if(kind!=='vendor')accCatTallySave(sid,category||o.category,o.__tallyCat);delete o.__tallyCat;}
  if(accActive(sid)&&!String(o.ledgerGroup||'').trim())o.ledgerGroup=kind==='vendor'?accVendorDefault(sid):accCatDefault(sid,category||o.category);
  if(o.ledgerGroup)o.ledgerSoftware=accSoftOf(sid);return kind==='vendor'&&typeof gstStateFill==='function'?gstStateFill(o):o;}

// ── Tally: create ledgers under the chosen groups ──
let ACC_GROUP_SID=null; // set by Tally Export / Send to Tally for the outlet being exported
function accTallyOn(sid){const d=accDef(accSoftOf(sid));return!!d&&d.family==='tally';}
function accTallyVendorParent(v){const sid=ACC_GROUP_SID;return sid!=null&&accTallyOn(sid)&&v&&v.ledgerGroup&&(!v.ledgerSoftware||/^Tally/.test(v.ledgerSoftware))?v.ledgerGroup:'Sundry Creditors';}
function accTallyCatParent(cat,fallback){const sid=ACC_GROUP_SID;if(sid==null||!accTallyOn(sid))return fallback;const g=accGroupMap(sid)[accSoftOf(sid)+'|'+cat];return g||fallback;}

// ── Bills: one field instead of Category — the expense ledger, listed under its ledger group ──
// The bill's category is the expense ledger (Rent, Electricity …) that the P&L and Daily Sales use;
// each sits under a group (Indirect Expenses …). Picking one sets both. “Move to another group”
// opens the complete group list. fixedCat: the ledger is already decided (Daily Sales & Exp).
function BillLedgerField({sid,form,setForm,cats,onCategory,fixedCat}){
  const h=React.createElement;const [move,setMove]=useState(false);const soft=accSoftOf(sid);
  const cat=fixedCat||form.category||'';const grp=form.ledgerGroup||(cat?accCatDefault(sid,cat):'');
  const secs=accGroupSections(sid);const order=[].concat(...secs.map(s=>s[1]));const by={};
  (cats||[]).forEach(c=>{const g=accCatDefault(sid,c);(by[g]=by[g]||[]).push(c);});
  const groups=Object.keys(by).sort((a,b)=>{const i=order.indexOf(a),j=order.indexOf(b);return(i<0?99:i)-(j<0?99:j);});
  const pick=val=>{if(onCategory)onCategory(val);setMove(false);setForm(f=>({...f,ledgerGroup:val?accCatDefault(sid,val):'',ledgerSoftware:soft,__catAuto:false,__catAutoNote:''}));};
  return h('div',{className:'form-group',style:{gridColumn:'1 / -1'}},
    h('label',null,accFieldLabel(sid)),
    fixedCat?h('input',{className:'form-control',disabled:true,style:{opacity:.75},value:grp+'  ›  '+fixedCat})
      :h('select',{className:'form-control',value:cat,onChange:e=>pick(e.target.value)},h('option',{value:''},'— Select ledger —'),
        groups.map(g=>h('optgroup',{key:g,label:g},by[g].map(c=>h('option',{key:c,value:c},c))))),
    form.__catAuto&&form.__catAutoNote?h('div',{style:{fontSize:11,color:'var(--green)',marginTop:3,fontWeight:600}},'✨ '+form.__catAutoNote+' — change it above if this invoice is different.'):null,
    cat?h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},'Booked to “'+cat+'” under ',h('b',null,grp),' · ',
      h('a',{href:'#',onClick:e=>{e.preventDefault();setMove(m=>!m);}},move?'close':'move to another group')):null,
    move&&cat?h('div',{style:{marginTop:6}},h(LedgerGroupField,{sid,form,setForm,kind:'expense',category:cat})):null,
    cat&&accTallyOn(sid)&&typeof TallyLedgerCombo==='function'?h('div',{style:{marginTop:8}},h(AccTallyLedgerField,{sid,value:accCatTallyName(sid,form,cat),own:cat,defGroup:grp||accCatDefault(sid,cat),party:false,
      hint:'Every “'+cat+'” bill of this outlet posts to this Tally ledger.',
      onSet:(n,g)=>setForm(f=>({...f,__tallyCat:n,...(g?{ledgerGroup:g,ledgerSoftware:soft}:{})}))})):null);
}

// Tally GROUP masters for the new groups that the given parents need (a new group's own new parent first).
function accTallyGroupXml(parents){const sid=ACC_GROUP_SID;if(sid==null||!accTallyOn(sid))return[];const cg=accCustomGroups(sid);const out=[],done=new Set();
  const add=n=>{const g=cg.find(x=>x.name===n);if(!g||done.has(n))return;done.add(n);add(g.parent);
    out.push('<GROUP NAME="'+escapeTallyXml(g.name)+'" ACTION="Create"><PARENT>'+escapeTallyXml(g.parent)+'</PARENT><ISSUBLEDGER>No</ISSUBLEDGER><AFFECTSGROSSPROFIT>'+(/Direct|Purchase|Sales/.test(g.parent)?'Yes':'No')+'</AFFECTSGROSSPROFIT></GROUP>');};
  (parents||[]).forEach(add);return out;}
function accTallyGroupRows(parents){const sid=ACC_GROUP_SID;if(sid==null||!accTallyOn(sid))return[];const cg=accCustomGroups(sid);const out=[],done=new Set();
  const add=n=>{const g=cg.find(x=>x.name===n);if(!g||done.has(n))return;done.add(n);add(g.parent);out.push({name:g.name,parent:g.parent,type:'Group',note:'New group'});};(parents||[]).forEach(add);return out;}

// ── Bills: pick the ledger from the vendor's own history ──
// The ledger (category) used most on this vendor's last 6 bills (ties → the latest), with the group
// that ledger was put under last time. Falls back to the vendor's own Category.
function accLedgerFromHistory(sid,vendorId){
  if(!vendorId)return null;const v=(loadVendors(sid)||[]).find(x=>x.id===vendorId)||{};
  const iso=s=>{const p=String(s||'').split('/');return p.length===3?p[2]+'-'+p[1]+'-'+p[0]:String(s||'');};
  const bills=(loadVendorInvoices(sid)||[]).filter(i=>i&&i.vendorId===vendorId&&i.category&&i.docNature!=='Performa Invoice')
    .sort((a,b)=>(iso(b.bookingDate||b.invoiceDate)+(b.enteredAt||'')).localeCompare(iso(a.bookingDate||a.invoiceDate)+(a.enteredAt||''))).slice(0,6);
  if(!bills.length)return v.cat?{category:v.cat,ledgerGroup:accCatDefault(sid,v.cat),n:0,note:'From the vendor’s Ledger — no earlier invoices'}:null;
  const cnt={};bills.forEach(b=>{cnt[b.category]=(cnt[b.category]||0)+1;});
  let best=bills[0].category;Object.keys(cnt).forEach(c=>{if(cnt[c]>cnt[best])best=c;});
  const last=bills.find(b=>b.category===best);
  return{category:best,ledgerGroup:(last&&last.ledgerGroup)||accCatDefault(sid,best),n:bills.length,used:cnt[best],
    note:'Auto-picked: '+cnt[best]+' of this vendor’s last '+bills.length+' invoice'+(bills.length>1?'s':'')+' went to “'+best+'”'};
}

// ── GST: vendor's State must match the GSTIN; no GST on bills of a vendor without GSTIN ──
const VENDOR_STATES=[...new Set(Object.values(GST_STATE_CODES).filter(s=>s!=='Andhra Pradesh (Old)'))].sort((a,b)=>a.localeCompare(b)).concat(['Other Territory']);
function gstinValid(g){return!!gstStateCodeOf(g);}
// Codes that a state name stands for (Andhra Pradesh has an old and a new code; Daman & Diu merged).
function stateCodesFor(name){const n=String(name||'').trim().toLowerCase();if(!n)return[];const c=Object.keys(GST_STATE_CODES).filter(k=>GST_STATE_CODES[k].toLowerCase()===n);
  if(n==='andhra pradesh')c.push('28');if(n==='dadra and nagar haveli and daman and diu')c.push('25');if(n==='other territory')c.push('97');return c;}
function gstStateMismatch(form){const code=gstStateCodeOf(form&&form.gst);if(!code||!String(form.state||'').trim())return'';
  return stateCodesFor(form.state).includes(code)?'':'GSTIN '+String(form.gst).toUpperCase()+' is registered in '+(GST_STATE_CODES[code]||'state code '+code)+' (code '+code+'), but State is “'+form.state+'”.';}
function VendorStateField({form,setForm}){
  const h=React.createElement;const code=gstStateCodeOf(form.gst);const fromGst=code?(code==='28'?'Andhra Pradesh':GST_STATE_CODES[code]):'';const bad=gstStateMismatch(form);
  // Fill the State from the GSTIN when it is blank (or was filled from an earlier GSTIN).
  const last=useRef('');
  useEffect(()=>{if(fromGst&&(!form.state||form.state===last.current)){last.current=fromGst;if(form.state!==fromGst)setForm(f=>({...f,state:fromGst}));}},[fromGst]);
  return h('div',{className:'form-group'},h('label',null,'State'+(code?' *':'')),
    h('select',{className:'form-control',value:form.state||'',onChange:e=>{const v=e.target.value;setForm(f=>({...f,state:v}));},style:bad?{borderColor:'var(--red)'}:undefined},
      h('option',{value:''},'— choose state —'),VENDOR_STATES.map(s=>h('option',{key:s,value:s},s))),
    bad?h('div',{style:{fontSize:11,color:'var(--red)',marginTop:3}},'⚠ '+bad+' Correct the State or the GSTIN.')
      :code?h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},'Matches the GSTIN (state code '+code+').'):null);
}
// Before saving a vendor: block a State that doesn't match the GSTIN; fill State from GSTIN if blank.
function gstStateSaveOk(form){const m=gstStateMismatch(form);if(m){window.alert(m+'\n\nThe vendor’s State must match the state of its GSTIN. Correct one of them to save.');return false;}return true;}
function gstStateFill(o){if(o&&gstinValid(o.gst)&&!String(o.state||'').trim()){const c=gstStateCodeOf(o.gst);return{...o,state:c==='28'?'Andhra Pradesh':GST_STATE_CODES[c]};}return o;}
// Bills: a vendor without a GSTIN can't charge GST.
const GST_MISSING_MSG='Party GSTIN is missing — enter the GSTIN first (Vendors → Edit vendor), then enter CGST / SGST / IGST.';
function billGstBlocked(vendorId,gst){return!!vendorId&&vendorId!=='__new__'?!gstinValid(gst):(vendorId==='__new__'&&!gstinValid(gst));}
function billGstSaveOk(vendorId,gst,inv){if(!billGstBlocked(vendorId,gst))return true;
  if((Number(inv.igst)||0)||(Number(inv.cgst)||0)||(Number(inv.sgst)||0)){window.alert(GST_MISSING_MSG+'\n\nOr set CGST, SGST and IGST to 0.');return false;}return true;}

// ── Sent to Tally Prime (or the outlet's software): mark entries as sent and never send one twice ──
// Uses the same record as the direct Tally sync (kv salonos_tally_pushed_outlet_<id>, js/02), so an
// entry marked here is skipped by "Sync to Tally", by Bank → Send to Tally and by every file download.
// Unmarking needs a reason and is written to the audit log.
function accSentShort(sid){const s=accSoftOf(sid);return s==='Tally ERP 9'?'Tally':s.replace(/ (Prime|Books|ERP|Business One)$/,'');}
function accSentInfo(sid,kind,id,sig){const p=loadTallyPushed(sid);const e=(p[kind]||{})[id];if(!e)return null;return{...e,changed:sig!=null&&e.sig!==sig};}
function accSentWhen(at){try{const d=new Date(at);return d.toLocaleDateString('en-GB')+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});}catch(e){return'';}}
// items: [{id, sig, label}]. Returns {done, skipped:[labels already sent]}.
function accMarkSent(sid,kind,items,how){
  const p=loadTallyPushed(sid);p[kind]=p[kind]||{};const at=new Date().toISOString();const done=[],skipped=[];
  items.forEach(it=>{if(p[kind][it.id]){skipped.push(it.label+' (sent '+accSentWhen(p[kind][it.id].at)+')');return;}
    p[kind][it.id]={at,sig:it.sig,manual:true,how:how||'Marked as sent',snap:it.snap};done.push(it.label);});
  if(done.length){saveTallyPushed(sid,p);
    if(done.length>1&&typeof otOfferUndo==='function'){const ids=items.filter(it=>p[kind][it.id]&&p[kind][it.id].at===at).map(it=>it.id);setTimeout(()=>otOfferUndo(done.length+' entries marked as sent to '+accSoftOf(sid),otUndoSent(sid,kind,ids),sid),50);}
    try{logAuditEvent(sid,{entity:'Tally',entityId:kind,action:'Marked as sent to '+accSoftOf(sid),summary:done.length+' entr'+(done.length===1?'y':'ies')+': '+done.slice(0,8).join(', ')+(done.length>8?' …':'')+(how?' — '+how:'')});}catch(e){}}
  return{done,skipped};
}
function accUnmarkSent(sid,kind,items,reason){
  const p=loadTallyPushed(sid);p[kind]=p[kind]||{};const done=[];
  items.forEach(it=>{if(p[kind][it.id]){delete p[kind][it.id];done.push(it.label);}});
  if(done.length){saveTallyPushed(sid,p);
    try{logAuditEvent(sid,{entity:'Tally',entityId:kind,action:'Unmarked — not in '+accSoftOf(sid),summary:done.length+' entr'+(done.length===1?'y':'ies')+': '+done.slice(0,8).join(', ')+' — reason: '+reason});}catch(e){}}
  return done;
}
// Ask for a reason before unmarking (a second send would duplicate the entry in Tally).
function accAskUnmarkReason(sid,n){
  const soft=accSoftOf(sid);
  const r=window.prompt('Unmark '+n+' entr'+(n===1?'y':'ies')+' as NOT sent to '+soft+'?\n\nThey will be sent again with the next send. Do this ONLY if they were deleted from '+soft+' or the import failed — otherwise they will be doubled.\n\nType the reason (required):','');
  if(r==null)return null;const t=String(r).trim();if(t.length<4){window.alert('A reason is needed to unmark (at least 4 letters). Nothing was changed.');return null;}return t;
}
// Small badge for grids.
function AccSentBadge({sid,kind,id,sig}){
  const s=accSentInfo(sid,kind,id,sig);if(!s)return null;const short=accSentShort(sid);
  return React.createElement('span',{className:'badge '+(s.changed?'badge-amber':'badge-blue'),style:{marginLeft:4,fontSize:10},
    title:(s.changed?'Edited after it was sent to '+accSoftOf(sid)+' — correct it in '+accSoftOf(sid)+' too. ':'')+'Sent to '+accSoftOf(sid)+' on '+accSentWhen(s.at)+(s.manual?' (marked by hand)':'')+'. It will not be sent again.'},
    (s.changed?'⚠ ':'✓ ')+'In '+short);
}

// Bank statement grid: mark / unmark selected lines as sent (same record as Send to Tally).
function BankSentButtons({sid,ids,rows,onDone}){
  const h=React.createElement;const soft=accSoftOf(sid);const sel=rows.filter(r=>ids.includes(r.id)&&(Number(r.debit)||Number(r.credit)));
  const item=r=>({id:r.id,sig:tallyBankSig(r),snap:typeof tallyBankSnap==='function'?tallyBankSnap(r):undefined,label:(r.transactionDate||'')+' '+String(r.description||'').slice(0,24)});
  const sent=sel.filter(r=>accSentInfo(sid,'bank',r.id));const fresh=sel.filter(r=>!accSentInfo(sid,'bank',r.id));
  const mark=()=>{if(!sel.length){alert('The selected lines have no amount — nothing to send to '+soft+'.');return;}
    if(!fresh.length){alert('All '+sel.length+' selected line(s) are already marked as sent to '+soft+'. A line can’t be sent twice.');return;}
    if(!confirm('Mark '+fresh.length+' bank line(s) as sent to '+soft+'?'+(sent.length?'\n\n'+sent.length+' selected line(s) are already sent and will be left as they are.':'')+'\n\nSalonOS will never send these to '+soft+' again (Send to Tally, sync or file download).'))return;
    const r=accMarkSent(sid,'bank',fresh.map(item),'Marked from Bank Statement grid');alert(r.done.length+' bank line(s) marked as sent to '+soft+'.');onDone&&onDone();};
  const unmark=()=>{const why=accAskUnmarkReason(sid,sent.length);if(!why)return;const d=accUnmarkSent(sid,'bank',sent.map(item),why);
    alert(d.length+' bank line(s) unmarked — they will be sent to '+soft+' with the next send.');onDone&&onDone();};
  return h(React.Fragment,null,
    h('button',{className:'btn btn-sm',style:{background:'rgba(74,158,255,0.12)',border:'1px solid rgba(74,158,255,0.4)',color:'var(--blue)',fontWeight:600},onClick:mark,title:'Record that these lines are already in '+soft+' — they will never be sent again'},'📤 Mark as sent to '+soft),
    sent.length>0&&h('button',{className:'btn btn-ghost btn-sm',onClick:unmark,title:'Only if they were deleted from '+soft+' — needs a reason'},'↩ Unmark sent ('+sent.length+')'));
}

// Vendor grids: "Ledger as per Tally Prime" — the Tally ledger each vendor posts to (books kept in Tally only).
function accVendorTallyLedgerOf(sid,v){try{const m=loadTallyLedgerMap(sid)||{};return(v&&m.vendors&&m.vendors[v.id])||'';}catch(e){return'';}}
// Bills list: the Tally ledger a bill's expense ledger posts to ('' when the books are not in Tally).
function accCatTallyLedgerOf(sid,cat){if(!cat||!accTallyOn(sid))return'';try{const m=loadTallyLedgerMap(sid)||{};return(m.categories&&m.categories[cat])||cat;}catch(e){return cat;}}
function AccTallyLedgerLine({sid,cat}){const nm=accCatTallyLedgerOf(sid,cat);if(!nm)return null;const h=React.createElement;
  const L=typeof blTallyLedgers==='function'?blTallyLedgers(sid):[];const inT=L.some(l=>String(l.name).trim().toLowerCase()===String(nm).trim().toLowerCase());
  const linked=nm!==cat;
  return h('div',{'data-bill-tally':'1',style:{fontSize:10.5,marginTop:2,whiteSpace:'nowrap',color:linked?'var(--text2)':'var(--text3)'},
    title:(linked?'Ledger as per Tally Prime':'Not linked — Tally uses the ledger name. Open a bill of this ledger to pick its Tally ledger.')+(L.length?(inT?' · in Tally':' · not in Tally yet (created at the next Send to Tally / Tally Export)'):'')},
    'Tally: '+nm,L.length?h('span',{style:{color:inT?'var(--green)':'#b26a00',marginLeft:4}},inT?'✓':'⚠'):null);}
function accVendorTallyCol(sid){
  if(!accTallyOn(sid))return[];
  const names=()=>{const L=typeof blTallyLedgers==='function'?blTallyLedgers(sid):[];return{n:L.length,set:new Set(L.map(l=>String(l.name).trim().toLowerCase()))};};
  return[{key:'tallyLedger',label:'Ledger as per Tally Prime',width:190,get:v=>accVendorTallyLedgerOf(sid,v)||(v&&v.name)||'',
    render:v=>{const t=accVendorTallyLedgerOf(sid,v);const nm=t||(v&&v.name)||'';const L=names();const inT=L.set.has(String(nm).trim().toLowerCase());const h=React.createElement;
      if(!t)return h('span',{style:{color:'var(--text3)'},title:'Not linked — Tally uses the vendor name. Open the vendor to pick its Tally ledger.'},nm+(L.n&&inT?' ✓':''));
      return h('span',{title:L.n?(inT?'In Tally':'Not in Tally yet — created at the next Send to Tally / Tally Export'):'Read ledgers from Tally to check'},nm,L.n?h('span',{style:{color:inT?'var(--green)':'#b26a00',marginLeft:4}},inT?'✓':'⚠'):null);}}];
}
// Vendor grids: "Ledger group" column in place of Category (saved group, else the default in grey).
function accVendorGroupCol(sid){
  const lbl=accChosen(sid)?'Ledger group ('+accSoftLabel(sid)+')':'Ledger group';
  return{key:'ledgerGroup',label:lbl,width:150,get:v=>v.ledgerGroup||accVendorDefault(sid),
    render:v=>v.ledgerGroup?React.createElement('span',null,v.ledgerGroup)
      :React.createElement('span',{style:{color:'var(--text3)'},title:'Not saved yet — default for vendors. Open and save the vendor to store it.'},accVendorDefault(sid)||'—')};
}
