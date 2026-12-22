// ═══════════════════════════════════════════════════════════════════════════════════════════
// Financial Statements from ledgers — Trial Balance, Profit & Loss, Balance Sheet and Cash Flow.
//  Every SalonOS transaction is posted double-entry to the Tally ledger it is mapped to (the same
//  postings the Tally export sends: supplier bills and payments, bank lines, salary / incentive
//  journals), plus sales from Collection Reco / Daily Sales, Daily Sales & Exp cash expenses and
//  depreciation. Each ledger sits under its Tally group (Tally's own parent when the ledger list
//  was read from Tally), and the groups make the statements — Schedule III or Tally-style.
//  Step 1 is the mapping: every SalonOS ledger is mapped to a Tally ledger first; until then the
//  statements are marked Draft.
//  Kept per outlet: salonos_ledger_openings (opening balances as on the books' start date) and
//  salonos_ledger_stock (closing stock by date). Mapping lives in the Tally ledger map.
// ═══════════════════════════════════════════════════════════════════════════════════════════
const LB_DEFAULTS={
  lbSales:{sales:['Sales - Services','Sales Accounts','Sales (net of GST)'],cgst:['Output CGST','Duties & Taxes','GST on sales — CGST'],sgst:['Output SGST','Duties & Taxes','GST on sales — SGST']},
  lbDep:{exp:['Depreciation','Indirect Expenses','Depreciation for the month'],acc:['Accumulated Depreciation','Fixed Assets','Depreciation credited to assets']},
  lbMdr:{exp:['Card & UPI Charges (MDR)','Indirect Expenses','Card / UPI settlement charges (MDR)']},
  lbGst:{pay:['GST Payable','Duties & Taxes','GST payable after input set-off']},
  lbXfer:{stock:['Stock Transfer (Inter-outlet)','Purchase Accounts','Stock moved between outlets (at FIFO cost)']},
  lbClient:{dues:['Sundry Debtors - Clients','Sundry Debtors','Client dues (bills not yet paid)'],adv:['Advance from Clients','Current Liabilities','Booking advances held for clients (net of GST)']},
  lbAgg:{charges:['Aggregator Commission & Charges','Indirect Expenses','Swiggy / Zomato commission and charges'],tds:['TDS Receivable','Loans & Advances (Asset)','TDS deducted by aggregators'],bar:['Bar Sales','Sales Accounts','Bar sales'],svc:['Service Charge Collected','Direct Incomes','Service charge collected']},
};
// Sources that only the books post (not in the purchase / bank / payment / payroll vouchers) — also sent to Tally.
const LB_EXTRA_SRC=new Set(['Sales','Daily Sales & Exp','Depreciation','MDR','GST set-off','Aggregator','Bar & service charge','Stock transfer','Client dues & advances']);
const LB_R2=n=>Math.round((Number(n)||0)*100)/100;
function lbIsoAdd(iso,days){const d=new Date(iso+'T00:00:00');d.setDate(d.getDate()+days);return localIsoOf(d);}
function lbFyStartIso(iso){const d=new Date((iso||localTodayIso())+'T00:00:00');const y=d.getMonth()>=3?d.getFullYear():d.getFullYear()-1;return y+'-04-01';}
function lbMonthEnd(y,m){return localIsoOf(new Date(y,m+1,0));}
function lbLoad(k,sid,def){try{const v=JSON.parse(cachedLocalGet(outletKey(k,sid))||'null');return v==null?def:v;}catch(e){return def;}}
function lbOpenings(sid){const v=lbLoad('salonos_ledger_openings',sid,null);return v&&typeof v==='object'&&Array.isArray(v.rows)?v:{asOf:'',rows:[]};}
function lbSaveOpenings(sid,v){safeLocalSet(outletKey('salonos_ledger_openings',sid),JSON.stringify(v));}
// Books settings of the outlet: noGst = not registered for GST (sales are taken in full, no output GST).
function lbSettings(sid){const v=lbLoad('salonos_ledger_settings',sid,{});return v&&typeof v==='object'?v:{};}
function lbSaveSettings(sid,p){safeLocalSet(outletKey('salonos_ledger_settings',sid),JSON.stringify({...lbSettings(sid),...p}));}
// Ledger names Tally uses for its own profit carried forward and for stock in a Trial Balance.
const LB_PL_NAME=/^profit\s*(&|and)\s*loss(\s*a\/?c\.?|\s*account)?$/i;
const LB_STOCK_NAME=/^(opening|closing)\s+stock$|^stock[- ]in[- ]hand$|^inventor(y|ies)$/i;
// Cash in hand is one ledger: Cash Deposit / Cash Withdrawal bank lines follow the cash ledger unless set on their own.
function lbCashUnify(m){m=m||{};const n={...(m.natures||{})};let c=String(m.cashLedger||'').trim();
  if(!c){const d=n['Cash Deposit']||n['Cash Withdrawal'];if(d)c=d;}if(c)['Cash Deposit','Cash Withdrawal'].forEach(k=>{if(!n[k])n[k]=c;});return c?{...m,natures:n,cashLedger:c}:m;}
if(typeof loadTallyLedgerMap==='function'){const _lbMap=loadTallyLedgerMap;loadTallyLedgerMap=function(){return lbCashUnify(_lbMap.apply(this,arguments)||{});};}
function lbStock(sid){const v=lbLoad('salonos_ledger_stock',sid,{});return v&&typeof v==='object'?v:{};}
function lbSaveStock(sid,v){safeLocalSet(outletKey('salonos_ledger_stock',sid),JSON.stringify(v));}
// Books start: the opening balances' date, else 1 April of the financial year of the date asked for.
function lbStartIso(sid,forIso){const o=lbOpenings(sid);return o.asOf||lbFyStartIso(forIso);}

// ── Groups: Tally group → where it goes in the statements ──
const LB_PRIMARY={
  'Capital Account':['bs','L','capital'],'Reserves & Surplus':['bs','L','reserves'],
  'Loans (Liability)':['bs','L','ltBorrow'],'Secured Loans':['bs','L','ltBorrow'],'Unsecured Loans':['bs','L','ltBorrow'],'Bank OD A/c':['bs','L','stBorrow'],'Bank OCC A/c':['bs','L','stBorrow'],
  'Sundry Creditors':['bs','L','payables'],'Current Liabilities':['bs','L','otherCL'],'Duties & Taxes':['bs','L','taxes'],'Provisions':['bs','L','provisions'],'Suspense A/c':['bs','L','suspense'],'Branch / Divisions':['bs','L','otherCL'],
  'Fixed Assets':['bs','A','ppe'],'Investments':['bs','A','invest'],'Deposits (Asset)':['bs','A','ltAdv'],'Loans & Advances (Asset)':['bs','A','stAdv'],'Stock-in-Hand':['bs','A','stock'],
  'Sundry Debtors':['bs','A','receivables'],'Cash-in-Hand':['bs','A','cash'],'Bank Accounts':['bs','A','cash'],'Current Assets':['bs','A','otherCA'],'Misc. Expenses (ASSET)':['bs','A','otherCA'],
  'Sales Accounts':['pl','I','sales'],'Direct Incomes':['pl','I','directInc'],'Indirect Incomes':['pl','I','otherInc'],
  'Purchase Accounts':['pl','E','purchase'],'Direct Expenses':['pl','E','directExp'],'Indirect Expenses':['pl','E','indirectExp'],
};
// Where a Tally group of your own counts, chosen on the mapping step (group → primary group).
function lbGroupNat(sid){const v=lbLoad('salonos_ledger_group_nature',sid,{});return v&&typeof v==='object'?v:{};}
function lbSetGroupNat(sid,group,prim){const v=lbGroupNat(sid);if(prim)v[group]=prim;else delete v[group];safeLocalSet(outletKey('salonos_ledger_group_nature',sid),JSON.stringify(v));}
// A group Tally knows by another name (Busy / Zoho … or a sub-group of your own): by its words. '' when not recognised.
function lbGroupKnown(group,sid){
  const g=String(group||'').trim();if(!g)return'';if(LB_PRIMARY[g])return g;
  const nat=lbGroupNat(sid);const nk=Object.keys(nat).find(k=>k.toLowerCase()===g.toLowerCase());if(nk&&LB_PRIMARY[nat[nk]])return nat[nk];
  try{const c=(typeof accCustomGroups==='function'?accCustomGroups(sid):[]).find(x=>x&&String(x.name).toLowerCase()===g.toLowerCase());if(c&&c.parent&&c.parent!==g){const p=lbGroupKnown(c.parent,sid);if(p)return p;}}catch(e){}
  const t=g.toLowerCase();
  const W=[[/suspense/,'Suspense A/c'],[/capital|equity|drawing|owner/,'Capital Account'],[/reserve|surplus|retained/,'Reserves & Surplus'],[/\bod\b|overdraft|occ|cash credit/,'Bank OD A/c'],
    [/secured/,'Secured Loans'],[/loan.*liab|borrow|unsecured/,'Unsecured Loans'],[/creditor|payable|a\/p/,'Sundry Creditors'],[/dut|tax|gst|tds|output/,'Duties & Taxes'],[/provision/,'Provisions'],
    [/current liab|other liab|liabilit/,'Current Liabilities'],[/fixed asset|plant|equipment|furniture|intangible/,'Fixed Assets'],[/investment/,'Investments'],[/deposit/,'Deposits (Asset)'],
    [/advance|prepay|loans? ?(&|and)? ?adv/,'Loans & Advances (Asset)'],[/stock|inventor/,'Stock-in-Hand'],[/debtor|receivable|a\/r/,'Sundry Debtors'],[/cash/,'Cash-in-Hand'],[/bank/,'Bank Accounts'],
    [/asset/,'Current Assets'],[/sale|revenue/,'Sales Accounts'],[/direct inc/,'Direct Incomes'],[/income/,'Indirect Incomes'],[/purchase|cost of (goods|sales)/,'Purchase Accounts'],
    [/direct exp/,'Direct Expenses'],[/expense|overhead|cost|rent|utilit|electric|power|repair|mainten|salar|wage|admin|office|travel|conveyance|marketing|advert|promotion|professional|legal|commission|freight|insurance|printing|stationer|telephone|internet|fees|charges|royalty|welfare/,'Indirect Expenses']];
  const w=W.find(([re])=>re.test(t));return w?w[1]:'';
}
function lbPrimaryOf(group,sid){return lbGroupKnown(group,sid)||'Suspense A/c';}
// Expenses split for Schedule III by the ledger's own name.
function lbExpHead(primary,ledger){
  if(primary==='Purchase Accounts')return'purchase';
  const n=String(ledger||'').toLowerCase();
  if(/depreciat|amorti/.test(n))return'dep';
  if(/interest|finance charge|loan processing/.test(n))return'finance';
  if(/salar|wage|bonus|incentive|commission to staff|staff|employee|\bpf\b|provident|esic|gratuity|welfare|overtime|over time/.test(n))return'employee';
  return'other';
}
const LB_SCH_PL=[['sales','Revenue from operations'],['otherInc','Other income']];
const LB_SCH_EXP=[['purchase','Purchases of stock-in-trade'],['stockChange','Changes in inventories of stock-in-trade'],['employee','Employee benefits expense'],['finance','Finance costs'],['dep','Depreciation and amortisation expense'],['other','Other expenses']];
const LB_SCH_BS={
  L:[['Shareholders’ / Owner’s funds',[['capital','Capital'],['reserves','Reserves and surplus']]],
     ['Non-current liabilities',[['ltBorrow','Long-term borrowings']]],
     ['Current liabilities',[['stBorrow','Short-term borrowings'],['payables','Trade payables'],['otherCL','Other current liabilities'],['taxes','Duties and taxes payable'],['provisions','Short-term provisions'],['suspense','Suspense account']]]],
  A:[['Non-current assets',[['ppe','Property, plant and equipment'],['invest','Non-current investments'],['ltAdv','Long-term loans, advances and deposits']]],
     ['Current assets',[['stock','Inventories'],['receivables','Trade receivables'],['cash','Cash and cash equivalents'],['stAdv','Short-term loans and advances'],['otherCA','Other current assets']]]],
};
const LB_TALLY_BS_ORDER={L:['Capital Account','Reserves & Surplus','Loans (Liability)','Secured Loans','Unsecured Loans','Bank OD A/c','Bank OCC A/c','Current Liabilities','Sundry Creditors','Duties & Taxes','Provisions','Branch / Divisions','Suspense A/c'],
  A:['Fixed Assets','Investments','Deposits (Asset)','Loans & Advances (Asset)','Current Assets','Stock-in-Hand','Sundry Debtors','Cash-in-Hand','Bank Accounts','Misc. Expenses (ASSET)']};

