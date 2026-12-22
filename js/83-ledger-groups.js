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
// ── Ledger Creation window, laid out like Tally Prime's own (Gateway of Tally → Create → Ledger) ──
// Party groups (Sundry Creditors / Debtors) get Mailing, Banking and Tax registration details; other
// groups get the GST applicability block. Sent straight to Tally through the connector.
const TL_PARTY=/sundry (creditors|debtors)/i;
const TL_STATES=['Andaman & Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra & Nagar Haveli and Daman & Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu & Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'];
// What Tally asks for under each kind of group.
function tlKind(g){g=String(g||'');if(TL_PARTY.test(g))return'party';if(/duties\s*&?\s*(and\s*)?taxes/i.test(g))return'tax';if(/^bank (accounts|od a\/c)|bank od/i.test(g))return'bank';
  if(/purchase accounts|sales accounts/i.test(g))return'trade';if(/direct expenses|indirect expenses|direct incomes|indirect incomes|fixed assets/i.test(g))return'expense';return'other';}
function tlBlank(p){p=p||{};const gst=String(p.gst||'').trim().toUpperCase();const days=String(p.terms||'').match(/\d+/);const g=p.group||'Sundry Creditors';const k=tlKind(g);
  return{name:p.name||'',alias:'',group:g,billWise:true,creditDays:days?days[0]:'',inventory:k==='trade',
    mailName:p.name||'',address:p.address||'',state:p.state||'',country:'India',pincode:(String(p.address||'').match(/\b\d{6}\b/)||[''])[0],
    bank:!!(p.accountNo||p.ifsc),accountHolder:p.accountHolder||p.name||'',accountNo:p.accountNo||'',ifsc:String(p.ifsc||'').toUpperCase(),bankName:p.bankName||'',
    pan:String(p.pan||(gst.length===15?gst.slice(2,12):'')).toUpperCase(),regType:gst?'Regular':'Unregistered',gstin:gst,
    gstApplicable:k==='trade'?'Applicable':'Not Applicable',gstDetails:false,taxability:'Taxable',igstRate:'',hsn:'',hsnDesc:'',supply:k==='trade'?'Goods':'Services',
    dutyType:'GST',taxHead:'Integrated Tax',taxPct:'',openBal:'',openDrCr:'Cr'};}
