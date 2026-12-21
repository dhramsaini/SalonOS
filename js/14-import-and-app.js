

// initial (optional): {ai, attachment} — a bill already read on the server (WhatsApp inbox); opens
// straight on the review step with that stored file attached.
function InvoiceIntake({vendors,salonId,onUse,onManual,onClose,initial}){
  const {toast}=useToast();
  const fromInitial=()=>{
    if(!initial)return null;
    const d=initial.ai?aiBillToIntake(initial.ai,vendors):{conf:{},raw:'Not read automatically — enter the details.',docNature:'Tax Invoice'};
    d.fileName=initial.attachment&&initial.attachment.name;
    d.bookingDate=d.invoiceDate||'';
    d.category=d.vendorId?(((vendors.find(v=>v.id===d.vendorId)||{}).cat)||d.aiCategory||''):(d.aiCategory||'');
    if(d.amount)d.amount=Math.round(Number(d.amount));
    return d;
  };
  const [stage,setStage]=useState(initial?'review':'pick');   // pick | busy | review | error
  const [msg,setMsg]=useState('');
  const [file,setFile]=useState(null);
  const [data,setData]=useState(fromInitial);
  const [err,setErr]=useState('');
  const [showRaw,setShowRaw]=useState(false);
  const [drag,setDrag]=useState(false);
  const [newVendor,setNewVendor]=useState(()=>{const d=fromInitial();return !(d&&d.vendorId);});

  const run=async(f)=>{
    const ext=(f.name.split('.').pop()||'').toLowerCase();
    if(OK_EXT.indexOf(ext)<0){setErr('“'+f.name+'” is not a supported format. Attach a PDF, Word file or photo of the invoice.');setStage('error');return}
    if(f.size>20*1024*1024){setErr('That file is '+(f.size/1048576).toFixed(1)+' MB. Please keep attachments under 20 MB.');setStage('error');return}
    setFile(f);setStage('busy');setErr('');
    // AI first (when a Super Admin has set it up); the in-browser reader below is the fallback.
    let aiNote='';
    try{
      setMsg('Reading the invoice with AI');
      const ai=await aiReadBill(f,vendors);
      if(ai){
        ai.fileName=f.name;
        ai.bookingDate=ai.invoiceDate||'';
        ai.category=ai.vendorId?(((vendors.find(v=>v.id===ai.vendorId)||{}).cat)||ai.aiCategory):ai.aiCategory;
        if(ai.amount)ai.amount=Math.round(Number(ai.amount));
        setData(ai);setNewVendor(!ai.vendorId);setStage('review');
        toast((ai.vendorId?'Read by AI · matched to '+vendors.find(v=>v.id===ai.vendorId).name:'Read by AI — no vendor match, review below')+(ai.aiNotes?' · note: '+ai.aiNotes:''),ai.vendorId?'success':'warning');
        return;
      }
    }catch(e){aiNote='AI could not read it ('+(e.message||'error')+') — reading it here instead. ';}
    try{
      if(aiNote)setMsg(aiNote);
      let text='';
      if(ext==='pdf'){
        setMsg('Opening the PDF');
        text=await pdfToText(f,setMsg);
        if(text.replace(/\s/g,'').length<40){setMsg('No text layer found — running OCR on the scan');text=await imgToText(f,setMsg)}
      }else if(ext==='docx'){text=await docxToText(f,setMsg)}
      else if(ext==='doc'){
        setMsg('Reading legacy Word file');
        const buf=new Uint8Array(await readBuf(f));
        text=legacyDocToText(buf);
      }else{text=await imgToText(f,setMsg)}
      if(!text||text.replace(/\s/g,'').length<20)throw new Error('Could not read any text from this file. Try a clearer scan, or enter the details manually.');
      setMsg('Matching against your vendor master');
      const parsed=parseInvoice(text,vendors);parsed.fileName=f.name;
      parsed.docNature=parsed.docNature||'Tax Invoice';
      parsed.bookingDate=parsed.invoiceDate||'';
      parsed.category=parsed.vendorId?((vendors.find(v=>v.id===parsed.vendorId)||{}).cat||''):'';
      if(parsed.amount)parsed.amount=Math.round(Number(parsed.amount));
      setData(parsed);setNewVendor(!parsed.vendorId);setStage('review');
      toast(parsed.vendorId?'Matched to '+vendors.find(v=>v.id===parsed.vendorId).name:'Details read — no vendor match, review below',parsed.vendorId?'success':'warning');
    }catch(e){setErr(e.message||'Extraction failed');setStage('error')}
  };
  const pick=(e)=>{const f=e.target.files&&e.target.files[0];if(f)run(f)};
  const drop=(e)=>{e.preventDefault();setDrag(false);const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(f)run(f)};
  const set=(k,v)=>setData(d=>({...d,[k]:v,conf:{...d.conf,[k]:'edited'}}));

  const field=(label,k,type)=>{
    const c=data.conf[k];
    const b=c==='edited'?['badge-blue','Edited']:CONF_BADGE[c];
    return h('div',{className:'form-group',key:k},
      h('label',{style:{display:'flex',alignItems:'center',gap:8}},label,
        b?h('span',{className:'badge '+b[0],style:{fontSize:9}},b[1]):null),
      h('input',{className:'form-control',type:type||'text',value:data[k]||'',
        onChange:e=>set(k,type==='number'?e.target.value:e.target.value)}));
  };

  const use=()=>{
    if(!data.amount)return toast('Enter the '+(data.docNature==='Performa Invoice'?'PI':'invoice')+' amount before continuing','error');
    if(!data.category)return toast('Select a Ledger before continuing','error');
    onUse({...data,amount:Math.round(Number(data.amount)||0),_file:file,_attachment:initial?initial.attachment:null},newVendor);
  };
  const isPI=data&&data.docNature==='Performa Invoice';

  return h('div',{className:'modal-overlay',onClick:onClose},
    h('div',{className:'modal',style:{width:stage==='review'?720:560},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'Add invoice — attach the invoice first'),

      stage==='pick'&&h('div',null,
        h('div',{className:'dropzone'+(drag?' on':''),
          onDragOver:e=>{e.preventDefault();setDrag(true)},onDragLeave:()=>setDrag(false),onDrop:drop,
          onClick:()=>document.getElementById('intake-file').click()},
          h('div',{className:'dz-icon'},'📄'),
          h('div',{className:'dz-title'},'Drop the vendor invoice here'),
          h('div',{className:'dz-sub'},'or click to browse — PDF, Word (.doc / .docx) or a photo (JPG, PNG)'),
          h('input',{type:'file',id:'intake-file',style:{display:'none'},
            accept:'.pdf,.doc,.docx,.jpg,.jpeg,.png,.webp',onChange:pick})),
        // Phones: open the camera straight away and read the photo.
        h('div',{style:{display:'flex',justifyContent:'center',marginTop:10}},
          h('input',{type:'file',id:'intake-camera',accept:'image/*',capture:'environment',style:{display:'none'},onChange:pick}),
          h('button',{type:'button',className:'btn btn-primary',onClick:()=>document.getElementById('intake-camera').click()},'📷 Take a photo of the invoice')),
        h('div',{className:'help-note',style:{marginTop:14}},
          'The invoice is read in your browser — nothing is uploaded anywhere. GSTIN, invoice number, date and amount are picked up automatically and matched against your vendor master. Scanned invoices and photos go through OCR, which takes a few seconds longer.'),
        h('div',{className:'modal-actions'},
          h('button',{className:'btn btn-ghost',onClick:onManual},'Skip — enter manually'),
          h('button',{className:'btn btn-ghost',onClick:onClose},'Cancel'))),

      stage==='busy'&&h('div',{style:{padding:'26px 0',textAlign:'center'}},
        h('div',{className:'spinner'}),
        h('div',{style:{fontSize:13.5,color:'var(--text)',marginTop:16}},msg||'Working…'),
        h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:6}},file?file.name:''),
        h('div',{className:'modal-actions'},h('button',{className:'btn btn-ghost',onClick:onClose},'Cancel'))),

      stage==='error'&&h('div',null,
        h('div',{className:'empty-state'},h('div',{className:'empty-icon'},'⚠'),
          h('div',{className:'empty-title'},'Could not read that file'),
          h('div',{className:'empty-sub'},err)),
        h('div',{className:'modal-actions'},
          h('button',{className:'btn btn-ghost',onClick:()=>{setStage('pick');setErr('')}},'Try another file'),
          h('button',{className:'btn btn-primary',onClick:onManual},'Enter manually'))),

      stage==='review'&&data&&h('div',null,
        h('div',{className:'intake-match '+(data.vendorId?'ok':'new')},
          h('div',{style:{fontSize:11,letterSpacing:'.12em',textTransform:'uppercase',color:'var(--text3)',marginBottom:5}},
            data.vendorId?'Matched by '+data.matchBy:'No vendor match'),
          h('div',{style:{fontSize:15,color:'var(--text)',fontWeight:600}},
            data.vendorId?vendors.find(v=>v.id===data.vendorId).name:(data.vendorName||'Unknown supplier')),
          h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:3}},
            data.gst?'GSTIN '+data.gst+(data.conf.gst==='high'?' · checksum valid':' · checksum failed, verify'):'No GSTIN found on the invoice'),
          !data.vendorId&&h('label',{className:'gate-remember',style:{marginTop:12,marginBottom:0}},
            h('input',{type:'checkbox',checked:newVendor,onChange:e=>setNewVendor(e.target.checked)}),
            h('div',null,h('div',{className:'t'},'Add this supplier to the vendor master'),
              h('div',{className:'s'},'Creates a vendor record with the name, GSTIN and contact read from this invoice.')))),
        h('div',{className:'form-row cols2'},field('Supplier name','vendorName'),field('GSTIN','gst')),
        h('div',{className:'form-row cols3'},
          h('div',{className:'form-group',key:'docNature'},
            h('label',null,'Doc Nature'),
            h('select',{className:'form-control',value:data.docNature||'Tax Invoice',onChange:e=>set('docNature',e.target.value)},
              VENDOR_DOC_NATURES.map(o=>h('option',{key:o,value:o},o)))
          ),
          field(isPI?'PI no.':'Invoice no.','invoiceNo'),
          field(isPI?'PI date':'Invoice date','invoiceDate','date')
        ),
        h('div',{className:'form-row cols3'},
          field('Booking date','bookingDate','date'),field('Due date','dueDate','date'),
          h('div',{className:'form-group',key:'category'},
            h('label',null,'Ledger *'),
            h('select',{className:'form-control',value:data.category||'',onChange:e=>set('category',e.target.value)},
              h('option',{value:''},'— Select Ledger —'),
              withBizCategories(['Purchase of Cosmetic','Housekeeping','Equipment','Utilities','Rent','DG Rent','Drycleaning Expenses','Professional Fee','Staff Room Rent','Royalty','Electricity Expenses','Water Expenses','Uniform Expenses','Telephone & Internet Expenses','Maintenance Expenses','Marketing','Other'],salonId).map(c=>h('option',{key:c,value:c},c)))
          )
        ),
        h('div',{className:'form-row cols3'},field('Taxable value','taxable','number'),field('IGST','igst','number'),field('CGST','cgst','number')),
        h('div',{className:'form-row cols3'},field('SGST','sgst','number'),field('Freight','freight','number'),field('Round off','roundOff','number')),
        h('div',{className:'form-row cols3'},field((isPI?'PI total':'Invoice total')+' ₹','amount','number'),field('Phone','phone'),field('Email','email')),
        data.aiNotes&&h('div',{className:'help-note',style:{borderLeft:'3px solid var(--orange)',marginBottom:12}},'Note from the AI: '+data.aiNotes),
        (function(){
          const parts=(Number(data.taxable)||0)+(Number(data.cgst)||0)+(Number(data.sgst)||0)+(Number(data.igst)||0)+(Number(data.freight)||0)+(Number(data.roundOff)||0);
          const tot=Number(data.amount)||0;
          if(!data.taxable||!tot)return null;
          const diff=Math.abs(parts-tot);
          return h('div',{className:'help-note',style:{borderLeft:'3px solid '+(diff<=2?'var(--green)':'var(--orange)'),marginBottom:12}},
            diff<=2?'Taxable value plus GST and round off equals the '+(isPI?'PI':'invoice')+' total — the bill ties.'
                   :'Taxable value plus GST and round off comes to ₹'+Math.round(parts).toLocaleString('en-IN')+', but the total reads ₹'+Math.round(tot).toLocaleString('en-IN')+'. Difference of ₹'+Math.round(diff).toLocaleString('en-IN')+' — check for freight or a missed line.');
        })(),
        h('div',{style:{marginTop:6}},
          h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setShowRaw(!showRaw)},showRaw?'Hide extracted text':'Show extracted text'),
          showRaw&&h('pre',{className:'rawbox'},data.raw.slice(0,4000))),
        h('div',{className:'modal-actions'},
          h('button',{className:'btn btn-ghost',onClick:()=>setStage('pick')},'Attach a different file'),
          h('button',{className:'btn btn-primary',onClick:use},'Use these details')))
    ));
}

// Every sheet available under an outlet, and the icon/label shown for it. Module-level (not
// recreated per-render) since it's pure static data — also lets the permission-redirect effect
// in App() reference it safely before the logged-out early return, which a hook can't do with a
// same-named local const declared after that return.
// ── Import Center — a single, professional-looking landing page for every template download
// and data import in the app, instead of each one being scattered inside its own working sheet.
// The actual upload/parsing logic stays where it belongs (each sheet already knows how to
// validate and reconcile its own import against its own data), so this is a directory + one-
// click jump to the right screen, not a duplicate of six different bespoke import pipelines.
function ImportCenter({salon,onNavTab}={}){
  const CARDS=[
    {icon:'🧑‍💼',title:'Employee / Staff Master Import',desc:'Bulk-add employees straight into Master Salary — download the template, fill it in, then upload it from Master Salary.',tab:'master-salary',cta:'Go to Master Salary'},
    {icon:'🏭',title:'Vendor Invoice Import',desc:'Bulk-import vendor invoices with amounts, dates, and ledgers into Vendor Sheet.',tab:'vendors',cta:'Go to Vendor Sheet'},
    {icon:'🏆',title:'Membership / Incentive Rule C Import',desc:'Bulk-load target multipliers and incentive rates for Rule C into Incentive Working.',tab:'incentive-working',cta:'Go to Incentive Working'},
    {icon:'📥',title:'Collection Reco Import',desc:'Import daily Cash/Card/UPI/Wallet/District/Luzo/Online collection figures against Cradlee for reconciliation.',tab:'collection',cta:'Go to Collection Reco'},
    {icon:'🏦',title:'Bank Statement Import',desc:'Import a bank statement (per-bank column template) for classification, reconciliation, and Settle Pay.',tab:'bank-statement',cta:'Go to Bank Statement'},
    {icon:'📝',title:'Staff Work Report Import',desc:'Bulk-import daily service/target achievement figures used to compute Daily Incentive.',tab:'incentive-working',cta:'Go to Incentive Working'},
    {icon:'🗂️',title:'Previous Months P&L Import',desc:'Bulk-load historical monthly P&L figures for months entered before this tool was in use.',tab:'previous-pnl',cta:'Go to Previous Months P&L'},
  ];
  return React.createElement('div',{className:'fade-in'},
    React.createElement('div',{className:'section-header'},
      React.createElement('div',null,React.createElement('div',{className:'page-title'},'Import Center'),
        React.createElement('div',{className:'page-sub'},'Every template download and bulk import in one place — '+(salon?salon.name.split('—')[0].trim():'this outlet'))),
    ),
    React.createElement('div',{style:{background:'rgba(74,158,255,0.06)',border:'1px solid rgba(74,158,255,0.18)',borderRadius:'var(--r)',padding:'10px 14px',marginBottom:16,fontSize:12,color:'var(--blue)'}},
      'Each card below opens the actual working sheet, where you\u2019ll find both "Download Template" and "Upload" right there — the import itself needs that sheet\u2019s own preview and validation, so it always happens next to the data it affects.'
    ),
    React.createElement('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:14,marginBottom:16}},
      CARDS.map(c=>React.createElement('div',{key:c.title,className:'card',style:{display:'flex',flexDirection:'column',gap:10}},
        React.createElement('div',{style:{fontSize:26}},c.icon),
        React.createElement('div',{style:{fontWeight:700,fontSize:14,color:'var(--text)'}},c.title),
        React.createElement('div',{style:{fontSize:12,color:'var(--text3)',lineHeight:1.5,flex:1}},c.desc),
        React.createElement('button',{className:'btn btn-primary btn-sm',style:{alignSelf:'flex-start'},onClick:()=>onNavTab&&onNavTab(c.tab)},c.cta+' →')
      )),
      React.createElement('div',{className:'card',style:{display:'flex',flexDirection:'column',gap:10,background:'var(--bg3)'}},
        React.createElement('div',{style:{fontSize:26}},'🏪'),
        React.createElement('div',{style:{fontWeight:700,fontSize:14,color:'var(--text)'}},'Outlet / Salon Import'),
        React.createElement('div',{style:{fontSize:12,color:'var(--text3)',lineHeight:1.5,flex:1}},'Bulk-add new outlets across the whole business — this isn\u2019t specific to one outlet, so it lives on Master Sheet in the main sidebar rather than in here.'),
        React.createElement('div',{style:{fontSize:11.5,color:'var(--text3)',fontStyle:'italic'}},'Open Master Sheet from the sidebar → + Add Salon → Import')
      )
    )
  );
}