// ── Posting: every SalonOS source → entries {iso,src,type,ref,narr,lines:[[ledger,+Dr/−Cr]]} and the
// slots (SalonOS item → Tally ledger) the mapping step lists. ──
function lbSlotLedger(map,kind,key,def){
  if(kind==='top')return(map&&map[key])||def;
  if(kind==='bankAcct')return(map&&map.bankLedgers&&map.bankLedgers[key])||def;
  return(map&&map[kind]&&map[kind][key])||def;
}
function lbSlotExplicit(map,kind,key){if(kind==='top')return!!(map&&map[key]);if(kind==='bankAcct')return!!(map&&map.bankLedgers&&map.bankLedgers[key]);return!!(map&&map[kind]&&map[kind][key]);}
function lbSetSlot(sid,slot,val){
  const m={...(loadTallyLedgerMap(sid)||{})};const v=String(val||'').trim();
  const CN=['Cash Deposit','Cash Withdrawal'];const isCash=(slot.kind==='top'&&slot.key==='cashLedger')||(slot.kind==='natures'&&CN.includes(slot.key));
  if(isCash&&v){const old=String(m.cashLedger||'').trim();const n={...(m.natures||{})};CN.forEach(k=>{if(!n[k]||n[k]===old)n[k]=v;});m.natures=n;m.cashLedger=v;}
  if(slot.kind==='top')m[slot.key]=v;
  else if(slot.kind==='bankAcct')m.bankLedgers={...(m.bankLedgers||{}),[slot.key]:v};
  else m[slot.kind]={...(m[slot.kind]||{}),[slot.key]:v};
  saveTallyLedgerMap(m,sid);
}
const LB_KIND_LABEL={vendors:'Supplier',categories:'Expense / purchase head',natures:'Bank transaction type',payroll:'Salary & incentive',lbSales:'Sales',lbDse:'Daily Sales & Exp row',lbDep:'Depreciation',lbMdr:'Card / UPI charges',lbGst:'GST set-off',lbAgg:'Restaurant income',lbXfer:'Stock moved between outlets',lbClient:'Client dues & advances',top:'Cash / TDS / bank',bankAcct:'Bank account'};
function lbPostings(sid,startIso,toIso){
  const map=loadTallyLedgerMap(sid)||{};const vendors=loadVendors(sid)||[];
  const invoices=(loadVendorInvoices(sid)||[]).filter(i=>i&&i.docNature!=='Performa Invoice');
  const bankRows=(loadBankStatementRows(sid)||[]).filter(r=>r&&(Number(r.debit)||Number(r.credit)));
  const salon=typeof getSalonRecordById==='function'?getSalonRecordById(sid):outletSettings(sid);
  // GST input blocked or allowed by each bill's own date (and each month's, for the set-off)
  const gstFn=typeof tallyGstBlockedFn==='function'?tallyGstBlockedFn(salon):()=>false;const gstMonthBlocked=me=>typeof gstInputAllowedAsOf==='function'?!gstInputAllowedAsOf(salon,me):false;
  const GL=k=>typeof tallyGstLedger==='function'?tallyGstLedger(map,k):({igst:'IGST Input',cgst:'CGST Input',sgst:'SGST Input',roundOff:'Round Off'})[k];
  const slots=new Map();const hint={};let suspenseLines=0;
  const slot=(kind,key,label,def,group)=>{const id=kind+'|'+key;const ledger=lbSlotLedger(map,kind,key,def);
    if(!slots.has(id))slots.set(id,{id,kind,key,label,def,group,ledger,explicit:lbSlotExplicit(map,kind,key),uses:0});slots.get(id).uses++;
    if(group&&!hint[ledger])hint[ledger]=group;return ledger;};
  const vName=id=>{const v=vendors.find(x=>String(x.id)===String(id));return slot('vendors',String(id),v?v.name:String(id),v?v.name:String(id),'Sundry Creditors');};
  const cName=cat=>slot('categories',cat,cat,cat,typeof tallyGroupForCategory==='function'?tallyGroupForCategory(cat):'Indirect Expenses');
  const inRange=iso=>iso&&iso>=startIso&&iso<=toIso;
  const out=[];const add=(src,list)=>(list||[]).forEach(e=>{if(inRange(e.iso))out.push({...e,src});});
  // Supplier bills (a bill's own Tally ledger wins over its head's).
  const inv=invoices.filter(i=>inRange(tallyIsoOf(i.bookingDate||i.invoiceDate)));
  inv.forEach(i=>{if(i.tallyLedger&&!hint[i.tallyLedger])hint[i.tallyLedger]=typeof tallyGroupForCategory==='function'?tallyGroupForCategory(i.category):'Indirect Expenses';});
  if(inv.some(i=>!gstFn(i))){['igst','cgst','sgst'].forEach(k=>{hint[GL(k)]=hint[GL(k)]||'Duties & Taxes';});hint[GL('roundOff')]=hint[GL('roundOff')]||'Indirect Expenses';}
  // a bill whose parts don't add up to its total is left out (as Tally would reject it) and counted for a note
  const badBills=typeof tallyPurchaseErr==='function'?inv.filter(i=>tallyPurchaseErr(i,gstFn(i),map)).length:0;
  add('Supplier bill',tallyVoucherEntries({invoices:inv,vendors,vName,cName,gstBlocked:gstFn,map}));
  // Bank lines: which ledger each goes to (the same rule as the Tally bank vouchers).
  const br=bankRows.filter(r=>inRange(tallyIsoOf(r.transactionDate)));
  br.forEach(r=>{
    const acct=r.acct&&r.acct!=='primary'?r.acct:'';
    if(acct)slot('bankAcct',acct,typeof mbFind==='function'&&mbFind(sid,acct)?mbLabel(mbFind(sid,acct)):'Bank account '+acct,lbSlotLedger(map,'top','bankLedger','Bank'),'Bank Accounts');
    else slot('top','bankLedger','Bank (primary account)','Bank','Bank Accounts');
    const parts=tallyBankSplitParts(r,vendors,vName,map);const cps=parts||[tallyBankCounterparty(r,vendors,vName,map)];
    cps.forEach(cp=>{if(cp.kind==='nature'){if(r.tallyLedger&&cp.ledger===String(r.tallyLedger).trim()){hint[cp.ledger]=hint[cp.ledger]||cp.parent;}else slot('natures',cp.nature,cp.nature,(TALLY_NATURE_LEDGERS[cp.nature]||[cp.ledger])[0],cp.parent);}
      else if(cp.kind==='employee')hint[cp.ledger]=hint[cp.ledger]||cp.parent;
      else if(cp.kind==='suspense'){hint[cp.ledger]='Suspense A/c';suspenseLines++;}});
  });
  add('Bank',tallyVoucherEntries({bankRows:br,vendors,vName,cName,map:{...map,bankLedger:lbSlotLedger(map,'top','bankLedger','Bank')}}));
  // Supplier payments in cash, by TDS, or from a bank not on the statement.
  const pays=vendorPaymentTallyItems(loadVendorInvoices(sid)||[],loadBankStatementRows(sid)||[],vendors).filter(g=>inRange(g.date));
  pays.forEach(g=>{vName(g.vendorId);if(g.kind==='cash')slot('top','cashLedger','Cash in hand','Cash','Cash-in-Hand');else if(g.kind==='tds')slot('top','tdsLedger','TDS deducted from suppliers','TDS Payable','Duties & Taxes');else slot('top','bankLedger','Bank (primary account)','Bank','Bank Accounts');});
  add('Supplier payment',tallyVoucherEntries({payItems:pays,vendors,vName,cName,map:{...map,bankLedger:lbSlotLedger(map,'top','bankLedger','Bank')}}));
  // Salary and incentive journals.
  const payroll=typeof tallyPayrollEntries==='function'?tallyPayrollEntries(sid,startIso,toIso,map):[];
  const usedPay=new Set();payroll.forEach(e=>e.lines.forEach(l=>usedPay.add(l[0])));
  Object.keys(TALLY_PAYROLL_LEDGERS).forEach(k=>{const n=tallyPayrollLedger(map,k);if(usedPay.has(n))slot('payroll',k,TALLY_PAYROLL_LEDGERS[k][0],TALLY_PAYROLL_LEDGERS[k][0],TALLY_PAYROLL_LEDGERS[k][1]);});
  Object.values(map.employees||{}).forEach(n=>{n=String(n||'').trim();if(n&&usedPay.has(n))hint[n]=hint[n]||TALLY_EMP_GROUP;}); // employees' own ledgers
  add('Salary / incentive',payroll);
  // Sales: day-wise from the P&L's revenue source (Collection Reco or Daily Sales & Exp), GST backed out.
  // Same GST rule as the P&L, MTD and GST working: 5% backed out of every sale.
  const o=outletSettings(sid)||{};const gstOn=!lbSettings(sid).noGst;const rest=typeof isRestaurantOutlet==='function'&&isRestaurantOutlet(sid);
  const saleDay={};const outGst={};
  const saleLines=(cash,card,upi)=>{const total=LB_R2(cash+card+upi);if(!total)return null;const taxable=gstOn?LB_R2(total/1.05):total;const g=LB_R2(total-taxable);const c=LB_R2(g/2);
    const L=[];if(cash)L.push([slot('top','cashLedger','Cash in hand','Cash','Cash-in-Hand'),LB_R2(cash)]);
    if(card)L.push([slot('natures','Card Settlement','Card Settlement',TALLY_NATURE_LEDGERS['Card Settlement'][0],'Current Assets'),LB_R2(card)]);
    if(upi)L.push([slot('natures','UPI Settlement','UPI Settlement',TALLY_NATURE_LEDGERS['UPI Settlement'][0],'Current Assets'),LB_R2(upi)]);
    L.push([slot('lbSales','sales',LB_DEFAULTS.lbSales.sales[2],LB_DEFAULTS.lbSales.sales[0],'Sales Accounts'),-taxable]);
    if(g){L.push([slot('lbSales','cgst',LB_DEFAULTS.lbSales.cgst[2],LB_DEFAULTS.lbSales.cgst[0],'Duties & Taxes'),-c]);L.push([slot('lbSales','sgst',LB_DEFAULTS.lbSales.sgst[2],LB_DEFAULTS.lbSales.sgst[0],'Duties & Taxes'),-LB_R2(g-c)]);}
    L.gstC=c;L.gstS=LB_R2(g-c);return L;};
  const pushSale=(iso,t,narr)=>{const L=saleLines(t.cash,t.card,t.upi);if(!L)return;saleDay[iso]={card:LB_R2(t.card),upi:LB_R2(t.upi)};const ym=iso.slice(0,7);const og=outGst[ym]=outGst[ym]||{c:0,s:0};og.c=LB_R2(og.c+(L.gstC||0));og.s=LB_R2(og.s+(L.gstS||0));
    out.push({iso,src:'Sales',key:'sale|'+iso,type:'Sales',ref:'',narr,lines:L});};
  for(let d=new Date(startIso.slice(0,4),Number(startIso.slice(5,7))-1,1);localIsoOf(d)<=toIso;d=new Date(d.getFullYear(),d.getMonth()+1,1)){
    const y=d.getFullYear(),m=d.getMonth();
    try{
      if(rest){
        // Counter sales from Daily Sales & Exp, day-wise and incl. GST (restaurantCounterSalesFor is already net of GST).
        let ds={};try{ds=JSON.parse(cachedLocalGet(outletKey('salonos_daily_sales_collection_data',sid))||'{}')||{};}catch(e){}const pre=y+'-'+String(m+1).padStart(2,'0')+'-';
        Object.keys(ds).filter(iso=>iso.startsWith(pre)&&inRange(iso)).sort().forEach(iso=>{const d=ds[iso]||{};pushSale(iso,{cash:Number(d[0])||0,card:Number(d[1])||0,upi:Number(d[2])||0},'Counter sales of '+iso.split('-').reverse().join('-'));});
        const me=lbMonthEnd(y,m);if(!inRange(me))continue;const ym=me.slice(0,7);
        // Swiggy / Zomato … : gross sales to the platform's receivable; its commission and TDS out of it (the bank payout clears the rest).
        if(typeof aggregatorMonthFor==='function')['Swiggy','Zomato','EazyDiner','Ownly','Eatby Minutes'].forEach(pf=>{const a=aggregatorMonthFor(sid,y,m,pf);if(!a||!a.gross)return;const nat=pf+' Settlement';
          const rec=slot('natures',nat,nat,(TALLY_NATURE_LEDGERS[nat]||[pf+' Receivable'])[0],'Current Assets');const L=[[rec,a.gross],[slot('lbSales','agg_'+pf,'Sales — '+pf,'Sales - '+pf,'Sales Accounts'),-a.gross]];
          if(a.charges)L.push([slot('lbAgg','charges',LB_DEFAULTS.lbAgg.charges[2],LB_DEFAULTS.lbAgg.charges[0],LB_DEFAULTS.lbAgg.charges[1]),a.charges],[rec,-a.charges]);
          if(a.tds)L.push([slot('lbAgg','tds',LB_DEFAULTS.lbAgg.tds[2],LB_DEFAULTS.lbAgg.tds[0],LB_DEFAULTS.lbAgg.tds[1]),a.tds],[rec,-a.tds]);
          out.push({iso:me,src:'Aggregator',key:'agg|'+ym+'|'+pf,type:'Journal',ref:'',narr:pf+' sales '+ym+(a.orders?' ('+a.orders+' orders)':''),lines:L});});
        const ro=o;const coll=slot('natures','Collection','Collection',TALLY_NATURE_LEDGERS['Collection'][0],'Current Assets');
        const bar=ro.servesLiquor&&typeof barSalesFor==='function'?LB_R2(barSalesFor(sid,y,m)):0,svc=ro.serviceChargeApplicable&&typeof serviceChargeCollectedFor==='function'?LB_R2(serviceChargeCollectedFor(sid,y,m)):0;
        if(bar||svc){const L=[[coll,LB_R2(bar+svc)]];if(bar)L.push([slot('lbAgg','bar',LB_DEFAULTS.lbAgg.bar[2],LB_DEFAULTS.lbAgg.bar[0],LB_DEFAULTS.lbAgg.bar[1]),-bar]);if(svc)L.push([slot('lbAgg','svc',LB_DEFAULTS.lbAgg.svc[2],LB_DEFAULTS.lbAgg.svc[0],LB_DEFAULTS.lbAgg.svc[1]),-svc]);
          out.push({iso:me,src:'Bar & service charge',key:'barsvc|'+ym,type:'Journal',ref:'',narr:'Bar sales and service charge '+ym,lines:L});}
        continue;}
      const src=typeof plRevenueSourceFor==='function'?plRevenueSourceFor(sid,y,m):'collection';
      const rows=src==='dse'?dseSalesRowsForMonth(sid,y,m):collectionRowsForMonth(sid,y,m);const by={};
      (rows||[]).forEach(r=>{const iso=toISO(r.invoiceDate);if(!inRange(iso))return;const t=by[iso]=by[iso]||{cash:0,card:0,upi:0};t.cash+=Number(r.cash)||0;t.card+=Number(r.card)||0;t.upi+=Number(r.upi)||0;});
      Object.keys(by).sort().forEach(iso=>pushSale(iso,by[iso],'Sales of '+iso.split('-').reverse().join('-')+(src==='dse'?' (Daily Sales & Exp)':' (Collection Reco)')));
    }catch(e){}
  }
  // Daily Sales & Exp: expenses paid in cash (paid by bank / UPI are on the bank statement; cash paid
  // against a supplier bill is that bill's payment).
  try{
    const data=loadDseDataFor(sid)||{};const emp=loadDseEmpDataFor(sid)||{};let linked={};try{linked=JSON.parse(cachedLocalGet(outletKey('salonos_daily_sales_invoicedata',sid))||'{}')||{};}catch(e){}
    const SKIP=new Set(['Tip To Employee','Penalties']);
    Object.keys(data).filter(inRange).sort().forEach(iso=>{(data[iso]||[]).forEach((v,ri)=>{const row=EXPENSE_ROWS[ri];if(!row||SKIP.has(row.name))return;const total=Number(v)||0;if(total<=0)return;
      const ents=(emp[iso]&&emp[iso][ri])||[];let cash=ents.length?ents.filter(e=>/cash/i.test(String(e.mode||'Cash'))).reduce((t,e)=>t+(Number(e.amount)||0),0):total;
      cash-=((linked[iso]&&linked[iso][ri])||[]).reduce((t,e)=>t+(Number(e&&e.amount)||0),0);cash=LB_R2(cash);if(cash<=0)return;
      let led;
      if(row.name==='Advance To Employees')led=slot('payroll','advances',TALLY_PAYROLL_LEDGERS.advances[0],TALLY_PAYROLL_LEDGERS.advances[0],TALLY_PAYROLL_LEDGERS.advances[1]);
      else if(row.name==='Previous Month Salary')led=slot('payroll','salaryPay',TALLY_PAYROLL_LEDGERS.salaryPay[0],TALLY_PAYROLL_LEDGERS.salaryPay[0],TALLY_PAYROLL_LEDGERS.salaryPay[1]);
      else if(row.name==='Previous Month Incentive')led=slot('payroll','incentivePay',TALLY_PAYROLL_LEDGERS.incentivePay[0],TALLY_PAYROLL_LEDGERS.incentivePay[0],TALLY_PAYROLL_LEDGERS.incentivePay[1]);
      else if(row.group==='M.Ship Pro. And Daily Incentive')led=slot('natures','Daily Incentive','Daily Incentive',TALLY_NATURE_LEDGERS['Daily Incentive'][0],'Indirect Expenses');
      else led=slot('lbDse',row.name,row.name,row.name,row.group==='Unregistered Purchase'?'Purchase Accounts':'Indirect Expenses');
      const cashL=slot('top','cashLedger','Cash in hand','Cash','Cash-in-Hand');
      out.push({iso,src:'Daily Sales & Exp',key:'dse|'+iso+'|'+row.name,type:'Payment',ref:'',narr:row.name+' paid in cash',lines:[[led,cash],[cashL,-cash]]});});});
  }catch(e){}
  // Depreciation, month by month (Fixed Assets register).
  try{if(typeof monthlyDepreciationFor==='function')for(let d=new Date(startIso.slice(0,4),Number(startIso.slice(5,7))-1,1);lbMonthEnd(d.getFullYear(),d.getMonth())<=toIso;d=new Date(d.getFullYear(),d.getMonth()+1,1)){
    const me=lbMonthEnd(d.getFullYear(),d.getMonth());if(!inRange(me))continue;const a=LB_R2(monthlyDepreciationFor(sid,d.getFullYear(),d.getMonth()));if(!a)continue;
    out.push({iso:me,src:'Depreciation',key:'dep|'+me.slice(0,7),type:'Journal',ref:'',narr:'Depreciation for '+me.slice(0,7),lines:[[slot('lbDep','exp',LB_DEFAULTS.lbDep.exp[2],LB_DEFAULTS.lbDep.exp[0],'Indirect Expenses'),a],[slot('lbDep','acc',LB_DEFAULTS.lbDep.acc[2],LB_DEFAULTS.lbDep.acc[0],'Fixed Assets'),-a]]});}}catch(e){}
  // Card / UPI charges (MDR): a sale day the bank has settled (Collection Reco → Date as per Cradlee) — what the bank kept, up to 5%.
  try{const S=typeof loadBankSettlementsByDate==='function'?loadBankSettlementsByDate(sid):{};
    Object.keys(saleDay).sort().forEach(iso=>{const st=S[iso.split('-').reverse().join('/')];if(!st)return;const d=saleDay[iso];const L=[];
      [['card','Card Settlement'],['upi','UPI Settlement']].forEach(([k,nat])=>{const got=LB_R2(st[k]),sale=d[k];const fee=LB_R2(sale-got);if(got>0&&fee>0&&fee<=sale*0.05)L.push([nat,fee]);});
      if(!L.length)return;const exp=slot('lbMdr','exp',LB_DEFAULTS.lbMdr.exp[2],LB_DEFAULTS.lbMdr.exp[0],LB_DEFAULTS.lbMdr.exp[1]);const tot=LB_R2(L.reduce((t,x)=>t+x[1],0));
      out.push({iso,src:'MDR',key:'mdr|'+iso,type:'Journal',ref:'',narr:'Card / UPI charges kept by the bank on sales of '+iso.split('-').reverse().join('-'),
        lines:[[exp,tot],...L.map(([nat,f])=>[slot('natures',nat,nat,TALLY_NATURE_LEDGERS[nat][0],'Current Assets'),-f])]});});}catch(e){}
  // Client dues and booking advances (outlets billing in SalonOS): sales come from money collected, so at each month end
  // the change in unpaid bills is added to sales (and owed by clients) and the change in advances held is taken out of
  // sales (and owed to clients). Only bills / advances from the books' start count — older ones stay as collected.
  try{const sn=(typeof SALONS!=='undefined'&&SALONS||[]).find(x=>String(x.id)===String(sid));
    if(!rest&&sn&&typeof billSoftOf==='function'&&billSoftOf(sn)===BILL_SOFT_SELF&&typeof fdBills==='function'){const bills=fdBills(sid).filter(b=>b&&b.status!=='Cancelled'&&b.date&&b.date>=startIso);const advs=typeof fdAdvances==='function'?fdAdvances(sid).filter(a=>a&&a.date>=startIso):[];
      const bDate={};fdBills(sid).forEach(b=>{if(b)bDate[b.id]=b.date;});
      const duesAt=d=>LB_R2(bills.reduce((t,b)=>{if(b.date>d||!(b.status==='Unpaid'||(b.receipts||[]).length||b.paymentMode==='Unpaid'))return t;const tot=typeof billCalc==='function'?billCalc(b).total:Number(b.total)||0;
        const due=tot-(Number(b.packagePaid)||0)-(Number(b.voucherPaid)||0)-(Number(b.advancePaid)||0)-(b.receipts||[]).filter(r=>String(r.date||b.date)<=d).reduce((u,r)=>u+(Number(r.amount)||0),0);return t+Math.max(0,due);},0));
      const gone=(o2,d)=>o2&&String(o2.date||o2.at||'').slice(0,10)<=d;
      const advAt=d=>LB_R2(advs.reduce((t,a)=>{if(a.date>d)return t;if(a.usedBill&&String(bDate[a.usedBill]||a.date)<=d)return t;if(gone(a.refunded,d)||gone(a.forfeited,d))return t;return t+(Number(a.amount)||0);},0));
      let pd=lbIsoAdd(startIso,-1),pDue=0,pAdv=0;
      for(let d=new Date(startIso.slice(0,4),Number(startIso.slice(5,7))-1,1);lbMonthEnd(d.getFullYear(),d.getMonth())<=toIso;d=new Date(d.getFullYear(),d.getMonth()+1,1)){const me=lbMonthEnd(d.getFullYear(),d.getMonth());if(me<startIso)continue;
        const du=duesAt(me),ad=advAt(me);const dD=LB_R2(du-pDue),dA=LB_R2(ad-pAdv);pDue=du;pAdv=ad;pd=me;if(!dD&&!dA)continue;const L=[];const salesL=slot('lbSales','sales',LB_DEFAULTS.lbSales.sales[2],LB_DEFAULTS.lbSales.sales[0],'Sales Accounts');
        if(dD){const tx=gstOn?LB_R2(dD/1.05):dD,g=LB_R2(dD-tx),c=LB_R2(g/2);L.push([slot('lbClient','dues',LB_DEFAULTS.lbClient.dues[2],LB_DEFAULTS.lbClient.dues[0],LB_DEFAULTS.lbClient.dues[1]),dD],[salesL,-tx]);
          if(g){L.push([slot('lbSales','cgst',LB_DEFAULTS.lbSales.cgst[2],LB_DEFAULTS.lbSales.cgst[0],'Duties & Taxes'),-c],[slot('lbSales','sgst',LB_DEFAULTS.lbSales.sgst[2],LB_DEFAULTS.lbSales.sgst[0],'Duties & Taxes'),-LB_R2(g-c)]);const og=outGst[me.slice(0,7)]=outGst[me.slice(0,7)]||{c:0,s:0};og.c=LB_R2(og.c+c);og.s=LB_R2(og.s+g-c);}}
        if(dA){const tx=gstOn?LB_R2(dA/1.05):dA;if(tx)L.push([salesL,tx],[slot('lbClient','adv',LB_DEFAULTS.lbClient.adv[2],LB_DEFAULTS.lbClient.adv[0],LB_DEFAULTS.lbClient.adv[1]),-tx]);}
        if(L.length)out.push({iso:me,src:'Client dues & advances',key:'client|'+me.slice(0,7),type:'Journal',ref:'',narr:'Month end '+me.slice(0,7)+': client dues '+(dD>=0?'up ':'down ')+Math.abs(Math.round(dD))+', advances held '+(dA>=0?'up ':'down ')+Math.abs(Math.round(dA)),lines:L});}}}catch(e){}
  // GST set-off at each month end: output GST less input GST into GST Payable (paid by the bank line of type GST).
  try{{const inG={};const bcg=tallyNatureLedgerName(map,'Bank Charges GST')||'GST Input - Bank Charges';
    out.forEach(e=>{if(e.src!=='Bank')return;e.lines.forEach(([n,a])=>{if(n===bcg&&Number(a)){const ym=String(e.iso).slice(0,7);const g=inG[ym]=inG[ym]||{c:0,s:0,i:0,b:0};g.b=LB_R2((g.b||0)+Number(a));}});});
    inv.forEach(i=>{const iso=tallyIsoOf(i.bookingDate||i.invoiceDate);if(!iso)return;if(gstFn(i))return;const g=inG[iso.slice(0,7)]=inG[iso.slice(0,7)]||{c:0,s:0,i:0,b:0};g.c+=Number(i.cgst)||0;g.s+=Number(i.sgst)||0;g.i+=Number(i.igst)||0;});
    [...new Set([...Object.keys(outGst),...Object.keys(inG)])].sort().forEach(ym=>{const me=lbMonthEnd(Number(ym.slice(0,4)),Number(ym.slice(5,7))-1);if(!inRange(me))return;
      const og=outGst[ym]||{c:0,s:0},ig=gstMonthBlocked(me)?{c:0,s:0,i:0,b:0}:(inG[ym]||{c:0,s:0,i:0});const L=[];
      if(og.c)L.push([slot('lbSales','cgst',LB_DEFAULTS.lbSales.cgst[2],LB_DEFAULTS.lbSales.cgst[0],'Duties & Taxes'),LB_R2(og.c)]);if(og.s)L.push([slot('lbSales','sgst',LB_DEFAULTS.lbSales.sgst[2],LB_DEFAULTS.lbSales.sgst[0],'Duties & Taxes'),LB_R2(og.s)]);
      if(ig.c)L.push([GL('cgst'),-LB_R2(ig.c)]);if(ig.s)L.push([GL('sgst'),-LB_R2(ig.s)]);if(ig.i)L.push([GL('igst'),-LB_R2(ig.i)]);if(ig.b)L.push([bcg,-LB_R2(ig.b)]);if(!L.length)return;
      const bal=LB_R2(L.reduce((t,x)=>t+x[1],0));if(bal)L.push([slot('lbGst','pay',LB_DEFAULTS.lbGst.pay[2],tallyNatureLedgerName(map,'GST')||LB_DEFAULTS.lbGst.pay[0],LB_DEFAULTS.lbGst.pay[1]),-bal]);
      ['cgst','sgst','igst'].forEach(k=>{hint[GL(k)]=hint[GL(k)]||'Duties & Taxes';});
      out.push({iso:me,src:'GST set-off',key:'gst|'+ym,type:'Journal',ref:'',narr:'GST set-off for '+ym+': output less input',lines:L});});}}catch(e){}
  // Stock moved to / from another outlet (Inventory → Transfer), at the sending outlet's FIFO cost: the sender's purchases
  // come down and the receiver's go up, through each other's inter-outlet account.
  try{(typeof loadInvLog==='function'?loadInvLog(sid):[]).forEach(x=>{if(!x||(x.type!=='transfer-out'&&x.type!=='transfer-in')||!inRange(x.date))return;const v=LB_R2((Number(x.qty)||0)*(Number(x.rate)||0));if(!v)return;
    const other=x.type==='transfer-out'?x.toSid:x.fromSid;const os=other!=null&&typeof getSalonRecordById==='function'?getSalonRecordById(other):null;const oName=os?String(os.name||'').split('—')[0].trim():'Other outlet';
    const br=slot('lbXfer','branch_'+(other!=null?other:'x'),'Account with '+oName,'Inter-outlet — '+oName,'Branch / Divisions');const st=slot('lbXfer','stock',LB_DEFAULTS.lbXfer.stock[2],LB_DEFAULTS.lbXfer.stock[0],LB_DEFAULTS.lbXfer.stock[1]);
    const out1=x.type==='transfer-out';out.push({iso:x.date,src:'Stock transfer',key:'xfer|'+(x.id||x.at),type:'Journal',ref:'',narr:(out1?'Stock sent to ':'Stock received from ')+oName+': '+x.qty+' × '+(x.name||'item'),lines:out1?[[br,v],[st,-v]]:[[st,v],[br,-v]]});});}catch(e){}
  out.sort((a,b)=>(a.iso||'').localeCompare(b.iso||''));
  return{entries:out,slots:[...slots.values()],hint,suspenseLines,badBills};
}
// The books' own entries (sales, Daily Sales & Exp cash, depreciation, MDR, GST set-off, restaurant income) as Tally
// vouchers for Tally Export — sent, marked and tracked like the Salary / Incentive journals (pushed.payroll).
function lbTallyJournals(sid,fromIso,toIso){
  try{const from=fromIso||'2000-01-01',to=toIso||localTodayIso();const P=lbPostings(sid,from,to);
    return P.entries.filter(e=>LB_EXTRA_SRC.has(e.src)&&e.key).map(e=>{const groups={};e.lines.forEach(([n])=>{if(P.hint[n])groups[n]=P.hint[n];});
      return{key:'lb|'+e.key,kind:'books',src:e.src,iso:e.iso,date:e.iso.split('-').reverse().join('-'),type:e.type,ref:'',refDate:'',narr:e.narr,lines:e.lines.map(l=>[l[0],LB_R2(l[1])]),ledgerGroups:groups};});}
  catch(e){return[];}
}
// Closing stock worked out by SalonOS: Inventory (salon) or the food / bar stock sheet (restaurant). null when not known.
function lbAutoStock(sid,iso){
  try{const y=Number(iso.slice(0,4)),m=Number(iso.slice(5,7))-1;const me=lbMonthEnd(y,m)===iso;
    if(typeof isRestaurantOutlet==='function'&&isRestaurantOutlet(sid)){if(!me||typeof stockConsumptionFor!=='function')return null;
      const f=stockConsumptionFor(sid,y,m,'food'),b=(outletSettings(sid)||{}).servesLiquor?stockConsumptionFor(sid,y,m,'bar'):null;
      if(!f.hasClosing&&!(b&&b.hasClosing))return null;return LB_R2((f.hasClosing?f.closing:0)+(b&&b.hasClosing?b.closing:0));}
    // at FIFO cost; inactive items that still hold stock count too
    const items=(typeof fdStock==='function'?fdStock(sid):[]).filter(Boolean);if(!items.length)return null;
    if(iso>=localTodayIso())return LB_R2(typeof fdStockValueNow==='function'?fdStockValueNow(sid):items.reduce((t,i)=>t+(Number(i.qty)||0)*(Number(i.rate)||0),0));
    if(typeof fdStockValueAsOf==='function'){const v=fdStockValueAsOf(sid,iso);return v==null?null:LB_R2(v);}
    if(me&&typeof fdStockStatement==='function')return LB_R2(fdStockStatement(sid,iso.slice(0,7)).reduce((t,x)=>t+(Number(x.closeV)||0),0));
    return null;}catch(e){return null;}
}
// Months in the period whose salary is not in the books yet (attendance not Month Final and the month not locked).
function lbSalaryPending(sid,fromIso,toIso){
  const out=[];try{if(!(typeof loadEmployees==='function'&&(loadEmployees(sid)||[]).length)||typeof salaryAttendanceReady!=='function')return out;
    for(let d=new Date(fromIso.slice(0,4),Number(fromIso.slice(5,7))-1,1);lbMonthEnd(d.getFullYear(),d.getMonth())<=toIso;d=new Date(d.getFullYear(),d.getMonth()+1,1)){
      if(!salaryAttendanceReady(sid,d.getFullYear(),d.getMonth()))out.push(d.toLocaleString('en-IN',{month:'short',year:'numeric'}));}}catch(e){}
  return out;
}
// Tally's ledger list (name → parent), lower-cased names.
function lbTallyIndex(sid){const m=new Map();try{(typeof blTallyLedgers==='function'?blTallyLedgers(sid):[]).forEach(l=>m.set(String(l.name).trim().toLowerCase(),l));}catch(e){}return m;}
// Mapping status of each slot: mapped when chosen in SalonOS or when the name is a ledger in Tally.
function lbMappingStatus(sid,slots){const T=lbTallyIndex(sid);
  return slots.map(s=>{const t=T.get(String(s.ledger).trim().toLowerCase());return{...s,inTally:t?true:(T.size?false:null),tallyGroup:t&&t.parent||'',mapped:!!t||(!T.size&&s.explicit)};})
    .sort((a,b)=>(a.mapped===b.mapped?0:a.mapped?1:-1)||String(a.kind).localeCompare(String(b.kind))||String(a.label).localeCompare(String(b.label)));}