function tlLedgerXml(f,groupXml){const E=escapeTallyXml;const k=tlKind(f.group);const lines=String(f.address||'').split(/\n|,(?=\s*\S)/).map(x=>x.trim()).filter(Boolean).slice(0,5);
  const ob=Math.round((Number(f.openBal)||0)*100)/100;const R=n=>Math.round((Number(n)||0)*100)/100;
  let x='<LEDGER NAME="'+E(f.name)+'" ACTION="Create"><NAME.LIST><NAME>'+E(f.name)+'</NAME>'+(f.alias?'<NAME>'+E(f.alias)+'</NAME>':'')+'</NAME.LIST><PARENT>'+E(f.group)+'</PARENT>';
  if(k==='party')x+='<ISBILLWISEON>'+(f.billWise?'Yes':'No')+'</ISBILLWISEON>'+(f.billWise&&Number(f.creditDays)>0?'<BILLCREDITPERIOD>'+Number(f.creditDays)+' Days</BILLCREDITPERIOD>':'');
  if(k==='trade')x+='<AFFECTSSTOCK>'+(f.inventory?'Yes':'No')+'</AFFECTSSTOCK>';
  if(k==='tax'){x+='<TAXTYPE>'+E(f.dutyType==='GST'?'GST':'Others')+'</TAXTYPE>'+(f.dutyType==='GST'?'<GSTDUTYHEAD>'+E(f.taxHead)+'</GSTDUTYHEAD>':'')+(Number(f.taxPct)>0?'<RATEOFTAXCALCULATION>'+R(f.taxPct)+'</RATEOFTAXCALCULATION>':'');}
  if(k==='trade'||k==='expense'||k==='other'){x+='<GSTAPPLICABLE>'+E(f.gstApplicable)+'</GSTAPPLICABLE>';
    if(f.gstApplicable==='Applicable'){x+='<GSTTYPEOFSUPPLY>'+E(f.supply)+'</GSTTYPEOFSUPPLY>';
      if(f.gstDetails){const r=R(f.igstRate),half=Math.round(r/2*1000)/1000;
        x+='<GSTDETAILS.LIST><APPLICABLEFROM>20170701</APPLICABLEFROM>'+(f.hsn?'<HSNCODE>'+E(f.hsn)+'</HSNCODE>':'')+(f.hsnDesc?'<HSN>'+E(f.hsnDesc)+'</HSN>':'')+'<TAXABILITY>'+E(f.taxability)+'</TAXABILITY>'
          +(f.taxability==='Taxable'&&r?'<STATEWISEDETAILS.LIST><STATENAME>Any</STATENAME>'
            +'<RATEDETAILS.LIST><GSTRATEDUTYHEAD>Integrated Tax</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE>'+r+'</GSTRATE></RATEDETAILS.LIST>'
            +'<RATEDETAILS.LIST><GSTRATEDUTYHEAD>Central Tax</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE>'+half+'</GSTRATE></RATEDETAILS.LIST>'
            +'<RATEDETAILS.LIST><GSTRATEDUTYHEAD>State Tax</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE>'+half+'</GSTRATE></RATEDETAILS.LIST>'
            +'</STATEWISEDETAILS.LIST>':'')+'</GSTDETAILS.LIST>';}}}
  // Right side, as in Tally Prime: mailing, banking and tax registration details for any ledger.
  if(f.mailName||lines.length||f.state)x+='<MAILINGNAME.LIST><MAILINGNAME>'+E(f.mailName||f.name)+'</MAILINGNAME></MAILINGNAME.LIST>'+(lines.length?'<ADDRESS.LIST>'+lines.map(l=>'<ADDRESS>'+E(l)+'</ADDRESS>').join('')+'</ADDRESS.LIST>':'')
    +(f.state?'<LEDSTATENAME>'+E(f.state)+'</LEDSTATENAME>':'')+'<COUNTRYNAME>'+E(f.country||'India')+'</COUNTRYNAME>'+(f.pincode?'<PINCODE>'+E(f.pincode)+'</PINCODE>':'');
  if(f.pan)x+='<INCOMETAXNUMBER>'+E(f.pan)+'</INCOMETAXNUMBER>';
  if(k==='party')x+='<GSTREGISTRATIONTYPE>'+E(f.regType||'Unregistered')+'</GSTREGISTRATIONTYPE>'+(f.gstin&&f.regType!=='Unregistered'&&f.regType!=='Consumer'?'<PARTYGSTIN>'+E(f.gstin)+'</PARTYGSTIN>':'');
  if(k==='bank'&&f.accountNo)x+='<BANKDETAILS>'+E(f.accountNo)+'</BANKDETAILS><IFSCODE>'+E(f.ifsc)+'</IFSCODE><BANKINGCONFIGBANK>'+E(f.bankName)+'</BANKINGCONFIGBANK>';
  else if(f.bank&&f.accountNo)x+='<PAYMENTDETAILS.LIST><IFSCODE>'+E(f.ifsc)+'</IFSCODE><BANKNAME>'+E(f.bankName)+'</BANKNAME><ACCOUNTNUMBER>'+E(f.accountNo)+'</ACCOUNTNUMBER><PAYMENTFAVOURING>'+E(f.accountHolder||f.name)+'</PAYMENTFAVOURING><DEFAULTTRANSACTIONTYPE>NEFT</DEFAULTTRANSACTIONTYPE></PAYMENTDETAILS.LIST>';
  // Tally: a Dr opening balance is negative, Cr positive.
  if(ob)x+='<OPENINGBALANCE>'+(f.openDrCr==='Dr'?-ob:ob)+'</OPENINGBALANCE>';
  x+='</LEDGER>';
  return tallyEnvelope('All Masters','<TALLYMESSAGE xmlns:UDF="TallyUDF">'+(groupXml||[]).join('')+x+'</TALLYMESSAGE>');}
// ── Ledgers waiting for Tally ──
// A ledger made while Tally is closed (or the connector is off) is kept here with all its details and
// created in Tally by itself once Tally answers: on ⟳ Read ledgers, Send to Tally, Tally Export → Check,
// and every few minutes in the background while something is waiting.
const TL_QKEY='salonos_tally_ledger_queue';
function tlQueue(sid){try{const v=JSON.parse(cachedLocalGet(outletKey(TL_QKEY,sid))||'[]');return Array.isArray(v)?v:[];}catch(e){return[];}}
function tlQueueSave(sid,L){safeLocalSet(outletKey(TL_QKEY,sid),JSON.stringify(L||[]));try{window.dispatchEvent(new Event('tl-queue'));}catch(e){}}
function tlQueued(sid,name){const k=String(name||'').trim().toLowerCase();return k?tlQueue(sid).find(q=>String(q.name).trim().toLowerCase()===k)||null:null;}
function tlQueueAdd(sid,f,why){const name=String(f.name||'').trim().replace(/\s+/g,' ');if(!name)return;const u=typeof currentSessionUser==='function'?currentSessionUser():null;
  const L=tlQueue(sid).filter(q=>String(q.name).trim().toLowerCase()!==name.toLowerCase());
  L.push({name,group:f.group,f:{...f,name},at:new Date().toISOString(),by:(u&&(u.name||u.email))||'',why:why||''});tlQueueSave(sid,L);
  try{logAuditEvent(sid,{entity:'Tally ledger',entityId:name,action:'Saved — waiting for Tally',summary:name+' under '+f.group+(why?' ('+why+')':'')});}catch(e){}}
