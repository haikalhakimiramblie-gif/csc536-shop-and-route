import test from 'node:test';import assert from 'node:assert/strict';import * as score from '../mjs/score.mjs';
const {submit,summary,marks,passed,PASS_MARKS,PASS_PERCENT,markPercent,passedPercent,shiftMastery}=score;

test('total adds only finished stages to the score carried from earlier shifts',()=>{
  const state={phase:'goal',book:0,carriedScore:1600,stageMarks:{goal:600,order:1000,route:1000,tree:1000,cash:800,save:1000}};
  assert.equal(score.earnedScore({phase:'goal',book:0}),0);
  assert.equal(score.earnedScore(state),1600);
  assert.equal(score.earnedScore({...state,phase:'order'}),2200);
  assert.equal(score.earnedScore({...state,phase:'route'}),3200);
  assert.equal(score.earnedScore({...state,phase:'ledger',book:1}),6000);
  assert.equal(score.earnedScore({...state,phase:'result'}),7000);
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
  assert.deepEqual(shiftMastery({goal:false,order:true,route:true,tree:false,cash:false,save:false}),{passedChecks:1,totalChecks:5,percent:20,passed:false});
  assert.deepEqual(shiftMastery({goal:true,order:true,route:true,tree:true,cash:true,save:true}),{passedChecks:5,totalChecks:5,percent:100,passed:true});
  assert.deepEqual(shiftMastery({},5),{passedChecks:0,totalChecks:5,percent:0,passed:false});
});
