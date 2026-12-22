// ═════════════════════════════════════════════════════════════════════════════════════════════
// Inventory review fixes.
//  · FIFO cost: stock is valued at what it cost, oldest receipt used first — worked out from the stock log
//    (so it merges across devices). The item's “rate” stays the last purchase rate (POs, price checks).
//    Stock value, the stock statement, closing stock in the books, write-offs and counts all use it.
//  · Bill reversals (cancelled / edited bills) net off the sale or issue they undo in every “used” figure.
//  · Expiry batches never hold more than is in stock (earliest expiry goes first).
//  · Transfers carry batches and FIFO cost; damaged / broken stock can be written off; goods received
//    are checked against supplier bills.
// ═════════════════════════════════════════════════════════════════════════════════════════════
const FD_R2=n=>Math.round((Number(n)||0)*100)/100;
// Sales and issues net of the bill reversals that undo them (a reversal is a “return” tagged with the same bill).
function fdUseEntries(log){const back={};(log||[]).forEach(x=>{if(x&&x.type==='return'&&x.reversal&&x.bill){const k=x.bill+'|'+x.itemId;back[k]=(back[k]||0)+(Number(x.qty)||0);}});
  const out=[];(log||[]).forEach(x=>{if(!x||(x.type!=='issue'&&x.type!=='sale'))return;let q=Number(x.qty)||0;if(x.bill&&!x.reversal){const k=x.bill+'|'+x.itemId;const r=Math.min(back[k]||0,q);if(r>0){back[k]-=r;q-=r;}}if(x.reversal)return;if(q>0)out.push(q===Number(x.qty)?x:{...x,qty:FD_R2(q)});});return out;}
// FIFO replay of one item from its latest opening. Each move gets dq (quantity) and dv (value at cost).
function fdFifoRun(item,mine){
  const op=mine.filter(x=>x.type==='opening'&&x.at).sort((a,b)=>String(b.at).localeCompare(String(a.at)))[0];const oi=op?mine.indexOf(op):-1;
  const rest=mine.filter((x,xi)=>x.type!=='opening'&&x.at&&(!op||String(x.at)>String(op.at)||(String(x.at)===String(op.at)&&xi>oi)))
    .sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.at).localeCompare(String(b.at)));
  const firstIn=rest.find(x=>x.type==='receive'&&Number(x.rate)>0);
  let last=op&&Number(op.rate)>0?Number(op.rate):firstIn?Number(firstIn.rate):Number(item.rate)||0;
  const openQty=op?Number(op.qty)||0:0;const L=[];let neg=0;if(openQty>0)L.push({q:openQty,r:last});else if(openQty<0)neg=-openQty;
  const openVal=FD_R2(openQty>0?openQty*last:openQty*last);const moves=[];
  rest.forEach(x=>{const raw=Number(x.qty)||0;const sg=x.type==='count'?Math.sign(raw):(FD_MOVE_SIGN[x.type]||0);if(!sg||!raw)return;let q=Math.abs(raw);
    if(sg>0){const r=Number(x.rate)>0?Number(x.rate):last;let left=q;if(neg>0){const u=Math.min(neg,left);neg-=u;left-=u;}if(left>0)L.push({q:left,r});if(x.type==='receive'&&Number(x.rate)>0)last=Number(x.rate);
      moves.push({x,dq:q,dv:FD_R2(q*r)});}
    else{let cost=0,need=q;while(need>1e-9&&L.length){const l=L[0];const u=Math.min(l.q,need);cost+=u*l.r;l.q-=u;need-=u;if(l.q<=1e-9)L.shift();}if(need>1e-9){neg+=need;cost+=need*last;}
      moves.push({x,dq:-q,dv:-FD_R2(cost)});}});
  const qty=FD_R2(L.reduce((t,l)=>t+l.q,0)-neg);const value=FD_R2(L.reduce((t,l)=>t+l.q*l.r,0)-neg*last);
  return{openQty,openVal,openDate:op&&op.date?String(op.date):'',moves,qty,value,unit:qty>0?FD_R2(value/qty):last,last};}