function tlQueueRemove(sid,name){const k=String(name||'').trim().toLowerCase();tlQueueSave(sid,tlQueue(sid).filter(q=>String(q.name).trim().toLowerCase()!==k));}
/* Is this failure "Tally / connector not there" (keep and retry) rather than Tally refusing the ledger? */
function tlOffline(e){const m=String((e&&e.message)||e||'');return !!(e&&(e.notRunning||e.offline))||/not answering|not running|failed to fetch|network|timed? ?out|abort|connect/i.test(m);}
let TL_FLUSHING=false;
// Sends the waiting ledgers of one outlet; c = a connector config already found to reach Tally.
async function tlQueueFlush(sid,c){const L=tlQueue(sid);if(!L.length||!c)return{done:0,left:0,errors:[]};
  let done=0;const errors=[];
  for(const q of L){try{ACC_GROUP_SID=sid;let gx=[];try{gx=typeof accTallyGroupXml==='function'?accTallyGroupXml([q.group]):[];}catch(e){}
      const res=parseTallyImportResult(await tallySend(c,tlLedgerXml(q.f||tlBlank({name:q.name,group:q.group}),gx)));
      const le=(res.lineErrors||[]).join('; ');
      if((res.errors||res.exceptions)&&!/already exists|duplicate/i.test(le))throw new Error('Tally refused it'+(le?': '+le:''));
      tlQueueRemove(sid,q.name);done++;
      try{logAuditEvent(sid,{entity:'Tally ledger',entityId:q.name,action:'Created in Tally',summary:q.name+' under '+q.group+' (saved '+new Date(q.at).toLocaleDateString('en-GB')+(q.by?' by '+q.by:'')+')'});}catch(e){}}
    catch(e){if(tlOffline(e))break;errors.push(q.name+': '+((e&&e.message)||e));
      tlQueueSave(sid,tlQueue(sid).map(x=>x.name===q.name?{...x,lastError:String((e&&e.message)||e),tried:new Date().toISOString()}:x));}}
  return{done,left:tlQueue(sid).length,errors};}
// Every outlet with waiting ledgers. Finds the connector itself unless c is given. Quiet: never throws.
async function tlQueueFlushAll(c,quiet){if(TL_FLUSHING)return{done:0};
  const S=(typeof SALONS!=='undefined'?SALONS:[]).filter(s=>s&&tlQueue(s.id).length);if(!S.length)return{done:0};
  TL_FLUSHING=true;let done=0;const errors=[];
  try{if(!c){let cf=loadTallyConnectorCfg();if(cf.disconnected)return{done:0};const fc=await tallyFindConnector(cf);if(!fc.status||!fc.status.tallyReachable)return{done:0};c={...cf,url:fc.url};}
    for(const s of S){const r=await tlQueueFlush(s.id,c);done+=r.done;errors.push(...r.errors);}
    if(done){try{for(const s of S)if(typeof blReadTallyLedgers==='function')await blReadTallyLedgers(s.id,{noFlush:true});}catch(e){}}
    if(done&&!quiet&&typeof window!=='undefined'&&window.__salonosToast)window.__salonosToast(done+' saved ledger'+(done===1?'':'s')+' created in Tally','success');}
  catch(e){}finally{TL_FLUSHING=false;}
  return{done,errors};}
/* Background: while ledgers are waiting, look for Tally every 3 minutes (only on a computer where the connector was set up). */
if(typeof window!=='undefined'&&!window.__tlQueueTimer)window.__tlQueueTimer=setInterval(()=>{try{const c=loadTallyConnectorCfg();if(c.disconnected||!c.url)return;
  if((typeof SALONS!=='undefined'?SALONS:[]).some(s=>s&&tlQueue(s.id).length))tlQueueFlushAll(null,true).then(r=>{if(r&&r.done)try{window.dispatchEvent(new Event('tl-queue'));}catch(e){}});}catch(e){}},180000);
