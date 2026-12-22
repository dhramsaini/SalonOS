// Advances list search: employee, month ('YYYY-MM' — given in that month, or with a deduction planned
// or recovered in it) and free text (ID, employee, reason, approved by, bank ref, amount).
function advListMatch(a,{emp,month,monthBy,q}={}){
  if(!a)return false;
  if(emp&&a.emp!==emp)return false;
  if(month){
    if(monthBy==='deduction'){
      const plan=(a.schedule||[]).some(r=>r&&r.month===month&&Number(r.amount)>0);
      const done=Number((a.settled||{})[month])>0;
      if(!plan&&!done)return false;
    }else if(String(a.date||'').slice(0,7)!==month)return false;
  }
  const t=String(q||'').trim().toLowerCase();
  if(t&&![a.id,a.emp,a.reason,a.approvedBy,a.bankRef,a.amount].some(v=>v!=null&&String(v).toLowerCase().includes(t)))return false;
  return true;
}


// A Cash advance comes from Daily Sales & Exp → Advance To Employees, and that entry is what the
// Advances sheet copy is rebuilt from. Its Deduction Plan (Monthly Deduction, start month, month-wise
// rows) changed on the Advances sheet is written back to that entry, so it is kept, not overwritten.
// The entry is the one for the same date, employee and amount (the n-th of several alike). True when written.
function advPlanToDSE(sid,adv){
  try{
    if(!adv||adv.source!=='dse'||!adv.date)return false;
    const ri=EXPENSE_ROWS.findIndex(r=>r&&r.name===(adv.dseRow||'Advance To Employees'));if(ri<0)return false;
    const ek=outletKey('salonos_daily_sales_empdata',sid);let ed={};try{ed=JSON.parse(cachedLocalGet(ek)||'{}')||{};}catch(e){}
    const list=((ed[adv.date]||{})[ri]);if(!Array.isArray(list))return false;
    let advs=[];try{advs=JSON.parse(cachedLocalGet(outletKey('salonos_advances',sid))||'[]');}catch(e){}
    const same=x=>x&&x.emp===adv.emp&&Number(x.amount)===Number(adv.amount);
    const nth=Math.max(0,advs.filter(a=>a&&a.source==='dse'&&a.date===adv.date&&a.dseRow===adv.dseRow&&same(a)).findIndex(a=>a.id===adv.id));
    let k=-1;const at=list.findIndex(e=>e&&e.empName===adv.emp&&Number(e.amount)===Number(adv.amount)&&++k===nth);if(at<0)return false;
    const nl=list.map((e,i)=>i!==at?e:{...e,repayment:Number(adv.repayment)||0,deductionStart:adv.deductionStart||'',schedule:(adv.schedule||[]).map(r=>({month:r.month,amount:Number(r.amount)||0}))});
    ed={...ed,[adv.date]:{...ed[adv.date],[ri]:nl}};safeLocalSet(ek,JSON.stringify(ed));return true;
  }catch(e){return false;}
}
function AdvanceSheet({period,salon}={}){
  const _today=new Date();
  const _initCal=periodToCalendar(period);
  const attMonth=_initCal?_initCal.month:_today.getMonth();
  const attYear=_initCal?_initCal.year:_today.getFullYear();
  const [syncTick,setSyncTick]=useState(0);
  const {success,error:advError}=useToast();
  const advIsLocked=(dateStr)=>{
    const p=String(dateStr||'').split('-');
    if(p.length!==3)return false;
    return isMonthLockedFor(salon?.id,Number(p[0]),Number(p[1])-1)||isBackdateBlocked(salon?.id,dateStr)||!!(typeof ffBlock==='function'&&ffBlock(salon?.id,dateStr,'advance'));
  };
  const advBlockIfLocked=(dateStr)=>{
    if(!advIsLocked(dateStr))return false;
    // a Final month gets its own message, naming what is final and where to undo it
    {const ffm=typeof ffBlock==='function'&&ffBlock(salon?.id,dateStr,'advance');if(ffm&&!isBackdateBlocked(salon?.id,dateStr)){advError(ffm);return true;}}
    {const p=String(dateStr||'').split('-');if(p.length===3&&!isMonthLockedFor(salon?.id,Number(p[0]),Number(p[1])-1)){advError(backdateBlockMessage(salon?.id));return true;}}
    advError(monthLockedMessage(salon?.id,dateStr));
    return true;
  };
  const EMPLOYEES=getEmployeesForMonth(attYear,attMonth,salon?.id);
  const syncEmployees=()=>{setSyncTick(t=>t+1);success('Synced '+getEmployeesForMonth(attYear,attMonth,salon?.id).length+' employees from Attendance');};
  const ASM_LIST=EMPLOYEES.filter(e=>e.desig==='Assist Manager');
  const nextMonthFirstYM=()=>{const d=new Date();d.setMonth(d.getMonth()+1,1);return localIsoOf(d).slice(0,7);};
  const BLANK={id:'',emp:'',date:localTodayIso(),amount:'',reason:'',approvedBy:'',repayment:'',mode:'Bank Transfer',bankRef:'',note:'',deductFrom:'Salary',deductionStart:nextMonthFirstYM(),schedule:[]};
  const nextMonthFirst=()=>{const d=new Date();d.setMonth(d.getMonth()+1,1);return localIsoOf(d);};
  const REQUEST_BLANK={emp:'',date:localTodayIso(),amount:'',repayment:'',reason:'',deductionStart:nextMonthFirst(),deductFrom:'Salary'};
  const advSalonId=salon?.id;
  const advKey=()=>outletKey('salonos_advances',advSalonId);
  const SEED_ADVANCE_FINGERPRINTS=new Set([
    'A001|2024-01-05|10000|Medical emergency|Priya Sharma',
    'A002|2024-01-12|5000|Personal|Priya Sharma',
    'A003|2024-01-20|15000|House rent|Priya Sharma'
  ]);
  const stripSeedAdvances=(list)=>{
    if(!Array.isArray(list)||!list.length)return list;
    const cleaned=list.filter(a=>!SEED_ADVANCE_FINGERPRINTS.has([a.id,a.date,a.amount,a.reason,a.approvedBy].join('|')));
    return cleaned.length!==list.length?cleaned:list;
  };
  const [advances,setAdvances]=useState(()=>{
    if(typeof advRepairOutstanding==='function')advRepairOutstanding(advSalonId);
    reconcileAdvanceRecoveries(advSalonId);
    try{const raw=cachedLocalGet(advKey());if(raw!==null){const p=JSON.parse(raw);if(Array.isArray(p))return stripSeedAdvances(p);}}catch(e){}
    return[];
  });
  useEffect(()=>{safeLocalSet(advKey(),JSON.stringify(advances));},[advances,advSalonId]);
  const advReload=()=>{try{const p=JSON.parse(cachedLocalGet(advKey())||'[]');if(Array.isArray(p))setAdvances(stripSeedAdvances(p));}catch(e){}};
  const [showModal,setShowModal]=useState(false);
  const [editItem,setEditItem]=useState(null);
  const [form,setForm]=useState(BLANK);
  const [showDelete,setShowDelete]=useState(null);
  const [filterMode,setFilterMode]=useState('All');
  const [statusFilter,setStatusFilter]=useState('All');
  const [recoverFilter,setRecoverFilter]=useState('All');
  const [advEmp,setAdvEmp]=useState(''),[advMonth,setAdvMonth]=useState(''),[advMonthBy,setAdvMonthBy]=useState('given'),[advQ,setAdvQ]=useState('');
  const [showRequestModal,setShowRequestModal]=useState(false);
  const [requestForm,setRequestForm]=useState(REQUEST_BLANK);
  const [showApproveModal,setShowApproveModal]=useState(null);
  const [approveForm,setApproveForm]=useState({approverId:'',repayment:'',remarks:''});
  const [viewMode,setViewMode]=useState('list'); // 'list' | 'register' | 'report'
  const [regFY,setRegFY]=useState(period?.fy||PG_FYS[PG_FYS.length-1]);
  const [reportPeriod,setReportPeriod]=useState('current'); // 'current' | '3m' | '6m' | 'all' — filters the report below by each advance's own Date (when it was given)
  const fc=(k)=>(e)=>setForm(f=>{
    const next={...f,[k]:e.target.value};
    // When picking an employee on a fresh (not-editing) advance, follow whatever source their
    // most recent active advance already uses — most employees are consistent, so this saves a
    // click most of the time without silently overriding anything once they've touched the field.
    if(k==='emp'&&!editItem&&e.target.value){
      const match=[...advances].reverse().find(a=>a.emp===e.target.value&&a.status==='Active');
      if(match)next.deductFrom=match.deductFrom||'Salary';
    }
    return next;
  });
  const rfc=(k)=>(e)=>setRequestForm(f=>{
    const next={...f,[k]:e.target.value};
    if(k==='emp'&&e.target.value){
      const match=[...advances].reverse().find(a=>a.emp===e.target.value&&a.status==='Active');
      if(match)next.deductFrom=match.deductFrom||'Salary';
    }
    return next;
  });
  const nextId=()=>nextPrefixedId(advances,'A',3);
  const openAdd=()=>{setForm(BLANK);setEditItem(null);setShowModal(true);};
  const openEdit=(a)=>{if(advBlockIfLocked(a.date))return;setForm({...a,amount:String(a.amount),repayment:String(a.repayment),deductFrom:a.deductFrom||'Salary',deductionStart:a.deductionStart&&a.deductionStart.length===7?a.deductionStart:nextMonthFirstYM(),schedule:Array.isArray(a.schedule)?a.schedule:[]});setEditItem(a);setShowModal(true);};
  const openRequest=()=>{setRequestForm(REQUEST_BLANK);setShowRequestModal(true);};
  const submitRequest=()=>{
    if(advBlockIfLocked(requestForm.date))return;
    if(!requestForm.emp||!requestForm.amount||!requestForm.repayment||!requestForm.deductionStart){alert('Employee, amount, monthly salary deduction and deduction start date are required.');return;}
    if(!advanceLimitGate(advSalonId,requestForm.emp,Number(requestForm.amount)))return;
    if(typeof advGate==='function'&&!advGate(advSalonId,requestForm.emp,Number(requestForm.amount),Number(requestForm.repayment)||0,null))return;
    const item={id:nextId(),emp:requestForm.emp,date:requestForm.date,amount:Number(requestForm.amount),
      reason:requestForm.reason,approvedBy:'',repayment:Number(requestForm.repayment),
      mode:'Salary Deduction',bankRef:'',repaymentTerms:'Deduction from Salary',deductionStart:requestForm.deductionStart,
      deductFrom:requestForm.deductFrom||'Salary',
      outstanding:Number(requestForm.amount),status:'Pending Approval'};
    setAdvances(prev=>[...prev,item]);
    setShowRequestModal(false);
  };
  const openApprove=(a)=>{if(advBlockIfLocked(a.date))return;setShowApproveModal(a);setApproveForm({approverId:ASM_LIST[0]?.id||'',repayment:String(a.repayment),remarks:''});};
  const confirmApprove=()=>{
    if(advBlockIfLocked(showApproveModal&&showApproveModal.date))return;
    if(!approveForm.approverId){alert('Select the approving ASM (Assist Manager).');return;}
    const asm=ASM_LIST.find(e=>e.id===approveForm.approverId);
    const repay=Number(approveForm.repayment)||0;
    setAdvances(prev=>prev.map(a=>a.id===showApproveModal.id?{...a,status:'Active',approvedBy:asm.name+' (ASM)',repayment:repay,outstanding:Math.max(0,(Number(a.amount)||0)-(typeof advSettledTotal==='function'?advSettledTotal(a):0))}:a));
    setShowApproveModal(null);
  };
  const rejectRequest=(a)=>{
    if(advBlockIfLocked(a.date))return;
    if(!confirm('Reject the advance request from '+a.emp+'?'))return;
    setAdvances(prev=>prev.map(x=>x.id===a.id?{...x,status:'Rejected'}:x));
  };
  const genSchedule=(amount,monthly,startYM)=>{
    const amt=Number(amount)||0,mo=Math.max(1,Number(monthly)||0);
    if(amt<=0||mo<=0||!startYM)return[];
    const n=Math.ceil(amt/mo);
    const [sy,sm]=startYM.split('-').map(Number);
    const rows=[];let remaining=amt;
    for(let i=0;i<n;i++){
      const d=new Date(sy,sm-1+i,1);
      const ym=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
      const amtThis=i===n-1?remaining:Math.min(mo,remaining);
      rows.push({month:ym,amount:amtThis});remaining-=amtThis;
    }
    return rows;
  };
  const regenerateSchedule=()=>{
    if(!form.amount||!form.repayment){alert('Enter Amount and Monthly Deduction first.');return;}
    setForm(f=>({...f,schedule:genSchedule(f.amount,f.repayment,f.deductionStart||nextMonthFirstYM())}));
  };
  const setScheduleRow=(idx,field,val)=>setForm(f=>{
    const next=[...(f.schedule||[])];
    next[idx]={...next[idx],[field]:field==='amount'?(val===''?'':Number(val)):val};
    return{...f,schedule:next};
  });
  const addScheduleRow=()=>setForm(f=>{
    const list=f.schedule||[];
    const last=list[list.length-1];
    const d=last?new Date(last.month+'-01'):new Date(form.deductionStart+'-01'||new Date());
    if(last)d.setMonth(d.getMonth()+1);
    const ym=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    return{...f,schedule:[...list,{month:ym,amount:0}]};
  });
  const removeScheduleRow=(idx)=>{if(confirm('Remove this schedule row?'))setForm(f=>({...f,schedule:(f.schedule||[]).filter((_,i)=>i!==idx)}));};
  const scheduleTotal=(form.schedule||[]).reduce((s,r)=>s+(Number(r.amount)||0),0);
  const save=()=>{
    if(advBlockIfLocked(form.date))return;
    if(!form.emp||!form.amount){alert('Employee and amount are required.');return;}
    const isSynced=editItem&&editItem.source==='dse';
    if(!isSynced&&!form.bankRef){alert('Bank Reference is required — advances recorded here are always by Bank Transfer. Cash advances go through Daily Sales & Expenses instead.');return;}
    // Deduction Plan is mandatory for every new advance (and kept valid on advances that already have one).
    if(!isSynced?(!editItem||(Array.isArray(editItem.schedule)&&editItem.schedule.length)):((form.schedule||[]).length>0||(Array.isArray(editItem.schedule)&&editItem.schedule.length>0))){
      const planErr=advancePlanProblem(form.amount,form.repayment,form.schedule);
      if(planErr){alert(planErr);return;}
    }
    if(!isSynced&&!advanceLimitGate(advSalonId,form.emp,Number(form.amount)-(editItem?Number(editItem.amount)||0:0),editItem?editItem.id:undefined))return;
    if(!isSynced&&!editItem&&typeof advGate==='function'&&!advGate(advSalonId,form.emp,Number(form.amount),Number(form.repayment)||0,null))return;
    if(typeof ecAdvanceOk==='function'&&!ecAdvanceOk(advSalonId,form,editItem?editItem.id:null,advances))return;
    // Balance = amount − what has actually been recovered (Monthly Deduction is only the plan).
    const outstanding=Number(form.amount)-(editItem&&typeof advSettledTotal==='function'?advSettledTotal(editItem):0);
    const item={...form,mode:isSynced?form.mode:'Bank Transfer',id:form.id||nextId(),amount:Number(form.amount),repayment:Number(form.repayment||0),
      schedule:(form.schedule||[]).map(r=>({month:r.month,amount:Number(r.amount)||0})),
      outstanding:Math.max(0,outstanding),status:outstanding<=0?'Recovered':'Active'};
    if(isSynced&&!advPlanToDSE(advSalonId,item)){alert('Could not find this advance\'s entry in Daily Sales & Exp ('+item.date+') — change the Deduction Plan there instead.');return;}
    if(editItem)setAdvances(prev=>prev.map(a=>a.id===item.id?item:a));
    else setAdvances(prev=>[...prev,item]);
    setShowModal(false);
  };
  const filtered=advances.filter(a=>(filterMode==='All'||a.mode===filterMode)&&(statusFilter==='All'||a.status===statusFilter)&&(recoverFilter==='All'||(a.deductFrom||'Salary')===recoverFilter)&&advListMatch(a,{emp:advEmp,month:advMonth,monthBy:advMonthBy,q:advQ}));
  const ADV_FILTER_COLS=[
    {key:'id',label:'ID',get:a=>a.id},
    {key:'emp',label:'Employee',get:a=>a.emp},
    {key:'date',label:'Date',get:a=>a.date||'(blank)'},
    {key:'amount',label:'Amount',get:a=>rupee(a.amount)},
    {key:'mode',label:'Mode',get:a=>a.mode},
    {key:'deductFrom',label:'Recover Against',get:a=>a.deductFrom||'Salary'},
    {key:'status',label:'Status',get:a=>a.status}
  ];
  const advFilters=useExcelColumnFilter(filtered,ADV_FILTER_COLS);
  const advWrapRef=useRef(null);
  const advCellRange=useExcelCellRange(advWrapRef);
  const pendingCount=advances.filter(a=>a.status==='Pending Approval').length;
  const settledAdv=advances.filter(a=>a.status==='Active'||a.status==='Recovered');
  const totalAdv=settledAdv.reduce((s,a)=>s+a.amount,0);
  const totalOut=settledAdv.reduce((s,a)=>s+a.outstanding,0);
  const totalRec=totalAdv-totalOut;
  const outBySalary=settledAdv.filter(a=>(a.deductFrom||'Salary')==='Salary').reduce((s,a)=>s+a.outstanding,0);
  const outByIncentive=settledAdv.filter(a=>(a.deductFrom||'Salary')==='Incentive').reduce((s,a)=>s+a.outstanding,0);
  const statusBadgeClass=(status)=>status==='Active'?'badge-amber':status==='Recovered'?'badge-green':status==='Pending Approval'?'badge-blue':'badge-red';
  // ── Advance Register — employee-wise & month-wise, for the selected FY. "Given" is read from
  // each advance's own disbursement date; "Recovered" is read from each advance's month-wise
  // schedule (only advances created with a Deduction Plan carry one). Advances predating
  // scheduling have no month-by-month history to show here — their flat monthly figure still
  // feeds Salary/Incentive Working correctly, it just can't be placed into a specific past month
  // in this register without inventing data that was never actually recorded that way. ──
  const FY_MONTHS_APR=['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
  const FY_CAL_MONTH=[3,4,5,6,7,8,9,10,11,0,1,2]; // calendar month (0=Jan) for each FY_MONTHS_APR slot
  const regRows=useMemo(()=>{
    const empNames=[...new Set([...EMPLOYEES.map(e=>e.name),...advances.map(a=>a.emp)])].filter(Boolean).sort();
    const settled=advances.filter(a=>a.status==='Active'||a.status==='Recovered');
    return empNames.map(emp=>{
      const empAdv=settled.filter(a=>a.emp===emp);
      const monthly=FY_MONTHS_APR.map((label,i)=>{
        const year=Number(pgYear(regFY,i));
        const ym=year+'-'+String(FY_CAL_MONTH[i]+1).padStart(2,'0');
        const given=empAdv.filter(a=>(a.date||'').slice(0,7)===ym).reduce((s,a)=>s+(Number(a.amount)||0),0);
        const recovered=empAdv.reduce((s,a)=>{
          if(!Array.isArray(a.schedule))return s;
          const row=a.schedule.find(r=>r.month===ym);
          return s+(row?Number(row.amount)||0:0);
        },0);
        return{label,ym,given,recovered};
      });
      const hasUnscheduled=empAdv.some(a=>!Array.isArray(a.schedule)||!a.schedule.length);
      const totalGiven=empAdv.reduce((s,a)=>s+(Number(a.amount)||0),0);
      const totalRecovered=monthly.reduce((s,m)=>s+m.recovered,0);
      const outstanding=empAdv.filter(a=>a.status==='Active').reduce((s,a)=>s+(Number(a.outstanding)||0),0);
      return{emp,monthly,totalGiven,totalRecovered,outstanding,hasUnscheduled,count:empAdv.length};
    }).filter(r=>r.count>0);
  },[advances,EMPLOYEES,regFY]);
  // ── Outstanding vs Recovery report — same settled advances (Active + Recovered) as everywhere
  // else on this sheet, filtered down to just the ones actually GIVEN within the selected window,
  // then split into two separate lists: what's still outstanding on them, and what's already been
  // recovered (fully or partially) — instead of one blended list you have to mentally split
  // yourself. "Recovered" here is amount − outstanding, so a partially-recovered Active advance
  // shows up in both lists at once, which is correct — it genuinely has both an outstanding
  // remainder and a recovered portion. ──
  const reportRangeStart=useMemo(()=>{
    const now=new Date();
    if(reportPeriod==='current')return new Date(now.getFullYear(),now.getMonth(),1);
    if(reportPeriod==='3m')return new Date(now.getFullYear(),now.getMonth()-2,1);
    if(reportPeriod==='6m')return new Date(now.getFullYear(),now.getMonth()-5,1);
    return null; // 'all' — no lower bound
  },[reportPeriod]);
  const inReportRange=(dateStr)=>{
    if(!reportRangeStart)return true;
    if(!dateStr)return false;
    const d=new Date(dateStr+'T00:00:00');
    return!isNaN(d)&&d>=reportRangeStart;
  };
  const reportSettled=useMemo(()=>settledAdv.filter(a=>inReportRange(a.date)),[settledAdv,reportPeriod]);
  const reportOutstandingList=reportSettled.filter(a=>a.status==='Active'&&Number(a.outstanding)>0);
  const reportRecoveredList=reportSettled.filter(a=>(Number(a.amount)-Number(a.outstanding))>0);
  const reportTotalGiven=reportSettled.reduce((s,a)=>s+(Number(a.amount)||0),0);
  const reportTotalOutstanding=reportOutstandingList.reduce((s,a)=>s+(Number(a.outstanding)||0),0);
  const reportTotalRecovered=reportSettled.reduce((s,a)=>s+(Number(a.amount)-Number(a.outstanding)),0);
  const REPORT_PERIODS=[{id:'current',label:'Current Month'},{id:'3m',label:'Last 3 Months'},{id:'6m',label:'Last 6 Months'},{id:'all',label:'Overall'}];
  const exportReportExcel=async()=>{
    const hdr=['ID','Employee','Date','Amount','Recover Against','Outstanding','Recovered','Status'];
    const rowFor=(a)=>{const amount=Number(a.amount)||0,outstanding=Number(a.outstanding)||0;return[a.id,a.emp,a.date||'',amount,a.deductFrom||'Salary',outstanding,amount-outstanding,a.status];};
    const totalFor=(list)=>{
      const amt=list.reduce((s,a)=>s+(Number(a.amount)||0),0),os=list.reduce((s,a)=>s+(Number(a.outstanding)||0),0);
      return['Total','','',amt,'',os,amt-os,''];
    };
    const sheetRows=[hdr,
      ['Outstanding Advances'],
      ...reportOutstandingList.map(rowFor),
      totalFor(reportOutstandingList),
      ['Recovered Advances'],
      ...reportRecoveredList.map(rowFor),
      totalFor(reportRecoveredList)
    ];
    try{
      const blob=await exportReportExcelBlob('Advances Outstanding vs Recovery — '+reportPeriod,sheetRows);
      const url=URL.createObjectURL(blob);const a2=document.createElement('a');a2.href=url;a2.download='Advances_Outstanding_vs_Recovery_'+reportPeriod+'.xlsx';a2.click();URL.revokeObjectURL(url);
      success('Excel exported — colour-coded, with subtotal rows for each section.');
    }catch(err){advError(err.message||'Could not build the Excel file — please try again.');}
  };
  const exportAdvancesExcel=async()=>{
    const hdr=['ID','Employee','Date','Amount','Mode','Bank Ref','Reason','Monthly Deduction','Deduction Start From','Outstanding','Recovered','Status','Approved By'];
    const rows=filtered.map(a=>{
      const amount=Number(a.amount)||0,outstanding=Number(a.outstanding)||0;
      return[a.id,a.emp,a.date||'',amount,a.mode||'',a.bankRef||'',a.reason||'',Number(a.repayment)||0,a.deductionStart||'',outstanding,amount-outstanding,a.status,a.approvedBy||''];
    });
    const totalAmount=rows.reduce((s,r)=>s+r[3],0),totalOutstanding=rows.reduce((s,r)=>s+r[9],0),totalRecovered=rows.reduce((s,r)=>s+r[10],0);
    const sheetRows=[hdr,...rows,['Total','','',totalAmount,'','','','','',totalOutstanding,totalRecovered,'','']];
    try{
      const blob=await exportReportExcelBlob('Advances — '+(salon?.name||'Outlet'),sheetRows);
      const url=URL.createObjectURL(blob);const a2=document.createElement('a');a2.href=url;a2.download='Advances_'+(salon?salon.name.split('—')[0].trim().replace(/\s+/g,'_'):'Outlet')+'.xlsx';a2.click();URL.revokeObjectURL(url);
      success('Excel exported — colour-coded, with a live total row.');
    }catch(err){advError(err.message||'Could not build the Excel file — please try again.');}
  };
  return React.createElement('div',{className:'fade-in'},
    React.createElement(AdvanceRecoveryPlan,{salon,year:attYear,month:attMonth}),
    typeof AdvPlusPanel==='function'&&React.createElement(AdvPlusPanel,{salon,year:attYear,month:attMonth,advances,reload:advReload}),
    React.createElement('div',{className:'section-header'},
      React.createElement('div',null,React.createElement('div',{className:'page-title'},'Advance to Employees'),React.createElement('div',{className:'page-sub'},'Request advances against future salary, approved by an ASM — or record a Bank Transfer advance directly')),
      React.createElement('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},
        React.createElement('button',{className:'btn btn-ghost btn-sm',style:{color:'var(--green)',borderColor:'rgba(76,175,125,0.4)'},onClick:exportAdvancesExcel},'⬇ Export Excel'),
        React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:syncEmployees},'⟳ Sync Employees from Attendance'),
        React.createElement('div',{style:{display:'flex',border:'1px solid var(--border)',borderRadius:'var(--r)',overflow:'hidden'}},
          ['list','register','report'].map(v=>React.createElement('button',{key:v,className:`btn btn-sm ${viewMode===v?'btn-primary':'btn-ghost'}`,style:{borderRadius:0,border:'none'},onClick:()=>setViewMode(v)},v==='list'?'📋 List':v==='register'?'📅 Register':'📊 Report')
        )),
        React.createElement('button',{className:'btn btn-primary btn-sm',onClick:openRequest},'📝 Request Advance'),
        React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:openAdd},'+ New Advance (Bank)')
      )
    ),
    React.createElement('div',{style:{background:'rgba(47,95,224,0.08)',border:'1px solid rgba(47,95,224,0.2)',borderRadius:'var(--r)',padding:'8px 14px',marginBottom:14,fontSize:12,color:'var(--accent2)'}},
      'Employees can request an advance with repayment terms of Deduction from Salary — the request stays "Pending Approval" until an ASM (Assist Manager) approves it. For advances already disbursed via Bank Transfer, use "+ New Advance (Bank)" to record them directly. Cash advances still go through the Daily Expenses sheet.'
    ),
    React.createElement('div',{className:'grid4',style:{marginBottom:8}},
      [{label:'Pending Approval',val:pendingCount,color:'blue'},{label:'Total Advanced',val:rupee(totalAdv),color:'amber'},{label:'Outstanding',val:rupee(totalOut),color:'red'},{label:'Recovered',val:rupee(totalRec),color:'green'}].map(m=>
        React.createElement('div',{key:m.label,className:`metric-card ${m.color}`},React.createElement('div',{className:'metric-label'},m.label),React.createElement('div',{className:'metric-value'},m.val))
      )
    ),
    React.createElement('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:16}},
      'Outstanding split — ',
      React.createElement('span',{style:{color:'var(--accent2)',fontWeight:600}},'🏦 Salary: ₹'+outBySalary.toLocaleString('en-IN')),
      '  ·  ',
      React.createElement('span',{style:{color:'var(--blue)',fontWeight:600}},'💰 Incentive: ₹'+outByIncentive.toLocaleString('en-IN'))
    ),
    viewMode==='list'&&React.createElement('div',{style:{display:'flex',gap:10,marginBottom:10,flexWrap:'wrap'}},
      ['All','Cash','Bank Transfer'].map(m=>React.createElement('button',{key:m,className:`btn btn-sm ${filterMode===m?'btn-primary':'btn-ghost'}`,onClick:()=>setFilterMode(m)},m))
    ),
    viewMode==='list'&&React.createElement('div',{style:{display:'flex',gap:10,marginBottom:10,flexWrap:'wrap'}},
      ['All','Salary','Incentive'].map(m=>React.createElement('button',{key:m,className:`btn btn-sm ${recoverFilter===m?'btn-primary':'btn-ghost'}`,onClick:()=>setRecoverFilter(m)},(m==='Incentive'?'💰 ':m==='Salary'?'🏦 ':'')+m))
    ),
    viewMode==='list'&&React.createElement('div',{style:{display:'flex',gap:10,marginBottom:12,flexWrap:'wrap'}},
      ['All','Pending Approval','Active','Recovered','Rejected'].map(s=>React.createElement('button',{key:s,className:`btn btn-sm ${statusFilter===s?'btn-primary':'btn-ghost'}`,onClick:()=>setStatusFilter(s)},s))
    ),
    viewMode==='list'&&React.createElement('div',{style:{display:'flex',gap:10,marginBottom:12,flexWrap:'wrap',alignItems:'flex-end'}},
      React.createElement('div',null,React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginBottom:3}},'Employee'),
        React.createElement('select',{className:'form-control',style:{minWidth:190,fontSize:12.5},value:advEmp,onChange:e=>setAdvEmp(e.target.value)},
          React.createElement('option',{value:''},'All employees'),
          [...new Set(advances.map(a=>a.emp).filter(Boolean))].sort((x,y)=>x.localeCompare(y)).map(n=>React.createElement('option',{key:n,value:n},n)))),
      React.createElement('div',null,React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginBottom:3}},'Month'),
        React.createElement('div',{style:{display:'flex',gap:6}},
          React.createElement('input',{type:'month',className:'form-control',style:{width:'auto',fontSize:12.5},value:advMonth,onChange:e=>setAdvMonth(e.target.value)}),
          React.createElement('select',{className:'form-control',style:{width:'auto',fontSize:12.5},value:advMonthBy,onChange:e=>setAdvMonthBy(e.target.value),title:'Given in the month, or with a deduction planned / recovered in the month'},
            React.createElement('option',{value:'given'},'Given in month'),React.createElement('option',{value:'deduction'},'Deducted in month')))),
      React.createElement('div',{style:{flex:'1 1 200px'}},React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginBottom:3}},'Search'),
        React.createElement('input',{className:'form-control',style:{fontSize:12.5},value:advQ,onChange:e=>setAdvQ(e.target.value),placeholder:'ID, employee, reason, approved by, bank ref, amount'})),
      (advEmp||advMonth||advQ)&&React.createElement('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:()=>{setAdvEmp('');setAdvMonth('');setAdvQ('');}},'✕ Clear'),
      (advEmp||advMonth||advQ)&&React.createElement('div',{style:{fontSize:12,color:'var(--text2)',paddingBottom:6}},
        filtered.length+' shown · Amount ₹'+filtered.reduce((t,a)=>t+(Number(a.amount)||0),0).toLocaleString('en-IN')+' · Outstanding ₹'+filtered.filter(a=>a.status==='Active').reduce((t,a)=>t+(Number(a.outstanding)||0),0).toLocaleString('en-IN'))
    ),
    viewMode==='list'&&React.createElement('div',{className:'card'},
      filtered.length===0
        ?React.createElement('div',{style:{textAlign:'center',padding:32,color:'var(--text3)'}},(advEmp||advMonth||advQ)?'No advances match this employee / month / search.':'No advance records. Click + Request Advance or + New Advance to begin.')
        :React.createElement('div',null,
          React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:8}},'Click a cell — or drag across several — then Ctrl/Cmd+C to copy, just like Excel.'),
          React.createElement('div',{className:'table-wrap',ref:advWrapRef},
          React.createElement('table',null,
            React.createElement('thead',null,React.createElement('tr',null,
              advFilters.TH(ADV_FILTER_COLS[0]),advFilters.TH(ADV_FILTER_COLS[1]),advFilters.TH(ADV_FILTER_COLS[2]),advFilters.TH(ADV_FILTER_COLS[3]),advFilters.TH(ADV_FILTER_COLS[4]),
              React.createElement('th',{key:'bankRef'},'Bank Ref'),React.createElement('th',{key:'reason'},'Reason'),React.createElement('th',{key:'approvedBy'},'Approved By'),React.createElement('th',{key:'monthlyDed'},'Monthly Ded.'),React.createElement('th',{key:'dedFrom'},'Deduction From'),React.createElement('th',{key:'outstanding'},'Outstanding'),
              advFilters.TH(ADV_FILTER_COLS[5]),advFilters.TH(ADV_FILTER_COLS[6]),
              React.createElement('th',{key:'actions'},'Actions')
            )),
            React.createElement('tbody',null,advFilters.filteredRows.map((a,ri)=>{
              const sel=(c)=>advCellRange.isSelected(ri,c)?'rgba(47,95,224,0.12)':undefined;
              const synced=a.source==='dse';
              return React.createElement('tr',{key:a.id},
                React.createElement('td',{'data-xr':ri,'data-xc':0,style:{background:sel(0)}},React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,color:'var(--accent)'}},a.id)),
                React.createElement('td',{'data-xr':ri,'data-xc':1,style:{background:sel(1)}},
                  React.createElement('span',{style:{fontWeight:500,color:'var(--text)'}},a.emp),
                  synced&&React.createElement('span',{title:'Synced from Daily Sales & Exp — edit the amount there, this updates automatically',style:{marginLeft:6,fontSize:10,color:'var(--blue)'}},'🔗')
                ),
                React.createElement('td',{'data-xr':ri,'data-xc':2,style:{background:sel(2)}},a.date),
                React.createElement('td',{'data-xr':ri,'data-xc':3,style:{background:sel(3)}},rupee(a.amount)),
                React.createElement('td',{'data-xr':ri,'data-xc':4,style:{background:sel(4)}},React.createElement('span',{className:`badge ${a.mode==='Bank Transfer'?'badge-blue':'badge-amber'}`},a.mode)),
                React.createElement('td',null,a.bankRef?React.createElement('span',{style:{fontFamily:'monospace',fontSize:10,color:'var(--text2)'}},a.bankRef):'—'),
                React.createElement('td',null,React.createElement('span',{style:{fontSize:12}},a.reason)),
                React.createElement('td',null,a.approvedBy),
                React.createElement('td',null,rupee(a.repayment)),
                React.createElement('td',null,a.deductionStart?React.createElement('span',{style:{fontSize:11,color:'var(--text2)'}},a.deductionStart):'—'),
                React.createElement('td',null,React.createElement('span',{style:{color:a.outstanding>0?'var(--red)':'var(--green)',fontWeight:600}},rupee(a.outstanding))),
                React.createElement('td',{'data-xr':ri,'data-xc':5,style:{background:sel(5)}},React.createElement('span',{className:`badge ${a.deductFrom==='Incentive'?'badge-blue':'badge-amber'}`},a.deductFrom||'Salary')),
                React.createElement('td',{'data-xr':ri,'data-xc':6,style:{background:sel(6)}},React.createElement('span',{className:`badge ${statusBadgeClass(a.status)}`},a.status)),
                React.createElement('td',null,
                  React.createElement('div',{style:{display:'flex',gap:4,flexWrap:'wrap'}},
                    a.status==='Pending Approval'&&React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(76,175,125,0.1)',border:'1px solid rgba(76,175,125,0.3)',color:'var(--green)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11},onClick:()=>openApprove(a)},'✓ Approve'),
                    typeof AdvMoreButton==='function'&&React.createElement(AdvMoreButton,{sid:advSalonId,a,reload:advReload}),
                    a.status==='Pending Approval'&&React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.3)',color:'var(--red)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11},onClick:()=>rejectRequest(a)},'✗ Reject'),
                    React.createElement('button',{className:'btn btn-ghost btn-sm',title:synced?'This advance is synced from Daily Sales & Exp — editing here will be overwritten next time that entry is saved there':undefined,onClick:()=>openEdit(a)},'Edit'),
                    React.createElement('button',{'aria-label':'Delete',className:'btn btn-sm',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.3)',color:'var(--red)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11},title:synced?'Deleting here only removes this copy — it reappears if the Daily Sales & Exp entry is saved again. Clear it there to remove it for good.':undefined,onClick:()=>setShowDelete(a)},React.createElement(IconTrash,{size:14}))
                  )
                )
              );
            }))
          )
        ),
        advFilters.Portal(),
        advCellRange.Toolbar()
        )
    ),
    viewMode==='register'&&React.createElement('div',{className:'card'},
      React.createElement('div',{style:{display:'flex',alignItems:'center',gap:10,marginBottom:12,flexWrap:'wrap'}},
        React.createElement('div',{style:{fontSize:12.5,fontWeight:600,color:'var(--text)'}},'Advance Register — FY '+regFY),
        React.createElement('select',{className:'form-control',style:{width:'auto',fontSize:11,padding:'4px 8px'},value:regFY,onChange:e=>setRegFY(e.target.value)},PG_FYS.map(f=>React.createElement('option',{key:f,value:f},'FY '+f))),
        React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginLeft:'auto'}},'Recovered = actual month-wise Deduction Plan on each advance · Given = disbursement date')
      ),
      regRows.length===0
        ?React.createElement('div',{style:{textAlign:'center',padding:32,color:'var(--text3)'}},'No advances recorded for this outlet yet.')
        :React.createElement('div',{className:'table-wrap'},
          React.createElement('table',{style:{fontSize:11.5}},
            React.createElement('thead',null,React.createElement('tr',null,
              React.createElement('th',{style:{position:'sticky',left:0,zIndex:2,background:'var(--th-bg)',minWidth:140}},'Employee'),
              ...FY_MONTHS_APR.map(label=>React.createElement('th',{key:label,style:{textAlign:'right',minWidth:70}},label)),
              React.createElement('th',{style:{textAlign:'right',minWidth:90}},'Total Given'),
              React.createElement('th',{style:{textAlign:'right',minWidth:100}},'Total Recovered'),
              React.createElement('th',{style:{textAlign:'right',minWidth:90}},'Outstanding')
            )),
            React.createElement('tbody',null,regRows.map(r=>React.createElement('tr',{key:r.emp},
              React.createElement('td',{style:{position:'sticky',left:0,zIndex:1,background:'var(--bg2)',fontWeight:500}},
                r.emp,
                r.hasUnscheduled&&React.createElement('span',{title:'This employee has at least one advance with no Deduction Plan — its flat monthly figure is applied to Salary/Incentive Working every active month, but isn\'t attributable to a specific month here.',style:{marginLeft:5,fontSize:10,color:'var(--text3)',cursor:'help'}},'✱')
              ),
              ...r.monthly.map(m=>React.createElement('td',{key:m.ym,style:{textAlign:'right'}},
                m.given>0&&React.createElement('div',{style:{color:'var(--blue)'}},'+₹'+m.given.toLocaleString('en-IN')),
                m.recovered>0&&React.createElement('div',{style:{color:'var(--red)'}},'−₹'+m.recovered.toLocaleString('en-IN')),
                (m.given===0&&m.recovered===0)&&React.createElement('span',{style:{color:'var(--text3)'}},'—')
              )),
              React.createElement('td',{style:{textAlign:'right',fontWeight:600,color:'var(--blue)'}},rupee(r.totalGiven)),
              React.createElement('td',{style:{textAlign:'right',fontWeight:600,color:'var(--red)'}},rupee(r.totalRecovered)),
              React.createElement('td',{style:{textAlign:'right',fontWeight:600,color:r.outstanding>0?'var(--orange)':'var(--green)'}},rupee(r.outstanding))
            )))
          )
        ),
      React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:10}},'✱ = has an advance recorded before month-wise Deduction Plans existed, or with no plan generated — its monthly deduction still reduces salary/incentive correctly, just isn\'t placed into a specific month above.')
    ),
    // ── Outstanding vs Recovery Report ──
    viewMode==='report'&&React.createElement(React.Fragment,null,
      React.createElement('div',{style:{display:'flex',gap:10,marginBottom:12,flexWrap:'wrap',alignItems:'center'}},
        React.createElement('span',{style:{fontSize:11,color:'var(--text3)',textTransform:'uppercase',letterSpacing:'0.06em',fontWeight:600}},'Advances given in:'),
        REPORT_PERIODS.map(p=>React.createElement('button',{key:p.id,className:`btn btn-sm ${reportPeriod===p.id?'btn-primary':'btn-ghost'}`,onClick:()=>setReportPeriod(p.id)},p.label)),
        React.createElement('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto',color:'var(--green)',borderColor:'rgba(76,175,125,0.4)'},onClick:exportReportExcel},'⬇ Export Excel')
      ),
      React.createElement('div',{className:'grid4',style:{marginBottom:16}},
        [{label:'Advances Given',val:rupee(reportTotalGiven),color:'blue'},
         {label:'Outstanding',val:rupee(reportTotalOutstanding),color:'red'},
         {label:'Recovered',val:rupee(reportTotalRecovered),color:'green'},
         {label:'Records',val:reportSettled.length,color:'amber'}
        ].map(m=>React.createElement('div',{key:m.label,className:`metric-card ${m.color}`},React.createElement('div',{className:'metric-label'},m.label),React.createElement('div',{className:'metric-value'},m.val)))
      ),
      React.createElement('div',{className:'card',style:{marginBottom:16}},
        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:7,fontSize:12.5,fontWeight:600,color:'var(--red)',marginBottom:10}},
          '🔴 Outstanding Advances',React.createElement('span',{style:{fontSize:11,color:'var(--text3)',fontWeight:400}},'('+reportOutstandingList.length+')')
        ),
        reportOutstandingList.length===0
          ?React.createElement('div',{style:{textAlign:'center',padding:24,color:'var(--text3)',fontSize:12}},'Nothing outstanding for advances given in this period.')
          :React.createElement('div',{className:'table-wrap'},
              React.createElement('table',{style:{fontSize:11.5}},
                React.createElement('thead',null,React.createElement('tr',null,['Employee','Date','Amount','Recover Against','Outstanding'].map(h=>React.createElement('th',{key:h,style:{textAlign:h==='Employee'?'left':'right'}},h)))),
                React.createElement('tbody',null,
                  reportOutstandingList.map(a=>React.createElement('tr',{key:a.id},
                    React.createElement('td',null,a.emp),
                    React.createElement('td',{style:{textAlign:'right',color:'var(--text3)'}},fmtDMY(a.date)),
                    React.createElement('td',{style:{textAlign:'right'}},rupee(Number(a.amount))),
                    React.createElement('td',{style:{textAlign:'right',color:(a.deductFrom||'Salary')==='Incentive'?'var(--blue)':'var(--accent2)'}},(a.deductFrom||'Salary')==='Incentive'?'💰 Incentive':'🏦 Salary'),
                    React.createElement('td',{style:{textAlign:'right',fontWeight:700,color:'var(--red)'}},rupee(Number(a.outstanding)))
                  )),
                  React.createElement('tr',{style:{fontWeight:700}},
                    React.createElement('td',{colSpan:4},'Total'),
                    React.createElement('td',{style:{textAlign:'right',color:'var(--red)'}},rupee(reportTotalOutstanding))
                  )
                )
              )
            )
      ),
      React.createElement('div',{className:'card'},
        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:7,fontSize:12.5,fontWeight:600,color:'var(--green)',marginBottom:10}},
          '🟢 Recovered Advances',React.createElement('span',{style:{fontSize:11,color:'var(--text3)',fontWeight:400}},'('+reportRecoveredList.length+')')
        ),
        React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:10}},'Includes fully Recovered advances and the recovered portion of any Active advance that\'s been partially paid down — an advance can appear in both this list and Outstanding above at the same time.'),
        reportRecoveredList.length===0
          ?React.createElement('div',{style:{textAlign:'center',padding:24,color:'var(--text3)',fontSize:12}},'Nothing recovered yet for advances given in this period.')
          :React.createElement('div',{className:'table-wrap'},
              React.createElement('table',{style:{fontSize:11.5}},
                React.createElement('thead',null,React.createElement('tr',null,['Employee','Date','Amount','Recover Against','Recovered','Status'].map(h=>React.createElement('th',{key:h,style:{textAlign:h==='Employee'?'left':'right'}},h)))),
                React.createElement('tbody',null,
                  reportRecoveredList.map(a=>{
                    const recovered=Number(a.amount)-Number(a.outstanding);
                    return React.createElement('tr',{key:a.id},
                      React.createElement('td',null,a.emp),
                      React.createElement('td',{style:{textAlign:'right',color:'var(--text3)'}},fmtDMY(a.date)),
                      React.createElement('td',{style:{textAlign:'right'}},rupee(Number(a.amount))),
                      React.createElement('td',{style:{textAlign:'right',color:(a.deductFrom||'Salary')==='Incentive'?'var(--blue)':'var(--accent2)'}},(a.deductFrom||'Salary')==='Incentive'?'💰 Incentive':'🏦 Salary'),
                      React.createElement('td',{style:{textAlign:'right',fontWeight:700,color:'var(--green)'}},rupee(recovered)),
                      React.createElement('td',{style:{textAlign:'right'}},React.createElement('span',{className:'badge '+statusBadgeClass(a.status)},a.status))
                    );
                  }),
                  React.createElement('tr',{style:{fontWeight:700}},
                    React.createElement('td',{colSpan:4},'Total'),
                    React.createElement('td',{style:{textAlign:'right',color:'var(--green)'}},rupee(reportTotalRecovered)),
                    React.createElement('td',null)
                  )
                )
              )
            )
      )
    ),
    showModal&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowModal(false)},
      React.createElement('div',{className:'modal',style:{width:560},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},editItem?'Edit Advance':'New Advance'),
        !editItem&&typeof AdvEligibility==='function'&&React.createElement(AdvEligibility,{sid:advSalonId,empName:form.emp,amount:Number(form.amount)||0,monthly:Number(form.repayment)||0}),
        React.createElement('div',{style:{background:'rgba(74,158,255,0.08)',border:'1px solid rgba(74,158,255,0.2)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:14,fontSize:12,color:'var(--blue)'}},
          editItem&&editItem.source==='dse'
            ?'This is a Cash advance synced from Daily Sales & Expenses → Advance To Employees. Its Monthly Deduction and Deduction Plan can be changed here (saved to that entry too). Edit the amount there — other changes made here get overwritten next time that entry is saved.'
            :'Advances recorded here are always by Bank Transfer. Cash advances can only be entered through Daily Sales & Expenses → Advance To Employees, and appear here automatically.'
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-56'},'Employee *'),React.createElement('select',{id:'f-56',className:'form-control',value:form.emp,onChange:fc('emp')},React.createElement('option',{value:''},'— Select —'),EMPLOYEES.map(e=>React.createElement('option',{key:e.id,value:e.name},e.name)))),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-57'},'Date'),React.createElement('input',{id:'f-57',type:'date',className:'form-control',value:form.date,onChange:fc('date')}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-58'},'Amount (₹) *'),React.createElement('input',{id:'f-58',type:'number',className:'form-control',value:form.amount,onChange:fc('amount'),placeholder:'0',disabled:!!(editItem&&editItem.source==='dse'),title:editItem&&editItem.source==='dse'?'Change the amount in Daily Sales & Exp':undefined})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-59'},'Monthly Deduction (₹) *'),React.createElement('input',{id:'f-59',type:'number',className:'form-control',value:form.repayment,onChange:fc('repayment'),placeholder:'0'}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},
            React.createElement('label',null,'Recover Against'),
            React.createElement('div',{style:{display:'flex',gap:8}},
              ['Salary','Incentive'].map(m=>{
                const active=(form.deductFrom||'Salary')===m;
                const tint=m==='Incentive'?'var(--blue)':'var(--accent2)';
                return React.createElement('button',{key:m,type:'button',onClick:()=>setForm(f=>({...f,deductFrom:m})),
                  style:{flex:1,padding:'9px 10px',borderRadius:'var(--r)',cursor:'pointer',fontSize:12.5,fontWeight:600,
                    border:active?'1.5px solid '+tint:'1px solid var(--border)',
                    background:active?(m==='Incentive'?'rgba(74,158,255,0.1)':'rgba(47,95,224,0.12)'):'var(--bg3)',
                    color:active?tint:'var(--text3)'}
                },(m==='Incentive'?'💰 ':'🏦 ')+m);
              })
            ),
            React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:6}},form.deductFrom==='Incentive'?'Deducted from the Incentive Working payout each month':'Deducted from the Salary Working payout each month')
          )
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'Payment Mode'),
            editItem&&editItem.source==='dse'
              ?React.createElement('div',{className:'form-control',style:{background:'var(--bg3)',color:'var(--text3)'}},form.mode+' (synced — not editable here)')
              :React.createElement('div',{className:'form-control',style:{background:'var(--bg3)',color:'var(--text2)',display:'flex',alignItems:'center',gap:6}},'🏦 Bank Transfer')
          ),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-61'},'Bank Reference / UTR *'),React.createElement('input',{id:'f-61',className:'form-control',value:form.bankRef,onChange:fc('bankRef'),placeholder:'Transaction reference',disabled:editItem&&editItem.source==='dse'}))
        ),
        React.createElement('div',{className:'form-group',style:{marginBottom:14}},
          React.createElement('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6}},
            React.createElement('label',{style:{margin:0}},'Deduction Plan — month-wise *'),
            React.createElement('div',{style:{display:'flex',gap:6}},
              React.createElement('input',{type:'month',className:'form-control',style:{width:'auto',fontSize:11,padding:'4px 8px'},value:form.deductionStart||nextMonthFirstYM(),onChange:fc('deductionStart'),title:'Deduction start month'}),
              React.createElement('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:regenerateSchedule,title:'Split the Amount across Monthly Deduction-sized installments starting from the month above'},'🔄 Generate')
            )
          ),
          (form.schedule&&form.schedule.length>0)
            ?React.createElement('div',null,
                React.createElement('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr auto',gap:8,fontSize:10.5,color:'var(--text3)',textTransform:'uppercase',padding:'2px 4px'}},
                  React.createElement('div',null,'Month'),React.createElement('div',null,'Amount (₹)'),React.createElement('div',null)
                ),
                form.schedule.map((row,idx)=>React.createElement('div',{key:idx,style:{display:'grid',gridTemplateColumns:'1fr 1fr auto',gap:8,marginBottom:6,alignItems:'center'}},
                  React.createElement('input',{type:'month',className:'form-control',value:row.month,onChange:e=>setScheduleRow(idx,'month',e.target.value)}),
                  React.createElement('input',{type:'number',className:'form-control',value:row.amount,onChange:e=>setScheduleRow(idx,'amount',e.target.value)}),
                  React.createElement('button',{type:'button','aria-label':'Remove month',className:'btn btn-ghost btn-sm',style:{color:'var(--red)'},onClick:()=>removeScheduleRow(idx)},React.createElement(IconTrash,{size:13}))
                )),
                React.createElement('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:4}},
                  React.createElement('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:addScheduleRow},'+ Add Month'),
                  React.createElement('span',{style:{fontSize:11.5,color:scheduleTotal===Number(form.amount||0)?'var(--green)':'var(--orange)'}},
                    'Planned total: ₹'+scheduleTotal.toLocaleString('en-IN')+' of ₹'+Number(form.amount||0).toLocaleString('en-IN')+(scheduleTotal!==Number(form.amount||0)?' — doesn\'t match Amount yet':' ✓')
                  )
                )
              )
            :React.createElement('div',{style:{fontSize:11.5,color:'var(--text3)',padding:'8px 10px',background:'var(--bg3)',borderRadius:'var(--r)'}},
                'Required: enter Amount and Monthly Deduction above, then click 🔄 Generate to split this advance into month-wise installments — each one stays editable afterwards. The advance can’t be recorded without it.'
              )
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-62'},'Reason'),React.createElement('input',{id:'f-62',className:'form-control',value:form.reason,onChange:fc('reason'),placeholder:'Reason for advance'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-63'},'Approved By'),React.createElement('input',{id:'f-63',className:'form-control',value:form.approvedBy,onChange:fc('approvedBy'),placeholder:'Approver name'}))
        ),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowModal(false)},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',onClick:save},editItem?'Save Changes':'Record Advance')
        )
      )
    ),
    showDelete&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowDelete(null)},
      React.createElement('div',{className:'modal',style:{width:400},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title',style:{color:'var(--red)'}},'Delete Advance Record'),
        React.createElement('div',{style:{fontSize:13,color:'var(--text2)',marginBottom:20}},'Delete advance for ',React.createElement('b',null,showDelete.emp),' of ₹'+showDelete.amount.toLocaleString('en-IN')+'? This cannot be undone.'),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowDelete(null)},'Cancel'),
          React.createElement('button',{className:'btn btn-danger',onClick:()=>{if(advBlockIfLocked(showDelete.date))return;setAdvances(prev=>prev.filter(a=>a.id!==showDelete.id));setShowDelete(null);}},'Delete')
        )
      )
    ),

    // ── Request Advance modal ──
    showRequestModal&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowRequestModal(false)},
      React.createElement('div',{className:'modal',style:{width:560},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},'Request Advance — Deduction from Salary'),
        typeof AdvEligibility==='function'&&React.createElement(AdvEligibility,{sid:advSalonId,empName:requestForm.emp,amount:Number(requestForm.amount)||0,monthly:Number(requestForm.repayment)||0}),
        React.createElement('div',{style:{background:'rgba(74,158,255,0.08)',border:'1px solid rgba(74,158,255,0.2)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:14,fontSize:12,color:'var(--blue)'}},
          'Repayment terms: this advance will be recovered as a monthly deduction from salary. The request stays "Pending Approval" until an ASM (Assist Manager) approves it.'
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-64'},'Employee *'),React.createElement('select',{id:'f-64',className:'form-control',value:requestForm.emp,onChange:rfc('emp')},React.createElement('option',{value:''},'— Select —'),EMPLOYEES.map(e=>React.createElement('option',{key:e.id,value:e.name},e.name)))),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-65'},'Date'),React.createElement('input',{id:'f-65',type:'date',className:'form-control',value:requestForm.date,onChange:rfc('date')}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-66'},'Advance Amount (₹) *'),React.createElement('input',{id:'f-66',type:'number',className:'form-control',value:requestForm.amount,onChange:rfc('amount'),placeholder:'0'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-67'},'Monthly Salary Deduction (₹) *'),React.createElement('input',{id:'f-67',type:'number',className:'form-control',value:requestForm.repayment,onChange:rfc('repayment'),placeholder:'0'}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-68'},'Deduction Start From *'),React.createElement('input',{id:'f-68',type:'date',className:'form-control',value:requestForm.deductionStart,onChange:rfc('deductionStart')})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-69'},'Reason'),React.createElement('input',{id:'f-69',className:'form-control',value:requestForm.reason,onChange:rfc('reason'),placeholder:'Reason for advance'}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},
            React.createElement('label',null,'Recover Against'),
            React.createElement('div',{style:{display:'flex',gap:8}},
              ['Salary','Incentive'].map(m=>{
                const active=(requestForm.deductFrom||'Salary')===m;
                const tint=m==='Incentive'?'var(--blue)':'var(--accent2)';
                return React.createElement('button',{key:m,type:'button',onClick:()=>setRequestForm(f=>({...f,deductFrom:m})),
                  style:{flex:1,padding:'9px 10px',borderRadius:'var(--r)',cursor:'pointer',fontSize:12.5,fontWeight:600,
                    border:active?'1.5px solid '+tint:'1px solid var(--border)',
                    background:active?(m==='Incentive'?'rgba(74,158,255,0.1)':'rgba(47,95,224,0.12)'):'var(--bg3)',
                    color:active?tint:'var(--text3)'}
                },(m==='Incentive'?'💰 ':'🏦 ')+m);
              })
            )
          )
        ),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowRequestModal(false)},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',onClick:submitRequest},'Submit Request')
        )
      )
    ),

    // ── Approve request modal ──
    showApproveModal&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowApproveModal(null)},
      React.createElement('div',{className:'modal',style:{width:520},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},'Approve Advance Request'),
        React.createElement('div',{style:{fontSize:13,color:'var(--text2)',marginBottom:14}},
          React.createElement('b',null,showApproveModal.emp),' requested ₹'+showApproveModal.amount.toLocaleString('en-IN')+' on '+showApproveModal.date+(showApproveModal.reason?' — '+showApproveModal.reason:'')+'. Repayment terms: Deduction from Salary'+(showApproveModal.deductionStart?', starting '+showApproveModal.deductionStart:'')+'.'
        ),
        ASM_LIST.length===0
          ?React.createElement('div',{style:{background:'rgba(255,107,107,0.08)',border:'1px solid rgba(255,107,107,0.2)',borderRadius:'var(--r)',padding:'10px 12px',marginBottom:14,fontSize:12,color:'var(--red)'}},
            'No employee with the "Assist Manager" designation was found. Add or assign an ASM via Master Salary Sheet before approving requests.'
          ):React.createElement(React.Fragment,null,
            React.createElement('div',{className:'form-row cols2'},
              React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-70'},'Approving ASM *'),React.createElement('select',{id:'f-70',className:'form-control',value:approveForm.approverId,onChange:e=>setApproveForm(f=>({...f,approverId:e.target.value}))},ASM_LIST.map(e=>React.createElement('option',{key:e.id,value:e.id},e.name)))),
              React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-71'},'Monthly Salary Deduction (₹)'),React.createElement('input',{id:'f-71',type:'number',className:'form-control',value:approveForm.repayment,onChange:e=>setApproveForm(f=>({...f,repayment:e.target.value}))}))
            ),
            React.createElement('div',{className:'form-row'},
              React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-72'},'Remarks (optional)'),React.createElement('input',{id:'f-72',className:'form-control',value:approveForm.remarks,onChange:e=>setApproveForm(f=>({...f,remarks:e.target.value})),placeholder:'Approval remarks'}))
            )
          ),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowApproveModal(null)},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',disabled:ASM_LIST.length===0,onClick:confirmApprove},'✓ Approve as ASM')
        )
      )
    )
  );
}

function PenaltySheet({period,salon}={}){
  const _today=new Date();
  const _initCal=periodToCalendar(period);
  const attMonth=_initCal?_initCal.month:_today.getMonth();
  const attYear=_initCal?_initCal.year:_today.getFullYear();
  const [syncTick,setSyncTick]=useState(0);
  const {success,error:penError}=useToast();
  const penIsLocked=(dateStr)=>{
    const p=String(dateStr||'').split('-');
    if(p.length!==3)return false;
    return isMonthLockedFor(salon?.id,Number(p[0]),Number(p[1])-1)||isBackdateBlocked(salon?.id,dateStr);
  };
  const penBlockIfLocked=(dateStr)=>{
    if(!penIsLocked(dateStr))return false;
    {const p=String(dateStr||'').split('-');if(p.length===3&&!isMonthLockedFor(salon?.id,Number(p[0]),Number(p[1])-1)){penError(backdateBlockMessage(salon?.id));return true;}}
    penError(monthLockedMessage(salon?.id,dateStr));
    return true;
  };
  const EMPLOYEES=getEmployeesForMonth(attYear,attMonth,salon?.id);
  const syncEmployees=()=>{setSyncTick(t=>t+1);success('Synced '+getEmployeesForMonth(attYear,attMonth,salon?.id).length+' employees from Attendance');};
  const BLANK={id:'',emp:'',date:localTodayIso(),type:'Late arrival',otherType:'',amount:'',approvedBy:'',recoveryMode:'Salary',month:new Date().toLocaleString('en-IN',{month:'long',year:'numeric'}),remarks:''};
  const PENALTY_TYPES=['Late arrival','Absent without notice','Uniform violation','Misconduct','Damage to property','Mobile phone misuse','Customer complaint','Other'];
  const RECOVERY_MODES=['Bank','Salary','Incentives'];
  const penSalonId=salon?.id;
  const penKey=()=>outletKey('salonos_penalties',penSalonId);
  const PENALTIES_SEED_FINGERPRINTS=new Set([
    'P001|Kavya Reddy|2024-01-08|500|Late arrival',
    'P002|Arjun Singh|2024-01-15|200|Uniform violation',
    'P003|Pooja Patel|2024-01-22|1000|Absent without notice'
  ]);
  const [penalties,setPenalties]=useState(()=>{
    try{
      const raw=cachedLocalGet(penKey());
      if(raw!==null){
        const p=JSON.parse(raw);
        if(Array.isArray(p))return p.filter(x=>!PENALTIES_SEED_FINGERPRINTS.has([x.id,x.emp,x.date,x.amount,x.type].join('|')));
      }
    }catch(e){}
    return [];
  });
  useEffect(()=>{safeLocalSet(penKey(),JSON.stringify(penalties));},[penalties,penSalonId]);
  const [showModal,setShowModal]=useState(false);
  const [editItem,setEditItem]=useState(null);
  const [form,setForm]=useState(BLANK);
  const [showDelete,setShowDelete]=useState(null);
  const PEN_FILTER_COLS=[
    {key:'id',label:'ID',get:p=>p.id},
    {key:'emp',label:'Employee',get:p=>p.emp},
    {key:'date',label:'Date',get:p=>p.date||'(blank)'},
    {key:'type',label:'Type',get:p=>p.type==='Other'&&p.otherType?p.otherType:p.type},
    {key:'amount',label:'Amount',get:p=>rupee(Number(p.amount))}
  ];
  const penFilters=useExcelColumnFilter(penalties,PEN_FILTER_COLS);
  const penWrapRef=useRef(null);
  const penCellRange=useExcelCellRange(penWrapRef);
  const fc=(k)=>(e)=>setForm(f=>({...f,[k]:e.target.value}));
  const nextId=()=>nextPrefixedId(penalties,'P',3);
  const openAdd=()=>{setForm(BLANK);setEditItem(null);setShowModal(true);};
  const openEdit=(p)=>{if(penBlockIfLocked(p.date))return;setForm({...p,amount:String(p.amount)});setEditItem(p);setShowModal(true);};
  const save=()=>{
    if(penBlockIfLocked(form.date))return;
    if(!form.emp||!form.amount){alert('Employee and amount are required.');return;}
    if(form.type==='Other'&&!form.otherType.trim()){alert('Please specify the penalty type.');return;}
    if(typeof ecPenaltyOk==='function'&&!ecPenaltyOk(penSalonId,form,editItem?editItem.id:null,penalties))return;
    const item={...form,id:form.id||nextId(),amount:Number(form.amount)};
    if(editItem)setPenalties(prev=>prev.map(p=>p.id===item.id?item:p));
    else setPenalties(prev=>[...prev,item]);
    setShowModal(false);
  };
  const totalPenalties=penalties.reduce((s,p)=>s+Number(p.amount),0);
  return React.createElement('div',{className:'fade-in'},
    React.createElement('div',{className:'section-header'},
      React.createElement('div',null,React.createElement('div',{className:'page-title'},'Penalty on Employees'),React.createElement('div',{className:'page-sub'},'Disciplinary deduction register')),
      React.createElement('div',{style:{display:'flex',gap:8}},
        React.createElement('button',{className:'btn btn-ghost btn-sm',style:{color:'var(--green)',borderColor:'rgba(76,175,125,0.4)'},onClick:async()=>{
          const hdr=['ID','Employee','Date','Type','Amount','Approved By','Mode of Recovery','Month','Remarks'];
          const rows=penalties.map(p=>[p.id,p.emp,p.date||'',p.type==='Other'&&p.otherType?p.otherType:p.type,Number(p.amount)||0,p.approvedBy||'',p.recoveryMode||'',p.month||'',p.remarks||'']);
          const sheetRows=[hdr,...rows,['Total','','','',totalPenalties,'','','','']];
          try{
            const blob=await exportReportExcelBlob('Penalties — '+(salon?.name||'Outlet'),sheetRows);
            const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Penalties_'+(salon?salon.name.split('—')[0].trim().replace(/\s+/g,'_'):'Outlet')+'.xlsx';a.click();URL.revokeObjectURL(url);
            success('Excel exported — colour-coded, with a live total row.');
          }catch(err){penError(err.message||'Could not build the Excel file — please try again.');}
        }},'⬇ Export Excel'),
        React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:syncEmployees},'⟳ Sync Employees from Attendance'),
        React.createElement('button',{className:'btn btn-primary btn-sm',onClick:openAdd},'+ Add Penalty')
      )
    ),
    React.createElement('div',{className:'grid3',style:{marginBottom:16}},
      [{label:'Total Penalties',val:penalties.length,color:'red'},{label:'Total Amount Deducted',val:rupee(totalPenalties),color:'amber'},{label:'This Month',val:penalties.filter(p=>p.month.includes('Jan 2024')).length,color:'blue'}].map(m=>
        React.createElement('div',{key:m.label,className:`metric-card ${m.color}`},React.createElement('div',{className:'metric-label'},m.label),React.createElement('div',{className:'metric-value'},m.val))
      )
    ),
    React.createElement('div',{className:'card'},
      penalties.length===0
        ?React.createElement('div',{style:{textAlign:'center',padding:32,color:'var(--text3)'}},'No penalties recorded. Click + Add Penalty to begin.')
        :React.createElement('div',null,
          React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:8}},'Click a cell — or drag across several — then Ctrl/Cmd+C to copy, just like Excel.'),
          React.createElement('div',{className:'table-wrap',ref:penWrapRef},
          React.createElement('table',null,
            React.createElement('thead',null,React.createElement('tr',null,
              penFilters.TH(PEN_FILTER_COLS[0]),penFilters.TH(PEN_FILTER_COLS[1]),penFilters.TH(PEN_FILTER_COLS[2]),penFilters.TH(PEN_FILTER_COLS[3]),penFilters.TH(PEN_FILTER_COLS[4]),
              React.createElement('th',{key:'approvedBy'},'Approved By'),React.createElement('th',{key:'month'},'Month'),React.createElement('th',{key:'remarks'},'Remarks'),React.createElement('th',{key:'actions'},'Actions')
            )),
            React.createElement('tbody',null,penFilters.filteredRows.map((p,ri)=>{
              const sel=(c)=>penCellRange.isSelected(ri,c)?'rgba(47,95,224,0.12)':undefined;
              return React.createElement('tr',{key:p.id},
                React.createElement('td',{'data-xr':ri,'data-xc':0,style:{background:sel(0)}},React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,color:'var(--red)'}},p.id)),
                React.createElement('td',{'data-xr':ri,'data-xc':1,style:{background:sel(1)}},React.createElement('span',{style:{fontWeight:500,color:'var(--text)'}},p.emp)),
                React.createElement('td',{'data-xr':ri,'data-xc':2,style:{background:sel(2)}},p.date),
                React.createElement('td',{'data-xr':ri,'data-xc':3,style:{background:sel(3)}},React.createElement('span',{className:'badge badge-red'},p.type==='Other'&&p.otherType?p.otherType:p.type)),
                React.createElement('td',{'data-xr':ri,'data-xc':4,style:{background:sel(4)}},React.createElement('span',{style:{color:'var(--red)',fontWeight:600}},rupee(Number(p.amount)))),
                React.createElement('td',null,p.approvedBy),
                React.createElement('td',null,p.month),
                React.createElement('td',null,p.remarks),
                React.createElement('td',null,
                  React.createElement('div',{style:{display:'flex',gap:4}},
                    React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>openEdit(p)},'Edit'),
                    React.createElement('button',{'aria-label':'Delete',className:'btn btn-sm',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.3)',color:'var(--red)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11},onClick:()=>setShowDelete(p)},React.createElement(IconTrash,{size:14}))
                  )
                )
              );
            }))
          )
        ),
        penFilters.Portal(),
        penCellRange.Toolbar()
        )
    ),
    showModal&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowModal(false)},
      React.createElement('div',{className:'modal',style:{width:540},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},editItem?'Edit Penalty':'Add Penalty'),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-73'},'Employee *'),React.createElement('select',{id:'f-73',className:'form-control',value:form.emp,onChange:fc('emp')},React.createElement('option',{value:''},'— Select —'),EMPLOYEES.map(e=>React.createElement('option',{key:e.id,value:e.name},e.name)))),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-74'},'Date'),React.createElement('input',{id:'f-74',type:'date',className:'form-control',value:form.date,onChange:fc('date')}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-75'},'Penalty Type'),React.createElement('select',{id:'f-75',className:'form-control',value:form.type,onChange:fc('type')},PENALTY_TYPES.map(t=>React.createElement('option',{key:t},t)))),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-76'},'Amount (₹) *'),React.createElement('input',{id:'f-76',type:'number',className:'form-control',value:form.amount,onChange:fc('amount'),placeholder:'0'}))
        ),
        form.type==='Other'&&React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-75b'},'Specify Penalty Type *'),React.createElement('input',{id:'f-75b',className:'form-control',value:form.otherType,onChange:fc('otherType'),placeholder:'e.g. Left workstation unattended'})),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-77'},'Approved By'),React.createElement('input',{id:'f-77',className:'form-control',value:form.approvedBy,onChange:fc('approvedBy'),placeholder:'Manager name'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-78'},'Deduction Month'),React.createElement('input',{id:'f-78',className:'form-control',value:form.month,onChange:fc('month'),placeholder:'e.g. Jan 2024'}))
        ),
        React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-80'},'Mode of Recovery'),React.createElement('select',{id:'f-80',className:'form-control',value:form.recoveryMode,onChange:fc('recoveryMode')},RECOVERY_MODES.map(m=>React.createElement('option',{key:m},m)))),
        React.createElement('div',{className:'form-group',style:{marginBottom:14}},React.createElement('label',{htmlFor:'f-79'},'Remarks'),React.createElement('input',{id:'f-79',className:'form-control',value:form.remarks,onChange:fc('remarks'),placeholder:'Additional notes'})),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowModal(false)},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',onClick:save},editItem?'Save Changes':'Add Penalty')
        )
      )
    ),
    showDelete&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowDelete(null)},
      React.createElement('div',{className:'modal',style:{width:400},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title',style:{color:'var(--red)'}},'Delete Penalty'),
        React.createElement('div',{style:{fontSize:13,color:'var(--text2)',marginBottom:20}},'Delete penalty record for ',React.createElement('b',null,showDelete.emp),'? This cannot be undone.'),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowDelete(null)},'Cancel'),
          React.createElement('button',{className:'btn btn-danger',onClick:()=>{if(penBlockIfLocked(showDelete.date))return;setPenalties(prev=>prev.filter(p=>p.id!==showDelete.id));setShowDelete(null);}},'Delete')
        )
      )
    )
  );
}

// Common TDS sections under the Income Tax Act relevant to a salon business's typical vendor/
// recurring payments — standard rate shown is a starting point (auto-filled, always editable,
// since actual applicable rate can vary — e.g. no-PAN cases attract a higher rate).
// ── Old Act (Income-tax Act, 1961) — applies to deductions before 1 April 2026. 194H's rate was
// cut from 5% to 2% by Finance Act 2024, effective 1 Oct 2024 — reflected here since that change
// predates the new Act and applies regardless of which Act is otherwise in force. ──
const TDS_SECTIONS_OLD=[
  {code:'194C',label:'194C — Contractor (company / firm / others)',rate:2},
  {code:'194C-IH',label:'194C — Contractor (Individual / HUF)',rate:1},
  {code:'194J',label:'194J(b) — Professional Services',rate:10},
  {code:'194J(a)',label:'194J(a) — Technical Services / Call centre / Royalty on films',rate:2},
  {code:'194H',label:'194H — Commission or Brokerage',rate:2},
  {code:'194D',label:'194D — Insurance Commission',rate:2},
  {code:'194I(a)',label:'194I(a) — Rent (Plant & Machinery)',rate:2},
  {code:'194I(b)',label:'194I(b) — Rent (Land / Building / Furniture)',rate:10},
  {code:'194IB',label:'194-IB — Rent paid by Individual / HUF (not under audit), above ₹50,000 a month',rate:2},
  {code:'194IA',label:'194-IA — Purchase of Immovable Property (₹50 lakh or more)',rate:1},
  {code:'194M',label:'194M — Contract / Professional / Commission paid by Individual / HUF (not under audit)',rate:2},
  {code:'194Q',label:'194Q — Purchase of Goods',rate:0.1},
  {code:'194O',label:'194O — E-commerce Operator payments',rate:0.1},
  {code:'194R',label:'194R — Business Perquisite / Benefit',rate:10},
  {code:'194A',label:'194A — Interest (other than securities)',rate:10},
  {code:'194T',label:'194T — Salary / Remuneration / Interest to Partners',rate:10},
  {code:'195',label:'195 — Payment to Non-resident (rate as per Act / DTAA)',rate:''},
  {code:'Other',label:'Other',rate:''},
];
// ── New Act (Income-tax Act, 2025) — applies to deductions from 1 April 2026 onward. The old
// 194-series sections are consolidated into Section 393, identified by a 4-digit payment code
// instead of a section letter; rates and thresholds carry over unchanged, only the identifier
// changes. Payment codes below are the commonly-cited indicative mapping pending final CBDT
// notification — confirm against the notified list before relying on these for an actual filing.
// 1007 and 1025 are marked "check code": only one source gives them, as an inferred mapping. ──
const TDS_SECTIONS_NEW=[
  {code:'393-1024',label:'Payment Code 1024 — Contractor, company / firm / others (§393(1) Sl.6(i)) · was 194C',rate:2},
  {code:'393-1023',label:'Payment Code 1023 — Contractor, Individual / HUF (§393(1) Sl.6(i)) · was 194C',rate:1},
  {code:'393-1027',label:'Payment Code 1027 — Professional Services (§393(1) Sl.6(iii)) · was 194J',rate:10},
  {code:'393-1026',label:'Payment Code 1026 — Technical Services (§393(1) Sl.6(iii)) · was 194J',rate:2},
  {code:'393-1028',label:'Payment Code 1028 — Director’s fees / commission (not salary) (§393(1) Sl.6(iii)) · was 194J',rate:10},
  {code:'393-1006',label:'Payment Code 1006 — Commission or Brokerage (§393(1) Sl.1(ii)) · was 194H',rate:2},
  {code:'393-1005',label:'Payment Code 1005 — Insurance Commission (§393(1) Sl.1(i)) · was 194D',rate:2},
  {code:'393-1008',label:'Payment Code 1008 — Rent, Plant & Machinery (§393(1) Sl.2(ii)) · was 194I(a)',rate:2},
  {code:'393-1009',label:'Payment Code 1009 — Rent, Land / Building / Furniture (§393(1) Sl.2(ii)) · was 194I(b)',rate:10},
  {code:'393-1007',label:'Payment Code 1007 (check code) — Rent paid by Individual / HUF, not under audit (§393(1) Sl.2(i)) · was 194-IB',rate:2},
  {code:'393-1025',label:'Payment Code 1025 (check code) — Contract / Professional / Commission paid by Individual / HUF (§393(1) Sl.6(ii)) · was 194M',rate:2},
  {code:'393-1031',label:'Payment Code 1031 — Purchase of Goods (§393(1) Sl.8(ii)) · was 194Q',rate:0.1},
  {code:'393-1035',label:'Payment Code 1035 — E-commerce Operator payments (§393(1) Sl.8(v)) · was 194O',rate:0.1},
  {code:'393-1033',label:'Payment Code 1033 — Business Perquisite / Benefit (§393(1) Sl.8(iv)) · was 194R',rate:10},
  {code:'393-1022',label:'Payment Code 1022 — Interest, other than securities (§393(1) Sl.5) · was 194A',rate:10},
  {code:'393-1067',label:'Payment Code 1067 — Salary / Remuneration / Interest to Partners (§393(3) Sl.7) · was 194T',rate:10},
  {code:'393-1057',label:'Payment Code 1057 — Payment to Non-resident (§393(2)) · was 195',rate:''},
  {code:'Other',label:'Other',rate:''},
];
const TDS_ACT_CUTOVER_ISO='2026-04-01'; // Income-tax Act, 2025 came into force on this date
// Which section list applies for a given date — pass the date the TDS is actually being
// deducted on (defaults to today, i.e. "currently applicable", same convention as
// gstInputAllowedAsOf uses for the GST Input Credit cutoff elsewhere in this file).
function tdsSectionsAsOf(dateIso){
  const d=dateIso||localTodayIso();
  return d>=TDS_ACT_CUTOVER_ISO?TDS_SECTIONS_NEW:TDS_SECTIONS_OLD;
}
// Backward-compat alias — a few older call sites reference TDS_SECTIONS directly; keep it
// pointing at whichever list is currently applicable so nothing silently reverts to stale law.
const TDS_SECTIONS=tdsSectionsAsOf();
// TDS Amount for one recurring-expense-style record ({amount, tdsApplicable, tdsRate}) — per
// CBDT Circular 23/2017, TDS is computed on the amount EXCLUDING GST when GST is shown
// separately on the invoice, so this uses the Taxable/Base Amount, never the GST-inclusive
// Invoice Value.
function tdsAmountOf(it){
  if(!it||!it.tdsApplicable)return 0;
  const base=Number(it.amount)||0;
  const rate=Number(it.tdsRate)||0;
  return Math.round(base*rate/100);
}
// Advances paid to vendors from Bank → Mapping that aren't adjusted against a bill yet:
// bank lines marked vendorAdvance (js/10) with no linked invoice. {vendorId: amount}
// What is left of a vendor advance after the part adjusted against bills (vendorAdvance.applied).
function vendorAdvanceLeft(r){if(!r||!r.vendorAdvance)return 0;return Math.round(((Number(r.vendorAdvance.amount)||Number(r.debit)||0)-(Number(r.vendorAdvance.applied)||0))*100)/100;}
function vendorAdvancesFor(sid){const out={};if(sid==null)return out;const vendors=loadVendors(sid)||[];
  (typeof bankRowsFor==='function'?bankRowsFor(sid):[]).forEach(r=>{if(!r||!r.vendorAdvance||r.linkedInvoice)return;
    const v=vendors.find(x=>x.name===r.vendorOverride);if(!v)return;const left=vendorAdvanceLeft(r);if(left<=0.5)return;out[v.id]=Math.round(((out[v.id]||0)+left)*100)/100;});
  return out;}
function VendorSheet({salon,period,pendingVendorCategory,pendingVendorPaymentDate,onConsumePendingVendorCategory}={}){
  const salonId=salon?.id;
  const BLANK_V={id:'',name:'',address:'',gst:'',cat:defaultVendorCategoryFor(salonId),contact:'',phone:'',terms:'30 days',status:'Active',tdsApplicable:false,tdsSection:'',tdsRate:'',
    bankName:'',accountNo:'',ifsc:'',accountHolder:'',email:''};
  const BLANK_INV={periodFrom:'',periodTo:'',splitFirst:'',vendorId:'',invoiceNo:'',invoiceDate:'',amount:'',dueDate:'',desc:'',attachment:null,docNature:'Tax Invoice',bookingDate:'',igst:'',cgst:'',sgst:'',roundOff:'',freight:'',linkedPI:'',category:'',assetLines:[],
    newVendorName:'',newVendorGst:'',newVendorPhone:'',newVendorTerms:'30 days'}; // new* = "+ Add New Vendor" from the invoice form
  const BLANK_PAY={invoiceId:null,editingPaymentId:null,paidAmount:'',paidDate:localTodayIso(),mode:'NEFT',ref:'',note:'',fromDailySales:false};

  const [vendors,setVendors]=useState(()=>loadVendors(salonId));
  // Saved vendor by vendor into what is stored now (bankMergeRows, js/33): a change made meanwhile elsewhere is kept.
  const vendorsBaseRef=useRef(vendors);
  useEffect(()=>{const base=vendorsBaseRef.current;if(base===vendors)return;const st=loadVendors(salonId);const S=JSON.stringify;let next=vendors;
    if(S(st)!==S(base)&&S(st)!==S(vendors))next=bankMergeRows(base,vendors,st);
    saveVendors(next,salonId);vendorsBaseRef.current=next;if(next!==vendors)setVendors(next);},[vendors,salonId]);
  const {success:toastSuccess,error:toastError,toast:invToast,info:toastInfo}=useToast();
  const vendIsLocked=(dateStr0)=>{const dateStr=toISO(dateStr0)||dateStr0;
    const p=String(dateStr||'').split('-');
    if(p.length!==3)return false;
    return isVendorMonthLockedFor(salonId,Number(p[0]),Number(p[1])-1)||isBackdateBlocked(salonId,dateStr);
  };
  const [showVL,setShowVL]=useState(false); // Vendors → 🔒 Months (js/66)
  const vendBlockIfLocked=(dateStr0)=>{const dateStr=toISO(dateStr0)||dateStr0;
    if(!vendIsLocked(dateStr))return false;
    {const p=String(dateStr||'').split('-');if(p.length===3&&!isVendorMonthLockedFor(salonId,Number(p[0]),Number(p[1])-1)){toastError(backdateBlockMessage(salonId));return true;}}
    toastError(typeof vendorLockedMessage==='function'?vendorLockedMessage(salonId,dateStr):monthLockedMessage(salonId,dateStr));
    return true;
  };

  // invoices: [{vendorId,invoiceNo,invoiceDate,amount,dueDate,desc,attachment,payments:[{paidAmount,paidDate,mode,ref,note}]}]
  const DEFAULT_INVOICES=[
    {vendorId:'V001',invoiceNo:'LOI-2024-001',invoiceDate:'2024-01-05',amount:45000,dueDate:'2024-02-04',desc:'Hair care products – Jan batch',attachment:null,docNature:'Tax Invoice',bookingDate:'2024-01-05',igst:'',cgst:'',sgst:'',roundOff:'',linkedPI:'',payments:[]},
    {vendorId:'V002',invoiceNo:'WP-2024-011',invoiceDate:'2024-01-10',amount:12000,dueDate:'2024-02-24',desc:'Wella color range',attachment:null,docNature:'Tax Invoice',bookingDate:'2024-01-10',igst:'',cgst:'',sgst:'',roundOff:'',linkedPI:'',payments:[]},
    {vendorId:'V003',invoiceNo:'SC-2024-003',invoiceDate:'2024-01-12',amount:8500,dueDate:'2024-01-27',desc:'Monthly housekeeping Jan',attachment:null,docNature:'Tax Invoice',bookingDate:'2024-01-12',igst:'',cgst:'',sgst:'',roundOff:'',linkedPI:'',payments:[{paidAmount:8500,paidDate:'2024-01-26',mode:'NEFT',ref:'TXN2024012601',note:'Cleared'}]},
    {vendorId:'V004',invoiceNo:'TF-2024-007',invoiceDate:'2024-01-15',amount:28000,dueDate:'2024-03-15',desc:'AC servicing + chair repair',attachment:null,docNature:'Tax Invoice',bookingDate:'2024-01-15',igst:'',cgst:'',sgst:'',roundOff:'',linkedPI:'',payments:[]},
  ];
  const [invoices,setInvoices]=useState(()=>loadVendorInvoices(salonId));
  // Saved bill by bill into what is stored now: a payment or link added meanwhile by Bank Statement, Daily Sales & Exp,
  // another tab or another device is not overwritten. What the save refused (a locked month) shows as stored.
  const invBaseRef=useRef(invoices);
  useEffect(()=>{const base=invBaseRef.current;if(base===invoices)return;const st=loadVendorInvoices(salonId);const S=JSON.stringify;let next=invoices;
    if(S(st)!==S(base)&&S(st)!==S(invoices))next=bankMergeRows(base,invoices,st);
    saveVendorInvoices(next,salonId);const saved=loadVendorInvoices(salonId);const fin=S(saved)===S(next)?next:saved;
    invBaseRef.current=fin;if(fin!==invoices)setInvoices(fin);},[invoices,salonId]);
  useEffect(()=>{let tm=null;const pull=()=>{clearTimeout(tm);tm=setTimeout(()=>{const S=JSON.stringify;
      const st=loadVendorInvoices(salonId);const b=invBaseRef.current;if(S(st)!==S(b)){invBaseRef.current=st;setInvoices(cur=>cur===b?st:bankMergeRows(b,cur,st));}
      const sv=loadVendors(salonId);const bv=vendorsBaseRef.current;if(S(sv)!==S(bv)){vendorsBaseRef.current=sv;setVendors(cur=>cur===bv?sv:bankMergeRows(bv,cur,sv));}
      try{setBankRows(loadBankStatementRows(salonId));}catch(e){}},400);};
    ['focus','storage','fd-bills-changed'].forEach(n=>window.addEventListener(n,pull));return()=>{clearTimeout(tm);['focus','storage','fd-bills-changed'].forEach(n=>window.removeEventListener(n,pull));};},[salonId]);

  const [tab,setTab]=useState('master'); // opens on the vendor grid
  const [invView,setInvView]=useState('all'); // all | month | pending | pendingMonth          // 'master' | 'invoices' | 'outstanding' | 'performa' | 'dashboard'
  // Daily Sales & Exp signals here after a payment entry on a category-gated row (e.g.
  // Maintenance Expenses) — jump straight to that invoice's Record Payment modal so it can be
  // marked paid immediately, instead of leaving the person to go find it manually.
  useEffect(()=>{
    if(!pendingVendorCategory)return;
    const open=invoices.filter(inv=>inv.docNature!=='Performa Invoice'&&!isReducingNote(inv)&&(inv.category||'')===pendingVendorCategory&&(Number(inv.amount)-(inv.payments||[]).reduce((s,p)=>s+Number(p.paidAmount||0),0))>0.5);
    // Several open bills of the category: the list is filtered to them to pick from (never the first one guessed).
    if(open.length!==1){setFilterCat(pendingVendorCategory);setInvView('pending');setTab('invoices');if(open.length)toastInfo(open.length+' bills of '+pendingVendorCategory+' are open — pick the one this payment is for.');}
    const match=open.length===1?open[0]:null;
    if(match){
      // Mode:'Cash' — this trigger only ever fires from a Daily Sales & Exp payment entry, and
      // that sheet is the cash register, so the payment behind it is genuinely cash, not the
      // generic 'NEFT' default this form normally opens with. paidDate likewise comes from the
      // actual day column that was entered on Daily Sales & Exp, not today's real-world date —
      // falls back to BLANK_PAY's today-default only if somehow not provided.
      // The amount is typed — the bill's balance is not assumed to be what was paid.
      setPayForm({...BLANK_PAY,invoiceId:match.id,paidAmount:'',mode:'Cash',fromDailySales:true,...(pendingVendorPaymentDate?{paidDate:pendingVendorPaymentDate}:{})});
      setShowPayModal(true);setTab('outstanding');
    }
    if(onConsumePendingVendorCategory)onConsumePendingVendorCategory();
  },[pendingVendorCategory,pendingVendorPaymentDate]);
  const [showVendorModal,setShowVendorModal]=useState(false);
  const vendorForBill=useRef(false); // Add Vendor opened from a bill's “+ Add New Vendor” → the new vendor is put on that bill
  const [showVendorList,setShowVendorList]=useState(false); // 📋 Vendors list with Edit per vendor
  const [showInvModal,setShowInvModal]=useState(false);
  const [editInvoiceId,setEditInvoiceId]=useState(null); // null = adding new, string = editing the invoice with this id
  const [showIntake,setShowIntake]=useState(false);
  const invPhone=typeof useIsPhone==='function'?useIsPhone():false;
  const [intakeInitial,setIntakeInitial]=useState(null); // {ai, attachment, draftId} — a bill from the WhatsApp inbox
  const [showWaInbox,setShowWaInbox]=useState(false);
  const waNew=waInboxLoad(salonId).filter(x=>x.status==='new').length;
  const [bulkImportResult,setBulkImportResult]=useState(null);
  const bulkFileRef=useRef(null);
  const [bulkBusy,setBulkBusy]=useState(false);
  const [showPayModal,setShowPayModal]=useState(false);
  const [payMode,setPayMode]=useState('pay'); // 'pay' | 'paid' (mark as paid with date) | 'bank' (map with bank statement)
  const [bankAll,setBankAll]=useState(false);const [bankQ,setBankQ]=useState('');const [bankLinkFor,setBankLinkFor]=useState(null);const [payBankFor,setPayBankFor]=useState(null); // {invId,payId}
  const [dashBankQ,setDashBankQ]=useState('');const [nudgeHidden,setNudgeHidden]=useState(false);const [vendorBankFor,setVendorBankFor]=useState(null);const [dashBankAll,setDashBankAll]=useState(false);
  // Payment History (edit / view invoice): each payment's bank link — 🔗 Linked, or a button to pick the bank debit.
  const payBankCtl=(invId,p0)=>{const inv=invoices.find(i=>i.id===invId);if(!inv)return null;const p=(inv.payments||[]).find(q=>q.id===p0.id)||p0;
    if(p.mode==='TDS'||!(Number(p.paidAmount)>0))return null;
    if(String(p.linkId||'').startsWith('bank-')){const r=bankRows.find(x=>'bank-'+x.id===p.linkId);return React.createElement('span',{className:'badge badge-green','data-pay-banklinked':p.id,title:r?'Bank debit '+r.transactionDate+' ₹'+r.debit+' — '+r.description:'Linked to a bank statement line'},'🔗 Bank');}
    if(p.mode==='Cash')return null;
    return React.createElement(React.Fragment,null,React.createElement('button',{className:'btn btn-ghost btn-sm','data-pay-banklink':p.id,style:{padding:'2px 6px',fontSize:10.5},title:'Pick the bank debit that paid this',onClick:()=>setPayBankFor({invId,payId:p.id})},'🔗 Link with Bank'),
      payBankFor&&payBankFor.invId===invId&&payBankFor.payId===p.id?React.createElement(VpBankLinkModal,{sid:salonId,inv,vendor:vendors.find(x=>x.id===inv.vendorId),payments:[p],bankRows,invoices,onClose:()=>setPayBankFor(null),onLink:(pid,row)=>{linkPaidToBank(inv,pid,row);setPayBankFor(null);}}):null);};
  const linkPaidToBank=(inv,payId,row,quiet)=>{const v=vendors.find(x=>x.id===inv.vendorId);const key=invoiceKeyFor(inv);const p0=(inv.payments||[]).find(p=>p.id===payId)||{};
    // bankLinkedManual: entered by hand — unlinking the bank line later keeps the payment, only the link goes.
    setInvoices(prev=>prev.map(i=>i.id===inv.id?{...i,payments:(i.payments||[]).map(p=>p.id===payId?{...p,linkId:'bank-'+row.id,bankLinkedManual:true}:p)}:i));
    const fresh=loadBankStatementRows(salonId);const upd=fresh.map(r=>r.id===row.id?{...r,...bankRowKeysPatch([...bankRowInvKeys(r),key]),nature:r.nature||'Vendor Payment',...(v&&!r.vendorOverride?{vendorOverride:v.name}:{})}:r);
    saveBankStatementRows(upd,salonId);setBankRows(upd);
    // Already sent to Tally as a payment voucher → the bank line carries the same payment: mark it sent, so it never goes twice.
    try{const pushed=loadTallyPushed(salonId);const pk=p0.multiPayGroup?'g'+p0.multiPayGroup:'p'+inv.id+'|'+(p0.id||'');
      if(pushed.pay&&pushed.pay[pk]&&!pushed.bank[row.id]){const r2=upd.find(r=>r.id===row.id)||row;pushed.bank[row.id]={at:pushed.pay[pk].at,sig:tallyBankSig(r2),viaPay:pk,manual:true};saveTallyPushed(salonId,pushed);
        if(!quiet)toastInfo('This payment is already in Tally — the bank line is marked as sent, so it is not sent again.');}}catch(e){}
    try{journalBankMapping(salonId,row,'Linked to paid invoice '+inv.invoiceNo+(v?' of '+v.name:''));}catch(e){}
    try{logAuditEvent(salonId,{entity:'Vendor bill',entityId:inv.id,action:'Linked with bank',summary:'Payment of '+inv.invoiceNo+' linked to bank debit '+(row.transactionDate||'')+' ₹'+row.debit});}catch(e){}
    setBankLinkFor(null);if(!quiet)toastSuccess('Linked with the bank debit of '+(row.transactionDate||''));};
  const linkPIAdvance=(pi,row)=>{const v=vendors.find(x=>x.id===pi.vendorId);if(!v)return;const key=pi.vendorId+'|'+pi.invoiceNo;
    // Same checks as changing the line in Bank Statement: month Final, already in Tally; and not more than the PI.
    {const cur=(loadBankStatementRows(salonId)||[]).find(r=>r.id===row.id)||row;
     if(typeof bankLockOk==='function'&&!bankLockOk(salonId,cur,'link it as an advance')){setBankLinkFor(null);return;}
     if(typeof bankEditGuard==='function'&&bankEditGuard(salonId,cur,'vendorAdvance')===null){setBankLinkFor(null);return;}
     const before=bankRows.filter(r=>r&&r.vendorAdvance&&r.vendorAdvance.pi===key&&r.id!==row.id).reduce((t,r)=>t+(Number(r.vendorAdvance.amount)||Number(r.debit)||0),0);const piAmt=Number(pi.amount)||0;
     if(piAmt>0&&before+(Number(row.debit)||0)>piAmt+0.5&&!window.confirm('Advances against PI '+pi.invoiceNo+' would come to '+rupee(before+(Number(row.debit)||0))+' — more than the PI of '+rupee(piAmt)+'. Link anyway?')){setBankLinkFor(null);return;}}
    if(typeof requireApproval==='function'&&typeof controlOn==='function'&&controlOn('rcApproveAbove',salonId)&&!requireApproval({control:'rcApproveAbove',sid:salonId,key:salonId+'|vadv|'+row.id,summary:'Advance ₹'+row.debit+' to '+v.name+' against PI '+pi.invoiceNo})){setBankLinkFor(null);return;}
    const fresh=loadBankStatementRows(salonId);const upd=fresh.map(r=>r.id===row.id?{...r,vendorOverride:v.name,nature:'Vendor Payment',vendorAdvance:{amount:Number(r.debit)||0,on:localTodayIso(),pi:key},aiTagged:false}:r);
    saveBankStatementRows(upd,salonId);setBankRows(upd);
    try{journalBankMapping(salonId,row,'Advance to vendor '+v.name+' against PI '+pi.invoiceNo);}catch(e){}
    try{logAuditEvent(salonId,{entity:'Bank Statement',entityId:String(row.id),action:'Vendor advance',summary:'₹'+row.debit+' on '+(row.transactionDate||'')+' linked as advance against PI '+pi.invoiceNo+' of '+v.name});}catch(e){}
    setBankLinkFor(null);toastSuccess('Linked as advance against PI '+pi.invoiceNo);};
  // Vendor advance (a bank debit paid before the bill) adjusted against a bill: a payment on the bill linked to that
  // bank line; the advance keeps what is left (vendorAdvance.applied). Advance against this bill's PI first, then oldest.
  const advRowsFor=vid=>{const v=vendors.find(x=>x.id===vid);if(!v)return[];return bankRows.filter(r=>r&&r.vendorAdvance&&!r.linkedInvoice&&r.vendorOverride===v.name&&vendorAdvanceLeft(r)>0.5);};
  const advLeftFor=vid=>Math.round(advRowsFor(vid).reduce((t,r)=>t+vendorAdvanceLeft(r),0)*100)/100;
  const adjustAdvance=(inv,ask)=>{const cur=invoices.find(i=>i.id===inv.id)||inv;let bal=getBalance(cur);if(!(bal>0.5)||isPI(cur)||isReducingNote(cur))return;
    if(invoiceNeedsApproval(cur,salonId)){alert('Invoice '+cur.invoiceNo+' needs a Super Admin’s approval before it can be paid.');return;}
    const mine=r=>r.vendorAdvance.pi&&r.vendorAdvance.pi===cur.linkedPI?1:0;
    const list=advRowsFor(cur.vendorId).sort((a,b)=>(mine(b)-mine(a))||String(toISO(a.transactionDate)||'').localeCompare(String(toISO(b.transactionDate)||'')));
    const plan=[];list.forEach(r=>{if(bal<=0.5)return;const a=Math.round(Math.min(vendorAdvanceLeft(r),bal)*100)/100;plan.push({r,a});bal-=a;});if(!plan.length)return;
    const tot=plan.reduce((t,x)=>t+x.a,0);
    if(ask!==false&&!window.confirm('Adjust the advance paid to '+getVendorName(cur.vendorId)+' against invoice '+cur.invoiceNo+'?\n\n'+plan.map(x=>'• '+rupee(x.a)+' from the bank payment of '+x.r.transactionDate+(x.r.vendorAdvance.pi?' (advance against PI '+String(x.r.vendorAdvance.pi).split('|').slice(1).join('|')+')':'')).join('\n')+'\n\nThe invoice balance goes down by '+rupee(tot)+'.'))return;
    const key=invoiceKeyFor(cur);
    setInvoices(prev=>prev.map(i=>{if(i.id!==cur.id)return i;const ps=[...(i.payments||[])];plan.forEach(x=>ps.push({id:vendorPayNewId(salonId,{id:i.id,payments:ps}),paidAmount:x.a,paidDate:toISO(x.r.transactionDate)||localTodayIso(),mode:'Bank Transfer',ref:x.r.refNo||'',note:'Advance adjusted — paid '+(x.r.transactionDate||''),linkId:'bank-'+x.r.id,advanceAdjusted:true}));return{...i,payments:ps};}));
    const fresh=loadBankStatementRows(salonId);const upd=fresh.map(r=>{const x=plan.find(q=>q.r.id===r.id);if(!x||!r.vendorAdvance)return r;
      const adv={...r.vendorAdvance,applied:Math.round(((Number(r.vendorAdvance.applied)||0)+x.a)*100)/100,keys:[...new Set([...(r.vendorAdvance.keys||[]),key])]};const full=vendorAdvanceLeft({...r,vendorAdvance:adv})<=0.5;
      return{...r,vendorAdvance:adv,...(full?bankRowKeysPatch(adv.keys):{})};});
    saveBankStatementRows(upd,salonId);setBankRows(upd);
    try{logAuditEvent(salonId,{entity:'Vendor bill',entityId:cur.id,action:'Advance adjusted',summary:rupee(tot)+' of the advance to '+getVendorName(cur.vendorId)+' adjusted against '+cur.invoiceNo});}catch(e){}
    toastSuccess(rupee(tot)+' advance adjusted against '+cur.invoiceNo);};
  const [advAskFor,setAdvAskFor]=useState(null); // {vendorId, invoiceNo}: a bill just saved for a vendor with an advance
  useEffect(()=>{if(!advAskFor)return;const inv=invoices.find(i=>String(i.vendorId)===String(advAskFor.vendorId)&&i.invoiceNo===advAskFor.invoiceNo&&!isPI(i));if(!inv)return;setAdvAskFor(null);setTimeout(()=>adjustAdvance(inv,true),60);},[invoices,advAskFor]);
  const advBtn=(inv,attr)=>{const left=advLeftFor(inv.vendorId);if(!(left>0.5)||!(getBalance(inv)>0.5)||isPI(inv)||isReducingNote(inv)||invoiceNeedsApproval(inv,salonId))return null;
    return React.createElement('button',{className:'btn btn-sm btn-ghost',[attr]:inv.id,title:rupee(left)+' paid in advance to this vendor is not yet adjusted against a bill',style:{padding:'3px 8px',fontSize:11,whiteSpace:'nowrap',color:'#b45309'},onClick:()=>adjustAdvance(inv,true)},'⇄ Adjust advance '+rupee(Math.min(left,getBalance(inv))));};
  const unlinkPIAdvance=(row)=>{const cur=(loadBankStatementRows(salonId)||[]).find(r=>r.id===row.id)||row;const adv=cur.vendorAdvance||{};
    // Part of it already adjusted against bills: those payments are linked to this line, so the advance stays.
    const used=Number(adv.applied)||0;const onBills=invoices.filter(i=>(i.payments||[]).some(p=>p.linkId==='bank-'+cur.id));
    if(used>0.5||onBills.length){window.alert(rupee(used||onBills.reduce((t,i)=>t+(i.payments||[]).filter(p=>p.linkId==='bank-'+cur.id).reduce((a,p)=>a+(Number(p.paidAmount)||0),0),0))+' of this advance is already adjusted against '+(onBills.map(i=>i.invoiceNo).join(', ')||'a bill')+'. Delete those payments on the bills first, then unlink it.');return;}
    if(typeof bankLockOk==='function'&&!bankLockOk(salonId,cur,'unlink the advance'))return;
    if(typeof bankEditGuard==='function'&&bankEditGuard(salonId,cur,'unlink')===null)return;
    if(!window.confirm('Remove this bank debit from the Performa Invoice? It stays a vendor payment to '+(cur.vendorOverride||'the vendor')+', no longer an advance — link it to a bill or map it again in Bank Statement.'))return;
    const fresh=loadBankStatementRows(salonId);const upd=fresh.map(r=>{if(r.id!==cur.id)return r;const n={...r};delete n.vendorAdvance;return n;});saveBankStatementRows(upd,salonId);setBankRows(upd);
    try{journalBankMapping(salonId,cur,'Advance against PI '+String(adv.pi||'').split('|').slice(1).join('|')+' unlinked');}catch(e){}
    try{logAuditEvent(salonId,{entity:'Bank Statement',entityId:String(cur.id),action:'Vendor advance unlinked',summary:'₹'+cur.debit+' on '+(cur.transactionDate||'')+' no longer an advance against PI '+String(adv.pi||'').split('|').slice(1).join('|')});}catch(e){}};
  const [histInv,setHistInv]=useState(null);
  const [bulkPaidAsk,setBulkPaidAsk]=useState(null); // bulk Mark Paid in Full: {date, mode, ref}
  const openPayFor=(inv,mode)=>{setPayForm({...BLANK_PAY,invoiceId:inv.id,paidAmount:getBalance(inv),paidDate:localTodayIso()});setMatchedBankRowId(null);setPayMode(mode||'pay');setBankAll(mode==='bank');setBankQ('');setShowPayModal(true);};
  const [showViewModal,setShowViewModal]=useState(false);
  const [editVendor,setEditVendor]=useState(null);  // null=add, obj=edit
  const [vForm,setVForm]=useState(BLANK_V);
  const [invForm,setInvForm]=useState(BLANK_INV);
  const [payForm,setPayForm]=useState(BLANK_PAY);
  // ── Match a payment against a Bank Statement debit transaction, so recording a payment can
  // auto-fill from what actually left the account instead of being typed in from scratch. ──
  const [bankRows,setBankRows]=useState(()=>loadBankStatementRows(salonId));
  const refreshBankRows=()=>setBankRows(loadBankStatementRows(salonId));
  const [matchedBankRowId,setMatchedBankRowId]=useState(null);
  const applyBankMatch=(row,invId)=>{
    const inv=invoices.find(x=>x.id===invId);
    if(!inv)return;
    const bal=Number(inv.amount)-inv.payments.reduce((s,p)=>s+Number(p.paidAmount),0);
    setPayForm(f=>({...f,paidAmount:String(row.debit||bal),paidDate:toISODate(row.transactionDate),mode:'Bank Transfer',ref:row.refNo||''}));
    setMatchedBankRowId(row.id);
  };
  const toISODate=(dmy)=>{const m=String(dmy||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):localTodayIso();};
  const [viewInv,setViewInv]=useState(null);
  // Actively asks "is this Tax Invoice against a pending PI?" whenever the selected vendor has
  // one open — rather than leaving it as an easy-to-miss optional dropdown.
  const [piPrompt,setPiPrompt]=useState('no'); // 'unanswered' | 'yes' | 'no'
  useEffect(()=>{
    if(!showInvModal)return;
    if(invForm.linkedPI&&(['Performa Invoice','Credit Note','Debit Note'].includes(invForm.docNature)||String(invForm.linkedPI).split('|')[0]!==String(invForm.vendorId)))setInvForm(f=>({...f,linkedPI:''}));
    if(invForm.docNature==='Performa Invoice'||invForm.docNature==='Credit Note'||invForm.docNature==='Debit Note'){setPiPrompt('no');return;}
    if(editInvoiceId!==null&&invForm.linkedPI&&String(invForm.linkedPI).split('|')[0]===String(invForm.vendorId)){setPiPrompt('yes');return;}
    if(editInvoiceId!==null&&!invoices.some(inv=>inv.docNature==='Performa Invoice'&&inv.vendorId===invForm.vendorId&&isPIOpen(inv))){setPiPrompt('no');return;}
    const openPIsForVendor=invoices.filter(inv=>inv.docNature==='Performa Invoice'&&inv.vendorId===invForm.vendorId&&isPIOpen(inv));
    setPiPrompt(invForm.vendorId&&openPIsForVendor.length>0?'unanswered':'no');
    // eslint-disable-next-line
  },[invForm.vendorId,invForm.docNature,showInvModal,editInvoiceId]);
  const [filterVendor,setFilterVendor]=useState('');
  const [filterCat,setFilterCat]=useState(''); // Invoices & Payments: category filter (the bill's own category, else its vendor's)
  const [outstandingSearch,setOutstandingSearch]=useState('');
  const [performaSearch,setPerformaSearch]=useState('');
  const [search,setSearch]=useState(()=>{try{const j=sessionStorage.getItem('sos_jump_inv');if(j){sessionStorage.removeItem('sos_jump_inv');return j;}}catch(e){}return'';});

  const vc=(k)=>(e)=>setVForm(f=>({...f,[k]:e.target.value}));
  const vcCheck=(k)=>(e)=>setVForm(f=>({...f,[k]:e.target.checked}));
  const ic=(k)=>(e)=>setInvForm(f=>({...f,[k]:e.target.value}));
  // IGST vs CGST+SGST from the outlet's and the chosen vendor's GSTIN state codes.
  const invVendorGst=invForm.vendorId==='__new__'?invForm.newVendorGst:((vendors.find(v=>v.id===invForm.vendorId)||{}).gst);
  const invSupply=gstSupplyTypeFor(salonId,invVendorGst);
  const invNoGst=typeof billGstBlocked==='function'&&billGstBlocked(invForm.vendorId,invVendorGst); // js/83: vendor without GSTIN can't charge GST
  useEffect(()=>{if(invSupply)setInvForm(f=>{const g=gstFieldsForSupply(f,invSupply);return g===f?f:g;});},[invSupply]);
  // ── Fixed Assets — a single invoice can cover several distinct assets (e.g. chairs + mirror +
  // reception desk on one bill), each of which needs its own name and amount so it can later be
  // assigned its own depreciation Block (Depreciation tab) — a single "Asset Name" field can't
  // represent that. assetLines is the array; each line gets its own stable id so the Depreciation
  // tab can assign each one a Block independently, keyed off invoice id + line id together.
  const nextAssetLineId=(lines)=>'AL'+(Math.max(0,...lines.map(l=>Number(String(l.id||'').replace('AL',''))||0))+1);
  const addAssetLine=()=>setInvForm(f=>({...f,assetLines:[...(f.assetLines&&f.assetLines.length?f.assetLines:[]),{id:nextAssetLineId(f.assetLines||[]),name:'',amount:''}]}));
  const updateAssetLine=(id,key,val)=>setInvForm(f=>({...f,assetLines:(f.assetLines||[]).map(l=>l.id===id?{...l,[key]:val}:l)}));
  const removeAssetLine=(id)=>{if(confirm('Remove this asset line?'))setInvForm(f=>({...f,assetLines:(f.assetLines||[]).filter(l=>l.id!==id)}));};
  const pc=(k)=>(e)=>setPayForm(f=>({...f,[k]:e.target.value}));
  const nextVid=()=>nextPrefixedId(vendors,'V',3);

  const saveVendor=()=>{
    if(!(vForm.name||'').trim()){alert('Vendor name is required');return;}
    const sameName=vendors.find(v=>v.name.trim().toLowerCase()===vForm.name.trim().toLowerCase()&&(!editVendor||v.id!==editVendor.id));
    if(sameName){alert('A vendor named "'+sameName.name+'" already exists ('+sameName.id+').');return;}
    if(typeof msmeSaveOk==='function'&&!msmeSaveOk(vForm))return;
    if(typeof gstStateSaveOk==='function'&&!gstStateSaveOk(vForm))return;
    if(!confirmIdFields({gst:vForm.gst,phone:vForm.phone,email:vForm.email,accountNo:vForm.accountNo,ifsc:vForm.ifsc,bankName:vForm.bankName},'the vendor details',salonId))return;
    if(typeof ecVendorOk==='function'&&!ecVendorOk(salonId,vForm,editVendor?editVendor.id:null,vendors))return;
    if(editVendor&&!vendorBankChangeOk(salonId,vendors.find(v=>v.id===editVendor.id)||editVendor,vForm))return;
    // Edits are matched on the vendor's original ID (invoices, payments and bank links point to it),
    // so the ID itself can't change here — it used to, and then nothing was saved at all.
    const vF0=typeof accFillGroup==='function'?accFillGroup(salonId,vForm,'vendor'):vForm;const vT=typeof accVendorTallySave==='function'?accVendorTallySave:(s,i,v)=>v;
    const vF=editVendor?vT(salonId,editVendor.id,vF0):vF0;
    if(editVendor){{const n=vendorRenameInBank(salonId,(vendors.find(v=>v.id===editVendor.id)||editVendor).name,vF.name);
        if(n){setBankRows(loadBankStatementRows(salonId));toastInfo(n+' bank line'+(n===1?'':'s')+' picked for this vendor now carr'+(n===1?'ies':'y')+' the new name.');}}
      setVendors(prev=>prev.map(v=>v.id===editVendor.id?{...v,...vF,id:editVendor.id}:v));toastSuccess('Vendor "'+vForm.name.trim()+'" updated.');}
    else{const newId=vF.id||nextVid();const vN=vT(salonId,newId,vF);setVendors(prev=>[...prev,{...vN,id:newId}]);
      if(vendorForBill.current){setInvForm(f=>({...f,vendorId:newId,category:f.category||vF.cat||'',...(!f.category&&vF.cat?{__catAuto:true,__catAutoNote:'From the new vendor’s Ledger'}:{})}));toastSuccess('Vendor "'+vForm.name.trim()+'" added and put on this invoice.');}}
    vendorForBill.current=false;
    setShowVendorModal(false);setVForm(BLANK_V);setEditVendor(null);
  };
  const openEditVendor=(v)=>{setVForm({...BLANK_V,...v});setEditVendor(v);setShowVendorModal(true);};
  // A vendor with bills can't be deleted — the invoices, payments and ledger point to it; set it
  // Inactive instead. One with no bills is deleted after a confirmation.
  const deleteVendor=(id)=>{
    const v=vendors.find(x=>x.id===id);if(!v)return;
    const n=invoices.filter(i=>String(i.vendorId)===String(id)).length;
    if(n){window.alert('"'+v.name+'" has '+n+' invoice'+(n===1?'':'s')+' entered, so it cannot be deleted (its invoices and payments would lose their vendor). Edit it and set Status to Inactive instead.');return;}
    {const why=vendorBankDeleteBlock(salonId,v);if(why){window.alert(why);return;}}
    if(!window.confirm('Delete vendor "'+v.name+'" ('+v.id+')? This cannot be undone.'))return;
    setVendors(prev=>prev.filter(x=>x.id!==id));
    try{logAuditEvent(salonId,{entity:'Vendor',entityId:id,action:'Deleted',summary:v.name});}catch(e){}
    toastSuccess('Vendor "'+v.name+'" deleted.');
  };

  // ── Bulk import — download a template, fill it in Excel, upload it back to add many invoices
  // at once instead of one at a time. Vendor is matched by name against the Vendor List (exact
  // match first, then a loose contains-match); rows that can't be matched, or are missing
  // Invoice No / Invoice Total / Category, are skipped and reported rather than guessed at. ──
  const CATEGORY_OPTIONS=withBizCategories(['Purchase of Cosmetic','Housekeeping','Equipment','Utilities','Rent','DG Rent','Drycleaning Expenses','Professional Fee','Staff Room Rent','Royalty','Electricity Expenses','Water Expenses','Uniform Expenses','Telephone & Internet Expenses','Maintenance Expenses','Marketing','Other'],salonId);
  const downloadInvoiceTemplate=async()=>{
    await loadScript(CDN_XLSX_URL);
    if(!window.XLSX){toastError('Excel engine unavailable — check your internet connection.');return;}
    const headers=['Vendor Name','Doc Nature','Invoice No','Invoice Date (DD/MM/YYYY)','Due Date (DD/MM/YYYY)','Booking Date (DD/MM/YYYY)','Taxable Value','IGST','CGST','SGST','Round Off','Invoice Total','Category','Description'];
    const sampleVendor=vendors[0]?vendors[0].name:'NAMA VENTURES';
    const sample=[sampleVendor,'Tax Invoice','INV-2026-001','07/05/2026','06/06/2026','07/05/2026',3237,0,81.5,81.5,0,3400,'Purchase of Cosmetic','Backbar stock — May batch'];
    const note=['Must match a name in your Vendor List exactly (or closely)','Tax Invoice / Invoice / Performa Invoice','Required','','','','','','','','','Required — the final invoice amount','Required — one of: '+CATEGORY_OPTIONS.join(' / '),'Optional'];
    const wb=XLSX.utils.book_new();
    const ws=XLSX.utils.aoa_to_sheet([headers,sample,[],note]);
    ws['!cols']=headers.map(()=>({wch:22}));
    XLSX.utils.book_append_sheet(wb,ws,'Invoices');
    const vendorNamesSheet=XLSX.utils.aoa_to_sheet([['Your Vendor List — copy exact names from here'],...vendors.map(v=>[v.name])]);
    vendorNamesSheet['!cols']=[{wch:40}];
    XLSX.utils.book_append_sheet(wb,vendorNamesSheet,'Vendor Names (reference)');
    XLSX.writeFile(wb,'Vendor_Invoice_Import_Template.xlsx');
    toastSuccess('Template downloaded');
  };
  const parseTemplateDate=(v)=>{
    if(!v)return'';
    if(v instanceof Date){v=excelCellDate(v);return String(v.getDate()).padStart(2,'0')+'/'+String(v.getMonth()+1).padStart(2,'0')+'/'+v.getFullYear();}
    return String(v).trim();
  };
  const matchVendorByName=(name)=>{
    const n=String(name||'').trim().toLowerCase();
    if(!n)return null;
    return vendors.find(v=>v.name.trim().toLowerCase()===n)
      ||vendors.find(v=>v.name.toLowerCase().includes(n)||n.includes(v.name.toLowerCase()));
  };
  const handleBulkImportFile=async(e)=>{
    const f=e.target.files&&e.target.files[0];
    if(!f)return;
    if(typeof ecImportOk==='function'&&!ecImportOk(salonId,'vendor invoices',f)){e.target.value='';return;}
    e.target.value='';
    setBulkBusy(true);
    try{
      await loadScript(CDN_XLSX_URL);
      if(!window.XLSX)throw new Error('Excel engine unavailable — check your internet connection.');
      const buf=await f.arrayBuffer();
      const wb=XLSX.read(buf,{type:'array',cellDates:true});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const json=XLSX.utils.sheet_to_json(ws,{defval:''});
      const failed=[];
      const toAdd=[];
      json.forEach((row,idx)=>{
        const rowNum=idx+2;
        const vendorNameRaw=String(row['Vendor Name']||'').trim();
        if(!vendorNameRaw)return; // silently skip fully blank rows (e.g. trailing empty rows in the sheet)
        const vendor=matchVendorByName(vendorNameRaw);
        if(!vendor){failed.push('Row '+rowNum+': No vendor in your Vendor List matches "'+vendorNameRaw+'" — add the vendor first, or fix the spelling');return;}
        const invoiceNo=String(row['Invoice No']||'').trim();
        if(!invoiceNo){failed.push('Row '+rowNum+' ('+vendorNameRaw+'): Invoice No is required');return;}
        const amount=Math.round(Number(row['Invoice Total'])||0);
        if(amount<=0){failed.push('Row '+rowNum+' ('+vendorNameRaw+'): Invoice Total is missing or zero');return;}
        const category=String(row['Category']||'').trim();
        if(!CATEGORY_OPTIONS.includes(category)){failed.push('Row '+rowNum+' ('+vendorNameRaw+'): Category must be one of '+CATEGORY_OPTIONS.join(', '));return;}
        const docNature=VENDOR_DOC_NATURES.includes(row['Doc Nature'])?row['Doc Nature']:'Tax Invoice';
        if(isReducingNote({docNature})&&category==='Fixed Assets'){failed.push('Row '+rowNum+' ('+vendorNameRaw+'): a '+docNature+' can’t be booked under Fixed Assets');return;}
        const invoiceDate=parseTemplateDate(row['Invoice Date (DD/MM/YYYY)']||row['Invoice Date']);
        const dupInv=controlOn('dupInvoice',salonId)&&duplicateVendorInvoice([...invoices,...toAdd],vendor.id,invoiceNo,docNature,null);
        if(dupInv){failed.push('Row '+rowNum+' ('+vendorNameRaw+'): Invoice No. '+invoiceNo+' is already entered for this vendor — skipped');return;}
        if(controlOn('invoiceApproval',salonId)&&!isSuperAdminUser(currentSessionUser())&&amount>controlLimit('invoiceApproval',salonId)){failed.push('Row '+rowNum+' ('+vendorNameRaw+'): ₹'+amount.toLocaleString('en-IN')+' is above the approval limit — enter this invoice on its own so it can be sent for approval');return;}
        const bad=m=>failed.push('Row '+rowNum+' ('+vendorNameRaw+'): '+m);
        if(category==='Fixed Assets'){bad('a Fixed Assets bill needs its asset lines — enter it on its own');return;}
        if(!parseInvoiceDateFlexible(invoiceDate)){bad('Invoice Date is missing or not a date');return;}
        {const tx=Number(row['Taxable Value'])||0,ig=Number(row['IGST'])||0,cg=Number(row['CGST'])||0,sg=Number(row['SGST'])||0,ro=Number(row['Round Off'])||0;const M=n=>'₹'+(Math.round(n*100)/100).toLocaleString('en-IN');
         if(tx&&Math.abs(tx+ig+cg+sg+ro-amount)>1){bad('Taxable Value + GST + Round Off ('+M(tx+ig+cg+sg+ro)+') does not match the Invoice Total ('+M(amount)+')');return;}
         if(!tx&&(ig||cg||sg)){bad('GST is filled in but the Taxable Value is blank');return;}
         if((ig||cg||sg)&&typeof billGstBlocked==='function'&&billGstBlocked(vendor.id,vendor.gst)){bad(vendor.name+' has no GSTIN, so the bill cannot carry GST');return;}
         const sup=gstSupplyTypeFor(salonId,vendor.gst);
         if(sup==='intra'&&ig){bad('IGST on a supplier from your own state — put it in CGST + SGST');return;}
         if(sup==='inter'&&(cg||sg)){bad('CGST / SGST on a supplier from another state — put it in IGST');return;}}
        if(outletSettings(salonId).attachmentRequired){bad('this outlet needs the document attached to every bill — enter it on its own');return;}
        if(!isReducingNote({docNature})&&docNature!=='Performa Invoice'&&controlOn('billNeedsPo',salonId)&&amount>controlLimit('billNeedsPo',salonId)&&!(typeof loadPOs==='function'&&loadPOs(salonId).some(p=>String(p.vendorId)===String(vendor.id)&&p.status==='Approved'))){bad('above the purchase-order limit and the vendor has no approved purchase order');return;}
        const dueGiven=parseTemplateDate(row['Due Date (DD/MM/YYYY)']||row['Due Date']);
        const dueAuto=!dueGiven&&docNature!=='Performa Invoice'&&!isReducingNote({docNature})?vendorDueFromTerms(invoiceDate,vendor):'';
        const row1={
          vendorId:vendor.id,docNature,invoiceNo,invoiceDate,
          dueDate:dueGiven||(dueAuto?dueAuto.split('-').reverse().join('/'):''),
          bookingDate:parseTemplateDate(row['Booking Date (DD/MM/YYYY)']||row['Booking Date'])||invoiceDate,
          taxable:row['Taxable Value']||'',igst:row['IGST']||'',cgst:row['CGST']||'',sgst:row['SGST']||'',roundOff:row['Round Off']||'',
          amount,category,desc:String(row['Description']||''),attachment:null,linkedPI:'',payments:[]
        };
        toAdd.push(isReducingNote(row1)?cnFlip(row1):row1); // the sheet carries the note's printed figures
      });
      {const lockedR=r=>vendIsLocked(r.bookingDate||r.invoiceDate);
       const blocked=toAdd.filter(r=>!canBookInvoiceInMonth(invoiceBookMonthOf(r))||lockedR(r));
       blocked.forEach(r=>failed.push((r.invoiceNo||'Invoice')+': '+(lockedR(r)?'its month is locked for vendor bills (or before the back-date limit)':invoiceMonthBlockMessage())));
       const okRows=toAdd.filter(r=>!blocked.includes(r));toAdd.length=0;toAdd.push(...okRows);}
      toAdd.forEach(r=>{r.id=vendorInvNewId(salonId,[...invoices,...toAdd]);r.payments=[];r.enteredAt=new Date().toISOString();}); // an id at once, so a payment lands on this bill only
      if(toAdd.length)setInvoices(prev=>[...prev,...toAdd]);
      setBulkImportResult({added:toAdd.length,failed,totalRows:json.length});
      if(toAdd.length&&!failed.length)toastSuccess(toAdd.length+' invoice'+(toAdd.length===1?'':'s')+' imported');
    }catch(err){toastError(err.message||'Could not read that file — make sure it matches the template');}
    setBulkBusy(false);
  };
  const saveInvoice=()=>{
    if(vendBlockIfLocked(invForm.bookingDate||invForm.invoiceDate))return;
    if(typeof billGstSaveOk==='function'&&!billGstSaveOk(invForm.vendorId,invVendorGst,invForm))return;
    if(invSupply==='intra'&&Number(invForm.igst)){alert(gstSupplyNote('intra')+' Move the IGST amount into CGST and SGST.');return;}
    if(invSupply==='inter'&&(Number(invForm.cgst)||Number(invForm.sgst))){alert(gstSupplyNote('inter')+' Move the CGST/SGST amount into IGST.');return;}
    const computedTotal=(Number(invForm.taxable)||0)+(Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0)+(Number(invForm.freight)||0)+(Number(invForm.roundOff)||0);
    if(!invForm.vendorId){alert('Select a vendor, or choose "+ Add New Vendor".');return;}
    if(invForm.vendorId==='__new__'&&!(invForm.newVendorName||'').trim()){alert('Enter the new vendor’s name.');return;}
    if(invForm.vendorId==='__new__'&&!confirmIdFields({gst:invForm.newVendorGst,phone:invForm.newVendorPhone},'the new vendor details',salonId))return;
    if(!invForm.docNature){alert('Select the Doc Nature.');return;}
    if(!(invForm.invoiceNo||'').trim()){alert((invForm.docNature==='Performa Invoice'?'PI':'Invoice / Voucher')+' No. is required.');return;}
    if(!invForm.invoiceDate){alert((invForm.docNature==='Performa Invoice'?'PI':'Invoice')+' Date is required.');return;}
    {const dupInv=invForm.vendorId!=='__new__'&&controlOn('dupInvoice',salonId)&&duplicateVendorInvoice(invoices,invForm.vendorId,invForm.invoiceNo,invForm.docNature,editInvoiceId);
     if(dupInv){alert(duplicateInvoiceMessage(dupInv,getVendorName(invForm.vendorId)));return;}}
    {const amt=Number(invForm.amount)||((Number(invForm.taxable)||0)+(Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0)+(Number(invForm.freight)||0)+(Number(invForm.roundOff)||0));const dIso=String(invForm.invoiceDate||'');const dmy=dIso.includes('-')?dIso.split('-').reverse().join('/'):dIso;
     const twin=invForm.vendorId&&invForm.vendorId!=='__new__'&&amt>0&&invoices.find(i=>i.id!==editInvoiceId&&String(i.vendorId)===String(invForm.vendorId)&&Math.abs((Number(i.amount)||0)-amt)<1&&(i.invoiceDate===dmy||i.invoiceDate===dIso)&&i.docNature===invForm.docNature);
     if(twin&&!confirm('Possible duplicate: '+getVendorName(invForm.vendorId)+' already has invoice '+twin.invoiceNo+' for ₹'+Math.round(amt).toLocaleString('en-IN')+' on '+dmy+'.\n\nSave this one as a separate invoice anyway?'))return;}
    {const orig=editInvoiceId?invoices.find(i=>i.id===editInvoiceId):null;const ym=invoiceBookMonthOf(invForm);
     if((!orig||invoiceBookMonthOf(orig)!==ym)&&!canBookInvoiceInMonth(ym)){alert(invoiceMonthBlockMessage());return;}}
    if(!computedTotal){alert('Enter at least a Taxable Value.');return;}
    if(typeof ecVendorBillOk==='function'&&!ecVendorBillOk(salonId,{...invForm,amount:Math.round(computedTotal)},invForm.vendorId==='__new__'?null:invForm.vendorId,editInvoiceId,invoices))return;
    if(invForm.vendorId==='__new__'&&typeof ecVendorOk==='function'&&!ecVendorOk(salonId,{name:invForm.newVendorName,gst:invForm.newVendorGst},null,vendors))return;
    {const orig=editInvoiceId?invoices.find(i=>i.id===editInvoiceId):null;
     if(!invoiceApprovalOk(salonId,invForm.vendorId==='__new__'?'new:'+(invForm.newVendorName||''):invForm.vendorId,invForm.vendorId==='__new__'?invForm.newVendorName:getVendorName(invForm.vendorId),invForm.invoiceNo,computedTotal,orig?orig.amount:null))return;}
    if(outletSettings(salonId).attachmentRequired&&!invForm.attachment){alert('This outlet requires the document to be attached for every '+invForm.docNature+' — please attach it (📎 below) before saving.');return;}
    if(!invForm.category){alert(typeof accActive==='function'&&accActive(salonId)?'Please select the ledger before saving.':'Please select a Ledger before saving.');return;}
    const isCN=isReducingNote(invForm); // Credit or Debit Note
    if(isCN&&invForm.category==='Fixed Assets'){alert('A '+invForm.docNature+' can’t be booked under Fixed Assets — reduce or remove the asset in the Fixed Assets register instead.');return;}
    if(invForm.category==='Fixed Assets'){
      const lines=(invForm.assetLines||[]).filter(l=>(l.name||'').trim()||Number(l.amount)>0);
      if(!lines.length){alert('Please add at least one asset (name + amount) for this Fixed Assets invoice.');return;}
      const badLine=lines.find(l=>!(l.name||'').trim()||!(Number(l.amount)>0));
      if(badLine){alert('Every asset needs both a name and an amount greater than 0.');return;}
    }
    if(!invForm.desc||!invForm.desc.trim()){alert('Description is required');return;}
    if(invForm.docNature!=='Performa Invoice'&&editInvoiceId===null&&piPrompt==='unanswered'){alert('This vendor has a pending Performa Invoice — please answer whether this '+invForm.docNature+' is against it before saving.');return;}
    if(invForm.docNature!=='Performa Invoice'&&invForm.linkedPI){const pi=invoices.find(x=>isPI(x)&&piKey(x)===invForm.linkedPI);const orig=editInvoiceId!==null?invoices.find(i=>i.id===editInvoiceId):null;
      if(!pi||String(pi.vendorId)!==String(invForm.vendorId)){alert('The Performa Invoice picked is not one of this vendor’s. Pick this vendor’s PI, or choose "No — standalone".');return;}
      if(!isPIOpen(pi)&&!(orig&&orig.linkedPI===invForm.linkedPI)){alert('Performa Invoice '+pi.invoiceNo+' is already '+(pi.piClosed?'closed':'settled by '+linkedTaxInvoicesFor(pi).map(x=>x.invoiceNo).join(', '))+'.');return;}}
    if(invForm.docNature!=='Performa Invoice'&&piPrompt==='yes'&&!invForm.linkedPI){alert('Select which Performa Invoice this '+invForm.docNature+' is booked against, or choose "No — standalone '+invForm.docNature+'" above.');return;}
    const amount=Math.round(computedTotal);
    // TDS on this bill (js/65 · Controls → invoiceTds): saved fields + the bill's "TDS" payment line.
    // Not on a Credit Note — it has nothing to pay.
    let tdsF=null;
    if(!isCN&&typeof itdsOn==='function'&&itdsOn(salonId)){
      tdsF=itdsFieldsFor(invForm,amount);if(typeof tdsF==='string'){alert(tdsF);return;}
      if(editInvoiceId!==null){const o=invoices.find(i=>i.id===editInvoiceId);const paid=((o&&o.payments)||[]).filter(p=>p.mode!=='TDS').reduce((t,p)=>t+(Number(p.paidAmount)||0),0);
        if(paid+tdsF.tdsAmt>amount+0.5){alert('Payments already recorded (₹'+Math.round(paid).toLocaleString('en-IN')+') plus TDS (₹'+tdsF.tdsAmt.toLocaleString('en-IN')+') come to more than the invoice (₹'+amount.toLocaleString('en-IN')+'). Check the TDS or the payments.');return;}}
    }
    if(invForm.docNature!=='Performa Invoice'&&!isCN&&editInvoiceId===null&&!billPoOk(salonId,invForm.vendorId,amount,invForm.invoiceNo))return;
    if(editInvoiceId!==null&&!isCN&&!tdsF){const o=invoices.find(i=>i.id===editInvoiceId);const paid=((o&&o.payments)||[]).reduce((t,p)=>t+(Number(p.paidAmount)||0),0);
      if(paid>amount+0.5){alert('Payments recorded on this invoice come to ₹'+Math.round(paid).toLocaleString('en-IN')+' — more than the new amount of ₹'+amount.toLocaleString('en-IN')+'. Delete or change a payment first, or check the amount.');return;}}
    const dmy=(iso)=>{const p=String(iso||'').split('-');return p.length===3&&p[0].length===4?p[2]+'/'+p[1]+'/'+p[0]:iso;};
    // "+ Add New Vendor": create the vendor (or reuse one with the same name) and book against it.
    let vendorId=invForm.vendorId;
    if(vendorId==='__new__'){
      const name=invForm.newVendorName.trim();
      const existing=vendors.find(v=>v.name.trim().toLowerCase()===name.toLowerCase());
      if(existing){vendorId=existing.id;toastSuccess('"'+existing.name+'" already exists — using that vendor.');}
      else{
        vendorId=nextPrefixedId(vendors,'V',3);
        setVendors(prev=>[...prev,{id:vendorId,name,address:'',gst:(invForm.newVendorGst||'').trim().toUpperCase(),cat:invForm.category||'Other',
          contact:'',phone:(invForm.newVendorPhone||'').trim(),terms:invForm.newVendorTerms||'30 days',status:'Active',tdsApplicable:false,tdsSection:'',tdsRate:'',...(typeof accActive==='function'&&accActive(salonId)?{ledgerGroup:accVendorDefault(salonId),ledgerSoftware:accSoftOf(salonId)}:{})}]);
        toastSuccess('Vendor "'+name+'" added to the Master Vendor List.');
      }
    }
    const {newVendorName,newVendorGst,newVendorPhone,newVendorTerms,...invFields}=invForm;
    let savedInvoice={...invFields,enteredAt:invFields.enteredAt||new Date().toISOString(),vendorId,amount,invoiceDate:dmy(invForm.invoiceDate),bookingDate:dmy(invForm.bookingDate||invForm.invoiceDate),
      dueDate:dmy(invForm.dueDate||(invForm.docNature!=='Performa Invoice'&&!isCN?vendorDueFromTerms(invForm.invoiceDate,vendors.find(v=>v.id===vendorId)||{terms:invForm.newVendorTerms}):''))};
    if(isCN)savedInvoice={...cnFlip(savedInvoice),linkedPI:'',tdsApplicable:false,tdsSection:'',tdsRate:'',tdsAmt:0,tdsManual:false}; // a Credit / Debit Note is kept as minus figures (js/02)
    if(tdsF)Object.assign(savedInvoice,tdsF);
    if(typeof accFillGroup==='function'){savedInvoice=accFillGroup(salonId,savedInvoice,'expense',invForm.category);accRemember(salonId,invForm.category,savedInvoice.ledgerGroup);}
    if(typeof vpCrossDupOk==='function'&&!vpCrossDupOk(salonId,savedInvoice,invoices,vendors,editInvoiceId))return; // js/69
    if(editInvoiceId!==null){const o=invoices.find(i=>i.id===editInvoiceId);let changed=true;try{changed=tallyInvSig(o)!==tallyInvSig({...o,...savedInvoice,id:o.id,payments:o.payments});}catch(e){}
      if(o&&changed&&!vendorTallyGuard(salonId,[o],null,'change'))return;}
    const newInvId=editInvoiceId===null?vendorInvNewId(salonId,invoices):null;
    let piRename=null;
    if(editInvoiceId!==null){const o=invoices.find(i=>i.id===editInvoiceId);if(o){const ok=invoiceKeyFor(o),nk=invoiceKeyFor({vendorId:savedInvoice.vendorId,invoiceNo:savedInvoice.invoiceNo});
      if(isPI(o)&&ok!==nk&&invoices.some(x=>!isPI(x)&&x.linkedPI===ok)){
        if(String(o.vendorId)!==String(savedInvoice.vendorId)||!isPI(savedInvoice)){alert('Bills are booked against this Performa Invoice ('+invoices.filter(x=>!isPI(x)&&x.linkedPI===ok).map(x=>x.invoiceNo).join(', ')+') — its vendor and Doc Nature can’t change. Take the PI off those bills first.');return;}
        piRename={ok,nk};}
      if(ok!==nk){const br=loadBankStatementRows(salonId);let ch=false;const upd=br.map(r=>{const ks=bankRowInvKeys(r);const adv=r.vendorAdvance&&r.vendorAdvance.pi===ok;if(!ks.includes(ok)&&!adv)return r;ch=true;
        return{...r,...(ks.includes(ok)?bankRowKeysPatch(ks.map(k=>k===ok?nk:k)):{}),...(adv?{vendorAdvance:{...r.vendorAdvance,pi:nk}}:{})};});if(ch){saveBankStatementRows(upd,salonId);setBankRows(upd);}}}}
    if(typeof vpHistNote==='function')vpHistNote(salonId,editInvoiceId!==null?invoices.find(i=>i.id===editInvoiceId):null,savedInvoice,editInvoiceId!==null?editInvoiceId:newInvId);
    if(editInvoiceId===null&&savedInvoice.docNature!=='Performa Invoice'&&!isCN&&savedInvoice.vendorId&&advLeftFor(savedInvoice.vendorId)>0.5)setAdvAskFor({vendorId:savedInvoice.vendorId,invoiceNo:savedInvoice.invoiceNo});
    // A bill booked against a Performa Invoice that carries payments (an advance paid on the PI before the bill came)
    // takes them over. Ids that clash with the bill's own get new ones; a payment already sent to Tally keeps its
    // "sent" mark under its new place; the bank line's other bill links are kept.
    let piMove=null;
    if(savedInvoice.docNature!=='Performa Invoice'&&savedInvoice.linkedPI){const tgtId=editInvoiceId!==null?editInvoiceId:newInvId;
      const piSrc=invoices.find(x=>isPI(x)&&piKey(x)===savedInvoice.linkedPI);
      if(piSrc&&piSrc.id!==tgtId&&(piSrc.payments||[]).length){const tgt0=invoices.find(x=>x.id===tgtId)||{id:tgtId,payments:[]};const taken=[...(tgt0.payments||[])];
        let pushed=null;try{pushed=loadTallyPushed(salonId);}catch(e){}let pch=false;
        const moved=piSrc.payments.map(p=>{const id=taken.some(q=>q.id===p.id)?vendorPayNewId(salonId,{id:tgtId,payments:taken}):p.id;taken.push({...p,id});
          const ok='p'+piSrc.id+'|'+p.id,nk='p'+tgtId+'|'+id;if(pushed&&!p.multiPayGroup&&pushed.pay[ok]){pushed.pay[nk]=pushed.pay[ok];delete pushed.pay[ok];pch=true;}return{...p,id};});
        if(pch)saveTallyPushed(salonId,pushed);
        const oldKey=piKey(piSrc),newKey=invoiceKeyFor({vendorId:savedInvoice.vendorId,invoiceNo:savedInvoice.invoiceNo});
        const lids=new Set(piSrc.payments.filter(p=>String(p.linkId||'').startsWith('bank-')).map(p=>String(p.linkId).slice(5)));
        if(lids.size){const fresh=loadBankStatementRows(salonId);const upd=fresh.map(r=>{if(!lids.has(String(r.id)))return r;const ks=bankRowInvKeys(r).filter(k=>k!==oldKey);return{...r,...bankRowKeysPatch([...new Set([...ks,newKey])])};});saveBankStatementRows(upd,salonId);setBankRows(upd);}
        piMove={piId:piSrc.id,tgtId,moved};
        const movedTotal=moved.reduce((s,p)=>s+(Number(p.paidAmount)||0),0);
        toastSuccess(moved.length+' payment'+(moved.length===1?'':'s')+' totalling ₹'+movedTotal.toLocaleString('en-IN')+' moved from the Performa Invoice to this '+savedInvoice.docNature+'.');}}
    setInvoices(prev=>{
      let next,targetIdx;
      if(editInvoiceId!==null){
        // An approval only covers the amount that was approved — changing the amount needs a new one.
        next=prev.map(inv=>inv.id===editInvoiceId?{...savedInvoice,id:inv.id,payments:tdsF?itdsPays(inv.payments,inv.id,savedInvoice):inv.payments,approval:(inv.approval&&Math.abs((Number(inv.amount)||0)-amount)<0.5)?inv.approval:undefined}:inv);
        targetIdx=next.findIndex(inv=>inv.id===editInvoiceId);
      }else{
        {const nid=newInvId;next=[...prev,{...savedInvoice,id:nid,payments:tdsF?itdsPays([],nid,savedInvoice):[]}];}
        targetIdx=next.length-1;
      }
      // If this Tax Invoice/Invoice is booked against a Performa Invoice that already had
      // payment(s) recorded directly on it — e.g. an advance paid before the Tax Invoice ever
      // arrived — move those payments across so the real payable (the Tax Invoice) carries them,
      // rather than leaving them stranded on what's now just a settled reference document.
      if(piMove){next=next.map(inv=>inv.id===piMove.piId?{...inv,payments:[]}:inv.id===piMove.tgtId?{...inv,payments:[...piMove.moved,...(inv.payments||[])]}:inv);}
      if(piRename)next=next.map(x=>!isPI(x)&&x.linkedPI===piRename.ok?{...x,linkedPI:piRename.nk}:x);
      return next;
    });
    if(editInvoiceId!==null&&typeof invChangeList==='function'){const before=invoices.find(x=>x.id===editInvoiceId);if(before)invHistoryLog(salonId,{...savedInvoice,id:editInvoiceId},invChangeList(before,savedInvoice));}
    const auditVendorName=(vendors.find(v=>v.id===savedInvoice.vendorId)||{}).name||savedInvoice.vendorId;
    logAuditEvent(salonId,{entity:'Vendor Invoice',entityId:editInvoiceId||savedInvoice.invoiceNo,action:editInvoiceId!==null?'Edited':'Added',summary:auditVendorName+' — '+(savedInvoice.invoiceNo||'no invoice #')+' — ₹'+amount.toLocaleString('en-IN')+' ('+savedInvoice.docNature+')'});
    setShowInvModal(false);setInvForm(BLANK_INV);setEditInvoiceId(null);
  };
  const editInvoice=(id)=>{
    const inv=invoices.find(x=>x.id===id);
    if(!inv)return;
    if(vendBlockIfLocked(inv.bookingDate||inv.invoiceDate))return;
    setEditInvoiceId(id);
    // <input type="date"> requires ISO (YYYY-MM-DD); invoices saved via the Daily Sales & Exp.
    // "create invoice" popup store DD/MM/YYYY instead, which the date input can't display and
    // would silently show blank. Normalize whichever format is on file before populating the form.
    const toISO=(d)=>{const p=String(d||'').split('/');return p.length===3?p[2]+'-'+p[1]+'-'+p[0]:d;};
    const src=isReducingNote(inv)?cnFlip(inv):inv; // a Credit / Debit Note opens with the figures as printed on it
    setInvForm({...BLANK_INV,...src,amount:String(src.amount),invoiceDate:toISO(inv.invoiceDate),bookingDate:toISO(inv.bookingDate||inv.invoiceDate),dueDate:toISO(inv.dueDate),
      assetLines:(inv.assetLines&&inv.assetLines.length)?inv.assetLines:(inv.assetName?[{id:'AL1',name:inv.assetName,amount:String(inv.amount||'')}]:[])});
    setShowInvModal(true);
  };
  const deleteInvoice=(id)=>{
    const inv=invoices.find(x=>x.id===id);
    if(!inv)return;
    if(vendBlockIfLocked(inv.bookingDate||inv.invoiceDate))return;
    if(!deleteApprovalOk(salonId,'inv',inv.id,'vendor invoice '+(inv.invoiceNo||'(no number)')+' of '+getVendorName(inv.vendorId)+' for ₹'+Math.round(Number(inv.amount)||0).toLocaleString('en-IN')))return;
    if(!vendorTallyGuard(salonId,[inv],'all','delete'))return;
    let piAdvs=[];
    if(isPI(inv)){const bills=invoices.filter(x=>!isPI(x)&&x.linkedPI===piKey(inv));
      if(bills.length){window.alert('Bill'+(bills.length===1?' ':'s ')+bills.map(x=>x.invoiceNo).join(', ')+(bills.length===1?' is':' are')+' booked against Performa Invoice '+inv.invoiceNo+'. Take the PI off '+(bills.length===1?'that bill':'those bills')+' first (or Close the PI instead).');return;}
      piAdvs=bankRows.filter(r=>r&&r.vendorAdvance&&r.vendorAdvance.pi===piKey(inv));
      if(piAdvs.length&&!window.confirm(rupee(piAdvs.reduce((t,r)=>t+(Number(r.vendorAdvance.amount)||Number(r.debit)||0),0))+' was paid in advance against this PI. It stays an advance to '+getVendorName(inv.vendorId)+' (no longer tagged to the PI). Go on?'))return;}
    if(!confirm('Delete invoice '+(inv.invoiceNo||'(no number)')+' for '+getVendorName(inv.vendorId)+'? This also removes any payments recorded against it, and clears the amount from Daily Sales & Exp if it was recorded from there.'))return;
    // Any payment(s) that came from Daily Sales & Exp need clearing back out there too, or the
    // amount is left sitting on that sheet with no invoice or payment behind it anymore.
    (inv.payments||[]).forEach(p=>dseRemovePaymentOf(salonId,inv,p)); // cash paid here (dseCash) comes off Daily Sales & Exp too
    if(typeof vpBinStash==='function')vpBinStash(salonId,'bill',{...inv,payments:(inv.payments||[]).map(p=>{if(!p.linkId)return p;const q={...p};delete q.linkId;delete q.bankLinkedManual;return q;})}); // js/69 — can be restored (unlinked)
    {const lids=(inv.payments||[]).map(p=>p.linkId).filter(Boolean);if(lids.length&&bankLinkRelease(salonId,invoices.filter(x=>x.id!==id),lids))setBankRows(loadBankStatementRows(salonId));}
    if(piAdvs.length){const fresh=loadBankStatementRows(salonId);const ids=new Set(piAdvs.map(r=>r.id));const upd=fresh.map(r=>ids.has(r.id)&&r.vendorAdvance?{...r,vendorAdvance:{...r.vendorAdvance,pi:''}}:r);saveBankStatementRows(upd,salonId);setBankRows(upd);}
    setInvoices(prev=>prev.filter(x=>x.id!==id));
  };

  // ── Bulk actions — select several invoices at once and either mark them Paid in Full (each
  // gets a real payment entry for its own current balance — no shared amount to type in, since
  // "in full" is unambiguous per invoice) or delete them. Performa Invoices and already-cleared
  // invoices are skipped by "Mark Paid" since neither has a real balance to pay against; they
  // stay selectable for bulk delete. Delete uses the same Undo-toast pattern as Employee Master
  // and Recurring Expenses. ──
  const [bulkSelectedIds,setBulkSelectedIds]=useState(()=>new Set());
  const toggleBulkSelect=(id)=>setBulkSelectedIds(prev=>{const n=new Set(prev);if(n.has(id))n.delete(id);else n.add(id);return n;});
  // js/83: mark selected bills as sent to Tally Prime (or the outlet's software) — never twice.
  const bulkTallyItems=()=>invoices.filter(inv=>bulkSelectedIds.has(inv.id)&&inv.docNature!=='Performa Invoice').map(inv=>({id:inv.id,sig:tallyInvSig(inv),snap:typeof tallyInvSnap==='function'?tallyInvSnap(inv):undefined,label:'Invoice '+(inv.invoiceNo||inv.id)}));
  const bulkMarkTallySent=()=>{const items=bulkTallyItems();const soft=accSoftOf(salonId);
    if(!items.length){alert('Performa Invoices are not sent to '+soft+'. Select tax invoices.');return;}
    const fresh=items.filter(it=>!accSentInfo(salonId,'inv',it.id));
    if(!fresh.length){alert('All '+items.length+' selected invoice(s) are already marked as sent to '+soft+'. An invoice can’t be sent twice.');return;}
    if(!confirm('Mark '+fresh.length+' invoice(s) as sent to '+soft+'?'+(items.length>fresh.length?'\n\n'+(items.length-fresh.length)+' selected bill(s) are already sent and will be left as they are.':'')+'\n\nSalonOS will never send these to '+soft+' again (sync, Send to Tally or file download).'))return;
    const r=accMarkSent(salonId,'inv',fresh,'Marked from Invoices grid');setBulkSelectedIds(new Set());if(typeof refreshAll==='function')refreshAll();
    if(typeof success==='function')success(r.done.length+' invoice(s) marked as sent to '+soft+'.');else alert(r.done.length+' invoice(s) marked as sent to '+soft+'.');};
  const bulkUnmarkTallySent=()=>{const soft=accSoftOf(salonId);const items=bulkTallyItems().filter(it=>accSentInfo(salonId,'inv',it.id));
    if(!items.length){alert('None of the selected invoices is marked as sent to '+soft+'.');return;}
    const why=accAskUnmarkReason(salonId,items.length);if(!why)return;const d=accUnmarkSent(salonId,'inv',items,why);setBulkSelectedIds(new Set());if(typeof refreshAll==='function')refreshAll();
    alert(d.length+' invoice(s) unmarked — they will be sent to '+soft+' with the next send.');};
  const bulkMarkPaidInFull=(entry)=>{
    const ids=bulkSelectedIds;
    if(!entry){setBulkPaidAsk({date:localTodayIso(),mode:'NEFT',ref:''});return;} // ask the payment date first
    const today=entry.date;if(vendBlockIfLocked(today))return;
    const due=invoices.filter(inv=>ids.has(inv.id)&&!isPI(inv)&&!isReducingNote(inv)&&getBalance(inv)>0);
    const needAp=due.filter(inv=>invoiceNeedsApproval(inv,salonId));const eligible=due.filter(inv=>!needAp.includes(inv));
    if(!eligible.length){toastError(needAp.length?'The selected bills are above the approval limit and not approved yet — a Super Admin has to approve them first.':'Nothing to mark paid — every selected row is either a Performa Invoice or already cleared.');return;}
    {const w=eligible.map(inv=>duplicatePaymentWarning(inv,{...inv,payments:[...(inv.payments||[]),{id:'__new',paidAmount:getBalance(inv),paidDate:today}]})).filter(Boolean);
     if((w.length||needAp.length)&&!window.confirm((needAp.length?needAp.length+' bill(s) are not approved yet and are left out: '+needAp.map(i=>i.invoiceNo).slice(0,10).join(', ')+'\n\n':'')+(w.length?w.slice(0,6).join('\n\n')+(w.length>6?'\n…and '+(w.length-6)+' more':'')+'\n\n':'')+'Mark '+eligible.length+' bill(s) paid in full?'))return;}
    const newPay={};eligible.forEach(inv=>{const bal=getBalance(inv);const dse=entry.mode==='Cash'&&dseAddPaymentAmountFor(salonId,inv.category,today,bal);
      newPay[inv.id]={id:vendorPayNewId(salonId,inv),paidAmount:bal,paidDate:today,mode:entry.mode||'Bank Transfer',ref:entry.ref||'',note:'Marked Paid in Full (bulk action)',...(dse?{dseCash:true}:{})};});
    if(typeof otOfferUndo==='function'){const snap=invoices,eids=new Set(eligible.map(e=>e.id));const undo=otUndoInvoices(snap,eids,setInvoices);
      setTimeout(()=>otOfferUndo(eligible.length+' invoice(s) marked paid',()=>{eligible.forEach(inv=>{const p=newPay[inv.id];if(p&&p.dseCash)clearDsePaymentAmountFor(salonId,inv.category,today,p.paidAmount);});return undo();},salonId),50);}
    setInvoices(prev=>prev.map(inv=>newPay[inv.id]?{...inv,payments:[...(inv.payments||[]),newPay[inv.id]]}:inv));
    toastSuccess(eligible.length+' invoice'+(eligible.length===1?'':'s')+' marked Paid in Full on '+today.split('-').reverse().join('/'));
    try{logAuditEvent(salonId,{entity:'Vendor Payment',entityId:'bulk',action:'Marked Paid in Full',summary:eligible.length+' invoice(s) paid on '+today.split('-').reverse().join('/')+' by '+(entry.mode||'')+(entry.ref?' ref '+entry.ref:'')+': '+eligible.map(e=>e.invoiceNo).slice(0,10).join(', ')});}catch(e){}
    setBulkSelectedIds(new Set());setBulkPaidAsk(null);
  };
  const [showBulkDeleteConfirm,setShowBulkDeleteConfirm]=useState(false);
  const [showMultiPay,setShowMultiPay]=useState(false); // true = from ticked rows; 'pick' = choose a vendor; vendor id; {vid,ids,...} from Record Payment
  const [payAlso,setPayAlso]=useState(()=>new Set()); // Record Payment: other bills this payment also covers
  // One payment split over several bills (MultiPayModal): each bill gets its part as a payment with
  // the same date / mode / reference; cash goes to Daily Sales & Exp like a single cash payment;
  // a matched bank line is linked to all of them.
  useEffect(()=>{if(!showPayModal)setPayAlso(new Set());},[showPayModal]);
  const saveMultiPay=({allocs,entry,total,bankRowId,vendorName})=>{
    if(vendBlockIfLocked(entry.paidDate))return;
    const blocked=allocs.map(a=>invoices.find(i=>i.id===a.id)).filter(inv=>inv&&invoiceNeedsApproval(inv,salonId));
    if(blocked.length){toastError('Invoice '+blocked.map(b=>b.invoiceNo).join(', ')+' is above the approval limit and not approved yet — a Super Admin has to approve it first.');return;}
    const linkId=bankRowId!=null?'bank-'+bankRowId:undefined;
    const group='MP-'+Date.now().toString(36);
    const noteFor=n=>'Part of one payment of ₹'+total.toLocaleString('en-IN')+' over '+allocs.length+' invoices'+(entry.note?' — '+entry.note:'');
    setInvoices(prev=>prev.map(inv=>{
      const a=allocs.find(x=>x.id===inv.id);if(!a)return inv;
      const dse=entry.mode==='Cash'&&EXPENSE_ROWS.findIndex(r=>r.name===inv.category)>=0;
      return{...inv,payments:[...(inv.payments||[]),{id:vendorPayNewId(salonId,inv),paidAmount:a.amount,paidDate:entry.paidDate,mode:entry.mode,ref:entry.ref,note:noteFor(),multiPayGroup:group,...(linkId?{linkId}:{}),...(dse?{dseCash:true}:{})}]};
    }));
    if(entry.mode==='Cash'){
      const key=outletKey('salonos_daily_sales_data',salonId);
      let dseData={};try{dseData=JSON.parse(cachedLocalGet(key)||'{}');}catch(e){}
      const day={...(dseData[entry.paidDate]||{})};let any=false;
      allocs.forEach(a=>{const inv=invoices.find(i=>i.id===a.id);const ri=inv?EXPENSE_ROWS.findIndex(r=>r.name===inv.category):-1;if(ri>=0){day[ri]=Number(day[ri]||0)+a.amount;any=true;}});
      if(any)safeLocalSet(key,JSON.stringify({...dseData,[entry.paidDate]:day}));
    }
    if(bankRowId!=null){
      const keys=allocs.map(a=>invoices.find(i=>i.id===a.id)).filter(Boolean).map(invoiceKeyFor);
      const fresh=loadBankStatementRows(salonId);
      const v=vendors.find(x=>x.name===vendorName);
      const upd=fresh.map(r=>String(r.id)===String(bankRowId)?{...r,...bankRowKeysPatch([...new Set([...bankRowInvKeys(r),...keys])]),nature:r.nature||'Vendor Payment',...(v&&!r.vendorOverride?{vendorOverride:v.name}:{})}:r);
      saveBankStatementRows(upd,salonId);setBankRows(upd);
    }
    try{logAuditEvent(salonId,{entity:'Vendor Payment',entityId:group,action:'Added',summary:vendorName+' — one payment ₹'+total.toLocaleString('en-IN')+' over '+allocs.length+' invoices ('+allocs.map(a=>(invoices.find(i=>i.id===a.id)||{}).invoiceNo).join(', ')+')'+(entry.ref?' ref '+entry.ref:'')});}catch(e){}
    toastSuccess('Payment of ₹'+total.toLocaleString('en-IN')+' recorded over '+allocs.length+' invoices.');
    setShowMultiPay(false);setBulkSelectedIds(new Set());
  };
  const bulkDeleteInvoices=()=>{
    const ids=bulkSelectedIds;
    if(!ids.size)return;
    const picked=invoices.filter(inv=>ids.has(inv.id));
    // Same checks as deleting one bill: month lock, delete approval, Tally; bank links are released.
    const pickedIds=new Set(picked.map(i=>i.id));
    const piHeld=picked.filter(inv=>isPI(inv)&&invoices.some(x=>!isPI(x)&&!pickedIds.has(x.id)&&x.linkedPI===piKey(inv))); // bills still booked against it
    const locked=picked.filter(inv=>vendIsLocked(inv.bookingDate||inv.invoiceDate)||piHeld.includes(inv));const removed=picked.filter(inv=>!locked.includes(inv));
    if(!removed.length){toastError('The selected invoices are in a locked month — nothing was deleted.');return;}
    if(locked.length&&!window.confirm(locked.length+' selected invoice(s) stay — in a locked month, or a Performa Invoice with bills booked against it: '+locked.map(i=>i.invoiceNo).slice(0,10).join(', ')+'\n\nDelete the other '+removed.length+'?'))return;
    if(!deleteApprovalOk(salonId,'invbulk',removed.map(i=>i.id).join(','),removed.length+' vendor invoice(s) ('+removed.map(i=>i.invoiceNo).slice(0,8).join(', ')+(removed.length>8?'…':'')+') for ₹'+Math.round(removed.reduce((t,i)=>t+(Number(i.amount)||0),0)).toLocaleString('en-IN')))return;
    if(!vendorTallyGuard(salonId,removed,'all','delete'))return;
    const unlinkPays=inv=>({...inv,payments:(inv.payments||[]).map(p=>{if(!p.linkId)return p;const q={...p};delete q.linkId;delete q.bankLinkedManual;return q;})});
    const rids=new Set(removed.map(i=>i.id));
    const removedIndices=new Map(removed.map(inv=>[inv.id,invoices.findIndex(x=>x.id===inv.id)]));
    // Same Daily Sales & Exp cleanup deleteInvoice() does for a single invoice, applied to every
    // removed row — otherwise a bulk-deleted invoice's cash payment is left sitting on that
    // sheet with nothing behind it anymore.
    removed.forEach(inv=>(inv.payments||[]).forEach(p=>dseRemovePaymentOf(salonId,inv,p)));
    if(typeof vpBinStash==='function')removed.forEach(inv=>vpBinStash(salonId,'bill',unlinkPays(inv)));
    {const lids=removed.flatMap(inv=>(inv.payments||[]).map(p=>p.linkId).filter(Boolean));if(lids.length&&bankLinkRelease(salonId,invoices.filter(x=>!rids.has(x.id)),lids))setBankRows(loadBankStatementRows(salonId));}
    setInvoices(prev=>prev.filter(inv=>!rids.has(inv.id)));
    setBulkSelectedIds(new Set());
    invToast(removed.length+' invoice'+(removed.length===1?'':'s')+' deleted','warning',8000,()=>{
      setInvoices(prev=>{
        const next=[...prev];
        [...removed].sort((a,b)=>removedIndices.get(a.id)-removedIndices.get(b.id)).forEach(inv=>{
          if(!next.some(x=>x.id===inv.id))next.splice(Math.min(removedIndices.get(inv.id),next.length),0,unlinkPays(inv)); // bank links were released: link them again from Link with Bank
        });
        return next;
      });
      // Undoing a bulk delete puts the invoice back, but any cash amount it cleared out of
      // Daily Sales & Exp above is deliberately NOT re-added there automatically — re-adding it
      // blind could double up against something entered by hand in the meantime. Flagged so
      // the person knows to check, rather than silently under-restoring.
      removed.forEach(inv=>(inv.payments||[]).forEach(p=>{if(p.dseCash)dseAddPaymentAmountFor(salonId,inv.category,p.paidDate,p.paidAmount);}));
      if(removed.some(inv=>(inv.payments||[]).some(p=>p.note==='Auto-recorded from Daily Sales & Exp')))
        invToast('Restored — re-check Daily Sales & Exp for any cash amounts that were cleared','info');
    });
  };

  // ── Approval rule (automation phase 5): a bill above the outlet's approval limit can't be paid
  // until a Super Admin approves it (invoiceNeedsApproval, js/02-shared.js). ──
  const isApprover=(currentSessionUser()||{}).role==='Super Admin';
  const approveInvoice=(id)=>{
    const u=currentSessionUser()||{};
    const inv0=invoices.find(i=>i.id===id);
    setInvoices(prev=>prev.map(inv=>inv.id===id?{...inv,approval:{status:'Approved',by:u.name||u.email||'',at:new Date().toISOString()}}:inv));
    try{logAuditEvent(salonId,{entity:'Vendor Invoice',entityId:id,action:'Approved',summary:(inv0?getVendorName(inv0.vendorId)+' — '+(inv0.invoiceNo||'')+' — ₹'+Math.round(Number(inv0.amount)||0).toLocaleString('en-IN'):id)+' approved by '+(u.name||u.email||'')});}catch(e){}
    toastSuccess('Invoice approved — it can be paid now.');
  };
  const approvalCell=(inv)=>React.createElement(React.Fragment,null,
    React.createElement('span',{className:'badge badge-amber',title:'Above this outlet’s approval limit of ₹'+Number(outletSettings(salonId).invoiceApprovalLimit||0).toLocaleString('en-IN')},'Needs approval'),
    isApprover&&React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(47,95,224,0.12)',border:'1px solid rgba(47,95,224,0.35)',color:'var(--accent)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11,fontWeight:500},onClick:()=>approveInvoice(inv.id)},'Approve'));
  const savePay=()=>{
    if(vendBlockIfLocked(payForm.paidDate))return;
    {const tgt=invoices.find(i=>i.id===payForm.invoiceId);if(payForm.editingPaymentId===null&&tgt&&invoiceNeedsApproval(tgt,salonId)){toastError('This invoice is above the approval limit and isn’t approved yet — a Super Admin has to approve it before it can be paid.');return;}}
    if(!payForm.paidAmount||!payForm.paidDate){alert('Paid amount and date are required');return;}
    {const tgt=invoices.find(i=>i.id===payForm.invoiceId);if(tgt&&typeof ecPaymentOk==='function'&&!ecPaymentOk(salonId,tgt,payForm))return;}
    const tgt=invoices.find(i=>i.id===payForm.invoiceId);const amt=Number(payForm.paidAmount);
    const old=tgt&&payForm.editingPaymentId!==null?(tgt.payments||[]).find(p=>p.id===payForm.editingPaymentId):null;
    if(tgt&&old){
      if(!vendorTallyGuard(salonId,[tgt],old.id,'change'))return;
      const others=(tgt.payments||[]).filter(p=>p.id!==old.id).reduce((t,p)=>t+(Number(p.paidAmount)||0),0);
      if(Number(tgt.amount)>0&&others+amt>Number(tgt.amount)+0.5&&!window.confirm('With this change invoice '+(tgt.invoiceNo||'')+' would be paid ₹'+Math.round(others+amt).toLocaleString('en-IN')+' against ₹'+Math.round(Number(tgt.amount)).toLocaleString('en-IN')+'. Save anyway?'))return;
      // A payment linked to a bank debit can't come to more than that debit (with the other payments on it).
      if(String(old.linkId||'').startsWith('bank-')&&Math.abs(amt-(Number(old.paidAmount)||0))>0.005){const r=loadBankStatementRows(salonId).find(x=>'bank-'+x.id===old.linkId);
        if(r){const onRow=invoices.reduce((t,i)=>t+(i.payments||[]).filter(p=>p.linkId===old.linkId&&!(i.id===tgt.id&&p.id===old.id)).reduce((a,p)=>a+(Number(p.paidAmount)||0),0),0)+amt;
          if(onRow>(Number(r.debit)||0)+0.5){alert('This payment is linked to the bank debit of ₹'+Number(r.debit).toLocaleString('en-IN')+' on '+(r.transactionDate||'')+'. With ₹'+amt.toLocaleString('en-IN')+' the payments on that debit come to ₹'+Math.round(onRow).toLocaleString('en-IN')+' — more than the debit. Keep the amount within the debit, or unlink it from the bank first.');return;}}}
    }
    const linkId=matchedBankRowId!=null?'bank-'+matchedBankRowId:undefined;
    const entry={paidAmount:Number(payForm.paidAmount),paidDate:payForm.paidDate,mode:payForm.mode,ref:payForm.ref,note:payForm.note,...(linkId?{linkId}:{}),...(payForm.acct&&!/cash|tds/i.test(String(payForm.mode||''))?{acct:payForm.acct}:{})};
    if(payForm.editingPaymentId!==null){
      // Cash written into Daily Sales & Exp from here follows the edit (taken off, written again if still cash).
      if(tgt&&old&&old.dseCash)clearDsePaymentAmountFor(salonId,tgt.category,old.paidDate,old.paidAmount);
      const dse=!!(tgt&&old&&entry.mode==='Cash'&&old.note!=='Auto-recorded from Daily Sales & Exp'&&(old.dseCash||old.mode!=='Cash')&&dseAddPaymentAmountFor(salonId,tgt.category,entry.paidDate,entry.paidAmount));
      setInvoices(prev=>prev.map(inv=>inv.id===payForm.invoiceId?{...inv,payments:inv.payments.map(p=>{if(p.id!==payForm.editingPaymentId)return p;const np={...p,...entry,id:p.id};if(dse)np.dseCash=true;else delete np.dseCash;return np;})}:inv)); // ...p keeps linkId (bank line), multiPayGroup
    }else{
      {const tgt=invoices.find(i=>i.id===payForm.invoiceId);if(tgt&&!confirmNoDuplicatePayment(tgt,{...tgt,payments:[...(tgt.payments||[]),{...entry,id:'__new'}]}))return;}
      // Cash: written into Daily Sales & Exp (the cash register) and marked dseCash, so a later edit / delete takes it off
      // again. From Daily Sales & Exp itself it is already there: kept as that sheet's payment instead.
      let dse=false;
      if(entry.mode==='Cash'&&tgt){if(payForm.fromDailySales)entry.note='Auto-recorded from Daily Sales & Exp';else dse=dseAddPaymentAmountFor(salonId,tgt.category,payForm.paidDate,entry.paidAmount);}
      const pid=vendorPayNewId(salonId,tgt||{payments:[]});
      setInvoices(prev=>prev.map(inv=>inv.id===payForm.invoiceId?{...inv,payments:[...inv.payments,{...entry,id:pid,...(dse?{dseCash:true}:{})}]}:inv));
      // Cash payment, recorded here rather than via Daily Sales & Exp's own invoice/payment
      // popups — write it back into that sheet's cash register too, so a cash payment is always
      // visible there no matter which screen it was actually entered on. Only for brand-new
      // payments (not edits, since correcting an edited amount would need the old value
      // subtracted first — safer to leave that for manual correction on Daily Sales & Exp), and
      // only when the invoice's Category matches an actual Daily Sales & Exp expense row —
      // categories like "Purchase of Cosmetic" or "Other" don't have one to write into.
    }
    if(matchedBankRowId!=null){
      const targetInv=invoices.find(inv=>inv.id===payForm.invoiceId);
      const invoiceKeyValue=targetInv?invoiceKeyFor(targetInv):'';
      const freshBankRows=loadBankStatementRows(salonId);
      const vM=targetInv&&vendors.find(x=>x.id===targetInv.vendorId);
      const updatedBankRows=freshBankRows.map(r=>r.id===matchedBankRowId?{...r,...bankRowKeysPatch([...new Set([...bankRowInvKeys(r),invoiceKeyValue].filter(Boolean))]),nature:r.nature||'Vendor Payment',...(vM&&!r.vendorOverride?{vendorOverride:vM.name}:{})}:r);
      saveBankStatementRows(updatedBankRows,salonId);
      setBankRows(updatedBankRows);
    }
    setShowPayModal(false);setPayForm(BLANK_PAY);setMatchedBankRowId(null);
  };
  const editPayment=(invoiceId,paymentId)=>{
    const inv=invoices.find(x=>x.id===invoiceId);
    if(!inv)return;
    const p=inv.payments.find(x=>x.id===paymentId);
    if(!p)return;
    if(vendBlockIfLocked(p.paidDate))return;
    setPayForm({invoiceId,editingPaymentId:paymentId,paidAmount:String(p.paidAmount),paidDate:p.paidDate,mode:p.mode,ref:p.ref||'',note:p.note||'',acct:p.acct||''});
    setMatchedBankRowId(null);
    setShowViewModal(false);setShowPayModal(true);
  };
  const deletePayment=(invoiceId,paymentId)=>{
    const inv=invoices.find(x=>x.id===invoiceId);
    const p=inv&&inv.payments.find(x=>x.id===paymentId);
    if(vendBlockIfLocked(p&&p.paidDate))return;
    if(inv&&p&&!vendorTallyGuard(salonId,[inv],p.mode==='TDS'?null:p.id,'delete'))return;
    // A TDS line belongs to the bill's "Deduct TDS" tick (js/65): removing it removes TDS from the bill.
    if(p&&p.mode==='TDS'){
      if(!confirm('Remove TDS of ₹'+Math.round(Number(p.paidAmount)||0).toLocaleString('en-IN')+' from invoice '+(inv.invoiceNo||'')+'? “Deduct TDS” is unticked and the full amount becomes payable to the vendor again.'))return;
      const off={tdsApplicable:false,tdsSection:'',tdsRate:'',tdsAmt:0,tdsManual:false};
      setInvoices(prev=>prev.map(x=>x.id===invoiceId?{...x,...off,payments:(x.payments||[]).filter(q=>q.mode!=='TDS')}:x));
      setViewInv(v=>v&&v.id===invoiceId?{...v,inv:{...v.inv,...off,payments:(v.inv.payments||[]).filter(q=>q.mode!=='TDS')}}:v);
      if(editInvoiceId===invoiceId)setInvForm(f=>({...f,...off,payments:(f.payments||[]).filter(q=>q.mode!=='TDS')}));
      toastSuccess('TDS removed from invoice '+(inv.invoiceNo||''));
      return;
    }
    if(p&&!deleteApprovalOk(salonId,'pay',p.id,'payment of ₹'+Math.round(Number(p.paidAmount)||0).toLocaleString('en-IN')+' on '+(p.paidDate||'')+' against invoice '+(inv.invoiceNo||'')+' of '+getVendorName(inv.vendorId)))return;
    if(!confirm('Delete this payment record? The invoice balance will increase accordingly, and the amount will be cleared from Daily Sales & Exp if it was recorded from there.'))return;
    if(inv&&p)dseRemovePaymentOf(salonId,inv,p); // cash from / written into Daily Sales & Exp comes off there too
    if(p&&p.note!=='Auto-recorded from Daily Sales & Exp'&&typeof vpBinStash==='function'){const q={...p};delete q.linkId;delete q.bankLinkedManual;vpBinStash(salonId,'payment',q,{invoiceId,invoiceNo:inv.invoiceNo,vendorId:inv.vendorId});} // restored unlinked: link it again from Link with Bank
    if(p&&String(p.linkId||'').startsWith('bank-')){const after=invoices.map(x=>x.id===invoiceId?{...x,payments:(x.payments||[]).filter(q=>q.id!==paymentId)}:x);if(bankLinkRelease(salonId,after,[p.linkId]))setBankRows(loadBankStatementRows(salonId));}
    if(typeof vpHistAdd==='function'&&p)vpHistAdd(salonId,invoiceId,'Payment deleted',[['Payment',(p.mode||'')+' '+Math.round(Number(p.paidAmount)||0)+' on '+(p.paidDate||''),'']]);
    setInvoices(prev=>prev.map(inv=>inv.id===invoiceId?{...inv,payments:inv.payments.filter(p=>p.id!==paymentId)}:inv));
    setViewInv(v=>v&&v.id===invoiceId?{...v,inv:{...v.inv,payments:v.inv.payments.filter(p=>p.id!==paymentId)}}:v);
  };

  const getPaid=(inv)=>inv.payments.reduce((s,p)=>s+Number(p.paidAmount),0);
  const getBalance=(inv)=>Number(inv.amount)-getPaid(inv);
  // Due dates are stored as dd/mm/yyyy or yyyy-mm-dd — new Date('07/10/2026') would read July 10.
  const isOverdue=(inv)=>{if(!(getBalance(inv)>0)||inv.docNature==='Performa Invoice'||isReducingNote(inv))return false;let p=parseInvoiceDateFlexible(inv.dueDate);
    if(!p){const d=vendorDueFromTerms(inv.invoiceDate,vendors.find(v=>v.id===inv.vendorId));p=d?parseInvoiceDateFlexible(d):null;}return !!p&&new Date(p.y,p.m-1,p.d)<new Date(new Date().toDateString());};
  const getVendorName=(id)=>{const v=vendors.find(x=>x.id===id);return v?v.name:id;};
  // Performa Invoice tracking: a PI is a pre-invoice reference, not money actually owed — the
  // real payable is the Tax Invoice/Invoice later booked against it. So a PI is "open" until
  // some other invoice records linkedPI pointing back at it, and PIs are excluded from every
  // outstanding/overdue/payable total below so the same liability doesn't get counted twice
  // (once as the PI, once as the Tax Invoice that replaces it) while still staying visible and
  // traceable in the Invoices list and the Performa Invoice tab.
  const isPI=(inv)=>inv.docNature==='Performa Invoice';
  const piKey=(inv)=>inv.vendorId+'|'+inv.invoiceNo;
  // A PI stays open until the bills booked against it add up to its amount (part deliveries), or it is closed
  // (order cancelled / advance refunded: piClosed). One bill can settle it; several can.
  const linkedTaxInvoicesFor=(pi)=>invoices.filter(x=>!isPI(x)&&x.linkedPI===piKey(pi));
  const piBilledOf=(pi)=>linkedTaxInvoicesFor(pi).reduce((t,x)=>t+(Number(x.amount)||0),0);
  const isPIOpen=(inv)=>{if(!isPI(inv)||inv.piClosed)return false;const amt=Number(inv.amount)||0;const lk=linkedTaxInvoicesFor(inv);return amt>0.5?lk.reduce((t,x)=>t+(Number(x.amount)||0),0)<amt-0.5:!lk.length;};
  const piStatusOf=(inv)=>inv.piClosed?'Closed':!isPIOpen(inv)?'Settled':piBilledOf(inv)>0.5?'Partly billed':'Pending Tax Invoice';
  const linkedPIFor=(inv)=>!isPI(inv)&&inv.linkedPI?invoices.find(x=>isPI(x)&&piKey(x)===inv.linkedPI):null;
  const linkingTaxInvoiceFor=(pi)=>linkedTaxInvoicesFor(pi)[0];
  const closePI=(pi,reopen)=>{if(vendBlockIfLocked(pi.bookingDate||pi.invoiceDate))return;const key=piKey(pi);
    if(reopen){if(!window.confirm('Reopen Performa Invoice '+pi.invoiceNo+'? It shows as pending again.'))return;
      setInvoices(prev=>prev.map(x=>{if(x.id!==pi.id)return x;const n={...x};delete n.piClosed;return n;}));
      try{logAuditEvent(salonId,{entity:'Performa Invoice',entityId:pi.id,action:'Reopened',summary:pi.invoiceNo+' of '+getVendorName(pi.vendorId)});}catch(e){}toastSuccess('PI '+pi.invoiceNo+' reopened.');return;}
    const advs=bankRows.filter(r=>r&&r.vendorAdvance&&r.vendorAdvance.pi===key&&vendorAdvanceLeft(r)>0.5);
    const why=window.prompt('Close Performa Invoice '+pi.invoiceNo+' — no (more) Tax Invoice will come against it.'+(advs.length?'\n\n'+rupee(advs.reduce((t,r)=>t+vendorAdvanceLeft(r),0))+' paid in advance against it stays as an advance to '+getVendorName(pi.vendorId)+' (adjust it against another bill, or map the refund in Bank Statement).':'')+'\n\nReason (e.g. order cancelled, advance refunded):','');
    if(why==null)return;if(!String(why).trim()){window.alert('A short reason is needed to close a Performa Invoice.');return;}
    const u=currentSessionUser()||{};
    setInvoices(prev=>prev.map(x=>x.id===pi.id?{...x,piClosed:{at:new Date().toISOString(),by:u.name||u.email||'',reason:String(why).trim()}}:x));
    if(advs.length){const fresh=loadBankStatementRows(salonId);const upd=fresh.map(r=>r&&r.vendorAdvance&&r.vendorAdvance.pi===key?{...r,vendorAdvance:{...r.vendorAdvance,pi:''}}:r);saveBankStatementRows(upd,salonId);setBankRows(upd);}
    try{logAuditEvent(salonId,{entity:'Performa Invoice',entityId:pi.id,action:'Closed',summary:pi.invoiceNo+' of '+getVendorName(pi.vendorId)+' — '+String(why).trim()});}catch(e){}
    toastSuccess('PI '+pi.invoiceNo+' closed.');};

  const totalOutstanding=invoices.filter(inv=>!isPI(inv)).reduce((s,inv)=>s+getBalance(inv),0);
  const totalOverdue=invoices.filter(inv=>!isPI(inv)&&isOverdue(inv)).reduce((s,inv)=>s+getBalance(inv),0);

  // Quick views on Invoices & Payments. "This month" = the outlet's selected period month (by the
  // invoice's booking date, as everywhere else); "pending" = a bill (not a PI) with a balance left.
  const viewCal=periodToCalendar(period)||{year:new Date().getFullYear(),month:new Date().getMonth()};
  // The period (From / To, by booking date) defaults to the selected month and can be changed.
  const vIso=(y,m,d)=>y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  const [vFrom,setVFrom]=useState(()=>vIso(viewCal.year,viewCal.month,1));
  const [vTo,setVTo]=useState(()=>vIso(viewCal.year,viewCal.month,new Date(viewCal.year,viewCal.month+1,0).getDate()));
  const vDmy=s=>s?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'…';
  const viewMonthLabel=(()=>{const a=vFrom,b=vTo;if(a&&b&&a.slice(0,7)===b.slice(0,7)&&a.slice(8)==='01'&&Number(b.slice(8))===new Date(+b.slice(0,4),+b.slice(5,7),0).getDate())
    return new Date(+a.slice(0,4),+a.slice(5,7)-1,1).toLocaleString('en-IN',{month:'short',year:'numeric'});return vDmy(a)+' – '+vDmy(b);})();
  // Paid in the selected period (From / To): money paid out — TDS lines are not paid to the vendor.
  const totalPaidMonth=invoices.reduce((s,inv)=>s+(inv.payments||[]).filter(p=>{if(p.mode==='TDS')return false;const d=toISO(p.paidDate);return !!d&&(!vFrom||d>=vFrom)&&(!vTo||d<=vTo);}).reduce((a,p)=>a+(Number(p.paidAmount)||0),0),0);
  const bookIso=inv=>{const p=parseInvoiceDateFlexible(inv.bookingDate||inv.invoiceDate);return p?vIso(p.y,p.m-1,p.d):'';};
  const inPeriod=inv=>{const d=bookIso(inv);return !!d&&(!vFrom||d>=vFrom)&&(!vTo||d<=vTo);};
  const isPendingInv=inv=>!isPI(inv)&&getBalance(inv)>0.5;
  const inView=inv=>invView==='month'?inPeriod(inv)
    :invView==='pending'?isPendingInv(inv)
    :invView==='pendingMonth'?isPendingInv(inv)&&inPeriod(inv):true;
  const invCatOf=inv=>{if(inv.category)return inv.category;const v=vendors.find(x=>x.id===inv.vendorId);return(v&&v.cat)||'Other';};
  const invCats=[...new Set(invoices.map(invCatOf))].sort((a,b)=>a.localeCompare(b));
  const filteredInv=invoices.filter(inv=>{
    if(!inView(inv))return false;
    const matchV=!filterVendor||inv.vendorId===filterVendor;
    const matchC=!filterCat||invCatOf(inv)===filterCat;
    const matchS=!search||getVendorName(inv.vendorId).toLowerCase().includes(search.toLowerCase())||inv.invoiceNo.toLowerCase().includes(search.toLowerCase());
    return matchV&&matchC&&matchS;
  });
  // Category (the bill's own, else its vendor's) and whether / where the bill reaches the P&L (js/67).
  const invCategoryOf=inv=>inv.category||((vendors.find(v=>v.id===inv.vendorId)||{}).cat)||'';
  // js/83: the bill's ledger group (saved, else the group its ledger falls under).
  const invGroupOf=inv=>inv.ledgerGroup||(typeof accCatDefault==='function'&&invCategoryOf(inv)?accCatDefault(salonId,invCategoryOf(inv)):'');
  const invGroupLabel='Ledger';
  const invPvcCtx=typeof pvcCtx==='function'&&salonId!=null?pvcCtx(salonId):null;const invPnlMemo=new Map();
  const invPnlStatus=inv=>{if(!invPvcCtx)return null;if(!invPnlMemo.has(inv.id))invPnlMemo.set(inv.id,pvcInvoiceStatus(salonId,inv,invPvcCtx));return invPnlMemo.get(inv.id);};
  const PNL_MARK={in:{c:'var(--green)',bg:'rgba(76,175,125,0.13)'},recurring:{c:'var(--teal)',bg:'rgba(43,170,170,0.12)'},asset:{c:'var(--blue)',bg:'rgba(47,95,224,0.10)'},pi:{c:'var(--text3)',bg:'rgba(128,128,128,0.10)'},out:{c:'var(--red)',bg:'rgba(224,82,82,0.12)'}};
  const INV_FILTER_COLS=[
    {key:'invoiceNo',label:'Invoice No',get:inv=>inv.invoiceNo||'(blank)'},
    {key:'docNature',label:'Doc Nature',get:inv=>inv.docNature||'Tax Invoice'},
    {key:'vendor',label:'Vendor',get:inv=>getVendorName(inv.vendorId)},
    {key:'invoiceDate',label:'Invoice Date',get:inv=>inv.invoiceDate||'(blank)'},
    {key:'dueDate',label:'Due Date',get:inv=>isPI(inv)?'—':(inv.dueDate||'(blank)')},
    {key:'amount',label:'Invoice Amt',get:inv=>rupee(Number(inv.amount))},
    {key:'cat',label:invGroupLabel,get:inv=>((invCategoryOf(inv)||'')+' '+(invGroupOf(inv)||'')).trim()||'(blank)'},
    {key:'pnl',label:'P&L',get:inv=>{const s=invPnlStatus(inv);return s?s.short:'—';}}
  ];
  // Filter boxes under the headings (type to narrow; all boxes together) — on top of the ▾ column filters.
  const [invBox,setInvBox]=useState(()=>typeof gridMemGet==='function'?gridMemGet('inv'):{});
  useEffect(()=>{if(typeof gridMemSet==='function')gridMemSet('inv',invBox);},[invBox]);
  const invStatusText=inv=>isPI(inv)?piStatusOf(inv):isReducingNote(inv)?inv.docNature:getBalance(inv)<=0?'Cleared':isOverdue(inv)?'Overdue':'Pending';
  const INV_BOX={invoiceNo:inv=>inv.invoiceNo,docNature:inv=>inv.docNature||'Tax Invoice',vendor:inv=>getVendorName(inv.vendorId)+' '+inv.vendorId,cat:inv=>invGroupOf(inv)+' '+invCategoryOf(inv)+(typeof accCatTallyLedgerOf==='function'?' '+(inv.tallyLedger||accCatTallyLedgerOf(salonId,invCategoryOf(inv))):''),desc:inv=>inv.desc,
    invoiceDate:inv=>inv.invoiceDate,dueDate:inv=>isPI(inv)?'':inv.dueDate,amount:inv=>Number(inv.amount)+' '+rupee(Number(inv.amount)),pnl:inv=>{const s=invPnlStatus(inv);return s?s.short+' '+s.where:'';},
    paid:inv=>{const p=getPaid(inv);return p+' '+rupee(p);},balance:inv=>{const b=getBalance(inv);return b<=0?'Cleared':b+' '+rupee(b);},status:invStatusText};
  const invBoxOn=Object.keys(invBox).filter(k=>String(invBox[k]||'').trim()&&INV_BOX[k]);
  const boxFilteredInv=!invBoxOn.length?filteredInv:filteredInv.filter(inv=>invBoxOn.every(k=>String(INV_BOX[k](inv)??'').toLowerCase().includes(String(invBox[k]).trim().toLowerCase())));
  const invFilters=useExcelColumnFilter(boxFilteredInv,INV_FILTER_COLS);
  const invWrapRef=useRef(null);
  const invCellRange=useExcelCellRange(invWrapRef);
  // Link with Bank panel — Dashboard (all vendors) and the Master Vendor List (one vendor, vid).
  const bankLinkPanel=(vid,inModal)=>{const payI=invoices.filter(i=>!isPI(i)&&(!vid||i.vendorId===vid));const isBk=p=>String(p.linkId||'').startsWith('bank-');const unOf=inv=>(inv.payments||[]).filter(p=>Number(p.paidAmount)>0&&p.mode!=='TDS'&&p.mode!=='Cash'&&!isBk(p));
          const ok=inv=>!isReducingNote(inv)&&!invoiceNeedsApproval(inv,salonId);
          const unl=payI.filter(inv=>ok(inv)&&unOf(inv).length);const unlAmt=unl.reduce((t,inv)=>t+unOf(inv).reduce((a,p)=>a+Number(p.paidAmount),0),0);
          const due=payI.filter(inv=>ok(inv)&&getBalance(inv)>0.5);
          const vend=vid?vendors.find(x=>x.id===vid):null;const free=vid?vpFreeDebits(bankRows,invoices,vend):vpFreeDebits(bankRows,invoices,null).filter(r=>!r.nature);
          const sure=vpSureMatches(payI.filter(ok),vpFreeDebits(bankRows,invoices,vend),vendors);const freeAmt=free.reduce((t,r)=>t+Number(r.debit),0);
          const [rows0]=[[...unl.map(inv=>({inv,k:'paid'})),...due.filter(inv=>!unl.includes(inv)).map(inv=>({inv,k:'due'}))]];
          const q=(dashBankQ||'').trim().toLowerCase();const rows=rows0.filter(({inv})=>!q||(inv.invoiceNo+' '+getVendorName(inv.vendorId)).toLowerCase().includes(q));
          const M=n=>rupee(Math.round(n));
          return React.createElement('div',{className:vid||inModal?'':'card','data-dash-banklink':vid||'1',style:{marginBottom:16}},
            React.createElement('div',{className:'card-title',style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}},vid||inModal?'':'🔗 Link with Bank',
              React.createElement('input',{className:'form-control',placeholder:'Search vendor or invoice…',value:dashBankQ,onChange:e=>setDashBankQ(e.target.value),style:{width:220,padding:'3px 8px',fontSize:12,fontWeight:400}})),
            React.createElement('div',{style:{display:'flex',gap:10,marginBottom:10,flexWrap:'wrap'}},
              [['Payments not linked',unl.length+' bill'+(unl.length===1?'':'s')+' · '+M(unlAmt),'var(--orange)'],['Bills to pay',due.length+' · '+M(due.reduce((t,i)=>t+getBalance(i),0)),'var(--red)'],[vid?'Bank debits free for '+(vend?vend.name:''):'Unmapped bank debits',free.length+' · '+M(freeAmt),'var(--blue)']]
                .map(([l,v,c])=>React.createElement('div',{key:l,style:{flex:1,minWidth:160,padding:'8px 10px',background:'var(--bg3)',borderRadius:'var(--r)'}},React.createElement('div',{style:{fontSize:11,color:'var(--text3)'}},l),React.createElement('div',{style:{fontWeight:700,color:c,fontSize:14}},v)))),
            // Sure matches: a payment entered by hand and exactly one free bank debit of the same amount within 3 days (and no other payment wants that debit).
            sure.length?React.createElement('div',{'data-dash-sure':sure.length,style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',background:'rgba(46,160,90,0.08)',border:'1px solid rgba(46,160,90,0.3)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:10,fontSize:12.5}},
              React.createElement('span',null,'⚡ ',React.createElement('b',null,sure.length),' payment'+(sure.length===1?'':'s')+' entered by hand match'+(sure.length===1?'es':'')+' a bank debit of the same amount within 3 days.'),
              React.createElement('button',{className:'btn btn-primary btn-sm','data-dash-sureall':'1',onClick:()=>{
                if(!window.confirm('Link these '+sure.length+' payment(s) with their bank debits?\n\n'+sure.slice(0,20).map(c=>'• '+c.inv.invoiceNo+' · '+getVendorName(c.inv.vendorId)+' · '+rupee(c.p.paidAmount)+' paid '+c.p.paidDate+' → bank '+c.r.transactionDate).join('\n')+(sure.length>20?'\n… and '+(sure.length-20)+' more':'')))return;
                sure.forEach(c=>linkPaidToBank(c.inv,c.p.id,c.r,true));toastSuccess(sure.length+' payment(s) linked with the bank');}},'Link all '+sure.length)):null,
            rows.length===0?React.createElement('div',{style:{fontSize:12,color:'var(--text3)',padding:'8px 0'}},rows0.length?'Nothing matches your search.':'Every payment is linked with the bank and no bill is waiting to be paid. 🎉'):
            React.createElement('div',{className:'table-wrap',style:{maxHeight:340,overflowY:'auto'}},React.createElement('table',null,
              React.createElement('thead',null,React.createElement('tr',null,['Invoice','Vendor','Date','Amount','Balance','Not linked','Link with Bank'].map(t=>React.createElement('th',{key:t},t)))),
              React.createElement('tbody',null,rows.slice(0,dashBankAll?500:15).map(({inv})=>{const un=unOf(inv);const bal=getBalance(inv);
                return React.createElement('tr',{key:inv.id},
                  React.createElement('td',null,React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,color:'var(--accent)'}},inv.invoiceNo)),
                  React.createElement('td',{style:{fontSize:12}},getVendorName(inv.vendorId)),React.createElement('td',{style:{fontSize:12}},inv.invoiceDate||'—'),
                  React.createElement('td',{style:{fontSize:12}},rupee(Number(inv.amount))),
                  React.createElement('td',{style:{fontSize:12,fontWeight:600,color:bal>0.5?(isOverdue(inv)?'var(--red)':'var(--orange)'):'var(--green)'}},bal>0.5?rupee(bal):'✓ Cleared'),
                  React.createElement('td',{style:{fontSize:12}},un.length?M(un.reduce((t,p)=>t+Number(p.paidAmount),0))+' · '+un.map(p=>p.paidDate+' '+p.mode).join(', '):'—'),
                  React.createElement('td',null,React.createElement('div',{style:{display:'flex',gap:4,flexWrap:'wrap'}},
                    un.length?React.createElement('button',{className:'btn btn-sm btn-ghost','data-dash-linkpaid':inv.id,style:{padding:'3px 8px',fontSize:11,whiteSpace:'nowrap'},onClick:()=>setBankLinkFor('dash:'+inv.id)},'🔗 Link paid'):null,
                    bal>0.5?React.createElement('button',{className:'btn btn-sm btn-ghost','data-dash-linkdue':inv.id,style:{padding:'3px 8px',fontSize:11,whiteSpace:'nowrap'},onClick:()=>{setVendorBankFor(null);openPayFor(inv,'bank');}},'🔗 Pay from bank'):null,
                    advBtn(inv,'data-dash-advadj'),
                    bankLinkFor==='dash:'+inv.id?React.createElement(VpBankLinkModal,{sid:salonId,inv,vendor:vendors.find(x=>x.id===inv.vendorId),payments:un,bankRows,invoices,onClose:()=>setBankLinkFor(null),onLink:(pid,row)=>linkPaidToBank(inv,pid,row)}):null)));}))))
            ,rows.length>15?React.createElement('button',{className:'btn btn-ghost btn-sm',style:{marginTop:6},onClick:()=>setDashBankAll(x=>!x)},dashBankAll?'Show fewer':'Show all '+rows.length):null);};
  // Link with Bank window: one vendor (Master Vendor List) or every vendor ('__all', Invoices & Payments toolbar).
  const vendorBankModal=()=>vendorBankFor&&React.createElement('div',{className:'modal-overlay',style:{zIndex:2500}},React.createElement('div',{className:'modal','data-vend-bankmodal':vendorBankFor,style:{maxWidth:1000,width:'96vw',maxHeight:'92vh',overflowY:'auto'}},
        React.createElement('div',{className:'modal-header'},React.createElement('div',{className:'modal-title'},'🔗 Link with Bank — '+(vendorBankFor==='__all'?'all vendors':getVendorName(vendorBankFor))),React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>setVendorBankFor(null)},'✕')),
        bankLinkPanel(vendorBankFor==='__all'?null:vendorBankFor,true),
        React.createElement('div',{style:{textAlign:'right'}},React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>setVendorBankFor(null)},'Close'))));
  // per-vendor counts for the Master Vendor List column
  const vendorBankTodo=vid=>{let n=0,a=0,d=0;invoices.forEach(i=>{if(i.vendorId!==vid||isPI(i)||isReducingNote(i)||invoiceNeedsApproval(i,salonId))return;
    const un=(i.payments||[]).filter(p=>Number(p.paidAmount)>0&&p.mode!=='TDS'&&p.mode!=='Cash'&&!String(p.linkId||'').startsWith('bank-'));if(un.length){n++;a+=un.reduce((t,p)=>t+Number(p.paidAmount),0);}if(getBalance(i)>0.5)d++;});return{n,a,d};};
  // Vendor lists (Master Vendor List tab, 📋 Vendors window) — columns for FilterGrid (js/77).
  const vendorOwed=vid=>invoices.filter(i=>i.vendorId===vid&&!isPI(i)).reduce((t,i)=>t+getBalance(i),0); // a Credit / Debit Note (minus) reduces it, as in the totals
  const vAdv=vendorAdvancesFor(salonId);const vendorAdvOf=vid=>vAdv[vid]||0;const vendorNet=vid=>vendorOwed(vid)-vendorAdvOf(vid);
  const vendorTotalsFooter=shown=>{const o=shown.reduce((t,v)=>t+vendorOwed(v.id),0),a=shown.reduce((t,v)=>t+vendorAdvOf(v.id),0);
    return'Invoices outstanding '+rupee(o)+(a?' · advances '+rupee(a)+' · net payable '+rupee(o-a):'')+' (vendors shown)';};
  const vendorGridColumns=full=>[
    {key:'id',label:'Code',width:80,mono:true},
    {key:'name',label:'Vendor Name',render:v=>React.createElement('span',{style:{fontWeight:600}},v.name)},
    // State (js/83): the saved State, else the state of the GSTIN (grey, until the vendor is saved with it).
    {key:'state',label:'State',width:130,get:v=>v.state||(typeof gstStateNameFor==='function'?gstStateNameFor(gstStateCodeOf(v.gst)?v.gst:''):''),
      render:v=>{const g=gstStateCodeOf(v.gst)?gstStateNameFor(v.gst):'';const bad=v.state&&typeof gstStateMismatch==='function'&&gstStateMismatch(v);
        return v.state?React.createElement('span',{style:bad?{color:'var(--red)',fontWeight:600}:undefined,title:bad||''},(bad?'⚠ ':'')+v.state)
          :g?React.createElement('span',{style:{color:'var(--text3)'},title:'From the GSTIN — open and save the vendor to store it'},g):'—';}},
    {key:'gst',label:'GSTIN',width:150,mono:true},
    ...(typeof accVendorTallyCol==='function'?accVendorTallyCol(salonId):[]),
    (typeof accVendorGroupCol==='function'?accVendorGroupCol(salonId):{key:'cat',label:'Ledger',width:130}),
    {key:'contact',label:'Contact Person',width:130},
    {key:'phone',label:'Mobile',width:110,mono:true},
    full&&{key:'terms',label:'Payment Terms',width:110},
    {key:'status',label:'Status',width:80,render:v=>React.createElement('span',{className:'badge '+(v.status==='Active'?'badge-green':'badge-gray')},v.status||'—')},
    {key:'owed',label:'Invoices O/S',width:105,align:'right',get:v=>String(Math.round(vendorOwed(v.id))),render:v=>rupee(vendorOwed(v.id))},
    {key:'adv',label:'Advance',width:95,align:'right',get:v=>String(Math.round(vendorAdvOf(v.id))),render:v=>vendorAdvOf(v.id)?React.createElement('span',{style:{color:'#b45309',fontWeight:600},title:'Paid in advance (Bank → Mapping), not yet adjusted against an invoice'},rupee(vendorAdvOf(v.id))):'—'},
    {key:'net',label:'Net Payable',width:110,align:'right',get:v=>String(Math.round(vendorNet(v.id))),render:v=>{const n=vendorNet(v.id);return React.createElement('span',{style:{fontWeight:700,color:n<-0.5?'#15803d':undefined},title:n<-0.5?'Advance is more than the invoices — '+rupee(-n)+' still to be adjusted':''},n<-0.5?'('+rupee(-n)+') adv':rupee(n));}},
    full&&{key:'banklink',label:'Link with Bank',width:150,get:v=>{const t=vendorBankTodo(v.id);return t.n?t.n+' not linked':t.d?t.d+' to pay':'all linked';},
      render:v=>{const t=vendorBankTodo(v.id);if(!t.n&&!t.d)return React.createElement('span',{style:{color:'var(--green)',fontSize:12}},'✓ All linked');
        return React.createElement('button',{className:'btn btn-sm btn-ghost','data-vend-banklink':v.id,style:{padding:'3px 8px',fontSize:11.5,whiteSpace:'nowrap'},title:(t.n?t.n+' bill(s) with payments not linked ('+rupee(t.a)+')':'')+(t.n&&t.d?' · ':'')+(t.d?t.d+' bill(s) to pay':''),
          onClick:e=>{e.stopPropagation();setDashBankQ('');setDashBankAll(false);setVendorBankFor(v.id);}},'🔗 '+(t.n?t.n+' not linked':t.d+' to pay'));}},
  ].filter(Boolean);
  // Bills with a balance (paise left by rounding are not a balance), most overdue first. Due = the due date, else
  // invoice date + the vendor's payment terms (as Overdue is worked out).
  const outDueIso=inv=>toISO(inv.dueDate)||vendorDueFromTerms(inv.invoiceDate,vendors.find(v=>v.id===inv.vendorId))||'';
  const outDaysFrom=iso=>{if(!iso)return null;return Math.floor((new Date(localTodayIso()+'T00:00:00')-new Date(iso+'T00:00:00'))/864e5);};
  const outstandingInvBase=invoices.filter(inv=>!isPI(inv)&&!isReducingNote(inv)&&getBalance(inv)>0.5).sort((a,b)=>String(outDueIso(a)||'9999').localeCompare(String(outDueIso(b)||'9999'))||String(toISO(a.invoiceDate)).localeCompare(String(toISO(b.invoiceDate))));
  // Credit / Debit Notes not yet set off: they reduce what is owed, as in the Invoices & Payments totals.
  const outNotes=invoices.filter(inv=>isReducingNote(inv)&&getBalance(inv)< -0.5);
  const outQ=outstandingSearch.trim().toLowerCase();
  const outstandingShown=!outQ?outstandingInvBase:outstandingInvBase.filter(inv=>[getVendorName(inv.vendorId),inv.invoiceNo].some(f=>String(f||'').toLowerCase().includes(outQ)));
  const OUT_FILTER_COLS=[
    {key:'invoiceNo',label:'Invoice No',get:inv=>inv.invoiceNo||'(blank)'},
    {key:'vendor',label:'Vendor',get:inv=>getVendorName(inv.vendorId)},
    {key:'invoiceDate',label:'Invoice Date',get:inv=>inv.invoiceDate||'(blank)'},
    {key:'dueDate',label:'Due Date',get:inv=>{const d=outDueIso(inv);return d?d.split('-').reverse().join('/'):'(blank)';}},
    {key:'amount',label:'Invoice Amt',get:inv=>rupee(Number(inv.amount))}
  ];
  const outFilters=useExcelColumnFilter(outstandingShown,OUT_FILTER_COLS);
  const outWrapRef=useRef(null);
  const outCellRange=useExcelCellRange(outWrapRef);
  const piInvBase=invoices.filter(isPI);
  const piQ=performaSearch.trim().toLowerCase();
  const piShown=!piQ?piInvBase:piInvBase.filter(inv=>[getVendorName(inv.vendorId),inv.invoiceNo].some(f=>String(f||'').toLowerCase().includes(piQ)));
  const PI_FILTER_COLS=[
    {key:'invoiceNo',label:'PI No',get:inv=>inv.invoiceNo||'(blank)'},
    {key:'vendor',label:'Vendor',get:inv=>getVendorName(inv.vendorId)},
    {key:'invoiceDate',label:'PI Date',get:inv=>inv.invoiceDate||'(blank)'},
    {key:'amount',label:'PI Total',get:inv=>rupee(Number(inv.amount))},
    {key:'status',label:'Status',get:inv=>piStatusOf(inv)}
  ];
  const piFilters=useExcelColumnFilter(piShown,PI_FILTER_COLS);
  const piWrapRef=useRef(null);
  const piCellRange=useExcelCellRange(piWrapRef);

  const CAT_COLORS={'Purchase of Cosmetic':'badge-blue',Housekeeping:'badge-teal',Equipment:'badge-purple',Utilities:'badge-amber',Marketing:'badge-orange'};
  const PAY_MODES=['NEFT','RTGS','Cheque','Cash','UPI','IMPS'];

  return React.createElement('div',{className:'fade-in'},

    // ── Header ──
    React.createElement('div',{className:'section-header'},
      React.createElement('div',null,
        React.createElement('div',{className:'page-title'},'Vendor Sheet'),
        React.createElement('div',{className:'page-sub'},'Master vendor registry, invoices and payment tracking')
      ),
      React.createElement('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},
        typeof VendorPlusButtons==='function'&&React.createElement(VendorPlusButtons,{sid:salonId,invoices,setInvoices,vendors}),
        typeof vlOn==='function'&&vlOn(salonId)&&React.createElement('button',{className:'btn btn-ghost btn-sm',title:'Lock Vendors month by month',onClick:()=>setShowVL(true)},'🔒 Months'+(vlLockedCount(salonId)?' ('+vlLockedCount(salonId)+' locked)':'')),
        showVL&&React.createElement(VendorMonthLocks,{sid:salonId,onClose:()=>setShowVL(false)}),
        React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:downloadInvoiceTemplate},'⬇ Import Template'),
        React.createElement('input',{ref:bulkFileRef,type:'file',accept:'.xlsx,.xls',style:{display:'none'},onChange:handleBulkImportFile}),
        React.createElement('button',{className:'btn btn-ghost btn-sm',disabled:bulkBusy,onClick:()=>bulkFileRef.current&&bulkFileRef.current.click()},bulkBusy?'Importing…':'📥 Bulk Import Invoices'),
        React.createElement('button',{className:'btn btn-ghost btn-sm',style:{color:'var(--blue)',borderColor:'rgba(74,158,255,0.4)'},onClick:()=>{setInvForm(BLANK_INV);setEditInvoiceId(null);setIntakeInitial(null);setShowIntake(true);}},'+ Add Invoice'),
        (waNew>0||waInboxLoad(salonId).length>0)&&React.createElement('button',{className:'btn btn-ghost btn-sm',style:{color:waNew?'var(--green)':'var(--text2)'},onClick:()=>setShowWaInbox(true)},'📥 WhatsApp invoices'+(waNew?' ('+waNew+')':'')),
        React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(76,175,125,0.15)',border:'1px solid rgba(76,175,125,0.45)',color:'var(--green)',fontWeight:600},title:'One payment against several invoices of the same vendor',onClick:()=>setShowMultiPay('pick')},'💳 Pay Vendor'),
        React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>setShowVendorList(true)},'📋 Vendors ('+vendors.length+') — view / edit'),
        React.createElement('button',{className:'btn btn-primary btn-sm',onClick:()=>{setVForm(BLANK_V);setEditVendor(null);vendorForBill.current=false;setShowVendorModal(true);}},'+ Add Vendor')
      )
    ),

    // ── Metrics ──
    React.createElement('div',{className:'grid4',style:{marginBottom:16}},
      [{label:'Total Vendors',val:vendors.length,color:'blue'},
       {label:Object.keys(vendorAdvancesFor(salonId)).length?'Net Payable (after advances)':'Total Outstanding',val:rupee(totalOutstanding-Object.values(vendorAdvancesFor(salonId)).reduce((s,n)=>s+n,0)),color:'red'},
       {label:'Overdue',val:rupee(totalOverdue),color:'amber'},
       {label:'Paid in '+viewMonthLabel,val:rupee(totalPaidMonth),color:'green'}
      ].map(m=>React.createElement('div',{key:m.label,className:`metric-card ${m.color}`},
        React.createElement('div',{className:'metric-label'},m.label),
        React.createElement('div',{className:'metric-value'},m.val)
      ))
    ),
    typeof VendorPlusStrips==='function'&&React.createElement(VendorPlusStrips,{sid:salonId,invoices,vendors}),

    // ── 📋 Vendors list — every vendor with its details and an Edit button (the edit window opens on
    // top; the list stays open and shows the change after saving). ──
    showVendorList&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowVendorList(false)},
      React.createElement('div',{className:'modal',style:{width:1200,maxWidth:'96vw'},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title',style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10}},
          React.createElement('span',null,'Vendors ('+vendors.length+')'),
          React.createElement('button',{className:'btn btn-primary btn-sm',onClick:()=>{setVForm(BLANK_V);setEditVendor(null);vendorForBill.current=false;setShowVendorModal(true);}},'+ Add Vendor')),
        React.createElement(FilterGrid,{rows:[...vendors].sort((a,b)=>String(a.name).localeCompare(String(b.name))),rowKey:v=>v.id,countIn:'name',
          emptyText:'No vendors yet.',onRowOpen:openEditVendor,maxHeight:'60vh',columns:vendorGridColumns(false),
          actions:v=>React.createElement('div',{style:{display:'flex',gap:6}},vendorOwed(v.id)>0.5&&React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(76,175,125,0.15)',border:'1px solid rgba(76,175,125,0.45)',color:'var(--green)'},title:'One payment against the pending invoices of this vendor',onClick:()=>{setShowVendorList(false);setShowMultiPay(v.id);}},'💳 Pay'),React.createElement('button',{className:'btn btn-primary btn-sm',onClick:()=>openEditVendor(v)},'✏ Edit'),React.createElement('button',{className:'btn btn-sm',title:'Delete this vendor',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.35)',color:'var(--red)'},onClick:()=>deleteVendor(v.id)},'🗑 Delete')),
          footer:vendorTotalsFooter}),
        React.createElement('div',{style:{display:'flex',justifyContent:'flex-end',marginTop:12}},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowVendorList(false)},'Close')))),

    React.createElement(PayablesDueStrip,{salon}),
    React.createElement(BillBankMatchStrip,{salonId,onChanged:()=>setInvoices(loadVendorInvoices(salonId))}),
    // ── Tab bar ──
    React.createElement('div',{className:'tab-bar',style:{marginBottom:16}},
      [{id:'master',label:'📋 Master Vendor List'},{id:'invoices',label:'🧾 Invoices & Payments'},{id:'outstanding',label:'⏳ Outstanding & Ageing'},{id:'performa',label:'📝 Performa Invoice'},{id:'dashboard',label:'📊 Dashboard & Messages'},{id:'ledger',label:'📒 Vendor Ledger'}].map(t=>
        React.createElement('button',{key:t.id,className:`tab-btn ${tab===t.id?'active':''}`,onClick:()=>setTab(t.id)},t.label)
      )
    ),

    tab==='ledger'&&React.createElement(VendorLedgerPanel,{salon,invoices,vendors,period}),
    showMultiPay&&React.createElement(MultiPayModal,{invoices,vendors,selectedIds:showMultiPay===true?bulkSelectedIds:new Set(),initialVendorId:typeof showMultiPay==='string'&&showMultiPay!=='pick'?showMultiPay:(filterVendor||''),initial:typeof showMultiPay==='object'?showMultiPay:null,bankRows,onSave:saveMultiPay,onClose:()=>setShowMultiPay(false)}),

    // ══════════════════════════════════
    // TAB 1 — MASTER VENDOR LIST
    // ══════════════════════════════════
    tab==='master'&&React.createElement('div',{className:'card'},
      typeof VendorFillButton==='function'&&React.createElement('div',{style:{display:'flex',justifyContent:'flex-end',marginBottom:6}},React.createElement(VendorFillButton,{sid:salonId,vendors,setVendors})),
      React.createElement('div',{style:{fontSize:11,color:'var(--text3)',margin:'0 0 8px'}},'Type in the boxes under the headings to filter. Double-click a vendor to edit it. Click a cell — or drag across several — then Ctrl/Cmd+C to copy, just like Excel.'),
      React.createElement(FilterGrid,{rows:[...vendors].sort((a,b)=>String(a.name).localeCompare(String(b.name))),rowKey:v=>v.id,countIn:'name',
        emptyText:'No vendors yet. Click + Add Vendor to begin.',onRowOpen:openEditVendor,maxHeight:'68vh',
        columns:vendorGridColumns(true),
        actions:v=>React.createElement('div',{style:{display:'flex',gap:4}},
          React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>openEditVendor(v)},'Edit'),
          React.createElement('button',{'aria-label':'Delete',className:'btn btn-sm',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.3)',color:'var(--red)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11},onClick:()=>deleteVendor(v.id)},React.createElement(IconTrash,{size:14}))),
        footer:vendorTotalsFooter}),
      vendorBankModal()
    ),

    // ══════════════════════════════════
    // TAB 2 — INVOICES & PAYMENTS
    // ══════════════════════════════════
    tab==='invoices'&&React.createElement('div',null,
      // Controls → vpUnlinkedNudge: bank payments older than 7 days still not linked to a bank statement line.
      (()=>{if(nudgeHidden||!controlOn('vpUnlinkedNudge',salonId))return null;const cut=localIsoOf(new Date(Date.now()-7*864e5));let n=0,a=0;
        invoices.forEach(i=>{if(isPI(i)||isReducingNote(i))return;(i.payments||[]).forEach(p=>{if(!(Number(p.paidAmount)>0)||p.mode==='TDS'||p.mode==='Cash'||String(p.linkId||'').startsWith('bank-'))return;const d=toISO(p.paidDate);if(d&&d<cut){n++;a+=Number(p.paidAmount);}});});
        if(!n)return null;
        return React.createElement('div',{'data-inv-nudge':n,style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',background:'rgba(255,170,0,0.1)',border:'1px solid rgba(255,170,0,0.4)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:12,fontSize:12.5}},
          React.createElement('span',null,'🔔 ',React.createElement('b',null,n),' bank payment'+(n===1?'':'s')+' ('+rupee(Math.round(a))+') older than 7 days '+(n===1?'is':'are')+' not linked with the bank statement.'),
          React.createElement('button',{className:'btn btn-sm btn-primary',onClick:()=>{setDashBankQ('');setDashBankAll(false);setVendorBankFor('__all');}},'🔗 Link now'),
          React.createElement('button',{className:'btn btn-sm btn-ghost',style:{marginLeft:'auto'},onClick:()=>setNudgeHidden(true)},'Hide for now'));})(),
      // Filters
      React.createElement('div',{style:{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap'}},
        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:8,background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'6px 12px',flex:1,minWidth:180}},
          React.createElement('span',{style:{color:'var(--text3)'}},React.createElement(IconSearch,{size:13})),
          React.createElement('input',{style:{background:'none',border:'none',outline:'none',color:'var(--text)',fontFamily:'var(--font)',fontSize:13,flex:1},placeholder:'Search vendor or invoice no…',value:search,onChange:e=>setSearch(e.target.value)})
        ),
        React.createElement('select',{className:'form-control',style:{width:'auto'},value:filterVendor,onChange:e=>setFilterVendor(e.target.value)},
          React.createElement('option',{value:''},'All Vendors'),
          vendors.map(v=>React.createElement('option',{key:v.id,value:v.id},v.name))
        ),
        React.createElement('select',{className:'form-control',style:{width:'auto'},value:filterCat,onChange:e=>setFilterCat(e.target.value),title:'Show one ledger of invoices — the invoice’s own ledger, else its vendor’s'},
          React.createElement('option',{value:''},'All Ledgers'),
          invCats.map(c=>React.createElement('option',{key:c,value:c},c+' ('+invoices.filter(i=>invCatOf(i)===c&&inView(i)).length+')'))
        ),
        React.createElement('button',{className:'btn btn-ghost btn-sm','data-inv-bankall':'1',title:'Bills with payments not linked to the bank, and bills to pay from a bank debit'+(filterVendor?' — this vendor':''),onClick:()=>{setDashBankQ('');setDashBankAll(false);setVendorBankFor(filterVendor||'__all');}},'🔗 Link with Bank'),
        tab==='invoices'&&vendorBankModal(),
        (filterVendor||filterCat||search)&&React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>{setFilterVendor('');setFilterCat('');setSearch('');}},'✕ Clear')
      ),
      React.createElement('div',{style:{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',marginBottom:12}},
        React.createElement('span',{style:{fontSize:12,color:'var(--text3)',marginRight:4}},'Show:'),
        [['all','All invoices'],['month','Invoices of '+viewMonthLabel],['pending','Pending — all months'],['pendingMonth','Pending — '+viewMonthLabel]].map(([k,l])=>{
          const n=invoices.filter(inv=>k==='month'?inPeriod(inv):k==='pending'?isPendingInv(inv):k==='pendingMonth'?isPendingInv(inv)&&inPeriod(inv):true).length;
          return React.createElement('button',{key:k,className:'btn btn-sm '+(invView===k?'btn-primary':'btn-ghost'),onClick:()=>setInvView(k)},l+' ('+n+')');
        }),
        React.createElement('span',{style:{display:'inline-flex',gap:6,alignItems:'center',marginLeft:8,fontSize:12,color:'var(--text3)'}},'Period:',
          React.createElement('input',{type:'date',className:'form-control',style:{width:'auto',padding:'3px 6px',fontSize:12},value:vFrom,onChange:e=>setVFrom(e.target.value)}),'to',
          React.createElement('input',{type:'date',className:'form-control',style:{width:'auto',padding:'3px 6px',fontSize:12},value:vTo,onChange:e=>setVTo(e.target.value)}),
          React.createElement('button',{className:'btn btn-ghost btn-sm',title:'Back to the selected month',onClick:()=>{setVFrom(vIso(viewCal.year,viewCal.month,1));setVTo(vIso(viewCal.year,viewCal.month,new Date(viewCal.year,viewCal.month+1,0).getDate()));}},'↺')),
        invView!=='all'&&React.createElement('span',{style:{fontSize:12,color:'var(--text2)',marginLeft:6}},
          'Balance pending: ₹'+Math.round(filteredInv.filter(x=>!isPI(x)).reduce((t,x)=>t+Math.max(0,getBalance(x)),0)).toLocaleString('en-IN'))
      ),
      React.createElement('div',{className:'card'},
        React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:8}},'Click a cell — or drag across several — then Ctrl/Cmd+C to copy, just like Excel.'),
        typeof BulkBankMatch==='function'&&React.createElement(BulkBankMatch,{sid:salonId,invoices,setInvoices,needsApproval:inv=>invoiceNeedsApproval(inv,salonId),isLocked:d=>vendIsLocked(d),invoiceKeyFor,onBankChange:setBankRows}),
        typeof BulkAttach==='function'&&React.createElement('div',{style:{marginBottom:10}},React.createElement(BulkAttach,{sid:salonId,invoices,setInvoices})),
        // ── Bulk action toolbar — appears only once at least one row is selected. ──
        bulkSelectedIds.size>0&&React.createElement('div',{style:{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',padding:'10px 14px',background:'rgba(47,95,224,0.08)',border:'1px solid rgba(47,95,224,0.3)',borderRadius:'var(--r)',marginBottom:14}},
          React.createElement('span',{style:{fontSize:12.5,fontWeight:600,color:'var(--text)'}},bulkSelectedIds.size+' selected'),
          React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(76,175,125,0.15)',border:'1px solid rgba(76,175,125,0.4)',color:'var(--green)',padding:'5px 12px',borderRadius:'var(--r)',cursor:'pointer',fontSize:12,fontWeight:500},onClick:()=>bulkMarkPaidInFull()},'✓ Mark Paid in Full…'),
          React.createElement('button',{className:'btn btn-primary btn-sm',onClick:()=>setShowMultiPay(true),title:'One cheque / transfer paid against several invoices of the same vendor'},'💳 One payment for selected'),
          typeof accMarkSent==='function'&&React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(74,158,255,0.12)',border:'1px solid rgba(74,158,255,0.4)',color:'var(--blue)',padding:'5px 12px',borderRadius:'var(--r)',cursor:'pointer',fontSize:12,fontWeight:600},onClick:bulkMarkTallySent,title:'Record that these invoices are already in '+accSoftOf(salonId)+' — they will never be sent again'},'📤 Mark as sent to '+accSoftOf(salonId)),
          typeof accMarkSent==='function'&&invoices.some(inv=>bulkSelectedIds.has(inv.id)&&accSentInfo(salonId,'inv',inv.id))&&React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:bulkUnmarkTallySent,title:'Only if they were deleted from '+accSoftOf(salonId)+' — needs a reason'},'↩ Unmark sent'),
          React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.3)',color:'var(--red)',padding:'5px 12px',borderRadius:'var(--r)',cursor:'pointer',fontSize:12,fontWeight:500},onClick:()=>setShowBulkDeleteConfirm(true)},'🗑 Delete Selected'),
          React.createElement('button',{className:'btn btn-ghost btn-sm',style:{marginLeft:'auto'},onClick:()=>setBulkSelectedIds(new Set())},'Clear selection')
        ),
        React.createElement('div',{className:'table-wrap fgrid-wrap',ref:invWrapRef,style:{maxHeight:'72vh'}},
          React.createElement('table',invPhone?{className:'fgrid fgrid-inv'}:{className:'fgrid fgrid-inv','data-no-mcards':''},
            React.createElement('thead',null,React.createElement('tr',null,
              React.createElement('th',{key:'bulk-check',style:{width:32}},
                invFilters.filteredRows.length>0&&React.createElement('input',{type:'checkbox',
                  checked:invFilters.filteredRows.every(inv=>bulkSelectedIds.has(inv.id)),
                  onChange:e=>setBulkSelectedIds(e.target.checked?new Set(invFilters.filteredRows.map(r=>r.id)):new Set())})),
              invFilters.TH(INV_FILTER_COLS[0]),invFilters.TH(INV_FILTER_COLS[1]),invFilters.TH(INV_FILTER_COLS[2]),invFilters.TH(INV_FILTER_COLS[6]),
              React.createElement('th',{key:'desc','data-label':'Description'},'Description',React.createElement('span',{className:'fgrid-count'},' '+invFilters.filteredRows.length+' Record(s)')),
              invFilters.TH(INV_FILTER_COLS[3]),invFilters.TH(INV_FILTER_COLS[4]),invFilters.TH(INV_FILTER_COLS[5]),invFilters.TH(INV_FILTER_COLS[7]),
              React.createElement('th',{key:'paid'},'Total Paid'),React.createElement('th',{key:'bal'},'Balance'),React.createElement('th',{key:'attach'},'Attach'),React.createElement('th',{key:'markpaid'},'Mark as Paid'),React.createElement('th',{key:'banklink'},'Link with Bank'),React.createElement('th',{key:'status'},'Status'),React.createElement('th',{key:'actions'},invBoxOn.length?React.createElement('button',{type:'button',className:'fgrid-clear',onClick:()=>setInvBox({})},'Clear boxes'):'Actions')
            ),
            React.createElement('tr',{className:'fgrid-filters','data-filter-row':''},[null,'invoiceNo','docNature','vendor','cat','desc','invoiceDate','dueDate','amount','pnl','paid','balance',null,'markpaid','banklink','status',null].map((k,ci)=>
              React.createElement('th',{key:k||'x'+ci},k&&React.createElement('input',{type:'search',value:invBox[k]||'','aria-label':'Filter '+k,onChange:e=>{const v=e.target.value;setInvBox(p=>({...p,[k]:v}));}}))))),
            invFilters.filteredRows.length===0
              ?React.createElement('tbody',null,React.createElement('tr',null,React.createElement('td',{colSpan:17,style:{padding:0}},(()=>{
                const on=[filterVendor&&'vendor: '+getVendorName(filterVendor),filterCat&&'ledger: '+filterCat,search&&'search: “'+search+'”',invView!=='all'&&'showing: '+({month:'invoices of '+viewMonthLabel,pending:'pending — all months',pendingMonth:'pending — '+viewMonthLabel}[invView]||invView),invFilters.hasActiveFilters&&'column filters'].filter(Boolean);
                return typeof PresEmpty==='function'?React.createElement(PresEmpty,{icon:'🧾',title:on.length?'No invoices match these filters':'No invoices yet',text:on.length?'Filters on — '+on.join(' · '):'Add the first invoice with “+ Add Invoice”.',
                  actionLabel:on.length?'Clear all filters':null,onAction:()=>{setFilterVendor('');setFilterCat('');setSearch('');setInvView('all');if(invFilters.clearAll)invFilters.clearAll();}}):'No invoices found.';})())))
              :React.createElement('tbody',null,invFilters.filteredRows.map((inv,i)=>{
                const paid=getPaid(inv);
                const balance=getBalance(inv);
                const overdue=isOverdue(inv);
                const cleared=balance<=0;
                const openPI=isPIOpen(inv);
                const pi=isPI(inv);
                const settledTaxInv=pi&&!openPI&&!inv.piClosed?linkingTaxInvoiceFor(inv):null;
                const sourcePI=!pi?linkedPIFor(inv):null;
                const sel=(c)=>invCellRange.isSelected(i,c)?'rgba(47,95,224,0.12)':undefined;
                return React.createElement('tr',{key:inv.id,title:'Double-click to edit',style:{cursor:'default',...(openPI?{background:'rgba(255,107,107,0.08)',borderLeft:'3px solid var(--red)'}:{})},
                  onDoubleClick:e=>{if(e.target.closest('button,a,input,select,label,textarea'))return;try{window.getSelection().removeAllRanges();}catch(_){}editInvoice(inv.id);}},
                  React.createElement('td',null,React.createElement('input',{type:'checkbox',checked:bulkSelectedIds.has(inv.id),onChange:()=>toggleBulkSelect(inv.id)})),
                  React.createElement('td',{'data-xr':i,'data-xc':0,style:{background:sel(0)}},
                    React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,color:openPI?'var(--red)':'var(--accent)'}},inv.invoiceNo),
                    sourcePI&&React.createElement('div',{style:{fontSize:10,color:'var(--text3)',marginTop:2}},'↩ Against PI '+sourcePI.invoiceNo)
                  ),
                  React.createElement('td',{'data-xr':i,'data-xc':1,style:{background:sel(1)}},
                    pi
                      ?React.createElement('span',{className:'badge '+(openPI?'badge-red':'badge-green')},openPI?'PI · Pending':'PI · Settled')
                      :React.createElement('span',{style:{fontSize:11,color:'var(--text3)'}},inv.docNature||'Tax Invoice')
                  ),
                  React.createElement('td',{'data-xr':i,'data-xc':2,style:{background:sel(2)}},
                    React.createElement('div',{style:{fontWeight:500,color:'var(--text)',whiteSpace:'nowrap',fontSize:12}},getVendorName(inv.vendorId)),
                    React.createElement('div',{style:{fontSize:10,color:'var(--text3)'}},inv.vendorId)
                  ),
                  React.createElement('td',{'data-xr':i,'data-xc':3,style:{background:sel(3)}},(invCategoryOf(inv)||invGroupOf(inv))?React.createElement('div',null,
                    React.createElement('div',{style:{fontSize:12,fontWeight:500,whiteSpace:'nowrap'}},invCategoryOf(inv)||'—'),
                    invGroupOf(inv)&&React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:2,whiteSpace:'nowrap'},title:inv.ledgerGroup?'Ledger group saved on this invoice':'Group of its ledger — saved when the invoice is next saved'},invGroupOf(inv)),
                    typeof AccTallyLedgerLine==='function'&&invCategoryOf(inv)?React.createElement(AccTallyLedgerLine,{sid:salonId,cat:invCategoryOf(inv),own:inv.tallyLedger}):null)
                    :React.createElement('span',{style:{color:'var(--red)',fontSize:11.5}},'No ledger')),
                  React.createElement('td',{'data-xr':i,'data-xc':4,style:{background:sel(4)}},React.createElement('span',{style:{fontSize:12,color:'var(--text2)'}},inv.desc||'—')),
                  React.createElement('td',{'data-xr':i,'data-xc':5,style:{background:sel(5)}},React.createElement('span',{style:{fontSize:12}},inv.invoiceDate||'—')),
                  React.createElement('td',{'data-xr':i,'data-xc':6,style:{background:sel(6)}},React.createElement('span',{style:{fontSize:12,color:overdue&&!cleared?'var(--red)':cleared?'var(--text3)':'var(--text)'}},pi?'—':(inv.dueDate||'—'))),
                  React.createElement('td',{'data-xr':i,'data-xc':7,style:{background:sel(7)}},React.createElement('span',{style:{fontWeight:600,color:'var(--text)'}},rupee(Number(inv.amount)))),
                  // P&L mark — in the P&L (line + month), counted differently (fixed asset, recurring estimate), or not, with why
                  React.createElement('td',{'data-xr':i,'data-xc':8,style:{background:sel(8)}},(()=>{const s=invPnlStatus(inv);if(!s)return '—';const k=PNL_MARK[s.kind]||PNL_MARK.pi;
                    return React.createElement('div',{title:s.where},React.createElement('span',{style:{display:'inline-block',padding:'2px 8px',borderRadius:10,fontSize:11.5,fontWeight:600,whiteSpace:'nowrap',color:k.c,background:k.bg}},s.short),
                      React.createElement('div',{style:{fontSize:10.5,color:s.ok?'var(--text3)':'var(--red)',marginTop:3,maxWidth:230,whiteSpace:'normal',lineHeight:1.35}},s.where.replace(/^⚠ Not in the P&L — /,'')));})()),
                  // Paid amount with dates — not applicable to a PI, since payment happens on the Tax Invoice booked against it
                  React.createElement('td',null,
                    pi?React.createElement('span',{style:{color:'var(--text3)',fontSize:12}},'N/A — see linked Tax Invoice')
                    :paid>0
                      ?React.createElement('div',null,
                        React.createElement('div',{style:{fontWeight:600,color:'var(--green)',fontSize:12}},rupee(paid)),
                        inv.payments.map((p)=>React.createElement('div',{key:p.id,style:{fontSize:10,color:'var(--text3)',lineHeight:1.4}},
                          p.paidDate+' · '+p.mode+(p.ref?' · '+p.ref:'')
                        ))
                      )
                      :React.createElement('span',{style:{color:'var(--text3)',fontSize:12}},'—')
                  ),
                  // Balance — for a PI this shows what it graduated into, not a payable amount
                  React.createElement('td',null,
                    pi
                      ?(settledTaxInv
                        ?React.createElement('span',{style:{fontSize:11.5,color:'var(--green)'}},'→ Replaced by '+settledTaxInv.invoiceNo)
                        :React.createElement('span',{style:{fontSize:11.5,color:'var(--text3)'}},'Awaiting Tax Invoice'))
                      :React.createElement('span',{style:{fontWeight:700,fontSize:13,color:cleared?'var(--green)':overdue?'var(--red)':'var(--orange)'}},
                        cleared?'✓ Cleared':rupee(balance)
                      )
                  ),
                  // Attachment
                  React.createElement('td',null,
                    inv.attachment
                      ?React.createElement('span',{style:{fontSize:11,color:'var(--green)',cursor:typeof inv.attachment!=='string'&&inv.attachment.dataUrl?'pointer':undefined},title:typeof inv.attachment!=='string'&&inv.attachment.dataUrl?'Click to download':'Saved by an older version — remove and re-attach to enable download',onClick:()=>{if(typeof inv.attachment!=='string'&&inv.attachment.dataUrl)downloadAttachment(inv.attachment,'attachment');else toastError('This attachment was saved by an older version and has nothing to download — remove and re-attach it.');}},'📎 '+(typeof inv.attachment==='string'?inv.attachment:inv.attachment.name))
                      :React.createElement('label',{style:{fontSize:11,color:'var(--text3)',cursor:'pointer',display:'flex',alignItems:'center',gap:3}},
                        React.createElement('input',{type:'file',style:{display:'none'},onChange:e=>{
                          const f=e.target.files[0];
                          if(f)readFileAsAttachment(f,
                            rec=>{setInvoices(prev=>prev.map(inv2=>inv2.id===inv.id?{...inv2,attachment:rec}:inv2));toastSuccess('Attachment added');},
                            err=>toastError(err==='size'?'That file is too large (max 4MB).':"Couldn't read that file — please try again.")
                          );
                          e.target.value='';
                        }}),
                        '📎 Attach'
                      )
                  ),
                  // Mark as Paid: date + mode of payment (no bank line) · Link with Bank: pick the bank debit
                  (()=>{const P=(inv.payments||[]).filter(p=>Number(p.paidAmount)>0&&p.mode!=='TDS');const last=P[P.length-1];const can=!pi&&!cleared&&!isReducingNote(inv);const appr=can&&invoiceNeedsApproval(inv,salonId);
                    const bankP=P.filter(p=>String(p.linkId||'').startsWith('bank-'));
                    return[React.createElement('td',{key:'mp'},
                      can&&!appr?React.createElement('button',{className:'btn btn-sm','data-inv-markpaid':inv.id,title:'Record this payment with its date and mode (Cash, UPI, NEFT, Cheque…)',style:{background:'rgba(76,175,125,0.12)',border:'1px solid rgba(76,175,125,0.4)',color:'var(--green)',padding:'4px 9px',whiteSpace:'nowrap'},onClick:()=>openPayFor(inv,'paid')},'✓ Mark as Paid')
                      :last?React.createElement('div',{style:{fontSize:11.5,color:'var(--text2)',whiteSpace:'nowrap'}},'✓ '+(last.paidDate?String(toISO(last.paidDate)||last.paidDate).split('-').reverse().join('/'):'')+' · '+(last.mode||'—'))
                      :React.createElement('span',{style:{color:'var(--text3)'}},appr?'Needs approval':'—')),
                    React.createElement('td',{key:'bl'},(()=>{const unP=P.filter(p=>!String(p.linkId||'').startsWith('bank-')&&p.mode!=='Cash');const linkUn=!pi&&!isReducingNote(inv)&&!appr&&unP.length;
                      if(!bankP.length&&!(can&&!appr)&&!linkUn)return React.createElement('span',{style:{fontSize:11.5,color:'var(--text3)'}},'—');
                      return React.createElement('div',{style:{display:'flex',flexDirection:'column',gap:4,alignItems:'flex-start'}},
                        bankP.length?React.createElement('span',{style:{fontSize:11.5,color:'var(--green)',whiteSpace:'nowrap'},title:bankP.length+' payment(s) linked to the bank statement'},'🔗 Linked'+(bankP.length>1?' ('+bankP.length+')':'')):null,
                        can&&!appr?React.createElement('button',{className:'btn btn-sm btn-ghost','data-inv-banklink':inv.id,title:'Pay the balance '+rupee(getBalance(inv))+' from a bank debit not mapped yet',style:{padding:'4px 9px',whiteSpace:'nowrap'},onClick:()=>openPayFor(inv,'bank')},bankP.length||P.length?'🔗 Link balance':'🔗 Link with Bank'):null,
                        linkUn?React.createElement('button',{className:'btn btn-sm btn-ghost','data-inv-banklinkpaid':inv.id,title:unP.length+' payment(s) entered without the bank line — pick the bank debit',style:{padding:'3px 8px',fontSize:11,whiteSpace:'nowrap'},onClick:()=>setBankLinkFor(inv.id)},cleared&&!bankP.length?'🔗 Not linked — link':'Link paid '+rupee(unP.reduce((t,p)=>t+Number(p.paidAmount),0))):null,
                        can&&!appr?advBtn(inv,'data-inv-advadj'):null,
                        bankLinkFor===inv.id?React.createElement(VpBankLinkModal,{sid:salonId,inv,vendor:vendors.find(x=>x.id===inv.vendorId),payments:unP,bankRows,invoices,onClose:()=>setBankLinkFor(null),onLink:(pid,row)=>linkPaidToBank(inv,pid,row)}):null);})())];})(),
                  // Status badge
                  React.createElement('td',null,
                    pi
                      ?React.createElement('span',{className:'badge '+(openPI?'badge-red':'badge-green')},openPI?'Pending Tax Invoice':'Settled')
                      :isReducingNote(inv)?React.createElement('span',{className:'badge badge-purple',title:'Reduces what is owed to this vendor'},inv.docNature)
                      :React.createElement('span',{className:`badge ${cleared?'badge-green':overdue?'badge-red':'badge-amber'}`},
                        cleared?'Cleared':overdue?'Overdue':'Pending'
                      ),
                    !pi&&typeof AccSentBadge==='function'&&React.createElement(AccSentBadge,{sid:salonId,kind:'inv',id:inv.id,sig:tallyInvSig(inv)})
                  ),
                  // Actions
                  React.createElement('td',null,
                    React.createElement('div',{style:{display:'flex',gap:4}},
                      !pi&&!cleared&&(invoiceNeedsApproval(inv,salonId)?approvalCell(inv):React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(76,175,125,0.15)',border:'1px solid rgba(76,175,125,0.4)',color:'var(--green)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11,fontWeight:500},onClick:()=>openPayFor(inv,'pay')},'Pay')),
                      // View / Edit / Delete in one ⋯ menu — the row keeps only its main action (Pay)
                      React.createElement(MenuButton,{label:'⋯',fixed:true,title:'View, edit or delete this invoice',className:'btn btn-ghost btn-sm',style:{padding:'2px 10px',fontSize:16,lineHeight:1},items:[
                        {label:'👁 View',onClick:()=>{setViewInv({inv,id:inv.id});setShowViewModal(true);}},
                        {label:'✎ Edit',onClick:()=>editInvoice(inv.id)},
                        typeof BillHistoryButton==='function'&&{label:'🕘 History',onClick:()=>setHistInv(inv)},
                        !pi&&!cleared&&!invoiceNeedsApproval(inv,salonId)&&{label:'✓ Mark as paid (with date)',onClick:()=>openPayFor(inv,'paid')},
                        !pi&&!cleared&&!invoiceNeedsApproval(inv,salonId)&&{label:'🔗 Map with bank statement',onClick:()=>openPayFor(inv,'bank')},
                        {label:'🗑 Delete',style:{color:'var(--red)'},onClick:()=>deleteInvoice(inv.id)}]})
                    )
                  )
                );
              }))
          )
        ),
        invFilters.Portal(),
        invCellRange.Toolbar()
      )
    ),

    // ══════════════════════════════════
    // TAB 3 — OUTSTANDING INVOICES (payment not yet made, in full)
    // ══════════════════════════════════

    tab==='outstanding'&&(()=>{
      const outstandingInv=outstandingInvBase;
      const shown=outFilters.filteredRows;const narrowed=shown.length!==outstandingInv.length;
      const shownV=new Set(shown.map(i=>String(i.vendorId)));const notes=outNotes.filter(n=>!narrowed||shownV.has(String(n.vendorId)));
      const notesAmt=-notes.reduce((s,inv)=>s+getBalance(inv),0);
      const totalOut=shown.reduce((s,inv)=>s+getBalance(inv),0)-notesAmt;
      const totalOver=shown.filter(isOverdue).reduce((s,inv)=>s+getBalance(inv),0);
      const r2=n=>Math.round((Number(n)||0)*100)/100;const esc=x=>String(x==null?'':x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
      const dmyOf=iso=>iso?iso.split('-').reverse().join('/'):'';
      const ageOf=inv=>outDaysFrom(toISO(inv.invoiceDate));const odOf=inv=>{const d=outDaysFrom(outDueIso(inv));return d!=null&&d>0?d:0;};
      return React.createElement('div',null,
        React.createElement('div',{className:'grid3',style:{marginBottom:14}},
          React.createElement('div',{className:'metric-card amber'},React.createElement('div',{className:'metric-label'},'Outstanding Invoices'+(narrowed?' (shown)':'')),React.createElement('div',{className:'metric-value'},shown.length)),
          React.createElement('div',{className:'metric-card amber'},React.createElement('div',{className:'metric-label'},'Total Outstanding'+(narrowed?' (shown)':''),notesAmt>0.5?React.createElement('span',{style:{display:'block',fontSize:10.5,fontWeight:400},title:'Credit / Debit Notes not yet set off against a bill'},'after notes of '+rupee(r2(notesAmt))):null),React.createElement('div',{className:'metric-value'},rupee(r2(totalOut)))),
          React.createElement('div',{className:'metric-card red'},React.createElement('div',{className:'metric-label'},'Overdue Amount'+(narrowed?' (shown)':'')),React.createElement('div',{className:'metric-value'},rupee(r2(totalOver))))
        ),
        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:8,marginBottom:14,flexWrap:'wrap'}},
          React.createElement('div',{style:{display:'flex',alignItems:'center',gap:8,background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'6px 12px',maxWidth:360,flex:1}},
            React.createElement('span',{style:{color:'var(--text3)'}},React.createElement(IconSearch,{size:13})),
            React.createElement('input',{style:{background:'none',border:'none',outline:'none',color:'var(--text)',fontFamily:'var(--font)',fontSize:13,flex:1},placeholder:'Search vendor or invoice no…',value:outstandingSearch,onChange:e=>setOutstandingSearch(e.target.value)})
          ),
          React.createElement(ShareReportButton,{
            title:'Outstanding Invoices',
            subtitle:'Vendor Sheet',
            getBodyHtml:()=>'<table><thead><tr><th>Invoice No</th><th>Vendor</th><th>Invoice Date</th><th>Due Date</th><th class="num">Age (days)</th><th class="num">Days overdue</th><th class="num">Amount</th><th class="num">Balance</th></tr></thead><tbody>'
              +shown.map(inv=>'<tr><td>'+esc(inv.invoiceNo)+'</td><td>'+esc(getVendorName(inv.vendorId))+'</td><td>'+esc(dmyOf(toISO(inv.invoiceDate))||'—')+'</td><td>'+esc(dmyOf(outDueIso(inv))||'—')+'</td><td class="num">'+(ageOf(inv)??'')+'</td><td class="num">'+(odOf(inv)||'')+'</td><td class="num">₹'+r2(inv.amount).toLocaleString('en-IN')+'</td><td class="num">₹'+r2(getBalance(inv)).toLocaleString('en-IN')+'</td></tr>').join('')
              +(notesAmt>0.5?'<tr><td colspan="7">Less Credit / Debit Notes not yet set off</td><td class="num">−₹'+r2(notesAmt).toLocaleString('en-IN')+'</td></tr>':'')
              +'<tr><td colspan="7"><b>Total outstanding</b></td><td class="num"><b>₹'+r2(totalOut).toLocaleString('en-IN')+'</b></td></tr></tbody></table>',
            getSheetRows:()=>[['Invoice No','Vendor','Invoice Date','Due Date','Age (days)','Days overdue','Amount','Balance'],
              ...shown.map(inv=>[inv.invoiceNo,getVendorName(inv.vendorId),dmyOf(toISO(inv.invoiceDate)),dmyOf(outDueIso(inv)),ageOf(inv)??'',odOf(inv)||'',r2(inv.amount),r2(getBalance(inv))]),
              ...(notesAmt>0.5?[['Less Credit / Debit Notes not yet set off','','','','','','',-r2(notesAmt)]]:[]),['Total outstanding','','','','','','',r2(totalOut)]]
          })
        ),
        React.createElement('div',{className:'card'},
          React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:8}},'Click a cell — or drag across several — then Ctrl/Cmd+C to copy, just like Excel.'),
          React.createElement('div',{className:'table-wrap',ref:outWrapRef},
            React.createElement('table',null,
              React.createElement('thead',null,React.createElement('tr',null,
                outFilters.TH(OUT_FILTER_COLS[0]),
                React.createElement('th',{key:'docNature'},'Doc Nature'),
                outFilters.TH(OUT_FILTER_COLS[1]),outFilters.TH(OUT_FILTER_COLS[2]),outFilters.TH(OUT_FILTER_COLS[3]),outFilters.TH(OUT_FILTER_COLS[4]),
                React.createElement('th',{key:'age',title:'Days since the invoice date'},'Age'),
                React.createElement('th',{key:'paid'},'Paid'),React.createElement('th',{key:'bal'},'Balance'),React.createElement('th',{key:'banklink'},'Link with Bank'),React.createElement('th',{key:'status'},'Status'),React.createElement('th',{key:'actions'},'Actions')
              )),
              shown.length===0
                ?React.createElement('tbody',null,React.createElement('tr',null,React.createElement('td',{colSpan:12,style:{textAlign:'center',padding:32,color:'var(--text3)'}},outstandingInv.length===0?'Nothing outstanding — every invoice is fully paid. 🎉':'No outstanding invoices match your search.')))
                :React.createElement('tbody',null,shown.map((inv,i)=>{
                  const paid=getPaid(inv);
                  const balance=getBalance(inv);
                  const overdue=isOverdue(inv);
                  const sel=(c)=>outCellRange.isSelected(i,c)?'rgba(47,95,224,0.12)':undefined;
                  return React.createElement('tr',{key:inv.id||i,style:overdue?{background:'rgba(255,107,107,0.06)'}:undefined},
                    React.createElement('td',{'data-xr':i,'data-xc':0,style:{background:sel(0)}},React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,color:'var(--accent)'}},inv.invoiceNo)),
                    React.createElement('td',null,React.createElement('span',{style:{fontSize:11,color:'var(--text3)'}},inv.docNature||'Tax Invoice')),
                    React.createElement('td',{'data-xr':i,'data-xc':1,style:{background:sel(1)}},React.createElement('div',{style:{fontWeight:500,color:'var(--text)',fontSize:12}},getVendorName(inv.vendorId))),
                    React.createElement('td',{'data-xr':i,'data-xc':2,style:{background:sel(2)}},React.createElement('span',{style:{fontSize:12}},inv.invoiceDate||'—')),
                    React.createElement('td',{'data-xr':i,'data-xc':3,style:{background:sel(3)}},(()=>{const d=outDueIso(inv);const od=odOf(inv);return React.createElement('span',{style:{fontSize:12,color:overdue?'var(--red)':'var(--text)'},title:!toISO(inv.dueDate)&&d?'No due date on the bill — invoice date + the vendor’s payment terms':undefined},d?dmyOf(d)+(toISO(inv.dueDate)?'':' *'):'—',od?React.createElement('span',{style:{display:'block',fontSize:10.5}},od+' day'+(od===1?'':'s')+' overdue'):null);})()),
                    React.createElement('td',{'data-xr':i,'data-xc':4,style:{background:sel(4)}},React.createElement('span',{style:{fontWeight:600,color:'var(--text)'}},rupee(Number(inv.amount)))),
                    React.createElement('td',{style:{fontSize:12,whiteSpace:'nowrap'}},(()=>{const a=ageOf(inv);return a==null?'—':a+' d';})()),
                    React.createElement('td',null,paid>0?React.createElement('span',{style:{color:'var(--green)',fontWeight:600}},rupee(paid)):React.createElement('span',{style:{color:'var(--text3)'}},'—')),
                    React.createElement('td',null,React.createElement('span',{style:{fontWeight:700,color:overdue?'var(--red)':'var(--orange)'}},rupee(Math.round(balance*100)/100))),
                    // Link with Bank: pay the balance from a bank debit not mapped yet; a payment already entered without its bank line can be linked too.
                    (()=>{const P=(inv.payments||[]).filter(p=>Number(p.paidAmount)>0&&p.mode!=='TDS');const lk=P.filter(p=>String(p.linkId||'').startsWith('bank-'));const un=P.filter(p=>!String(p.linkId||'').startsWith('bank-')&&p.mode!=='Cash');
                      const can=!isPI(inv)&&!invoiceNeedsApproval(inv,salonId);
                      return React.createElement('td',null,React.createElement('div',{style:{display:'flex',flexDirection:'column',gap:4,alignItems:'flex-start'}},
                        lk.length?React.createElement('span',{style:{fontSize:11.5,color:'var(--green)',whiteSpace:'nowrap'}},'🔗 Linked'+(lk.length>1?' ('+lk.length+')':'')):null,
                        can?React.createElement('button',{className:'btn btn-sm btn-ghost','data-out-banklink':inv.id,title:'Pay the balance from a bank debit that is not mapped yet',style:{padding:'4px 9px',whiteSpace:'nowrap'},onClick:()=>openPayFor(inv,'bank')},'🔗 Link with Bank'):null,
                        can&&un.length?React.createElement('button',{className:'btn btn-sm btn-ghost','data-out-banklinkpaid':inv.id,title:un.length+' payment(s) entered without the bank line — pick the bank debit',style:{padding:'2px 8px',fontSize:11,whiteSpace:'nowrap'},onClick:()=>setBankLinkFor('out:'+inv.id)},'Link paid ₹'+Math.round(un.reduce((t,p)=>t+Number(p.paidAmount),0)).toLocaleString('en-IN')):null,
                        can?advBtn(inv,'data-out-advadj'):null,
                        bankLinkFor==='out:'+inv.id?React.createElement(VpBankLinkModal,{sid:salonId,inv,vendor:vendors.find(x=>x.id===inv.vendorId),payments:un,bankRows,invoices,onClose:()=>setBankLinkFor(null),onLink:(pid,row)=>linkPaidToBank(inv,pid,row)}):null,
                        !can&&!lk.length?React.createElement('span',{style:{color:'var(--text3)'}},'—'):null));})(),
                    React.createElement('td',null,React.createElement('span',{className:'badge '+(overdue?'badge-red':'badge-amber')},overdue?'Overdue':'Pending')),
                    React.createElement('td',null,React.createElement('div',{style:{display:'flex',gap:4}},
                      (invoiceNeedsApproval(inv,salonId)?approvalCell(inv):React.createElement('button',{className:'btn btn-sm',style:{background:'rgba(76,175,125,0.15)',border:'1px solid rgba(76,175,125,0.4)',color:'var(--green)',padding:'4px 8px',borderRadius:'var(--r)',cursor:'pointer',fontSize:11,fontWeight:500},onClick:()=>openPayFor(inv,'pay')},'Pay')),
                      React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>editInvoice(inv.id)},'Edit')
                    ))
                  );
                }))
            )
          ),
          outFilters.Portal(),
          outCellRange.Toolbar()
        )
      );
    })(),

    // ══════════════════════════════════
    // TAB 4 — PERFORMA INVOICE
    // ══════════════════════════════════
    tab==='outstanding'&&React.createElement('div',{style:{marginTop:18}},React.createElement(PayablesAgeingPanel,{salon,invoices,vendors})),
    tab==='performa'&&(()=>{
      const piInv=piInvBase;
      const shown=piFilters.filteredRows;
      const narrowed=shown.length!==piInv.length;const sfx=narrowed?' (shown)':'';
      const pending=shown.filter(isPIOpen);
      const settled=shown.filter(inv=>!isPIOpen(inv)&&!inv.piClosed);const closedN=shown.filter(inv=>inv.piClosed).length;
      const findLinkingTaxInvoice=linkingTaxInvoiceFor;
      const pendLeft=pi=>Math.max(0,(Number(pi.amount)||0)-piBilledOf(pi));
      const advOfPI=pi=>bankRows.filter(r=>r&&r.vendorAdvance&&r.vendorAdvance.pi===piKey(pi));
      const pendingAmt=pending.reduce((t,pi)=>t+pendLeft(pi),0);const advAmtAll=pending.reduce((t,pi)=>t+advOfPI(pi).reduce((a,r)=>a+vendorAdvanceLeft(r),0),0);
      const piDmy=d=>{const i=toISO(d);return i?i.split('-').reverse().join('/'):(d||'');};
      const daysPending=pi=>{if(!isPIOpen(pi))return null;const i=toISO(pi.invoiceDate);if(!i)return null;return Math.max(0,Math.floor((new Date(localTodayIso()+'T00:00:00')-new Date(i+'T00:00:00'))/864e5));};
      const esc=x=>String(x==null?'':x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
      const billsTxt=pi=>linkedTaxInvoicesFor(pi).map(x=>x.invoiceNo+' ('+rupee(Number(x.amount))+')').join(', ');
      return React.createElement('div',null,
        React.createElement('div',{className:'grid3',style:{marginBottom:14}},
          React.createElement('div',{className:'metric-card blue'},React.createElement('div',{className:'metric-label'},'Performa Invoices'+sfx),React.createElement('div',{className:'metric-value'},shown.length),closedN?React.createElement('div',{style:{fontSize:11,color:'var(--text3)'}},closedN+' closed'):null),
          React.createElement('div',{className:'metric-card red'},React.createElement('div',{className:'metric-label'},'Pending Tax Invoice'+sfx),React.createElement('div',{className:'metric-value'},pending.length+' · '+rupee(Math.round(pendingAmt))),
            advAmtAll>0.5?React.createElement('div',{style:{fontSize:11,color:'#b45309'}},rupee(Math.round(advAmtAll))+' paid in advance against them'):null),
          React.createElement('div',{className:'metric-card green'},React.createElement('div',{className:'metric-label'},'Settled'+sfx),React.createElement('div',{className:'metric-value'},settled.length))
        ),
        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:8,background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'6px 12px',marginBottom:14,maxWidth:360}},
          React.createElement('span',{style:{color:'var(--text3)'}},React.createElement(IconSearch,{size:13})),
          React.createElement('input',{style:{background:'none',border:'none',outline:'none',color:'var(--text)',fontFamily:'var(--font)',fontSize:13,flex:1},placeholder:'Search vendor or PI no…',value:performaSearch,onChange:e=>setPerformaSearch(e.target.value)})
        ),
        React.createElement('div',{style:{marginTop:-6,marginBottom:12}},React.createElement(ShareReportButton,{title:'Performa Invoices',subtitle:'Vendor Sheet',
          getBodyHtml:()=>'<table><thead><tr><th>PI No</th><th>Vendor</th><th>PI Date</th><th class="num">PI Total</th><th>Status</th><th class="num">Days pending</th><th>Bills against it</th><th class="num">Still to bill</th><th class="num">Advance left</th></tr></thead><tbody>'
            +shown.map(pi=>'<tr><td>'+esc(pi.invoiceNo)+'</td><td>'+esc(getVendorName(pi.vendorId))+'</td><td>'+esc(piDmy(pi.invoiceDate))+'</td><td class="num">'+esc(rupee(Number(pi.amount)))+'</td><td>'+esc(piStatusOf(pi))+'</td><td class="num">'+(daysPending(pi)??'')+'</td><td>'+esc(billsTxt(pi))+'</td><td class="num">'+(isPIOpen(pi)?esc(rupee(Math.round(pendLeft(pi)))):'')+'</td><td class="num">'+esc(rupee(Math.round(advOfPI(pi).reduce((a,r)=>a+vendorAdvanceLeft(r),0))))+'</td></tr>').join('')+'</tbody></table>',
          getSheetRows:()=>[['PI No','Vendor','PI Date','PI Total','Status','Days pending','Bills against it','Still to bill','Advance left','Closed reason'],
            ...shown.map(pi=>[pi.invoiceNo,getVendorName(pi.vendorId),piDmy(pi.invoiceDate),Math.round((Number(pi.amount)||0)*100)/100,piStatusOf(pi),daysPending(pi)??'',billsTxt(pi),isPIOpen(pi)?Math.round(pendLeft(pi)*100)/100:'',Math.round(advOfPI(pi).reduce((a,r)=>a+vendorAdvanceLeft(r),0)*100)/100,pi.piClosed?pi.piClosed.reason||'':''])]})),
        React.createElement('div',{className:'card'},
          React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:8}},'Click a cell — or drag across several — then Ctrl/Cmd+C to copy, just like Excel.'),
          React.createElement('div',{className:'table-wrap',ref:piWrapRef},
            React.createElement('table',null,
              React.createElement('thead',null,React.createElement('tr',null,
                piFilters.TH(PI_FILTER_COLS[0]),piFilters.TH(PI_FILTER_COLS[1]),piFilters.TH(PI_FILTER_COLS[2]),piFilters.TH(PI_FILTER_COLS[3]),piFilters.TH(PI_FILTER_COLS[4]),React.createElement('th',{key:'days',title:'Days since the PI date, while it waits for its Tax Invoice'},'Days pending'),
                React.createElement('th',{key:'linked'},'Linked Tax Invoice'),React.createElement('th',{key:'banklink'},'Link with Bank'),React.createElement('th',{key:'actions'},'Actions')
              )),
              shown.length===0
                ?React.createElement('tbody',null,React.createElement('tr',null,React.createElement('td',{colSpan:9,style:{textAlign:'center',padding:32,color:'var(--text3)'}},piInv.length===0?'No Performa Invoices recorded yet.':'No Performa Invoices match your search.')))
                :React.createElement('tbody',null,shown.map((inv,i)=>{
                  const open=isPIOpen(inv);
                  const taxInv=findLinkingTaxInvoice(inv);
                  const sel=(c)=>piCellRange.isSelected(i,c)?'rgba(47,95,224,0.12)':undefined;
                  return React.createElement('tr',{key:inv.id||i,style:open?{background:'rgba(255,107,107,0.06)'}:undefined},
                    React.createElement('td',{'data-xr':i,'data-xc':0,style:{background:sel(0)}},React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,color:open?'var(--red)':'var(--accent)'}},inv.invoiceNo)),
                    React.createElement('td',{'data-xr':i,'data-xc':1,style:{background:sel(1)}},React.createElement('div',{style:{fontWeight:500,color:'var(--text)',fontSize:12}},getVendorName(inv.vendorId))),
                    React.createElement('td',{'data-xr':i,'data-xc':2,style:{background:sel(2)}},React.createElement('span',{style:{fontSize:12}},piDmy(inv.invoiceDate)||'—')),
                    React.createElement('td',{'data-xr':i,'data-xc':3,style:{background:sel(3)}},React.createElement('span',{style:{fontWeight:600,color:'var(--text)'}},rupee(Number(inv.amount)))),
                    React.createElement('td',{'data-xr':i,'data-xc':4,style:{background:sel(4)}},React.createElement('span',{className:'badge '+(open?'badge-red':inv.piClosed?'badge-gray':'badge-green'),title:inv.piClosed?'Closed: '+(inv.piClosed.reason||'')+(inv.piClosed.by?' — '+inv.piClosed.by:''):undefined},piStatusOf(inv))),
                    React.createElement('td',{style:{fontSize:12}},(()=>{const d=daysPending(inv);return d==null?'—':d+' d';})()),
                    React.createElement('td',null,(()=>{const L=linkedTaxInvoicesFor(inv);if(!L.length)return React.createElement('span',{style:{color:'var(--text3)'}},'—');
                      const diff=Math.round(((Number(inv.amount)||0)-L.reduce((t,x)=>t+(Number(x.amount)||0),0))*100)/100;
                      return React.createElement('div',null,L.map(x=>React.createElement('div',{key:x.id,style:{fontFamily:'monospace',fontSize:11,color:'var(--green)'}},x.invoiceNo+' · '+rupee(Number(x.amount)))),
                        Math.abs(diff)>0.5?React.createElement('div',{style:{fontSize:10.5,color:diff>0?'var(--orange)':'var(--text3)'}},diff>0?rupee(diff)+' still to bill':rupee(-diff)+' more than the PI'):null);})()),
                    // Link with Bank: a bank debit paid against the PI is an advance to the vendor (tagged with this PI);
                    // once the Tax Invoice is booked, pay / link it on that invoice.
                    (()=>{const key=piKey(inv);const advs=bankRows.filter(r=>r&&r.vendorAdvance&&r.vendorAdvance.pi===key);const advAmt=advs.reduce((t,r)=>t+(Number(r.vendorAdvance.amount)||Number(r.debit)||0),0);
                      const T=taxInv;const TP=T?(T.payments||[]).filter(p=>Number(p.paidAmount)>0&&p.mode!=='TDS'):[];const Tlk=TP.filter(p=>String(p.linkId||'').startsWith('bank-'));const Tun=TP.filter(p=>!String(p.linkId||'').startsWith('bank-')&&p.mode!=='Cash');
                      const Tcan=T&&!invoiceNeedsApproval(T,salonId);const M=n=>'₹'+Math.round(n).toLocaleString('en-IN');
                      return React.createElement('td',null,React.createElement('div',{style:{display:'flex',flexDirection:'column',gap:4,alignItems:'flex-start'}},
                        advs.map(r=>React.createElement('span',{key:r.id,style:{fontSize:11.5,color:'var(--green)',whiteSpace:'nowrap',display:'flex',gap:4,alignItems:'center'},title:'Bank debit '+r.transactionDate+' — '+r.description},'🔗 Advance '+M(Number(r.vendorAdvance.amount)||Number(r.debit))+' · '+r.transactionDate+(Number(r.vendorAdvance.applied)>0.5?' · '+M(vendorAdvanceLeft(r))+' left':''),
                          !r.linkedInvoice?React.createElement('button',{className:'btn btn-ghost btn-sm','aria-label':'Unlink',style:{padding:'0 4px',fontSize:10.5},onClick:()=>unlinkPIAdvance(r)},'✕'):null)),
                        open?React.createElement('button',{className:'btn btn-sm btn-ghost','data-pi-banklink':inv.id,title:'Pick the bank debit paid against this Performa Invoice — kept as an advance to the vendor until the Tax Invoice is booked',style:{padding:'4px 9px',whiteSpace:'nowrap'},onClick:()=>setBankLinkFor('pi:'+inv.id)},advs.length?'🔗 Link another':'🔗 Link with Bank'):null,
                        open&&bankLinkFor==='pi:'+inv.id?React.createElement(VpBankLinkModal,{sid:salonId,inv,vendor:vendors.find(x=>x.id===inv.vendorId),payments:[{id:'__pi',paidAmount:Math.max(0,Number(inv.amount)-advAmt)||Number(inv.amount),paidDate:inv.invoiceDate,mode:'Advance against PI'}],bankRows,invoices,onClose:()=>setBankLinkFor(null),onLink:(pid,row)=>linkPIAdvance(inv,row)}):null,
                        T&&Tlk.length?React.createElement('span',{style:{fontSize:11.5,color:'var(--green)',whiteSpace:'nowrap'}},'🔗 Linked on '+T.invoiceNo):null,
                        Tcan?advBtn(T,'data-pi-advadj'):null,
                        Tcan&&getBalance(T)>0?React.createElement('button',{className:'btn btn-sm btn-ghost','data-pi-taxbanklink':inv.id,title:'Pay the balance of Tax Invoice '+T.invoiceNo+' from a bank debit not mapped yet',style:{padding:'4px 9px',whiteSpace:'nowrap'},onClick:()=>openPayFor(T,'bank')},'🔗 Link with Bank'):null,
                        Tcan&&Tun.length?React.createElement('button',{className:'btn btn-sm btn-ghost','data-pi-taxbanklinkpaid':inv.id,style:{padding:'2px 8px',fontSize:11,whiteSpace:'nowrap'},onClick:()=>setBankLinkFor('pit:'+inv.id)},'Link paid '+M(Tun.reduce((t,p)=>t+Number(p.paidAmount),0))):null,
                        T&&bankLinkFor==='pit:'+inv.id?React.createElement(VpBankLinkModal,{sid:salonId,inv:T,vendor:vendors.find(x=>x.id===T.vendorId),payments:Tun,bankRows,invoices,onClose:()=>setBankLinkFor(null),onLink:(pid,row)=>linkPaidToBank(T,pid,row)}):null,
                        !open&&!T&&!advs.length?React.createElement('span',{style:{color:'var(--text3)'}},'—'):null));})(),
                    React.createElement('td',null,React.createElement('div',{style:{display:'flex',gap:4}},
                      React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>editInvoice(inv.id)},'Edit'),
                      open||inv.piClosed?React.createElement('button',{className:'btn btn-ghost btn-sm','data-pi-close':inv.id,title:inv.piClosed?'Reopen this PI':'No (more) Tax Invoice will come — order cancelled or advance refunded',onClick:()=>closePI(inv,!!inv.piClosed)},inv.piClosed?'Reopen':'Close'):null,
                      React.createElement('button',{'aria-label':'Delete',className:'btn btn-ghost btn-sm',style:{color:'var(--red)'},onClick:()=>deleteInvoice(inv.id)},React.createElement(IconTrash,{size:14}))
                    ))
                  );
                }))
            )
          ),
          piFilters.Portal(),
          piCellRange.Toolbar()
        )
      );
    })(),

    // ══════════════════════════════════
    // TAB 5 — DASHBOARD
    // ══════════════════════════════════
    tab==='dashboard'&&(()=>{
      const activeVendors=vendors.filter(v=>v.status==='Active').length;
      const payableInv=invoices.filter(inv=>!isPI(inv));
      /* Same basis as Outstanding & Ageing: bills with a balance (paise left by rounding are not one), less Credit / Debit Notes not yet set off. Overpaid bills don't lower it. */
      const dBills=payableInv.filter(inv=>!isReducingNote(inv));
      const dDue=dBills.filter(inv=>getBalance(inv)>0.5);
      const dNotesAmt=-outNotes.reduce((s,inv)=>s+getBalance(inv),0);
      const totalOut=Math.round(dDue.reduce((s,inv)=>s+getBalance(inv),0)-dNotesAmt);
      const totalOver=Math.round(dDue.filter(isOverdue).reduce((s,inv)=>s+getBalance(inv),0));
      const dAdv=Math.round(vendors.reduce((t,v)=>t+vendorAdvOf(v.id),0));
      /* Money actually paid to vendors: TDS is deducted, not paid (as in Invoices & Payments). */
      const dPaid=p=>p&&p.mode!=='TDS'?(Number(p.paidAmount)||0):0;
      const totalPaidAll=Math.round(invoices.reduce((s,inv)=>s+(inv.payments||[]).reduce((a,p)=>a+dPaid(p),0),0));
      const pendingPICount=invoices.filter(isPIOpen).length;
      const byVendor={};
      [...dDue,...outNotes].forEach(inv=>{byVendor[inv.vendorId]=(byVendor[inv.vendorId]||0)+getBalance(inv);});
      const topVendors=Object.entries(byVendor).filter(([,a])=>a>0.5).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([vid,amt])=>({vid,name:getVendorName(vid),amt:Math.round(amt)}));
      const maxTopVendor=Math.max(1,...topVendors.map(v=>v.amt));
      const monthLabels=[];
      const now=new Date();
      for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);monthLabels.push({key:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),label:d.toLocaleString('en-IN',{month:'short'})+' '+String(d.getFullYear()).slice(2)});}
      const paidByMonth=monthLabels.map(m=>{
        const total=invoices.reduce((s,inv)=>s+(inv.payments||[]).filter(p=>String(toISO(p.paidDate)||'').slice(0,7)===m.key).reduce((a,p)=>a+dPaid(p),0),0);
        return{...m,total:Math.round(total)};
      });
      const maxPaidMonth=Math.max(1,...paidByMonth.map(m=>m.total));
      const catCounts={};
      vendors.forEach(v=>{const c=v.cat||'No ledger';catCounts[c]=(catCounts[c]||0)+1;});
      const catList=Object.entries(catCounts).sort((a,b)=>b[1]-a[1]);
      const maxCat=Math.max(1,...catList.map(c=>c[1]));
      const statusCounts={Cleared:0,Pending:0,Overdue:0};
      dBills.forEach(inv=>{const b=getBalance(inv);if(b<=0.5)statusCounts.Cleared++;else if(isOverdue(inv))statusCounts.Overdue++;else statusCounts.Pending++;});
      const statusTotal=Math.max(1,dBills.length);
      const statusColors={Cleared:'var(--green)',Pending:'var(--accent2)',Overdue:'var(--red)'};

      return React.createElement('div',null,
        React.createElement('div',{className:'grid4',style:{marginBottom:16}},
          React.createElement('div',{className:'metric-card blue'},React.createElement('div',{className:'metric-label'},'Active Vendors'),React.createElement('div',{className:'metric-value'},activeVendors+' / '+vendors.length)),
          React.createElement('div',{className:'metric-card amber'},React.createElement('div',{className:'metric-label','data-dash-out':totalOut},'Total Outstanding',dNotesAmt>0.5?React.createElement('span',{style:{display:'block',fontSize:10.5,fontWeight:400},title:'Credit / Debit Notes not yet set off against a bill'},'after notes of '+rupee(Math.round(dNotesAmt))):null),React.createElement('div',{className:'metric-value'},rupee(totalOut)),
            dAdv>0.5?React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginTop:2},title:'Paid in advance (Bank → Mapping), not yet adjusted against a bill'},'Less advances '+rupee(dAdv)+' → net '+rupee(totalOut-dAdv)):null),
          React.createElement('div',{className:'metric-card red'},React.createElement('div',{className:'metric-label'},'Overdue Amount'),React.createElement('div',{className:'metric-value'},rupee(totalOver))),
          React.createElement('div',{className:'metric-card green'},React.createElement('div',{className:'metric-label','data-dash-paid':totalPaidAll,title:'TDS deducted is not counted as paid'},'Total Paid (all time)'),React.createElement('div',{className:'metric-value'},rupee(totalPaidAll)))
        ),
        pendingPICount>0&&React.createElement('div',{style:{background:'rgba(255,107,107,0.08)',border:'1px solid rgba(255,107,107,0.3)',borderRadius:'var(--r)',padding:'10px 14px',marginBottom:16,fontSize:12.5,color:'var(--text)'}},
          '⚠ '+pendingPICount+' Performa Invoice'+(pendingPICount===1?'':'s')+' still awaiting a Tax Invoice — see the Performa Invoice tab.'
        ),
        bankLinkPanel(null),

        React.createElement('div',{className:'grid2'},
          React.createElement('div',{className:'card'},
            React.createElement('div',{className:'card-title'},'Top Vendors by Outstanding Balance'),
            topVendors.length===0
              ?React.createElement('div',{style:{textAlign:'center',padding:24,color:'var(--text3)',fontSize:12}},'Nothing outstanding — every invoice is fully paid.')
              :topVendors.map(v=>React.createElement('div',{key:v.vid,'data-dash-top':v.vid+'|'+v.amt,style:{marginBottom:10}},
                  React.createElement('div',{style:{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:3}},
                    React.createElement('span',{style:{color:'var(--text2)'}},v.name),
                    React.createElement('span',{style:{color:'var(--text)',fontWeight:600}},rupee(v.amt))
                  ),
                  React.createElement('div',{style:{height:8,background:'var(--bg3)',borderRadius:4,overflow:'hidden'}},
                    React.createElement('div',{style:{height:'100%',width:(v.amt/maxTopVendor*100)+'%',background:'linear-gradient(90deg,var(--accent),var(--accent2))',borderRadius:4}})
                  )
                ))
          ),
          React.createElement('div',{className:'card'},
            React.createElement('div',{className:'card-title'},'Payments Made to Vendors — Last 6 Months'),
            React.createElement('div',{style:{display:'flex',alignItems:'flex-end',gap:8,height:140,paddingTop:10}},
              paidByMonth.map(m=>React.createElement('div',{key:m.key,style:{flex:1,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'flex-end',height:'100%'}},
                React.createElement('div',{style:{fontSize:9.5,color:'var(--text3)',marginBottom:4}},m.total>0?'₹'+(m.total>=1000?Math.round(m.total/1000)+'k':m.total):''),
                React.createElement('div',{'data-dash-month':m.key+'|'+m.total,title:m.label+': '+rupee(m.total)+(m.total?'':' (no payments)'),style:{width:'100%',height:Math.max(3,Math.round(m.total/maxPaidMonth*100))+'px',background:'linear-gradient(180deg,var(--green),rgba(76,175,125,0.4))',borderRadius:'3px 3px 0 0'}}),
                React.createElement('div',{style:{fontSize:10,color:'var(--text3)',marginTop:6}},m.label)
              ))
            )
          )
        ),
        React.createElement('div',{className:'grid2',style:{marginTop:16}},
          React.createElement('div',{className:'card'},
            React.createElement('div',{className:'card-title'},'Vendors by Ledger'),
            catList.length===0
              ?React.createElement('div',{style:{textAlign:'center',padding:24,color:'var(--text3)',fontSize:12}},'No vendors yet.')
              :catList.map(([cat,count])=>React.createElement('div',{key:cat,style:{marginBottom:10}},
                  React.createElement('div',{style:{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:3}},
                    React.createElement('span',{className:`badge ${CAT_COLORS[cat]||'badge-gray'}`},cat),
                    React.createElement('span',{style:{color:'var(--text)',fontWeight:600}},count)
                  ),
                  React.createElement('div',{style:{height:8,background:'var(--bg3)',borderRadius:4,overflow:'hidden'}},
                    React.createElement('div',{style:{height:'100%',width:(count/maxCat*100)+'%',background:'var(--blue)',borderRadius:4}})
                  )
                ))
          ),
          React.createElement('div',{className:'card'},
            React.createElement('div',{className:'card-title'},'Invoice Status Breakdown'),
            React.createElement('div',{style:{display:'flex',gap:10,marginBottom:16}},
              Object.entries(statusCounts).map(([label,count])=>React.createElement('div',{key:label,style:{flex:1,textAlign:'center',padding:'12px 8px',background:'var(--bg3)',borderRadius:'var(--r)'}},
                React.createElement('div',{style:{fontSize:22,fontWeight:700,color:statusColors[label]}},count),
                React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginTop:4}},label)
              ))
            ),
            React.createElement('div',{style:{display:'flex',height:14,borderRadius:7,overflow:'hidden'}},
              Object.entries(statusCounts).filter(([,c])=>c>0).map(([label,count])=>React.createElement('div',{key:label,'data-dash-status':label+'|'+count,title:label+': '+count,style:{width:(count/statusTotal*100)+'%',background:statusColors[label]}}))
            )
          )
        )
      );
    })(),
    tab==='dashboard'&&React.createElement('div',{style:{marginTop:18}},React.createElement(VendorPriceWatchCard,{salonId}),React.createElement(VendorMessagesPanel,{salonId,salon})),

    // ══════════════════════════════════
    // MODAL — ADD / EDIT VENDOR
    // ══════════════════════════════════
    showVendorModal&&React.createElement('div',{className:'modal-overlay',style:showInvModal?{zIndex:1100}:undefined,onClick:()=>{vendorForBill.current=false;setShowVendorModal(false);}},
      React.createElement('div',{className:'modal',style:{width:620},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},editVendor?'Edit Vendor — '+vForm.name:'Add New Vendor'),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-80'},'Vendor Name *'),React.createElement('input',{id:'f-80',className:'form-control',value:vForm.name,onChange:vc('name'),placeholder:'e.g. L\'Oreal India Pvt Ltd'})),
          typeof accActive==='function'&&accActive(salonId)?React.createElement(LedgerGroupField,{sid:salonId,form:vForm,setForm:setVForm,kind:'vendor'}):React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-81'},'Category'),React.createElement('select',{id:'f-81',className:'form-control',value:vForm.cat,onChange:vc('cat')},withBizCategories(['Purchase of Cosmetic','Housekeeping','Equipment','Utilities','Rent','DG Rent','Drycleaning Expenses','Professional Fee','Staff Room Rent','Royalty','Electricity Expenses','Water Expenses','Uniform Expenses','Telephone & Internet Expenses','Maintenance Expenses','Marketing','Other'],salonId).map(c=>React.createElement('option',{key:c},c))))
        ),
        React.createElement('div',{className:'form-row'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-82'},'Address'),React.createElement('textarea',{id:'f-82',className:'form-control',rows:2,value:vForm.address,onChange:vc('address'),placeholder:'Full address with PIN code',style:{resize:'vertical'}}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-83'},'GST Number'),React.createElement('input',{id:'f-83',className:'form-control',value:vForm.gst,onChange:vc('gst'),placeholder:'e.g. 07AABCX1234R1ZP',style:{textTransform:'uppercase'}}),vForm.gst&&!isValidGSTINFormat(vForm.gst)&&fieldWarning('Doesn\u2019t look like a valid GSTIN \u2014 check the number and checksum digit.')),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-84'},'Payment Terms'),React.createElement('select',{id:'f-84',className:'form-control',value:vForm.terms,onChange:vc('terms')},['7 days','15 days','30 days','45 days','60 days','90 days','Advance'].map(t=>React.createElement('option',{key:t},t))))
        ),
        React.createElement('div',{className:'form-row cols2'},typeof VendorStateField==='function'&&React.createElement(VendorStateField,{form:vForm,setForm:setVForm})),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-85'},'Contact Person Name'),React.createElement('input',{id:'f-85',className:'form-control',value:vForm.contact,onChange:vc('contact'),placeholder:'Contact person'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-86'},'Mobile No.'),React.createElement('input',{id:'f-86',className:'form-control',value:vForm.phone,onChange:vc('phone'),placeholder:'98xxxxxxxx'}),vForm.phone&&!isValidIndianMobile(vForm.phone)&&fieldWarning('Doesn\u2019t look like a valid 10-digit Indian mobile number.'))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-87'},'Vendor ID (auto if blank)'),React.createElement('input',{id:'f-87',className:'form-control',value:vForm.id,onChange:vc('id'),placeholder:'e.g. V005',readOnly:!!editVendor,title:editVendor?'The ID cannot be changed — invoices and payments are linked to it':''})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-88'},'Status'),React.createElement('select',{id:'f-88',className:'form-control',value:vForm.status,onChange:vc('status')},['Active','Inactive'].map(s=>React.createElement('option',{key:s},s))))
        ),
        React.createElement('div',{style:{fontSize:11,fontWeight:700,color:'var(--accent)',textTransform:'uppercase',letterSpacing:'0.06em',margin:'14px 0 10px',paddingTop:12,borderTop:'1px solid var(--border)'}},'Bank Details'),
        React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginBottom:10}},'Needed to include this vendor in a Bank Payment File (Bank Payment tab) — leave blank if payments to this vendor are never made by bank transfer.'),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'Bank Name'),React.createElement(BankNameField,{value:vForm.bankName,ifsc:vForm.ifsc,onChange:v=>setVForm(f=>({...f,bankName:v}))})),
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'Account Holder Name'),React.createElement('input',{className:'form-control',value:vForm.accountHolder,onChange:vc('accountHolder'),placeholder:'As per bank records'}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'Account Number'),React.createElement('input',{className:'form-control',value:vForm.accountNo,onChange:vc('accountNo'),placeholder:'Account number',inputMode:'numeric'}),vForm.accountNo&&!isValidBankAccountNo(vForm.accountNo)&&fieldWarning('Account number must be 9 to 18 digits.')),
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'IFSC Code'),React.createElement('input',{className:'form-control',value:vForm.ifsc,onChange:vc('ifsc'),placeholder:'HDFC0001234',style:{textTransform:'uppercase'}}),vForm.ifsc&&!isValidIfscFormat(vForm.ifsc)&&fieldWarning('Doesn\u2019t look like a valid IFSC (e.g. HDFC0001234).'))
        ),
        React.createElement('div',{className:'form-group'},React.createElement('label',null,'Email (optional, some banks require it)'),React.createElement('input',{className:'form-control',value:vForm.email,onChange:vc('email'),placeholder:'vendor@company.com',type:'email'}),vForm.email&&!isValidEmailFormat(vForm.email)&&fieldWarning('Doesn\u2019t look like a valid email address.')),
        typeof VendorPanField==='function'&&React.createElement(VendorPanField,{form:vForm,setForm:setVForm}),
        typeof MsmeField==='function'&&React.createElement(MsmeField,{form:vForm,setForm:setVForm,who:'vendor'}),
        salon&&salon.tdsApplicable&&React.createElement('div',{style:{background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'12px 14px',marginBottom:14,marginTop:14}},
          React.createElement('label',{style:{display:'flex',alignItems:'center',gap:8,cursor:'pointer',marginBottom:vForm.tdsApplicable?10:0}},
            React.createElement('input',{type:'checkbox',checked:!!vForm.tdsApplicable,onChange:vcCheck('tdsApplicable')}),
            React.createElement('span',{style:{fontSize:12.5,fontWeight:600,color:'var(--text)'}},'TDS Applicable on payments to this vendor')
          ),
          vForm.tdsApplicable&&React.createElement('div',{className:'form-row cols2'},
            React.createElement('div',{className:'form-group'},React.createElement('label',null,'Section'),
              React.createElement('select',{className:'form-control',value:vForm.tdsSection,onChange:e=>{
                const sec=tdsSectionsAsOf().find(s=>s.code===e.target.value);
                setVForm(f=>({...f,tdsSection:e.target.value,tdsRate:sec?sec.rate:f.tdsRate}));
              }},[React.createElement('option',{key:'',value:''},'Select Section'),...tdsSectionsAsOf().map(s=>React.createElement('option',{key:s.code,value:s.code},s.label))])),
            React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-89'},'Rate (%)'),React.createElement('input',{id:'f-89',className:'form-control',type:'number',step:'0.1',value:vForm.tdsRate,onChange:vc('tdsRate'),placeholder:'e.g. 2'}))
          )
        ),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>{vendorForBill.current=false;setShowVendorModal(false);}},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',onClick:saveVendor},editVendor?'💾 Save Changes':'✓ Add Vendor')
        )
      )
    ),

    // ══════════════════════════════════
    // MODAL — ADD INVOICE
    // ══════════════════════════════════
    showWaInbox&&React.createElement(WhatsAppInbox,{salonId,onClose:()=>setShowWaInbox(false),
      onReview:(draft)=>{setShowWaInbox(false);setInvForm(BLANK_INV);setEditInvoiceId(null);setIntakeInitial({ai:draft.ai,attachment:draft.file,draftId:draft.id});setShowIntake(true);}}),
    tab==='invoices'&&typeof PhoneActionBar==='function'&&React.createElement(PhoneActionBar,{actions:[
      {icon:'＋',label:'Add invoice',onClick:()=>{setInvForm(BLANK_INV);setEditInvoiceId(null);setIntakeInitial(null);setShowIntake(true);}},
      {icon:'📷',label:'Photo',onClick:()=>{setInvForm(BLANK_INV);setEditInvoiceId(null);setIntakeInitial(null);setShowIntake(true);setTimeout(()=>{const c=document.getElementById('intake-camera');if(c)c.click();},300);}},
      {icon:'⌕',label:'Search',onClick:()=>{const i=document.querySelector('.content input[type=search]');if(i){i.scrollIntoView({block:'center'});i.focus();}}}]}),
    showIntake&&React.createElement(InvoiceIntake,{vendors,salonId,initial:intakeInitial,
      onClose:()=>setShowIntake(false),
      onManual:()=>{setShowIntake(false);setInvForm(intakeInitial?{...BLANK_INV,attachment:intakeInitial.attachment}:BLANK_INV);if(intakeInitial)waInboxSetStatus(salonId,intakeInitial.draftId,'used');setShowInvModal(true);},
      onUse:(d,addVendor)=>{
        if(intakeInitial)waInboxSetStatus(salonId,intakeInitial.draftId,'used');
        let vid=d.vendorId;
        if(!vid&&addVendor){
          vid=nextPrefixedId(vendors,'V',3);
          setVendors(prev=>[...prev,{id:vid,name:d.vendorName||'Unnamed supplier',address:'',gst:d.gst||'',
            cat:d.category||defaultVendorCategoryFor(salonId),contact:'',phone:d.phone||'',email:d.email||'',terms:'30 days',status:'Active'}]);
        }
        const due=d.dueDate||(()=>{const p=parseInvoiceDateFlexible(d.invoiceDate);return p?localIsoOf(new Date(p.y,p.m-1,p.d+30)):'';})();
        const matchedVendor=vendors.find(v=>v.id===vid);
        // Taxable value goes into the form (it was only put in the description before, so the form's
        // total came out as GST only), and the bill itself is attached — not just its file name.
        const taxable=Number(d.taxable)||0;
        const gstSum=(Number(d.cgst)||0)+(Number(d.sgst)||0)+(Number(d.igst)||0);
        setInvForm({...BLANK_INV,vendorId:vid||'',invoiceNo:d.invoiceNo||'',invoiceDate:d.invoiceDate||'',
          amount:d.amount||'',dueDate:due,
          taxable:taxable||(d.amount?Math.max(0,Math.round((Number(d.amount)-gstSum-(Number(d.freight)||0)-(Number(d.roundOff)||0))*100)/100):''),
          desc:d.desc||[taxable?'Taxable '+Math.round(taxable):null,gstSum?'GST '+Math.round(gstSum):null].filter(Boolean).join(' · '),
          attachment:null,
          docNature:d.docNature||'Tax Invoice',bookingDate:d.bookingDate||d.invoiceDate||'',
          igst:d.igst||'',cgst:d.cgst||'',sgst:d.sgst||'',freight:d.freight||'',roundOff:d.roundOff||'',linkedPI:'',assetLines:[],
          periodFrom:d.periodFrom||'',periodTo:d.periodTo||'', // bill period read from the bill — a bill for several months is split over them
          category:d.category||(addVendor?defaultVendorCategoryFor(salonId):(matchedVendor?matchedVendor.cat:''))});
        if(d._attachment)setInvForm(f=>({...f,attachment:d._attachment})); // already in cloud storage (WhatsApp bill)
        else if(d._file)readFileAsAttachment(d._file,rec=>setInvForm(f=>({...f,attachment:rec})),err=>toastError(err==='size'?'The invoice is too large to attach (max 4MB) — attach a smaller copy.':'Could not attach the invoice — please attach it again.'));
        setShowIntake(false);setShowInvModal(true);
      }}),
    showInvModal&&React.createElement('div',{className:'modal-overlay',onClick:()=>{setShowInvModal(false);setEditInvoiceId(null);}},
      React.createElement('div',{className:'modal',style:{width:580},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},editInvoiceId!==null?'Edit Invoice / Voucher':'Add Invoice / Voucher',
          invForm.attachment?React.createElement('span',{className:'badge badge-green',style:{marginLeft:10,fontSize:9}},'Auto-filled from attachment'):null),
        React.createElement('div',{className:'form-row cols3'},
          React.createElement('div',{className:'form-group'},
            React.createElement('label',null,'Vendor *'),
            React.createElement('select',{className:'form-control',value:invForm.vendorId,onChange:e=>{
              const vid=e.target.value;
              // “+ Add New Vendor” opens the full Add Vendor window; the saved vendor comes back onto this bill.
              if(vid==='__new__'){setVForm(BLANK_V);setEditVendor(null);vendorForBill.current=true;setShowVendorModal(true);return;}
              const v=vendors.find(x=>x.id===vid);
              // Ledger from this vendor's past bills (js/83) — only while the ledger wasn't picked by hand.
              const hist=typeof accLedgerFromHistory==='function'?accLedgerFromHistory(salonId,vid):null;
              setInvForm(f=>{if(f.category&&!f.__catAuto)return{...f,vendorId:vid};const c=hist?hist.category:(v?v.cat:'');
                return{...f,vendorId:vid,category:c||'',ledgerGroup:hist?hist.ledgerGroup:f.ledgerGroup,__catAuto:!!(hist&&c),__catAutoNote:hist?hist.note:'',
                  assetLines:(c==='Fixed Assets'&&(!f.assetLines||!f.assetLines.length))?[{id:'AL1',name:'',amount:''}]:(f.assetLines||[])};});
            }},
              React.createElement('option',{value:''},'— Select Vendor —'),
              React.createElement('option',{value:'__new__'},'+ Add New Vendor'),
              vendors.map(v=>React.createElement('option',{key:v.id,value:v.id},v.name))
            )
          ),
          React.createElement('div',{className:'form-group'},
            React.createElement('label',null,'Doc Nature *'),
            React.createElement('select',{className:'form-control',value:invForm.docNature||'Tax Invoice',onChange:ic('docNature')},
              VENDOR_DOC_NATURES.map(o=>React.createElement('option',{key:o,value:o},o))
            ),
            isReducingNote(invForm)&&React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:4}},'Enter the figures as printed on the note — it is saved as a minus and reduces this vendor’s balance, the expense and the GST input.')
          ),
          React.createElement('div',{className:'form-group'},React.createElement('label',null,(invForm.docNature==='Performa Invoice'?'PI No. *':'Invoice / Voucher No. *')),React.createElement('input',{className:'form-control',value:invForm.invoiceNo,onChange:ic('invoiceNo'),placeholder:invForm.docNature==='Performa Invoice'?'e.g. PI-2024-001':'e.g. INV-2024-001'}))
        ),
        invForm.vendorId==='__new__'&&React.createElement('div',{style:{background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'12px 14px',marginBottom:14}},
          React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',fontWeight:600,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}},'New vendor — added to the Master Vendor List when you save (full details can be filled there later)'),
          React.createElement('div',{className:'form-row cols2'},
            React.createElement('div',{className:'form-group'},React.createElement('label',null,'Vendor Name *'),React.createElement('input',{className:'form-control',autoFocus:true,value:invForm.newVendorName,onChange:ic('newVendorName'),placeholder:'e.g. Rajiv A Luthria'})),
            React.createElement('div',{className:'form-group'},React.createElement('label',null,'GST Number'),React.createElement('input',{className:'form-control',value:invForm.newVendorGst,onChange:ic('newVendorGst'),placeholder:'e.g. 07AABCX1234R1ZP',style:{textTransform:'uppercase'}}))
          ),
          React.createElement('div',{className:'form-row cols2',style:{marginBottom:0}},
            React.createElement('div',{className:'form-group',style:{marginBottom:0}},React.createElement('label',null,'Mobile No.'),React.createElement('input',{className:'form-control',value:invForm.newVendorPhone,onChange:ic('newVendorPhone'),placeholder:'98xxxxxxxx'})),
            React.createElement('div',{className:'form-group',style:{marginBottom:0}},React.createElement('label',null,'Payment Terms'),React.createElement('select',{className:'form-control',value:invForm.newVendorTerms,onChange:ic('newVendorTerms')},['7 days','15 days','30 days','45 days','60 days','90 days','Advance'].map(t=>React.createElement('option',{key:t},t))))
          ),
          React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:6}},'The vendor’s ledger is taken from the Ledger chosen below.')
        ),
        React.createElement('div',{className:'form-row cols3'},
          typeof accActive==='function'&&accActive(salonId)?React.createElement(BillLedgerField,{sid:salonId,form:invForm,setForm:setInvForm,cats:withBizCategories(['Purchase of Cosmetic','Housekeeping','Equipment','Utilities','Rent','DG Rent','Drycleaning Expenses','Professional Fee','Staff Room Rent','Royalty','Electricity Expenses','Water Expenses','Uniform Expenses','Telephone & Internet Expenses','Maintenance Expenses','Marketing','Fixed Assets','Other'],salonId),onCategory:val=>setInvForm(f=>({...f,category:val,assetLines:(val==='Fixed Assets'&&(!f.assetLines||!f.assetLines.length))?[{id:'AL1',name:'',amount:''}]:(f.assetLines||[])}))}):React.createElement('div',{className:'form-group'},
            React.createElement('label',null,'Ledger *'),
            React.createElement('select',{className:'form-control',value:invForm.category||'',onChange:e=>{
              const val=e.target.value;
              setInvForm(f=>({...f,category:val,assetLines:(val==='Fixed Assets'&&(!f.assetLines||!f.assetLines.length))?[{id:'AL1',name:'',amount:''}]:(f.assetLines||[])}));
            }},
              React.createElement('option',{value:''},'— Select Ledger —'),
              withBizCategories(['Purchase of Cosmetic','Housekeeping','Equipment','Utilities','Rent','DG Rent','Drycleaning Expenses','Professional Fee','Staff Room Rent','Royalty','Electricity Expenses','Water Expenses','Uniform Expenses','Telephone & Internet Expenses','Maintenance Expenses','Marketing','Fixed Assets','Other'],salonId).map(c=>React.createElement('option',{key:c,value:c},c))
            )
          )
        ),
        // ── Fixed Assets — one or more distinct assets on this single invoice, each with its own
        // name and amount (e.g. chairs ₹50,000 + mirror ₹30,000 + reception desk ₹70,000 on one
        // ₹1,50,000 bill). Each line gets its own depreciation Block later, on the Depreciation tab.
        // Whether an asset's amount should include GST depends on this outlet's GST Input Credit
        // setting (Master Sheet → Edit Salon → GST Input Tax Credit) — if ITC isn't claimable, the
        // GST paid is a real, non-recoverable cost and belongs in the capitalized asset value. ──
        invForm.category==='Fixed Assets'&&React.createElement('div',{style:{background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'12px 14px',marginBottom:14}},
          React.createElement('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}},
            React.createElement('div',{style:{fontSize:11,fontWeight:700,color:'var(--text2)',textTransform:'uppercase',letterSpacing:'0.04em'}},'Assets on this Invoice *'),
            React.createElement('button',{type:'button',className:'btn btn-ghost btn-sm',onClick:addAssetLine},'+ Add Another Asset')
          ),
          (()=>{const itcAllowed=gstInputAllowedAsOf(salon,invForm.invoiceDate);return React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginBottom:8}},
            itcAllowed
              ?'Enter each asset\'s pre-GST (Taxable Value) amount — GST is tracked separately as recoverable input credit.'
              :'This outlet can\'t claim GST Input Credit as of this invoice date — enter each asset\'s GST-INCLUSIVE amount, since the GST paid is a real cost that belongs in the capitalized value.');
          })(),
          (invForm.assetLines||[]).length===0&&React.createElement('div',{style:{fontSize:12,color:'var(--text3)',padding:'6px 0'}},'No assets added yet — click "+ Add Another Asset".'),
          (invForm.assetLines||[]).map((line,idx)=>React.createElement('div',{key:line.id,style:{display:'flex',gap:8,alignItems:'center',marginBottom:8}},
            React.createElement('input',{className:'form-control',style:{flex:2},placeholder:'Asset name, e.g. Salon chairs (4)',value:line.name,onChange:e=>updateAssetLine(line.id,'name',e.target.value)}),
            React.createElement('input',{className:'form-control',type:'number',style:{flex:1},placeholder:'Amount (₹)',value:line.amount,onChange:e=>updateAssetLine(line.id,'amount',e.target.value)}),
            (invForm.assetLines||[]).length>1&&React.createElement('button',{type:'button','aria-label':'Remove',className:'btn btn-ghost btn-sm',style:{color:'var(--red)'},onClick:()=>removeAssetLine(line.id)},'✕')
          )),
          (invForm.assetLines||[]).length>0&&(()=>{
            const itcAllowed=gstInputAllowedAsOf(salon,invForm.invoiceDate);
            const lineTotal=(invForm.assetLines||[]).reduce((s,l)=>s+(Number(l.amount)||0),0);
            const taxable=Number(invForm.taxable)||0;
            const invoiceTotal=(Number(invForm.taxable)||0)+(Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0)+(Number(invForm.freight)||0)+(Number(invForm.roundOff)||0);
            const reference=itcAllowed?taxable:invoiceTotal;
            const referenceLabel=itcAllowed?'Taxable Value':'Invoice Total (GST-inclusive)';
            const matches=Math.abs(lineTotal-reference)<1;
            return React.createElement('div',{style:{fontSize:11.5,color:matches?'var(--green)':'var(--orange)',marginTop:4}},
              'Assets total: ₹'+lineTotal.toLocaleString('en-IN')+' · '+referenceLabel+': ₹'+reference.toLocaleString('en-IN')+(matches?' ✓':' — these don\'t match; that\'s fine if the invoice includes freight/installation split differently, otherwise double-check'));
          })()
        ),
        invForm.docNature!=='Performa Invoice'&&piPrompt==='unanswered'&&React.createElement('div',{className:'attention-card',style:{marginBottom:14}},
          React.createElement('div',{style:{fontSize:12.5,fontWeight:600,color:'var(--text)',marginBottom:4}},'⚠ '+getVendorName(invForm.vendorId)+' has a pending Performa Invoice'),
          React.createElement('div',{style:{fontSize:12,color:'var(--text2)',marginBottom:10}},'Is this '+invForm.docNature+' being booked against a Performa Invoice already on file?'),
          React.createElement('div',{style:{display:'flex',gap:8}},
            React.createElement('button',{className:'btn btn-primary btn-sm',onClick:()=>setPiPrompt('yes')},'Yes — link it to a PI'),
            React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:()=>{setPiPrompt('no');setInvForm(f=>({...f,linkedPI:''}));}},'No — standalone '+invForm.docNature)
          )
        ),
        invForm.docNature!=='Performa Invoice'&&piPrompt==='yes'&&React.createElement('div',{className:'form-group',style:{marginBottom:14}},
          React.createElement('label',null,'Performa Invoice Reference *'),
          React.createElement('select',{className:'form-control',value:invForm.linkedPI,onChange:ic('linkedPI')},
            React.createElement('option',{value:''},'— Select the Performa Invoice —'),
            invoices.filter(inv=>inv.docNature==='Performa Invoice'&&(!invForm.vendorId||inv.vendorId===invForm.vendorId)&&(isPIOpen(inv)||piKey(inv)===invForm.linkedPI))
              .map(inv=>{const billed=linkedTaxInvoicesFor(inv).filter(x=>x.id!==editInvoiceId).reduce((t,x)=>t+(Number(x.amount)||0),0);
                return React.createElement('option',{key:piKey(inv),value:piKey(inv)},inv.invoiceNo+' · '+getVendorName(inv.vendorId)+' · ₹'+Number(inv.amount).toLocaleString('en-IN')+(billed>0.5?' (₹'+Math.round(billed).toLocaleString('en-IN')+' already billed)':'')+(inv.piClosed?' — closed':''));})
          ),
          React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginTop:5}},'Confirms this Tax Invoice was received against that Performa Invoice — it stops showing as pending once this is saved.')
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',null,invForm.docNature==='Performa Invoice'?'PI Date *':'Invoice Date *'),React.createElement('input',{type:'date',className:'form-control',value:invForm.invoiceDate,onChange:ic('invoiceDate')})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-90'},'Booking Date'),React.createElement('input',{id:'f-90',type:'date',className:'form-control',value:invForm.bookingDate||invForm.invoiceDate,onChange:ic('bookingDate')}))
        ),
        typeof LastBillChip==='function'&&React.createElement(LastBillChip,{form:invForm,setForm:setInvForm,invoices,editId:editInvoiceId}),
        typeof BillRateWatch==='function'&&React.createElement(BillRateWatch,{sid:salonId,form:invForm,invoices,editId:editInvoiceId}),
        React.createElement('div',{className:'form-row cols3'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-91'},'Taxable Value (₹)'),React.createElement('input',{id:'f-91',type:'number',className:'form-control',value:invForm.taxable,onChange:ic('taxable'),placeholder:'0'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-92'},'IGST (₹)'),React.createElement('input',{id:'f-92',type:'number',className:'form-control',value:invForm.igst,onChange:ic('igst'),placeholder:'0',disabled:invNoGst||invSupply==='intra',title:invNoGst?GST_MISSING_MSG:invSupply==='intra'?gstSupplyNote('intra'):''})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-93'},'CGST (₹)'),React.createElement('input',{id:'f-93',type:'number',className:'form-control',value:invForm.cgst,onChange:ic('cgst'),placeholder:'0',disabled:invNoGst||invSupply==='inter',title:invNoGst?GST_MISSING_MSG:invSupply==='inter'?gstSupplyNote('inter'):''}))
        ),
        React.createElement('div',{className:'form-row cols4'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-94'},'SGST (₹)'),React.createElement('input',{id:'f-94',type:'number',className:'form-control',value:invForm.sgst,onChange:ic('sgst'),placeholder:'0',disabled:invNoGst||invSupply==='inter',title:invNoGst?GST_MISSING_MSG:invSupply==='inter'?gstSupplyNote('inter'):''})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-97'},'Freight (₹)'),React.createElement('input',{id:'f-97',type:'number',className:'form-control',value:invForm.freight,onChange:ic('freight'),placeholder:'0'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-95'},'Round Off (₹)'),React.createElement('input',{id:'f-95',type:'number',className:'form-control',value:invForm.roundOff,onChange:ic('roundOff'),placeholder:'0'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',null,(invForm.docNature==='Performa Invoice'?'PI Total (₹)':'Invoice Total (₹)')),
            React.createElement('input',{className:'form-control',value:((Number(invForm.taxable)||0)+(Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0)+(Number(invForm.freight)||0)+(Number(invForm.roundOff)||0)).toLocaleString('en-IN'),disabled:true,style:{opacity:0.85,fontWeight:700,color:'var(--accent)'}}))
        ),
        invNoGst&&React.createElement('div',{style:{background:'rgba(220,38,38,.08)',border:'1px solid rgba(220,38,38,.35)',color:'var(--red)',borderRadius:8,padding:'7px 10px',fontSize:12.5,fontWeight:600,margin:'-4px 0 12px'}},'⚠ '+GST_MISSING_MSG),
        invSupply&&React.createElement('div',{style:{fontSize:11.5,color:'var(--accent)',margin:'2px 0 6px'}},'ℹ '+gstSupplyNote(invSupply)),
        React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:-6,marginBottom:14}},'Auto-calculated: Taxable Value + IGST + CGST + SGST + Freight + Round Off'),
        // Reverse charge: no GST on the bill, but 18% is payable by the outlet to the government (js/04 invRcmFor).
        invForm.docNature==='Tax Invoice'&&!((Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0))&&typeof invRcmFor==='function'&&(()=>{
          const info=invRcmFor(salonId,{...invForm,rcm:invForm.rcm});const auto=!!(invForm.recurringId&&invRcmFor(salonId,{...invForm,rcm:undefined}));
          return React.createElement('div',{style:{background:info?'rgba(224,138,18,0.08)':'var(--bg3)',border:'1px solid '+(info?'rgba(224,138,18,0.4)':'var(--border)'),borderRadius:'var(--r)',padding:'10px 12px',marginBottom:14}},
            React.createElement('label',{style:{display:'flex',gap:8,alignItems:'center',fontSize:12.5,fontWeight:600,cursor:'pointer'}},
              React.createElement('input',{type:'checkbox',checked:!!info,onChange:e=>setInvForm(f=>({...f,rcm:e.target.checked}))}),
              'GST payable under reverse charge (vendor charges no GST)'),
            info&&React.createElement('div',{style:{fontSize:12,marginTop:6,color:'var(--text2)'}},
              'Reverse charge GST payable by you: ',React.createElement('b',null,'₹'+info.amt.toLocaleString('en-IN',{maximumFractionDigits:2})),
              ' (18% of ₹'+Math.round(info.taxable).toLocaleString('en-IN')+(info.igst?' · IGST ':' · CGST ₹'+info.cgst.toLocaleString('en-IN')+' + SGST ₹'+info.sgst.toLocaleString('en-IN'))+(info.igst?'₹'+info.igst.toLocaleString('en-IN'):'')+')'),
            info&&React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginTop:3}},'Paid to the government in GSTR-3B (GST Summary), not to the vendor. The P&L counts it as part of the cost.'+(auto&&invForm.rcm===undefined?' Set from the Recurring Expense.':'')));})(),
        typeof InvTdsBlock==='function'&&React.createElement(InvTdsBlock,{sid:salonId,form:invForm,setForm:setInvForm,vendors,isEdit:editInvoiceId!==null,
          total:(Number(invForm.taxable)||0)+(Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0)+(Number(invForm.freight)||0)+(Number(invForm.roundOff)||0)}),
        invForm.docNature!=='Performa Invoice'&&(()=>{
          const tot=(Number(invForm.taxable)||0)+(Number(invForm.igst)||0)+(Number(invForm.cgst)||0)+(Number(invForm.sgst)||0)+(Number(invForm.freight)||0)+(Number(invForm.roundOff)||0);
          const sp=billSplitMonths(invForm.periodFrom,invForm.periodTo);
          const on=!!(invForm.periodFrom||invForm.periodTo);
          const two=()=>{const p=parseInvoiceDateFlexible(invForm.invoiceDate);if(!p)return;const cur=p.y*12+p.m-1;const ym=i=>Math.floor(i/12)+'-'+String(i%12+1).padStart(2,'0');setInvForm(f=>({...f,periodFrom:ym(cur-1),periodTo:ym(cur)}));};
          return React.createElement('div',{style:{background:'var(--bg3)',border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'10px 12px',marginBottom:14}},
            React.createElement('label',{style:{display:'flex',gap:8,alignItems:'center',fontSize:12.5,fontWeight:600,cursor:'pointer'}},
              React.createElement('input',{type:'checkbox',checked:on,onChange:e=>{if(e.target.checked)two();else setInvForm(f=>({...f,periodFrom:'',periodTo:''}));}}),
              'Invoice covers more than one month (e.g. a 2-month electricity invoice) — split it equally in the P&L'),
            on&&React.createElement('div',{style:{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',marginTop:8,fontSize:11.5,color:'var(--text2)'}},
              'Quick:',
              [['Previous + this month',-1,0],['This + next month (advance)',0,1],['This + next 2 months (advance)',0,2]].map(([l,a,b])=>React.createElement('button',{key:l,type:'button',className:'btn btn-ghost btn-sm',style:{fontSize:11,padding:'2px 9px'},
                onClick:()=>{const p=parseInvoiceDateFlexible(invForm.invoiceDate);if(!p){alert('Enter the Invoice Date first.');return;}const cur=p.y*12+p.m-1;const ym=i=>Math.floor(i/12)+'-'+String(i%12+1).padStart(2,'0');setInvForm(f=>({...f,periodFrom:ym(cur+a),periodTo:ym(cur+b)}));}},l))),
            on&&React.createElement('div',{style:{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end',marginTop:8}},
              React.createElement('div',{className:'form-group',style:{marginBottom:0}},React.createElement('label',null,'From month'),React.createElement('input',{type:'month',className:'form-control',value:invForm.periodFrom,onChange:ic('periodFrom')})),
              React.createElement('div',{className:'form-group',style:{marginBottom:0}},React.createElement('label',null,'To month'),React.createElement('input',{type:'month',className:'form-control',value:invForm.periodTo,onChange:ic('periodTo')}))),
            on&&sp&&sp.months>1&&React.createElement('div',{style:{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:8,fontSize:12,color:'var(--text2)'}},
              'Amount for the 1st month (optional):',
              React.createElement('input',{type:'number',className:'form-control',style:{width:130},placeholder:'equal split',value:invForm.splitFirst||'',onChange:ic('splitFirst')}),
              Number(invForm.splitFirst)>0&&tot>0&&React.createElement('span',null,(Number(invForm.splitFirst)<tot?'rest '+rupee(Math.round((tot-Number(invForm.splitFirst))*100)/100)+(sp.months>2?' shared by the other months':' in '+monthLabelOfIndex(sp.last)):'must be less than the total'))),
            on&&React.createElement('div',{style:{fontSize:12,marginTop:8,color:sp?'var(--text)':'var(--orange)',lineHeight:1.6}},
              sp?(sp.months>1?(tot>0?'P&L: '+billSplitText(tot,sp,invForm.splitFirst):'P&L: the invoice total will be split equally over '+sp.months+' months ('+monthLabelOfIndex(sp.first)+' – '+monthLabelOfIndex(sp.last)+').'):'One month — the whole invoice goes in '+monthLabelOfIndex(sp.first)+'.'):'Choose the From and To months printed on the invoice (To can’t be before From).'));
        })(),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-96'},'Due Date'),React.createElement('input',{id:'f-96',type:'date',className:'form-control',value:invForm.dueDate,onChange:ic('dueDate')}))
        ),
        React.createElement('div',{className:'form-row'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-98'},'Description'),React.createElement('input',{id:'f-98',className:'form-control',value:invForm.desc,onChange:ic('desc'),placeholder:'e.g. Hair products — January batch'}))
        ),
        // Attachment upload
        React.createElement('div',{className:'form-group',style:{marginBottom:14}},
          React.createElement('label',null,'Attach Invoice / Voucher Copy'+(outletSettings(salonId).attachmentRequired?' * (required for this outlet)':'')),
          React.createElement('div',{style:{background:'var(--bg3)',border:'1px dashed '+(outletSettings(salonId).attachmentRequired&&!invForm.attachment?'var(--orange)':'var(--border2)'),borderRadius:'var(--r)',padding:'12px 16px',display:'flex',alignItems:'center',gap:12}},
            React.createElement('input',{type:'file',accept:'image/*,.pdf',style:{display:'none'},id:'inv-attach',onChange:e=>{const f=e.target.files[0];if(f)readFileAsAttachment(f,rec=>{setInvForm(prev=>({...prev,attachment:rec}));toastSuccess('Attachment added');},err=>toastError(err==='size'?'That file is too large (max 4MB).':"Couldn't read that file — please try again."));e.target.value='';}}),
            React.createElement('label',{htmlFor:'inv-attach',style:{cursor:'pointer',fontSize:12,color:'var(--accent)',display:'flex',alignItems:'center',gap:6}},
              '📎 ',invForm.attachment?(typeof invForm.attachment==='string'?invForm.attachment:invForm.attachment.name):'Choose file (JPG / PDF)'
            ),
            invForm.attachment&&typeof invForm.attachment!=='string'&&invForm.attachment.dataUrl&&React.createElement('span',{title:'Download',style:{fontSize:12,color:'var(--blue)',cursor:'pointer'},onClick:()=>downloadAttachment(invForm.attachment,'attachment')},'⬇'),
            invForm.attachment&&React.createElement('button',{style:{background:'none',border:'none',color:'var(--text3)',cursor:'pointer',fontSize:12,marginLeft:'auto'},onClick:()=>{if(confirm('Remove the attached file?'))setInvForm(f=>({...f,attachment:null}));}},'✕ Remove')
          )
        ),
        // Payments — only for an invoice that already exists (editInvoiceId set); a brand-new
        // invoice has none yet. Same info/actions as the View modal's own Payment History, just
        // available right here too, so editing the invoice and correcting a payment don't need
        // two separate trips through two different modals.
        editInvoiceId!==null&&(()=>{
          const editingInv=invoices.find(x=>x.id===editInvoiceId);
          if(!editingInv||editingInv.docNature==='Performa Invoice')return null;
          return React.createElement('div',{style:{marginBottom:14}},
            React.createElement('label',null,'Payments'),
            (editingInv.payments||[]).length===0
              ?React.createElement('div',{style:{fontSize:12,color:'var(--text3)',padding:'8px 0'}},'No payments recorded yet.')
              :editingInv.payments.map(p=>
                  React.createElement('div',{key:p.id,style:{background:'rgba(76,175,125,0.08)',border:'1px solid rgba(76,175,125,0.2)',borderRadius:'var(--r)',padding:'10px 12px',marginBottom:6,display:'flex',justifyContent:'space-between',alignItems:'center'}},
                    React.createElement('div',null,
                      React.createElement('div',{style:{fontWeight:600,color:'var(--green)',fontSize:13}},rupee(Number(p.paidAmount))),
                      React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginTop:2}},p.paidDate+' · '+p.mode+(p.ref?' · Ref: '+p.ref:'')),
                      p.note&&React.createElement('div',{style:{fontSize:11,color:'var(--text2)',marginTop:1}},p.note)
                    ),
                    React.createElement('div',{style:{display:'flex',alignItems:'center',gap:6}},
                      payBankCtl(editingInv.id,p),
                      React.createElement('button',{className:'btn btn-ghost btn-sm',style:{padding:'2px 6px',fontSize:10.5},onClick:()=>{setShowInvModal(false);editPayment(editingInv.id,p.id);}},'✎ Edit'),
                      React.createElement('button',{'aria-label':'Delete',className:'btn btn-ghost btn-sm',style:{padding:'2px 6px',fontSize:10.5,color:'var(--red)'},onClick:()=>deletePayment(editingInv.id,p.id)},React.createElement(IconTrash,{size:14}))
                    )
                  )
                ),
            React.createElement('button',{className:'btn btn-ghost btn-sm',style:{marginTop:2},onClick:()=>{setShowInvModal(false);setPayForm({...BLANK_PAY,invoiceId:editingInv.id});setMatchedBankRowId(null);setShowPayModal(true);}},'+ Record New Payment')
          );
        })(),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>{setShowInvModal(false);setEditInvoiceId(null);}},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',onClick:saveInvoice},editInvoiceId!==null?'💾 Update Invoice':'✓ Save Invoice')
        )
      )
    ),

    // ══════════════════════════════════
    // MODAL — RECORD PAYMENT
    // ══════════════════════════════════
    histInv&&typeof BillHistoryButton==='function'&&React.createElement(BillHistoryButton,{sid:salonId,inv:histInv,startOpen:true,onClose:()=>setHistInv(null)}),
    bulkPaidAsk&&React.createElement('div',{className:'modal-overlay',onClick:()=>setBulkPaidAsk(null)},
      React.createElement('div',{className:'modal',style:{width:440},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},'✓ Mark '+bulkSelectedIds.size+' invoice'+(bulkSelectedIds.size===1?'':'s')+' as Paid in Full'),
        React.createElement('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:12}},'Each selected invoice gets a payment of its full balance on this date. For one bank payment covering several invoices, use “💳 One payment for selected” instead — it also maps the bank line.'),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'Date of Payment *'),React.createElement('input',{type:'date',className:'form-control',value:bulkPaidAsk.date,max:localTodayIso(),onChange:e=>{const v=e.target.value;setBulkPaidAsk(p=>({...p,date:v}));}})),
          React.createElement('div',{className:'form-group'},React.createElement('label',null,'Payment Mode'),React.createElement('select',{className:'form-control',value:bulkPaidAsk.mode,onChange:e=>{const v=e.target.value;setBulkPaidAsk(p=>({...p,mode:v}));}},PAY_MODES.filter(m=>m!=='Cash').map(m=>React.createElement('option',{key:m},m))))),
        React.createElement('div',{className:'form-group'},React.createElement('label',null,'Reference / UTR No.'),React.createElement('input',{className:'form-control',value:bulkPaidAsk.ref,placeholder:'Optional',onChange:e=>{const v=e.target.value;setBulkPaidAsk(p=>({...p,ref:v}));}})),
        React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginBottom:12}},'Cash payments: use Pay on each invoice, so the cash is also entered in Daily Sales & Exp.'),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setBulkPaidAsk(null)},'Cancel'),
          React.createElement('button',{className:'btn btn-primary',disabled:!bulkPaidAsk.date,onClick:()=>bulkMarkPaidInFull(bulkPaidAsk)},'✓ Mark Paid on '+String(bulkPaidAsk.date||'').split('-').reverse().join('/'))))),
    showPayModal&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowPayModal(false)},
      React.createElement('div',{className:'modal',style:{width:500},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},payForm.editingPaymentId!==null?'Edit Payment':payMode==='paid'?'✓ Mark as Paid':payMode==='bank'?'🔗 Map with Bank Statement':'Record Payment'),
        payForm.invoiceId!==null&&(()=>{
          const payInv=invoices.find(x=>x.id===payForm.invoiceId);
          return React.createElement('div',{style:{background:'var(--bg3)',borderRadius:'var(--r)',padding:'10px 14px',marginBottom:16,fontSize:12}},
            React.createElement('div',{style:{fontWeight:500,color:'var(--text)'}},getVendorName(payInv?.vendorId)),
            React.createElement('div',{style:{color:'var(--text3)',marginTop:2}},payInv?.invoiceNo+' · Invoice ₹'+Number(payInv?.amount||0).toLocaleString('en-IN')),
            React.createElement('div',{style:{color:'var(--orange)',marginTop:2,fontWeight:500}},'Balance: ₹'+getBalance(payInv||{amount:0,payments:[]}).toLocaleString('en-IN')),
            // One payment that also settles other bills of this vendor: tick their invoice numbers.
            payForm.editingPaymentId===null&&payInv&&(()=>{
              const others=invoices.filter(i=>i.id!==payInv.id&&String(i.vendorId)===String(payInv.vendorId)&&!isPI(i)&&getBalance(i)>0.5);
              if(!others.length)return null;
              const tot=getBalance(payInv)+others.filter(o=>payAlso.has(o.id)).reduce((t,o)=>t+getBalance(o),0);
              return React.createElement('div',{style:{marginTop:10,paddingTop:8,borderTop:'1px dashed var(--border)'}},
                React.createElement('div',{style:{fontWeight:600,color:'var(--text)',marginBottom:4,display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}},React.createElement('span',null,'Does this payment also cover other invoices of this vendor? Tick the invoice nos.:'),React.createElement('span',{style:{fontWeight:400}},React.createElement('a',{href:'#','data-vp-alsoall':'1',onClick:e=>{e.preventDefault();setPayAlso(new Set(others.map(o=>o.id)));}},'All'),' · ',React.createElement('a',{href:'#',onClick:e=>{e.preventDefault();setPayAlso(new Set());}},'None'))),
                React.createElement('div',{style:{maxHeight:130,overflowY:'auto'}},others.map(o=>React.createElement('label',{key:o.id,style:{display:'flex',gap:8,alignItems:'center',padding:'2px 0',cursor:'pointer'}},
                  React.createElement('input',{type:'checkbox',checked:payAlso.has(o.id),onChange:()=>setPayAlso(p=>{const n=new Set(p);n.has(o.id)?n.delete(o.id):n.add(o.id);return n;})}),
                  React.createElement('span',{style:{fontFamily:'monospace',fontSize:11,minWidth:120}},o.invoiceNo),React.createElement('span',{style:{minWidth:84}},o.invoiceDate),React.createElement('span',null,'balance ₹'+Math.round(getBalance(o)).toLocaleString('en-IN'))))),
                payAlso.size>0&&React.createElement('button',{className:'btn btn-primary btn-sm',style:{marginTop:8},onClick:()=>{
                  const ids=[payInv.id,...others.filter(o=>payAlso.has(o.id)).map(o=>o.id)];
                  setShowPayModal(false);setPayAlso(new Set());
                  setShowMultiPay({vid:payInv.vendorId,ids,amount:Number(payForm.paidAmount)>0&&Number(payForm.paidAmount)!==getBalance(payInv)?payForm.paidAmount:Math.round(tot*100)/100,date:payForm.paidDate,mode:payForm.mode,ref:payForm.ref});
                }},'Continue — one payment for '+(payAlso.size+1)+' invoices (₹'+Math.round(tot).toLocaleString('en-IN')+') →'));
            })()
          );
        })(),
        payForm.invoiceId!==null&&payForm.editingPaymentId===null&&payForm.fromDailySales&&React.createElement('div',{style:{fontSize:11,color:'var(--text3)',background:'var(--bg3)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:16}},
          '💵 Recorded as Cash from Daily Sales & Exp — no bank statement to match against.'),
        payForm.invoiceId!==null&&payForm.editingPaymentId===null&&!payForm.fromDailySales&&payMode!=='paid'&&(()=>{
          const payInv0=invoices.find(x=>x.id===payForm.invoiceId);const vendorId=payInv0?.vendorId;
          const vendor=vendors.find(v=>v.id===vendorId);const bal0=payInv0?getBalance(payInv0):0;
          // Suggested: description names the vendor, or the amount equals the balance. "All" lists every unmapped debit.
          const free=vpFreeDebits(bankRows,invoices,vendor);
          const suggested=r=>(vendor&&findVendorMatch(r.description,[vendor]))||Math.abs(Number(r.debit)-bal0)<1;
          const q=bankQ.trim().toLowerCase();
          const candidates=free.filter(r=>(bankAll||suggested(r))&&(!q||(String(r.description||'')+' '+(r.refNo||'')+' '+r.transactionDate+' '+r.debit).toLowerCase().includes(q)))
            .sort((a,b)=>(suggested(b)-suggested(a))||(Math.abs(Number(a.debit)-bal0)-Math.abs(Number(b.debit)-bal0))).slice(0,60);
          return React.createElement('div',{style:{marginBottom:16}},
            React.createElement('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}},
              React.createElement('div',{style:{fontSize:11.5,fontWeight:600,color:'var(--text2)',textTransform:'uppercase',letterSpacing:'0.06em'}},'🔗 Match from Bank Statement'),
              React.createElement('div',{style:{display:'flex',gap:6,alignItems:'center'}},
                React.createElement('label',{style:{fontSize:11,display:'flex',gap:4,alignItems:'center',cursor:'pointer'}},React.createElement('input',{type:'checkbox',checked:bankAll,onChange:e=>setBankAll(e.target.checked)}),'All unmapped debits'),
                React.createElement('button',{className:'btn btn-ghost btn-sm',style:{fontSize:10.5,padding:'2px 8px'},onClick:refreshBankRows},'⟳ Refresh'))
            ),
            React.createElement('input',{type:'search',className:'form-control',style:{marginBottom:8,fontSize:12,padding:'6px 10px'},placeholder:'Search bank lines — description, UTR, date or amount',value:bankQ,onChange:e=>setBankQ(e.target.value)}),
            candidates.length===0
              ?React.createElement('div',{style:{fontSize:11.5,color:'var(--text3)',padding:'10px 0'}},bankAll||q?'No unmapped bank debit matches. Upload the bank statement for this month in Bank → Upload, or use ✓ Mark as paid for a cash / other payment.':'No bank line names this vendor or has the same amount (₹'+Math.round(bal0).toLocaleString('en-IN')+'). Tick “All unmapped debits” to pick from every payment, or search above.')
              :React.createElement('div',{style:{maxHeight:140,overflowY:'auto'}},
                  candidates.map(r=>React.createElement('div',{key:r.id,
                    onClick:()=>applyBankMatch(r,payForm.invoiceId),
                    style:{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 10px',border:'1px solid '+(matchedBankRowId===r.id?'var(--green)':'var(--border)'),borderRadius:'var(--r)',marginBottom:6,cursor:'pointer',background:matchedBankRowId===r.id?'rgba(76,175,125,0.08)':'transparent'}
                  },
                    React.createElement('div',null,
                      React.createElement('div',{style:{fontSize:12,color:'var(--text)'}},r.description),
                      React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)'}},r.transactionDate+(r.refNo?' · Ref '+r.refNo:''))
                    ),
                    React.createElement('div',{style:{fontWeight:600,color:'var(--red)',fontSize:12.5}},rupee(Number(r.debit)))
                  ))
                ),
            matchedBankRowId!=null&&React.createElement('div',{style:{fontSize:11,color:'var(--green)',marginTop:4}},'✓ Selected — amount, date and reference filled in below. Change any field if needed.')
          );
        })(),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-98'},'Paid Amount (₹) *'),React.createElement('input',{id:'f-98',type:'number',className:'form-control',value:payForm.paidAmount,onChange:pc('paidAmount'),placeholder:'0'})),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-99'},'Payment Date *'),React.createElement('input',{id:'f-99',type:'date',className:'form-control',value:payForm.paidDate,onChange:pc('paidDate')}))
        ),
        React.createElement('div',{className:'form-row cols2'},
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-100'},'Payment Mode'),React.createElement('select',{id:'f-100',className:'form-control',value:payForm.mode,onChange:pc('mode')},PAY_MODES.map(m=>React.createElement('option',{key:m},m)))),
          // the bank account it was paid from (outlets with more than one) — its Tally bank ledger is used
          (()=>{const A=typeof mbOn==='function'&&mbOn(salonId)&&typeof mbAccounts==='function'?mbAccounts(salonId):[];if(A.length<2||/cash|tds/i.test(String(payForm.mode||'')))return null;
            return React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-100a'},'Paid from'),React.createElement('select',{id:'f-100a',className:'form-control',value:payForm.acct||A[0].id,onChange:pc('acct')},A.map(a=>React.createElement('option',{key:a.id,value:a.id},mbLabel(a)))));})(),
          React.createElement('div',{className:'form-group'},React.createElement('label',{htmlFor:'f-101'},'Reference / UTR No.'),React.createElement('input',{id:'f-101',className:'form-control',value:payForm.ref,onChange:pc('ref'),placeholder:'Transaction ref'}))
        ),
        React.createElement('div',{className:'form-group',style:{marginBottom:14}},React.createElement('label',{htmlFor:'f-102'},'Notes'),React.createElement('input',{id:'f-102',className:'form-control',value:payForm.note,onChange:pc('note'),placeholder:'Optional note'})),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowPayModal(false)},'Cancel'),
          React.createElement('button',{className:'btn btn-success',onClick:savePay},payForm.editingPaymentId!==null?'💾 Update Payment':'✓ Record Payment')
        )
      )
    ),

    // ══════════════════════════════════
    // MODAL — VIEW INVOICE DETAIL
    // ══════════════════════════════════
    showViewModal&&viewInv&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowViewModal(false)},
      React.createElement('div',{className:'modal',style:{width:560},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title',style:{display:'flex',justifyContent:'space-between',alignItems:'center'}},
          React.createElement('span',null,(isPI(viewInv.inv)?'Performa Invoice — ':'Invoice — ')+viewInv.inv.invoiceNo,' ',typeof BillHistoryButton==='function'&&React.createElement(BillHistoryButton,{sid:salonId,inv:viewInv.inv,vendors})),
          isPI(viewInv.inv)
            ?React.createElement('span',{className:'badge '+(isPIOpen(viewInv.inv)?'badge-red':viewInv.inv.piClosed?'badge-gray':'badge-green')},piStatusOf(viewInv.inv))
            :React.createElement('span',{className:`badge ${getBalance(viewInv.inv)<=0?'badge-green':isOverdue(viewInv.inv)?'badge-red':'badge-amber'}`},getBalance(viewInv.inv)<=0?'Cleared':isOverdue(viewInv.inv)?'Overdue':'Pending')
        ),
        React.createElement('div',{style:{background:'var(--bg3)',borderRadius:'var(--r)',padding:14,marginBottom:14}},
          [['Vendor',getVendorName(viewInv.inv.vendorId)],['Invoice No',viewInv.inv.invoiceNo],['Invoice Date',viewInv.inv.invoiceDate],['Due Date',viewInv.inv.dueDate],['Description',viewInv.inv.desc],['Invoice Amount',rupee(Number(viewInv.inv.amount))]].map(([k,v])=>
            React.createElement('div',{key:k,className:'stat-row'},React.createElement('span',{style:{fontSize:12,color:'var(--text3)'}},k),React.createElement('span',{style:{fontSize:12,color:'var(--text)',fontWeight:k==='Invoice Amount'?600:400}},v||'—'))
          ),
          !isPI(viewInv.inv)&&linkedPIFor(viewInv.inv)&&React.createElement('div',{className:'stat-row'},React.createElement('span',{style:{fontSize:12,color:'var(--text3)'}},'Booked Against PI'),React.createElement('span',{style:{fontSize:12,color:'var(--green)'}},linkedPIFor(viewInv.inv).invoiceNo)),
          isPI(viewInv.inv)&&linkingTaxInvoiceFor(viewInv.inv)&&React.createElement('div',{className:'stat-row'},React.createElement('span',{style:{fontSize:12,color:'var(--text3)'}},'Replaced By'),React.createElement('span',{style:{fontSize:12,color:'var(--green)'}},linkedTaxInvoicesFor(viewInv.inv).map(x=>x.invoiceNo).join(', '))),
          isPI(viewInv.inv)&&viewInv.inv.piClosed&&React.createElement('div',{className:'stat-row'},React.createElement('span',{style:{fontSize:12,color:'var(--text3)'}},'Closed'),React.createElement('span',{style:{fontSize:12}},(viewInv.inv.piClosed.reason||'')+(viewInv.inv.piClosed.by?' — '+viewInv.inv.piClosed.by:''))),
          viewInv.inv.attachment&&React.createElement('div',{className:'stat-row'},React.createElement('span',{style:{fontSize:12,color:'var(--text3)'}},'Attachment'),React.createElement('span',{style:{fontSize:12,color:'var(--green)'}},'📎 '+viewInv.inv.attachment))
        ),
        isPI(viewInv.inv)
          ?React.createElement('div',{style:{fontSize:12,color:'var(--text3)',padding:'8px 0 14px'}},'A Performa Invoice isn\'t paid directly — record the payment on the Tax Invoice/Invoice booked against it instead. Do that from the Vendor Sheet\'s Add Invoice flow, linking it to this PI.')
          :React.createElement(React.Fragment,null,
            // Payment history
            React.createElement('div',{style:{marginBottom:14}},
              React.createElement('div',{style:{fontSize:12,fontWeight:600,color:'var(--text2)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:8}},'Payment History'),
              viewInv.inv.payments.length===0
                ?React.createElement('div',{style:{fontSize:12,color:'var(--text3)',padding:'8px 0'}},'No payments recorded yet.')
                :viewInv.inv.payments.map((p)=>
                  React.createElement('div',{key:p.id,style:{background:'rgba(76,175,125,0.08)',border:'1px solid rgba(76,175,125,0.2)',borderRadius:'var(--r)',padding:'10px 12px',marginBottom:6}},
                    React.createElement('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center'}},
                      React.createElement('div',null,
                        React.createElement('div',{style:{fontWeight:600,color:'var(--green)',fontSize:13}},rupee(Number(p.paidAmount))),
                        React.createElement('div',{style:{fontSize:11,color:'var(--text3)',marginTop:2}},p.paidDate+' · '+p.mode+(p.ref?' · Ref: '+p.ref:'')),
                        p.note&&React.createElement('div',{style:{fontSize:11,color:'var(--text2)',marginTop:1}},p.note)
                      ),
                      React.createElement('div',{style:{display:'flex',alignItems:'center',gap:6}},
                        React.createElement('span',{className:'badge badge-green'},'Paid'),
                        payBankCtl(viewInv.id,p),
                        React.createElement('button',{className:'btn btn-ghost btn-sm',style:{padding:'2px 6px',fontSize:10.5},onClick:()=>editPayment(viewInv.id,p.id)},'Edit'),
                        React.createElement('button',{'aria-label':'Delete',className:'btn btn-ghost btn-sm',style:{padding:'2px 6px',fontSize:10.5,color:'var(--red)'},onClick:()=>deletePayment(viewInv.id,p.id)},React.createElement(IconTrash,{size:14}))
                      )
                    )
                  )
                ),
              React.createElement('div',{style:{display:'flex',justifyContent:'space-between',borderTop:'1px solid var(--border)',paddingTop:10,marginTop:6}},
                React.createElement('span',{style:{fontSize:12,color:'var(--text2)'}},'Total Paid: ₹'+getPaid(viewInv.inv).toLocaleString('en-IN')),
                React.createElement('span',{style:{fontSize:13,fontWeight:700,color:getBalance(viewInv.inv)<=0?'var(--green)':'var(--red)'}},getBalance(viewInv.inv)<=0?'Fully Cleared':'Balance: ₹'+getBalance(viewInv.inv).toLocaleString('en-IN'))
              )
            )
          ),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowViewModal(false)},'Close'),
          !isPI(viewInv.inv)&&getBalance(viewInv.inv)>0&&React.createElement('button',{className:'btn btn-success',onClick:()=>{setShowViewModal(false);setPayForm({...BLANK_PAY,invoiceId:viewInv.id,paidAmount:getBalance(viewInv.inv)});setMatchedBankRowId(null);setShowPayModal(true);}},'Record Payment')
        )
      )
    ),

    bulkImportResult&&React.createElement('div',{className:'modal-overlay',onClick:()=>setBulkImportResult(null)},
      React.createElement('div',{className:'modal',style:{width:520,maxHeight:'80vh',overflowY:'auto'},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title'},'Bulk Import Results'),
        React.createElement('div',{style:{display:'flex',gap:10,marginBottom:16}},
          React.createElement('div',{className:'metric-card green',style:{flex:1}},React.createElement('div',{className:'metric-label'},'Imported'),React.createElement('div',{className:'metric-value'},bulkImportResult.added)),
          React.createElement('div',{className:'metric-card '+(bulkImportResult.failed.length?'red':'blue'),style:{flex:1}},React.createElement('div',{className:'metric-label'},'Skipped'),React.createElement('div',{className:'metric-value'},bulkImportResult.failed.length))
        ),
        bulkImportResult.added>0&&React.createElement('div',{style:{fontSize:12.5,color:'var(--green)',marginBottom:14}},'✓ '+bulkImportResult.added+' invoice'+(bulkImportResult.added===1?'':'s')+' added to Invoices & Payments.'),
        bulkImportResult.failed.length>0&&React.createElement('div',{style:{marginBottom:8}},
          React.createElement('div',{style:{fontSize:11,fontWeight:700,color:'var(--text2)',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}},'Rows skipped — fix and re-import just these rows'),
          React.createElement('div',{style:{maxHeight:220,overflowY:'auto'}},
            bulkImportResult.failed.map((msg,i)=>React.createElement('div',{key:i,style:{fontSize:12,color:'var(--text2)',padding:'6px 10px',background:'rgba(255,107,107,0.08)',borderRadius:6,marginBottom:4}},msg))
          )
        ),
        bulkImportResult.added===0&&bulkImportResult.failed.length===0&&React.createElement('div',{style:{fontSize:12.5,color:'var(--text3)'}},'No rows found in that file — make sure Vendor Name and the sheet\'s first row of headers match the template.'),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-primary',onClick:()=>setBulkImportResult(null)},'Close')
        )
      )
    ),

    // ── BULK DELETE CONFIRM MODAL (Invoices & Payments) ──
    showBulkDeleteConfirm&&React.createElement('div',{className:'modal-overlay',onClick:()=>setShowBulkDeleteConfirm(false)},
      React.createElement('div',{className:'modal',style:{width:440},onClick:e=>e.stopPropagation()},
        React.createElement('div',{className:'modal-title',style:{color:'var(--red)'}},'🗑 Delete '+bulkSelectedIds.size+' Invoice'+(bulkSelectedIds.size===1?'':'s')),
        React.createElement('div',{style:{fontSize:13,color:'var(--text2)',lineHeight:1.7,marginBottom:16}},
          'Delete the '+bulkSelectedIds.size+' selected invoice'+(bulkSelectedIds.size===1?'':'s')+'? ',
          React.createElement('span',{style:{color:'var(--red)',fontWeight:500}},'Any payments recorded against them will be removed too.'),
          ' You\'ll get a few seconds to Undo right after.'
        ),
        React.createElement('div',{className:'modal-actions'},
          React.createElement('button',{className:'btn btn-ghost',onClick:()=>setShowBulkDeleteConfirm(false)},'Cancel'),
          React.createElement('button',{className:'btn btn-danger',onClick:()=>{bulkDeleteInvoices();setShowBulkDeleteConfirm(false);}},'Yes, Delete '+bulkSelectedIds.size)
        )
      )
    )
  );
}

// ── Fixed Assets — a read-only register, not its own data entry screen. Every row here is a
// Vendor invoice booked with Category = "Fixed Assets"; the only way to add, edit, or remove an
// entry is from the Vendors tab itself (via onNavTab), so this can never drift out of sync with
// what's actually on file there. Payment status/balance are pulled from the same invoice record
// Vendors already tracks, so a payment recorded there shows up here automatically too. ──
// ── Tally Export — turns Vendor invoices and Bank Statement rows into Tally's own native XML
// import format (the same one every paid Excel/Tally connector produces under the hood), plus a
// plain CSV reference template. See the big comment block above buildTallyMastersXml for the
// full rationale on why XML (not XLS) is the reliable route, and why a true always-on connector
// isn't something a single downloadable HTML file can be. ──
// ── Bank Payment File — turns Salary Working, Incentive Working, and outstanding Vendor
// invoices into a downloadable Bulk NEFT/RTGS/IMPS payment file, ready for direct upload to a
// bank's corporate/net-banking bulk-payment portal. Uses the common column set most Indian
// banks' bulk upload accepts (Payment Type, Beneficiary Name/Account/IFSC, Amount, Debit
// Account, Remarks, Email, Mobile) — the exact column ORDER and any extra bank-specific header
// row can vary bank to bank and does change over time, so this is the reliable common core, not
// a guarantee every bank accepts it byte-for-byte. Always do one small test batch with your bank
// the first time before a full run. Saved as CSV, not XLSX — that's what most bank portals
// actually ask for. ──
const BANK_LAYOUT_FIELDS={paymentType:'Payment Type',name:'Beneficiary Name',account:'Beneficiary Account Number',ifsc:'IFSC Code',
  amount:'Amount',amount2:'Amount (2 decimals)',debit:'Debit Account Number',email:'Email',mobile:'Mobile',remarks:'Remarks',
  dateDmy:'Value Date (DD/MM/YYYY)',dateIso:'Value Date (YYYY-MM-DD)',code:'Employee / Vendor Code',blank:'(Blank column)',fixed:'(Fixed text)'};
const BANK_LAYOUT_DEFAULT_COLS=['paymentType','name','account','ifsc','amount','debit','email','mobile','remarks'];
// Ready templates for more banks: the column set commonly used in each bank's corporate bulk NEFT/RTGS upload.
// Not checked against each bank's current spec: compare with the bank's sample before the first full run (or
// upload the sample under Master → outlet → Bank accounts → Bank's own template).
const BANK_PRESET_COLS={
  'Yes Bank':['paymentType','debit','name','account','ifsc','amount','dateDmy','remarks','email','mobile'],
  'IndusInd Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks','email','mobile'],
  'Federal Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks','email','mobile'],
  'RBL Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks','email','mobile'],
  'AU Small Finance Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks','email','mobile'],
  'Bandhan Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks'],
  'IDBI Bank':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Bank of Baroda':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Punjab National Bank':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Canara Bank':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Union Bank of India':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Bank of India':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Indian Bank':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Central Bank of India':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'Indian Overseas Bank':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'UCO Bank':['name','account','ifsc','amount','paymentType','debit','dateDmy','remarks'],
  'South Indian Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks'],
  'Karur Vysya Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks'],
  'City Union Bank':['paymentType','name','account','ifsc','amount','debit','dateDmy','remarks'],
  'Standard Chartered':['paymentType','debit','name','account','ifsc','amount','dateDmy','remarks','email'],
  'HSBC':['paymentType','debit','name','account','ifsc','amount','dateDmy','remarks','email'],
  'DBS Bank':['paymentType','debit','name','account','ifsc','amount','dateDmy','remarks','email'],
};
function bankPresetLayout(bank){const c=BANK_PRESET_COLS[bank];if(!c)return null;
  return{cols:c.map(f=>({field:f,header:BANK_LAYOUT_FIELDS[f].replace(' (DD/MM/YYYY)','')})),headerRow:true,sep:',',typeCodes:false,ext:'csv',preset:bank};}
function BankLayoutEditor({layout,onChange}){
  const h=React.createElement;
  const cols=layout.cols;
  const set=(i,patch)=>onChange({...layout,cols:cols.map((c,j)=>j===i?{...c,...patch}:c)});
  const move=(i,d)=>{const j=i+d;if(j<0||j>=cols.length)return;const n=cols.slice();const t=n[i];n[i]=n[j];n[j]=t;onChange({...layout,cols:n});};
  return h('div',{className:'card',style:{marginBottom:16}},
    h('div',{className:'card-title'},'Your bank’s file layout'),
    h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:10,lineHeight:1.6}},'Set the columns exactly as your bank’s bulk-upload sample shows them — order, header names, separator. Saved for this outlet. Do one small test batch with the bank the first time.'),
    cols.map((c,i)=>h('div',{key:i,style:{display:'flex',gap:6,alignItems:'center',marginBottom:6,flexWrap:'wrap'}},
      h('span',{style:{width:22,fontSize:11,color:'var(--text3)'}},i+1),
      h('select',{className:'form-control',style:{width:210},value:c.field,onChange:e=>set(i,{field:e.target.value,header:e.target.value==='fixed'?'':BANK_LAYOUT_FIELDS[e.target.value]})},
        Object.keys(BANK_LAYOUT_FIELDS).map(f=>h('option',{key:f,value:f},BANK_LAYOUT_FIELDS[f]))),
      h('input',{className:'form-control',style:{flex:1,minWidth:160},value:c.header,placeholder:c.field==='fixed'?'Text to put in every row':'Header name',onChange:e=>set(i,{header:e.target.value})}),
      h('button',{className:'btn btn-ghost btn-sm',title:'Move up',onClick:()=>move(i,-1)},'↑'),
      h('button',{className:'btn btn-ghost btn-sm',title:'Move down',onClick:()=>move(i,1)},'↓'),
      h('button',{className:'btn btn-ghost btn-sm',title:'Remove',onClick:()=>{if(!window.confirm('Remove this column from the file layout?'))return;onChange({...layout,cols:cols.filter((_,j)=>j!==i)});}},'✕'))),
    h('div',{style:{display:'flex',gap:14,alignItems:'center',flexWrap:'wrap',marginTop:8,fontSize:12.5,color:'var(--text2)'}},
      h('button',{className:'btn btn-ghost btn-sm',onClick:()=>onChange({...layout,cols:[...cols,{field:'blank',header:''}]})},'+ Add column'),
      h('label',{style:{display:'flex',gap:6,alignItems:'center'}},h('input',{type:'checkbox',checked:!!layout.headerRow,onChange:e=>onChange({...layout,headerRow:e.target.checked})}),'Header row'),
      h('label',{style:{display:'flex',gap:6,alignItems:'center'}},h('input',{type:'checkbox',checked:!!layout.typeCodes,onChange:e=>onChange({...layout,typeCodes:e.target.checked})}),'Payment type as N / R / I'),
      h('label',{style:{display:'flex',gap:6,alignItems:'center'}},'Separator',
        h('select',{className:'form-control',style:{width:'auto'},value:layout.sep,onChange:e=>onChange({...layout,sep:e.target.value})},
          [[',','Comma ,'],['|','Pipe |'],['~','Tilde ~'],['tab','Tab'],[';','Semicolon ;']].map(o=>h('option',{key:o[0],value:o[0]},o[1])))),
      h('label',{style:{display:'flex',gap:6,alignItems:'center'}},'File',
        h('select',{className:'form-control',style:{width:'auto'},value:layout.ext,onChange:e=>onChange({...layout,ext:e.target.value})},
          ['csv','txt'].map(o=>h('option',{key:o,value:o},'.'+o)))),
      h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{if(confirm('Reset the layout to the standard columns?'))onChange({cols:BANK_LAYOUT_DEFAULT_COLS.map(f=>({field:f,header:BANK_LAYOUT_FIELDS[f]})),headerRow:true,sep:',',typeCodes:false,ext:'csv'});}},'Reset'))
  );
}
function BankPaymentSheet({period,salon,onNavTab}={}){
  const salonId=salon?.id;
  const {success,error:bpError,info}=useToast();
  const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const today=new Date();
  const initCal=periodToCalendar(period);
  const [selMonth,setSelMonth]=useState(initCal?initCal.month:today.getMonth());
  const [selYear,setSelYear]=useState(initCal?initCal.year:today.getFullYear());
  useEffect(()=>{const cal=periodToCalendar(period);if(cal){setSelMonth(cal.month);setSelYear(cal.year);}},[period&&period.mi,period&&period.fy]);

  const [subTab,setSubTab]=useState('all');
  // ── Bank selector — a single generic template genuinely doesn't work identically across banks
  // (confirmed from each bank's own published bulk-upload documentation, not assumption):
  //  • HDFC Bank (ENet/CBX) — publishes SEPARATE file structures for beneficiaries who hold an
  //    account WITHIN HDFC Bank (no IFSC needed) vs at OTHER banks (IFSC required) — so this
  //    screen now generates two separate files for HDFC, split automatically by each payee's IFSC.
  //  • ICICI Bank (CIB) — ICICI's own published "File Format for Bulk Upload in CIB" spec is a
  //    FIXED-WIDTH positional file (exact character positions/lengths per field), not a simple
  //    comma-separated file — a CSV won't be accepted as-is; the exact field layout needs to come
  //    from your RM/CIB admin, since it isn't uniformly published.
  //  • State Bank of India (CINB Vyapaar/Vistaar) — SBI's bulk upload supports single-debit/
  //    multiple-credit files, but production uploads are typically required to be ENCRYPTED
  //    (symmetric or PKI keys) before submission — a plain file's content can still be correct,
  //    but it will likely need encrypting through SBI-provided tools first.
  //  • Axis Bank, Kotak Mahindra Bank, Other — no verified bank-specific structural difference
  //    found; these use the same common Bulk NEFT/RTGS format as before. ──
  const [bankChoice,setBankChoiceRaw]=useState(()=>{try{return cachedLocalGet(outletKey('salonos_bank_payment_bank',salon?.id))||'Generic';}catch(e){return'Generic';}});
  const setBankChoice=(b)=>{setBankChoiceRaw(b);safeLocalSet(outletKey('salonos_bank_payment_bank',salonId),b);};
  const BANK_NOTES={
    'HDFC Bank':'HDFC\u2019s ENet/CBX portal uses separate file structures for beneficiaries within HDFC Bank (no IFSC needed) vs at other banks (IFSC required). This screen generates both files separately below \u2014 upload each to the matching section in ENet.',
    'ICICI Bank':'ICICI\u2019s own published CIB bulk-upload spec is a FIXED-WIDTH positional file (exact character positions per field), not a simple CSV \u2014 the file below almost certainly won\u2019t upload as-is. Get the exact field-position layout from your RM or CIB admin before relying on this.',
    'State Bank of India':'SBI\u2019s CINB (Vyapaar/Vistaar) bulk upload typically requires the file to be ENCRYPTED (symmetric or PKI keys) before submission. The content below is correct, but it will likely need encrypting through SBI-provided tools first \u2014 check with your branch/RM.',
    'IDFC First Bank':'IDFC FIRST Bank bulk-payment Excel (.xlsx) in the bank’s own template: row 1 headers, row 2 the bank’s instructions, payments from row 3. Transaction Type is IFT for IDFC FIRST beneficiaries (IFSC starting IDFB), else NEFT / RTGS by amount; date DD/MM/YYYY; currency INR. Custom Info 1–3 carry what the payment is for, the employee / vendor code and the outlet.',
    'Axis Bank':'No verified Axis-specific structural difference from the common Bulk NEFT/RTGS format \u2014 same caveat as always: confirm column order with Axis before a full batch.',
    'Kotak Mahindra Bank':'No verified Kotak-specific structural difference from the common Bulk NEFT/RTGS format \u2014 same caveat as always: confirm column order with Kotak before a full batch.',
    'Generic':'Uses the common Bulk NEFT/RTGS format most Indian banks\u2019 portals accept as a starting point. Column order and any extra header row your specific bank wants can vary \u2014 confirm before a full batch.',
    ...Object.fromEntries(Object.keys(BANK_PRESET_COLS).map(b=>[b,'Ready template with the columns commonly used for '+b+' bulk NEFT/RTGS upload: '+bankPresetLayout(b).cols.map(c=>c.header).join(', ')+'. Not checked against '+b+'’s current file spec — compare with the bank’s sample before the first full run, or upload the sample in Master → outlet → Bank accounts.'])),
    'Custom layout':'Your own column layout, set below to match your bank’s bulk-upload sample exactly (columns, order, header names, separator, N/R/I codes). Saved for this outlet.',
  };
  const [paymentMode,setPaymentMode]=useState('Auto');
  // RTGS is for ₹2,00,000 and above (no upper limit); NEFT has had no minimum or maximum since
  // 2019 but is the conventional choice below the RTGS threshold. When Payment Mode is set to
  // Auto, each payment gets NEFT or RTGS decided by its own amount rather than one mode applied
  // to the whole batch — IMPS is never auto-selected (that's a deliberate choice, not amount-based).
  const RTGS_THRESHOLD=200000;
  const paymentTypeFor=(amt)=>paymentMode==='Auto'?(Number(amt)>=RTGS_THRESHOLD?'RTGS':'NEFT'):paymentMode;
  const [debitAccount,setDebitAccount]=useState(salon?.bankAccountNo||'');
  useEffect(()=>{setDebitAccount(salon?.bankAccountNo||'');},[salonId]);
  const [valueDate,setValueDate]=useState(localTodayIso());
  // ── Custom layout (automation phase 3) — for a bank whose exact bulk-upload format isn't one
  // of the above: pick the columns, their order and header names, separator and payment-type
  // codes, once per outlet (kv salonos_bank_payment_layout_outlet_<id>). ──
  const LAYOUT_KEY=outletKey('salonos_bank_payment_layout',salonId);
  const [layout,setLayout]=useState(()=>{try{const v=JSON.parse(cachedLocalGet(LAYOUT_KEY)||'null');if(v&&Array.isArray(v.cols))return v;}catch(e){}
    return{cols:BANK_LAYOUT_DEFAULT_COLS.map(f=>({field:f,header:BANK_LAYOUT_FIELDS[f]})),headerRow:true,sep:',',typeCodes:false,ext:'csv'};});
  const saveLayout=(next)=>{setLayout(next);safeLocalSet(LAYOUT_KEY,JSON.stringify(next));
    // The account paid from has its own template (Master → Bank accounts): keep it there too.
    if(payFrom&&typeof mbRaw==='function'){const raw=mbRaw(salonId);const a=(typeof mbFind==='function'&&mbFind(salonId,payFrom))||{};if(a.payFormat==='Custom layout'){const has=raw.some(x=>x.id===payFrom);mbSaveRaw(salonId,has?raw.map(x=>x.id===payFrom?{...x,payLayout:next}:x):[...raw,{id:payFrom,payLayout:next}]);}}};
  // Pay from: one of the outlet's bank accounts — its account number is the Debit Account, its file format / template is used.
  const payAccts=typeof mbAccounts==='function'?mbAccounts(salonId):[];
  const [payFrom,setPayFrom]=useState('');
  // One account with its own format (or the Primary has one): use it straight away.
  useEffect(()=>{const a=payAccts.find(x=>x.payFormat)||null;if(a&&(payAccts.length===1||a.primary))pickPayFrom(a.id);},[salonId]);
  const pickPayFrom=id=>{setPayFrom(id);const a=payAccts.find(x=>x.id===id);if(!a)return;if(a.accountNo)setDebitAccount(String(a.accountNo));
    if(a.payFormat){setBankChoice(a.payFormat);if(a.payFormat==='Custom layout'&&a.payLayout&&Array.isArray(a.payLayout.cols)){setLayout(a.payLayout);safeLocalSet(LAYOUT_KEY,JSON.stringify(a.payLayout));}}};

  const [refreshTick,setRefreshTick]=useState(0);
  const doRefresh=()=>setRefreshTick(t=>t+1);

  const swReady=salaryAttendanceReady(salonId,selYear,selMonth);
  const swData=useMemo(()=>swReady?swWorkingsFor(salonId,selYear,selMonth):[],[salonId,selYear,selMonth,refreshTick,swReady]);
  const incData=useMemo(()=>incWorkingsFor(salonId,selYear,selMonth),[salonId,selYear,selMonth,refreshTick]);
  const vendors=useMemo(()=>loadVendors(salonId),[salonId,refreshTick]);
  const invoices=useMemo(()=>loadVendorInvoices(salonId).filter(inv=>inv.docNature!=='Performa Invoice'),[salonId,refreshTick]);
  const paidOfInv=(inv)=>(inv.payments||[]).reduce((s,p)=>s+(Number(p.paidAmount)||0),0);
  const vendorRows=useMemo(()=>invoices.filter(inv=>!invoiceNeedsApproval(inv,salonId)).map(inv=>{ // bills awaiting approval can't go in a payment file
    const bal=Math.round((Number(inv.amount)||0)-paidOfInv(inv));
    const v=vendors.find(x=>x.id===inv.vendorId);
    return{invId:inv.id||inv.invoiceNo,invoiceNo:inv.invoiceNo,balance:bal,vendor:v,desc:inv.desc||inv.category||'',due:toISO(inv.dueDate)||''};
  }).filter(r=>r.balance>0&&r.vendor),[invoices,vendors]);

  // ── Salary rows ──
  const salaryEligible=swData.filter(e=>e.status==='Active'&&Number(e.net)>0);
  const [selSalary,setSelSalary]=useState(new Set());
  useEffect(()=>{setSelSalary(new Set());},[selYear,selMonth,salonId]);
  const [salaryAmt,setSalaryAmt]=useState({});
  const salaryAmtFor=(e)=>salaryAmt[e.id]!=null?salaryAmt[e.id]:e.net;

  // ── Incentive rows ──
  const incEligible=incData.filter(e=>Number(e.totalInc)>0);
  const [selIncentive,setSelIncentive]=useState(new Set());
  useEffect(()=>{setSelIncentive(new Set());},[selYear,selMonth,salonId]);
  const [incAmt,setIncAmt]=useState({});
  const incAmtFor=(e)=>incAmt[e.id]!=null?incAmt[e.id]:e.totalInc;

  // ── Vendor rows ──
  const [selVendor,setSelVendor]=useState(new Set());
  useEffect(()=>{setSelVendor(new Set());},[salonId,refreshTick]);
  // Payables & Checks → 💸 Payment run (js/82): open on Vendor with those bills ticked.
  useEffect(()=>{const p=typeof BPAY_PICK_ONCE!=='undefined'?BPAY_PICK_ONCE:null;if(!p||p.sid!==salonId)return;BPAY_PICK_ONCE=null;const ok=new Set(vendorRows.map(r=>r.invId));setSubTab('vendor');setSelVendor(new Set(p.ids.filter(id=>ok.has(id))));},[salonId,vendorRows]);
  const [vendorAmt,setVendorAmt]=useState({});
  const vendorAmtFor=(r)=>vendorAmt[r.invId]!=null?vendorAmt[r.invId]:r.balance;
  // One bank transfer per vendor: the ticked invoices of a vendor go as ONE line (total amount, all
  // invoice nos. in the remarks) instead of a separate transfer per invoice.
  const [combineVendor,setCombineVendor]=useState(true);

  // ── Other payments (rent, deposits, refunds, contractors … anyone who is not a vendor or employee) — kept for this outlet ──
  const OTHER_KEY=outletKey('salonos_bank_other_payees',salonId);
  const readOthers=()=>{try{const v=JSON.parse(cachedLocalGet(OTHER_KEY)||'[]');return Array.isArray(v)?v:[];}catch(e){return[];}};
  const [others,setOthersRaw]=useState(readOthers);
  useEffect(()=>{setOthersRaw(readOthers());},[salonId]);
  const setOthers=n=>{setOthersRaw(n);safeLocalSet(OTHER_KEY,JSON.stringify(n));};
  const [otherForm,setOtherForm]=useState(null);
  const [selOther,setSelOther]=useState(new Set());
  // ── All payments in ONE file: Salary + Incentive + Vendor + Other, ticked by hand or by what is due ──
  const [fileTick,setFileTick]=useState(0);
  const payouts=useMemo(()=>typeof rcLoadPayouts==='function'?rcLoadPayouts(salonId):[],[salonId,refreshTick,fileTick]);
  const bpSet=(typeof outletSettings==='function'?outletSettings(salonId):null)||salon||{};
  const dueIn=day=>localIsoOf(new Date(selYear,selMonth+1,Math.min(Math.max(Number(day)||7,1),28)));
  const fileOf=f=>payouts.filter(f).map(p=>p.valueDate||String(p.at||'').slice(0,10)).sort().pop()||'';
  const empRow=(e,kind)=>{const sal=kind==='salary';return{id:(sal?'S|':'I|')+e.id,kind,kindLabel:sal?'Salary':'Incentive',name:e.name,disp:e.name,accountHolder:e.accountHolder,bankName:e.bankName,accountNo:e.accountNo,ifsc:e.ifsc,email:e.email||'',phone:e.phone||e.mobile||'',
    amount:Math.round(Number(sal?e.net:e.totalInc)||0),__remarks:(sal?'Salary ':'Incentive ')+MONTHS[selMonth]+' '+selYear,__code:e.empCode||e.code||e.id,empId:e.id,
    due:dueIn(sal?bpSet.salaryDueDay:(bpSet.incentiveDueDay||10)),inFile:fileOf(p=>p.kind===kind&&String(p.empId)===String(e.id)&&p.year===selYear&&p.month===selMonth)};};
  const otherRows=others.map(o=>({...o,id:'O|'+o.id,kind:'other',kindLabel:'Other',disp:o.name+(o.remarks?' · '+o.remarks:''),amount:Math.round(Number(o.amount)||0),__remarks:o.remarks||'Payment',__code:'',otherId:o.id,due:o.dueDate||'',
    inFile:fileOf(p=>p.kind==='other'&&String(p.otherId)===String(o.id)&&(!o.since||String(p.at||'')>=o.since))}));
  const allRows=[...salaryEligible.map(e=>empRow(e,'salary')),...incEligible.map(e=>empRow(e,'incentive')),
    ...vendorRows.map(r=>({id:'V|'+r.invId,kind:'vendor',kindLabel:'Vendor',name:r.vendor.name,disp:r.vendor.name+' · Inv# '+(r.invoiceNo||'—'),accountHolder:r.vendor.accountHolder,bankName:r.vendor.bankName,accountNo:r.vendor.accountNo,ifsc:r.vendor.ifsc,email:r.vendor.email||'',phone:r.vendor.phone||r.vendor.mobile||'',
      amount:r.balance,__remarks:'Payment against Inv# '+(r.invoiceNo||'—'),__code:r.vendor.id,vendorId:r.vendor.id,invIds:[r.invId],invoiceNo:r.invoiceNo||'—',due:r.due,inFile:fileOf(p=>p.kind==='vendor'&&(p.invIds||[]).includes(r.invId))})),
    ...otherRows];
  const [allKinds,setAllKinds]=useState({salary:true,incentive:true,vendor:true,other:true});
  const allEligible=allRows.filter(x=>allKinds[x.kind]);
  const [selAll,setSelAll]=useState(new Set());
  useEffect(()=>{setSelAll(new Set());},[selYear,selMonth,salonId]);
  const [allAmt,setAllAmt]=useState({});
  const [dueBy,setDueBy]=useState(localTodayIso());
  const payable=x=>!!(x.bankName&&x.accountNo&&x.ifsc)&&Number(x.amount)>0;
  // Due: salary / incentive of the month by the outlet's due day, vendor bills by their due date, other payments by
  // theirs (or none) — and not already put in a payment file.
  const dueRows=allEligible.filter(x=>payable(x)&&!x.inFile&&(x.due?x.due<=dueBy:x.kind==='other'));

  const hasBank=(x)=>!!(x.bankName&&x.accountNo&&x.ifsc);

  const toggle=(setFn)=>(id)=>setFn(prev=>{const n=new Set(prev);if(n.has(id))n.delete(id);else n.add(id);return n;});

  const rowsFor=(tab)=>{
    if(tab==='all')return{eligible:allEligible,selected:selAll,amtFor:x=>allAmt[x.id]!=null?allAmt[x.id]:x.amount};
    if(tab==='other')return{eligible:otherRows,selected:selOther,amtFor:x=>x.amount};
    if(tab==='salary')return{eligible:salaryEligible,selected:selSalary,amtFor:salaryAmtFor};
    if(tab==='incentive')return{eligible:incEligible,selected:selIncentive,amtFor:incAmtFor};
    return{eligible:vendorRows,selected:selVendor,amtFor:vendorAmtFor};
  };

  const generateFile=(tab)=>{
    const {eligible,selected,amtFor:amtFor0}=rowsFor(tab);
    const amtFor=x=>x.__merged?x.amount:amtFor0(x);
    const withBank=eligible.filter(x=>tab==='vendor'?hasBank(x.vendor):hasBank(x));
    const missingBank=eligible.length-withBank.length;
    if((tab==='all'||tab==='other')&&!selected.size){bpError('Tick the payments to put in the file (or use “Tick what is due”).');return;}
    let chosen=(selected.size>0?withBank.filter(x=>selected.has(tab==='vendor'?x.invId:x.id)):withBank);
    // One file for everything: the ticked bills of one vendor still go as one transfer when “One transfer per vendor” is on.
    if(tab==='all'&&combineVendor){const by=new Map();const out=[];chosen.forEach(x=>{if(x.kind!=='vendor'){out.push(x);return;}const a=Math.round(Number(amtFor0(x))||0);const g=by.get(String(x.vendorId));
      if(g){g.amount+=a;g.invoiceNos.push(x.invoiceNo);g.invIds.push(...x.invIds);g.__remarks='Payment against Inv# '+g.invoiceNos.join(', ');}else{const n={...x,__merged:true,amount:a,invoiceNos:[x.invoiceNo],invIds:[...x.invIds]};by.set(String(x.vendorId),n);out.push(n);}});chosen=out;}
    if(tab==='vendor'&&combineVendor){
      const by=new Map();
      chosen.forEach(x=>{const k=String(x.vendor.id);const g=by.get(k);
        if(g){g.amount+=Math.round(Number(amtFor0(x))||0);g.invoiceNos.push(x.invoiceNo||'—');g.invIds.push(x.invId);}
        else by.set(k,{__merged:true,vendor:x.vendor,invId:'V-'+k,amount:Math.round(Number(amtFor0(x))||0),invoiceNos:[x.invoiceNo||'—'],invIds:[x.invId]});});
      chosen=[...by.values()].map(g=>({...g,invoiceNo:g.invoiceNos.join(', ')}));
    }
    if(!chosen.length){bpError('Nothing to include — select at least one payee with complete bank details.');return;}
    if(!debitAccount){bpError('Enter the Debit Account Number (this outlet\'s own bank account) before generating the file.');return;}
    const label=tab==='salary'?'Salary':tab==='incentive'?'Incentive':tab==='all'?'AllPayments':tab==='other'?'OtherPayments':'VendorPayments';
    if(!bankFileApprovalOk(salon&&salon.id,chosen.reduce((t,x)=>t+(Math.round(Number(amtFor(x))||0)),0),chosen.length,label+' '+(valueDate||'')))return;
    // Remember each payout in this file, so Reconcile (js/72) matches the bank debit to it exactly.
    try{if(typeof rcRecordPayouts==='function')rcRecordPayouts(salonId,chosen.map(x=>{const bank=tab==='vendor'?x.vendor:x;const k=tab==='all'||tab==='other'?x.kind:tab;const emp=k==='salary'||k==='incentive';
      return{kind:k,amount:Math.round(Number(amtFor(x))||0),name:bank.accountHolder||bank.name||'',ifsc:String(bank.ifsc||'').toUpperCase().trim(),acct:String(bank.accountNo||'').replace(/\s/g,''),
        vendorId:k==='vendor'?(tab==='vendor'?x.vendor.id:x.vendorId):'',invIds:k==='vendor'?(x.invIds||[x.invId]).filter(i=>i&&!String(i).startsWith('V-')):[],empId:emp?((tab==='all'?x.empId:x.id)||''):'',
        otherId:k==='other'?(x.otherId||''):'',what:k==='other'?(x.__remarks||'Other payment'):'',year:emp?selYear:null,month:emp?selMonth:null,valueDate:valueDate||''};}));setFileTick(t=>t+1);}catch(e){}
    const outletTag=salon?salon.name.split('—')[0].trim().replace(/\s+/g,''):'Outlet';
    const remarksFor=(x)=>x.__remarks?x.__remarks:tab==='salary'?'Salary '+MONTHS[selMonth]+' '+selYear:tab==='incentive'?'Incentive '+MONTHS[selMonth]+' '+selYear:'Payment against Inv# '+(x.invoiceNo||'—');
    if(tab==='vendor'&&combineVendor&&chosen.some(x=>x.invoiceNos&&x.invoiceNos.length>1))
      info('Invoices of the same vendor are combined into one transfer — after the bank pays, record it on Vendors with “💳 Pay Vendor” (tick the same invoices) and link it to the bank line.');
    const rowFor=(x,withIfsc)=>{
      const bank=tab==='vendor'?x.vendor:x;
      const name=bank.accountHolder||bank.name;
      const amt=Math.round(Number(amtFor(x))||0);
      const cells=withIfsc
        ?[paymentTypeFor(amt),name,bank.accountNo,bank.ifsc,amt,debitAccount,bank.email||'',bank.phone||bank.mobile||'',remarksFor(x)]
        :[name,bank.accountNo,amt,debitAccount,remarksFor(x)]; // HDFC within-bank: no Payment Type/IFSC needed
      return cells.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',');
    };
    const writeCsv=(rows,hdr,suffix)=>{
      const csv=[hdr.map(h=>'"'+h+'"').join(','),...rows].join('\n');
      downloadTextFile('\uFEFF'+csv,'BankPayment_'+label+'_'+outletTag+suffix+'_'+valueDate+'.csv','text/csv;charset=utf-8');
    };
    const modeSummary=(rows)=>{
      if(paymentMode!=='Auto')return paymentMode;
      const neft=rows.filter(x=>paymentTypeFor(Math.round(Number(amtFor(x))||0))==='NEFT').length;
      const rtgs=rows.length-neft;
      return 'Auto — '+neft+' NEFT, '+rtgs+' RTGS (₹'+RTGS_THRESHOLD.toLocaleString('en-IN')+'+)';
    };
    const ownLayout=layout;
    if(bankChoice==='Custom layout'||BANK_PRESET_COLS[bankChoice]){
      const layout=BANK_PRESET_COLS[bankChoice]?bankPresetLayout(bankChoice):ownLayout;
      const sep=layout.sep==='tab'?'\t':layout.sep||',';
      const q=v=>{const s=String(v==null?'':v);return(s.indexOf(sep)!==-1||/["\n]/.test(s))?'"'+s.replace(/"/g,'""')+'"':s;};
      const dmy=valueDate?valueDate.split('-').reverse().join('/'):'';
      const valueFor=(x,f)=>{
        const bank=tab==='vendor'?x.vendor:x;const amt=Math.round(Number(amtFor(x))||0);const pt=paymentTypeFor(amt);
        switch(f){
          case'paymentType':return layout.typeCodes?(pt==='RTGS'?'R':pt==='IMPS'?'I':'N'):pt;
          case'name':return bank.accountHolder||bank.name;
          case'account':return bank.accountNo;
          case'ifsc':return bank.ifsc;
          case'amount':return amt;
          case'amount2':return amt.toFixed(2);
          case'debit':return debitAccount;
          case'email':return bank.email||'';
          case'mobile':return bank.phone||bank.mobile||'';
          case'remarks':return remarksFor(x);
          case'dateDmy':return dmy;
          case'dateIso':return valueDate;
          case'code':return tab==='vendor'?(x.vendor.id||''):(x.__code||x.id||'');
          default:return'';
        }
      };
      const lines=chosen.map(x=>layout.cols.map(c=>c.field==='fixed'?q(c.header):q(valueFor(x,c.field))).join(sep));
      if(layout.headerRow)lines.unshift(layout.cols.map(c=>c.field==='fixed'?'':q(c.header)).join(sep));
      downloadTextFile((layout.ext==='csv'?'﻿':'')+lines.join('\r\n'),'BankPayment_'+label+'_'+outletTag+'_'+valueDate+'.'+(layout.ext||'csv'),layout.ext==='csv'?'text/csv;charset=utf-8':'text/plain;charset=utf-8');
      success(chosen.length+' payment(s) exported in '+(layout.preset?'the '+layout.preset+' template':'your custom layout')+' ('+modeSummary(chosen)+', total ₹'+chosen.reduce((s,x)=>s+(Math.round(Number(amtFor(x))||0)),0).toLocaleString('en-IN')+').'+(missingBank?' '+missingBank+' payee(s) were skipped — missing bank details.':''));
      return;
    }
    // IDFC FIRST Bank — the bank's own .xlsx template (headers + instruction row, data from row 3).
    if(bankChoice==='IDFC First Bank'){
      const H=['Beneficiary Name','Beneficiary Account Number','IFSC','Transaction Type','Debit Account Number','Transaction Date','Amount','Currency','Beneficiary Email ID','Remarks','Custom Header – 1','Custom Header – 2','Custom Header – 3','Custom Header – 4','Custom Header – 5'];
      const HELP=['Enter beneficiary name.\nMANDATORY','Enter beneficiary account number. \nThis can be IDFC FIRST Bank account or other Bank account.\nMANDATORY','Enter beneficiary bank IFSC code. Required only for Inter bank (NEFT/RTGS) payment.','Enter payment type:\nIFT - Within Bank payment\nNEFT - Inter-Bank(NEFT) payment\nRTGS - Inter-Bank(RTGS) payment\nMANDATORY','Enter debit account number. This should be IDFC FIRST Bank account only. User should have access to do transaction on this account',"Enter transaction value date. Should be today's date or future date.\nMANDATORY\nDD/MM/YYYY format",'Enter payment amount.\nMANDATORY','Enter transaction currency. Should be INR only.\nMANDATORY','Enter beneficiary email id\nOPTIONAL','Enter remarks\nOPTIONAL','Credit Advice:\nEnter Custom Info -1\nNote: Header label is editable in Row 1\nOPTIONAL','Credit Advice:\nEnter Custom Info -2\nNote: Header label is editable in Row 1\nOPTIONAL','Credit Advice:\nEnter Custom Info -3\nNote: Header label is editable in Row 1\nOPTIONAL','Credit Advice:\nEnter Custom Info -4\nNote: Header label is editable in Row 1\nOPTIONAL','Credit Advice:\nEnter Custom Info -5\nNote: Header label is editable in Row 1\nOPTIONAL'];
      const dmy=valueDate?valueDate.split('-').reverse().join('/'):'';
      const outletName=salon?salon.name.split('—')[0].trim():'';
      const data=chosen.map(x=>{
        const bank=tab==='vendor'?x.vendor:x;
        const amt=Math.round(Number(amtFor(x))||0);
        const ifsc=String(bank.ifsc||'').toUpperCase().trim();
        const pt=paymentTypeFor(amt);
        const type=ifsc.startsWith('IDFB')?'IFT':(pt==='RTGS'?'RTGS':'NEFT');
        const code=tab==='vendor'?(x.vendor.id||''):(x.__code||x.empId||x.code||x.id||'');
        return[bank.accountHolder||bank.name,String(bank.accountNo||'').trim(),ifsc,type,String(debitAccount).trim(),dmy,amt,'INR',bank.email||'',remarksFor(x).slice(0,60),
          remarksFor(x),code,outletName,'',''];
      });
      const ws=XLSX.utils.aoa_to_sheet([H,HELP,...data]);
      // Account numbers as text (keeps leading zeros, never shown as 1.23E+13).
      for(let r=2;r<data.length+2;r++){['B','E'].forEach(c=>{const cell=ws[c+(r+1)];if(cell){cell.t='s';cell.v=String(cell.v);cell.z='@';}});}
      ws['!cols']=[{wch:26},{wch:22},{wch:13},{wch:16},{wch:20},{wch:16},{wch:12},{wch:9},{wch:24},{wch:34},{wch:30},{wch:14},{wch:20},{wch:14},{wch:14}];
      const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Sheet1');
      XLSX.writeFile(wb,'IDFC_'+label+'_'+outletTag+'_'+(valueDate||'').split('-').reverse().join('')+'.xlsx');
      const ift=data.filter(r=>r[3]==='IFT').length;
      success(chosen.length+' payment(s) in the IDFC FIRST Bank Excel ('+ift+' IFT, '+(chosen.length-ift)+' NEFT/RTGS), total ₹'+data.reduce((s,r)=>s+r[6],0).toLocaleString('en-IN')+'. Upload it in IDFC FIRST Business Banking → Bulk Payments.'+(missingBank?' '+missingBank+' payee(s) were skipped — no bank details.':''));
      return;
    }
    if(bankChoice==='HDFC Bank'){
      const within=chosen.filter(x=>String((tab==='vendor'?x.vendor:x).ifsc||'').toUpperCase().startsWith('HDFC'));
      const other=chosen.filter(x=>!String((tab==='vendor'?x.vendor:x).ifsc||'').toUpperCase().startsWith('HDFC'));
      if(within.length)writeCsv(within.map(x=>rowFor(x,false)),['Beneficiary Name','Beneficiary Account Number','Amount','Debit Account Number','Remarks'],'_HDFC_WithinBank');
      if(other.length)writeCsv(other.map(x=>rowFor(x,true)),['Payment Type','Beneficiary Name','Beneficiary Account Number','Beneficiary IFSC Code','Amount','Debit Account Number','Beneficiary Email','Beneficiary Mobile','Remarks'],'_HDFC_OtherBank');
      success(chosen.length+' payment(s) split into '+(within.length&&other.length?'2 files (Within HDFC Bank + Other Bank)':within.length?'1 file (all Within HDFC Bank)':'1 file (all Other Bank)')+', total ₹'+chosen.reduce((s,x)=>s+(Math.round(Number(amtFor(x))||0)),0).toLocaleString('en-IN')+(other.length?'. Other Bank file: '+modeSummary(other):'')+'. Upload each to its matching section in ENet.'+(missingBank?' '+missingBank+' payee(s) were skipped — missing bank details.':''));
      return;
    }
    const hdr=['Payment Type','Beneficiary Name','Beneficiary Account Number','Beneficiary IFSC Code','Amount','Debit Account Number','Beneficiary Email','Beneficiary Mobile','Remarks'];
    writeCsv(chosen.map(x=>rowFor(x,true)),hdr,'');
    success(chosen.length+' payment(s) exported ('+modeSummary(chosen)+', total ₹'+chosen.reduce((s,x)=>s+(Math.round(Number(amtFor(x))||0)),0).toLocaleString('en-IN')+'). Do one small test batch with your bank the first time before a full run.'+(missingBank?' '+missingBank+' payee(s) were skipped — missing bank details.':''));
  };

  const tabDef=[{id:'all',label:'All payments (one file)'},{id:'salary',label:'Salary'},{id:'incentive',label:'Incentive'},{id:'vendor',label:'Vendor Payments'},{id:'other',label:'Other payments'}];
  const KIND_PFX={salary:'S|',incentive:'I|',vendor:'V|',other:'O|'};
  const dmyOf=iso=>iso?iso.split('-').reverse().join('/'):'';
  const saveOther=()=>{const f=otherForm;const amt=Math.round(Number(f.amount)||0);
    if(!String(f.name||'').trim()||!String(f.accountNo||'').trim()||!String(f.ifsc||'').trim()||!String(f.bankName||'').trim()){bpError('Enter the payee name, bank, account number and IFSC.');return;}
    if(!(amt>0)){bpError('Enter the amount to pay.');return;}
    const clean={...f,name:String(f.name).trim(),bankName:String(f.bankName).trim(),accountNo:String(f.accountNo).replace(/\s/g,''),ifsc:String(f.ifsc).toUpperCase().trim(),amount:amt};
    if(f.id)setOthers(others.map(o=>o.id===f.id?{...clean,since:new Date().toISOString()}:o));else setOthers([...others,{...clean,id:'OP'+Date.now().toString(36)}]);
    setOtherForm(null);success('Saved '+clean.name+'.');};
  const bpTable=(list,sel,setSel,isAll)=>{const h=React.createElement;const today=localTodayIso();
    return list.length===0?h('div',{className:'card',style:{textAlign:'center',padding:32,color:'var(--text3)'}},isAll?'Nothing to pay for the types ticked above.':'No other payments yet — add rent, deposits, refunds or anyone who is not a vendor or employee.')
    :h('div',{className:'card',style:{padding:0,overflow:'hidden'}},h('div',{style:{overflowX:'auto'}},h('table',null,
      h('thead',null,h('tr',null,['',isAll?'Type':null,'Payee','Bank','Account No.','IFSC','Due','Amount (₹)','Status'].filter(x=>x!==null).map((t,i)=>h('th',{key:i},t)))),
      h('tbody',null,list.map(x=>{const ok=payable(x);
        return h('tr',{key:x.id,'data-bp-row':x.id,style:!ok?{opacity:0.5}:undefined},
          h('td',null,h('input',{type:'checkbox',disabled:!ok,checked:sel.has(x.id),onChange:()=>toggle(setSel)(x.id)})),
          isAll&&h('td',null,h('span',{className:'badge badge-gray'},x.kindLabel)),
          h('td',null,x.disp),h('td',null,x.bankName||'⚠ missing'),h('td',null,x.accountNo||'—'),h('td',null,x.ifsc||'—'),
          h('td',{style:{whiteSpace:'nowrap',color:x.due&&x.due<today&&!x.inFile?'var(--red)':undefined}},dmyOf(x.due)||'—'),
          h('td',null,isAll?h('input',{type:'number',className:'form-control',style:{width:110,fontSize:12,padding:'4px 8px'},disabled:!ok,value:allAmt[x.id]!=null?allAmt[x.id]:x.amount,onChange:e=>{const v=e.target.value;setAllAmt(p=>({...p,[x.id]:v}));}}):h('span',{style:{fontWeight:600}},Number(x.amount).toLocaleString('en-IN'))),
          h('td',{style:{fontSize:11.5,whiteSpace:'nowrap'}},x.inFile?h('span',{className:'badge badge-green',title:'Already put in a payment file'},'In file '+dmyOf(x.inFile)):x.due&&x.due<today?h('span',{style:{color:'var(--red)',fontWeight:600}},'Overdue'):'',
            !isAll&&h('span',{style:{marginLeft:6}},h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOtherForm({...others.find(o=>o.id===x.otherId)})},'Edit'),
              h('button',{className:'btn btn-ghost btn-sm',onClick:()=>{if(!window.confirm('Remove '+x.name+' from Other payments?'))return;setOthers(others.filter(o=>o.id!==x.otherId));setSelOther(p=>{const n=new Set(p);n.delete(x.id);return n;});}},'Delete'))));})))));};
  const bpAllView=()=>{const h=React.createElement;const isAll=subTab==='all';
    const F=(label,k,ph,type)=>h('div',{className:'form-group'},h('label',null,label),h('input',{className:'form-control',type:type||'text','data-bp-other':k,value:otherForm[k]==null?'':otherForm[k],placeholder:ph||'',onChange:e=>{const v=e.target.value;setOtherForm(f=>({...f,[k]:v}));}}));
    return h(React.Fragment,null,
      isAll&&h('div',{style:{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',background:'var(--bg3)',borderRadius:8,padding:'8px 10px',marginBottom:10,fontSize:12.5}},
        h('b',null,'Include'),
        [['salary','Salary'],['incentive','Incentive'],['vendor','Vendor'],['other','Other']].map(([k,l])=>h('label',{key:k,style:{display:'flex',gap:5,alignItems:'center',cursor:'pointer'}},
          h('input',{type:'checkbox','data-bp-kind':k,checked:allKinds[k],onChange:e=>{const on=e.target.checked;setAllKinds(p=>({...p,[k]:on}));if(!on)setSelAll(p=>new Set([...p].filter(id=>!id.startsWith(KIND_PFX[k]))));}}),
          l+' ('+allRows.filter(x=>x.kind===k).length+')')),
        h('span',{style:{width:1,height:18,background:'var(--border)'}}),
        'Due by',h('input',{type:'date',className:'form-control',style:{width:150,padding:'3px 6px'},value:dueBy,onChange:e=>setDueBy(e.target.value)}),
        h('button',{className:'btn btn-primary btn-sm','data-bp-tickdue':'1',disabled:!dueRows.length,onClick:()=>setSelAll(new Set(dueRows.map(x=>x.id)))},'Tick what is due ('+dueRows.length+')'),
        h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setSelAll(new Set(allEligible.filter(payable).map(x=>x.id)))},'Tick all'),
        h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setSelAll(new Set())},'Clear')),
      isAll&&h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:10}},'Due: salary by day '+(Number(bpSet.salaryDueDay)||7)+' and incentive by day '+(Number(bpSet.incentiveDueDay)||10)+' of the month after '+MONTHS[selMonth]+' '+selYear+' (Master → outlet), vendor bills by their due date, other payments by the date you gave. Anything already in a payment file is not ticked again.'),
      !isAll&&(otherForm?h('div',{className:'card',style:{marginBottom:12}},
          h('div',{className:'card-title'},otherForm.id?'Edit payment':'Add a payment'),
          h('div',{className:'form-row cols4'},F('Payee name *','name','e.g. Landlord — R K Estates'),F('Bank *','bankName','e.g. HDFC Bank'),F('Account No. *','accountNo'),F('IFSC *','ifsc'),
            F('Amount (₹) *','amount','','number'),F('Due date','dueDate','','date'),F('Remarks (goes to the bank)','remarks','e.g. Rent Dec 2026'),F('Email','email'),F('Mobile','phone')),
          h('div',{style:{display:'flex',gap:8}},h('button',{className:'btn btn-primary btn-sm','data-bp-other-save':'1',onClick:saveOther},'Save'),h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOtherForm(null)},'Cancel')))
        :h('div',{style:{display:'flex',gap:10,alignItems:'center',marginBottom:10}},h('button',{className:'btn btn-ghost btn-sm','data-bp-other-add':'1',onClick:()=>setOtherForm({name:'',bankName:'',accountNo:'',ifsc:'',amount:'',dueDate:'',remarks:'',email:'',phone:''})},'+ Add payment'),
          h('span',{style:{fontSize:11.5,color:'var(--text3)'}},'Rent, deposits, refunds, contractors — saved here, so a monthly one is ready next time (edit its amount / due date). They also show under All payments.'))),
      bpTable(isAll?allEligible:otherRows,isAll?selAll:selOther,isAll?setSelAll:setSelOther,isAll));};
  const {eligible,selected,amtFor}=rowsFor(subTab);
  const withBankCount=eligible.filter(x=>subTab==='vendor'?hasBank(x.vendor):hasBank(x)).length;
  const missingBankCount=eligible.length-withBankCount;

  return React.createElement('div',{className:'fade-in'},
    React.createElement('div',{className:'section-header'},
      React.createElement('div',null,
        React.createElement('div',{className:'page-title'},'Bank Payment'),
        React.createElement('div',{className:'page-sub'},'Generate a Bulk NEFT/RTGS/IMPS file for direct upload to your bank — Salary, Incentive, or Vendor Payments')
      ),
      React.createElement('button',{className:'btn btn-ghost btn-sm',onClick:doRefresh},'⟳ Refresh')
    ),

    React.createElement('div',{style:{fontSize:12,color:'var(--text2)',background:bankChoice==='ICICI Bank'||bankChoice==='State Bank of India'?'rgba(255,159,67,0.12)':'var(--bg3)',border:'1px solid '+(bankChoice==='ICICI Bank'||bankChoice==='State Bank of India'?'rgba(255,159,67,0.4)':'var(--border)'),borderRadius:'var(--r)',padding:'12px 16px',marginBottom:16,lineHeight:1.6}},
      React.createElement('b',{style:{color:'var(--text)'}},bankChoice+': '),
      BANK_NOTES[bankChoice]
    ),

    React.createElement('div',{className:'card',style:{marginBottom:16}},
      React.createElement('div',{className:'form-row cols4'},
        React.createElement('div',{className:'form-group'},React.createElement('label',null,'Bank'),
          React.createElement('select',{className:'form-control',value:bankChoice,onChange:e=>setBankChoice(e.target.value)},Object.keys(BANK_NOTES).map(b=>React.createElement('option',{key:b,value:b},b)))),
        React.createElement('div',{className:'form-group'},React.createElement('label',null,'Payment Mode'),
          React.createElement('select',{className:'form-control',value:paymentMode,onChange:e=>setPaymentMode(e.target.value)},[{v:'Auto',l:'Auto (NEFT/RTGS by amount)'},{v:'NEFT',l:'NEFT (force all)'},{v:'RTGS',l:'RTGS (force all)'},{v:'IMPS',l:'IMPS (force all)'}].map(m=>React.createElement('option',{key:m.v,value:m.v},m.l)))),
        payAccts.length?React.createElement('div',{className:'form-group'},React.createElement('label',null,'Pay from (bank account)'),
          React.createElement('select',{className:'form-control','data-bp-payfrom':'1',value:payFrom,onChange:e=>pickPayFrom(e.target.value)},React.createElement('option',{value:''},'— choose —'),
            payAccts.map(a=>React.createElement('option',{key:a.id,value:a.id},(typeof mbLabel==='function'?mbLabel(a):a.bank)+(a.payFormat?' · '+(a.payFormat==='Custom layout'?'own template':a.payFormat):''))))):null,
        React.createElement('div',{className:'form-group'},React.createElement('label',null,'Debit Account Number *'),
          React.createElement('input',{className:'form-control',value:debitAccount,onChange:e=>setDebitAccount(e.target.value),placeholder:'This outlet\'s own bank account'})),
        React.createElement('div',{className:'form-group'},React.createElement('label',null,'Value Date'),
          React.createElement('input',{type:'date',className:'form-control',value:valueDate,onChange:e=>setValueDate(e.target.value)}))
      ),
      React.createElement('div',{style:{fontSize:10.5,color:'var(--text3)',marginTop:8}},paymentMode==='Auto'?'Auto mode: each payment gets NEFT below ₹2,00,000 and RTGS at ₹2,00,000 or above — decided per payee, not for the whole batch.':'RTGS is typically for ₹2 lakh+; NEFT has no minimum since 2019.')
    ),

    bankChoice==='Custom layout'&&React.createElement(BankLayoutEditor,{layout,onChange:saveLayout}),
    React.createElement('div',{className:'tab-bar',style:{marginBottom:16}},
      tabDef.map(t=>React.createElement('button',{key:t.id,className:`tab-btn ${subTab===t.id?'active':''}`,onClick:()=>setSubTab(t.id)},t.label))
    ),

    (subTab==='salary'||subTab==='incentive'||subTab==='all')&&React.createElement('div',{style:{display:'flex',gap:10,alignItems:'center',marginBottom:16}},
      React.createElement('select',{className:'form-control',style:{width:'auto'},value:selMonth,onChange:e=>setSelMonth(Number(e.target.value))},MONTHS.map((m,i)=>React.createElement('option',{key:m,value:i},m))),
      React.createElement('select',{className:'form-control',style:{width:'auto'},value:selYear,onChange:e=>setSelYear(Number(e.target.value))},appYears().map(y=>React.createElement('option',{key:y},y)))
    ),

    missingBankCount>0&&React.createElement('div',{className:'attention-card attention-card-sm',style:{marginBottom:14,color:'var(--orange)'}},
      '⚠ '+missingBankCount+' payee(s) are missing bank details and can\'t be included — add Bank Name/Account/IFSC under '+(subTab==='vendor'?'Vendors':subTab==='all'?'Vendors / Master Salary / Other payments':subTab==='other'?'Other payments':'Master Salary')+' first.'),

    subTab==='vendor'&&eligible.length>0&&React.createElement(PaymentRunBar,{sid:salonId,rows:vendorRows,onSelect:ids=>setSelVendor(new Set(ids))}),
    (subTab==='vendor'||(subTab==='all'&&allKinds.vendor&&vendorRows.length>0))&&eligible.length>0&&React.createElement('label',{style:{display:'flex',gap:8,alignItems:'center',fontSize:12.5,color:'var(--text2)',marginBottom:10,cursor:'pointer'}},
      React.createElement('input',{type:'checkbox',checked:combineVendor,onChange:e=>setCombineVendor(e.target.checked)}),
      React.createElement('span',null,React.createElement('b',null,'One transfer per vendor'),' — the ticked invoices of the same vendor go to the bank as ONE payment (total amount, all invoice nos. in the remarks). Untick for a separate transfer per invoice.')),
    (subTab==='all'||subTab==='other')?bpAllView():eligible.length===0
      ?React.createElement('div',{className:'card',style:{textAlign:'center',padding:32,color:'var(--text3)'}},
          subTab==='vendor'?'No outstanding vendor invoices right now.':(subTab==='salary'&&!swReady?'Attendance for '+MONTHS[selMonth]+' '+selYear+' is not marked Month Final yet — salary is worked out only after that.':'No '+(subTab==='salary'?'active employees with net pay':'employees with a payable incentive')+' for '+MONTHS[selMonth]+' '+selYear+'.'))
      :React.createElement('div',{className:'card',style:{padding:0,overflow:'hidden'}},
          React.createElement('div',{style:{overflowX:'auto'}},
            React.createElement('table',null,
              React.createElement('thead',null,React.createElement('tr',null,
                ['','Name','Bank','Account No.','IFSC','Amount (₹)'].map(h=>React.createElement('th',{key:h},h))
              )),
              React.createElement('tbody',null,eligible.map(x=>{
                const id=subTab==='vendor'?x.invId:x.id;
                const bank=subTab==='vendor'?x.vendor:x;
                const name=subTab==='vendor'?bank.name+' (Inv# '+(x.invoiceNo||'—')+')':x.name;
                const ok=hasBank(bank);
                const setFn=subTab==='salary'?setSelSalary:subTab==='incentive'?setSelIncentive:setSelVendor;
                const amtSetFn=subTab==='salary'?setSalaryAmt:subTab==='incentive'?setIncAmt:setVendorAmt;
                return React.createElement('tr',{key:id,style:!ok?{opacity:0.5}:undefined},
                  React.createElement('td',null,React.createElement('input',{type:'checkbox',disabled:!ok,checked:selected.has(id),onChange:()=>toggle(setFn)(id)})),
                  React.createElement('td',null,name),
                  React.createElement('td',null,bank.bankName||(ok?'':'⚠ missing')),
                  React.createElement('td',null,bank.accountNo||'—'),
                  React.createElement('td',null,bank.ifsc||'—'),
                  React.createElement('td',null,React.createElement('input',{type:'number',className:'form-control',style:{width:110,fontSize:12,padding:'4px 8px'},disabled:!ok,value:amtFor(x),onChange:e=>amtSetFn(prev=>({...prev,[id]:e.target.value}))}))
                );
              }))
            )
          )
        ),

    React.createElement('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:16}},
      React.createElement('div',{style:{fontSize:12,color:'var(--text3)'}},
        ((selected.size>0||subTab==='all'||subTab==='other')?selected.size:withBankCount)+' payee(s) selected — total ₹'+
        ((selected.size>0||subTab==='all'||subTab==='other')?eligible.filter(x=>selected.has(subTab==='vendor'?x.invId:x.id)):eligible.filter(x=>hasBank(subTab==='vendor'?x.vendor:x)))
          .reduce((s,x)=>s+(Math.round(Number(amtFor(x))||0)),0).toLocaleString('en-IN')),
      React.createElement('button',{className:'btn btn-primary',onClick:()=>generateFile(subTab)},'⬇ Generate Bank Payment File')
    ),

    onNavTab&&React.createElement('div',{style:{marginTop:16,fontSize:11.5,color:'var(--text3)'}},
      'Missing bank details? ',
      React.createElement('span',{style:{color:'var(--blue)',cursor:'pointer',textDecoration:'underline'},onClick:()=>onNavTab('vendors')},'Go to Vendors'),
      ' · ',
      React.createElement('span',{style:{color:'var(--blue)',cursor:'pointer',textDecoration:'underline'},onClick:()=>onNavTab('master-salary')},'Go to Master Salary')
    )
  );
}

// ── Vendor ledger ────────────────────────────────────────────────────────────────────────────
// One vendor's account for a period: each bill (Tax Invoice / Invoice — booked by its booking
// date, else invoice date) is a Credit, each payment a Debit (by payment date). Payments recorded
// on a Performa Invoice are advances paid, so they count too; the PI itself is not a bill.
// Opening = bills − payments before the period; Closing = Opening + bills − payments in it.
// A positive balance is what we owe the vendor. Credit / Debit Notes reduce it (Debit side); TDS deducted
// is a Debit; an advance paid through Bank Statement and not yet adjusted against a bill is a Debit on its
// bank date (opts.sid + opts.vendor) — once adjusted it is a payment on the bill, dated the same, so it is
// never counted twice. Entries with no readable date are shown in the period (flagged), never hidden in the opening.
function vlIso(s){const t=String(s==null?'':s).trim();const p=parseInvoiceDateFlexible(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/.test(t)?t.slice(0,10):t);return p?p.y+'-'+String(p.m).padStart(2,'0')+'-'+String(p.d).padStart(2,'0'):'';}
function vendorLedgerFor(invoices,vendorId,from,to,opts){
  const ents=[];const o=opts||{};
  (invoices||[]).filter(inv=>inv&&String(inv.vendorId)===String(vendorId)).forEach(inv=>{
    const pi=inv.docNature==='Performa Invoice';const note=typeof isReducingNote==='function'&&isReducingNote(inv);
    if(!pi){const d=vlIso(inv.bookingDate||inv.invoiceDate);const amt=Number(inv.amount)||0;
      const na=!note&&o.sid!=null&&typeof invoiceNeedsApproval==='function'&&invoiceNeedsApproval(inv,o.sid);
      ents.push(note?{date:d,type:inv.docNature,ref:inv.invoiceNo||'',desc:inv.desc||inv.category||'',credit:0,debit:Math.abs(amt)}
        :{date:d,type:na?'Bill (needs approval)':'Bill',needsApproval:na||undefined,ref:inv.invoiceNo||'',desc:inv.desc||inv.category||'',credit:amt,debit:0});}
    (inv.payments||[]).forEach(p=>{const amt=Number(p.paidAmount)||0;if(!amt)return;
      ents.push({date:vlIso(p.paidDate),type:p.mode==='TDS'?'TDS deducted':pi?'Advance (PI)':'Payment',ref:(inv.invoiceNo||'')+(p.ref?' · '+p.ref:''),desc:(p.mode==='TDS'?'':(p.mode||''))+(p.note?(p.mode==='TDS'?'':' — ')+p.note:''),credit:0,debit:amt});});
  });
  if(o.sid!=null&&o.vendor&&o.vendor.name&&typeof vendorAdvanceLeft==='function'){
    const rows=o.bankRows||(typeof bankRowsFor==='function'?bankRowsFor(o.sid):[]);
    (rows||[]).forEach(r=>{if(!r||!r.vendorAdvance||r.linkedInvoice||r.vendorOverride!==o.vendor.name)return;const left=vendorAdvanceLeft(r);if(left<=0.5)return;
      const pk=r.vendorAdvance.pi?String(r.vendorAdvance.pi).split('|').slice(1).join('|'):'';
      ents.push({date:vlIso(r.transactionDate||r.date),type:'Advance (bank)',ref:(pk?'PI '+pk:'')+(r.refNo?(pk?' · ':'')+r.refNo:''),desc:'Paid in advance — not yet adjusted against a bill',credit:0,debit:left});});
  }
  ents.forEach(e=>{if(!e.date)e.noDate=true;});
  ents.sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(b.credit-a.credit));
  let opening=0;const rows=[];
  ents.forEach(e=>{
    if(e.date&&from&&e.date<from){opening+=e.credit-e.debit;return;}
    if(e.date&&to&&e.date>to)return;
    rows.push(e);
  });
  let bal=opening;rows.forEach(r=>{bal+=r.credit-r.debit;r.balance=bal;});
  const credit=rows.reduce((t,r)=>t+r.credit,0),debit=rows.reduce((t,r)=>t+r.debit,0);
  const R=n=>Math.round(n*100)/100;
  rows.forEach(r=>{r.balance=R(r.balance);});
  return{opening:R(opening),rows,credit:R(credit),debit:R(debit),closing:R(opening+credit-debit)};
}
function VendorLedgerPanel({salon,invoices,vendors,period}){
  const h=React.createElement;
  const cal=periodToCalendar(period)||{year:new Date().getFullYear(),month:new Date().getMonth()};
  const iso=(y,m,d)=>y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  const salonId=salon&&salon.id;
  const sortedV=[...vendors].sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  const [vid,setVid]=useState(()=>(sortedV[0]||{}).id||'');
  /* A deleted vendor (or none chosen yet): fall back to the first one in the list. */
  useEffect(()=>{if(!vendors.some(x=>x.id===vid))setVid((sortedV[0]||{}).id||'');},[vendors.map(x=>x.id).join('|')]);
  const monthFrom=iso(cal.year,cal.month,1),monthTo=iso(cal.year,cal.month,new Date(cal.year,cal.month+1,0).getDate());
  const [from,setFrom]=useState(monthFrom);
  const [to,setTo]=useState(monthTo);
  /* The period picker at the top moves the ledger to that month, as on the other tabs. */
  const firstPeriod=useRef(true);
  useEffect(()=>{if(firstPeriod.current){firstPeriod.current=false;return;}setFrom(monthFrom);setTo(monthTo);},[monthFrom]);
  const v=vendors.find(x=>x.id===vid);
  const L=vid?vendorLedgerFor(invoices,vid,from,to,{sid:salonId,vendor:v}):null;
  const dupName=x=>vendors.filter(y=>String(y.name).trim().toLowerCase()===String(x.name).trim().toLowerCase()).length>1;
  const f=n=>(n<0?'−':'')+'₹'+Math.abs(Math.round(n)).toLocaleString('en-IN');
  const dmy=s=>s?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'—';
  const balTxt=n=>f(Math.abs(n))+(n>0.5?' Cr (payable)':n<-0.5?' Dr (advance)':'');
  const setRange=(a,b)=>{setFrom(a);setTo(b);};
  const now=new Date(),fyStart=cal.month>=3?cal.year:cal.year-1;
  /* All time runs to the latest entry for the vendor when that is after today (future-dated bills / payments). */
  const allTo=()=>{let m=iso(now.getFullYear(),now.getMonth(),now.getDate());const A=vendorLedgerFor(invoices,vid,null,null,{sid:salonId,vendor:v});A.rows.forEach(r=>{if(r.date&&r.date>m)m=r.date;});return m;};
  const title=()=>'Vendor Ledger — '+(v?v.name:'')+' — '+dmy(from)+' to '+dmy(to);
  const r2=n=>Math.round((Number(n)||0)*100)/100;const crdr=n=>n>0.5?'Cr':n<-0.5?'Dr':'';
  const exportXlsx=async()=>{
    if(!L)return;
    try{
      if(typeof XLSX==='undefined'&&typeof fdEnsureXLSX==='function')await fdEnsureXLSX();
      if(typeof XLSX==='undefined')throw new Error('The Excel library has not loaded — check the internet connection and try again.');
      const aoa=[[title()],[String(salon&&salon.name||'')],['Balance: Cr = payable to the vendor, Dr = advance with the vendor'],[],['Date','Type','Reference','Details','Debit (Paid / adjusted)','Credit (Invoice)','Balance','Cr / Dr'],
        ['','Opening balance','','','','',r2(Math.abs(L.opening)),crdr(L.opening)],
        ...L.rows.map(r=>[r.date?dmy(r.date):'No date',r.type,r.ref,r.desc,r.debit?r2(r.debit):'',r.credit?r2(r.credit):'',r2(Math.abs(r.balance)),crdr(r.balance)]),
        ['','Total for period','','',r2(L.debit),r2(L.credit),'',''],['','Closing balance','','','','',r2(Math.abs(L.closing)),crdr(L.closing)]];
      const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(aoa),'Ledger');
      XLSX.writeFile(wb,'Vendor_Ledger_'+String(v?v.name:'').replace(/[^A-Za-z0-9]+/g,'_')+'_'+from+'_to_'+to+'.xlsx');
    }catch(e){window.alert('Could not create the Excel file: '+(e&&e.message||e));}
  };
  const exportPdf=()=>{
    if(!L)return;
    const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const tr=c=>'<tr>'+c.map((x,i)=>'<td'+(i>=4?' class="num"':'')+'>'+esc(x)+'</td>').join('')+'</tr>';
    const body='<table><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Details</th><th class="num">Debit (Paid / adjusted)</th><th class="num">Credit (Invoice)</th><th class="num">Balance</th></tr></thead><tbody>'
      +tr(['','Opening balance','','','','',balTxt(L.opening)])
      +L.rows.map(r=>tr([r.date?dmy(r.date):'No date',r.type,r.ref,r.desc,r.debit?f(r.debit):'',r.credit?f(r.credit):'',balTxt(r.balance)])).join('')
      +tr(['','Total for period','','',f(L.debit),f(L.credit),''])+tr(['','Closing balance','','','','',balTxt(L.closing)])+'</tbody></table>';
    exportReportPdf(title(),(salon&&salon.name)||'',body,{landscape:true});
  };
  const box=(label,val,color)=>h('div',{className:'metric-card '+color},h('div',{className:'metric-label'},label),h('div',{className:'metric-value',style:{fontSize:18}},val));
  return h('div',null,
    h('div',{style:{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end',marginBottom:12}},
      h('div',{className:'form-group',style:{marginBottom:0,minWidth:220}},h('label',null,'Vendor'),
        h('select',{className:'form-control',value:vid,onChange:e=>setVid(e.target.value)},
          sortedV.map(x=>h('option',{key:x.id,value:x.id},x.name+(dupName(x)?' ('+x.id+')':'')+(x.status==='Inactive'?' — inactive':''))))),
      h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'From'),h('input',{type:'date',className:'form-control',value:from,onChange:e=>setFrom(e.target.value)})),
      h('div',{className:'form-group',style:{marginBottom:0}},h('label',null,'To'),h('input',{type:'date',className:'form-control',value:to,onChange:e=>setTo(e.target.value)})),
      h('div',{style:{display:'flex',gap:6,flexWrap:'wrap'}},
        h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setRange(monthFrom,monthTo)},'Selected month'),
        h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setRange(iso(fyStart,3,1),iso(fyStart+1,2,31))},'This FY'),
        h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setRange('2000-01-01',allTo())},'All time')),
      h('div',{style:{flex:1}}),
      L&&h('button',{className:'btn btn-ghost btn-sm',onClick:exportXlsx},'⬇ Excel'),
      L&&h('button',{className:'btn btn-ghost btn-sm',onClick:exportPdf},'🖨 PDF'),
      L&&v&&h('button',{className:'btn btn-ghost btn-sm',title:'Statement of account with a balance-confirmation request — shares on WhatsApp / email',onClick:async()=>{try{const r=await shareVendorConfirmation(salon,v,L,from,to);if(r==='downloaded')window.alert('Saved the PDF — this vendor has no phone or email in Vendors, so send it yourself.');}catch(e){window.alert('Could not create the confirmation: '+(e.message||e));}}},'📨 Balance confirmation')),
    !vid?h('div',{className:'help-note'},'Add a vendor first.'):from&&to&&from>to?h('div',{className:'help-note'},'"From" is after "To".'):h(React.Fragment,null,
      h('div',{className:'grid4',style:{marginBottom:12}},
        box('Opening Balance',balTxt(L.opening),'blue'),box('Invoices in period',f(L.credit),'amber'),box('Paid / adjusted in period',f(L.debit),'green'),h('div',{'data-vl-closing':L.closing,style:{display:'contents'}},box('Closing Balance',balTxt(L.closing),'red'))),
      L.rows.some(r=>r.noDate)&&h('div',{className:'help-note','data-vl-nodate':L.rows.filter(r=>r.noDate).length,style:{marginBottom:10}},'⚠ '+L.rows.filter(r=>r.noDate).length+' entr'+(L.rows.filter(r=>r.noDate).length===1?'y has':'ies have')+' no readable date — shown at the top with "No date". Correct the date in Invoices & Payments.'),
      L.rows.some(r=>r.needsApproval)&&h('div',{className:'help-note',style:{marginBottom:10}},'⚠ Bills marked "needs approval" are included in the balance but not approved yet (Invoices & Payments).'),
      h('div',{className:'card'},h('div',{className:'table-wrap'},h('table',null,
        h('thead',null,h('tr',null,['Date','Type','Reference','Details','Debit (Paid / adjusted)','Credit (Invoice)','Balance'].map((c,i)=>h('th',{key:c,style:i>=4?{textAlign:'right'}:null},c)))),
        h('tbody',null,
          h('tr',{style:{fontWeight:700,background:'var(--bg3)'}},h('td',null,dmy(from)),h('td',{colSpan:5},'Opening balance'),h('td',{style:{textAlign:'right'}},balTxt(L.opening))),
          L.rows.length===0&&h('tr',null,h('td',{colSpan:7,style:{textAlign:'center',padding:20,color:'var(--text3)'}},'No invoices or payments for this vendor in this period.')),
          L.rows.map((r,i)=>h('tr',{key:i,'data-vl-row':r.type+'|'+r2(r.debit)+'|'+r2(r.credit)},h('td',{style:r.noDate?{color:'var(--red)'}:null},r.date?dmy(r.date):'No date'),h('td',{style:r.needsApproval?{color:'var(--orange)'}:null},r.type),h('td',{style:{fontFamily:'monospace',fontSize:11}},r.ref),h('td',{style:{fontSize:12,color:'var(--text2)'}},r.desc),
            h('td',{style:{textAlign:'right',color:'var(--green)'}},r.debit?f(r.debit):''),h('td',{style:{textAlign:'right',color:'var(--orange)'}},r.credit?f(r.credit):''),h('td',{style:{textAlign:'right',fontWeight:600}},balTxt(r.balance)))),
          h('tr',{style:{fontWeight:700}},h('td',null,''),h('td',{colSpan:3},'Total for period'),h('td',{style:{textAlign:'right'}},f(L.debit)),h('td',{style:{textAlign:'right'}},f(L.credit)),h('td',null,'')),
          h('tr',{style:{fontWeight:700,background:'var(--bg3)'}},h('td',null,dmy(to)),h('td',{colSpan:5},'Closing balance'),h('td',{style:{textAlign:'right'}},balTxt(L.closing)))))))));
}

// ── One payment against several bills of the same vendor ─────────────────────────────────────
// Splits an amount over bills oldest first (by invoice date); each bill gets at most its balance.
function allocateOldestFirst(items,amount){
  let left=Math.round((Number(amount)||0)*100)/100;
  return items.map(it=>{const take=Math.max(0,Math.min(left,Math.round((Number(it.balance)||0)*100)/100));left=Math.round((left-take)*100)/100;return{...it,alloc:take};});
}
// Bank debits free to link to a bill: not linked to an invoice, not split / a transfer, not used by any
// bill's payment, and either not mapped yet or mapped as a Vendor Payment to this vendor (no invoice linked).
function vpFreeDebits(bankRows,invoices,vendor){
  const used=new Set();(invoices||[]).forEach(i=>(i.payments||[]).forEach(p=>{const l=String(p.linkId||'');if(l.startsWith('bank-'))used.add(l.slice(5));}));
  return(bankRows||[]).filter(r=>r&&Number(r.debit)>0&&!bankRowTaken(r)&&!used.has(String(r.id))
    &&(!r.nature||(r.nature==='Vendor Payment'&&(!r.vendorOverride||r.vendorOverride==='__none__'||!vendor||r.vendorOverride===vendor.name))));
}
// Hand-entered payments (not Cash / TDS, not linked) that have exactly one free bank debit of the same amount (±₹1)
// within 3 days, the vendor not contradicting — and no other payment points at that debit. [{inv,p,r}]
function vpSureMatches(bills,freeRows,vendors){
  const dd=(a,b)=>Math.abs((new Date(a+'T00:00:00')-new Date(b+'T00:00:00'))/864e5);const cand=[];
  (bills||[]).forEach(inv=>{const v=(vendors||[]).find(x=>x.id===inv.vendorId);(inv.payments||[]).forEach(p=>{
    if(!(Number(p.paidAmount)>0)||p.mode==='TDS'||p.mode==='Cash'||String(p.linkId||'').startsWith('bank-'))return;const d=toISO(p.paidDate);if(!d)return;
    const m=(freeRows||[]).filter(r=>{const rd=toISO(r.transactionDate);return rd&&Math.abs(Number(r.debit)-Number(p.paidAmount))<1&&dd(rd,d)<=3&&(!r.vendorOverride||r.vendorOverride==='__none__'||!v||r.vendorOverride===v.name);});
    if(m.length===1)cand.push({inv,p,r:m[0]});});});
  const c={};cand.forEach(x=>{c[x.r.id]=(c[x.r.id]||0)+1;});return cand.filter(x=>c[x.r.id]===1);
}
// Already-paid bill (e.g. marked paid by hand): link one of its payments to the bank debit that paid it.
function VpBankLinkModal({sid,inv,vendor,payments,bankRows,invoices,onLink,onClose}){
  const h=React.createElement;const [payId,setPayId]=useState(()=>(payments[payments.length-1]||{}).id);const [q,setQ]=useState('');const [all,setAll]=useState(false);
  const p=payments.find(x=>x.id===payId)||payments[0]||{};const amt=Number(p.paidAmount)||0;const pd=toISO(p.paidDate)||'';
  const free=vpFreeDebits(bankRows,invoices,vendor);
  const days=r=>{const a=toISO(r.transactionDate);if(!a||!pd)return 999;return Math.abs((new Date(a)-new Date(pd))/864e5);};
  const near=r=>Math.abs(Number(r.debit)-amt)<1||(vendor&&typeof findVendorMatch==='function'&&findVendorMatch(r.description,[vendor]));
  const ql=q.trim().toLowerCase();
  const list=free.filter(r=>(all||ql||near(r))&&(!ql||(String(r.description||'')+' '+(r.refNo||'')+' '+r.transactionDate+' '+r.debit).toLowerCase().includes(ql)))
    .sort((a,b)=>(Math.abs(Number(a.debit)-amt)<1?0:1)-(Math.abs(Number(b.debit)-amt)<1?0:1)||days(a)-days(b)).slice(0,80);
  const M=n=>'₹'+(Math.round((Number(n)||0)*100)/100).toLocaleString('en-IN');
  return h('div',{className:'modal-overlay',style:{zIndex:3000}},
    h('div',{className:'modal','data-vp-banklink':inv.id,style:{maxWidth:760,width:'94vw',maxHeight:'90vh',overflowY:'auto'}},
      h('div',{className:'modal-header'},h('div',{className:'modal-title'},'🔗 Link with Bank'),h('button',{className:'btn btn-ghost btn-sm',onClick:onClose},'✕')),
      h('div',{style:{fontSize:12.5,marginBottom:8}},h('b',null,vendor?vendor.name:''),' · invoice ',h('b',null,inv.invoiceNo),' · ',
        payments.length>1?h('select',{className:'form-control',value:payId,onChange:e=>setPayId(e.target.value),style:{display:'inline-block',width:'auto',padding:'2px 8px',fontSize:12}},
          payments.map(x=>h('option',{key:x.id,value:x.id},M(x.paidAmount)+' on '+(x.paidDate||'')+' · '+(x.mode||'')))):
          h('span',null,'payment ',h('b',null,M(amt)),' on '+(p.paidDate||'')+' · '+(p.mode||''))),
      h('div',{style:{display:'flex',gap:8,alignItems:'center',marginBottom:8,flexWrap:'wrap'}},
        h('input',{className:'form-control',placeholder:'Search narration, ref, date or amount…',value:q,onChange:e=>setQ(e.target.value),style:{flex:1,minWidth:200,padding:'4px 8px',fontSize:12.5}}),
        h('label',{style:{fontSize:12,display:'flex',gap:4,alignItems:'center',cursor:'pointer'}},h('input',{type:'checkbox',checked:all,onChange:e=>setAll(e.target.checked)}),'All unmapped debits ('+free.length+')')),
      list.length?h('table',{className:'rc-table',style:{width:'100%'}},
        h('thead',null,h('tr',null,['Date','Narration','Debit',''].map((t,i)=>h('th',{key:i,className:i===2?'num':''},t)))),
        h('tbody',null,list.map(r=>h('tr',{key:r.id,style:{background:Math.abs(Number(r.debit)-amt)<1?'rgba(46,160,90,0.07)':undefined}},
          h('td',{style:{whiteSpace:'nowrap'}},r.transactionDate),h('td',{style:{fontSize:12,wordBreak:'break-word'}},r.description,r.nature?h('div',{style:{fontSize:10.5,color:'var(--text3)'}},r.nature+(r.vendorOverride?' · '+r.vendorOverride:'')):null),
          h('td',{className:'num',style:{whiteSpace:'nowrap'}},M(r.debit),Math.abs(Number(r.debit)-amt)<1?h('div',{style:{fontSize:10.5,color:'var(--green)'}},'same amount'):null),
          h('td',null,h('button',{className:'btn btn-primary btn-sm','data-vp-pickbank':r.id,onClick:()=>{
            if(Math.abs(Number(r.debit)-amt)>=1&&!window.confirm('The bank debit is '+M(r.debit)+' but this payment is '+M(amt)+'. Link them anyway?'))return;onLink(p.id,r);}},'Link'))))))
        :h('div',{style:{fontSize:12.5,color:'var(--text3)',padding:'14px 0'}},all||ql?'No unmapped bank debit matches. Upload the bank statement for that month in Bank → Upload.':'No unmapped debit of the same amount or naming this vendor — tick “All unmapped debits” or search.'),
      h('div',{style:{textAlign:'right',marginTop:10}},h('button',{className:'btn btn-ghost btn-sm',onClick:onClose},'Close'))));
}
function MultiPayModal({invoices,vendors,selectedIds,bankRows,onSave,onClose,initialVendorId,initial}){
  if(initial&&initial.vid&&!initialVendorId)initialVendorId=initial.vid;
  const h=React.createElement;
  const bal=inv=>(Number(inv.amount)||0)-(inv.payments||[]).reduce((t,p)=>t+(Number(p.paidAmount)||0),0);
  const dk=inv=>{const p=parseInvoiceDateFlexible(inv.invoiceDate);return p?p.y*10000+p.m*100+p.d:0;};
  const pendingOf=vid=>invoices.filter(inv=>String(inv.vendorId)===String(vid)&&inv.docNature!=='Performa Invoice'&&bal(inv)>0.5);
  // Two ways in: rows ticked in the invoice list (selectedIds), or "💳 Pay Vendor" — pick a vendor
  // and all its pending bills are listed, ticked; untick the ones this payment doesn't cover.
  const pickMode=!selectedIds||selectedIds.size===0;
  const vendorsWithDues=vendors.filter(v=>pendingOf(v.id).length>0).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  const [pickVid,setPickVid]=useState(()=>initialVendorId||(vendorsWithDues[0]||{}).id||'');
  const [ticked,setTicked]=useState(()=>new Set(initial&&initial.ids?initial.ids:pendingOf(initialVendorId||(vendorsWithDues[0]||{}).id||'').map(i=>i.id)));
  const retick=n=>{setTicked(n);setManual(null);setAmount(String(Math.round(pendingOf(pickVid).filter(i=>n.has(i.id)).reduce((t,i)=>t+bal(i),0)*100)/100));};
  const choose=vid=>{setPickVid(vid);setTicked(new Set(pendingOf(vid).map(i=>i.id)));setManual(null);setAmount(String(Math.round(pendingOf(vid).reduce((t,i)=>t+bal(i),0)*100)/100));};
  const sel=pickMode?pendingOf(pickVid).filter(i=>ticked.has(i.id)):invoices.filter(inv=>selectedIds.has(inv.id));
  const elig=sel.filter(inv=>inv.docNature!=='Performa Invoice'&&bal(inv)>0.5).sort((a,b)=>dk(a)-dk(b));
  const vids=[...new Set(elig.map(i=>String(i.vendorId)))];
  const vendor=vendors.find(v=>String(v.id)===vids[0]);
  const totalBal=Math.round(elig.reduce((t,i)=>t+bal(i),0)*100)/100;
  const [amount,setAmount]=useState(()=>initial&&Number(initial.amount)>0?String(initial.amount):String(totalBal));
  const [date,setDate]=useState((initial&&initial.date)||localTodayIso());
  const [mode,setMode]=useState((initial&&initial.mode)||'NEFT');
  const [ref,setRef]=useState((initial&&initial.ref)||'');
  const [note,setNote]=useState('');
  const [manual,setManual]=useState(null); // {invId: amount} once edited by hand
  const [bankId,setBankId]=useState('');
  const auto=allocateOldestFirst(elig.map(i=>({id:i.id,balance:bal(i)})),amount);
  const allocOf=id=>manual?Number(manual[id]||0):((auto.find(a=>a.id===id)||{}).alloc||0);
  const allocTotal=Math.round(elig.reduce((t,i)=>t+allocOf(i.id),0)*100)/100;
  const amt=Math.round((Number(amount)||0)*100)/100;
  const f=n=>'₹'+(Math.round(n*100)/100).toLocaleString('en-IN');
  const isoOfRow=r=>{const p=parseInvoiceDateFlexible(r.transactionDate);return p?p.y+'-'+String(p.m).padStart(2,'0')+'-'+String(p.d).padStart(2,'0'):'';};
  const days=(a,b)=>Math.abs((new Date(a+'T00:00:00')-new Date(b+'T00:00:00'))/86400000);
  const bankCands=(bankRows||[]).filter(r=>Number(r.debit)>0&&!r.linkedInvoice&&Math.abs(Number(r.debit)-amt)<=1&&isoOfRow(r)&&days(isoOfRow(r),date)<=7);
  const problems=[];
  if(!elig.length)problems.push('None of the selected rows has a balance to pay (Performa Invoices and fully paid invoices are skipped).');
  if(vids.length>1)problems.push('Select invoices of ONE vendor only — a single payment goes to one vendor.');
  if(amt<=0)problems.push('Enter the amount paid.');
  if(amt>totalBal+0.5)problems.push('The amount is more than the total balance of the selected invoices ('+f(totalBal)+').');
  if(manual&&Math.abs(allocTotal-amt)>0.5)problems.push('The split ('+f(allocTotal)+') must add up to the amount paid ('+f(amt)+').');
  if(elig.some(i=>allocOf(i.id)>bal(i)+0.5))problems.push('An invoice cannot get more than its balance.');
  const save=()=>{
    if(problems.length){window.alert(problems.join('\n'));return;}
    if(!date){window.alert('Enter the payment date.');return;}
    const allocs=elig.map(i=>({id:i.id,amount:Math.round(allocOf(i.id)*100)/100})).filter(a=>a.amount>0);
    if(!window.confirm('Record ONE payment of '+f(amt)+' to '+(vendor?vendor.name:'the vendor')+' on '+date+', split over '+allocs.length+' invoice'+(allocs.length===1?'':'s')+'?'))return;
    onSave({allocs,entry:{paidDate:date,mode,ref:ref.trim(),note:note.trim()},total:amt,bankRowId:bankId||null,vendorName:vendor?vendor.name:''});
  };
  return h('div',{className:'modal-overlay',onClick:onClose},
    h('div',{className:'modal',style:{width:760,maxWidth:'96vw'},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'💳 One payment for several invoices'+(vendor?' — '+vendor.name:'')),
      pickMode&&h('div',{className:'form-group'},h('label',null,'Vendor *'),
        vendorsWithDues.length===0?h('div',{className:'help-note'},'No vendor has a pending invoice.'):
        h('select',{className:'form-control',value:pickVid,onChange:e=>choose(e.target.value)},
          vendorsWithDues.map(v=>{const n=pendingOf(v.id);return h('option',{key:v.id,value:v.id},v.name+' — '+n.length+' pending invoice'+(n.length===1?'':'s')+', ₹'+Math.round(n.reduce((t,i)=>t+bal(i),0)).toLocaleString('en-IN'));}))),
      pickMode&&pickVid&&h('div',{style:{border:'1px solid var(--border)',borderRadius:'var(--r)',padding:'6px 10px',marginBottom:10,maxHeight:170,overflowY:'auto'}},
        h('div',{style:{display:'flex',justifyContent:'space-between',fontSize:12,color:'var(--text3)',marginBottom:4}},
          h('span',null,'Invoices covered by this payment (untick the ones it doesn’t cover):'),
          h('span',null,h('a',{href:'#',onClick:e=>{e.preventDefault();retick(new Set(pendingOf(pickVid).map(i=>i.id)));}},'All'),' · ',h('a',{href:'#',onClick:e=>{e.preventDefault();retick(new Set());}},'None'))),
        pendingOf(pickVid).sort((a,b)=>dk(a)-dk(b)).map(inv=>h('label',{key:inv.id,style:{display:'flex',gap:8,alignItems:'center',fontSize:12.5,padding:'2px 0',cursor:'pointer'}},
          h('input',{type:'checkbox',checked:ticked.has(inv.id),onChange:()=>{const n=new Set(ticked);n.has(inv.id)?n.delete(inv.id):n.add(inv.id);retick(n);}}),
          h('span',{style:{fontFamily:'monospace',fontSize:11,minWidth:120}},inv.invoiceNo),h('span',{style:{minWidth:90}},inv.invoiceDate),h('span',null,'balance ₹'+Math.round(bal(inv)).toLocaleString('en-IN'))))),
      h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:10}},'One cheque / transfer / UPI paid against several invoices of the same vendor. The amount is split over the invoices oldest first — change the split below if the vendor applied it differently. Every invoice gets its part as a payment with the same date and reference.'),
      h('div',{className:'form-row cols3'},
        h('div',{className:'form-group'},h('label',null,'Amount paid (₹) *'),h('input',{type:'number',className:'form-control',value:amount,onChange:e=>{setAmount(e.target.value);setManual(null);}})),
        h('div',{className:'form-group'},h('label',null,'Payment date *'),h('input',{type:'date',className:'form-control',value:date,onChange:e=>setDate(e.target.value)})),
        h('div',{className:'form-group'},h('label',null,'Mode'),h('select',{className:'form-control',value:mode,onChange:e=>setMode(e.target.value)},['NEFT','RTGS','IMPS','UPI','Cheque','Cash'].map(m=>h('option',{key:m},m))))),
      h('div',{className:'form-row cols2'},
        h('div',{className:'form-group'},h('label',null,'UTR / Cheque / Ref no.'),h('input',{className:'form-control',value:ref,onChange:e=>setRef(e.target.value),placeholder:'Same reference on every invoice'})),
        h('div',{className:'form-group'},h('label',null,'Note'),h('input',{className:'form-control',value:note,onChange:e=>setNote(e.target.value),placeholder:'optional'}))),
      bankCands.length>0&&h('div',{className:'form-group'},h('label',null,'Link to Bank Statement line'),
        h('select',{className:'form-control',value:bankId,onChange:e=>setBankId(e.target.value)},
          h('option',{value:''},'— don’t link —'),
          bankCands.map(r=>h('option',{key:r.id,value:String(r.id)},r.transactionDate+' · '+f(Number(r.debit))+' · '+String(r.description||'').slice(0,60))))),
      h('div',{className:'table-wrap',style:{maxHeight:'40vh',overflowY:'auto'}},h('table',null,
        h('thead',null,h('tr',null,['Invoice No','Invoice Date','Invoice Amt','Balance','Pay now (₹)','Balance after'].map(c=>h('th',{key:c},c)))),
        h('tbody',null,elig.map(inv=>h('tr',{key:inv.id},
          h('td',{style:{fontFamily:'monospace',fontSize:11}},inv.invoiceNo),h('td',null,inv.invoiceDate),h('td',null,f(Number(inv.amount)||0)),h('td',null,f(bal(inv))),
          h('td',null,h('input',{type:'number',className:'form-control',style:{width:120,padding:'4px 8px'},value:String(allocOf(inv.id)),
            onChange:e=>{const base=manual||Object.fromEntries(elig.map(i=>[i.id,allocOf(i.id)]));setManual({...base,[inv.id]:e.target.value});}})),
          h('td',{style:{color:bal(inv)-allocOf(inv.id)>0.5?'var(--orange)':'var(--green)'}},f(Math.max(0,bal(inv)-allocOf(inv.id))))))),
        h('tfoot',null,h('tr',{style:{fontWeight:700}},h('td',{colSpan:3},'Total'),h('td',null,f(totalBal)),h('td',null,f(allocTotal)),h('td',null,f(Math.max(0,totalBal-allocTotal))))))),
      sel.length>elig.length&&h('div',{style:{fontSize:11.5,color:'var(--text3)',marginTop:6}},(sel.length-elig.length)+' selected row(s) skipped — Performa Invoice or nothing left to pay.'),
      problems.length>0&&h('div',{style:{fontSize:12,color:'var(--red)',marginTop:8}},problems.map((p,i)=>h('div',{key:i},'⚠ '+p))),
      h('div',{className:'modal-actions',style:{marginTop:12}},
        manual&&h('button',{className:'btn btn-ghost',onClick:()=>setManual(null)},'↺ Split oldest first'),
        h('button',{className:'btn btn-ghost',onClick:onClose},'Cancel'),
        h('button',{className:'btn btn-primary',disabled:problems.length>0,onClick:save},'✓ Record payment'))));
}

// ── Vendor list with Add / Edit / Delete, usable from any screen that keeps the vendor list in its
// own state (Recurring Expenses): the parent passes vendors + setVendors, so its own save effect
// writes the same list the Vendors tab reads — a vendor added or changed here shows there too.
function VendorManagerModal({salon,vendors,setVendors,invoices,recurring,onClose}){
  const h=React.createElement;
  const salonId=salon&&salon.id;
  const BLANK={id:'',name:'',address:'',gst:'',cat:defaultVendorCategoryFor(salonId),contact:'',phone:'',terms:'30 days',status:'Active',bankName:'',accountHolder:'',accountNo:'',ifsc:'',email:'',tdsApplicable:false,tdsSection:'',tdsRate:''};
  const [form,setForm]=useState(null); // null = list; object = add / edit form
  const [editId,setEditId]=useState(null);
  const fc=k=>e=>setForm(f=>({...f,[k]:e.target.value}));
  const vAdvM=vendorAdvancesFor(salonId);const advOf=vid=>vAdvM[vid]||0;
  const owed=vid=>(invoices||[]).filter(i=>String(i.vendorId)===String(vid)&&i.docNature!=='Performa Invoice').reduce((t,i)=>t+((Number(i.amount)||0)-(i.payments||[]).reduce((s,p)=>s+(Number(p.paidAmount)||0),0)),0);
  const usedBy=v=>{
    const n=(invoices||[]).filter(i=>String(i.vendorId)===String(v.id)).length;
    const r=(recurring||[]).filter(it=>String(it.payee||'').trim().toLowerCase()===String(v.name||'').trim().toLowerCase());
    return{n,r};
  };
  const save=()=>{
    const name=String(form.name||'').trim();
    if(!name){window.alert('Vendor name is required.');return;}
    const same=vendors.find(v=>String(v.name).trim().toLowerCase()===name.toLowerCase()&&v.id!==editId);
    if(same){window.alert('A vendor named "'+same.name+'" already exists ('+same.id+').');return;}
    if(typeof msmeSaveOk==='function'&&!msmeSaveOk(form))return;
    if(typeof gstStateSaveOk==='function'&&!gstStateSaveOk(form))return;
    if(!confirmIdFields({gst:form.gst,phone:form.phone,email:form.email,accountNo:form.accountNo,ifsc:form.ifsc,bankName:form.bankName},'the vendor details',salonId))return;
    if(typeof ecVendorOk==='function'&&!ecVendorOk(salonId,form,editId,vendors))return;
    const clean={...(typeof accFillGroup==='function'?accFillGroup(salonId,form,'vendor'):form),name,gst:String(form.gst||'').trim().toUpperCase(),ifsc:String(form.ifsc||'').trim().toUpperCase(),accountNo:String(form.accountNo||'').replace(/\s/g,'')};
    if(editId){
      const old=vendors.find(v=>v.id===editId);
      if(!vendorBankChangeOk(salonId,old,clean))return;
      if(old)vendorRenameInBank(salonId,old.name,name);
      {const c2=typeof accVendorTallySave==='function'?accVendorTallySave(salonId,editId,clean):clean;setVendors(prev=>prev.map(v=>v.id===editId?{...v,...c2,id:editId}:v));}
      try{logAuditEvent(salonId,{entity:'Vendor',entityId:editId,action:'Edited',summary:name+(old&&old.name!==name?' (was '+old.name+')':'')});}catch(e){}
    }else{
      const id=String(form.id||'').trim()||nextPrefixedId(vendors,'V',3);
      if(vendors.some(v=>v.id===id)){window.alert('Vendor ID "'+id+'" is already in use.');return;}
      {const c2=typeof accVendorTallySave==='function'?accVendorTallySave(salonId,id,clean):clean;setVendors(prev=>[...prev,{...c2,id}]);}
      try{logAuditEvent(salonId,{entity:'Vendor',entityId:id,action:'Added',summary:name});}catch(e){}
    }
    setForm(null);setEditId(null);
  };
  const del=v=>{
    const u=usedBy(v);
    if(u.n){window.alert('"'+v.name+'" has '+u.n+' invoice'+(u.n===1?'':'s')+' entered, so it cannot be deleted. Edit it and set Status to Inactive instead.');return;}
    if(u.r.length){window.alert('"'+v.name+'" is the payee of '+u.r.length+' recurring expense'+(u.r.length===1?'':'s')+' — change or delete '+(u.r.length===1?'it':'them')+' first, or set the vendor Inactive.');return;}
    {const why=vendorBankDeleteBlock(salonId,v);if(why){window.alert(why);return;}}
    if(!window.confirm('Delete vendor "'+v.name+'" ('+v.id+')? This cannot be undone.'))return;
    setVendors(prev=>prev.filter(x=>x.id!==v.id));
    try{logAuditEvent(salonId,{entity:'Vendor',entityId:v.id,action:'Deleted',summary:v.name});}catch(e){}
  };
  const FG=(label,el,w)=>h('div',{className:'form-group'},h('label',null,label),el,w||null);
  const inp=(k,ph,extra)=>h('input',{className:'form-control',value:form[k]||'',onChange:fc(k),placeholder:ph||'',...(extra||{})});
  const cats=withBizCategories(['Purchase of Cosmetic','Housekeeping','Equipment','Utilities','Rent','DG Rent','Drycleaning Expenses','Professional Fee','Staff Room Rent','Royalty','Electricity Expenses','Water Expenses','Uniform Expenses','Telephone & Internet Expenses','Maintenance Expenses','Marketing','Fixed Assets','Other'],salonId);
  const list=[...vendors].sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  return h('div',{className:'modal-overlay',onClick:onClose},
    h('div',{className:'modal',style:{width:form?680:1200,maxWidth:'96vw'},onClick:e=>e.stopPropagation()},
      !form?h(React.Fragment,null,
        h('div',{className:'modal-title',style:{display:'flex',justifyContent:'space-between',alignItems:'center'}},h('span',null,'Vendors ('+vendors.length+')'),
          h('button',{className:'btn btn-primary btn-sm',onClick:()=>{setForm({...BLANK});setEditId(null);}},'+ Add Vendor')),
        h('div',{style:{fontSize:11.5,color:'var(--text3)',marginBottom:8}},'Same vendor list as the Vendors tab — anything added, edited or deleted here shows there too.'),
        h(FilterGrid,{rows:list,rowKey:v=>v.id,countIn:'name',emptyText:'No vendors yet.',maxHeight:'60vh',
          onRowOpen:v=>{setForm({...BLANK,...v});setEditId(v.id);},
          columns:[
            {key:'id',label:'Code',width:80,mono:true},
            {key:'name',label:'Vendor Name',render:v=>h('span',{style:{fontWeight:600}},v.name)},
            {key:'gst',label:'GSTIN',width:150,mono:true},
            ...(typeof accVendorTallyCol==='function'?accVendorTallyCol(salonId):[]),
    (typeof accVendorGroupCol==='function'?accVendorGroupCol(salonId):{key:'cat',label:'Ledger',width:130}),
            {key:'phone',label:'Mobile',width:110,mono:true},
            {key:'bank',label:'Bank',width:130,get:v=>v.bankName?(v.bankName+(v.accountNo?' ··'+String(v.accountNo).slice(-4):'')):''},
            {key:'status',label:'Status',width:80,render:v=>h('span',{className:'badge '+(v.status==='Active'?'badge-green':'badge-gray')},v.status||'—')},
            {key:'owed',label:'Invoices O/S',width:105,align:'right',get:v=>String(Math.round(owed(v.id))),render:v=>'₹'+Math.round(owed(v.id)).toLocaleString('en-IN')},
            {key:'adv',label:'Advance',width:95,align:'right',get:v=>String(Math.round(advOf(v.id))),render:v=>advOf(v.id)?h('span',{style:{color:'#b45309',fontWeight:600}},'₹'+Math.round(advOf(v.id)).toLocaleString('en-IN')):'—'},
            {key:'net',label:'Net Payable',width:110,align:'right',get:v=>String(Math.round(owed(v.id)-advOf(v.id))),render:v=>{const n=owed(v.id)-advOf(v.id);return h('span',{style:{fontWeight:700}},n<-0.5?'(₹'+Math.round(-n).toLocaleString('en-IN')+') adv':'₹'+Math.round(n).toLocaleString('en-IN'));}}],
          actions:v=>h('div',{style:{display:'flex',gap:6}},
            h('button',{className:'btn btn-primary btn-sm',onClick:()=>{setForm({...BLANK,...v});setEditId(v.id);}},'✏ Edit'),
            h('button',{className:'btn btn-sm',style:{background:'rgba(255,107,107,0.1)',border:'1px solid rgba(255,107,107,0.35)',color:'var(--red)'},onClick:()=>del(v)},'🗑 Delete')),
          footer:shown=>{const o=shown.reduce((t,v)=>t+owed(v.id),0),a=shown.reduce((t,v)=>t+advOf(v.id),0),F=n=>'₹'+Math.round(n).toLocaleString('en-IN');return'Invoices outstanding '+F(o)+(a?' · advances '+F(a)+' · net payable '+F(o-a):'')+' (vendors shown)';}}),
        h('div',{style:{display:'flex',justifyContent:'flex-end',marginTop:12}},h('button',{className:'btn btn-ghost',onClick:onClose},'Close')))
      :h(React.Fragment,null,
        h('div',{className:'modal-title'},editId?'Edit Vendor — '+(vendors.find(v=>v.id===editId)||{}).name:'Add New Vendor'),
        h('div',{className:'form-row cols2'},FG('Vendor Name *',inp('name','e.g. ABC Traders')),
          typeof accActive==='function'&&accActive(salonId)?h(LedgerGroupField,{sid:salonId,form,setForm,kind:'vendor'}):FG('Ledger',h('select',{className:'form-control',value:form.cat||'',onChange:fc('cat')},cats.map(c=>h('option',{key:c},c))))),
        FG('Address',h('textarea',{className:'form-control',rows:2,value:form.address||'',onChange:fc('address'),placeholder:'Full address with PIN code'})),
        h('div',{className:'form-row cols2'},
          FG('GST Number',inp('gst','e.g. 07AABCX1234R1ZP',{style:{textTransform:'uppercase'}}),form.gst&&!isValidGSTINFormat(form.gst)&&fieldWarning('Not a valid GSTIN (format or check digit).')),
          FG('Payment Terms',h('select',{className:'form-control',value:form.terms||'30 days',onChange:fc('terms')},['7 days','15 days','30 days','45 days','60 days','90 days','Advance'].map(t=>h('option',{key:t},t))))),
        h('div',{className:'form-row cols2'},typeof VendorStateField==='function'&&h(VendorStateField,{form,setForm})),
        h('div',{className:'form-row cols2'},FG('Contact Person',inp('contact','Contact person')),
          FG('Mobile No.',inp('phone','98xxxxxxxx',{inputMode:'numeric'}),form.phone&&!isValidIndianMobile(form.phone)&&fieldWarning('Not a valid 10-digit mobile number.'))),
        h('div',{className:'form-row cols2'},
          FG('Vendor ID (auto if blank)',inp('id','e.g. V005',{readOnly:!!editId,title:editId?'The ID cannot be changed — invoices are linked to it':''})),
          FG('Status',h('select',{className:'form-control',value:form.status||'Active',onChange:fc('status')},['Active','Inactive'].map(s=>h('option',{key:s},s))))),
        h('div',{style:{fontSize:11,fontWeight:700,color:'var(--accent)',textTransform:'uppercase',letterSpacing:'0.06em',margin:'14px 0 10px',paddingTop:12,borderTop:'1px solid var(--border)'}},'Bank Details'),
        h('div',{className:'form-row cols2'},
          FG('Bank Name',h(BankNameField,{value:form.bankName,ifsc:form.ifsc,onChange:v=>setForm(f=>({...f,bankName:v}))})),
          FG('Account Holder Name',inp('accountHolder','As per bank records'))),
        h('div',{className:'form-row cols2'},
          FG('Account Number',inp('accountNo','Account number',{inputMode:'numeric'}),form.accountNo&&!isValidBankAccountNo(form.accountNo)&&fieldWarning('Account number must be 9 to 18 digits.')),
          FG('IFSC Code',inp('ifsc','HDFC0001234',{style:{textTransform:'uppercase'}}),form.ifsc&&!isValidIfscFormat(form.ifsc)&&fieldWarning('Not a valid IFSC (e.g. HDFC0001234).'))),
        FG('Email (optional)',inp('email','vendor@company.com',{type:'email'}),form.email&&!isValidEmailFormat(form.email)&&fieldWarning('Not a valid email.')),
        typeof MsmeField==='function'&&h(MsmeField,{form,setForm,who:'vendor'}),
        salon&&salon.tdsApplicable&&h('div',{style:{background:'var(--bg3)',borderRadius:'var(--r)',padding:'10px 12px',marginTop:8}},
          h('label',{style:{display:'flex',gap:8,alignItems:'center',cursor:'pointer'}},h('input',{type:'checkbox',checked:!!form.tdsApplicable,onChange:e=>setForm(f=>({...f,tdsApplicable:e.target.checked}))}),'TDS applicable on payments to this vendor'),
          form.tdsApplicable&&h('div',{className:'form-row cols2',style:{marginTop:8}},
            FG('Section',h('select',{className:'form-control',value:form.tdsSection||'',onChange:e=>{const sec=tdsSectionsAsOf().find(s=>s.code===e.target.value);setForm(f=>({...f,tdsSection:e.target.value,tdsRate:sec?sec.rate:f.tdsRate}));}},
              [h('option',{key:'',value:''},'Select Section'),...tdsSectionsAsOf().map(s=>h('option',{key:s.code,value:s.code},s.label))])),
            FG('Rate (%)',inp('tdsRate','e.g. 2',{type:'number',step:'0.1'})))),
        h('div',{className:'modal-actions'},
          h('button',{className:'btn btn-ghost',onClick:()=>{setForm(null);setEditId(null);}},'← Back to list'),
          h('button',{className:'btn btn-primary',onClick:save},editId?'💾 Save Changes':'✓ Add Vendor')))));
}
