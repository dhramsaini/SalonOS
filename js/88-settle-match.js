// ── Auto-match bank settlements to daily sales (test build) ──
// Pairs each day's Card / UPI sales (Cradlee) with the bank settlement line(s) that paid them, even
// when one settlement covers several days (weekend, holiday) or one day is paid in parts, and
// corrects the "sales date" (cradleeDate) on the bank line where the T-1 guess was wrong.
const SM_LAG=6;          // a settlement can arrive up to 6 days after the sale
const SM_LO=0.955,SM_HI=1.005; // bank ÷ sales inside this band = matched (card MDR up to ~4.5%)
const smIso=d=>{if(!d)return'';const s=String(d);if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);const m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):'';};
const smDmy=iso=>iso?iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):'';
const smAdd=(iso,n)=>{const d=new Date(iso+'T00:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const smSum=a=>a.reduce((t,x)=>t+x.amt,0);
const smR=n=>'₹'+Math.round(Math.abs(Number(n)||0)).toLocaleString('en-IN');

function smSalesDays(sid,year,month){
  const rows=collectionRowsForMonth(sid,year,month)||[];
  let inc={wallet:true,district:true,luzo:true,online:true};try{const v=JSON.parse(cachedLocalGet(outletKey('salonos_cs_card_include_cols',sid)));if(v&&typeof v==='object')inc=v;}catch(e){}
  const by={};rows.forEach(r=>{const iso=smIso(r.invoiceDate);if(!iso)return;const d=by[iso]=by[iso]||{card:0,upi:0};
    d.card+=(Number(r.card)||0)+['wallet','district','luzo','online'].reduce((t,k)=>t+(inc[k]?(Number(r[k])||0):0),0);d.upi+=Number(r.upi)||0;});
  return by;
}
// One channel: days [{iso,amt}] vs bank groups [{iso,amt,rows}] → blocks
function smMatchChannel(days,groups,tol){
  const T=tol||{lo:SM_LO,hi:SM_HI,abs:200,min:0};const ML=T.min||0;const inBand=(S,B)=>(B/S>=T.lo&&B/S<=T.hi)||Math.abs(B-S)<=T.abs;
  const blocks=[];let i=0,j=0;const score=b=>{const S=smSum(b.days),B=smSum(b.groups);return S?Math.abs(B/S-0.985):9;};
  while(i<days.length||j<groups.length){
    if(j<groups.length&&(i>=days.length||groups[j].iso<smAdd(days[i].iso,ML))){blocks.push({days:[],groups:[groups[j]]});j++;continue;}
    if(j>=groups.length||groups[j].iso>smAdd(days[i].iso,SM_LAG)){blocks.push({days:[days[i]],groups:[]});i++;continue;}
    const b={days:[days[i]],groups:[groups[j]]};i++;j++;
    for(let k=0;k<12;k++){const S=smSum(b.days),B=smSum(b.groups),r=B/S;if(inBand(S,B))break;
      const lastDay=b.days[b.days.length-1].iso,lastG=b.groups[b.groups.length-1].iso;let moved=false;
      if(r<T.lo&&j<groups.length&&groups[j].iso<=smAdd(lastDay,SM_LAG)){const t={days:b.days,groups:b.groups.concat(groups[j])};
        if(score(t)<score(b)||(i<days.length&&groups[j].iso<smAdd(days[i].iso,ML))){b.groups.push(groups[j]);j++;moved=true;}}
      else if(r>T.hi&&i<days.length&&days[i].iso<=smAdd(lastG,-ML)){const t={days:b.days.concat(days[i]),groups:b.groups};
        if(score(t)<score(b)){b.days.push(days[i]);i++;moved=true;}}
      if(!moved)break;}
    blocks.push(b);}
  return blocks;
}
function smAnalyse(sid,year,month){
  const ym=year+'-'+String(month+1).padStart(2,'0');const sales=smSalesDays(sid,year,month);
  let all=[];try{all=JSON.parse(cachedLocalGet(outletKey('salonos_bank_statement_rows',sid))||'[]');}catch(e){}
  const settleRows=typeof mbSettleRows==='function'?mbSettleRows(sid,all):all;
  const isoAll=settleRows.map(r=>smIso(r.transactionDate)).filter(Boolean).sort();const stFrom=isoAll[0]||'',stTo=isoAll[isoAll.length-1]||'';
  const from=ym+'-01',to=smAdd(smAdd(ym+'-01',32).slice(0,8)+'01',-1);
  const out={ym,stFrom,stTo,channels:{},changes:[]};
  [['card','Card Settlement'],['upi','UPI Settlement']].forEach(([ch,nat])=>{
    const pm=month===0?{y:year-1,m:11}:{y:year,m:month-1};const prev=smSalesDays(sid,pm.y,pm.m);Object.keys(prev).forEach(d=>{if(d>=smAdd(from,-SM_LAG)&&d<from&&!sales[d])sales[d]=prev[d];});
    const tol=ch==='upi'?{lo:0.99,hi:1.01,abs:200,min:0}:{lo:SM_LO,hi:SM_HI,abs:200,min:1};
    const days=Object.keys(sales).filter(d=>d>=smAdd(from,-SM_LAG)&&d<=to&&sales[d][ch]>0.5).sort().map(d=>({iso:d,amt:sales[d][ch]}));
    const lines=settleRows.filter(r=>r.nature===nat&&Number(r.credit)>0).map(r=>({r,iso:smIso(r.transactionDate)})).filter(x=>x.iso>=smAdd(from,-SM_LAG)&&x.iso<=smAdd(to,SM_LAG));
    const g={};lines.forEach(x=>{(g[x.iso]=g[x.iso]||{iso:x.iso,amt:0,rows:[]});g[x.iso].amt+=Number(x.r.credit);g[x.iso].rows.push(x.r);});
    // groups that pay days before this month are left out (they belong to last month's sales)
    let groups=Object.values(g).sort((a,b)=>a.iso.localeCompare(b.iso));
    const inM=b=>b.days.length?b.days.some(d=>d.iso>=from&&d.iso<=to):b.groups.some(g=>g.iso>=from&&g.iso<=to);
    const blocks=smMatchChannel(days,groups,tol).filter(inM).map(b=>{const S=smSum(b.days),B=smSum(b.groups);let st;
      if(!b.days.length)st='extra';else if(!b.groups.length)st=(!stTo||smAdd(b.days[0].iso,1)>stTo||b.days[0].iso<stFrom)?'nostatement':'missing';
      else{const r=B/S;st=(r>=tol.lo&&r<=tol.hi)||Math.abs(B-S)<=tol.abs?'matched':r<tol.lo?'short':'over';}
      return{...b,S,B,diff:B-S,st};});
    // date corrections: pair groups with days in order when counts agree; else every line → first day of the block
    blocks.forEach(b=>{if(!b.days.length||!b.groups.length||b.st!=='matched')return;
      b.groups.forEach((gr,k)=>{const day=b.days.length===b.groups.length?b.days[k].iso:b.days[0].iso;
        gr.rows.forEach(r=>{if(smIso(r.cradleeDate)!==day)out.changes.push({id:r.id,from:r.cradleeDate||'',to:smDmy(day),bank:r.transactionDate,amt:Number(r.credit),ch:nat});});});});
    const mDays=days.filter(d=>d.iso>=from);out.channels[ch]={blocks,days:mDays.length,salesTot:smSum(mDays),bankTot:blocks.reduce((t,b)=>t+(b.days.length?b.B:0),0)};
  });
  return out;
}
function smApply(sid,changes){
  const map={};changes.forEach(c=>{map[String(c.id)]=c.to;});
  const rows=loadBankStatementRows(sid);const before=rows;const ids=new Set(Object.keys(map));
  const next=rows.map(r=>ids.has(String(r.id))?{...r,cradleeDate:map[String(r.id)]}:r);
  saveBankStatementRows(next,sid);
  try{logAuditEvent(sid,{entity:'Bank Statement',entityId:'settle-match',action:'Settlement dates corrected',summary:changes.length+' settlement line(s) moved to the sales date they pay'});}catch(e){}
  if(typeof otOfferUndo==='function'&&typeof otUndoBank==='function')otOfferUndo(changes.length+' settlement date(s) corrected',otUndoBank(sid,before,ids,null),sid);
  return next;
}
const SM_ST={matched:['Matched','green'],short:['Bank short','red'],over:['Bank more','amber'],missing:['No settlement','red'],nostatement:['Statement not uploaded','amber'],extra:['No sale that day','amber']};
function SettlementMatchButton({salon,year,month,onApplied}){
  const h=React.createElement;const sid=salon&&salon.id;const [open,setOpen]=useState(false);const [all,setAll]=useState(false);const [tick,setTick]=useState(0);
  const A=useMemo(()=>open&&sid!=null?(()=>{try{return smAnalyse(sid,year,month);}catch(e){return{err:e.message};}})():null,[open,sid,year,month,tick]);
  if(sid==null)return null;const mon=['January','February','March','April','May','June','July','August','September','October','November','December'][month]+' '+year;
  const apply=()=>{if(!A||!A.changes.length)return;if(!window.confirm('Correct the sales date on '+A.changes.length+' settlement line(s)?\n\nEach line moves to the day whose sales it pays (for example a Monday settlement for Saturday and Sunday). Amounts and natures do not change. You can undo for 3 minutes.'))return;
    smApply(sid,A.changes);onApplied&&onApplied();setTick(t=>t+1);};
  const chCard=(ch,label)=>{const C=A.channels[ch];if(!C)return null;const bad=C.blocks.filter(b=>b.st!=='matched');const show=all?C.blocks:bad;const ok=C.blocks.filter(b=>b.st==='matched').length;
    return h('div',{style:{marginBottom:14}},
      h('div',{style:{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginBottom:6}},h('b',null,label),
        h('span',{className:'ux-pill ux-green'},ok+' matched'),bad.length?h('span',{className:'ux-pill ux-red'},bad.length+' to look at'):null,
        h('span',{style:{fontSize:12,color:'var(--text3)'}},'Sales '+smR(C.salesTot)+' · reached bank '+smR(C.bankTot)+(C.salesTot?' ('+Math.round(C.bankTot/C.salesTot*1000)/10+'%)':''))),
      show.length?h('div',{style:{maxHeight:300,overflowY:'auto'}},h('table',{className:'ux-otable'},
        h('thead',null,h('tr',null,['Sales date(s)','Sales','Bank date(s)','Reached bank','Difference','Result'].map((t,i)=>h('th',{key:i,style:{textAlign:i===1||i===3||i===4?'right':'left'}},t)))),
        h('tbody',null,show.map((b,k)=>{const s=SM_ST[b.st];return h('tr',{key:k},
          h('td',null,b.days.map(d=>smDmy(d.iso).slice(0,5)).join(', ')||'—'),h('td',{style:{textAlign:'right'}},b.days.length?smR(b.S):'—'),
          h('td',null,b.groups.map(g=>smDmy(g.iso).slice(0,5)).join(', ')||'—'),h('td',{style:{textAlign:'right'}},b.groups.length?smR(b.B):'—'),
          h('td',{style:{textAlign:'right',color:b.st==='matched'?'var(--text3)':b.diff<0?'var(--red)':'var(--orange)'}},b.days.length&&b.groups.length?(b.diff<0?'−':'+')+smR(b.diff)+' ('+Math.abs(Math.round(b.diff/b.S*1000)/10)+'%)':b.days.length?'−'+smR(b.S):'+'+smR(b.B)),
          h('td',null,h('span',{className:'ux-pill ux-'+s[1]},s[0])));})))):h('div',{style:{fontSize:12.5,color:'var(--green)'}},'✓ Every day matched.'));};
  const missing=A&&A.channels?Object.values(A.channels).reduce((t,C)=>t+C.blocks.filter(b=>b.st==='nostatement').length,0):0;
  return h(React.Fragment,null,
    h('button',{className:'btn btn-ghost btn-sm',onClick:()=>setOpen(true),title:'Pair each day’s card / UPI sales with the bank settlement that paid them'},'🔗 Auto-match settlements'),
    open&&h('div',{className:'modal-overlay',onClick:()=>setOpen(false)},h('div',{className:'modal',style:{width:860,maxWidth:'96vw'},onClick:e=>e.stopPropagation()},
      h('div',{className:'modal-title'},'🔗 Settlements vs sales — '+mon),
      !A?null:A.err?h('div',{style:{color:'var(--red)'}},'Could not match: '+A.err):h('div',null,
        h('div',{style:{fontSize:12,color:'var(--text3)',marginBottom:10}},'Card and UPI sales from Cradlee are paired with Card / UPI Settlement lines in the bank statement, allowing up to '+SM_LAG+' days for the money to arrive and one settlement to cover several days. Matched = the bank got 95.5–100.5% of the sales (card charges allowed). Bank statement on file: '+(A.stFrom?smDmy(A.stFrom)+' to '+smDmy(A.stTo):'none')+'.'),
        missing>0&&h('div',{style:{padding:'8px 10px',borderRadius:8,background:'rgba(240,160,40,0.1)',border:'1px solid rgba(240,160,40,0.4)',fontSize:12.5,marginBottom:10}},'📄 '+missing+' day(s) fall outside the bank statement on file — upload the statement up to '+smDmy(smAdd(A.ym+'-01',37).slice(0,8)+'07')+' and match again.'),
        h('label',{style:{fontSize:12.5,display:'flex',gap:6,alignItems:'center',marginBottom:10}},h('input',{type:'checkbox',checked:all,onChange:e=>setAll(e.target.checked)}),'Show matched days too'),
        chCard('card','💳 Card'),chCard('upi','📱 UPI'),
        A.changes.length>0&&h('div',{style:{padding:'8px 10px',borderRadius:8,background:'var(--bg3)',fontSize:12.5}},h('b',null,A.changes.length+' settlement line(s) have the wrong sales date'),' (the bank date − 1 guess). Correcting them makes Collection Reco compare each day with the money that actually paid it.',
          h('div',{style:{marginTop:4,color:'var(--text3)',fontSize:11.5}},A.changes.slice(0,4).map(c=>smR(c.amt)+' on '+c.bank+': '+(c.from||'blank')+' → '+c.to).join(' · ')+(A.changes.length>4?' …':'')))),
      h('div',{className:'modal-actions'},h('button',{className:'btn btn-ghost',onClick:()=>setOpen(false)},'Close'),
        A&&!A.err&&A.changes.length>0&&h('button',{className:'btn btn-primary',onClick:apply},'Correct '+A.changes.length+' sales date(s)')))));
}