// Color-coded by functional group (matches each tab's own `group` field below) so the tab bar
// is scannable at a glance — Front Desk vs Payroll & HR vs Money vs Reports all read as distinct
// color clusters instead of one long undifferentiated row of icons.
const SALON_TAB_GROUP_COLORS={
  'Overview':'var(--blue)',
  'Today':'var(--teal)',
  'Staff & Pay':'var(--purple)',
  'Money':'var(--green)',
  'Bank':'var(--green)',
  'Reports':'var(--orange)',
  'Tools':'var(--text3)'
};
// RGB triplets matching the hex each var() above resolves to — needed so the tab-bar CSS can
// build rgba() glows/washes per tab group (rgba() can't extract components back out of a var()
// that's already a color, so the triplet has to be supplied alongside it).
const SALON_TAB_GROUP_COLORS_RGB={
  'Overview':'74,158,255',
  'Today':'78,205,196',
  'Staff & Pay':'139,127,232',
  'Money':'76,175,125',
  'Bank':'76,175,125',
  'Reports':'255,159,67',
  'Tools':'140,150,170'
};
// Owner / Reviewer: reports-only accounts — only these outlet sheets (also used by Help & Guide to
// decide which training videos a person sees).
const REPORTS_ONLY_ROLES=['Owner','Reviewer'];
const REPORTS_ONLY_TAB_IDS=['outlet-dashboard','outlet-pnl','previous-pnl','fin-statements','reports','collection','collection-sheet','due-dates','audit-log'];
// Sheets of one outlet — salon-only / restaurant-only sheets (biz) appear only on that kind of outlet.
// Billing done in another software (Master → outlet → Software used for Billing): no Appointments, Billing, Clients or Inventory here.
const BILL_SOFT_TABS=['appointments','billing','clients','inventory'];
function salonTabsFor(sn){const k=sn&&sn.businessType==='Restaurant'?'restaurant':'salon';const other=typeof billSoftIsOther==='function'&&billSoftIsOther(sn);
  return SALON_TABS.filter(t=>(!t.biz||t.biz===k)&&!(other&&BILL_SOFT_TABS.includes(t.id)));}
