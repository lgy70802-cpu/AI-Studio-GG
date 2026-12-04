'use strict';
const assert = require('node:assert/strict');
require('./motion.js');
require('./timeline.js');
const { ChronoDanceTrajectoryPlanner, planProgram, poseForDigits, poseForTime, limits, pieces, stopped, normalize, travel } = globalThis.ChronoDanceMotion;
const { ChronoDanceSharedTimeline, HostMonotonicCalibration } = globalThis.ChronoDanceTimeline;

const minute = 60_000;
const day = Date.UTC(2026, 11, 4);
const quiet = { motionMode: 'Quiet', danceEveryMinutes: 1 };
const active = { motionMode: 'Active', danceEveryMinutes: 1 };
const epoch = { id: 'qa', at: 100, wall: day };
const near = (actual, expected, limit, label) => assert(Math.abs(actual - expected) <= limit, label + ': ' + actual + ' vs ' + expected);
const digitsAt = t => { const d = new Date(t); return String(d.getUTCHours()).padStart(2,'0') + String(d.getUTCMinutes()).padStart(2,'0'); };
const settled = (hands, wall) => hands.forEach((hand, i) => {
  near(travel(hand.angle, poseForTime(wall)[i]), 0, .1, 'settled angle');
  near(hand.velocity, 0, .001, 'settled velocity');
  near(hand.acceleration, 0, .001, 'settled acceleration');
});
const samePose = (a, b) => assert.deepEqual(a.hands, b.hands);
// Independent compass fixtures from ClockClock24 tests/core.test.cjs.
const patterns = [
  'ES SW NS NS NE NW', '_ SS _ NS _ NN', 'EE SW ES NW NE WW',
  'EE SW EE NW EE NW', 'SS SS NE NS _ NN', 'ES WW NE SW EE NW',
  'ES WW NS SW NE NW', 'EE SW _ NS _ NN', 'ES SW NE SW NE NW', 'ES SW NE NS EE NW',
];
const compass = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
let glyphChecks = 0;
for (let pos = 0; pos < 4; pos++) for (let digit = 0; digit < 10; digit++) {
  const type = ['0','0','0','0']; type[pos] = String(digit);
  const pose = poseForDigits(type.join(''));
  const actual = [];
  for (let row = 0; row < 3; row++) for (let col = pos * 2; col < pos * 2 + 2; col++)
    actual.push(...pose.slice((row * 8 + col) * 2, (row * 8 + col) * 2 + 2));
  const seen = [];
  for (let i = 0; i < actual.length; i += 2) {
    seen.push(actual[i] === 225 && actual[i + 1] === 225 ? '_' : [compass[actual[i]], compass[actual[i + 1]]].sort().join(''));
  }
  assert.deepEqual(seen, patterns[digit].split(' ').map(pair => [...pair].sort().join('')));
  glyphChecks++;
}
assert.equal(glyphChecks,40);
assert.equal(travel(350,10),20);
assert.equal(travel(10,350),-20);
assert.equal(travel(10,20,'counterclockwise',2),-1070);
assert.equal(travel(350,10,'clockwise',2),740);

const planner = new ChronoDanceTrajectoryPlanner(limits.Active);
for (const [a,b] of [[0,1080],[10,-455],[350,375]]) {
  const track = planner.plan(stopped(a),stopped(b),100);
  assert(planner.validates(track),'analytic extrema bounded');
  near(track.sample(100+track.duration).angle,b,1e-6,'unwrapped endpoint');
}
const from = {angle:12,velocity:45,acceleration:35}, to = {angle:130,velocity:-20,acceleration:30};
const bounded = planner.plan(from,to,0);
assert(planner.validates(bounded));
for(const key of ['angle','velocity','acceleration']){
  near(bounded.sample(0)[key],from[key],1e-8,key);
  near(bounded.sample(bounded.duration)[key],to[key],1e-8,key);
}

let program = planProgram({id:'0',start:0,mode:'Active',piece:pieces[0],destination:poseForTime(day),initial:poseForTime(day),targetWall:day});
assert.equal(new Set(program.paths).size,48);
assert.equal(new Set(program.paths.map(tracks=>tracks.at(-1).duration)).size,1);
assert(new Set(program.paths[0].map(track=>track.duration)).size>1);
for (let i=1;i<=72;i++) {
  const at = program.start + (i % 5 === 0 ? 2350 : 350 + i*19);
  const prev = program.sample(at);
  const next = planProgram({id:String(i),start:at,mode:'Active',piece:pieces[i%pieces.length],destination:poseForTime(day+i*minute),previous:program,targetWall:day+i*minute});
  const pose=next.sample(at), after=next.sample(at+.01);
  for(let hand=0;hand<48;hand++){
    near(pose[hand].angle,prev[hand].angle,.001,'angle across interruption');
    near(pose[hand].velocity,prev[hand].velocity,.1,'velocity across interruption');
    near(pose[hand].acceleration,prev[hand].acceleration,1,'acceleration across interruption');
    near(after[hand].velocity,pose[hand].velocity,.1,'velocity immediately after interruption');
    near(after[hand].acceleration,pose[hand].acceleration,1,'acceleration immediately after interruption');
  }
  next.paths.flat().forEach(track=>assert(planner.validates(track),'interrupted segment safety envelope'));
  settled(next.sample(next.end),day+i*minute);
  program=next;
}
console.log('PASS 48 independent hands, 40 glyph positions, cross-zero, both directions, 72 interruptions and continuous derivatives');

