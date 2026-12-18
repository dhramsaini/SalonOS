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
    h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:5}},d?'Vendors and bills will ask for a ledger group using '+(s==='Other'?'your software':s)+'’s names — e.g. vendors under “'+d.payable+'”, rent under “'+d.indirect+'”, cosmetics under “'+d.purchase+'”.'
      :'Not chosen — vendors and bills use Tally’s ledger groups (Sundry Creditors, Indirect Expenses, Purchase Accounts …).'));
}

// ── Vendor and bill forms: the ledger group ──
// kind 'vendor' (form.ledgerGroup on the vendor) or 'expense' (form.ledgerGroup on the bill, follows category).
function LedgerGroupField({sid,form,setForm,kind,category}){
  const h=React.createElement;const on=accActive(sid);const picked=useRef(false);const prevCat=useRef(category);const [typing,setTyping]=useState(false);const soft=accSoftOf(sid);
  const def=!on?'':kind==='vendor'?accVendorDefault(sid):(category?accCatDefault(sid,category):'');
  // Pre-fill: vendors when blank; bills follow the category until the user picks a group by hand.
  useEffect(()=>{if(!on||!def)return;const catChanged=prevCat.current!==category;prevCat.current=category;
    if(!form.ledgerGroup||(kind!=='vendor'&&catChanged&&!picked.current))setForm(f=>({...f,ledgerGroup:def,ledgerSoftware:soft}));},[on,def,category]);
  if(!on)return null;
  const list=accGroupList(sid,kind);const val=form.ledgerGroup||def||'';if(val&&!list.includes(val))list.push(val);
  const secs=accGroupSections(sid);const inSec=new Set([].concat(...secs.map(s=>s[1])));const extra=list.filter(g=>!inSec.has(g));
  const opt=g=>h('option',{key:g,value:g},g+(g===def?'  (usual)':''));
  const set=v=>{picked.current=true;setForm(f=>({...f,ledgerGroup:v,ledgerSoftware:soft}));};
  return h('div',{className:'form-group'},
    h('label',null,accFieldLabel(sid)),
    typing?h('div',{style:{display:'flex',gap:6}},h('input',{className:'form-control',autoFocus:true,placeholder:accChosen(sid)?'Group name exactly as in '+accSoftLabel(sid):'Group name exactly as in your books',value:form.ledgerGroup||'',onChange:e=>set(e.target.value)}),
        h('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:()=>setTyping(false)},'List'))
      :h('select',{className:'form-control',value:val,onChange:e=>{if(e.target.value==='__other__'){setTyping(true);set('');}else set(e.target.value);}},
        secs.map(([head,gs])=>h('optgroup',{key:head,label:head},gs.map(opt))),extra.length?h('optgroup',{label:'Your own groups'},extra.map(opt)):null,h('option',{value:'__other__'},'＋ Other group (type the name)…')),
    h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},kind==='vendor'?'The group this vendor’s ledger sits under in your books.':category?'Group for “'+category+'” expenses. Your choice is remembered for the next '+category+' bill.':'Choose the Category first.'));
}
// Before saving a vendor or a bill: fill the usual group if left blank, and clean helper fields.
function accFillGroup(sid,obj,kind,category){if(!obj)return obj;const o={...obj};
  if(accActive(sid)&&!String(o.ledgerGroup||'').trim())o.ledgerGroup=kind==='vendor'?accVendorDefault(sid):accCatDefault(sid,category||o.category);
  if(o.ledgerGroup)o.ledgerSoftware=accSoftOf(sid);return o;}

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
  const pick=val=>{if(onCategory)onCategory(val);setMove(false);setForm(f=>({...f,ledgerGroup:val?accCatDefault(sid,val):'',ledgerSoftware:soft}));};
  return h('div',{className:'form-group',style:{gridColumn:'1 / -1'}},
    h('label',null,accFieldLabel(sid)),
    fixedCat?h('input',{className:'form-control',disabled:true,style:{opacity:.75},value:grp+'  ›  '+fixedCat})
      :h('select',{className:'form-control',value:cat,onChange:e=>pick(e.target.value)},h('option',{value:''},'— Select ledger —'),
        groups.map(g=>h('optgroup',{key:g,label:g},by[g].map(c=>h('option',{key:c,value:c},c))))),
    cat?h('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:3}},'Booked to “'+cat+'” under ',h('b',null,grp),' · ',
      h('a',{href:'#',onClick:e=>{e.preventDefault();setMove(m=>!m);}},move?'close':'move to another group')):null,
    move&&cat?h('div',{style:{marginTop:6}},h(LedgerGroupField,{sid,form,setForm,kind:'expense',category:cat})):null);
}