// Listed in menu order, one section after another (SALON_MENU_GROUPS). The outlet's side menu
// shows these sections; Tools (rarely used) starts folded.
const SALON_TABS=[
  {id:'outlet-dashboard',label:'Dashboard',icon:'📊',group:'Overview'},
  {id:'appointments',label:'Appointments',icon:'📅',group:'Today',biz:'salon'},
  {id:'billing',label:'Billing',icon:'🧾',group:'Today',biz:'salon'},
  {id:'clients',label:'Clients',icon:'👥',group:'Today',biz:'salon'},
  {id:'daily-sales',label:'Daily Sales & Exp.',icon:'💵',group:'Today'},
  {id:'inventory',label:'Inventory',icon:'📦',group:'Today',biz:'salon'},
  {id:'attendance',label:'Attendance',icon:'✅',group:'Staff & Pay'},
  {id:'daily-incentive',label:'Daily Incentive',icon:'🎯',group:'Staff & Pay'},
  // Shown for restaurants too: P&L can't be marked Final until Incentive Working is locked, even in a
  // month (or an outlet) with no incentive — so every outlet needs the sheet to lock it.
  {id:'incentive-working',label:'Incentive Working',icon:'🏆',group:'Staff & Pay'},
  {id:'service-charge',label:'Service Charge',icon:'🍽',group:'Staff & Pay',biz:'restaurant'},
  {id:'advance',label:'Advances',icon:'💳',group:'Staff & Pay'},
  {id:'penalty',label:'Penalties',icon:'⚠️',group:'Staff & Pay'},
  {id:'salary-working',label:'Salary Working',icon:'📋',group:'Staff & Pay'},
  {id:'master-salary',label:'Master Salary',icon:'💰',group:'Staff & Pay'},
  {id:'collection',label:'Collection Summary',icon:'📥',group:'Money',biz:'salon'},
  {id:'collection-sheet',label:'Collection Reco',icon:'📊',group:'Money',biz:'salon'},
  {id:'collection-checks',label:'Collection Checks',icon:'🔎',group:'Money',biz:'salon'},
  {id:'aggregators',label:'Swiggy, Zomato & Other Apps',icon:'🛵',group:'Money',biz:'restaurant'},
  {id:'food-cost',label:'Food Cost',icon:'🍳',group:'Money',biz:'restaurant'},
  {id:'vendors',label:'Vendors',icon:'🏭',group:'Money'},
  {id:'due-dates',label:'Due Dates',icon:'📌',group:'Money'},
  {id:'vendor-checks',label:'Payables & Checks',icon:'📋',group:'Money'},
  {id:'recurring-expenses',label:'Recurring Expenses',icon:'🔁',group:'Money'},
  {id:'fixed-assets',label:'Fixed Assets',icon:'🏢',group:'Money'},
  {id:'bank-upload',label:'Upload Statement',icon:'⬆',group:'Bank'},
  {id:'bank-statement',label:'Mapping',icon:'🧩',group:'Bank'}, // id kept: links, permissions and saved settings use it
  {id:'bank-payment',label:'Bank Payment Template',icon:'🏧',group:'Bank'},
  {id:'outlet-pnl',label:'P&L (Monthly)',icon:'📈',group:'Reports'},
  {id:'previous-pnl',label:'Previous Months P&L',icon:'🗂️',group:'Reports'},
  {id:'fin-statements',label:'Financial Statements',icon:'📑',group:'Reports'},
  {id:'reports',label:'Reports',icon:'📇',group:'Reports'},
  {id:'tally-export',label:'Tally Export',icon:'🔄',group:'Tools'},
  {id:'import-center',label:'Import Center',icon:'📥',group:'Tools'},
  {id:'audit-log',label:'Audit Log',icon:'🕵',group:'Tools'},
];
const SALON_MENU_GROUPS=['Overview','Today','Staff & Pay','Money','Bank','Reports','Tools'];
// ── Sheet groups: related sheets share one menu entry and open as sub-tabs of it. Every sheet keeps
// its own id, screen, data and per-sheet permission, so links, alerts, Ctrl+K and "open this sheet"
// still reach it (inside its group). Where a user may open only one sheet of a group, the menu shows
// that sheet under its own name. section = where the group sits in the side menu. ──
const SALON_SHEET_GROUPS=[
  {id:'g-salary',label:'Salary',icon:'📋',section:'Staff & Pay',tabs:['salary-working','master-salary']},
  {id:'g-incentive',label:'Incentive',icon:'🏆',section:'Staff & Pay',tabs:['incentive-working','daily-incentive','service-charge']},
  {id:'g-recover',label:'Advances & Penalties',icon:'💳',section:'Staff & Pay',tabs:['advance','penalty']},
  {id:'g-collection',label:'Collection',icon:'📥',section:'Money',tabs:['collection','collection-sheet','collection-checks']},
  {id:'g-vendors',label:'Vendors',icon:'🏭',section:'Money',tabs:['vendors','vendor-checks','recurring-expenses','fixed-assets']},
  {id:'g-bank',label:'Bank',icon:'🏦',section:'Bank',tabs:['bank-upload','bank-statement','bank-payment']},
  {id:'g-pnl',label:'P&L',icon:'📈',section:'Reports',tabs:['outlet-pnl','previous-pnl','fin-statements']},
  {id:'g-reports',label:'Reports',icon:'📇',section:'Reports',tabs:['reports','due-dates']},
  {id:'g-tools',label:'Tools',icon:'🧰',section:'Tools',tabs:['tally-export','import-center','audit-log']},
];
const SHEET_GROUP_OF={};SALON_SHEET_GROUPS.forEach(g=>g.tabs.forEach(id=>{SHEET_GROUP_OF[id]=g;}));
// The menu entries for the sheets a user may open, in menu order: {key,label,icon,group,tabs:[sheets]}.
function sheetMenuEntries(visible){
  const idx=id=>SALON_TABS.findIndex(t=>t.id===id);const out=[];const seen=new Set();
  (visible||[]).forEach(t=>{
    const g=SHEET_GROUP_OF[t.id];
    if(!g){out.push({key:t.id,label:t.label,icon:t.icon,group:t.group,tabs:[t],ord:idx(t.id)});return;}
    if(seen.has(g.id))return;seen.add(g.id);
    const kids=g.tabs.map(id=>visible.find(x=>x.id===id)).filter(Boolean);
    if(kids.length===1){const k=kids[0];out.push({key:k.id,label:k.label,icon:k.icon,group:k.group,tabs:kids,ord:idx(k.id)});return;}
    out.push({key:g.id,label:g.label,icon:g.icon,group:g.section,tabs:kids,ord:idx(kids[0].id)});
  });
  return out.sort((a,b)=>a.ord-b.ord);
}
// Bank → Upload / Bank Statement: one screen in two views. Declared here, not inside App, so the
// screen isn't rebuilt (losing what was typed) every time App redraws.
function BankUploadTab(p){return React.createElement(BankStatement,{...p,view:'upload'});}
// Bank Statement and Reconcile on one page: a switch at the top picks All lines or To map / reconcile.
// Each side is the original screen, mounted alone, so neither works on stale lines from the other.
let BANK_MODE_ONCE=null; // set when an old Reconcile link is followed
function BankMappingPage(p){
  const h=React.createElement;const sid=p.salon&&p.salon.id;
  const [mode,setMode]=useState(()=>{const m=p.startMode||BANK_MODE_ONCE||'lines';BANK_MODE_ONCE=null;return m;});
  const sv=typeof storeVersion==='function'?storeVersion():0;
  const todo=useMemo(()=>{try{return sid!=null&&typeof rcBuild==='function'?rcBuild(sid,null).items.length:null;}catch(e){return null;}},[sid,mode,sv]);
  const nav=id=>{if(id==='bank-statement'){setMode('lines');return;}if(id==='bank-reconcile'){setMode('map');return;}if(p.onNavTab)p.onNavTab(id);};
  const B=(m,label)=>h('button',{type:'button',role:'tab','aria-selected':mode===m,className:'bank-mode'+(mode===m?' active':''),onClick:()=>setMode(m)},label);
  return h(React.Fragment,null,
    h('div',{className:'bank-mode-bar',role:'tablist','aria-label':'Bank Statement view'},
      B('lines','📋 All lines'),B('map',h(React.Fragment,null,'🔁 To map / reconcile',todo?h('span',{className:'bank-mode-n'},todo):null)),B('checks','📊 Checks'),B('setup','⚙ Setup & history'),
      typeof TallyBankSendButton==='function'&&sid!=null?h(TallyBankSendButton,{sid}):null),
    mode==='map'?h(BankReconcileSheet,{...p,onNavTab:nav}):mode==='checks'&&typeof BankChecksPanel==='function'?h(BankChecksPanel,{sid,salon:p.salon}):mode==='setup'?h(BankMappingSetup,{sid,onNavTab:nav}):h(BankStatement,{...p,view:'lines',onNavTab:nav}));
}
// Mapping → ⚙ Setup & history: what mapping depends on, in one place (each is the original panel).
function BankMappingSetup({sid,onNavTab}){
  const h=React.createElement;const [k,setK]=useState(0);const re=()=>setK(x=>x+1);
  const S=(title,sub,body)=>h('div',{className:'card',style:{marginBottom:14}},h('div',{style:{fontWeight:700,fontSize:14,marginBottom:2}},title),sub&&h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:10}},sub),body);
  const has=n=>typeof window[n]==='function';
  return h('div',{key:k},
    h('div',{className:'page-title',style:{marginBottom:10}},'Mapping setup & history'),
    typeof BankAutomationPanel==='function'?h(BankAutomationPanel,{sid,onNavTab}):null,
    S('👥 Regular payees not set up yet','Paid 2+ times but not a vendor or employee — add them so their next payments match as Sure (by name, IFSC and account).',has('RcPayeeSetup')?h(RcPayeeSetup,{sid,onDone:re}):'—'),
    S('📏 Bank rules and own accounts','Rules for lines like rent, charges or card settlements, and your own accounts for transfers, are kept in the mapping pop-up.',
      h('button',{className:'btn btn-ghost btn-sm',onClick:()=>onNavTab&&onNavTab('bank-statement')},'Open All lines → 🔍 Review / exceptions')),
    S('🏦 Loans','EMIs are split into interest and principal using these.',has('RcLoans')?h(RcLoans,{sid,onNavTab}):'—'),
    has('BlLedgerManager')&&typeof blOn==='function'&&blOn(sid)?S('📒 Tally ledgers','Ledgers each bank line goes to in the Tally export.',h(BlLedgerManager,{sid})):null,
    S('↶ Recent mapping changes','Undo any mapping made in Reconcile or with ✓ in All lines.',has('RcRecent')?h(RcRecent,{sid,onDone:re}):'—'));
}
function BankStatementTab(p){return React.createElement(BankMappingPage,p);}
function BankReconcileRoute(p){return React.createElement(BankMappingPage,{...p,startMode:'map'});}
function sheetEntryMatches(e,q){return !q||e.label.toLowerCase().includes(q)||e.tabs.some(t=>t.label.toLowerCase().includes(q));}
// The sub-tab last used in each group, so the menu entry reopens it.
const SHEET_SUB_KEY='sos_sheet_sub';
function sheetSubMemo(){try{const v=JSON.parse(localStorage.getItem(SHEET_SUB_KEY)||'{}');return v&&typeof v==='object'?v:{};}catch(e){return{};}}
function sheetSubRemember(id){const g=SHEET_GROUP_OF[id];if(!g)return;try{const m=sheetSubMemo();if(m[g.id]!==id){m[g.id]=id;localStorage.setItem(SHEET_SUB_KEY,JSON.stringify(m));}}catch(e){}}
function sheetEntryTarget(e,current){if(e.tabs.some(t=>t.id===current))return current;const m=sheetSubMemo()[e.key];return(e.tabs.find(t=>t.id===m)||e.tabs[0]).id;}
// ── 🔔 Alerts bell (automation phase 2) — the open alerts from the nightly server check, for the
// outlets this person can see. Refreshes every 5 minutes, on window focus, and after "Run checks
// now"; an alert already fixed on this device is hidden until the next run closes it. ──
function AlertsBell({user,salons,onOpen}){
  const h=React.createElement;
  const {success,error:toastError}=useToast();
  const [alerts,setAlerts]=useState(null); // null = not loaded / not available
  const [open,setOpen]=useState(false);
  const [tick,setTick]=useState(0);
  const [sev,setSev]=useState(null); // panel filter: urgent / warn / info / all (null = urgent if any, else all)
  const [allOutlets,setAllOutlets]=useState(false);
  const load=useCallback(async()=>{
    try{setAlerts(await loadOpenAlerts());}catch(e){setAlerts(prev=>prev||null);}
  },[]);
  useEffect(()=>{
    load();
    const t=setInterval(load,5*60*1000);
    const tick=setInterval(()=>setTick(x=>x+1),60*1000);
    const onFocus=()=>load();
    window.addEventListener('focus',onFocus);window.addEventListener('salonos-alerts-refresh',onFocus);
    return()=>{clearInterval(t);clearInterval(tick);window.removeEventListener('focus',onFocus);window.removeEventListener('salonos-alerts-refresh',onFocus);};
  },[load,user&&user.id]);
  useEffect(()=>{if(open)load();},[open]);
  // Checking whether each alert is already fixed works out every outlet's dues (salary, PF/ESI,
  // TDS …) — about 2 s. Do it when the alerts load, once a minute, and when the bell is opened,
  // not on every redraw of the screen around it.
  const visibleAll=useMemo(()=>alerts===null?null:alerts.filter(a=>(a.outlet_id==null?user&&user.role==='Super Admin':userCanSeeOutlet(user,a.outlet_id))&&!alertFixedLocally(a)),
    [alerts,tick,open,user&&user.id,user&&user.role]);
  if(alerts===null)return null;
  const visible=visibleAll.slice();
  const rank={urgent:0,warn:1,info:2};
  visible.sort((a,b)=>(a.severity in rank?rank[a.severity]:1)-(b.severity in rank?rank[b.severity]:1)||String(b.created_at).localeCompare(String(a.created_at)));
  // Inside an outlet the bell speaks of that outlet (plus alerts for all outlets); "All outlets" widens it.
  const navNow=window.__salonosNav||{};const hereId=navNow.activePage==='salon'&&navNow.selectedSalon?String(navNow.selectedSalon.id):null;
  const scoped=hereId&&!allOutlets?visible.filter(a=>a.outlet_id==null||String(a.outlet_id)===hereId):visible;
  const urgent=scoped.filter(a=>a.severity==='urgent').length;
  const sevOf=a=>a.severity==='urgent'?'urgent':a.severity==='info'?'info':'warn';
  const counts={urgent,warn:scoped.filter(a=>sevOf(a)==='warn').length,info:scoped.filter(a=>sevOf(a)==='info').length};
  const sevNow=sev||(urgent?'urgent':'all');
  const shown=sevNow==='all'?scoped:scoped.filter(a=>sevOf(a)===sevNow);
  const salonOf=id=>(salons||[]).find(s=>Number(s.id)===Number(id));
  const groups=[];
  shown.forEach(a=>{const k=a.outlet_id==null?'all':String(a.outlet_id);let g=groups.find(x=>x.k===k);if(!g){g={k,name:a.outlet_id==null?'All outlets':((salonOf(a.outlet_id)||{}).name||('Outlet '+a.outlet_id)).split('—')[0].trim(),items:[]};groups.push(g);}g.items.push(a);});
  const done=async(a)=>{
    try{await resolveAlert(a.id);setAlerts(list=>(list||[]).filter(x=>x.id!==a.id));success('Marked done');}
    catch(e){toastError((e&&e.message)||'Could not close this alert');}
  };
  const dot=sev=>h('span',{style:{width:8,height:8,borderRadius:'50%',flexShrink:0,marginTop:6,background:sev==='urgent'?'var(--red)':sev==='info'?'var(--accent)':'var(--orange)'}});
  return h(React.Fragment,null,
    // Badge: the number of URGENT alerts (red); only a small dot when there are just non-urgent ones.
    h('button',{className:'topbar-icon-btn',title:scoped.length?((hereId&&!allOutlets?'This outlet: ':'')+urgent+' urgent · '+counts.warn+' need attention · '+counts.info+' for information'):'No alerts',
      'aria-label':'Alerts','aria-expanded':open,onClick:()=>{setOpen(o=>!o);setSev(null);setAllOutlets(false);},style:{position:'relative'}},
      h('span',{style:{fontSize:15,lineHeight:1}},'🔔'),
      urgent>0?h('span',{style:{position:'absolute',top:-6,right:-6,minWidth:18,height:18,borderRadius:9,padding:'0 5px',fontSize:10.5,fontWeight:700,lineHeight:'18px',textAlign:'center',color:'#fff',background:'var(--red)'}},urgent>99?'99+':urgent)
        :scoped.length>0&&h('span',{style:{position:'absolute',top:-2,right:-2,width:9,height:9,borderRadius:'50%',background:'var(--orange)',border:'2px solid var(--bg2)'}})),
    open&&h(React.Fragment,null,
      h('div',{style:{position:'fixed',inset:0,zIndex:998},onClick:()=>setOpen(false)}),
      h('div',{role:'dialog','aria-label':'Alerts',style:{position:'fixed',top:56,right:12,width:'min(430px, calc(100vw - 24px))',maxHeight:'calc(100vh - 80px)',overflowY:'auto',zIndex:999,
        background:'var(--bg2)',border:'1px solid var(--border)',borderRadius:12,boxShadow:'0 12px 32px rgba(0,0,0,.18)'}},
        h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 14px',borderBottom:'1px solid var(--border)',position:'sticky',top:0,background:'var(--bg2)'}},
          h('div',{style:{fontWeight:700,fontSize:14}},'Alerts',visible.length?' ('+visible.length+')':''),
          h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(false),'aria-label':'Close'},'✕')),
        visible.length>0&&h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',padding:'8px 14px',borderBottom:'1px solid var(--border)'}},
          [['urgent','Urgent',counts.urgent,'var(--red)'],['warn','Needs attention',counts.warn,'var(--orange)'],['info','FYI',counts.info,'var(--accent)'],['all','All',scoped.length,'var(--text2)']].map(([k,l,n,c])=>
            h('button',{key:k,type:'button',className:'tab-group-chip'+(sevNow===k?' on':''),style:{'--tabc':c},onClick:()=>setSev(k)},l+' '+n)),
          hereId&&h('label',{style:{marginLeft:'auto',fontSize:12,display:'flex',gap:5,alignItems:'center',color:'var(--text2)'}},
            h('input',{type:'checkbox',checked:allOutlets,onChange:e=>setAllOutlets(e.target.checked)}),'All outlets')),
        visible.length>0&&!shown.length&&h('div',{style:{padding:'20px 16px',textAlign:'center',color:'var(--text3)',fontSize:12.5}},'Nothing here. Pick another filter above.'),
        !visible.length&&h('div',{style:{padding:'28px 16px',textAlign:'center',color:'var(--text3)',fontSize:13}},'✓ All clear — nothing needs attention right now.',
          h('div',{style:{fontSize:11.5,marginTop:6}},'The server checks every night at 9 PM.')),
        groups.map(g=>h('div',{key:g.k},
          h('div',{style:{fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'.04em',color:'var(--text3)',padding:'10px 14px 4px'}},g.name),
          g.items.map(a=>h('div',{key:a.id,style:{display:'flex',gap:10,padding:'8px 14px 10px',borderBottom:'1px solid var(--border)'}},
            dot(a.severity),
            h('div',{style:{flex:1,minWidth:0}},
              h('div',{style:{fontSize:13,fontWeight:600,color:'var(--text)'}},String(a.title||'').replace(/^[^:]+:\s*/,'')),
              a.body&&h('div',{style:{fontSize:12,color:'var(--text2)',whiteSpace:'pre-line',marginTop:2}},a.body),
              h('div',{style:{display:'flex',gap:6,marginTop:6}},
                a.kind==='backup'&&h('button',{className:'btn btn-ghost btn-sm',onClick:async()=>{try{await downloadCloudBackupFile(null);success('Backup file saved — keep it outside SalonOS.');setAlerts(list=>(list||[]).filter(x=>x.id!==a.id));}catch(e){toastError('Download failed: '+(e.message||'network error'));}}},'⬇ Download backup file'),
                a.tab&&a.outlet_id!=null&&salonOf(a.outlet_id)&&h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{setOpen(false);onOpen(salonOf(a.outlet_id),a.tab);}},'Open'),
                h('button',{className:'btn btn-ghost btn-sm',onClick:()=>done(a)},'Mark done')))))))))
  );
}
// ── 💬 Ask SalonOS (automation phase 4) — a question about one outlet, answered by the AI from a
// summary of the sheets this person can see there (askContextFor, js/13-pnl.js). ──
function AskSalonOS({user,salons,currentSalonId}){
  const h=React.createElement;
  const [open,setOpen]=useState(false);
  const [sid,setSid]=useState(null);
  const [q,setQ]=useState('');
  const [busy,setBusy]=useState(false);
  const [log,setLog]=useState([]); // [{q,answer,basis,error}]
  const outletId=sid!=null?sid:(currentSalonId!=null?currentSalonId:(salons[0]&&salons[0].id));
  const ask=async()=>{
    const question=q.trim();if(!question||busy||outletId==null)return;
    setBusy(true);
    try{
      const res=await aiCall('ask',{question,outlet:String((salons.find(s=>String(s.id)===String(outletId))||{}).name||''),context:askContextFor(user,outletId)});
      setLog(l=>[...l,{q:question,answer:res.answer,basis:res.basis}]);setQ('');
    }catch(e){setLog(l=>[...l,{q:question,error:e.message}]);}
    setBusy(false);
  };
  const examples=['What were total sales last month vs the month before?','Which vendor invoices are overdue?','पिछले महीने कौन सा खर्च सबसे ज़्यादा बढ़ा?'];
  return h(React.Fragment,null,
    h('button',{className:'topbar-icon-btn',title:'Ask SalonOS a question about an outlet',onClick:()=>setOpen(o=>!o)},h('span',{style:{fontSize:15,lineHeight:1}},'💬'),h('span',{className:'lbl-full'},'Ask')),
    open&&h(React.Fragment,null,
      h('div',{style:{position:'fixed',inset:0,zIndex:998},onClick:()=>setOpen(false)}),
      h('div',{role:'dialog','aria-label':'Ask SalonOS',style:{position:'fixed',top:56,right:12,width:'min(460px, calc(100vw - 24px))',maxHeight:'calc(100vh - 80px)',display:'flex',flexDirection:'column',zIndex:999,
        background:'var(--bg2)',border:'1px solid var(--border)',borderRadius:12,boxShadow:'0 12px 32px rgba(0,0,0,.18)'}},
        h('div',{style:{display:'flex',alignItems:'center',gap:8,padding:'12px 14px',borderBottom:'1px solid var(--border)'}},
          h('div',{style:{fontWeight:700,fontSize:14}},'💬 Ask SalonOS'),
          h('select',{className:'form-control',style:{width:'auto',marginLeft:'auto',fontSize:12,padding:'4px 8px'},value:outletId==null?'':outletId,onChange:e=>setSid(e.target.value)},
            salons.map(s=>h('option',{key:s.id,value:s.id},String(s.name||'').split('—')[0].trim()))),
          h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(false),'aria-label':'Close'},'✕')),
        h('div',{style:{flex:1,overflowY:'auto',padding:'10px 14px',fontSize:13,lineHeight:1.6}},
          !log.length&&h('div',{style:{color:'var(--text3)',fontSize:12.5}},'Ask in English or Hindi about sales, expenses, staff, attendance, vendor invoices or the bank statement of this outlet. Try:',
            examples.map((x,i)=>h('div',{key:i},h('button',{className:'btn btn-ghost btn-sm',style:{marginTop:6,textAlign:'left',whiteSpace:'normal'},onClick:()=>setQ(x)},x)))),
          log.map((m,i)=>h('div',{key:i,style:{marginBottom:12}},
            h('div',{style:{fontWeight:600,color:'var(--accent)'}},m.q),
            m.error?h('div',{style:{color:'var(--orange)'}},m.error)
              :h(React.Fragment,null,h('div',{style:{whiteSpace:'pre-line',color:'var(--text)'}},m.answer),m.basis&&h('div',{style:{fontSize:11,color:'var(--text3)',marginTop:2}},'Based on: '+m.basis))))),
        h('div',{style:{display:'flex',gap:8,padding:'10px 14px',borderTop:'1px solid var(--border)'}},
          h('input',{className:'form-control',value:q,placeholder:'Type your question…',onChange:e=>setQ(e.target.value),onKeyDown:e=>{if(e.key==='Enter')ask();},autoFocus:true}),
          h('button',{className:'btn btn-primary btn-sm'+(busy?' btn-loading':''),disabled:busy||!q.trim(),onClick:ask},busy?'Thinking…':'Ask')),
        h('div',{style:{fontSize:10.5,color:'var(--text3)',padding:'0 14px 10px'}},'Only this outlet’s data you can see is sent to the AI, for this answer only. Check important figures on the sheet itself.'))
    )
  );
}
function App(){
  // Esc closes whatever modal/popup is currently open, app-wide. Every modal in this app already
  // closes when its backdrop (.modal-overlay) is clicked — so rather than wiring an Escape
  // handler into each of the ~57 separate modal call sites individually (easy to miss one, and
  // every future modal would need it added by hand too), this finds the open overlay and
  // triggers a real click on it, reusing whatever close logic that modal already has. If more
  // than one happens to be open at once (a confirm dialog opened from within another modal), the
  // last one in the DOM — the most recently opened, in normal top-to-bottom render order — gets
  // closed first, same as clicking through them would.
  useEffect(()=>{
    const onKeyDown=(e)=>{
      if(e.key!=='Escape')return;
      const overlays=document.querySelectorAll('.modal-overlay');
      if(overlays.length)overlays[overlays.length-1].click();
    };
    document.addEventListener('keydown',onKeyDown);
    return()=>document.removeEventListener('keydown',onKeyDown);
  },[]);
  const [loggedIn,setLoggedIn]=useState(()=>!!sessionStorage.getItem('salonos_user'));
  const [user,setUser]=useState(()=>{try{return JSON.parse(sessionStorage.getItem('salonos_user'))}catch(e){return null}});
  // Backup-overdue reminder — dismissible for the current session only, so it doesn't nag on
  // every single page navigation, but comes back next time the app is opened if still overdue.
  // 14 days is a judgment call, not a hard rule — the point is a real downloaded file exists
  // somewhere outside this browser, not that it's exactly two weeks old.
  const [backupBannerDismissed,setBackupBannerDismissed]=useState(false);
  const backupDaysOverdue=daysSinceLastBackup();
  const backupOverdue=backupDaysOverdue===null||backupDaysOverdue>=14;
  // ── Mobile sidebar drawer — closed by default; a hamburger button (only rendered under 900px
  // via CSS) toggles it open as an off-canvas panel over the content, closed again by picking a
  // nav item or tapping the backdrop. Desktop/tablet widths never see the hamburger or backdrop
  // at all (display:none in the media query), so this has zero effect above 900px. ──
  const [sidebarOpen,setSidebarOpen]=useState(false);
  const closeSidebar=()=>setSidebarOpen(false);
  const [activePage,setActivePage]=useState('dashboard');
  const [selectedSalon,setSelectedSalon]=useState(null);
  useEffect(()=>{if(selectedSalon&&typeof billCollSync==='function'){try{billCollSync(selectedSalon.id);}catch(e){}}},[selectedSalon&&selectedSalon.id]);
  // On-screen “Cradlee” follows the open outlet’s billing software; with no outlet open, the one all outlets share.
  if(typeof setBillSoftNow==='function'){const names=[...new Set((SALONS||[]).map(billSoftName))];setBillSoftNow(selectedSalon?billSoftName(SALONS.find(s=>s.id===selectedSalon.id)||selectedSalon):names.length===1?names[0]:'Cradlee');billSoftPatchExcel();}
  const [salonTab,setSalonTab]=useState('master-salary');
  // Outlet side menu: which sections are folded (remembered on this device; Tools starts folded)
  // and the "Find a sheet" box above it.
  const [menuClosed,setMenuClosed]=useState(()=>{try{const v=JSON.parse(localStorage.getItem('sos_menu_closed'));if(Array.isArray(v))return v;}catch(e){}return['Tools'];});
  const toggleMenuGroup=(g)=>setMenuClosed(prev=>{const next=prev.includes(g)?prev.filter(x=>x!==g):[...prev,g];try{localStorage.setItem('sos_menu_closed',JSON.stringify(next));}catch(e){}return next;});
  const [menuQuery,setMenuQuery]=useState('');
  // With an outlet open, the side menu lists only that outlet; "Change" shows the others again.
  const [outletPicker,setOutletPicker]=useState(false);
  const [dashTab,setDashTab]=useState('overview'); // Master Dashboard: 'overview' | 'compliance'
  // If the sheet currently open stops being accessible to this user (an admin just changed
  // their permissions, or they logged in with an account that never had access to it), move
  // them to the first sheet they can actually see rather than leaving them on a hidden one.
  // Super Admin and legacy accounts with no sheetAccess configured are never redirected — same
  // "sees everything" rule the nav filtering itself uses.
  // Reconcile now lives inside Bank Statement (BankMappingPage): an old address opens it there.
  useEffect(()=>{if(salonTab==='bank-reconcile'){BANK_MODE_ONCE='map';setSalonTab('bank-statement');}},[salonTab]);
  useEffect(()=>{
    if(!user||user.role==='Super Admin')return;
    const oa=(user.sheetAccessByOutlet&&selectedSalon&&user.sheetAccessByOutlet[selectedSalon.id])||user.sheetAccess;
    if(!oa)return;
    const currentAllowed=(oa[sheetPermId(salonTab)]||'View Only')!=='No Access';
    if(currentAllowed)return;
    const firstAllowed=SALON_TABS.find(t=>(oa[sheetPermId(t.id)]||'View Only')!=='No Access');
    if(firstAllowed)setSalonTab(firstAllowed.id);
  },[user,salonTab,selectedSalon]);
  // A salon-only sheet doesn't exist on a restaurant outlet (and the other way round) — opening
  // another kind of outlet while on one lands on its dashboard instead.
  useEffect(()=>{
    if(selectedSalon&&salonTab!=='bank-reconcile'&&!salonTabsFor(selectedSalon).some(t=>t.id===salonTab))setSalonTab('outlet-dashboard'); // bank-reconcile: redirected to Bank Statement above
  },[selectedSalon,salonTab]);
  // Keeps the open sheet visible in the side menu when it changes from somewhere else (Ctrl+K,
  // a dashboard link, the permission redirect above).
  useEffect(()=>{
    const el=document.querySelector('.outlet-menu .nav-item.active');
    if(el)el.scrollIntoView({block:'nearest'});
  },[salonTab,selectedSalon]);
  // Was hardcoded to '2025-26' — defaults to whatever FY today actually falls in, same as the
  // Period Gate, so the Master Dashboard doesn't quietly default to last year's FY forever.
  const [selFY,setSelFY]=useState(()=>pgCurrent().fy);
  const [toasts,setToasts]=useState([]);
  const [cmdOpen,setCmdOpen]=useState(false);
  const [theme,setTheme]=useState(()=>{try{return cachedLocalGet('salonos_theme')||'light'}catch(e){return 'light'}});
  useEffect(()=>{document.body.classList.toggle('light',theme==='light');safeLocalSet('salonos_theme',theme)},[theme]);
  // Auto-backup — every 1 minute while enabled, snapshots all SalonOS data into a dedicated
  // localStorage slot (not a file download, so it doesn't spam the browser's download prompt).
  // Toggled from Master Settings; runs regardless of which page is open since it lives in App.
  const [autoBackupOn,setAutoBackupOn]=useState(()=>{try{return cachedLocalGet('salonos_autobackup_enabled')==='1'}catch(e){return false}});
  useEffect(()=>{safeLocalSet('salonos_autobackup_enabled',autoBackupOn?'1':'0')},[autoBackupOn]);
  const [lastAutoBackup,setLastAutoBackup]=useState(()=>{try{const raw=cachedLocalGet('salonos_autobackup_snapshot');return raw?JSON.parse(raw).savedAt:null;}catch(e){return null}});
  useEffect(()=>{
    if(!autoBackupOn)return;
    const doSnapshot=()=>{
      try{
        const data=collectSalonOSData(true);
        const savedAt=new Date().toISOString();
        safeLocalSet('salonos_autobackup_snapshot',JSON.stringify({savedAt,data}));
        setLastAutoBackup(savedAt);
      }catch(e){}
    };
    const id=setInterval(doSnapshot,60000);
    return ()=>clearInterval(id);
  },[autoBackupOn]);
  const [period,setPeriod]=useState(null);
  const [defaultPeriods,setDefaultPeriods]=useState(()=>pgLoadAll());
  const [gateFor,setGateFor]=useState(null);
  const [showHelp,setShowHelp]=useState(false);
  const [pendingVendorCategory,setPendingVendorCategory]=useState(null);
  const [pendingVendorPaymentDate,setPendingVendorPaymentDate]=useState(null);
  const [salons,setSalons]=useState(SALONS);
  // Every add/edit/delete goes through this instead of setSalons directly — it mutates the
  // shared SALONS array in place (so every other component reading it sees the change
  // immediately on the same re-render, not one tick later) and persists it, in that order,
  // before React state updates — this is what actually makes "Master Sheet" changes show up
  // in every outlet selector throughout the app, which never genuinely worked before.
  const setSalonsAndSync=(updater)=>{
    setSalons(prev=>{
      const next=typeof updater==='function'?updater(prev):updater;
      SALONS.length=0;SALONS.push(...next);
      saveSalonsToStorage(next);
      return next;
    });
  };

  // One-time cleanup: earlier versions of this app shipped with 2 hardcoded sample submissions
  // as the fallback default — meaning the very first time this browser ever loaded the Review
  // Centre, before any real submission existed, those samples got saved as if they were real
  // data. This strips out only those exact entries (matched on ID AND every field, not just the
  // ID) so it can never mistakenly remove a genuine submission that happens to reuse an ID.
  const KNOWN_DUMMY_SUBMISSIONS=[
    {id:'SUB-1001',outletId:2,outlet:'Glow & Co — Sector 18',period:'June 2026',module:'Monthly Operations',submittedBy:'Rahul Mehta',submittedAt:'2026-06-26T18:30:00+05:30',status:'Submitted',remarks:'',reviewedBy:'',reviewedAt:''},
    {id:'SUB-1000',outletId:1,outlet:'Luxe Studio — Connaught Place',period:'May 2026',module:'Payroll & Attendance',submittedBy:'Priya Sharma',submittedAt:'2026-06-05T12:15:00+05:30',status:'Approved',remarks:'Checked and approved.',reviewedBy:'Amit Verma',reviewedAt:'2026-06-06T10:00:00+05:30'}
  ];
  const loadSubmissionsClean=()=>{
    try{
      const stored=JSON.parse(cachedLocalGet('salonos_submissions'))||[];
      return stored.filter(s=>!KNOWN_DUMMY_SUBMISSIONS.some(d=>JSON.stringify(d)===JSON.stringify(s)));
    }catch(e){return []}
  };
  const [submissions,setSubmissions]=useState(loadSubmissionsClean);
  useEffect(()=>{safeLocalSet('salonos_submissions',JSON.stringify(submissions));},[submissions]);
  // App-level state (outlet list, submissions) is read once when the app first loads — before
  // login, so before any cloud data arrived. Re-read it whenever cloud data lands in this browser,
  // or it keeps showing (and later saving back) that older copy.
  const reloadAppLevelData=useCallback(()=>{
    const s=loadSalonsFromStorage();
    SALONS.length=0;SALONS.push(...s);
    setSalons(s);
    setSubmissions(loadSubmissionsClean());
  },[]);

  // Wire toast system
  const addToast=useCallback((msg,type='success',dur=3000,onUndo)=>{
    const id=Date.now()+Math.random();
    setToasts(p=>[...p,{id,msg,type,onUndo}]);
    setTimeout(()=>setToasts(p=>p.map(t=>t.id===id?{...t,leaving:true}:t)),dur);
    setTimeout(()=>setToasts(p=>p.filter(t=>t.id!==id)),dur+220);
  },[]);
  _addToast=addToast;
  const saveActivity=useSaveActivity();
  const cloudStatus=useCloudStatus();
  // ── Live updates from other IDs: bumping dataVersion re-mounts the open screen so it re-reads
  // the fresh data. Held back while this user is mid-edit (typing in the last 5s, a field focused,
  // or a form/modal open) so their work is never yanked away — a banner offers it instead, and it
  // applies by itself as soon as they pause. ──
  const [dataVersion,setDataVersion]=useState(0);
  const _viewRef=useRef({page:null,sid:null});
  _viewRef.current={page:activePage,sid:selectedSalon?selectedSalon.id:null,tab:salonTab};
  const _lastRemountRef=useRef(0);
  // Does a changed key affect the screen open now? Inside an outlet: that outlet's data or shared
  // settings — not another outlet's, and never background logs.
  const _keyShownNow=k=>{
    if(/^salonos_(audit_log|due_snapshot|period_default|sent_)/.test(k))return false;
    const pg=_viewRef.current,m=/_outlet_(\d+)$/.exec(k);
    return !m||!(pg.page==='salon'&&pg.sid!=null)||String(pg.sid)===m[1];
  };
  const [cloudUpdateWaiting,setCloudUpdateWaiting]=useState(false);
  // New-version check: version.json is tiny and fetched uncached; if it names a different
  // version than the one running, offer a one-tap update (held back while edits are still saving).
  const [newVersion,setNewVersion]=useState(null);
  useEffect(()=>{
    if(location.protocol==='file:')return;
    const check=async()=>{
      try{
        const r=await fetch('version.json?t='+Date.now(),{cache:'no-store'});
        if(!r.ok)return;
        const v=(await r.json()).version;
        if(v&&v!==APP_VERSION)setNewVersion(v);
      }catch(e){}
    };
    check();
    const t=setInterval(check,10*60*1000);
    const onVis=()=>{if(document.visibilityState==='visible')check();};
    document.addEventListener('visibilitychange',onVis);
    return()=>{clearInterval(t);document.removeEventListener('visibilitychange',onVis);};
  },[]);
  const updateNow=()=>{
    if(CLOUD_SYNC_ENABLED&&(_cloudDirty.size>0||_cloudPushing>0)){addToast('Finishing saving your changes first — try again in a moment','info');return;}
    window.location.reload();
  };
  // Phone-only chrome: the topbar ⋯ menu and the full-screen "All sheets" picker.
  const [phoneMenuOpen,setPhoneMenuOpen]=useState(false);
  const [modulePickerOpen,setModulePickerOpen]=useState(false);
  const [moduleQuery,setModuleQuery]=useState('');
  const applyCloudUpdatesNow=useCallback(async()=>{
    try{
      const scroller=document.querySelector('.content');
      const top=scroller?scroller.scrollTop:0;
      const applied=await cloudApplyUpdates();
      setCloudUpdateWaiting(false);
      if(!applied.length)return;
      reloadAppLevelData();
      // Re-mount (which resets tabs, filters and scroll) only when a change touches what's on screen:
      // inside an outlet, that outlet's data or shared settings - not another outlet's saves, and
      // never background logs (audit log, due snapshot, a default period, sent-message logs). The
      // data itself is already in this browser, so other screens show it when they next open.
      const shown=applied.filter(_keyShownNow);
      if(!shown.length)return;
      // The front-desk tabs re-read their data in place — no re-mount, so the open view, filters,
      // selection and scroll stay exactly as they are (js/40–43 listen for these events).
      const pg=_viewRef.current;
      if(pg.page==='salon'&&['billing','appointments','clients','inventory'].includes(pg.tab)){
        const detail={sid:pg.sid,keys:shown};
        ['fd-bills-changed','fd-book-changed','fd-clients-changed','fd-data-changed'].forEach(n=>{try{window.dispatchEvent(new CustomEvent(n,{detail}));}catch(e){}});
        return;
      }
      _lastRemountRef.current=Date.now();
      setDataVersion(v=>v+1);
      setTimeout(()=>{const el=document.querySelector('.content');if(el)el.scrollTop=top;},60);
    }catch(e){}
  },[reloadAppLevelData]);
  useEffect(()=>{
    if(!CLOUD_SYNC_ENABLED)return;
    let lastActivity=0,lastTyping=0,waiting=false,waitingSince=0;
    const mark=(e)=>{lastActivity=Date.now();if(e&&(e.type==='keydown'||e.type==='input'))lastTyping=lastActivity;};
    // Another user's saves on the outlet open here wait while this person is using the screen
    // (typing, clicking or scrolling in the last 20 s, or a form open), and the screen re-loads at
    // most once a minute — a colleague working through a sheet used to re-load it on every save, so
    // the screen kept flickering. After 3 minutes of waiting they load at the next 5 s without
    // typing (no form open). Changes to other outlets go in quietly, with no re-load. Nothing is
    // lost while waiting: saves made meanwhile are merged with them.
    const evs=['keydown','input','pointerdown','wheel','touchstart','scroll'];
    evs.forEach(ev=>window.addEventListener(ev,mark,{capture:true,passive:true}));
    const busy=()=>{
      const now=Date.now();
      if(document.querySelector('.modal-overlay'))return true;
      // front-desk tabs refresh in place (nothing moves), so they only wait for typing to stop
      const pg=_viewRef.current;if(pg.page==='salon'&&['billing','appointments','clients','inventory'].includes(pg.tab))return now-lastTyping<5000;
      if(waiting&&now-waitingSince>180000)return now-lastTyping<5000;
      return now-lastActivity<20000||now-_lastRemountRef.current<60000;
    };
    const onUpdates=(e)=>{
      const keys=(e&&e.detail&&e.detail.keys)||[];
      if(keys.length&&!keys.some(_keyShownNow)&&!waiting){applyCloudUpdatesNow();return;}
      if(busy()){if(!waiting){waiting=true;waitingSince=Date.now();}setCloudUpdateWaiting(true);}
      else{waiting=false;applyCloudUpdatesNow();}
    };
    const t=setInterval(()=>{if(waiting&&!busy()){waiting=false;applyCloudUpdatesNow();}},1000);
    window.addEventListener('salonos-cloud-data',onUpdates);
    return()=>{evs.forEach(ev=>window.removeEventListener(ev,mark,{capture:true}));clearInterval(t);window.removeEventListener('salonos-cloud-data',onUpdates);};
  },[applyCloudUpdatesNow]);
  const removeToast=(id)=>{
    setToasts(p=>p.map(t=>t.id===id?{...t,leaving:true}:t));
    setTimeout(()=>setToasts(p=>p.filter(t=>t.id!==id)),220);
  };

  useEffect(()=>{
    const onKey=(e)=>{
      if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='f'){e.preventDefault();setCmdOpen(o=>!o)}
      if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){e.preventDefault();setCmdOpen(true)}
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);

  // Cloud mode pulls every saved key down from Supabase into localStorage before the app renders
  // any real screen — otherwise the very first render after login would briefly show whatever
  // (possibly empty) data happened to already be cached in this browser.
  // Starts true when the tab reopens already logged in, so no screen renders (and saves back its
  // stale cached data) before the session check + pull below have finished.
  const [syncing,setSyncing]=useState(()=>CLOUD_SYNC_ENABLED&&loggedIn&&!_cloudSyncReady);
  // A page refresh (or the tab reloading after being backgrounded) restores loggedIn/user
  // straight from sessionStorage above, bypassing handleLogin entirely — without this,
  // _cloudSyncReady stays stuck at its initial false for the rest of this tab's life, and
  // queueCloudPush silently no-ops on every single edit made after the refresh (see its guard
  // near CLOUD_SYNC_ENABLED). This re-runs the same pull-and-mark-ready step handleLogin does,
  // once, whenever the app mounts already logged in.
  // The app's own "logged in" flag lives in sessionStorage, but every cloud read/write needs a live
  // Supabase session too. When that session has expired or been revoked, Supabase answers with
  // empty lists instead of an error — User Management shows 0 users, other IDs' data never loads,
  // and saves never leave this browser. So: verify it on mount, and drop back to the login screen
  // whenever it's found missing, rather than carrying on half-logged-in.
  const forceRelogin=useCallback(()=>{
    if(!sessionStorage.getItem('salonos_user'))return;
    sessionStorage.removeItem('salonos_user');setLoggedIn(false);setUser(null);
    addToast('Your login session has expired — please sign in again. Unsynced changes on this device will be uploaded after you sign in.','warning',9000);
  },[]);
  useEffect(()=>{
    if(!CLOUD_SYNC_ENABLED)return;
    window.addEventListener('salonos-session-lost',forceRelogin);
    let sub=null;
    getSupabaseClient().then(supa=>{
      if(!supa)return;
      sub=supa.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')forceRelogin();}).data.subscription;
      if(loggedIn&&!_cloudSyncReady){
        supa.auth.getSession().then(({data:{session}})=>{
          if(!session){setSyncing(false);forceRelogin();return;}
          cloudPullAndHydrate().then(()=>{reloadAppLevelData();setSyncing(false);});
        }).catch(()=>setSyncing(false));
      }
    }).catch(()=>setSyncing(false));
    return()=>{window.removeEventListener('salonos-session-lost',forceRelogin);if(sub)sub.unsubscribe();};
  },[]);
  const handleLogin=async(u)=>{
    if(CLOUD_SYNC_ENABLED){
      setSyncing(true);
      await cloudPullAndHydrate();
      reloadAppLevelData();
      setSyncing(false);
    }
    setUser(u);setLoggedIn(true);sessionStorage.setItem('salonos_user',JSON.stringify(u));
    if(CLOUD_SYNC_ENABLED)purgeOutletDataWithoutAccess(); // needs the signed-in user, set just above
    if(!CLOUD_SYNC_ENABLED){
      try{
        const accts=loadUserAccounts();
        const stamped=accts.map(a=>a.email.toLowerCase()===u.email.toLowerCase()?{...a,lastLogin:new Date().toISOString()}:a);
        saveUserAccounts(stamped);
      }catch(e){}
    }
    setActivePage(['Super Admin','Reviewer'].includes(u.role)?'collaboration':'collaboration');
    if(u.isDemo){
      addToast('🎉 Demo Access — this login is available for 5 days only from your network'+(u.demoDaysLeft?' ('+u.demoDaysLeft+' day'+(u.demoDaysLeft===1?'':'s')+' left)':'')+'. Contact us to purchase SalonOS.','info',8000);
    }else{
      addToast('Welcome, '+u.name+'!','success');
    }
  };
  // Sign Out by a Salon Manager first shows today's day-end check (js/81); forced sign-outs skip it.
  const [eodOpen,setEodOpen]=useState(false);
  const requestLogout=()=>{if(typeof eodNeedsCheck==='function'&&eodNeedsCheck(user)&&typeof EodLogoutModal==='function'){setEodOpen(true);return;}logout();};
  const logout=()=>{setEodOpen(false);
    sessionStorage.removeItem('salonos_user');try{sessionStorage.removeItem('salonos_due_popup_shown');}catch(e){}setLoggedIn(false);setUser(null);
    // scope:'local' — Supabase's default signOut() is global and revokes this account's session on
    // EVERY device/browser, silently breaking cloud sync wherever else it was still open.
    if(CLOUD_SYNC_ENABLED)getSupabaseClient().then(supa=>supa&&supa.auth.signOut({scope:'local'})).catch(()=>{});
  };
  // Access a Super Admin changes applies straight away — this person's own profile is re-read every
  // 30 s and when the window regains focus. Before, rights were read only at login, so outlets or
  // sheets given later stayed hidden (and removed ones stayed visible) until they signed in again.
  useEffect(()=>{
    if(!CLOUD_SYNC_ENABLED||!loggedIn||!user||!user.id)return;
    let stopped=false,busy=false;
    const FIELDS=['name','role','access','status','outletIds','outletAccess','sheetAccessByOutlet'];
    const check=async()=>{
      if(busy||stopped||document.visibilityState!=='visible')return;
      busy=true;
      try{
        const supa=await getSupabaseClient();
        const{data:{session}}=await supa.auth.getSession();
        if(!session||stopped)return; // no live login right now — the session check elsewhere handles that
        const{data:p,error}=await supa.from('profiles').select('*').eq('id',user.id).maybeSingle();
        if(error||stopped||!p)return; // can't see the row this time (network, token refresh) — never sign out on that
        if(p.status==='Inactive'){logout();addToast('This account has been deactivated. Contact your Super Admin.','warning',9000);return;}
        if(accessEnded(p)){logout();addToast('Your access to SalonOS has ended. Contact your Super Admin.','warning',9000);return;}
        const cur=currentSessionUser()||user;
        const next={...cur,...userFromProfile(p,cur.email,{isDemo:cur.isDemo,demoDaysLeft:cur.demoDaysLeft})};
        if(FIELDS.every(f=>JSON.stringify(next[f])===JSON.stringify(cur[f])))return;
        sessionStorage.setItem('salonos_user',JSON.stringify(next));
        setUser(next);
        purgeOutletDataWithoutAccess();
        cloudCheckForUpdates(); // brings down the data of any outlet just given
        addToast('Your access has been updated by the Super Admin.','info',6000);
      }catch(e){}finally{busy=false;}
    };
    const t=setInterval(check,30000);
    window.addEventListener('focus',check);
    check();
    return()=>{stopped=true;clearInterval(t);window.removeEventListener('focus',check);};
  },[loggedIn,user&&user.id]);
  // If the outlet open right now is no longer allowed, leave it.
  useEffect(()=>{
    if(user&&selectedSalon&&!userCanSeeOutlet(user,selectedSalon.id)){setSelectedSalon(null);setActivePage('dashboard');}
  },[user,selectedSalon]);
  // Shared counter PCs and phones often stay logged in all day — sign out after 30 minutes with
  // no activity, but never while an edit is still on its way to the cloud.
  useEffect(()=>{
    if(!loggedIn)return;
    const IDLE_MS=30*60*1000;
    let last=Date.now();
    const mark=()=>{last=Date.now();};
    const evs=['keydown','mousedown','touchstart','wheel','scroll'];
    evs.forEach(ev=>window.addEventListener(ev,mark,{capture:true,passive:true}));
    const t=setInterval(()=>{
      if(Date.now()-last<IDLE_MS)return;
      if(CLOUD_SYNC_ENABLED&&(_cloudDirty.size>0||_cloudPushing>0))return;
      logout();
      addToast('Signed out after 30 minutes of inactivity — sign in again to continue.','info',10000);
    },30000);
    return()=>{evs.forEach(ev=>window.removeEventListener(ev,mark,{capture:true}));clearInterval(t);};
  },[loggedIn]);
  const handleSelectSalon=(s)=>{
    const dp=defaultPeriods[s.id];
    if(!dp){setGateFor(s);return}
    setPeriod(dp);setSelFY(dp.fy);setSelectedSalon(s);setActivePage('salon');setSalonTab('outlet-dashboard');
  };
  const confirmPeriod=(pd,remember)=>{
    const target=gateFor||selectedSalon;
    setPeriod(pd);
    if(target){
      if(remember){pgSave(pd,target.id);setDefaultPeriods(prev=>({...prev,[target.id]:pd}));}
      else{pgSave(null,target.id);setDefaultPeriods(prev=>{const n={...prev};delete n[target.id];return n;});}
    }
    setSelFY(pd.fy);
    // Same outlet, only the month changed → stay on the page you were on; another outlet → its dashboard.
    const sameOutlet=gateFor&&selectedSalon&&String(gateFor.id)===String(selectedSalon.id)&&activePage==='salon';
    if(gateFor){setSelectedSalon(gateFor);setActivePage('salon');if(!sameOutlet)setSalonTab('outlet-dashboard');setGateFor(null);}
    addToast('Working in '+pgLabel(pd)+(remember?' — saved as the default for '+(target?target.name.split('—')[0].trim():'this outlet'):''),'success');
  };

  // ── Back navigation — a generic history stack that watches activePage/selectedSalon/salonTab
  // and remembers whatever they were right before each change, regardless of which click handler
  // caused it (sidebar nav, command palette, "Go to" links, tab switches, etc.) — so a single
  // Back button in the topbar always returns to the previous screen without every navigation
  // call site needing to know about history itself. isBackNavRef suppresses re-recording the
  // screen you're leaving when the change was itself caused by pressing Back.
  const navHistoryRef=useRef([]);
  const prevNavRef=useRef({activePage,selectedSalon,salonTab,period,selFY});
  const isBackNavRef=useRef(false);
  const [canGoBack,setCanGoBack]=useState(false);
  useEffect(()=>{
    const prev=prevNavRef.current;
    const changed=prev.activePage!==activePage||prev.selectedSalon?.id!==selectedSalon?.id||prev.salonTab!==salonTab;
    if(changed){
      if(isBackNavRef.current){
        isBackNavRef.current=false;
      }else{
        navHistoryRef.current.push(prev);
        if(navHistoryRef.current.length>50)navHistoryRef.current.shift();
        setCanGoBack(true);
      }
      prevNavRef.current={activePage,selectedSalon,salonTab,period,selFY};
    }
  },[activePage,selectedSalon,salonTab]);
  const goBack=()=>{
    const hist=navHistoryRef.current;
    if(!hist.length)return;
    const prev=hist.pop();
    isBackNavRef.current=true;
    setSelectedSalon(prev.selectedSalon);
    setSalonTab(prev.salonTab);
    setPeriod(prev.period);
    setSelFY(prev.selFY);
    setActivePage(prev.activePage);
    setCanGoBack(hist.length>0);
  };
  useEffect(()=>{
    const onKey=(e)=>{
      if(e.altKey&&!e.shiftKey&&e.key==='ArrowLeft'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){e.preventDefault();goBack();} // Alt+Shift+← is Daily Sales' "previous day"
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);
  // Automation phase 3: monthly invoices for Fixed recurring expenses, on outlets that switched it
  // on — run once the data is loaded, then hourly, by anyone who can edit that outlet's Vendors.
  useEffect(()=>{
    if(!loggedIn||syncing||!user)return;
    const run=()=>{
      let total=0;const names=[];
      salons.filter(s=>userCanSeeOutlet(user,s.id)&&userCanEditSheet(user,s.id,'vendors')).forEach(s=>{
        try{const r=autoCreateRecurringInvoices(s.id);if(r.create.length){total+=r.create.length;names.push(String(s.name||'').split('—')[0].trim());}}catch(e){}
      });
      if(total){setDataVersion(v=>v+1);addToast('Created '+total+' recurring invoice'+(total===1?'':'s')+' for this month in Vendor Sheet ('+names.join(', ')+')','info',6000);}
    };
    const first=setTimeout(run,4000);
    const t=setInterval(run,60*60*1000);
    return()=>{clearTimeout(first);clearInterval(t);};
  },[loggedIn,syncing,user&&user.id,salons]);
  // Automation phase 3: evening Tally sync — only on a computer where it was switched on (Tally
  // Export → 🌙 Evening auto-sync), from the set time onward, once a day per outlet. If the
  // connector/Tally isn't answering it keeps trying every 5 minutes while the app is open.
  useEffect(()=>{
    if(!loggedIn||syncing||!user)return;
    let busy=false;
    const pad=n=>String(n).padStart(2,'0');
    const tick=async()=>{
      if(busy)return;
      const cfg=loadTallyConnectorCfg();
      if(cfg.disconnected)return; // Tally Integration → Disconnect
      const auto=cfg.autoSync||{};
      const ids=Object.keys(auto);
      if(!ids.length)return;
      const now=new Date(),hm=pad(now.getHours())+':'+pad(now.getMinutes());
      if(hm<(cfg.syncTime||'20:00'))return;
      const today=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());
      busy=true;
      try{
        for(const id of ids){
          if(!userCanSeeOutlet(user,id)||!userCanEditSheet(user,id,'tally-export'))continue;
          const last=(cfg.lastSync||{})[id];
          if(last&&last.day===today)continue;
          const name=String(outletSettings(id).name||'Outlet').split('—')[0].trim();
          let res;
          try{res={...(await runTallyAutoSync(id,cfg,auto[id])),day:today};}
          catch(e){res={error:e.message,at:new Date().toISOString(),errorDay:today,sent:0,failed:[],changed:[]};}
          const c2=loadTallyConnectorCfg();
          const hadErrToday=((c2.lastSync||{})[id]||{}).errorDay===today;
          c2.lastSync={...(c2.lastSync||{}),[id]:res};saveTallyConnectorCfg(c2);
          if(res.error){if(!hadErrToday)addToast('Evening Tally sync ('+name+') is waiting: '+res.error,'warning',8000);}
          else if(res.sent||res.failed.length)addToast('Tally sync ('+name+'): '+res.sent+' voucher'+(res.sent===1?'':'s')+' sent'+(res.ledgersCreated?', '+res.ledgersCreated+' ledger(s) created':'')+(res.failed.length?' · '+res.failed.length+' rejected — see Tally Export':''),res.failed.length?'warning':'success',8000);
        }
      }finally{busy=false;}
    };
    const first=setTimeout(tick,8000);
    const t=setInterval(tick,5*60*1000);
    return()=>{clearTimeout(first);clearInterval(t);};
  },[loggedIn,syncing,user&&user.id]);

  // Start page by role / pinned (js/38) — once per sign-in, after the cloud data has loaded.
  const startDone=useRef(null);
  useEffect(()=>{
    if(!loggedIn||syncing||!user){if(!loggedIn)startDone.current=null;return;}
    if(startDone.current===user.id)return;startDone.current=user.id;
    try{const acc=salons.filter(s=>userCanSeeOutlet(user,s.id));const sp=typeof startPageFor==='function'?startPageFor(user,acc):null;if(!sp)return;
      if(sp.page==='salon'){const sn=acc.find(s=>String(s.id)===String(sp.salonId))||acc[0];if(!sn)return;handleSelectSalon(sn);if(sp.tab&&defaultPeriods[sn.id])setTimeout(()=>{try{navToSalonTab(sp.tab);}catch(e){}},0);}
      else setActivePage(sp.page);}catch(e){}
  },[loggedIn,syncing,user&&user.id,salons.length]);
  // Direct links (js/01 linkParse) — opened after the start page and whenever the address changes,
  // with the same outlet / sheet access as the tab bar. The link comes off the address once opened.
  useEffect(()=>{
    if(!loggedIn||syncing||!user)return;
    const go=()=>{
      const r=linkParse(location.hash);if(!r)return;
      try{history.replaceState(null,'',location.pathname+location.search);}catch(e){}
      const admin=user.role==='Super Admin';
      if(r.page==='controls'||['master-sheet','users','settings'].includes(r.page)){
        if(!admin){addToast('Only a Super Admin can open '+(r.page==='controls'?'Master Settings → Controls':'that page')+'.','info',5000);return;}
        setGateFor(null);
        if(r.page!=='controls'){setActivePage(r.page);return;}
        window.__link_ctl=r.ctl;setActivePage('settings');
        setTimeout(()=>{const el=document.getElementById('controls-card');if(el)el.scrollIntoView({behavior:'smooth'});},400);return;
      }
      if(r.page!=='outlet'){setGateFor(null);setActivePage(r.page);return;}
      const sn=salons.find(s=>String(s.id)===String(r.sid));
      if(!sn||!userCanSeeOutlet(user,sn.id)){addToast('That outlet is not on your account.','error',5000);return;}
      const acc=admin?null:((user.sheetAccessByOutlet&&user.sheetAccessByOutlet[sn.id])||user.sheetAccess||null);
      const approver=isSummaryApproverRole(user)&&(r.tab==='salary-working'||r.tab==='incentive-working');
      if(!salonTabsFor(sn).some(t=>t.id===r.tab)||(acc&&(acc[r.tab]||'View Only')==='No Access'&&!approver)||(REPORTS_ONLY_ROLES.includes(user.role)&&!REPORTS_ONLY_TAB_IDS.includes(r.tab))){
        addToast('That screen is not available on your account.','error',5000);return;}
      const pd=r.ym?calToFYMI(Number(r.ym.slice(0,4)),Number(r.ym.slice(5,7))-1):(defaultPeriods[sn.id]||pgCurrent());
      window.__link_ym=r.tab==='daily-sales'?r.ym:null; // only Daily Sales & Exp keeps its own month (Month Final)
      setGateFor(null);setPeriod(pd);setSelFY(pd.fy);setSelectedSalon(sn);setActivePage('salon');setSalonTab(r.tab);
    };
    const t=setTimeout(go,50);window.addEventListener('hashchange',go);
    return()=>{clearTimeout(t);window.removeEventListener('hashchange',go);};
  },[loggedIn,syncing,user&&user.id,salons.length]);
  const [quickOpen,setQuickOpen]=useState(false);
  if(CLOUD_SYNC_ENABLED&&isPasswordRecoveryLink())return React.createElement(ResetPasswordPage,null);
  if(!loggedIn)return React.createElement(LoginPage,{onLogin:handleLogin});
  if(syncing)return React.createElement('div',{style:{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',height:'100vh',gap:14,color:'var(--text2)',fontSize:13}},
    React.createElement('div',{style:{width:34,height:34,border:'3px solid var(--border2)',borderTopColor:'var(--accent)',borderRadius:'50%',animation:'btn-spin 700ms linear infinite'}}),
    'Syncing your data from the cloud…'
  );

  const isAdmin=user?.role==='Super Admin';
  const isReviewer=['Super Admin','Reviewer'].includes(user?.role);
  // Owner / Reviewer get a curated, read-only view — reports and oversight only, none of the
  // day-to-day working documents (Daily Sales, Salary Working, Bank Statement, Vendor Sheet,
  // Advances, Import Center, etc.). Salon Owner follows the outlet and sheet access set in User
  // Management (View Only / Edit per sheet), like Salon Manager — database rule step19.
  const isReportOnlyRole=!!(user&&REPORTS_ONLY_ROLES.includes(user.role));
  const GLOBAL_NAV=[
    ...(isReportOnlyRole?[]:[{id:'collaboration',label:isReviewer?'Review Centre':'My Submissions',icon:'✅'}]),
    {id:'dashboard',label:'Dashboard',icon:'📊'},
    {id:'insights',label:'Owner Insights',icon:'💡'},
    ...(isAdmin?[{id:'master-sheet',label:'Master Sheet',icon:'🏪'}]:[]),
    {id:'reports',label:'Reports Hub',icon:'📋'},
    ...(isReviewer||isReportOnlyRole?[{id:'pnl',label:'P&L Statement',icon:'📈'}]:[]),
    ...(isAdmin?[{id:'users',label:'User Management',icon:'👥'},{id:'settings',label:'Master Settings',icon:'⚙'}]:[]),
  ];
  // Sheet access is now set per outlet — look up the matrix for whichever outlet is currently
  // selected. Falls back to the old flat sheetAccess (pre-outlet-wise accounts, not yet re-saved
  // through the updated User Management form) so nothing changes for anyone until an admin
  // actively opens their record and sets outlet-specific permissions.
  const outletSheetAccess=(user&&selectedSalon&&user.sheetAccessByOutlet&&user.sheetAccessByOutlet[selectedSalon.id])||(user&&user.sheetAccess)||null;
  // Salary Working / Incentive Working stay visible to Salon Manager / ASM even with "No Access"
  // set for those sheets — see isSummaryApproverRole. They land on the Summary Approval screen
  // (SalaryWorkingSheet/IncentiveWorkingSheet already branch on role for that), never the actual
  // working sheet, so showing the tab itself is safe regardless of the sheet-permission matrix.
  const visibleSalonTabs=((user&&user.role==='Super Admin')||!user||!outletSheetAccess
    ?salonTabsFor(selectedSalon)
    :salonTabsFor(selectedSalon).filter(t=>(outletSheetAccess[sheetPermId(t.id)]||'View Only')!=='No Access'||(isSummaryApproverRole(user)&&(t.id==='salary-working'||t.id==='incentive-working')))
  ).filter(t=>!isReportOnlyRole||REPORTS_ONLY_TAB_IDS.includes(t.id));
  // Guards the "🔗 jump to Bank Statement / Daily Sales & Exp" links (Collection Sheet, etc.)
  // too — a report-only user can't land on a working document by clicking through one of those
  // either, not just by the tab bar being hidden.
  const navToSalonTab=(tabId)=>{
    if(isReportOnlyRole&&!REPORTS_ONLY_TAB_IDS.includes(tabId)){addToast('This is a working document — not available on a reports-only account.','info');return;}
    setSalonTab(tabId);
  };
  if(activePage==='salon')sheetSubRemember(salonTab); // a group's menu entry reopens its last sub-tab (no hook: early returns above)
  const SALON_TAB_COMPONENTS={
    'outlet-dashboard':(props)=>React.createElement(OutletDashboard,{salon:selectedSalon,period}),
    'appointments':AppointmentBook,
    'billing':(props)=>React.createElement(BillingSheet,{salon:selectedSalon}),
    'clients':ClientCRM,
    'inventory':InventorySheet,
    'master-salary':MasterSalarySheet,
    'daily-sales':DailySalesSheet,
    'daily-incentive':DailyIncentiveSheet,
    'attendance':AttendanceSheet,
    'salary-working':SalaryWorkingSheet,
    'incentive-working':IncentiveWorkingSheet,
    'advance':AdvanceSheet,
    'penalty':PenaltySheet,
    'vendors':VendorSheet,
    'due-dates':DueDateSheet,
    'outlet-pnl':OutletPnLSheet,
    'fin-statements':p=>typeof LedgerStatementsSheet==='function'?React.createElement(LedgerStatementsSheet,p):null,
    'collection':CollectionReco,
    'collection-sheet':CollectionSheetView,
    'collection-checks':p=>typeof CollectionChecksTab==='function'?React.createElement(CollectionChecksTab,p):null,
    'vendor-checks':p=>typeof VendorChecksTab==='function'?React.createElement(VendorChecksTab,p):null,
    'bank-upload':BankUploadTab, // same screen, upload part only
    'bank-statement':BankStatementTab, // same screen, lines only
    'bank-reconcile':BankReconcileRoute, // old address: opens Bank Statement switched to To map (App redirects)
    'bank-payment':BankPaymentSheet,
    'tally-export':TallyExportSheet,
    'reports':ReportsSheet,
    'recurring-expenses':RecurringExpensesSheet,
    'previous-pnl':PreviousMonthsPnLSheet,
    'fixed-assets':FixedAssetsSheet,
    'audit-log':AuditLogSheet,
    'import-center':ImportCenter,
    'aggregators':AggregatorsSheet,
    'food-cost':FoodCostSheet,
    'service-charge':ServiceChargeSheet,
  };

  // FY 2022-23 up to the current FY (a fixed list used to stop at 2026-27).
  const FYS=(()=>{const cur=Number(pgCurrent().fy.slice(0,4));const out=[];for(let y=2022;y<=cur;y++)out.push(y+'-'+String(y+1).slice(2));return out;})();

  const accessibleSalons=salons.filter(s=>userCanSeeOutlet(user,s.id)); // Super Admin: all; everyone else: outlets given in User Management
  // 🔔 "Open" — straight to the sheet that fixes the alert (period picker first if none is set yet).
  const openFromAlert=(sn,tabId)=>{
    const dp=(activePage==='salon'&&selectedSalon&&selectedSalon.id===sn.id&&period)||defaultPeriods[sn.id];
    if(!dp){handleSelectSalon(sn);return;}
    setPeriod(dp);setSelFY(dp.fy);setSelectedSalon(sn);setActivePage('salon');navToSalonTab(tabId);
  };
  window.__salonosNav={setActivePage,setSalonTab,setSelectedSalon,salons,selectedSalon,activePage,salonTab,openFromAlert,accessibleSalons}; // Ctrl+K search (js/49)
  const renderPage=()=>{
    if(gateFor||(activePage==='salon'&&!period)){
      const gateSalon=gateFor||selectedSalon;
      return React.createElement(PeriodGate,{salon:gateSalon,initial:period||(gateSalon&&defaultPeriods[gateSalon.id])||null,
        hadDefault:!!(gateSalon&&defaultPeriods[gateSalon.id]),onConfirm:confirmPeriod,
        onCancel:selectedSalon&&period?()=>setGateFor(null):(()=>{setGateFor(null);setActivePage('master-sheet')})});
    }
    if(activePage==='collaboration')return React.createElement(CollaborationReview,{user,salons:accessibleSalons,submissions,setSubmissions});
    if(activePage==='dashboard'&&salons.length===0)return React.createElement(GettingStarted,{onAddSalon:()=>setActivePage('master-sheet'),isAdmin});
    if(activePage==='dashboard')return React.createElement(MasterDashboard,{selFY,setSelFY,FYS,accessibleSalons,dashTab,setDashTab,onOpenOutletTab:openFromAlert});
    if(activePage==='insights')return React.createElement(OwnerInsights,{accessibleSalons,user});
    if(activePage==='master-sheet')return React.createElement(MasterSheet,{onSelect:handleSelectSalon,salons,setSalons:setSalonsAndSync,user});
    if(activePage==='pnl')return React.createElement(PnLSheet,null);
    if(activePage==='reports')return React.createElement(ReportsHub,{onNav:(p)=>setActivePage(p),onSalon:(s)=>handleSelectSalon(s)});
    if(activePage==='users')return React.createElement(UserManagement,null);
    if(activePage==='settings')return React.createElement(MasterSettings,{autoBackupOn,setAutoBackupOn,lastAutoBackup,salons});
    if(activePage==='salon'){
      const Comp=SALON_TAB_COMPONENTS[salonTab]||MasterSalarySheet;
      return React.createElement('div',{className:'fade-in'},
        // One slim bar: outlet · period · period buttons (the outlet name is in the phone topbar already).
        React.createElement('div',{className:'period-bar outlet-head'},
          React.createElement('span',{className:'hide-phone',style:{fontSize:13,color:'var(--accent)',fontWeight:600,whiteSpace:'nowrap'}},selectedSalon?.name),
          React.createElement('span',{className:'hide-phone',style:{color:'var(--text3)'}},'·'),
          React.createElement('span',{className:'pv'},pgLabel(period)),
          selectedSalon&&defaultPeriods[selectedSalon.id]?React.createElement('span',{className:'badge badge-green'},'Default'):null,
          React.createElement('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},onClick:()=>setGateFor(selectedSalon)},'Change period'),
          selectedSalon&&defaultPeriods[selectedSalon.id]?React.createElement('button',{className:'btn btn-ghost btn-sm',
            onClick:()=>{pgSave(null,selectedSalon.id);setDefaultPeriods(prev=>{const n={...prev};delete n[selectedSalon.id];return n;});addToast('Default cleared for this outlet — it will ask for a period again','info')}},'Clear default'):null,
          // ⚙ Settings: this screen's switches (Super Admin / Accountant only — js/52)
          typeof ScreenSettingsButton==='function'?React.createElement(ScreenSettingsButton,{key:'ss-'+salonTab,tab:salonTab,salon:selectedSalon,salons:SALONS}):null
        ),
        // Phone: one big "current sheet" button opening the full-screen sheet picker, instead of a
        // 27-tab strip that shows two tabs at a time.
        (()=>{const cur=visibleSalonTabs.find(t=>t.id===salonTab);
          return React.createElement('button',{type:'button',className:'module-switch',onClick:()=>{setModuleQuery('');setModulePickerOpen(true);}},
            React.createElement('span',{className:'ms-icon'},cur?cur.icon:'📋'),
            React.createElement('span',null,cur?cur.label:'Choose a sheet'),
            React.createElement('span',{className:'ms-more'},'All sheets ▾'));})(),
        // Sub-tabs of a sheet group (SALON_SHEET_GROUPS) — each is the original sheet, unchanged.
        (()=>{const en=sheetMenuEntries(visibleSalonTabs).find(x=>x.tabs.length>1&&x.tabs.some(t=>t.id===salonTab));if(!en)return null;
          return React.createElement('div',{className:'sheet-subtabs',role:'tablist','aria-label':en.label},
            React.createElement('span',{className:'sheet-subtabs-title'},en.icon+' '+en.label),
            en.tabs.map(t=>React.createElement('button',{key:t.id,type:'button',role:'tab','aria-selected':t.id===salonTab,className:'sheet-subtab'+(t.id===salonTab?' active':''),
              onClick:()=>{if(t.id!==salonTab)navToSalonTab(t.id);}},React.createElement('span',{'aria-hidden':true},t.icon),' ',t.label)));})(),
        // The outlet's sheets are in the side menu (renderOutletMenu), grouped by section.
        salonTab==='outlet-dashboard'
          ?React.createElement(OutletDashboard,{key:'dash-outlet-'+(selectedSalon?selectedSalon.id:'none'),salon:selectedSalon,period,onNavTab:navToSalonTab})
          :salonTab==='billing'
            ?React.createElement(BillingSheet,{key:'billing-'+(selectedSalon&&selectedSalon.id),salon:selectedSalon})
            :React.createElement(Comp,{key:salonTab+'-outlet-'+(selectedSalon?selectedSalon.id:'none'),period,salon:selectedSalon,user,
                onRequestVendorPayment:(category,date)=>{setPendingVendorCategory(category);setPendingVendorPaymentDate(date||null);setSalonTab('vendors');},
                pendingVendorCategory:salonTab==='vendors'?pendingVendorCategory:null,
                pendingVendorPaymentDate:salonTab==='vendors'?pendingVendorPaymentDate:null,
                onConsumePendingVendorCategory:()=>{setPendingVendorCategory(null);setPendingVendorPaymentDate(null);},
                onNavTab:navToSalonTab})
      );
    }
  };

  // Same per-outlet sheet-permission filter as visibleSalonTabs above, but usable for ANY outlet
  // (visibleSalonTabs is scoped to whichever outlet is currently open) — the command palette
  // used to list every sheet of every outlet unfiltered, straight from SALON_TABS, which let
  // Ctrl+F jump a user straight into a sheet their own permissions say "No Access" to, bypassing
  // the tab bar being hidden (the only enforcement that existed before this).
  const sheetsAllowedForSalon=(sn)=>{
    if(!user||user.role==='Super Admin')return salonTabsFor(sn);
    const oa=(user.sheetAccessByOutlet&&user.sheetAccessByOutlet[sn.id])||user.sheetAccess||null;
    const base=!oa?salonTabsFor(sn):salonTabsFor(sn).filter(t=>(oa[sheetPermId(t.id)]||'View Only')!=='No Access'||(isSummaryApproverRole(user)&&(t.id==='salary-working'||t.id==='incentive-working')));
    return base.filter(t=>!isReportOnlyRole||REPORTS_ONLY_TAB_IDS.includes(t.id));
  };
  const CMD_ACTIONS=[
    ...GLOBAL_NAV.map(n=>({label:n.label,group:'Go to',icon:n.icon,run:()=>setActivePage(n.id)})),
    ...accessibleSalons.map(sn=>({label:sn.name,group:'Outlet',icon:sn.businessType==='Restaurant'?'🍽':'💈',run:()=>handleSelectSalon(sn)})),
    ...accessibleSalons.flatMap(sn=>sheetsAllowedForSalon(sn).map(t=>({label:sn.name.split('—')[0].trim()+' → '+t.label,group:'Sheet',icon:'📄',
      run:()=>{setSelectedSalon(sn);setActivePage('salon');navToSalonTab(t.id);}}))),
    {label:'Sign out',group:'Account',icon:'⏻',run:requestLogout},
  ];

  // The open outlet's sheets, in the side menu under that outlet: a "Find a sheet" box, then one
  // foldable section per group (SALON_MENU_GROUPS). The section holding the open sheet, and every
  // section while searching, stays open.
  const renderOutletMenu=()=>{
    const q=menuQuery.trim().toLowerCase();
    const goSheet=(id)=>{setSalonTab(id);closeSidebar();const el=document.querySelector('.content');if(el)el.scrollTop=0;};
    const entries=sheetMenuEntries(visibleSalonTabs);
    const item=en=>{const on=en.tabs.some(t=>t.id===salonTab);const go=()=>goSheet(sheetEntryTarget(en,salonTab));
      return React.createElement('div',{key:en.key,className:'nav-item sub'+(on?' active':''),tabIndex:0,role:'button',title:en.tabs.length>1?en.tabs.map(t=>t.label).join(' · '):undefined,
        onClick:go,onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go();}}},
        React.createElement('span',{className:'icon'},en.icon),en.label,
        en.tabs.length>1&&React.createElement('span',{className:'om-count'},en.tabs.length));};
    const sections=SALON_MENU_GROUPS.map(g=>{
      const tabs=entries.filter(en=>en.group===g&&sheetEntryMatches(en,q));
      if(!tabs.length)return null;
      if(g==='Overview')return React.createElement(React.Fragment,{key:g},tabs.map(item));
      const open=!!q||!menuClosed.includes(g)||tabs.some(en=>en.tabs.some(t=>t.id===salonTab));
      return React.createElement('div',{key:g},
        React.createElement('button',{type:'button',className:'om-head','aria-expanded':open,onClick:()=>toggleMenuGroup(g)},
          React.createElement('span',{className:'om-dot',style:{background:SALON_TAB_GROUP_COLORS[g]||'var(--text3)'}}),g,
          React.createElement('span',{className:'om-chev'},open?'▾':'▸')),
        open&&tabs.map(item));
    }).filter(Boolean);
    return React.createElement('div',{className:'outlet-menu'},
      React.createElement('input',{className:'outlet-menu-find',type:'search',placeholder:'Find a sheet…',value:menuQuery,
        onChange:e=>setMenuQuery(e.target.value),
        onKeyDown:e=>{if(e.key==='Escape')setMenuQuery('');if(e.key==='Enter'){const first=entries.find(en=>sheetEntryMatches(en,q));if(first&&q){const hit=first.tabs.find(t=>t.label.toLowerCase().includes(q));goSheet(hit?hit.id:sheetEntryTarget(first,salonTab));setMenuQuery('');}}}}),
      sections.length?sections:React.createElement('div',{className:'om-empty'},'No sheet matches'));
  };

  return React.createElement(React.Fragment,null,
    React.createElement(ToastContainer,{toasts,remove:removeToast}),
    eodOpen&&user&&typeof EodLogoutModal==='function'&&React.createElement(EodLogoutModal,{user,salons:accessibleSalons,onLogout:logout,onCancel:()=>setEodOpen(false),
      onGo:(s,tab)=>{setEodOpen(false);setSelectedSalon(s);setActivePage('salon');setSalonTab(tab);}}),
    showHelp&&React.createElement(HelpPanel,{onClose:()=>setShowHelp(false)}),
    React.createElement(CommandPalette,{open:cmdOpen,setOpen:setCmdOpen,actions:CMD_ACTIONS}),
    React.createElement(DueReminderPopup,{user,accessibleSalons,onOpenRegister:()=>{setDashTab('compliance');setActivePage('dashboard');}}),
    React.createElement('div',{className:'app'},
    sidebarOpen&&React.createElement('div',{className:'sidebar-backdrop show',onClick:closeSidebar}),
    React.createElement('div',{className:'sidebar'+(sidebarOpen?' open':'')},
      React.createElement('div',{className:'sidebar-logo'},
        React.createElement('div',{className:'logo-text'},'SalonOS'),
        React.createElement('div',{className:'logo-sub'},'Management Suite')
      ),
      React.createElement('div',{className:'sidebar-nav'},
        React.createElement('div',{className:'nav-section'},'Global'),
        GLOBAL_NAV.map(n=>React.createElement('div',{key:n.id,className:`nav-item ${activePage===n.id?'active':''}`,tabIndex:0,role:'button',
          onClick:()=>{setActivePage(n.id);closeSidebar();},onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActivePage(n.id);closeSidebar();}}},
          React.createElement('span',{className:'icon'},n.icon),n.label
        )),
        React.createElement('div',{className:'nav-divider'}),
        (()=>{const inOutlet=activePage==='salon'&&!!selectedSalon&&accessibleSalons.some(s=>s.id===selectedSalon.id);const canSwitch=inOutlet&&accessibleSalons.length>1;
          return React.createElement('div',{className:'nav-section',style:{display:'flex',alignItems:'center'}},inOutlet?'Outlet':'Outlets',
            canSwitch&&React.createElement('button',{type:'button',className:'om-switch',onClick:()=>setOutletPicker(v=>!v)},outletPicker?'Done':'Change outlet ▾'));})(),
        accessibleSalons.filter(s=>outletPicker||!(activePage==='salon'&&selectedSalon&&accessibleSalons.some(x=>x.id===selectedSalon.id))||s.id===selectedSalon.id).map(s=>{const isOpen=activePage==='salon'&&selectedSalon?.id===s.id;
          const pick=()=>{setOutletPicker(false);handleSelectSalon(s);closeSidebar();};
          return React.createElement(React.Fragment,{key:s.id},
          React.createElement('div',{
          className:`nav-item ${isOpen?'active':''}`,
          tabIndex:0,role:'button',
          onClick:pick,onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick();}}},
          React.createElement('span',{className:'icon'},s.businessType==='Restaurant'?'🍽':'💈'),
          React.createElement('span',{style:{fontSize:12,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},s.name.split('—')[0].trim())
          ),
          isOpen&&period&&!gateFor&&renderOutletMenu());})
      ),
      // Footer in one row: who is signed in, then small buttons for Help, Start page and Install.
      React.createElement('div',{className:'sidebar-user sidebar-user-compact'},
        React.createElement('div',{className:'user-info',style:{marginBottom:0}},
          React.createElement('div',{className:'user-avatar'},user?.name?.slice(0,2).toUpperCase()),
          React.createElement('div',{style:{flex:1,minWidth:0}},
            React.createElement('div',{className:'user-name',style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},user?.name),
            React.createElement('div',{className:'user-role'},roleLabelForUser(user))
          ),
          React.createElement('div',{className:'sidebar-mini-btns'},
            React.createElement('button',{type:'button',className:'sidebar-mini',title:'Help & Guide','aria-label':'Help & Guide',onClick:()=>setShowHelp(true)},'❓'),
            React.createElement(StartPagePin,{user,activePage,selectedSalon,salonTab,compact:true}),
            React.createElement(InstallAppButton,{compact:true}))
        ),
        React.createElement('div',{style:{fontSize:9,color:'var(--text3)',textAlign:'center',marginTop:6,opacity:.8,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}},'Developed By CA Dharmender Saini, Gurugram')
      )
    ),
    React.createElement('div',{className:'main'+(activePage==='salon'&&selectedSalon&&period&&!gateFor?' has-bottom-nav':'')},
      React.createElement('div',{className:'topbar'},
        React.createElement('div',{className:'topbar-breadcrumb',style:{display:'flex',alignItems:'center',gap:10}},
          React.createElement('button',{className:'sidebar-hamburger',title:'Menu',onClick:()=>setSidebarOpen(o=>!o)},
            React.createElement('span',null,'☰')),
          canGoBack&&React.createElement('button',{className:'topbar-icon-btn',title:'Go back to the previous screen (Alt+←)',onClick:goBack,style:{padding:'4px 8px'}},
            React.createElement('span',null,'←'),React.createElement('span',{className:'lbl-full'},'Back')
          ),
          // Phones get the outlet's own part of the name ("Vijayabank", not "Cut & Style Vijayabank"), on up to two lines.
          React.createElement('span',{className:'topbar-title',title:activePage==='salon'&&selectedSalon?selectedSalon.name:''},
            activePage==='salon'&&selectedSalon?(()=>{const full=String(selectedSalon.name||'');const b=String(selectedSalon.brandName||'').trim();
              const short=b&&full.toLowerCase().startsWith(b.toLowerCase()+' ')?full.slice(b.length+1):full;
              return React.createElement(React.Fragment,null,React.createElement('span',{className:'tt-full'},full),React.createElement('span',{className:'tt-short'},short));})():'SalonOS')
        ),
        React.createElement('div',{className:'topbar-right'},
          CLOUD_SYNC_ENABLED&&user&&accessibleSalons.length>0&&React.createElement(AskSalonOS,{user,salons:accessibleSalons,currentSalonId:activePage==='salon'&&selectedSalon?selectedSalon.id:null}),
          CLOUD_SYNC_ENABLED&&user&&React.createElement(AlertsBell,{user,salons:accessibleSalons,onOpen:openFromAlert}),
          CLOUD_SYNC_ENABLED
            // Cloud mode: show whether edits have actually reached the cloud, not just this browser.
            ?React.createElement('button',{className:'topbar-icon-btn',
              title:cloudStatus.state==='error'?'Not saved to the cloud yet ('+(cloudStatus.error||'network error')+') — kept on this device and retrying automatically'
                :cloudStatus.state==='saving'?'Saving your changes to the cloud…'
                :'Everything is saved to the cloud'+(cloudStatus.lastSyncedAt?' — last saved '+relativeTimeFromNow(cloudStatus.lastSyncedAt):''),
              style:cloudStatus.state==='error'?{color:'var(--red)',borderColor:'var(--red)'}:undefined,
              onClick:()=>{if(cloudStatus.state==='error'){retryDirtyCloudKeys();addToast('Retrying cloud save…','info');}else addToast(cloudStatus.state==='saving'?'Saving to the cloud…':'All changes are saved to the cloud','success');}},
              React.createElement(IconSave,null),
              React.createElement('span',{className:'lbl-full'},cloudStatus.state==='error'?'NOT saved — retrying':cloudStatus.state==='saving'?'Saving…':'Saved to cloud'),
              // On phones a plain "Saved" is just the green dot (room for the outlet name); Saving… / Not saved always show.
              React.createElement('span',{className:'lbl-short'+(cloudStatus.state==='error'||cloudStatus.state==='saving'?'':' lbl-ok')},cloudStatus.state==='error'?'Not saved':cloudStatus.state==='saving'?'Saving…':'Saved'),
              React.createElement('span',{className:'save-pulse-dot'+(saveActivity.pulsing||cloudStatus.state==='saving'?' active':'')})
            )
            :React.createElement('button',{className:'topbar-icon-btn',
            title:saveActivity.lastSavedAt?'Last saved '+relativeTimeFromNow(saveActivity.lastSavedAt)+' — all changes save automatically':'All changes are saved automatically',
            onClick:()=>addToast('All changes saved','success')},
            React.createElement(IconSave,null),
            React.createElement('span',null,saveActivity.lastSavedAt?'Saved '+relativeTimeFromNow(saveActivity.lastSavedAt):'Save'),
            React.createElement('span',{className:'save-pulse-dot'+(saveActivity.pulsing?' active':'')})
          ),
          // FY selector in topbar — while inside an outlet, this mirrors that outlet's own period
          // (set via the period bar below) rather than being a second, independently-changeable
          // FY, so the two never show conflicting values. Elsewhere (Master Dashboard etc.) it's
          // the normal editable global-report FY selector.
          React.createElement('div',{className:'kbd-hint hide-phone',onClick:()=>setCmdOpen(true),title:'Search sheets, employees and vendors (Ctrl+F)'},
            React.createElement(IconSearch,{size:13}),
            React.createElement('span',null,'Search'),
            React.createElement('kbd',null,navigator.platform.indexOf('Mac')>-1?'⌘F':'Ctrl F')),
          activePage==='salon'&&period
            ?React.createElement('span',{className:'hide-phone',title:'Set via this outlet\'s period picker below',style:{fontSize:11,padding:'4px 8px',border:'1px solid var(--border)',borderRadius:6,color:'var(--text2)'}},'FY '+period.fy)
            :React.createElement('select',{className:'form-control hide-phone',style:{width:'auto',fontSize:11,padding:'4px 8px'},value:selFY,onChange:e=>setSelFY(e.target.value)},FYS.map(f=>React.createElement('option',{key:f,value:f},'FY '+f))),
          React.createElement('div',{className:'hide-phone',style:{fontSize:12,color:'var(--text3)'}},new Date().toLocaleDateString('en-GB',DMY_WD)),
          (()=>{const c=!CLOUD_SYNC_ENABLED?'var(--green)':cloudStatus.state==='error'?'var(--red)':cloudStatus.state==='saving'?'var(--orange)':'var(--green)';
            return React.createElement('div',{className:'hide-phone',title:!CLOUD_SYNC_ENABLED?'Synced locally on this device':cloudStatus.state==='error'?'Cloud save failing — retrying':cloudStatus.state==='saving'?'Saving to the cloud…':'Live — synced with the cloud',style:{width:8,height:8,borderRadius:'50%',background:c,boxShadow:'0 0 6px '+c}});})(),
          // Profile menu: Refresh, light / dark and Sign Out sit under the role chip, keeping the top bar short.
          React.createElement('span',{className:'hide-phone'},React.createElement(MenuButton,{label:'👤 '+roleLabelForUser(user),className:'role-chip role-menu',items:[
            {label:(user?.name||user?.email||'')+' · '+(user?.role||''),style:{color:'var(--text3)',cursor:'default',fontSize:11.5},keepOpen:true},
            {label:'⟳ Refresh the app',onClick:()=>window.location.reload()},
            {label:theme==='light'?'☾ Dark mode':'☀ Light mode',onClick:()=>setTheme(theme==='light'?'dark':'light')},
            typeof uxNextFontScale==='function'&&{label:'Aa Text size: '+uxFontScale()+'% (tap for bigger)',keepOpen:true,onClick:()=>{uxNextFontScale();setPhoneMenuOpen(false);}},
            {label:'⎋ Sign Out',style:{color:'var(--red)'},onClick:requestLogout}]})),
          // Phone: everything above folds into one ⋯ menu so the topbar stays a single row.
          React.createElement('button',{className:'topbar-icon-btn show-phone','aria-label':'More options','aria-expanded':phoneMenuOpen,style:{fontSize:18,padding:'4px 12px',minHeight:38},onClick:()=>setPhoneMenuOpen(o=>!o)},'⋯')
        ),
        phoneMenuOpen&&React.createElement(React.Fragment,null,
          React.createElement('div',{className:'phone-menu-backdrop',onClick:()=>setPhoneMenuOpen(false)}),
          React.createElement('div',{className:'phone-menu',role:'menu'},
            React.createElement('button',{onClick:()=>{setPhoneMenuOpen(false);setCmdOpen(true);}},React.createElement(IconSearch,{size:16}),'Search sheets & outlets'),
            React.createElement('button',{onClick:()=>window.location.reload()},React.createElement(IconRefresh,null),'Refresh'),
            typeof uxNextFontScale==='function'&&React.createElement('button',{onClick:()=>uxNextFontScale()},React.createElement('span',{style:{fontWeight:700,width:16,display:'inline-block'}},'Aa'),'Text size (tap for bigger)'),
            React.createElement('button',{onClick:()=>setTheme(theme==='light'?'dark':'light')},theme==='light'?React.createElement(IconMoon,null):React.createElement(IconSun,null),theme==='light'?'Dark mode':'Light mode'),
            activePage==='salon'&&period
              ?React.createElement('div',{className:'pm-row',style:{color:'var(--text2)'}},'📅 '+pgLabel(period))
              :React.createElement('div',{className:'pm-row'},'📅',React.createElement('select',{className:'form-control',style:{flex:1,fontSize:16},value:selFY,onChange:e=>setSelFY(e.target.value)},FYS.map(f=>React.createElement('option',{key:f,value:f},'FY '+f)))),
            React.createElement('button',{style:{color:'var(--red)'},onClick:()=>{setPhoneMenuOpen(false);requestLogout();}},React.createElement(IconLogOut,null),'Sign Out'),
            React.createElement('div',{className:'pm-meta'},(user?.name||'')+' · '+(user?.role||'')+' · '+new Date().toLocaleDateString('en-GB',DMY_D))
          )
        )
      ),
      !CLOUD_SYNC_ENABLED&&backupOverdue&&!backupBannerDismissed&&React.createElement('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'10px 20px',background:'rgba(255,159,67,0.12)',borderBottom:'1px solid rgba(255,159,67,0.35)',fontSize:12.5,color:'var(--text)'}},
        React.createElement('div',null,
          React.createElement('span',{style:{marginRight:6}},'⚠'),
          backupDaysOverdue===null
            ?'No backup has ever been downloaded for this browser. '
            :'It\'s been '+backupDaysOverdue+' day'+(backupDaysOverdue===1?'':'s')+' since your last downloaded backup. ',
          'This app\'s data lives only in this browser — a cleared cache or lost device means it\'s gone unless you\'ve downloaded a copy.'
        ),
        React.createElement('div',{style:{display:'flex',gap:8,flexShrink:0}},
          React.createElement('button',{className:'btn btn-primary btn-sm',onClick:()=>{downloadSalonOSBackup();setBackupBannerDismissed(true);}},'⬇ Download Backup Now'),
          React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>setBackupBannerDismissed(true)},'Dismiss for now')
        )
      ),
      newVersion&&React.createElement('div',{className:'update-banner'},
        React.createElement('div',null,'✨ A new version of SalonOS is available.'),
        React.createElement('button',{className:'btn btn-primary btn-sm',onClick:updateNow},'Update now')
      ),
      // (No "new changes from another user" prompt: other users' saves load by themselves — see applyCloudUpdatesNow.)
      React.createElement('div',{className:'content'},React.createElement('div',{key:activePage+'_'+(selectedSalon?.id||'')+'_'+dataVersion,className:'content-frame'},activePage!=='settings'&&React.createElement(PendingApprovalsStrip,{onOpen:()=>{setActivePage('settings');setTimeout(()=>{const el=document.getElementById('controls-card');if(el)el.scrollIntoView({behavior:'smooth'});},300);}}),renderPage())),
      // ── Phone bottom tab bar inside an outlet: the four everyday sheets (only those this user
      // may open) plus "All sheets". Hidden on wider screens by CSS. ──
      activePage==='salon'&&selectedSalon&&period&&!gateFor&&(()=>{
        const FAVS=['outlet-dashboard','daily-sales','attendance','master-salary'];
        const SHORT={'outlet-dashboard':'Home','daily-sales':'Sales','attendance':'Attendance','master-salary':'Staff'};
        const favs=FAVS.map(id=>visibleSalonTabs.find(t=>t.id===id)).filter(Boolean);
        const others=visibleSalonTabs.filter(t=>!FAVS.includes(t.id));
        while(favs.length<4&&others.length)favs.push(others.shift());
        if(controlOn('phoneQuickAdd',selectedSalon&&selectedSalon.id)&&favs.length>3)favs.length=3; // room for ＋ Add (five buttons in all)
        const onFav=favs.some(t=>t.id===salonTab);
        return React.createElement('nav',{className:'bottom-nav','aria-label':'Outlet sheets'},
          favs.map(t=>React.createElement('button',{key:t.id,type:'button',className:salonTab===t.id?'active':'',onClick:()=>setSalonTab(t.id)},
            React.createElement('span',{className:'bn-icon'},t.icon),SHORT[t.id]||t.label)),
          controlOn('phoneQuickAdd',selectedSalon&&selectedSalon.id)&&React.createElement('button',{type:'button',className:quickOpen?'active':'',onClick:()=>setQuickOpen(true)},
            React.createElement('span',{className:'bn-icon'},'＋'),'Add'),
          React.createElement('button',{type:'button',className:!onFav||modulePickerOpen?'active':'',onClick:()=>{setModuleQuery('');setModulePickerOpen(true);}},
            React.createElement('span',{className:'bn-icon'},'▦'),'All sheets'));
      })(),
      quickOpen&&activePage==='salon'&&React.createElement(QuickAddSheet,{visibleTabs:visibleSalonTabs,onGo:id=>{setSalonTab(id);const el=document.querySelector('.content');if(el)el.scrollTop=0;},onClose:()=>setQuickOpen(false)}),
      modulePickerOpen&&activePage==='salon'&&React.createElement('div',{className:'module-sheet',role:'dialog','aria-label':'All sheets'},
        React.createElement('div',{className:'module-sheet-head'},
          React.createElement('input',{className:'form-control',placeholder:'Search sheets…',value:moduleQuery,onChange:e=>setModuleQuery(e.target.value)}),
          React.createElement('button',{type:'button',className:'btn btn-ghost',onClick:()=>setModulePickerOpen(false)},'Close')
        ),
        React.createElement('div',{className:'module-grid'},
          sheetMenuEntries(visibleSalonTabs).filter(en=>sheetEntryMatches(en,moduleQuery.trim().toLowerCase())).map(en=>
            React.createElement('button',{key:en.key,type:'button',className:en.tabs.some(t=>t.id===salonTab)?'active':'',style:{'--mgc':SALON_TAB_GROUP_COLORS[en.group]||'var(--accent)'},
              onClick:()=>{setSalonTab(sheetEntryTarget(en,salonTab));setModulePickerOpen(false);const el=document.querySelector('.content');if(el)el.scrollTop=0;}},
              React.createElement('span',{className:'mg-icon'},en.icon),en.label))
        )
      )
    )
  ));
}