function TallyLedgerCreateWindow({sid,prefill,onCreated,onClose}){
  const h=React.createElement;const [f,setF]=useState(()=>tlBlank(prefill));const [busy,setBusy]=useState(false);const [err,setErr]=useState('');
  const set=(k,v)=>setF(o=>({...o,[k]:v}));const kind=tlKind(f.group);const party=kind==='party';
  const setGroup=g=>setF(o=>{const k=tlKind(g);return{...o,group:g,inventory:k==='trade'?o.inventory||true:false,gstApplicable:k==='trade'?'Applicable':o.gstApplicable,supply:k==='trade'?'Goods':o.supply};});
  const ledgers=typeof blTallyLedgers==='function'?blTallyLedgers(sid):[];const soft=accSoftOf(sid);
  const tallyGroups=[...new Set(ledgers.map(l=>l.parent).filter(Boolean))].sort();const secs=accGroupSections(sid);const mine=accCustomGroups(sid).filter(g=>!g.soft||g.soft===soft);
  const all=[...tallyGroups,...[].concat(...secs.map(x=>x[1])),...mine.map(g=>g.name)];
  const create=async()=>{setErr('');const name=String(f.name||'').trim().replace(/\s+/g,' ');
    if(!name){setErr('Enter the ledger name.');return;}if(!f.group){setErr('Choose the group it is Under.');return;}
    if(ledgers.some(l=>String(l.name).trim().toLowerCase()===name.toLowerCase())){setErr('“'+name+'” already exists in Tally — close this and pick it from the list.');return;}
    if(party&&f.regType!=='Unregistered'&&f.regType!=='Consumer'&&!/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(f.gstin)){setErr('GSTIN/UIN does not look right (15 characters, e.g. 29ABCDE1234F1Z5) — or set Registration type to Unregistered.');return;}
    if(f.pan&&!/^[A-Z]{5}\d{4}[A-Z]$/.test(f.pan)){setErr('PAN/IT no. does not look right (e.g. ABCDE1234F).');return;}
    /* Tally not open / not connected here: keep the ledger in SalonOS and create it in Tally once connected. */
    const later=why=>{tlQueueAdd(sid,{...f,name},why);setBusy(false);onCreated&&onCreated(name,f.group,{queued:true,why});onClose&&onClose();};
    let c=loadTallyConnectorCfg();if(c.disconnected){later('Tally not connected on this computer');return;}
    setBusy(true);
    try{let fc;try{fc=await tallyFindConnector(c);}catch(e){later(e&&e.notRunning?'Tally Connector not running':'Tally not reachable');return;}
      if(fc.url!==String(c.url||'').replace(/\/+$/,'')){c={...c,url:fc.url};saveTallyConnectorCfg(c);}
      if(!fc.status.tallyReachable){later('Tally not open');return;}
      ACC_GROUP_SID=sid;let gx=[];try{gx=typeof accTallyGroupXml==='function'?accTallyGroupXml([f.group]):[];}catch(e){}
      const res=parseTallyImportResult(await tallySend(c,tlLedgerXml({...f,name},gx)));
      if(res.errors||res.exceptions)throw new Error('Tally refused it'+(res.lineErrors&&res.lineErrors.length?': '+res.lineErrors.join('; '):''));
      try{logAuditEvent(sid,{entity:'Tally ledger',entityId:name,action:'Created in Tally',summary:name+' under '+f.group});}catch(e){}
      tlQueueRemove(sid,name);
      if(typeof blReadTallyLedgers==='function')await blReadTallyLedgers(sid);
      setBusy(false);onCreated&&onCreated(name,f.group);onClose&&onClose();}
    catch(e){setBusy(false);if(tlOffline(e)){later('Tally stopped answering');return;}setErr('Could not create it in Tally: '+(e.message||e));}};
  const saveLater=()=>{const name=String(f.name||'').trim().replace(/\s+/g,' ');if(!name){setErr('Enter the ledger name.');return;}if(!f.group){setErr('Choose the group it is Under.');return;}
    if(ledgers.some(l=>String(l.name).trim().toLowerCase()===name.toLowerCase())){setErr('“'+name+'” already exists in Tally — close this and pick it from the list.');return;}
    tlQueueAdd(sid,{...f,name},'saved to send later');onCreated&&onCreated(name,f.group,{queued:true});onClose&&onClose();};
  const S={padding:'4px 8px',fontSize:13};
  const row=(label,ctl,key)=>h('div',{key,style:{display:'grid',gridTemplateColumns:'170px 1fr',alignItems:'center',gap:8,marginBottom:6}},h('span',{style:{fontSize:12.5,color:'var(--text2)'}},label),ctl);
  const inp=(k,extra)=>h('input',{className:'form-control',value:f[k]||'',onChange:e=>set(k,e.target.value),style:S,...(extra||{})});
  const up=(k,w)=>inp(k,{onChange:e=>set(k,e.target.value.toUpperCase().trim()),style:{...S,...(w?{width:w}:{})}});
  const yn=k=>h('select',{className:'form-control',value:f[k]?'Yes':'No',onChange:e=>set(k,e.target.value==='Yes'),style:{...S,width:90}},h('option',null,'Yes'),h('option',null,'No'));
  const sel=(k,opts,w)=>h('select',{className:'form-control',value:f[k]||'',onChange:e=>set(k,e.target.value),style:{...S,...(w?{width:w}:{})}},opts.map(o=>h('option',{key:o,value:o},o||'—')));
  const head=t=>h('div',{style:{fontSize:11.5,fontWeight:700,letterSpacing:'.04em',textTransform:'uppercase',color:'var(--accent)',borderBottom:'1px solid var(--border)',padding:'8px 0 4px',margin:'4px 0 8px'}},t);
  const gstBlock=()=>h(React.Fragment,null,
    head('Statutory details'),
    row('Is GST applicable',sel('gstApplicable',['Applicable','Not Applicable'],160)),
    f.gstApplicable==='Applicable'?h(React.Fragment,null,
      row('Set/Alter GST details',yn('gstDetails')),
      f.gstDetails?h('div',{style:{border:'1px dashed var(--border2)',borderRadius:8,padding:'8px 10px',margin:'2px 0 8px'}},
        row('HSN/SAC',inp('hsn',{style:{...S,width:140}})),
        row('Description',inp('hsnDesc')),
        row('Taxability',sel('taxability',['Taxable','Exempt','Nil Rated'],160)),
        f.taxability==='Taxable'?row('IGST rate',h('div',{style:{display:'flex',gap:6,alignItems:'center'}},
          h('select',{className:'form-control',value:f.igstRate,onChange:e=>set('igstRate',e.target.value),style:{...S,width:90}},['','0','0.25','3','5','12','18','28'].map(r=>h('option',{key:r,value:r},r===''?'—':r+'%'))),
          f.igstRate?h('span',{style:{fontSize:11.5,color:'var(--text3)'}},'CGST '+(Number(f.igstRate)/2)+'% + SGST/UTGST '+(Number(f.igstRate)/2)+'%'):null)):null):null,
      row('Type of supply',sel('supply',['Goods','Services','Capital Goods'],160))):null);
  const left=[
    row('Under',h('select',{className:'form-control',value:f.group,onChange:e=>setGroup(e.target.value),style:S},
      tallyGroups.length?h('optgroup',{label:'Groups in your Tally'},tallyGroups.map(g=>h('option',{key:g,value:g},g))):null,
      secs.map(([hd,gs])=>h('optgroup',{key:hd,label:hd},gs.filter(g=>!tallyGroups.includes(g)).map(g=>h('option',{key:g,value:g},g)))),
      mine.length?h('optgroup',{label:'Your own groups'},mine.filter(g=>!tallyGroups.includes(g.name)).map(g=>h('option',{key:g.name,value:g.name},g.name))):null,
      f.group&&!all.includes(f.group)?h('option',{value:f.group},f.group):null),'under'),
    party?h(React.Fragment,{key:'p'},row('Maintain balances bill-by-bill',yn('billWise')),
      f.billWise?row('Default credit period',h('div',{style:{display:'flex',gap:6,alignItems:'center'}},inp('creditDays',{type:'number',style:{...S,width:90}}),h('span',{style:{fontSize:12}},'Days'))):null):null,
    kind==='trade'?h(React.Fragment,{key:'t'},row('Inventory values are affected',yn('inventory')),gstBlock()):null,
    kind==='expense'||kind==='other'?h(React.Fragment,{key:'e'},gstBlock()):null,
    kind==='tax'?h(React.Fragment,{key:'x'},head('Statutory details'),row('Type of duty/tax',sel('dutyType',['GST','Others'],160)),
      f.dutyType==='GST'?row('Tax type',sel('taxHead',['Integrated Tax','Central Tax','State Tax','Cess'],180)):null,
      row('Percentage of calculation',h('div',{style:{display:'flex',gap:6,alignItems:'center'}},inp('taxPct',{type:'number',style:{...S,width:90}}),h('span',{style:{fontSize:12}},'%')))):null,
    kind==='bank'?h(React.Fragment,{key:'b'},head('Bank account details'),row('A/c holder’s name',inp('accountHolder')),row('A/c no.',inp('accountNo')),row('IFS code',up('ifsc',160)),row('Bank name',inp('bankName'))):null];
  const right=[head('Mailing details'),row('Name',inp('mailName'),'mn'),
    row('Address',h('textarea',{className:'form-control',rows:3,value:f.address,onChange:e=>set('address',e.target.value),style:S}),'ad'),
    row('State',sel('state',['',...TL_STATES]),'st'),row('Country',inp('country'),'co'),row('Pincode',inp('pincode',{style:{...S,width:120}}),'pc'),
    kind!=='bank'?h(React.Fragment,{key:'bk'},head('Banking details'),row('Provide bank details',yn('bank')),
      f.bank?h(React.Fragment,null,row('A/c holder’s name',inp('accountHolder')),row('A/c no.',inp('accountNo')),row('IFS code',up('ifsc',160)),row('Bank name',inp('bankName'))):null):null,
    head('Tax registration details'),row('PAN/IT no.',up('pan',160),'pan'),
    party?h(React.Fragment,{key:'g'},row('Registration type',sel('regType',['Regular','Composition','Consumer','Unregistered'],160)),
      f.regType!=='Unregistered'&&f.regType!=='Consumer'?row('GSTIN/UIN',up('gstin')):null):null];
  return h('div',{className:'modal-overlay',style:{zIndex:4500}},
    h('div',{className:'modal','data-tally-ledger-create':'1',style:{maxWidth:960,width:'96vw',maxHeight:'94vh',overflowY:'auto'}},
      h('div',{className:'modal-header'},h('div',{className:'modal-title'},'Ledger Creation',h('span',{style:{fontSize:12,fontWeight:400,color:'var(--text3)',marginLeft:10}},'as in Tally Prime')),h('button',{className:'btn btn-ghost btn-sm',disabled:busy,onClick:onClose},'✕')),
      row('Name',inp('name',{autoFocus:true,'data-tl':'name'})),
      row('(alias)',inp('alias')),
      h('div',{style:{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)',gap:24,marginTop:6}},
        h('div',{'data-tl-left':'1'},left),h('div',{'data-tl-right':'1',style:{borderLeft:'1px solid var(--border)',paddingLeft:18}},right)),
      h('div',{style:{display:'flex',gap:10,alignItems:'center',justifyContent:'flex-end',borderTop:'1px solid var(--border)',marginTop:10,paddingTop:10}},
        h('span',{style:{fontSize:12.5,color:'var(--text2)'}},'Opening Balance'),
        h('input',{type:'number',className:'form-control',value:f.openBal,onChange:e=>set('openBal',e.target.value),placeholder:'0.00',style:{...S,width:130,textAlign:'right'}}),
        sel('openDrCr',['Cr','Dr'],70)),
      err?h('div',{style:{color:'var(--red)',fontSize:12.5,marginTop:8}},err):null,
      h('div',{style:{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}},
        h('span',{style:{fontSize:11,color:'var(--text3)',marginRight:'auto',alignSelf:'center'}},'Created straight in Tally Prime through the SalonOS Tally Connector. If Tally is not open, it is saved in SalonOS and created in Tally once connected.'),
        h('button',{type:'button',className:'btn btn-ghost',disabled:busy,onClick:onClose},'Cancel'),
        h('button',{type:'button','data-tl':'later',className:'btn btn-ghost',disabled:busy,title:'Keep it in SalonOS now; it is created in Tally by itself when Tally is connected',onClick:saveLater},'💾 Save — send to Tally later'),
        h('button',{type:'button','data-tl':'create',className:'btn btn-primary'+(busy?' btn-loading':''),disabled:busy,onClick:create},'Accept — create in Tally'))));
}
// party: a vendor ledger (GSTIN, bill-wise on); otherwise a plain ledger (an expense ledger for bills).
function accVendorLedgerXml(name,group,gst,party){if(party===undefined)party=true;
  let grp=[];try{grp=typeof accTallyGroupXml==='function'?accTallyGroupXml([group]):[];}catch(e){}
  return tallyEnvelope('All Masters','<TALLYMESSAGE xmlns:UDF="TallyUDF">'+grp.join('')+'<LEDGER NAME="'+escapeTallyXml(name)+'" ACTION="Create"><PARENT>'+escapeTallyXml(group)+'</PARENT>'
    +(party?(gst?'<PARTYGSTIN>'+escapeTallyXml(gst)+'</PARTYGSTIN><GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>':'<GSTREGISTRATIONTYPE>Unregistered</GSTREGISTRATIONTYPE>')+'<ISBILLWISEON>Yes</ISBILLWISEON>':'')
    +'</LEDGER></TALLYMESSAGE>');}
// "Ledger as per Tally Prime": search Tally's ledgers, or create one in Tally (through the connector).
// value: the linked Tally name ('' = none) · onSet(name, group) · own: the name used when nothing is linked.
function AccTallyLedgerField({sid,value,onSet,own,defGroup,gst,party,label,hint,style,prefill}){
  const h=React.createElement;const soft=accSoftOf(sid);const [,bump]=useState(0);const [msg,setMsg]=useState(null);const [busy,setBusy]=useState('');
  const [nw,setNw]=useState(null);const [win,setWin]=useState(false);
  useEffect(()=>{const f=()=>bump(x=>x+1);window.addEventListener('tl-queue',f);return()=>window.removeEventListener('tl-queue',f);},[]);
  const sendNow=async()=>{setBusy('read');setMsg(null);const r=await tlQueueFlushAll(null,true);const left=tlQueue(sid).length;setBusy('');
    setMsg(r.done?{ok:true,t:'✓ '+r.done+' saved ledger'+(r.done===1?'':'s')+' created in Tally.'}:{ok:false,t:(r.errors&&r.errors.length?r.errors[0]:'Tally is not open or not connected yet')+' — still waiting'+(left?' ('+left+')':'')+'.'});bump(x=>x+1);};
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
    const qf=()=>{const g=String(gst||'').trim().toUpperCase();const b=tlBlank({...(prefill||{}),name,group,gst:party!==false?g:''});return party===false?{...b,billWise:false}:b;};
    const keep=t=>{tlQueueAdd(sid,qf(),'Tally not open');onSet(name,group);setNw(null);setMsg({ok:false,t});bump(x=>x+1);};
    let c=loadTallyConnectorCfg();if(c.disconnected){keep('Tally is not connected on this computer — “'+name+'” is saved in SalonOS and created in Tally by itself once Tally is connected.');return;}
    setBusy('create');
    try{const fc=await tallyFindConnector(c);if(fc.url!==String(c.url||'').replace(/\/+$/,'')){c={...c,url:fc.url};saveTallyConnectorCfg(c);}
      if(!fc.status.tallyReachable)throw new Error('Tally is not answering');
      ACC_GROUP_SID=sid;const res=parseTallyImportResult(await tallySend(c,accVendorLedgerXml(name,group,String(gst||'').trim().toUpperCase(),party!==false)));
      if(res.errors||res.exceptions)throw new Error('Tally refused it'+(res.lineErrors&&res.lineErrors.length?': '+res.lineErrors.join('; '):''));
      try{logAuditEvent(sid,{entity:'Tally ledger',entityId:name,action:'Created in Tally',summary:name+' under '+group+(own?' (for '+own+')':'')});}catch(e){}
      tlQueueRemove(sid,name);
      if(typeof blReadTallyLedgers==='function')await blReadTallyLedgers(sid);
      onSet(name,group);setNw(null);setMsg({ok:true,t:'✓ Ledger “'+name+'” created in Tally under '+group+'.'});bump(x=>x+1);}
    catch(e){if(tlOffline(e))keep('Tally is not open ('+(e.message||e)+') — “'+name+'” is saved in SalonOS and created in Tally by itself once Tally is connected.');
      else{setMsg({ok:false,t:'Could not create it in Tally: '+(e.message||e)});}}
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
          val?(hit?h('span',{style:{color:'var(--green)'}},'✓ In Tally · under '+(hit.parent||'—'))
              :tlQueued(sid,val)?h('span',{'data-tl-queued':'1',style:{color:'#b26a00'}},'⏳ Saved in SalonOS — created in Tally once Tally is connected',tlQueued(sid,val).lastError?' (last try: '+tlQueued(sid,val).lastError+')':'',' · ',h('a',{href:'#',onClick:e=>{e.preventDefault();if(!busy)sendNow();}},'Send now'))
              :h('span',{style:{color:'#b26a00'}},'“'+val+'” is not in Tally yet — created at the next Send to Tally / Tally Export'))
            :h('span',{style:{color:'var(--text3)'}},'Not linked — Tally uses '+(own?'“'+own+'”':'the name in SalonOS')+'.'),
          val?h('a',{href:'#',onClick:e=>{e.preventDefault();onSet('',null);}},'✕ unlink'):null,
          h('a',{href:'#','data-vt-new':'1',onClick:e=>{e.preventDefault();setMsg(null);setWin(true);}},'＋ New ledger in Tally'),
          h('a',{href:'#',onClick:e=>{e.preventDefault();if(!busy)read();}},busy==='read'?'Reading…':'⟳ Read ledgers from Tally')),
        hint?h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},hint):null),
    msg?h('div',{style:{fontSize:11,marginTop:4,color:msg.ok?'var(--green)':'#b26a00'}},msg.t):null,
    win?h(TallyLedgerCreateWindow,{sid,prefill:{...(prefill||{}),name:(val&&!hit?val:(own||'')),group:def,gst:party!==false?gst:''},onClose:()=>setWin(false),
      onCreated:(n,g,o)=>{onSet(n,g);setMsg(o&&o.queued?{ok:false,t:'💾 Ledger “'+n+'” saved in SalonOS'+(o.why?' ('+o.why+')':'')+' — it is created in Tally under '+g+' by itself once Tally is connected. Save the vendor as usual.'}:{ok:true,t:'✓ Ledger “'+n+'” created in Tally under '+g+'.'});bump(x=>x+1);}}):null);
}
function VendorTallyLedgerField({sid,form,setForm}){const soft=accSoftOf(sid);
  return React.createElement(AccTallyLedgerField,{sid,value:accVendorTallyName(sid,form),own:form.name||'',defGroup:form.ledgerGroup||accVendorDefault(sid),gst:form.gst,party:true,
    prefill:{address:form.address,state:form.state,pan:form.pan,terms:form.terms,accountNo:form.accountNo,ifsc:form.ifsc,accountHolder:form.accountHolder,bankName:form.bankName},
    onSet:(n,g)=>setForm(f=>({...f,tallyLedger:n,...(g?{ledgerGroup:g,ledgerSoftware:soft}:{})}))});}