// ── Books for a period: every ledger's opening, Dr, Cr and closing, by group ──
function lbBooks(sid,fromIso,toIso){
  const opn=lbOpenings(sid);
  // Books start: the opening balances' date, else 1 April of the year the period starts in (a period over two years is kept whole).
  const start=opn.asOf||lbFyStartIso(fromIso<=toIso?fromIso:toIso);const from=fromIso<start?start:fromIso;const cut=fromIso<start?start:'';
  const fyFrom=lbFyStartIso(from);
  const P=lbPostings(sid,start,toIso);const T=lbTallyIndex(sid);
  const L={};const led=n=>{const nm=String(n||'Suspense').trim();const k=nm.toLowerCase();return L[k]=L[k]||{name:nm,open0:0,before:0,beforeFy:0,dr:0,cr:0,entries:[]};};
  const rows0=opn.asOf===start?(opn.rows||[]):[];
  rows0.forEach(r=>{if(!r||!r.ledger)return;const x=led(r.ledger);x.open0+=Number(r.amt)||0;if(r.group)x.groupSet=r.group;});
  P.entries.forEach(e=>e.lines.forEach(([n,a])=>{const x=led(n);a=Number(a)||0;if(e.iso<from){x.before+=a;if(e.iso<fyFrom)x.beforeFy+=a;}else{if(a>0)x.dr+=a;else x.cr-=a;x.entries.push({iso:e.iso,src:e.src,type:e.type,ref:e.ref,narr:e.narr,amt:a});}}));
  const unknown={};const hintOf=n=>P.hint[n]||Object.keys(P.hint).filter(k=>k.toLowerCase()===n.toLowerCase()).map(k=>P.hint[k])[0];
  const list=Object.values(L).map(x=>{const t=T.get(x.name.toLowerCase());const group=(t&&t.parent)||x.groupSet||hintOf(x.name)||(LB_STOCK_NAME.test(x.name)?'Stock-in-Hand':'Suspense A/c');
    // Tally's own Profit & Loss A/c (profit of earlier years) belongs with reserves; a stock line of a Trial Balance with stock
    let primary=LB_PL_NAME.test(x.name)?'Reserves & Surplus':lbGroupKnown(group,sid);
    if(!primary&&LB_STOCK_NAME.test(x.name))primary='Stock-in-Hand';
    if(!primary){primary=lbGroupKnown(hintOf(x.name),sid)||'Suspense A/c';(unknown[group]=unknown[group]||{group,guess:primary,ledgers:[]}).ledgers.push(x.name);}const c=LB_PRIMARY[primary];
    // An income / expense ledger starts each financial year at nil in the Trial Balance; earlier years go to Profit & Loss A/c.
    const carry=c[0]==='pl'?LB_R2((start<fyFrom?x.open0:0)+x.beforeFy):0;
    const openAll=LB_R2(x.open0+x.before),opening=LB_R2(openAll-carry);
    return{...x,group,primary,side:c[0],cls:c[2],opening,carry,dr:LB_R2(x.dr),cr:LB_R2(x.cr),closing:LB_R2(opening+x.dr-x.cr),closingAll:LB_R2(openAll+x.dr-x.cr),inTally:!!t};})
    .sort((a,b)=>a.primary.localeCompare(b.primary)||a.name.localeCompare(b.name));
  // Stock: closing stock entered by date. Before the books start: the opening balances of stock ledgers, else stock worked out
  // by SalonOS (Inventory / stock sheet) for the day before the start.
  const st=lbStock(sid);const isStockRow=r=>LB_STOCK_NAME.test(String(r.ledger||''))||lbPrimaryOf(r.group||((T.get(String(r.ledger).toLowerCase())||{}).parent)||'',sid)==='Stock-in-Hand';
  const stockRows=rows0.filter(isStockRow);let stockOpen=LB_R2(stockRows.reduce((t,r)=>t+(Number(r.amt)||0),0)),stockOpenAuto=false;
  if(!stockRows.length){const pre=lbIsoAdd(start,-1);const typed=Object.prototype.hasOwnProperty.call(st,pre)?Number(st[pre])||0:null;const a=typed!=null?typed:lbAutoStock(sid,pre);if(a!=null&&a){stockOpen=LB_R2(a);stockOpenAuto=typed==null;}}
  // Stock on a date: typed for that date, else worked out by SalonOS (Inventory / stock sheet), else the last one typed.
  let stockAuto=false;
  const stockAt=(iso,mark)=>{if(iso<start)return LB_R2(stockOpen);if(Object.prototype.hasOwnProperty.call(st,iso))return LB_R2(Number(st[iso])||0);
    const a=lbAutoStock(sid,iso);if(a!=null){if(mark)stockAuto=true;return a;}const k=Object.keys(st).filter(d=>d>=start&&d<=iso).sort().pop();return LB_R2(k?Number(st[k])||0:stockOpen);};
  const openStock=from<=start?LB_R2(stockOpen):stockAt(lbIsoAdd(from,-1)),closeStock=stockAt(toIso,true);
  // P&L for the period.
  const pl=list.filter(x=>x.side==='pl'&&x.cls!=='stock');const mv=x=>LB_R2(x.dr-x.cr);
  const sum=f=>LB_R2(pl.filter(f).reduce((t,x)=>t+mv(x),0));
  const income=-sum(x=>LB_PRIMARY[x.primary][1]==='I'),expense=sum(x=>LB_PRIMARY[x.primary][1]==='E');
  const stockChange=LB_R2(openStock-closeStock);const profit=LB_R2(income-expense-stockChange);
  // Profit since the books start (for the Balance Sheet) and P&L ledgers' opening balances.
  const plSinceStart=LB_R2(-pl.reduce((t,x)=>t+(x.closingAll-x.open0),0)-(stockOpen-closeStock));
  const plOpening=LB_R2(-pl.reduce((t,x)=>t+x.open0,0));
  // Card / UPI sales the bank has not settled (more than the last 5 days' sales still sitting in the settlement ledgers).
  const setl=['Card Settlement','UPI Settlement'].map(k=>(P.slots.find(z=>z.id==='natures|'+k)||{}).ledger).filter(Boolean).map(n=>n.toLowerCase());
  const recentFrom=lbIsoAdd(toIso,-5);let unsettled=0;setl.forEach(n=>{const x=L[n];if(!x)return;const bal=LB_R2(x.open0+x.before+x.dr-x.cr);const recent=P.entries.filter(e=>e.src==='Sales'&&e.iso>recentFrom).reduce((t,e)=>t+e.lines.filter(l=>String(l[0]).toLowerCase()===n&&l[1]>0).reduce((u,l)=>u+l[1],0),0);unsettled+=Math.max(0,bal-recent);});
  return{start,from,to:toIso,cut,fyFrom,openingsMissing:!rows0.length,unknownGroups:Object.values(unknown),suspenseLines:P.suspenseLines||0,badBills:P.badBills||0,salaryPending:lbSalaryPending(sid,from,toIso),stockAuto,stockOpenAuto,ledgers:list,entries:P.entries,slots:P.slots,hint:P.hint,openStock,closeStock,stockOpen,income,expense,stockChange,profit,plSinceStart,plOpening,
    tbCarry:LB_R2(pl.reduce((t,x)=>t+x.carry,0)),unsettled:LB_R2(unsettled),noGst:!!lbSettings(sid).noGst,
    stockKeyed:Object.prototype.hasOwnProperty.call(st,toIso)};
}
// Schedule III Profit & Loss.
function lbPnlSchedule(B){
  const pl=B.ledgers.filter(x=>x.side==='pl');const mv=x=>LB_R2(x.dr-x.cr);
  const inc=k=>pl.filter(x=>x.cls===k||(k==='otherInc'&&x.cls==='directInc'));
  const exp=k=>pl.filter(x=>LB_PRIMARY[x.primary][1]==='E'&&lbExpHead(x.primary,x.name)===k);
  const lines=[];let ti=0,te=0;
  LB_SCH_PL.forEach(([k,label])=>{const L=inc(k);const a=-LB_R2(L.reduce((t,x)=>t+mv(x),0));ti+=a;lines.push({k,label,amt:a,ledgers:L.map(x=>({name:x.name,group:x.group,amt:-mv(x)}))});});
  const ex=[];LB_SCH_EXP.forEach(([k,label])=>{if(k==='stockChange'){ex.push({k,label,amt:B.stockChange,ledgers:[{name:'Opening stock',amt:B.openStock},{name:'Less: closing stock',amt:-B.closeStock}]});te+=B.stockChange;return;}
    const L=exp(k);const a=LB_R2(L.reduce((t,x)=>t+mv(x),0));te+=a;ex.push({k,label,amt:a,ledgers:L.map(x=>({name:x.name,group:x.group,amt:mv(x)}))});});
  return{income:lines,totalIncome:LB_R2(ti),expenses:ex,totalExpenses:LB_R2(te),pbt:LB_R2(ti-te)};
}
// Tally-style P&L: Trading account then Profit & Loss account, by group.
function lbPnlTally(B){
  const pl=B.ledgers.filter(x=>x.side==='pl');const mv=x=>LB_R2(x.dr-x.cr);
  const grp=(prims,sign)=>prims.map(p=>{const L=pl.filter(x=>x.primary===p);return{group:p,amt:LB_R2(sign*L.reduce((t,x)=>t+mv(x),0)),ledgers:L.map(x=>({name:x.name,group:x.group,amt:LB_R2(sign*mv(x))}))};}).filter(g=>g.ledgers.length);
  const tDr=[{group:'Opening Stock',amt:B.openStock,ledgers:[]},...grp(['Purchase Accounts','Direct Expenses'],1)];
  const tCr=[...grp(['Sales Accounts','Direct Incomes'],-1),{group:'Closing Stock',amt:B.closeStock,ledgers:[]}];
  const sDr=tDr.reduce((t,g)=>t+g.amt,0),sCr=tCr.reduce((t,g)=>t+g.amt,0);const gp=LB_R2(sCr-sDr);
  const iDr=grp(['Indirect Expenses'],1),iCr=grp(['Indirect Incomes'],-1);
  const np=LB_R2(gp+iCr.reduce((t,g)=>t+g.amt,0)-iDr.reduce((t,g)=>t+g.amt,0));
  return{tradingDr:tDr,tradingCr:tCr,grossProfit:gp,indirectDr:iDr,indirectCr:iCr,netProfit:np};
}
// Balance Sheet as on B.to: assets positive (Dr), liabilities positive (Cr).
function lbBalanceSheet(B,mode){
  const bs=B.ledgers.filter(x=>x.side==='bs'&&x.cls!=='stock').map(x=>mode!=='tally'&&x.primary==='Branch / Divisions'&&x.closing>0?{...x,cls:'otherCA',al:'A'}:{...x,al:LB_PRIMARY[x.primary][1]});
  const val=x=>x.al==='A'?x.closing:-x.closing;
  const pAndL=LB_R2(B.plOpening+B.plSinceStart);
  const diffRaw=LB_R2(B.ledgers.reduce((t,x)=>t+(x.cls==='stock'?0:x.closingAll),0)); // ≠0 when openings / postings don't balance
  const out={L:[],A:[],pAndL,diff:0};
  if(mode==='tally'){
    ['L','A'].forEach(s=>{const order=LB_TALLY_BS_ORDER[s];const prims=[...new Set(bs.filter(x=>x.al===s).map(x=>x.primary))].sort((a,b)=>order.indexOf(a)-order.indexOf(b));
      prims.forEach(p=>{const L=bs.filter(x=>x.primary===p);out[s].push({group:p,amt:LB_R2(L.reduce((t,x)=>t+val(x),0)),ledgers:L.map(x=>({name:x.name,group:x.group,amt:val(x)}))});});});
    out.L.push({group:'Profit & Loss A/c',amt:pAndL,ledgers:[{name:'Opening balance',amt:B.plOpening},{name:'Current period (since '+B.start.split('-').reverse().join('-')+')',amt:B.plSinceStart}]});
    const ci=out.A.findIndex(g=>g.group==='Sundry Debtors'||g.group==='Cash-in-Hand'||g.group==='Bank Accounts');out.A.splice(ci<0?out.A.length:ci,0,{group:'Closing Stock',amt:B.closeStock,ledgers:[]});
  }else{
    ['L','A'].forEach(s=>LB_SCH_BS[s].forEach(([sec,heads])=>{const rows=heads.map(([k,label])=>{const L=bs.filter(x=>x.cls===k);let amt=LB_R2(L.reduce((t,x)=>t+val(x),0));const ledgers=L.map(x=>({name:x.name,group:x.group,amt:val(x)}));
        if(k==='reserves'){amt=LB_R2(amt+pAndL);ledgers.push({name:'Surplus in Profit & Loss',amt:pAndL});}if(k==='stock'){amt=B.closeStock;}
        return{k,label,amt,ledgers};}).filter(r=>r.amt||r.ledgers.length||r.k==='capital'||r.k==='cash');out[s].push({section:sec,rows});}));
  }
  const sumSide=s=>LB_R2(mode==='tally'?out[s].reduce((t,g)=>t+g.amt,0):out[s].reduce((t,sec)=>t+sec.rows.reduce((u,r)=>u+r.amt,0),0));
  out.totalL=sumSide('L');out.totalA=sumSide('A');out.diff=LB_R2(out.totalA-out.totalL);out.diffRaw=diffRaw;
  return out;
}
// Cash Flow (indirect method, AS-3) and the Tally-style group-wise inflow / outflow.
function lbCashFlow(B){
  const bs=B.ledgers.filter(x=>x.side==='bs'&&x.cls!=='stock');const pl=B.ledgers.filter(x=>x.side==='pl');const mv=x=>LB_R2(x.dr-x.cr);
  const isCash=x=>x.cls==='cash'&&LB_PRIMARY[x.primary]&&(x.primary==='Cash-in-Hand'||x.primary==='Bank Accounts');
  const delta=x=>LB_R2(-(x.closing-x.opening)); // cash effect of a non-cash ledger
  const dep=LB_R2(pl.filter(x=>LB_PRIMARY[x.primary][1]==='E'&&lbExpHead(x.primary,x.name)==='dep').reduce((t,x)=>t+mv(x),0));
  const fin=LB_R2(pl.filter(x=>LB_PRIMARY[x.primary][1]==='E'&&lbExpHead(x.primary,x.name)==='finance').reduce((t,x)=>t+mv(x),0));
  const by=cls=>bs.filter(x=>!isCash(x)&&cls.includes(x.cls));
  const wc=[['Trade receivables',['receivables']],['Loans, advances and deposits',['stAdv','ltAdv']],['Other current assets',['otherCA']],['Trade payables',['payables']],['Other current liabilities and provisions',['otherCL','provisions']],['Duties and taxes',['taxes']],['Suspense account',['suspense']]]
    .map(([label,cls])=>{const L=by(cls);return{label,amt:LB_R2(L.reduce((t,x)=>t+delta(x),0)),ledgers:L.map(x=>({name:x.name,group:x.group,amt:delta(x)})).filter(l=>l.amt)};});
  wc.splice(1,0,{label:'Inventories',amt:LB_R2(B.openStock-B.closeStock),ledgers:[]});
  const opBefore=LB_R2(B.profit+dep+fin);const opCash=LB_R2(opBefore+wc.reduce((t,r)=>t+r.amt,0));
  const ppeL=by(['ppe']);const ppe=LB_R2(ppeL.reduce((t,x)=>t+delta(x),0)-dep);const invL=by(['invest']);const inv=LB_R2(invL.reduce((t,x)=>t+delta(x),0));
  const invRows=[{label:'Purchase / sale of property, plant and equipment',amt:ppe,ledgers:ppeL.map(x=>({name:x.name,group:x.group,amt:delta(x)}))},{label:'Investments',amt:inv,ledgers:invL.map(x=>({name:x.name,group:x.group,amt:delta(x)}))}];
  const capL=by(['capital','reserves']),bL=by(['ltBorrow','stBorrow']);
  // interest added to a loan (not paid in cash) shows in neither borrowings nor interest paid
  const nameOf={};B.ledgers.forEach(x=>{nameOf[x.name.toLowerCase()]=x;});const lk=n=>nameOf[String(n).trim().toLowerCase()];let accrued=0;
  B.entries.forEach(e=>{if(e.iso<B.from||e.iso>B.to)return;let fi=0,bo=0;e.lines.forEach(([n,a])=>{const x=lk(n);if(!x)return;if(x.side==='pl'&&LB_PRIMARY[x.primary][1]==='E'&&lbExpHead(x.primary,x.name)==='finance'&&a>0)fi+=a;if((x.cls==='ltBorrow'||x.cls==='stBorrow')&&a<0)bo-=a;});accrued+=Math.min(fi,bo);});accrued=LB_R2(accrued);
  const finRows=[{label:'Capital introduced less drawings',amt:LB_R2(capL.reduce((t,x)=>t+delta(x),0)),ledgers:capL.map(x=>({name:x.name,group:x.group,amt:delta(x)}))},
    {label:'Borrowings taken less repaid',amt:LB_R2(bL.reduce((t,x)=>t+delta(x),0)-accrued),ledgers:bL.map(x=>({name:x.name,group:x.group,amt:delta(x)})).concat(accrued?[{name:'Less: interest added to loans',amt:-accrued}]:[])},{label:'Interest paid',amt:-LB_R2(fin-accrued),ledgers:[]}];
  const A=opCash,Bv=LB_R2(invRows.reduce((t,r)=>t+r.amt,0)),C=LB_R2(finRows.reduce((t,r)=>t+r.amt,0));
  const cashL=bs.filter(isCash);const openCash=LB_R2(cashL.reduce((t,x)=>t+x.opening,0)),closeCash=LB_R2(cashL.reduce((t,x)=>t+x.closing,0));
  // Tally-style: inflow / outflow by group (every non-cash ledger's movement, P&L groups included).
  const groups={};const gAdd=(x,d)=>{if(!d)return;const g=groups[x.primary]=groups[x.primary]||{group:x.primary,amt:0,ledgers:[],by:{}};g.amt=LB_R2(g.amt+d);if(g.by[x.name]==null){g.by[x.name]=g.ledgers.length;g.ledgers.push({name:x.name,group:x.group,amt:0});}const l=g.ledgers[g.by[x.name]];l.amt=LB_R2(l.amt+d);};
  B.entries.forEach(e=>{if(e.iso<B.from||e.iso>B.to)return;let c=0;const oth=[];e.lines.forEach(([n,a])=>{const x=lk(n);a=Number(a)||0;if(x&&isCash(x))c+=a;else if(x)oth.push([x,a]);});c=LB_R2(c);if(!c)return;
    const side=oth.filter(([,a])=>c>0?a<0:a>0);const tot=side.reduce((t,[,a])=>t+Math.abs(a),0);if(!tot)return;side.forEach(([x,a])=>gAdd(x,LB_R2(c*Math.abs(a)/tot)));});
  const gl=Object.values(groups).map(g=>({group:g.group,amt:g.amt,ledgers:g.ledgers.filter(l=>l.amt)}));
  return{pbt:B.profit,dep,fin,opBefore,wc,A,invRows,Bv,finRows,C,net:LB_R2(A+Bv+C),openCash,closeCash,cashLedgers:cashL.map(x=>({name:x.name,group:x.group,open:x.opening,close:x.closing})),
    inflow:gl.filter(g=>g.amt>0).sort((a,b)=>b.amt-a.amt),outflow:gl.filter(g=>g.amt<0).map(g=>({...g,amt:-g.amt,ledgers:g.ledgers.map(l=>({...l,amt:-l.amt}))})).sort((a,b)=>b.amt-a.amt)};
}