// The large store (js/01) is read into memory first, so every screen sees the same data synchronously.
(typeof initBigStore==='function'?initBigStore():Promise.resolve()).catch(()=>{}).then(()=>{ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App,null));});

if('serviceWorker' in navigator){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('service-worker.js').catch(()=>{});
  });
}

// ── Table side-scroll control ───────────────────────────────────────────────────────────────
// One control for every wide table in the app (current and future), kept outside React's DOM
// (appended once to document.body) so a table's re-renders can never wipe it.
// A small bar sits just UNDER the table (or at the bottom of the screen when the table runs past
// it), so it never covers a heading or a figure:   ‹  [====      ]  Columns 4–9 of 22  ›
//  · ‹ / › move exactly one column; the new column lines up right after any frozen columns.
//  · Hold ‹ / › to keep moving; click or drag the track to jump anywhere.
//  · Trackpad swipes and Shift + mouse wheel keep working as usual.
// Buttons never vanish at the ends — they grey out, so the bar doesn't jump while you click.
//  · ⛶ opens the table in full screen (Esc or ✕ to come back). Grids (search grids, bank lines)
//    show ⛶ even when they are narrow enough not to need side-scrolling.
// Which table: one inside an open pop-up first; else the table under the mouse; else the one
// already being used (kept while still on screen); else the one with most of itself on screen.
(function(){
  function init(){
    const bar=document.createElement('div');bar.className='tscroll-bar';bar.setAttribute('role','group');bar.setAttribute('aria-label','Scroll table sideways');
    bar.innerHTML='<button type="button" class="tscroll-btn" data-d="-1" aria-label="Previous column">‹</button>'
      +'<div class="tscroll-track" title="Click or drag to move across the table"><div class="tscroll-thumb"></div></div>'
      +'<span class="tscroll-label"></span>'
      +'<button type="button" class="tscroll-btn" data-d="1" aria-label="Next column">›</button>'
      +'<span class="tscroll-sep"></span>'
      +'<button type="button" class="tscroll-v" data-v="-1" title="Up — hold to keep going" aria-label="Scroll table up">▲</button>'
      +'<span class="tscroll-rows"></span>'
      +'<button type="button" class="tscroll-v" data-v="1" title="Down — hold to keep going" aria-label="Scroll table down">▼</button>'
      +'<button type="button" class="tscroll-full tscroll-xl" title="Download this table to Excel (as filtered)" aria-label="Download to Excel">⬇</button>'
      +'<button type="button" class="tscroll-full" title="Full screen" aria-label="Full screen">⛶</button>';
    document.body.appendChild(bar);
    const fullBtn=bar.querySelector('.tscroll-full:not(.tscroll-xl)');const xlBtn=bar.querySelector('.tscroll-xl');
    // ⬇ Excel: the table as it is on screen (filters applied), without tick-box / action columns.
    xlBtn.addEventListener('click',()=>{const w=activeWrap;const t=w&&w.querySelector('table');if(!t||typeof XLSX==='undefined')return;
      const head=t.tHead&&t.tHead.rows[0];const hc=head?[...head.cells].map(c=>(c.innerText||'').replace(/[▾▴]|\d+ Record\(s\)|\d+ records?/g,'').replace(/\s+/g,' ').trim()):[];
      const keep=hc.map((x,i)=>x&&!/^(Actions?|Attach)$/i.test(x)&&!(head.cells[i].querySelector('input[type=checkbox]')));
      const txt=c=>{const i=c.querySelector('input:not([type=checkbox]),select');const v=i?(i.tagName==='SELECT'?(i.options[i.selectedIndex]||{}).text:i.value):(c.innerText||'');return String(v||'').replace(/\s*\n\s*/g,' / ').trim();};
      const num=v=>{const m=/^[−-]?\s*₹?\s*[\d,]+(\.\d+)?$/.test(v);return m?Number(v.replace(/[₹,\s]/g,'').replace('−','-')):v;};
      const rows=[...t.querySelectorAll('tbody tr')].filter(r=>r.offsetParent!==null&&r.cells.length>1).map(r=>[...r.cells].filter((c,i)=>i<hc.length&&keep[i]).map(c=>num(txt(c))));
      const aoa=[hc.filter((x,i)=>keep[i]),...rows];const ws=XLSX.utils.aoa_to_sheet(aoa);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Table');
      const pt=document.querySelector('.content .page-title');const name=((pt&&pt.textContent)||'Table').replace(/[^\w&\- ]+/g,'').trim().slice(0,40).replace(/\s+/g,'_')||'Table';
      XLSX.writeFile(wb,name+'_'+localIsoOf(new Date())+'.xlsx');});const [upBtn,downBtn]=bar.querySelectorAll('.tscroll-v');const rowsLbl=bar.querySelector('.tscroll-rows');
    // ── Up / down ── The table's own box when it scrolls inside itself (grids, full screen), else the page.
    const canScrollY=el=>{const cs=getComputedStyle(el);return/auto|scroll/.test(cs.overflowY)&&el.scrollHeight>el.clientHeight+2;};
    function vTarget(w){if(canScrollY(w))return w;let a=w.parentElement;while(a&&a!==document.body&&a!==document.documentElement){if(canScrollY(a))return a;a=a.parentElement;}return document.scrollingElement||document.documentElement;}
    // Bottom of the fixed / sticky top bar — the page area starts below it.
    const topEdge=()=>{const t=document.querySelector('.topbar');const r=t&&t.getBoundingClientRect();return r&&r.bottom>0&&r.top<=1?Math.round(r.bottom):0;};
    const headH=w=>{const th=w.querySelector('thead');return th?th.getBoundingClientRect().height:0;};
    // Visible band of the table on screen (below the sticky heading when it scrolls inside itself).
    function vBand(w){const r=w.getBoundingClientRect();const inner=vTarget(w)===w;const top=Math.max(inner?r.top+headH(w):r.top,inner?r.top:topEdge());const bot=Math.min(r.bottom,window.innerHeight);return{top,bot,inner,r};}
    function vState(w){const el=vTarget(w),b=vBand(w);
      if(b.inner)return{up:el.scrollTop>2,down:el.scrollTop<el.scrollHeight-el.clientHeight-2,el,b};
      const pageMax=el.scrollHeight-el.clientHeight;return{up:b.r.top<topEdge()-2&&el.scrollTop>2,down:b.r.bottom>window.innerHeight-4&&el.scrollTop<pageMax-2,el,b};}
    function vStep(dir,smooth,small){const w=activeWrap;if(!w)return;const st=vState(w);const el=st.el,b=st.b;
      // A click moves by one screenful of rows, keeping the last visible row in view; holding moves in small steps.
      const rows=[...w.querySelectorAll('tbody tr')];let by;
      if(small)by=90;else{const h=Math.max(80,b.bot-b.top);by=h*0.85;
        const edge=dir>0?b.bot:b.top;const r=rows.find(x=>{const q=x.getBoundingClientRect();return q.top<edge&&q.bottom>edge;});if(r){const q=r.getBoundingClientRect();by=dir>0?Math.max(40,q.top-b.top):Math.max(40,b.bot-q.bottom);}}
      if(!b.inner){if(dir>0)by=Math.min(by,Math.max(0,b.r.bottom-window.innerHeight+12));else by=Math.min(by,Math.max(0,topEdge()-b.r.top+6));}
      if(by<1)return;el.scrollBy({top:dir*by,behavior:smooth?'smooth':'auto'});schedule();}
    let vHoldT=null,vHoldI=null;const vStop=()=>{clearTimeout(vHoldT);clearInterval(vHoldI);vHoldT=vHoldI=null;};
    [upBtn,downBtn].forEach(b=>{const d=Number(b.dataset.v);
      b.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();vStep(d,true,false);vStop();vHoldT=setTimeout(()=>{vHoldI=setInterval(()=>vStep(d,false,true),60);},420);});
      ['pointerup','pointerleave','pointercancel','blur'].forEach(ev=>b.addEventListener(ev,vStop));
      b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();vStep(d,true,false);}});});
    const [prevBtn,nextBtn]=bar.querySelectorAll('.tscroll-btn');const track=bar.querySelector('.tscroll-track');const thumb=bar.querySelector('.tscroll-thumb');const label=bar.querySelector('.tscroll-label');

    const isScrollable=el=>!!el&&el.scrollWidth>el.clientWidth+2;
    function scrollableAncestorOf(table){
      let el=table.parentElement,hops=0;
      while(el&&hops<10&&el!==document.body){const cs=getComputedStyle(el);if((cs.overflowX==='auto'||cs.overflowX==='scroll')&&isScrollable(el))return el;el=el.parentElement;hops++;}
      return null;
    }
    // Grids that get the full-screen button even when they fit the width.
    // Also any long table (8+ rows) in its own box, e.g. the P&L statement.
    const longTable=el=>{if(el.tagName!=='DIV')return false;const t=el.querySelector(':scope > table');return!!t&&t.tBodies.length>0&&t.querySelectorAll(':scope > tbody > tr').length>=8&&/auto|scroll|hidden/.test(getComputedStyle(el).overflowX);};
    const isGrid=el=>!!el&&(el.classList.contains('fgrid-wrap')||!!el.querySelector(':scope > table.bsgrid')||longTable(el));
    function gridWrapOf(table){let el=table.parentElement,hops=0;while(el&&hops<10&&el!==document.body){if(isGrid(el))return el;el=el.parentElement;hops++;}return null;}
    const wrapOf=t=>scrollableAncestorOf(t)||gridWrapOf(t);
    const visibleHeight=w=>{const r=w.getBoundingClientRect();return Math.min(r.bottom,window.innerHeight)-Math.max(r.top,0);};
    const usable=w=>w&&document.body.contains(w)&&(isScrollable(w)||isGrid(w))&&w.getBoundingClientRect().width>0&&visibleHeight(w)>30;

    let pointerWrap=null,activeWrap=null;
    document.addEventListener('mousemove',e=>{if(bar.contains(e.target))return;const t=e.target&&e.target.closest&&e.target.closest('table');if(t){const w=wrapOf(t);if(w)pointerWrap=w;}},{passive:true});
    function pickActiveWrap(){
      if(fullWrap)return fullWrap;
      const modals=[...document.querySelectorAll('.modal-overlay')];
      const scope=modals.length?modals[modals.length-1]:document;
      const inScope=w=>scope===document||scope.contains(w);
      if(usable(pointerWrap)&&inScope(pointerWrap))return pointerWrap;
      if(usable(activeWrap)&&inScope(activeWrap))return activeWrap;
      let best=null,bestV=0;
      scope.querySelectorAll('table').forEach(t=>{const w=wrapOf(t);if(!w||!usable(w))return;const v=visibleHeight(w);if(v>bestV){bestV=v;best=w;}});
      return best;
    }

    // Frozen = sticky with a left offset (cells only sticky to the top don't count).
    const frozen=c=>{const cs=getComputedStyle(c);return cs.position==='sticky'&&cs.left!=='auto';};
    // The row that shows the real columns: the header row with the most cells (two-row headings
    // with merged group cells have fewer), or the first body row when there is no header.
    function colRow(w){
      const table=w.querySelector('table');if(!table)return null;
      const rows=[...table.querySelectorAll('thead tr')].filter(r=>r.children.length);
      const body=table.querySelector('tbody tr');
      let best=null;rows.forEach(r=>{if(!best||r.children.length>best.children.length)best=r;});
      if(body&&(!best||body.children.length>best.children.length))best=body;
      return best;
    }
    function layout(w){
      const row=colRow(w);if(!row)return{sw:0,starts:[],ends:[]};
      const wr=w.getBoundingClientRect();const base=wr.left+(w.clientLeft||0)-w.scrollLeft;
      let sw=0;const starts=[],ends=[];let inFrozen=true;
      for(const c of row.children){const r=c.getBoundingClientRect();if(r.width<1)continue;
        if(inFrozen&&frozen(c)){sw=Math.max(sw,r.right-(wr.left+(w.clientLeft||0)));continue;}
        inFrozen=false;starts.push(Math.round(r.left-base));ends.push(Math.round(r.right-base));}
      return{sw:Math.min(Math.max(0,sw),w.clientWidth*0.6),starts,ends};
    }

    // Where the table is heading (clicks during a smooth scroll count from its destination).
    let pendW=null,pendL=null,pendT=null;
    const cur=w=>(pendW===w&&pendL!=null)?pendL:w.scrollLeft;
    function go(w,left,smooth){
      const max=w.scrollWidth-w.clientWidth;left=Math.max(0,Math.min(Math.round(left),max));
      pendW=w;pendL=left;clearTimeout(pendT);pendT=setTimeout(()=>{pendW=null;pendL=null;schedule();},smooth?600:80);
      w.scrollTo({left,behavior:smooth?'smooth':'auto'});schedule();
    }
    function step(dir,smooth){
      const w=activeWrap;if(!w)return;
      const from=cur(w),{sw,starts}=layout(w),edge=from+sw;
      let target;
      if(dir>0){const next=starts.find(x=>x>edge+3);target=next!=null?next-sw:from+(w.clientWidth-sw)*0.5;}
      else{const prev=starts.filter(x=>x<edge-3).pop();target=prev!=null?prev-sw:0;}
      go(w,target,smooth);
    }

    // Hold to repeat.
    let holdT=null,holdI=null;
    const stopHold=()=>{clearTimeout(holdT);clearInterval(holdI);holdT=holdI=null;};
    [prevBtn,nextBtn].forEach(b=>{
      const d=Number(b.dataset.d);
      b.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();step(d,true);stopHold();holdT=setTimeout(()=>{holdI=setInterval(()=>step(d,false),170);},420);});
      ['pointerup','pointerleave','pointercancel','blur'].forEach(ev=>b.addEventListener(ev,stopHold));
      b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();step(d,true);}});
    });
    // Track: click / drag to jump.
    let dragging=false;
    const jumpTo=clientX=>{const w=activeWrap;if(!w)return;const r=track.getBoundingClientRect();const tw=Math.max(8,thumb.offsetWidth);
      const p=Math.max(0,Math.min(1,(clientX-r.left-tw/2)/Math.max(1,r.width-tw)));go(w,p*(w.scrollWidth-w.clientWidth),false);};
    track.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();dragging=true;try{track.setPointerCapture(e.pointerId);}catch(x){}jumpTo(e.clientX);});
    track.addEventListener('pointermove',e=>{if(dragging)jumpTo(e.clientX);});
    ['pointerup','pointercancel'].forEach(ev=>track.addEventListener(ev,()=>{dragging=false;}));
    // ── Full screen ──
    let fullWrap=null,fullFixed=[],fullHead=null;
    function openFull(w){if(!w||fullWrap)return;fullWrap=w;
      // A transformed / filtered ancestor would trap position:fixed inside it — neutralise while open.
      fullFixed=[];let a=w.parentElement;while(a&&a!==document.body){const cs=getComputedStyle(a);if(cs.transform!=='none'||cs.filter!=='none'||cs.contain==='paint'||cs.contain==='strict'||cs.contain==='content'){fullFixed.push([a,a.style.transform,a.style.filter,a.style.contain]);a.style.transform='none';a.style.filter='none';a.style.contain='none';}a=a.parentElement;}
      w.classList.add('tfull');document.body.classList.add('tfull-on');
      const title=(()=>{const pt=document.querySelector('.content .page-title');const tabs=[...document.querySelectorAll('.content .tab-btn.active, .content .bank-mode.on, .content .bank-mode.active')].map(x=>x.textContent.trim()).filter(Boolean);
        const ptText=pt?(()=>{const c=pt.cloneNode(true);c.querySelectorAll('.badge,[class*=badge],button').forEach(x=>x.remove());return c.textContent.replace(/\s+/g,' ').trim();})():'';
        return[ptText,tabs.length?tabs[tabs.length-1]:''].filter(Boolean).join(' — ').slice(0,80);})();
      fullHead=document.createElement('div');fullHead.className='tfull-head';
      fullHead.innerHTML='<span class="tfull-title"></span><span class="tfull-hint">Esc to close</span><button type="button" class="btn btn-ghost btn-sm tfull-close">✕ Close full screen</button>';
      fullHead.querySelector('.tfull-title').textContent='⛶ '+(title||'Table')+' — full screen';fullHead.querySelector('.tfull-close').addEventListener('click',closeFull);
      document.body.appendChild(fullHead);fullBtn.textContent='✕';fullBtn.title='Close full screen';schedule();}
    function closeFull(){if(!fullWrap)return;fullWrap.classList.remove('tfull');document.body.classList.remove('tfull-on');
      fullFixed.forEach(([a,t,f,c])=>{a.style.transform=t;a.style.filter=f;a.style.contain=c;});fullFixed=[];
      if(fullHead){fullHead.remove();fullHead=null;}const w=fullWrap;fullWrap=null;fullBtn.textContent='⛶';fullBtn.title='Full screen';
      try{w.scrollIntoView({block:'nearest'});}catch(e){}schedule();}
    fullBtn.addEventListener('click',()=>{if(fullWrap)closeFull();else openFull(activeWrap);});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fullWrap&&!document.querySelector('.modal-overlay')){e.preventDefault();closeFull();}});
    function hide(){bar.classList.remove('visible');}
    function position(){
      if(fullWrap&&!document.body.contains(fullWrap))closeFull(); // the page changed underneath
      activeWrap=pickActiveWrap();
      if(!activeWrap){hide();return;}
      bar.classList.toggle('only-full',!isScrollable(activeWrap));
      {const vs=vState(activeWrap);const any=vs.up||vs.down;bar.classList.toggle('no-v',!any);upBtn.disabled=!vs.up;downBtn.disabled=!vs.down;
        const rows=[...activeWrap.querySelectorAll('tbody tr')];let a=-1,z=-1;
        if(any&&rows.length<=3000){const t0=vs.b.top+2,t1=vs.b.bot-2;for(let i=0;i<rows.length;i++){const q=rows[i].getBoundingClientRect();if(q.bottom>t0&&q.top<t1){if(a<0)a=i;z=i;}else if(a>=0)break;}}
        rowsLbl.textContent=a>=0?'Rows '+(a+1)+'–'+(z+1)+' of '+rows.length:'';}
      const w=activeWrap,r=w.getBoundingClientRect(),max=w.scrollWidth-w.clientWidth,c=cur(w);
      // State
      prevBtn.disabled=c<=2;nextBtn.disabled=c>=max-2;
      const tr=track.getBoundingClientRect().width||90;const tw=Math.max(14,Math.round(tr*w.clientWidth/w.scrollWidth));
      thumb.style.width=tw+'px';thumb.style.transform='translateX('+Math.round((tr-tw)*(max?c/max:0))+'px)';
      const {sw,starts,ends}=layout(w);
      if(starts.length){const L0=c+sw,R0=c+w.clientWidth;let a=starts.findIndex((s,i)=>ends[i]>L0+4);let b=-1;ends.forEach((e,i)=>{if(starts[i]<R0-4)b=i;});
        if(a<0)a=0;if(b<a)b=a;label.textContent='Columns '+(a+1)+'–'+(b+1)+' of '+starts.length;}else label.textContent='';
      // Place: just under the table when its bottom is on screen, else at the bottom of the screen.
      const bh=bar.offsetHeight||36,bw=bar.offsetWidth||260;
      const left=Math.max(r.left,0),right=Math.min(r.right,window.innerWidth);
      let x=Math.round((left+right)/2-bw/2);x=Math.max(8,Math.min(x,window.innerWidth-bw-8));
      let y=r.bottom+6;if(y+bh>window.innerHeight-8)y=window.innerHeight-bh-10;if(y<r.top+40)y=Math.min(window.innerHeight-bh-10,Math.max(r.top+40,8));
      if(Math.abs((parseFloat(bar.style.left)||0)-x)>2)bar.style.left=x+'px';
      if(Math.abs((parseFloat(bar.style.top)||0)-y)>2)bar.style.top=y+'px';
      bar.classList.add('visible');
    }
    let raf=null;const schedule=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=null;position();});};
    window.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);
    setInterval(schedule,500);schedule();
    window.__tscroll={step,get wrap(){return activeWrap;},bar};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
})();