let _fdFifoMemo={k1:null,k2:null,v:null};
// FIFO for every item of the outlet (memo until the log or the items change).
function fdFifoAll(sid){const k1=cachedLocalGet(outletKey('salonos_inventory_log',sid))||'';const k2=cachedLocalGet(outletKey('salonos_inventory_items',sid))||'';
  if(_fdFifoMemo.sid===sid&&_fdFifoMemo.k1===k1&&_fdFifoMemo.k2===k2)return _fdFifoMemo.v;
  const log=typeof loadInvLog==='function'?loadInvLog(sid):[];const by={};log.forEach(x=>{if(x&&x.itemId!=null)(by[x.itemId]=by[x.itemId]||[]).push(x);});
  // no opening entry yet (the ledger starts when Inventory is first opened): the opening is worked back from today's quantity
  const v={};fdStock(sid).forEach(i=>{let mine=by[i.id]||[];if(mine.length&&!mine.some(x=>x.type==='opening')){const net=mine.filter(x=>x.at).reduce((t,x)=>t+(x.type==='count'?Number(x.qty)||0:(FD_MOVE_SIGN[x.type]||0)*(Number(x.qty)||0)),0);mine=[{type:'opening',at:' ',qty:FD_R2((Number(i.qty)||0)-net),rate:Number(i.rate)||0},...mine];}
    v[i.id]=mine.some(x=>x.type==='opening')?fdFifoRun(i,mine):{openQty:Number(i.qty)||0,openVal:FD_R2((Number(i.qty)||0)*(Number(i.rate)||0)),moves:[],qty:Number(i.qty)||0,value:FD_R2((Number(i.qty)||0)*(Number(i.rate)||0)),unit:Number(i.rate)||0,last:Number(i.rate)||0};});
  _fdFifoMemo={sid,k1,k2,v};return v;}
// Value of an item now at FIFO cost (its own quantity, valued at the cost of the layers still on hand).
function fdItemValue(sid,i){const f=fdFifoAll(sid)[i.id];const q=Number(i.qty)||0;if(!f)return FD_R2(q*(Number(i.rate)||0));return f.qty===q?f.value:FD_R2(q*(f.unit||Number(i.rate)||0));}
function fdItemUnitCost(sid,i){const f=fdFifoAll(sid)[i.id];return f&&f.unit>0?f.unit:Number(i.rate)||0;}
// Stock value at FIFO cost at the end of a day; null when the stock log starts after that day (not known).
function fdStockValueAsOf(sid,iso){const log=typeof loadInvLog==='function'?loadInvLog(sid):[];const first=log.map(x=>x&&String(x.date||'')).filter(Boolean).sort()[0];if(!first||first>iso)return null;
  const F=fdFifoAll(sid);let t=0;Object.values(F).forEach(f=>{if(f.openDate&&f.openDate>iso)return;t+=f.openVal;f.moves.forEach(({x,dv})=>{if(String(x.date||'')<=iso)t+=dv;});});return FD_R2(t);}
function fdStockValueNow(sid){return FD_R2(fdStock(sid).reduce((t,i)=>t+fdItemValue(sid,i),0));}
// Stock statement for a month at FIFO cost (inactive items with stock or movement included).
fdStockStatement=function(sid,ym){
  const from=ym+'-01';const d=new Date(from+'T00:00:00');const to=localIsoOf(new Date(d.getFullYear(),d.getMonth()+1,0));const F=fdFifoAll(sid);
  return fdStock(sid).map(i=>{const f=F[i.id];if(!f)return null;let oq=f.openQty,ov=f.openVal,inQ=0,inV=0,used=0,usedV=0,wo=0,woV=0,adj=0,adjV=0;
    f.moves.forEach(({x,dq,dv})=>{const dt=String(x.date||'');if(dt>to)return;if(dt<from){oq+=dq;ov+=dv;return;}
      if(x.type==='return'&&x.reversal){used-=dq;usedV-=dv;}else if(['receive','transfer-in','return'].includes(x.type)){inQ+=dq;inV+=dv;}
      else if(['issue','sale','transfer-out'].includes(x.type)){used-=dq;usedV-=dv;}else if(x.type==='writeoff'){wo-=dq;woV-=dv;}else if(x.type==='count'){adj+=dq;adjV+=dv;}});
    const closing=FD_R2(oq+inQ-used-wo+adj);const closeV=Math.round(ov+inV-usedV-woV+adjV);
    return{name:i.name,unit:i.unit,inactive:i.active===false,opening:FD_R2(oq),inQ:FD_R2(inQ),used:FD_R2(used),wo:FD_R2(wo),adj:FD_R2(adj),closing,rate:closing>0?FD_R2(closeV/closing):FD_R2(f.last),
      openV:Math.round(ov),inV:Math.round(inV),usedV:Math.round(usedV),woV:Math.round(woV),adjV:Math.round(adjV),closeV};}).filter(x=>x&&(x.opening||x.inQ||x.used||x.wo||x.adj||x.closing));};