// ── Screen ──
const LB_M=n=>{const v=Math.round(Number(n)||0);return(v<0?'(':'')+'₹'+Math.abs(v).toLocaleString('en-IN')+(v<0?')':'');};
const LB_D=iso=>iso?iso.split('-').reverse().join('-'):'';
function LbAmtRow({label,amt,ledgers,bold,indent,onLedger,top}){
  const h=React.createElement;const [open,setOpen]=useState(false);const can=ledgers&&ledgers.length>0;
  return h(React.Fragment,null,
    h('tr',{style:{fontWeight:bold?700:400,borderTop:top?'2px solid var(--border2)':undefined,cursor:can?'pointer':'default'},onClick:()=>can&&setOpen(!open)},
      h('td',{style:{paddingLeft:8+(indent||0)*16}},(can?(open?'▾ ':'▸ '):'')+label),h('td',{style:{textAlign:'right',whiteSpace:'nowrap'}},amt==null?'':LB_M(amt))),
    open&&ledgers.map((l,i)=>h('tr',{key:i,style:{fontSize:12,color:'var(--text2)'}},
      h('td',{style:{paddingLeft:24+(indent||0)*16}},onLedger&&l.group?h('a',{href:'#',onClick:e=>{e.preventDefault();e.stopPropagation();onLedger(l.name);}},l.name):l.name,l.group?h('span',{style:{color:'var(--text3)',marginLeft:6,fontSize:11}},l.group):null),
      h('td',{style:{textAlign:'right',whiteSpace:'nowrap'}},LB_M(l.amt)))));
}
const LB_TABLE={className:'data-table',style:{width:'100%',fontSize:13}};
function LbLedgerModal({B,name,onClose}){
  const h=React.createElement;const x=B.ledgers.find(l=>l.name===name);if(!x)return null;let run=x.opening;
  return h('div',{className:'modal-overlay',onClick:onClose},h('div',{className:'modal',style:{maxWidth:900,width:'95%'},onClick:e=>e.stopPropagation()},
    h('div',{className:'modal-header'},h('div',{className:'modal-title'},x.name+' — '+x.group),h('button',{className:'btn btn-ghost btn-sm',onClick:onClose},'✕')),
    h('div',{style:{maxHeight:'65vh',overflow:'auto'}},h('table',LB_TABLE,
      h('thead',null,h('tr',null,['Date','From','Type','Particulars','Dr','Cr','Balance'].map(c=>h('th',{key:c},c)))),
      h('tbody',null,h('tr',{style:{fontWeight:600}},h('td',null,LB_D(B.from)),h('td',{colSpan:5},'Opening balance'),h('td',{style:{textAlign:'right'}},LB_M(Math.abs(run))+(run<0?' Cr':' Dr'))),
        x.entries.map((e,i)=>{run=LB_R2(run+e.amt);return h('tr',{key:i},h('td',null,LB_D(e.iso)),h('td',null,e.src),h('td',null,e.type),h('td',{style:{maxWidth:320}},e.narr+(e.ref?' · '+e.ref:'')),
          h('td',{style:{textAlign:'right'}},e.amt>0?LB_M(e.amt):''),h('td',{style:{textAlign:'right'}},e.amt<0?LB_M(-e.amt):''),h('td',{style:{textAlign:'right'}},LB_M(Math.abs(run))+(run<0?' Cr':' Dr')));}))))));
}
function LedgerStatementsSheet({salon}={}){
  const h=React.createElement;const sid=salon&&salon.id;const {success,error:lbErr}=useToast();
  const today=localTodayIso();const [tick,setTick]=useState(0);
  const [mode,setMode]=useState('fy');const [ym,setYm]=useState(today.slice(0,7));const [cFrom,setCFrom]=useState(lbFyStartIso(today));const [cTo,setCTo]=useState(today);
  const [fmt,setFmt]=useState(()=>{try{return localStorage.getItem('sos_lb_fmt')||'sch3';}catch(e){return'sch3';}});
  const setFormat=f=>{setFmt(f);try{localStorage.setItem('sos_lb_fmt',f);}catch(e){}};
  const [tab,setTab]=useState('map');const [draftOk,setDraftOk]=useState(false);const [onlyOpen,setOnlyOpen]=useState(true);const [ledgerOpen,setLedgerOpen]=useState('');
  const range=mode==='month'?[ym+'-01',(()=>{const e=lbMonthEnd(Number(ym.slice(0,4)),Number(ym.slice(5,7))-1);return e>today?today:e;})()]:mode==='fy'?[lbFyStartIso(today),today]:[cFrom,cTo];
  const B=useMemo(()=>{if(sid==null)return null;try{return lbBooks(sid,range[0],range[1]);}catch(e){console.error(e);return{error:String(e&&e.message||e)};}},[sid,range[0],range[1],tick]);
  // figures follow changes made elsewhere: other tabs, other devices (sync), coming back to the window
  useEffect(()=>{let tm=null;const bump=()=>{clearTimeout(tm);tm=setTimeout(()=>setTick(t=>t+1),400);};const ev=['focus','storage','fd-bills-changed','fd-clients-changed','salonos-alerts-refresh'];
    ev.forEach(n=>window.addEventListener(n,bump));return()=>{clearTimeout(tm);ev.forEach(n=>window.removeEventListener(n,bump));};},[]);
  const status=useMemo(()=>B&&!B.error?lbMappingStatus(sid,B.slots):[],[B]);
  const T=useMemo(()=>sid==null?new Map():lbTallyIndex(sid),[sid,tick]);const tallyList=useMemo(()=>sid==null?[]:(typeof blTallyLedgers==='function'?blTallyLedgers(sid):[]),[sid,tick]);
  if(sid==null)return h('div',{className:'card'},'Choose an outlet.');
  if(!B||B.error)return h('div',{className:'card',style:{color:'var(--red)'}},'Could not build the books: '+(B&&B.error));
  const unmapped=status.filter(s=>!s.mapped);const draft=unmapped.length>0;const showStmt=!draft||draftOk;
  const per=LB_D(B.from)+' to '+LB_D(B.to);
  const card=(title,sub,...kids)=>h('div',{className:'card',style:{marginBottom:14}},h('div',{className:'card-title'},title),sub?h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:8}},sub):null,...kids);
  const gate=()=>h('div',{className:'card',style:{borderColor:'var(--orange)'}},
    h('div',{style:{fontWeight:700,marginBottom:6}},'Map the ledgers to Tally first'),
    h('div',{style:{fontSize:12.5,color:'var(--text2)',marginBottom:10}},unmapped.length+' SalonOS ledger'+(unmapped.length===1?' is':'s are')+' not yet mapped to a Tally ledger. The statements use the Tally ledgers and their Tally groups, so map them in step 1 first.'),
    h('div',{style:{display:'flex',gap:8}},h('button',{className:'btn btn-primary btn-sm',onClick:()=>setTab('map')},'Go to Ledger mapping'),h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setDraftOk(true)},'Show as draft anyway')));
  const notes=[B.salaryPending.length?'Salary and incentive for '+B.salaryPending.join(', ')+' are not in these books yet — mark Attendance Month Final (or lock the month) to include them; the P&L (Monthly) already counts them.':'',
    B.suspenseLines?B.suspenseLines+' bank line'+(B.suspenseLines===1?' has':'s have')+' no supplier or type and sit in Suspense — classify them in Bank → Mapping.':'',
    B.badBills?B.badBills+' supplier bill'+(B.badBills===1?'':'s')+' left out: taxable + GST + freight + round off does not add up to the bill total — correct '+(B.badBills===1?'it':'them')+' on Vendors.':'',
    B.openingsMissing?'No opening balances are entered for '+LB_D(B.start)+' — capital, loans, fixed assets, cash, bank and creditors before that date are missing, so the Balance Sheet is incomplete. Enter them on the Opening balances tab.':'',
    B.cut?'The books start on '+LB_D(B.start)+' (opening balances date) — the period asked for began '+LB_D(B.cut===B.start?range[0]:B.cut)+'; figures before '+LB_D(B.start)+' are not in these books.':'',
    B.from>B.to?'This period ends before the books start ('+LB_D(B.start)+') — nothing to show.':'',
    B.stockOpenAuto?'Opening stock '+LB_M(B.stockOpen)+' is taken from '+((typeof isRestaurantOutlet==='function'&&isRestaurantOutlet(sid))?'the stock sheet':'Inventory (FIFO cost)')+' as on '+LB_D(lbIsoAdd(B.start,-1))+' — enter a Stock-in-Hand opening balance to use another figure.':'',
    B.unsettled>=100?LB_M(B.unsettled)+' of card / UPI sales has not been matched with a bank settlement (older than 5 days) — check Collection Reco → Date as per Cradlee and the bank lines.':''].filter(Boolean);
  const noteBar=notes.length?h('div',{'data-lb-notes':'1',style:{fontSize:12,padding:'6px 10px',borderRadius:'var(--r)',background:'var(--bg3)',border:'1px solid var(--border)',marginBottom:10}},notes.map((n,i)=>h('div',{key:i},'ℹ '+n))):null;
  const draftBar=draft&&draftOk?h('div',{style:{fontSize:12,padding:'6px 10px',borderRadius:'var(--r)',background:'rgba(255,159,67,0.12)',marginBottom:10}},'DRAFT — '+unmapped.length+' ledger'+(unmapped.length===1?'':'s')+' not mapped to Tally yet; their amounts sit under the SalonOS name and a default group.'):null;

  // Step 1: mapping
  const mapTab=()=>{const shown=onlyOpen?unmapped:status;
    return card('Step 1 · Ledger mapping — SalonOS → Tally','Every ledger SalonOS posts to, from '+LB_D(B.start)+' to '+LB_D(B.to)+'. A ledger is mapped when it is chosen here (or on Tally Export → Ledgers) or when the same name is a ledger in Tally. Its Tally group decides where it shows in the statements.'+(T.size?' Tally ledger list: '+T.size+' ledgers.':' Tally’s ledger list has not been read for this outlet yet — Tally Export → Ledgers → Read from Tally, so ledgers can be picked and their Tally groups used.'),
      h('div',{style:{display:'flex',gap:12,alignItems:'center',marginBottom:8,fontSize:12.5}},
        h('span',{className:'badge '+(unmapped.length?'badge-amber':'badge-green')},unmapped.length?unmapped.length+' not mapped':'All '+status.length+' mapped'),
        h('label',{style:{display:'flex',gap:6,alignItems:'center'}},h('input',{type:'checkbox',checked:onlyOpen,onChange:e=>setOnlyOpen(e.target.checked)}),'Show only not mapped')),
      shown.length?h('div',{style:{overflowX:'auto'}},h('table',LB_TABLE,
        h('thead',null,h('tr',null,['SalonOS','Type','Tally ledger','Tally group','Status'].map(c=>h('th',{key:c},c)))),
        h('tbody',null,shown.map(s=>h('tr',{key:s.id,'data-lb-slot':s.id},
          h('td',null,s.label),h('td',{style:{fontSize:11.5,color:'var(--text3)'}},LB_KIND_LABEL[s.kind]||s.kind),
          h('td',{style:{minWidth:260}},T.size&&typeof TallyLedgerCombo==='function'?h(TallyLedgerCombo,{ledgers:tallyList,value:s.ledger,width:260,onPick:l=>{lbSetSlot(sid,s,l.name);setTick(t=>t+1);}})
            :h('input',{className:'form-control',defaultValue:s.explicit?s.ledger:'',placeholder:s.def,style:{width:240},onBlur:e=>{const v=e.target.value.trim();if(v&&v!==s.ledger){lbSetSlot(sid,s,v);setTick(t=>t+1);}}})),
          h('td',{style:{fontSize:12}},s.tallyGroup||h('span',{style:{color:'var(--text3)'}},s.group+' (default)')),
          h('td',null,s.mapped?h('span',{className:'badge badge-green'},'✓ Mapped'):!T.size&&!s.explicit?h('button',{className:'btn btn-ghost btn-sm',title:'Use the name shown as the Tally ledger',onClick:()=>{lbSetSlot(sid,s,s.ledger);setTick(t=>t+1);}},'Use “'+s.ledger+'”'):h('span',{className:'badge badge-amber'},s.inTally===false?'Not in Tally':'Not mapped'))))))):
        h('div',{style:{fontSize:12.5,color:'var(--green)'}},'✓ Every SalonOS ledger is mapped to Tally.'),
      groupsCard());};
  // Tally groups of your own: where each counts in the statements (by its words, or as chosen here).
  const groupsCard=()=>{const nat=lbGroupNat(sid);const own=[...new Set([...B.unknownGroups.map(g=>g.group),...Object.keys(nat)])];if(!own.length)return null;
    return h('div',{style:{marginTop:14}},h('div',{style:{fontWeight:700,fontSize:13,marginBottom:4}},'Tally groups of your own — counts as'),
      h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:6}},'Groups SalonOS could not place from their name. Choose the Tally group each comes under; until then it uses the group SalonOS would use for that ledger.'),
      h('table',LB_TABLE,h('tbody',null,own.map(g=>{const u=B.unknownGroups.find(x=>x.group===g);return h('tr',{key:g,'data-lb-group':g},h('td',null,g,u?h('div',{style:{fontSize:11,color:'var(--text3)'}},u.ledgers.slice(0,4).join(', ')+(u.ledgers.length>4?' …':'')):null),
        h('td',null,h('select',{className:'form-control',value:nat[g]||'',onChange:e=>{lbSetGroupNat(sid,g,e.target.value);setTick(t=>t+1);}},h('option',{value:''},u?'— not set (using '+u.guess+') —':'— not set —'),Object.keys(LB_PRIMARY).map(p=>h('option',{key:p,value:p},p)))));}))));};
  // Trial balance
  const tbTab=()=>{const L=[...B.ledgers];if(B.tbCarry)L.push({name:'Profit & Loss A/c (earlier years)',group:'Income and expenses before '+LB_D(B.fyFrom),opening:B.tbCarry,dr:0,cr:0,closing:B.tbCarry,virtual:true});
    {const d=LB_R2(L.reduce((t,x)=>t+x.opening,0));if(Math.abs(d)>=1)L.push({name:B.stockOpenAuto&&Math.abs(d+B.stockOpen)<1?'Opening stock (Inventory — no Stock-in-Hand opening balance)':'Difference in opening balances',group:'',opening:-d,dr:0,cr:0,closing:-d,virtual:true});}
    const tot=f=>LB_R2(L.reduce((t,x)=>t+f(x),0));
    return card('Trial Balance — '+per,'Opening, period Dr / Cr and closing of every ledger (Dr positive). Click a ledger for its entries.',
      h('div',{style:{overflowX:'auto'}},h('table',LB_TABLE,
        h('thead',null,h('tr',null,['Ledger','Tally group','Opening','Debit','Credit','Closing'].map(c=>h('th',{key:c,style:{textAlign:c==='Ledger'||c==='Tally group'?'left':'right'}},c)))),
        h('tbody',null,L.map(x=>h('tr',{key:x.name},h('td',null,x.virtual?h('i',null,x.name):h('a',{href:'#',onClick:e=>{e.preventDefault();setLedgerOpen(x.name);}},x.name)),h('td',{style:{fontSize:12,color:'var(--text2)'}},x.group),
          ...[x.opening,x.dr,x.cr,x.closing].map((v,i)=>h('td',{key:i,style:{textAlign:'right',whiteSpace:'nowrap'}},i===0||i===3?(v?LB_M(Math.abs(v))+(v<0?' Cr':' Dr'):'—'):(v?LB_M(v):'—'))))),
          h('tr',{style:{fontWeight:700,borderTop:'2px solid var(--border2)'}},h('td',{colSpan:2},'Total'),h('td',{style:{textAlign:'right'}},LB_M(tot(x=>x.opening))),h('td',{style:{textAlign:'right'}},LB_M(tot(x=>x.dr))),h('td',{style:{textAlign:'right'}},LB_M(tot(x=>x.cr))),h('td',{style:{textAlign:'right'}},LB_M(tot(x=>x.closing))))))));};
  const stockLine=()=>h('div',{style:{display:'flex',gap:8,alignItems:'center',fontSize:12.5,marginBottom:10,flexWrap:'wrap'}},
    h('span',null,'Closing stock as on '+LB_D(B.to)+':'),h('input',{type:'number',className:'form-control','data-lb-stock':'1',style:{width:150},defaultValue:B.stockKeyed?B.closeStock:'',placeholder:String(Math.round(B.closeStock)),
      onBlur:e=>{const v=e.target.value;const s=lbStock(sid);if(v===''){delete s[B.to];}else s[B.to]=Number(v)||0;lbSaveStock(sid,s);setTick(t=>t+1);}}),
    h('span',{style:{color:'var(--text3)'}},'Opening stock '+LB_M(B.openStock)+(B.stockKeyed?'':B.stockAuto?' · closing stock '+LB_M(B.closeStock)+' worked out from '+((typeof isRestaurantOutlet==='function'&&isRestaurantOutlet(sid))?'the food / bar stock sheet':'Inventory')+' — type a figure to replace it':' · closing stock not entered for this date — the last one entered is used'),B.stockOpenAuto?h('span',{style:{color:'var(--text3)'}},'· opening stock from '+((typeof isRestaurantOutlet==='function'&&isRestaurantOutlet(sid))?'the stock sheet':'Inventory')):null));
  const pnlTab=()=>{
    if(fmt==='tally'){const P=lbPnlTally(B);const side=(rows,extra)=>h('table',LB_TABLE,h('tbody',null,rows.map((g,i)=>h(LbAmtRow,{key:i,label:g.group,amt:g.amt,ledgers:g.ledgers,onLedger:setLedgerOpen})),extra));
      const tot=a=>LB_R2(a.reduce((t,g)=>t+g.amt,0));const gp=P.grossProfit;
      const L1=tot(P.tradingDr)+(gp>0?gp:0),R1=tot(P.tradingCr)+(gp<0?-gp:0);
      const L2=tot(P.indirectDr)+(gp<0?-gp:0)+(P.netProfit>0?P.netProfit:0),R2=tot(P.indirectCr)+(gp>0?gp:0)+(P.netProfit<0?-P.netProfit:0);
      const two=(l,r)=>h('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}},l,r);
      return card('Profit & Loss A/c (Tally-style) — '+per,'Trading account, then the Profit & Loss account, group-wise. Click a group for its ledgers.',stockLine(),
        two(side(P.tradingDr,[gp>0?h(LbAmtRow,{key:'gp',label:'Gross Profit c/o',amt:gp,bold:true}):null,h(LbAmtRow,{key:'t',label:'Total',amt:L1,bold:true,top:true})]),
            side(P.tradingCr,[gp<0?h(LbAmtRow,{key:'gl',label:'Gross Loss c/o',amt:-gp,bold:true}):null,h(LbAmtRow,{key:'t',label:'Total',amt:R1,bold:true,top:true})])),
        h('div',{style:{height:10}}),
        two(side(P.indirectDr,[gp<0?h(LbAmtRow,{key:'glb',label:'Gross Loss b/f',amt:-gp}):null,P.netProfit>0?h(LbAmtRow,{key:'np',label:'Net Profit',amt:P.netProfit,bold:true}):null,h(LbAmtRow,{key:'t',label:'Total',amt:L2,bold:true,top:true})]),
            side(P.indirectCr,[gp>0?h(LbAmtRow,{key:'gpb',label:'Gross Profit b/f',amt:gp}):null,P.netProfit<0?h(LbAmtRow,{key:'nl',label:'Net Loss',amt:-P.netProfit,bold:true}):null,h(LbAmtRow,{key:'t',label:'Total',amt:R2,bold:true,top:true})])));}
    const S=lbPnlSchedule(B);
    return card('Statement of Profit and Loss (Schedule III) — '+per,'From the ledgers under each Tally group. Click a line for its ledgers. Tax is not computed.',stockLine(),
      h('table',LB_TABLE,h('tbody',null,
        S.income.map((r,i)=>h(LbAmtRow,{key:'i'+i,label:(i===0?'I. ':'II. ')+r.label,amt:r.amt,ledgers:r.ledgers,onLedger:setLedgerOpen})),
        h(LbAmtRow,{label:'III. Total income (I + II)',amt:S.totalIncome,bold:true,top:true}),
        h(LbAmtRow,{label:'IV. Expenses',amt:null,bold:true}),
        S.expenses.map((r,i)=>h(LbAmtRow,{key:'e'+i,label:r.label,amt:r.amt,ledgers:r.ledgers,indent:1,onLedger:setLedgerOpen})),
        h(LbAmtRow,{label:'Total expenses (IV)',amt:S.totalExpenses,bold:true,top:true}),
        h(LbAmtRow,{label:'V. Profit / (loss) before tax (III − IV)',amt:S.pbt,bold:true,top:true}))));};
  const bsTab=()=>{const S=lbBalanceSheet(B,fmt);
    const diffRow=S.diff?h(LbAmtRow,{label:'Difference in opening balances / unbalanced entries',amt:Math.abs(S.diff),bold:true}):null;
    if(fmt==='tally'){const side=(rows,tot,extra)=>h('table',LB_TABLE,h('tbody',null,rows.map((g,i)=>h(LbAmtRow,{key:i,label:g.group,amt:g.amt,ledgers:g.ledgers,onLedger:setLedgerOpen})),extra,h(LbAmtRow,{label:'Total',amt:tot,bold:true,top:true})));
      return card('Balance Sheet (Tally-style) as on '+LB_D(B.to),'Liabilities and Assets by Tally group. Click a group for its ledgers.',
        h('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}},h('div',null,h('div',{style:{fontWeight:700,marginBottom:4}},'Liabilities'),side(S.L,S.totalL+(S.diff>0?S.diff:0),S.diff>0?diffRow:null)),
          h('div',null,h('div',{style:{fontWeight:700,marginBottom:4}},'Assets'),side(S.A,S.totalA+(S.diff<0?-S.diff:0),S.diff<0?diffRow:null))));}
    const part=(title,secs,tot,extra)=>h('table',LB_TABLE,h('tbody',null,h(LbAmtRow,{label:title,amt:null,bold:true}),
      secs.map((sec,i)=>h(React.Fragment,{key:i},h(LbAmtRow,{label:sec.section,amt:LB_R2(sec.rows.reduce((t,r)=>t+r.amt,0)),bold:true,indent:1}),sec.rows.map((r,j)=>h(LbAmtRow,{key:j,label:r.label,amt:r.amt,ledgers:r.ledgers,indent:2,onLedger:setLedgerOpen})))),extra,
      h(LbAmtRow,{label:'TOTAL',amt:tot,bold:true,top:true})));
    return card('Balance Sheet (Schedule III) as on '+LB_D(B.to),'From the closing balances of the ledgers, grouped by their Tally groups. Books start '+LB_D(B.start)+'.',
      part('I. EQUITY AND LIABILITIES',S.L,S.totalL+(S.diff>0?S.diff:0),S.diff>0?diffRow:null),h('div',{style:{height:10}}),part('II. ASSETS',S.A,S.totalA+(S.diff<0?-S.diff:0),S.diff<0?diffRow:null),
      S.diff?h('div',{style:{fontSize:12,color:'var(--orange)',marginTop:8}},'The two sides differ by '+LB_M(Math.abs(S.diff))+' — check the opening balances (Dr total must equal Cr total) and lines in Suspense.'):null);};
  const cfTab=()=>{const C=lbCashFlow(B);
    if(fmt==='tally'){const side=(t,rows,tot)=>h('div',null,h('div',{style:{fontWeight:700,marginBottom:4}},t),h('table',LB_TABLE,h('tbody',null,rows.map((g,i)=>h(LbAmtRow,{key:i,label:g.group,amt:g.amt,ledgers:g.ledgers,onLedger:setLedgerOpen})),h(LbAmtRow,{label:'Total',amt:tot,bold:true,top:true}))));
      const ti=LB_R2(C.inflow.reduce((t,g)=>t+g.amt,0)),to=LB_R2(C.outflow.reduce((t,g)=>t+g.amt,0));
      return card('Cash Flow (Tally-style) — '+per,'Money in and out of Cash-in-Hand and Bank Accounts, by the group of the other ledger.',
        h('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}},side('Inflow',C.inflow,ti),side('Outflow',C.outflow,to)),
        h('table',{...LB_TABLE,style:{...LB_TABLE.style,marginTop:10}},h('tbody',null,h(LbAmtRow,{label:'Net flow',amt:LB_R2(ti-to),bold:true}),h(LbAmtRow,{label:'Opening cash and bank',amt:C.openCash,ledgers:C.cashLedgers.map(x=>({name:x.name,group:x.group,amt:x.open})),onLedger:setLedgerOpen}),h(LbAmtRow,{label:'Closing cash and bank',amt:C.closeCash,bold:true,ledgers:C.cashLedgers.map(x=>({name:x.name,group:x.group,amt:x.close})),onLedger:setLedgerOpen}))));}
    const rows=(list,ind)=>list.map((r,i)=>h(LbAmtRow,{key:i,label:r.label,amt:r.amt,ledgers:r.ledgers,indent:ind,onLedger:setLedgerOpen}));
    const chk=LB_R2(C.openCash+C.net-C.closeCash);
    return card('Cash Flow Statement (indirect method, AS-3) — '+per,'Profit before tax adjusted for non-cash items and changes in the working capital ledgers; investing and financing from the asset, capital and loan ledgers.',
      h('table',LB_TABLE,h('tbody',null,
        h(LbAmtRow,{label:'A. Cash flow from operating activities',amt:null,bold:true}),h(LbAmtRow,{label:'Net profit before tax',amt:C.pbt,indent:1}),
        h(LbAmtRow,{label:'Add: Depreciation',amt:C.dep,indent:1}),h(LbAmtRow,{label:'Add: Finance costs',amt:C.fin,indent:1}),
        h(LbAmtRow,{label:'Operating profit before working capital changes',amt:C.opBefore,bold:true,indent:1}),rows(C.wc,2),
        h(LbAmtRow,{label:'Net cash from operating activities (A)',amt:C.A,bold:true,top:true}),
        h(LbAmtRow,{label:'B. Cash flow from investing activities',amt:null,bold:true}),rows(C.invRows,1),h(LbAmtRow,{label:'Net cash from investing activities (B)',amt:C.Bv,bold:true,top:true}),
        h(LbAmtRow,{label:'C. Cash flow from financing activities',amt:null,bold:true}),rows(C.finRows,1),h(LbAmtRow,{label:'Net cash from financing activities (C)',amt:C.C,bold:true,top:true}),
        h(LbAmtRow,{label:'Net increase / (decrease) in cash and cash equivalents (A + B + C)',amt:C.net,bold:true,top:true}),
        h(LbAmtRow,{label:'Cash and cash equivalents at the beginning',amt:C.openCash,ledgers:C.cashLedgers.map(x=>({name:x.name,group:x.group,amt:x.open})),onLedger:setLedgerOpen}),
        h(LbAmtRow,{label:'Cash and cash equivalents at the end',amt:C.closeCash,bold:true,ledgers:C.cashLedgers.map(x=>({name:x.name,group:x.group,amt:x.close})),onLedger:setLedgerOpen}))),
      chk?h('div',{style:{fontSize:12,color:'var(--orange)',marginTop:8}},'Does not reconcile by '+LB_M(chk)+' — usually an unbalanced opening balance.'):null);};
  // Opening balances
  const openTab=()=>h(LbOpeningsCard,{sid,B,tallyList,onSaved:()=>setTick(t=>t+1)});
  const download=async()=>{try{if(typeof XLSX==='undefined')await loadScript(CDN_XLSX_URL);const wb=XLSX.utils.book_new();
      const head=t=>[[t+(draft?' — DRAFT ('+unmapped.length+' ledger'+(unmapped.length===1?'':'s')+' not mapped to Tally)':'')],[(salon.name||'')+' · '+per+' · '+(fmt==='tally'?'Tally-style':'Schedule III')],...notes.map(n=>['Note: '+n]),[]];
      const sh=(n,a)=>{const ws=XLSX.utils.aoa_to_sheet(a);Object.keys(ws).forEach(k=>{const c=ws[k];if(k[0]!=='!'&&c&&c.t==='n')c.z='#,##0.00;(#,##0.00)';});ws['!cols']=[{wch:52},{wch:18},{wch:18},{wch:18},{wch:18},{wch:18}];XLSX.utils.book_append_sheet(wb,ws,n);};
      const r=n=>LB_R2(n);const lrows=(l,ind)=>[[(ind||'')+(l.label||l.group),r(l.amt)],...(l.ledgers||[]).map(x=>['      '+x.name,r(x.amt)])];
      const tbL=[...B.ledgers.map(x=>[x.name,x.group,r(x.opening),r(x.dr),r(x.cr),r(x.closing)])];if(B.tbCarry)tbL.push(['Profit & Loss A/c (earlier years)','',r(B.tbCarry),0,0,r(B.tbCarry)]);
      sh('Trial Balance',[...head('Trial Balance'),['Ledger','Tally group','Opening (Dr +)','Debit','Credit','Closing (Dr +)'],...tbL]);
      if(fmt==='tally'){const P=lbPnlTally(B);sh('P&L',[...head('Profit & Loss A/c (Tally-style)'),['TRADING ACCOUNT — Dr'],...P.tradingDr.flatMap(g=>lrows(g,'  ')),['TRADING ACCOUNT — Cr'],...P.tradingCr.flatMap(g=>lrows(g,'  ')),[P.grossProfit>=0?'Gross Profit':'Gross Loss',r(Math.abs(P.grossProfit))],[],
          ['PROFIT & LOSS ACCOUNT — Dr'],...P.indirectDr.flatMap(g=>lrows(g,'  ')),['PROFIT & LOSS ACCOUNT — Cr'],...P.indirectCr.flatMap(g=>lrows(g,'  ')),[P.netProfit>=0?'Net Profit':'Net Loss',r(Math.abs(P.netProfit))]]);
        const BS=lbBalanceSheet(B,'tally');sh('Balance Sheet',[...head('Balance Sheet as on '+LB_D(B.to)),['LIABILITIES'],...BS.L.flatMap(g=>lrows(g,'  ')),...(BS.diff>0?[['Difference in opening balances',r(BS.diff)]]:[]),['Total',r(BS.totalL+(BS.diff>0?BS.diff:0))],[],['ASSETS'],...BS.A.flatMap(g=>lrows(g,'  ')),...(BS.diff<0?[['Difference in opening balances',r(-BS.diff)]]:[]),['Total',r(BS.totalA+(BS.diff<0?-BS.diff:0))]]);
        const C=lbCashFlow(B);sh('Cash Flow',[...head('Cash Flow (Tally-style)'),['INFLOW'],...C.inflow.flatMap(g=>lrows(g,'  ')),['OUTFLOW'],...C.outflow.flatMap(g=>lrows(g,'  ')),['Net flow',r(C.net)],['Opening cash and bank',r(C.openCash)],['Closing cash and bank',r(C.closeCash)]]);}
      else{const S=lbPnlSchedule(B);sh('P&L',[...head('Statement of Profit and Loss'),...S.income.flatMap(l=>lrows(l)),['Total income',r(S.totalIncome)],['Expenses'],...S.expenses.flatMap(l=>lrows(l,'  ')),['Total expenses',r(S.totalExpenses)],['Profit before tax',r(S.pbt)]]);
        const BS=lbBalanceSheet(B,'sch3');const bsRows=s2=>BS[s2].flatMap(sec=>[[sec.section,r(sec.rows.reduce((t,x)=>t+x.amt,0))],...sec.rows.flatMap(x=>lrows(x,'  '))]);
        sh('Balance Sheet',[...head('Balance Sheet as on '+LB_D(B.to)),['EQUITY AND LIABILITIES'],...bsRows('L'),...(BS.diff>0?[['Difference in opening balances',r(BS.diff)]]:[]),['TOTAL',r(BS.totalL+(BS.diff>0?BS.diff:0))],[],['ASSETS'],...bsRows('A'),...(BS.diff<0?[['Difference in opening balances',r(-BS.diff)]]:[]),['TOTAL',r(BS.totalA+(BS.diff<0?-BS.diff:0))]]);
        const C=lbCashFlow(B);sh('Cash Flow',[...head('Cash Flow Statement (indirect)'),['A. Operating activities'],['Net profit before tax',r(C.pbt)],['Add: Depreciation',r(C.dep)],['Add: Finance costs',r(C.fin)],['Operating profit before working capital changes',r(C.opBefore)],...C.wc.flatMap(l=>lrows(l,'  ')),['Net cash from operating activities (A)',r(C.A)],
          ['B. Investing activities'],...C.invRows.flatMap(l=>lrows(l,'  ')),['Net cash from investing activities (B)',r(C.Bv)],['C. Financing activities'],...C.finRows.flatMap(l=>lrows(l,'  ')),['Net cash from financing activities (C)',r(C.C)],
          ['Net increase / (decrease)',r(C.net)],['Opening cash and bank',r(C.openCash)],['Closing cash and bank',r(C.closeCash)]]);}
      sh('Ledger mapping',[['SalonOS','Type','Tally ledger','Tally group','Mapped'],...status.map(s2=>[s2.label,LB_KIND_LABEL[s2.kind]||s2.kind,s2.ledger,s2.tallyGroup||s2.group,s2.mapped?'Yes':'No'])]);
      XLSX.writeFile(wb,'Financial_Statements_'+String(salon.name||'Outlet').split('—')[0].trim().replace(/\s+/g,'')+'_'+B.to+(draft?'_DRAFT':'')+'.xlsx');success('Downloaded Trial Balance, P&L, Balance Sheet, Cash Flow and the ledger mapping'+(draft?' (marked DRAFT).':'.'));}catch(e){lbErr('Could not make the Excel: '+(e.message||e));}};
  const tabs=[['map','1 · Ledger mapping'+(unmapped.length?' ('+unmapped.length+')':' ✓')],['tb','Trial Balance'],['pnl','Profit & Loss'],['bs','Balance Sheet'],['cf','Cash Flow'],['open','Opening balances']];
  return h('div',{className:'fade-in','data-lb-sheet':'1'},
    h('div',{className:'section-header'},h('div',null,h('div',{className:'page-title'},'Financial Statements'),
      h('div',{className:'page-sub'},'Profit & Loss, Balance Sheet and Cash Flow from the ledgers — every SalonOS ledger mapped to its Tally ledger and group')),
      h('div',{style:{display:'flex',gap:8}},h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setTick(t=>t+1)},'⟳ Refresh'),h('button',{className:'btn btn-ghost btn-sm',onClick:download},'⬇ Excel'))),
    h('div',{className:'card',style:{marginBottom:14,display:'flex',gap:12,flexWrap:'wrap',alignItems:'flex-end'}},
      h('div',{className:'form-group',style:{margin:0}},h('label',null,'Period'),h('select',{className:'form-control',value:mode,onChange:e=>setMode(e.target.value)},[['month','Month'],['fy','Financial year to date'],['custom','From – to']].map(o=>h('option',{key:o[0],value:o[0]},o[1])))),
      mode==='month'?h('div',{className:'form-group',style:{margin:0}},h('label',null,'Month'),h('input',{type:'month','data-native':'1',className:'form-control',value:ym,max:today.slice(0,7),onChange:e=>e.target.value&&setYm(e.target.value)})):null,
      mode==='custom'?h('div',{className:'form-group',style:{margin:0}},h('label',null,'From'),h('input',{type:'date',className:'form-control',value:cFrom,onChange:e=>setCFrom(e.target.value)})):null,
      mode==='custom'?h('div',{className:'form-group',style:{margin:0}},h('label',null,'To'),h('input',{type:'date',className:'form-control',value:cTo,onChange:e=>setCTo(e.target.value)})):null,
      h('div',{className:'form-group',style:{margin:0}},h('label',null,'Format'),h('select',{className:'form-control','data-lb-format':'1',value:fmt,onChange:e=>setFormat(e.target.value)},h('option',{value:'sch3'},'Schedule III (month / FY)'),h('option',{value:'tally'},'Tally-style (group-wise)'))),
      h('div',{className:'form-group',style:{margin:0}},h('label',null,'Sales GST'),h('select',{className:'form-control','data-lb-gst':'1',value:B.noGst?'none':'5',onChange:e=>{lbSaveSettings(sid,{noGst:e.target.value==='none'});setTick(t=>t+1);}},h('option',{value:'5'},'5% backed out (GST registered)'),h('option',{value:'none'},'No GST (not registered)'))),
      h('div',{style:{fontSize:11.5,color:'var(--text3)'}},'Books from '+LB_D(B.start)+(lbOpenings(sid).asOf?' (opening balances date)':' — enter opening balances to start the books on another date')+' · '+B.entries.length+' entries')),
    h('div',{className:'tab-bar',style:{marginBottom:14}},tabs.map(([k,l])=>h('button',{key:k,className:'tab-btn '+(tab===k?'active':''),onClick:()=>setTab(k)},l))),
    tab==='map'?mapTab():tab==='open'?openTab():!showStmt?gate():h(React.Fragment,null,draftBar,noteBar,tab==='tb'?tbTab():tab==='pnl'?pnlTab():tab==='bs'?bsTab():cfTab()),
    ledgerOpen?h(LbLedgerModal,{B,name:ledgerOpen,onClose:()=>setLedgerOpen('')}):null);
}
// Opening balances as on the books' start date: typed, read live from Tally, or from Tally's Trial Balance (Excel).
function LbOpeningsCard({sid,B,tallyList,onSaved}){
  const h=React.createElement;const {success,error:oErr}=useToast();const init=lbOpenings(sid);
  const [asOf,setAsOf]=useState(init.asOf||lbFyStartIso(localTodayIso()));const [rows,setRows]=useState(()=>(init.rows||[]).map((r,i)=>({...r,k:i})));const [busy,setBusy]=useState(false);
  const groups=[...new Set([...(tallyList||[]).map(l=>l.parent).filter(Boolean),...Object.keys(LB_PRIMARY)])].sort();
  const set=(k,p)=>setRows(rs=>rs.map(r=>r.k===k?{...r,...p}:r));
  const dr=LB_R2(rows.reduce((t,r)=>t+Math.max(0,Number(r.amt)||0),0)),cr=LB_R2(rows.reduce((t,r)=>t+Math.max(0,-(Number(r.amt)||0)),0));
  const save=()=>{if(dr!==cr&&!window.confirm('Dr total '+LB_M(dr)+' and Cr total '+LB_M(cr)+' differ by '+LB_M(Math.abs(dr-cr))+'.\n\nThe Balance Sheet will show this as a difference. (If Tally left out stock, add a Stock-in-Hand line.) Save anyway?'))return;const clean=rows.filter(r=>String(r.ledger||'').trim()&&Number(r.amt)).map(r=>({ledger:String(r.ledger).trim(),group:r.group||'',amt:LB_R2(r.amt)}));
    lbSaveOpenings(sid,{asOf,rows:clean});success('Opening balances saved as on '+LB_D(asOf)+(dr!==cr?' — Dr and Cr differ by '+LB_M(Math.abs(dr-cr))+'.':'.'));onSaved&&onSaved();};
  const fill=bal=>{const T=new Map((tallyList||[]).map(l=>[String(l.name).toLowerCase(),l]));
    const list=Object.keys(bal).filter(n=>Math.abs(bal[n])>=0.5).map((n,i)=>({k:'t'+i,ledger:n,group:LB_PL_NAME.test(n)?'Reserves & Surplus':LB_STOCK_NAME.test(n)?'Stock-in-Hand':((T.get(n.toLowerCase())||{}).parent||''),amt:LB_R2(-bal[n])}));
    if(!list.length){oErr('No balances found.');return;}setRows(list);const sd=LB_R2(list.reduce((t,r)=>t+r.amt,0));
    success(list.length+' opening balances filled — check them and Save.'+(Math.abs(sd)>=1&&!list.some(r=>r.group==='Stock-in-Hand')?' Dr and Cr differ by '+LB_M(Math.abs(sd))+' — usually the opening stock, which Tally keeps outside the ledgers: add it as a Stock-in-Hand line.':''));};
  const readLive=async()=>{setBusy(true);try{const c=loadTallyConnectorCfg();const prev=lbIsoAdd(asOf,-1);
      const b=parseTallyBalances(await tallySend(c,buildTallyBalancesRequestXml(c.company,lbFyStartIso(prev),prev)));fill(b);}catch(e){oErr('Could not read from Tally: '+(e.message||e)+' — start the SalonOS Tally Connector, or upload the Trial Balance instead.');}setBusy(false);};
  // First visit with no opening balances: read them from Tally when the Tally Connector is set up on this computer.
  useEffect(()=>{if((init.rows||[]).length)return;let c=null;try{c=loadTallyConnectorCfg();}catch(e){}if(!c||c.disconnected||!c.url)return;
    let off=false;(async()=>{try{const prev=lbIsoAdd(asOf,-1);const b=parseTallyBalances(await tallySend(c,buildTallyBalancesRequestXml(c.company,lbFyStartIso(prev),prev)));if(!off&&Object.keys(b).length)fill(b);}catch(e){}})();return()=>{off=true;};},[sid]);
  const readFile=async f=>{try{if(typeof XLSX==='undefined')await loadScript(CDN_XLSX_URL);const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
      fill(parseTallyTrialBalanceRows(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true})));}catch(e){oErr('Could not read '+f.name+': '+(e.message||e));}};
  return h('div',{className:'card'},h('div',{className:'card-title'},'Opening balances'),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:10}},'Balances of the Tally ledgers on the day the books start in SalonOS (capital, loans, fixed assets, deposits, cash, bank, creditors, stock …). Dr as positive, Cr as negative. Fill them from Tally (closing balances of the day before) or from Tally’s Trial Balance exported to Excel.'),
    h('div',{style:{display:'flex',gap:10,alignItems:'flex-end',flexWrap:'wrap',marginBottom:10}},
      h('div',{className:'form-group',style:{margin:0}},h('label',null,'Books start on'),h('input',{type:'date',className:'form-control',value:asOf,onChange:e=>setAsOf(e.target.value)})),
      h('button',{className:'btn btn-ghost btn-sm',disabled:busy,onClick:readLive},busy?'Reading…':'⇣ Read from Tally'),
      h('label',{className:'btn btn-ghost btn-sm',style:{cursor:'pointer'}},'⬆ Trial Balance (Excel)',h('input',{type:'file',accept:'.xlsx,.xls,.csv',style:{display:'none'},onChange:e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(f)readFile(f);}})),
      h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setRows(rs=>[...rs,{k:'n'+Date.now(),ledger:'',group:'',amt:''}])},'+ Add ledger')),
    h('div',{style:{overflowX:'auto'}},h('table',LB_TABLE,h('thead',null,h('tr',null,['Tally ledger','Tally group','Dr','Cr',''].map(c=>h('th',{key:c},c)))),
      h('tbody',null,rows.map(r=>{const a=Number(r.amt)||0;return h('tr',{key:r.k},
        h('td',null,h('input',{className:'form-control',list:'lb-ledgers',value:r.ledger,onChange:e=>{const v=e.target.value;const t=(tallyList||[]).find(l=>l.name===v);set(r.k,{ledger:v,group:t?t.parent:r.group});}})),
        h('td',null,h('select',{className:'form-control',value:r.group||'',onChange:e=>set(r.k,{group:e.target.value})},h('option',{value:''},'— group —'),groups.map(g=>h('option',{key:g,value:g},g)))),
        h('td',null,h('input',{type:'number',className:'form-control',style:{width:130},value:a>0?a:'',onChange:e=>set(r.k,{amt:Math.abs(Number(e.target.value)||0)})})),
        h('td',null,h('input',{type:'number',className:'form-control',style:{width:130},value:a<0?-a:'',onChange:e=>set(r.k,{amt:-Math.abs(Number(e.target.value)||0)})})),
        h('td',null,h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setRows(rs=>rs.filter(x=>x.k!==r.k))},'✕')));}),
        h('tr',{style:{fontWeight:700}},h('td',{colSpan:2},'Total'+(dr!==cr?' — difference '+LB_M(Math.abs(dr-cr)):'')),h('td',null,LB_M(dr)),h('td',null,LB_M(cr)),h('td',null))))),
    h('datalist',{id:'lb-ledgers'},(tallyList||[]).map(l=>h('option',{key:l.name,value:l.name}))),
    h('div',{style:{marginTop:10}},h('button',{className:'btn btn-primary btn-sm',onClick:save},'Save opening balances')));
}
