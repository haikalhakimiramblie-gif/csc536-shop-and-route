import test from 'node:test';import assert from 'node:assert/strict';import * as score from '../mjs/score.mjs';
const {submit,summary,marks,passed,PASS_MARKS,PASS_PERCENT,markPercent,passedPercent,shiftMastery}=score;

test('total adds only finished stages to the score carried from earlier shifts',()=>{
  const state={phase:'goal',book:0,carriedScore:1600,stageMarks:{goal:600,order:1000,route:1000,graphAudit:1000,subgraph:1000,tree:1000,cash:800,save:1000}};
  assert.equal(score.earnedScore({phase:'goal',book:0}),0);
  assert.equal(score.earnedScore(state),1600);
  assert.equal(score.earnedScore({...state,phase:'order'}),2200);
  assert.equal(score.earnedScore({...state,phase:'route'}),3200);
  assert.equal(score.earnedScore({...state,phase:'graphAudit'}),4200);
  assert.equal(score.earnedScore({...state,phase:'subgraph'}),5200);
  assert.equal(score.earnedScore({...state,phase:'tree'}),6200);
  assert.equal(score.earnedScore({...state,phase:'ledger',book:1}),8000);
  assert.equal(score.earnedScore({...state,phase:'result'}),9000);
  assert.equal(score.earnedScore({phase:'order',stageMarks:{goal:600}}),600);
});
test('stage threshold is inclusive and uses unrounded marks',()=>{assert.equal(marks(0),1000);assert.equal(marks(2),600);assert.ok(passed(600));assert.equal(passed(599),false);assert.equal(marks(3),400);assert.equal(marks(9),0)});
test('every checked answer counts, including repeat mistakes; display does not change totals',()=>{const log={};assert.equal(summary(log).accuracy,null);submit(log,'tree',false);submit(log,'tree',false);submit(log,'tree',true);submit(log,'cash',true);const expected={right:2,wrong:2,accuracy:50,review:['tree']};assert.deepEqual(summary(log),expected);assert.deepEqual(summary(JSON.parse(JSON.stringify(log))),expected);assert.deepEqual(summary({}),{right:0,wrong:0,accuracy:null,review:[]})});

test('60% threshold helpers validate stage percentages and whole-shift mastery',()=>{
  assert.equal(PASS_MARKS,600);
  assert.equal(PASS_PERCENT,60);
  assert.equal(markPercent(1000),100);
  assert.equal(markPercent(600),60);
  assert.equal(markPercent(400),40);
  assert.equal(markPercent(0),0);
  assert.equal(passedPercent(59),false);
  assert.equal(passedPercent(60),true);
  assert.equal(passedPercent(88),true);
  assert.deepEqual(shiftMastery({goal:false,route:false,tree:true,cash:true,save:false},5),{passedChecks:2,totalChecks:5,percent:40,passed:false});
  assert.deepEqual(shiftMastery({goal:true,route:true,tree:true,cash:false,save:false},5),{passedChecks:3,totalChecks:5,percent:60,passed:true});
  assert.deepEqual(shiftMastery({goal:false,order:true,route:true,tree:false,cash:false,save:false},5),{passedChecks:1,totalChecks:5,percent:20,passed:false});
  assert.deepEqual(shiftMastery({},5),{passedChecks:0,totalChecks:5,percent:0,passed:false});
});

test('canonical 8-stage scoring, mastery, retry semantics, and failed-shift score guarding work consistently',()=>{
  const {STAGE_KEYS,SHIFT_CHECK_KEYS,MAX_SHIFT_MARKS,shiftScore,evaluateShift,canStillPassShift,applyStageRetry}=score;
  assert.deepEqual(STAGE_KEYS,['goal','order','route','graphAudit','subgraph','tree','cash','save']);
  assert.deepEqual(SHIFT_CHECK_KEYS,STAGE_KEYS);
  assert.equal(MAX_SHIFT_MARKS,8000);

  assert.deepEqual(shiftMastery({goal:true,order:true,route:true,graphAudit:true,subgraph:true,tree:true,cash:true,save:true}),{passedChecks:8,totalChecks:8,percent:100,passed:true});
  assert.deepEqual(shiftMastery({goal:true,order:true,route:true,graphAudit:true,subgraph:true,tree:false,cash:false,save:false}),{passedChecks:5,totalChecks:8,percent:63,passed:true});
  assert.deepEqual(shiftMastery({goal:true,order:true,route:true,graphAudit:true,subgraph:false,tree:false,cash:false,save:false}),{passedChecks:4,totalChecks:8,percent:50,passed:false});
  assert.deepEqual(shiftMastery({goal:true,order:false,route:false,graphAudit:false,subgraph:false,tree:false,cash:false,save:false}),{passedChecks:1,totalChecks:8,percent:13,passed:false});

  const fullMarks={goal:1000,order:800,route:1000,graphAudit:1000,subgraph:600,tree:1000,cash:1000,save:800};
  assert.equal(shiftScore(fullMarks),7200);
  // Missing stageMarks must count as 0, never 1000
  const partialMarks={goal:1000,order:800};
  assert.equal(shiftScore(partialMarks),1800);

  const allTruePoints={goal:true,order:true,route:true,graphAudit:true,subgraph:true,tree:true,cash:true,save:true};
  assert.equal(evaluateShift({stageMarks:partialMarks,points:allTruePoints}).shiftPassed,false);
  assert.equal(evaluateShift({stageMarks:fullMarks,points:allTruePoints}).shiftPassed,true);

  const failedMasteryPoints={goal:true,order:false,route:false,graphAudit:false,subgraph:false,tree:false,cash:true,save:true};
  assert.equal(evaluateShift({stageMarks:fullMarks,points:failedMasteryPoints}).shiftPassed,false);
  // On phase === 'result', failed shift must NOT add failed-shift marks to carriedScore
  assert.equal(score.earnedScore({phase:'result',carriedScore:1600,stageMarks:fullMarks,points:failedMasteryPoints}),1600);
  assert.equal(score.earnedScore({phase:'result',carriedScore:1600,stageMarks:fullMarks,points:allTruePoints,shiftPassed:false}),1600);
  assert.equal(score.earnedScore({phase:'result',carriedScore:1600,stageMarks:fullMarks,points:allTruePoints}),8800);

  // Mid-shift passability check: 0-3 false = still passable; 4+ false = unpassable
  assert.equal(canStillPassShift({goal:false,order:false,route:false}),true);
  assert.equal(canStillPassShift({goal:false,order:false,route:false,graphAudit:false}),false);

  // Stage retry preserves first-attempt miss while resetting marks cleanly to 1000, and keeps cash intact when retrying save
  const state={book:1,stageErrors:{cash:1,save:3},stageMarks:{cash:800,save:400},points:{cash:false,save:false},miss:{cash:true,save:true}};
  applyStageRetry(state,'save');
  assert.equal(state.stageErrors.save,0);
  assert.equal(state.stageMarks.save,1000);
  assert.equal('save' in state.points,false);
  assert.equal(state.miss.save,true);
  assert.equal(state.stageMarks.cash,800);
  assert.equal(state.book,1);

  applyStageRetry(state,'cash');
  assert.equal(state.stageErrors.cash,0);
  assert.equal(state.stageMarks.cash,1000);
  assert.equal(state.book,0);
});