// Batches never hold more than the stock (earliest expiry goes first), so sold / used stock is not flagged as expiring.
// Order stock goes out of batches: unexpired by earliest expiry, already-expired last (it waits to be written off).
function fdBatchOrder(a,b){const t=fdTodayIso();const ea=a.expiry&&a.expiry<t?1:0,eb=b.expiry&&b.expiry<t?1:0;return ea-eb||String(a.expiry||'9').localeCompare(String(b.expiry||'9'));}
function fdLiveBatches(i){const B=(i&&i.batches||[]).filter(b=>Number(b.qty)>0).map(b=>({...b,qty:Number(b.qty)}));let over=B.reduce((t,b)=>t+b.qty,0)-Math.max(0,Number(i&&i.qty)||0);
  if(over>1e-9)B.slice().sort(fdBatchOrder).forEach(b=>{if(over<=1e-9)return;const u=Math.min(b.qty,over);b.qty=FD_R2(b.qty-u);over-=u;});return B.filter(b=>b.qty>0);}
fdExpiring=function(sid,items){if(!controlOn('expiryAlerts',sid))return[];const lim=controlLimit('expiryAlerts',sid)||30;const t=fdTodayIso();const until=localIsoOf(new Date(Date.now()+lim*864e5));const out=[];
  (items||fdStock(sid)).forEach(i=>fdLiveBatches(i).forEach(b=>{if(b.expiry&&b.qty>0&&b.expiry<=until)out.push({i,b,expired:b.expiry<t});}));return out.sort((a,b)=>String(a.b.expiry).localeCompare(String(b.b.expiry)));};
// Takes qty out of batches and returns what was taken. Call it after the item's quantity has come down: stock with no
// batch goes first, then unexpired batches by earliest expiry, expired last.
function fdTakeBatchList(item,qty){const B=(item.batches||[]).filter(b=>Number(b.qty)>0).map(b=>({...b,qty:Number(b.qty)}));let need=Number(qty)||0;const free=Math.max(0,(Number(item.qty)||0)+need-B.reduce((t,b)=>t+b.qty,0));need-=Math.min(free,need);item.batches=B;const took=[];B.slice().sort(fdBatchOrder).forEach(b=>{if(need<=0)return;const u=Math.min(b.qty,need);b.qty=FD_R2(b.qty-u);need-=u;if(u>0)took.push({batch:b.batch,expiry:b.expiry,qty:FD_R2(u)});});
  item.batches=item.batches.filter(b=>b.qty>0);return took;}
fdTakeBatches=function(item,qty){fdTakeBatchList(item,qty);};
// Write off a quantity (damaged, broken, spilt, expired …), valued at FIFO cost.
function fdWriteOffQty(sid,itemId,qty,reason,date){const S=fdStock(sid);const it=S.find(i=>i.id===itemId);const q=Number(qty)||0;if(!it)return'Item not found';if(!(q>0))return'Enter the quantity';
  const dt=date||fdTodayIso();if(dt>fdTodayIso())return'The date cannot be after today';if(typeof isBackdateBlocked==='function'&&isBackdateBlocked(sid,dt))return backdateBlockMessage(sid);
  const unit=fdItemUnitCost(sid,it);it.qty=FD_R2((Number(it.qty)||0)-q);const took=fdTakeBatchList(it,q);fdSaveStock(sid,S);const val=Math.round(q*unit);
  safeLocalSet(fdWriteOffKey(sid),JSON.stringify([...fdWriteOffs(sid),{date:dt,itemId,name:it.name,batch:took.map(b=>b.batch).filter(Boolean).join(', '),expiry:took.map(b=>b.expiry).filter(Boolean).join(', '),qty:q,value:val,reason:reason||'Damaged',by:(currentSessionUser()||{}).name||''}].slice(-500)));
  if(typeof logInvMove==='function')logInvMove(sid,it,'writeoff',q,unit,{date:dt,reason:reason||'Damaged'});try{logAuditEvent(sid,{entity:'Stock',entityId:itemId,action:'Written off',summary:q+' '+it.unit+' '+it.name+' — '+FD_M(val)+' ('+(reason||'Damaged')+')'});}catch(e){}return'';}
