// ── Faster pages (test build) ──
// Remembers the results of the heavy checks behind the dashboards, the P&L checks and the Master
// Dashboard overview. A result is reused only while no stored data has changed (storeVersion goes
// up on every save, other tab or cloud pull) and for at most 5 minutes; a saved-snapshot read
// (approved incentive plan overlay) always recalculates.
const SPEED_TTL=5*60*1000;
const _speedCache=new Map();
function speedMemo(name,fn){
  if(typeof fn!=='function'||fn.__speed)return fn;
  const w=function(...args){
    if(typeof _lsOverlay!=='undefined'&&_lsOverlay)return fn.apply(this,args);
    let key;try{key=name+'|'+JSON.stringify(args,(k,v)=>v&&typeof v==='object'&&v.id!=null&&k!==''?'#'+v.id:v);}catch(e){return fn.apply(this,args);}
    const ver=typeof storeVersion==='function'?storeVersion():0;const now=Date.now();const hit=_speedCache.get(key);
    if(hit&&hit.ver===ver&&now-hit.at<SPEED_TTL)return hit.val;
    const val=fn.apply(this,args);_speedCache.set(key,{val,ver,at:now});
    if(_speedCache.size>800){const cut=[..._speedCache.keys()].slice(0,200);cut.forEach(k=>_speedCache.delete(k));}
    return val;};
  w.__speed=true;w.__orig=fn;return w;
}
function speedClear(){_speedCache.clear();}
(function(){
  const names=['mcForecast','duePlan','cashBookDays','tdsPlan','pewAnalyse','pewBankChargeWarn','pvcRows','smAnalyse','uxOutletMonth','bankChargeDays','ownerReportData','mcCashDeposits'];
  names.forEach(n=>{try{const f=(0,eval)(n);if(typeof f==='function')(0,eval)(n+'=speedMemo('+JSON.stringify(n)+','+n+')');}catch(e){}});
})();
