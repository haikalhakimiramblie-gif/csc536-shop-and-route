export const PASS_MARKS=600;
export const PASS_PERCENT=60;
export const marks=(mistakes=0)=>Math.max(0,1000-200*mistakes);
export const passed=score=>score>=PASS_MARKS;
export const markPercent=score=>Math.round((Math.max(0,Math.min(1000,Number(score)||0))/1000)*100);
export const passedPercent=pct=>Number(pct)>=PASS_PERCENT;

const shiftCheckKeys=['goal','route','tree','cash','save'];
export function shiftMastery(pointsMap,checkKeys=shiftCheckKeys){
  const keys=Array.isArray(checkKeys)?checkKeys:shiftCheckKeys.slice(0,Math.max(0,Number(checkKeys)||0));
  const passedChecks=keys.filter(k=>Boolean(pointsMap?.[k])).length;
  const totalChecks=keys.length;
  const percent=totalChecks>0?Math.round((passedChecks/totalChecks)*100):0;
  return {passedChecks,totalChecks,percent,passed:passedPercent(percent)};
}

const stageKeys=['goal','order','route','tree','cash','save'];
export function earnedScore({phase,book,stageMarks,carriedScore=0}){
  const current=phase==='ledger'?(book?'save':'cash'):phase;
  const completed=phase==='result'?stageKeys.length:Math.max(0,stageKeys.indexOf(current));
  return stageKeys.slice(0,completed).reduce((total,key)=>{
    const value=stageMarks?.[key];
    return total+(passed(value)?value:0);
  },carriedScore);
}
export function submit(log,key,correct){const count=log[key]??={right:0,wrong:0};count[correct?'right':'wrong']++}
export function summary(log){let right=0,wrong=0;const review=[];for(const [key,v] of Object.entries(log)){right+=v.right;wrong+=v.wrong;if(v.wrong)review.push(key)}review.sort((a,b)=>log[b].wrong-log[a].wrong);return {right,wrong,accuracy:right+wrong?Math.round(100*right/(right+wrong)):null,review}}
export function scoreStrip(log,t){const {right,wrong,accuracy}=summary(log);return `<div class="attempt-score" aria-live="polite" data-right="${right}" data-wrong="${wrong}"><span>${t('Correct','Betul')} <b>${right}</b></span><span>${t('Incorrect','Salah')} <b>${wrong}</b></span><span>${t('Accuracy','Ketepatan')} <b>${accuracy===null?'–':accuracy+'%'}</b></span></div>`}