// Bills: the expense ledger ("Rent") ↔ its Tally ledger, kept per outlet in map.categories[ledger]; saved with the bill (accFillGroup).
function accCatTallyName(sid,form,cat){if(form&&form.__tallyCat!==undefined)return form.__tallyCat||'';if(form&&form.tallyLedger)return form.tallyLedger;try{const m=loadTallyLedgerMap(sid)||{};return(cat&&m.categories&&m.categories[cat])||'';}catch(e){return'';}}
// P&L head (SalonOS ledger) of a bill, from its Tally ledger: the head that posts to it, the same name, what was
// worked out before (map.plHeads), the words in the name, then the Tally group it sits under; else Other.
const ACC_PL_WORDS=[[/staff\s*room|staff\s*accom|hostel|pg\b/i,'Staff Room Rent'],[/\bdg\b|generator|diesel/i,'DG Rent'],[/rent|lease/i,'Rent'],[/electric|power|bescom|discom/i,'Electricity Expenses'],
  [/water/i,'Water Expenses'],[/phone|mobile|internet|broadband|telecom|airtel|jio|wifi/i,'Telephone & Internet Expenses'],[/repair|maint|amc|service\s*charge/i,'Maintenance Expenses'],
  [/advert|market|promot|campaign|social\s*media|google\s*ads|meta\s*ads/i,'Marketing'],[/uniform/i,'Uniform Expenses'],[/dry\s*clean|laundr|linen/i,'Drycleaning Expenses'],
  [/professional|legal|audit|consult|\bca\b|chartered|advocate/i,'Professional Fee'],[/royalt|franchise/i,'Royalty'],[/housekeep|cleaning|sanit|toilet/i,'Housekeeping'],
  [/equip|machine|tool|appliance/i,'Equipment'],[/cosmetic|product|consumable|salon\s*material|purchase/i,'Purchase of Cosmetic'],[/utilit/i,'Utilities'],[/pest/i,'Pest Control'],
  [/gas|lpg/i,'Gas / LPG'],[/packag/i,'Packaging Material'],[/licen|permit|fees/i,'Licences & Fees'],[/food|raw\s*material|grocer|vegetable/i,'Food & Raw Material Purchase'],[/liquor|beer|wine/i,'Liquor Purchase']];
