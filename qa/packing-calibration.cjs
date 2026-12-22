'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {appVM}=require('./app-vm.cjs');

// Use the planner's own poll and storage, with synthetic setups and no network.
const planner=()=>appVM({bike:false,advisor:false});
const report=(id,change={})=>({
  setupId:id,at:'2026-01-01T10:00:00.000Z',verdict:'exact',reported:0,
  mounted:22,packEff:.88,predictedSpare:10,predictedSpill:0,...change
});
function pool(rows){
  const {run}=planner();
  run('FEEDBACK='+JSON.stringify(rows)+'.map(normaliseReport).filter(Boolean)');
  return JSON.parse(run('JSON.stringify(calibration())'));
}
const trio=change=>pool(['one','two','three'].map(id=>report(id,change)));

test('[LC-PACK-CAL] three confirmations leave the prediction and default unchanged',async()=>{
  const {run}=planner();
  run("SETUPS=['a','b','c'].map(id=>({id,factor:packEff(),predicted:{spare:10,spilled:0,mounted:22}}))");
  for(const id of ['a','b','c']) await run("recordFeedback('"+id+"','exact',0)");
  assert.deepEqual(JSON.parse(run('JSON.stringify(calibration())')),
    {n:3,ready:true,meanErr:0,suggested:.88,current:.88});
  await run("recordFeedback('a','more',1)");
  assert.equal(run('calibration().n'),3);
  assert.equal(run('calibration().meanErr'),.33);
  assert.equal(run('calibration().suggested'),.893);
  assert.equal(run('packEff()'),.88);
  assert.equal(run("usableL({pos:'seat',L:10})"),8.8);
  assert.equal(run("window.localStorage.getItem('loadcheck:packEff')"),null);
});

test('[LC-PACK-CAL] extra room is relative to the forecast, including a predicted shortage',()=>{
  for(const predictedSpill of [0,2]){
    const c=trio({verdict:'more',reported:1,predictedSpill});
    assert.equal(c.meanErr,1);
    assert.equal(c.suggested,.92);
    assert.equal(trio({predictedSpill}).meanErr,0);
  }
});

test('[LC-PACK-CAL] unpacked litres are an actual shortage, compared with the signed forecast',()=>{
  const shortage={verdict:'less',reported:-2.5};
  assert.equal(trio({...shortage,predictedSpill:2.5}).meanErr,0);
  assert.equal(trio({...shortage,predictedSpill:1}).meanErr,-1.5);
  assert.equal(trio({...shortage,predictedSpare:1}).meanErr,-3.5);
  assert.equal(trio({...shortage,predictedSpare:10}).suggested,.7);
  assert.equal(trio({verdict:'more',reported:5}).suggested,1);
});

test('[LC-PACK-CAL] corrections count once, notes and empty or incomplete plans do not qualify',()=>{
  const newer=report('one',{at:'2026-01-02T10:00:00.000Z'});
  const older=report('one',{verdict:'more',reported:5});
  const rows=[newer,older,report('two'),report('one',{kind:'note',note:'example'}),
    report('other',{kind:'note'}),report('empty',{mounted:0}),report('missing',{predictedSpare:null}),
    report('comment',{kind:'feedback',step:1,message:'Example'})];
  assert.deepEqual(pool(rows),{n:2,ready:false});
  for(const order of [rows,rows.slice().reverse()]){
    const c=pool([...order,report('three')]);
    assert.equal(c.n,3);
    assert.equal(c.meanErr,0);
  }
});

test('[LC-PACK-CAL] a local trial uses the factor that sized each setup',()=>{
  assert.equal(trio({packEff:.8,mounted:20}).suggested,.8);
  const mixed=pool([report('one'),report('two',{packEff:.8,mounted:20}),report('three',{packEff:.9,mounted:45})]);
  assert.equal(mixed.suggested,.87);
  assert.equal(mixed.current,.88);
});