fdWriteOffBatch=function(sid,itemId,batch,reason){const it=fdStock(sid).find(i=>i.id===itemId);if(!it)return'Item not found';const b=fdLiveBatches(it).find(x=>x.batch===batch.batch&&x.expiry===batch.expiry);if(!b)return'Batch not found';
  const S=fdStock(sid);const it2=S.find(i=>i.id===itemId);it2.batches=fdLiveBatches(it2).filter(x=>!(x.batch===b.batch&&x.expiry===b.expiry));const unit=fdItemUnitCost(sid,it2);it2.qty=FD_R2((Number(it2.qty)||0)-b.qty);fdSaveStock(sid,S);const val=Math.round(b.qty*unit);
  safeLocalSet(fdWriteOffKey(sid),JSON.stringify([...fdWriteOffs(sid),{date:fdTodayIso(),itemId,name:it2.name,batch:b.batch,expiry:b.expiry,qty:b.qty,value:val,reason:reason||'Expired',by:(currentSessionUser()||{}).name||''}].slice(-500)));
  if(typeof logInvMove==='function')logInvMove(sid,it2,'writeoff',b.qty,unit,{reason:reason||'Expired'});try{logAuditEvent(sid,{entity:'Stock',entityId:itemId,action:'Written off',summary:b.qty+' '+it2.unit+' '+it2.name+' — '+FD_M(val)+' ('+(reason||'Expired')+')'});}catch(e){}return'';};
// Transfer: batches go with the stock, valued at the sending outlet's FIFO cost (both log entries carry it, and the other outlet).
fdTransferStock=function(fromSid,toSid,itemId,qty,date){
  const A=fdStock(fromSid);const it=A.find(x=>x.id===itemId);const q=Number(qty)||0;if(!it||!(q>0))return'Choose the item and quantity.';if(q>(Number(it.qty)||0))return'Only '+it.qty+' '+it.unit+' in stock.';
  const dt=date||fdTodayIso();const unit=fdItemUnitCost(fromSid,it);it.qty=FD_R2((Number(it.qty)||0)-q);const took=fdTakeBatchList(it,q);fdSaveStock(fromSid,A);
  const B=fdStock(toSid);let d=B.find(x=>(it.barcode&&x.barcode===it.barcode)||String(x.name).toLowerCase()===String(it.name).toLowerCase());
  if(!d){d={...it,id:'SKU-'+toSid+'-'+Date.now().toString().slice(-6),qty:0,batches:[]};B.push(d);}if(d.active===false)d.active=true;
  d.qty=FD_R2((Number(d.qty)||0)+q);d.batches=[...fdLiveBatches(d),...took.filter(b=>b.batch||b.expiry).map(b=>({...b,received:dt}))];fdSaveStock(toSid,B);
  if(typeof logInvMove==='function'){logInvMove(fromSid,it,'transfer-out',q,unit,{date:dt,toSid:Number(toSid)});logInvMove(toSid,d,'transfer-in',q,unit,{date:dt,fromSid:Number(fromSid)});}
  try{logAuditEvent(fromSid,{entity:'Stock',entityId:it.id,action:'Transferred out',summary:q+' '+it.unit+' '+it.name+' → outlet '+toSid+' at '+FD_M(unit)+' each'});logAuditEvent(toSid,{entity:'Stock',entityId:d.id,action:'Transferred in',summary:q+' '+it.unit+' '+it.name+' from outlet '+fromSid});}catch(e){}
  return'';};