function accPlHeadFor(sid,tallyName,cats){const n=String(tallyName||'').trim();if(!n)return'';const k=n.toLowerCase();const C=(cats||[]).filter(Boolean);const has=c=>C.includes(c)?c:'';
  let m={};try{m=loadTallyLedgerMap(sid)||{};}catch(e){}const cm=m.categories||{};
  const byMap=C.find(c=>String(cm[c]||'').trim().toLowerCase()===k);if(byMap)return byMap;
  const same=C.find(c=>String(c).trim().toLowerCase()===k);if(same)return same;
  const mem=m.plHeads&&m.plHeads[k];if(mem&&has(mem))return mem;
  for(const[re,c]of ACC_PL_WORDS)if(re.test(n)&&has(c))return c;
  const L=typeof blTallyLedgers==='function'?blTallyLedgers(sid):[];const led=L.find(l=>String(l.name).trim().toLowerCase()===k);const par=String(led&&led.parent||'');
  if(/fixed\s*asset/i.test(par)&&has('Fixed Assets'))return'Fixed Assets';
  if(/purchase|direct\s*exp/i.test(par))return has('Purchase of Cosmetic')||has('Food & Raw Material Purchase')||has('Other');
  return has('Other')||C[C.length-1]||'';}
function accPlHeadRemember(sid,tallyName,cat){const k=String(tallyName||'').trim().toLowerCase();if(!k||!cat)return;try{const m=loadTallyLedgerMap(sid)||{};if(m.plHeads&&m.plHeads[k]===cat)return;m.plHeads={...(m.plHeads||{}),[k]:cat};saveTallyLedgerMap(m,sid);}catch(e){}}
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
  if(o.__tallyCat!==undefined){if(kind!=='vendor'){const c=category||o.category;const nm=String(o.__tallyCat||'').trim();let cur='';try{cur=String(((loadTallyLedgerMap(sid)||{}).categories||{})[c]||'').trim();}catch(e){}
    if(!nm){if(o.tallyLedger)delete o.tallyLedger;else accCatTallySave(sid,c,'');}
    else if(!cur||cur.toLowerCase()===nm.toLowerCase()){if(!cur)accCatTallySave(sid,c,nm);delete o.tallyLedger;}
    else o.tallyLedger=nm;} // this bill only: “c” bills keep posting to their usual Tally ledger
    delete o.__tallyCat;}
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
  // Books in Tally: one field — the Tally ledger. The SalonOS ledger (P&L head) follows it when the names match, else it is picked in the small line under it.
  if(!fixedCat&&accTallyOn(sid)&&typeof TallyLedgerCombo==='function'&&typeof AccTallyLedgerField==='function'){
    const tm=(()=>{try{return(loadTallyLedgerMap(sid)||{}).categories||{};}catch(e){return{};}})();
    const catFor=n=>accPlHeadFor(sid,n,cats);void tm;
    return h('div',{style:{gridColumn:'1 / -1'}},
      h(AccTallyLedgerField,{sid,value:cat?accCatTallyName(sid,form,cat):(form.__tallyCat||''),own:cat,defGroup:grp||(cat?accCatDefault(sid,cat):'Indirect Expenses'),party:false,
        hint:null,
        onSet:(n,g)=>{const c=n?catFor(n):'';if(c&&c!==cat&&onCategory)onCategory(c);if(n&&c)accPlHeadRemember(sid,n,c);setForm(f=>({...f,__tallyCat:n,...(g?{ledgerGroup:g,ledgerSoftware:soft}:c&&c!==cat?{ledgerGroup:accCatDefault(sid,c),ledgerSoftware:soft}:{}),__catAuto:false,__catAutoNote:''}));}}),
      h('div',{style:{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',fontSize:12,margin:'-4px 0 10px'}},
        h('span',{'data-bill-plhead':cat||'',style:{color:'var(--text3)'}},cat?['P&L: counted under ',h('b',{key:'b',style:{color:'var(--text2)'}},cat),' — follows the Tally ledger']:'Pick the Tally ledger — the P&L head follows it.'),
        form.__catAuto&&form.__catAutoNote?h('span',{style:{color:'var(--green)',fontWeight:600}},'✨ '+form.__catAutoNote):null));
  }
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
function AccTallyLedgerLine({sid,cat,own}){const nm=own||accCatTallyLedgerOf(sid,cat);if(!nm)return null;const h=React.createElement;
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
