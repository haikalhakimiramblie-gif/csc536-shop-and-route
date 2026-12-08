export const marks=(mistakes=0)=>Math.max(0,1000-200*mistakes);
export const passed=score=>score>=600;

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