// “Used” per item over N days, net of bill reversals.
fdStockMovers=function(sid,days){const from=localIsoOf(new Date(Date.now()-(days||30)*864e5));const used={};fdUseEntries(typeof loadInvLog==='function'?loadInvLog(sid):[]).forEach(x=>{if(String(x.date)>=from)used[x.itemId]=FD_R2((used[x.itemId]||0)+(Number(x.qty)||0));});return used;};
function fdSoldMovers(sid,days){const from=localIsoOf(new Date(Date.now()-(days||30)*864e5));const used={};fdUseEntries(typeof loadInvLog==='function'?loadInvLog(sid):[]).forEach(x=>{if(x.type==='sale'&&String(x.date)>=from)used[x.itemId]=FD_R2((used[x.itemId]||0)+(Number(x.qty)||0));});return used;}
// Quantity still to come on open purchase orders, per item id.
function fdOnOrder(sid,items){const out={};const P=(typeof loadPOs==='function'?loadPOs(sid):[]).filter(p=>p&&!['Received','Cancelled','Closed'].includes(p.status));const L=items||fdStock(sid);
  P.forEach(p=>(p.lines||[]).forEach(l=>{const left=Math.max(0,(Number(l.qty)||0)-(Number(l.received)||0));if(!left)return;const nm=String(l.name||'').replace(/\s*\[.*\]$/,'').toLowerCase();const it=L.find(i=>(l.itemId&&i.id===l.itemId)||String(i.name).toLowerCase()===nm);if(it)out[it.id]=FD_R2((out[it.id]||0)+left);}));return out;}
// Goods received vs supplier bills (last N days): receipts with a supplier, grouped by supplier bill no.
function fdGrnCheck(sid,days){const from=localIsoOf(new Date(Date.now()-(days||90)*864e5));const V=typeof loadVendors==='function'?loadVendors(sid)||[]:[];const vn=id=>(V.find(v=>String(v.id)===String(id))||{}).name||'Supplier';
  const inv=(typeof loadVendorInvoices==='function'?loadVendorInvoices(sid)||[]:[]).filter(i=>i&&i.docNature!=='Performa Invoice');const norm=s=>String(s||'').replace(/[^a-z0-9]/gi,'').toLowerCase();
  const G={};(typeof loadInvLog==='function'?loadInvLog(sid):[]).forEach(x=>{if(!x||x.type!=='receive'||!x.vendorId||String(x.date)<from)return;const k=x.vendorId+'|'+norm(x.billNo);const g=G[k]=G[k]||{vendorId:x.vendorId,vendor:vn(x.vendorId),billNo:x.billNo||'',date:x.date,value:0,lines:0};g.value+=(Number(x.qty)||0)*(Number(x.rate)||0);g.lines++;if(String(x.date)<g.date)g.date=x.date;});
  return Object.values(G).map(g=>{g.value=Math.round(g.value);if(!g.billNo)return{...g,status:'No supplier bill no.'};const b=inv.find(i=>String(i.vendorId)===String(g.vendorId)&&norm(i.invoiceNo)===norm(g.billNo));
    if(!b)return{...g,status:'Supplier bill not entered'};const amt=Number(b.amount)||0;const ex=amt-(Number(b.cgst)||0)-(Number(b.sgst)||0)-(Number(b.igst)||0);const ok=[amt,ex].some(a=>a>0&&Math.abs(a-g.value)<=Math.max(10,a*0.02));
    return{...g,bill:b,billAmt:Math.round(amt),status:ok?'Matches':'Amount differs'};}).filter(g=>g.status!=='Matches').sort((a,b)=>String(b.date).localeCompare(String(a.date)));}
// Inventory date fields: not after today, not before the back-dated entry limit.
function fdStockDateErr(sid,iso){if(!iso)return'Enter the date';if(iso>fdTodayIso())return'The date cannot be after today';if(typeof isBackdateBlocked==='function'&&isBackdateBlocked(sid,iso))return backdateBlockMessage(sid);return'';}