let simulated = 0;
for (const motionMode of ['Quiet','Elegant','Active']) {
  const engine = new ChronoDanceSharedTimeline({motionMode,danceEveryMinutes:1},epoch);
  for(let i=1;i<=1440;i++){
    const at=epoch.at+i*minute+250;
    engine.advance(at);
    const target=day+i*minute;
    assert.equal(engine.lastStart.hostAt,at);
    assert.equal(engine.program.targetWall,target);
    assert.equal(digitsAt(target),digitsAt(engine.sample(at).targetWall));
    settled(engine.sample(engine.program.end).hands,target);
    const envelope=new ChronoDanceTrajectoryPlanner(limits[motionMode]);
    for(const track of engine.program.paths.flat()) assert(envelope.validates(track),'phase envelope');
    simulated++;
  }
  assert.equal(engine.count,1440);
  assert.equal(engine.rotation,motionMode==='Quiet'?0:1440);
}
assert.equal(simulated,4320);
console.log('PASS 4,320 minute transitions and midnight in all three modes');

const engine = new ChronoDanceSharedTimeline(active,epoch);
const manualAt=epoch.at+minute+250;
engine.command({kind:'play',at:manualAt});
engine.advance(manualAt);
engine.command({kind:'play',at:manualAt});
assert.equal(engine.count,1);
assert.equal(engine.rotation,1);
assert.equal(engine.lastStart.kind,'play');
engine.advance(epoch.at+2*minute+250);
assert.equal(engine.lastStart.piece,pieces[1]);
const freeze=epoch.at+2*minute+2050;
engine.command({kind:'pause',at:freeze});
const frozen = engine.sample(freeze);
samePose(frozen,engine.sample(freeze+900));
engine.command({kind:'resume',at:freeze+900});
samePose(engine.sample(freeze+900),frozen);
const wakeAt=epoch.at+3*minute;
engine.command({kind:'resync',at:wakeAt,wall:day+2*minute-300});
assert.equal(engine.lastStart.kind,'resync');
const rotationBeforeRecross=engine.rotation;
engine.advance(wakeAt+551);
assert.equal(engine.rotation,rotationBeforeRecross);
assert.equal(engine.program.targetWall,day+2*minute);
const beforeSleep=engine.count;
engine.command({kind:'resync',at:wakeAt+600,wall:day+720*minute});
assert.equal(engine.count,beforeSleep+1);
assert.equal(engine.program.targetWall,day+720*minute);
assert.equal(engine.nextMinute,Math.floor(day / minute)+721);
const acrossPause=new ChronoDanceSharedTimeline(active,epoch);
const frozenAt=epoch.at+minute-300;
acrossPause.command({kind:'pause',at:frozenAt});
const parked=acrossPause.sample(frozenAt);
acrossPause.advance(frozenAt+2200);
samePose(parked,acrossPause.sample(frozenAt+2200));
acrossPause.command({kind:'resume',at:frozenAt+2200});
assert.equal(acrossPause.program.targetWall,day+minute+1900);
assert.equal(acrossPause.rotation,0);
settled(acrossPause.program.sample(acrossPause.program.end),day+minute);
const slightRollback=new ChronoDanceSharedTimeline(active,epoch);
slightRollback.advance(epoch.at+minute+250);
slightRollback.command({kind:'resync',at:epoch.at+minute+310,wall:day+minute-140});
slightRollback.advance(epoch.at+minute+310+140+250);
assert.equal(slightRollback.rotation,1,'450ms rollback must not advance round robin');
console.log('PASS manual priority, deduplication, round robin, pause across minutes, resume, clock rollback and sleep');

const events=[
  {kind:'play',at:1250},
  {kind:'pause',at:3150},
  {kind:'resume',at:4120},
  {kind:'play',at:7450},
  {kind:'resync',at:13000,wall:day+2*minute+3700},
];
function replay() {
  const view=new ChronoDanceSharedTimeline(active,epoch);
  let cursor=0;
  return {
    sample(now){
      while(cursor<events.length&&events[cursor].at<=now) view.command(events[cursor++]);
      view.advance(now);
      return view.sample(now);
    },
    view,
  };
}
const preview=replay(), device=replay();
for(let at=100;at<17000;at+=Math.floor(1000/7)) preview.sample(at);
for(let at=100;at<5500;at+=Math.floor(1000/30)) device.sample(at);
samePose(preview.sample(17000),device.sample(17000));
assert.equal(preview.view.program.end,device.view.program.end);
const reconnected=replay();
samePose(device.sample(17500),reconnected.sample(17500));
const a=new HostMonotonicCalibration(),b=new HostMonotonicCalibration();
a.observe(10,20,1015,0); b.observe(710,720,1015,0);
assert.equal(a.now(100),b.now(800));
b.observe(100,110,19005,1);
assert.equal(b.now(105),19005);
assert.equal(b.now(102),19005);
console.log('PASS independent sampling, missed intervals, reconnect replay and independent monotonic origins');
