'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
require('./motion.js');
require('./timeline.js');

const reference = process.argv[2];
assert(reference, 'Pass the extracted ClockClock24-main directory');
const upstream = name => require(path.resolve(reference, 'js', name + '.js'));
const { MotionEngine, shortest, sampleSegment } = upstream('motion');
const { PATTERNS, MEDIUM_PATTERNS, layouts, buildScore, resolve } = upstream('choreography');
const { targetAngles } = upstream('glyphs');
const { pieces, mediumPieces, planProgram, poseForDigits, limits, ChronoDanceTrajectoryPlanner } = globalThis.ChronoDanceMotion;
const { ChronoDanceSharedTimeline, scheduleSettings } = globalThis.ChronoDanceTimeline;
const profile = new Map([['quiet', 'Quiet'], ['medium', 'Elegant'], ['active', 'Active']]);
const wall = Date.UTC(2026, 11, 4);
const toScreen = ({ row, col, hand }) => (row * 8 + col) * 2 + hand;
const near = (a, b, tolerance = 1e-7) => assert(Math.abs(a - b) <= tolerance, `${a} vs ${b}`);

function program(pattern, mode, digits = '0000', start = 0, previous) {
  return planProgram({ id: pattern, start, mode: profile.get(mode), piece: pattern,
    destination: poseForDigits(digits), initial: poseForDigits('2359'), previous, targetWall: wall });
}

function checkFinal(actual, digits) {
  const samples = actual.sample(actual.end);
  const expected = targetAngles(digits);
  for (const hand of layouts) {
    const sample = samples[toScreen(hand)];
    near(shortest(sample.angle, expected[hand.index]), 0);
    near(sample.velocity, 0);
    near(sample.acceleration, 0);
  }
}

function checkParity(pattern, mode) {
  const baseline = new MotionEngine(targetAngles('2359'));
  baseline.animate(targetAngles('0000'), 0, mode, 0, pattern);
  const actual = program(pattern, mode);
  const score = mode === 'quiet' ? [] : buildScore(pattern, mode);
  const proof = new ChronoDanceTrajectoryPlanner(limits[profile.get(mode)]);
  assert.deepEqual(actual.phases.map(phase => phase.name), baseline.timeline.map(phase => phase.name));
  for (const [index, phase] of actual.phases.entries()) {
    const ref = baseline.timeline[index];
    near(phase.start, ref.at, .001);
    near(phase.movementEnd, ref.until, .001);
    near(phase.end, ref.holdUntil, .001);
  }
  for (const hand of layouts) {
    const index = toScreen(hand);
    near(actual.sampleHand(index, 0).angle, targetAngles('2359')[hand.index]);
    const upstreamTracks = baseline.hands[hand.index].segments;
    assert.equal(actual.paths[index].length, upstreamTracks.length);
    for (const [phaseIndex, track] of actual.paths[index].entries()) {
      const ref = upstreamTracks[phaseIndex];
      near(track.startTime, ref.at, .001);
      near(track.duration, ref.ms, .001);
      near(track.targetAngle, ref.end);
      assert(proof.validates(track), 'analytic speed and acceleration bounds');
      if (score[phaseIndex]) {
        const phase = score[phaseIndex];
        near(track.startTime - actual.phases[phaseIndex].start, resolve(phase.delay, hand));
      }
      for (const fraction of [0, .1, .25, .5, .75, .9, 1]) {
        const actualPose = track.sample(track.startTime + track.duration * fraction);
        const sourcePose = sampleSegment(ref, ref.at + ref.ms * fraction);
        near(actualPose.angle, sourcePose.angle, 1e-5);
        near(actualPose.velocity, sourcePose.velocity, 1e-5);
        near(actualPose.acceleration, sourcePose.acceleration, 1e-5);
      }
    }
  }
  checkFinal(actual, '0000');
  return actual;
}

for (const pattern of PATTERNS) test(`Active ${pattern} matches the source score and survives interrupts`, () => {
  const actual = checkParity(pattern, 'active');
  const stages = actual.phases.flatMap(phase => phase.end > phase.movementEnd ?
    [(phase.start + phase.movementEnd) / 2, (phase.movementEnd + phase.end) / 2] :
    [(phase.start + phase.movementEnd) / 2]);
  for (const now of stages) {
    const next = program('scatter', 'active', '1234', now, actual);
    const before = actual.sample(now);
    const after = next.sample(now);
    for (let i = 0; i < 48; i++) {
      near(before[i].angle, after[i].angle, .001);
      near(before[i].velocity, after[i].velocity, .1);
      near(before[i].acceleration, after[i].acceleration, 1);
    }
    for (const track of next.paths.flat()) assert(new ChronoDanceTrajectoryPlanner(limits.Active).validates(track));
    checkFinal(next, '1234');
  }
});

for (const pattern of MEDIUM_PATTERNS) test(`Medium ${pattern} retains the first source stage`, () => checkParity(pattern, 'medium'));
test('Quiet matches the source and returns directly to time', () => checkParity('quiet', 'quiet'));
test('round robin and manual selection preserve the original mode pools', () => {
  assert.deepEqual(pieces, PATTERNS);
  assert.deepEqual(mediumPieces, MEDIUM_PATTERNS);
  for (const [mode, pool] of [['Active', PATTERNS], ['Elegant', MEDIUM_PATTERNS]]) {
    const base = { id: 'test', at: 0, wall };
    const timeline = new ChronoDanceSharedTimeline({ motionMode: mode }, base);
    for (const [i, pattern] of [...pool, pool[0]].entries()) {
      timeline.advance((i + 1) * 60_000 + 250);
      assert.equal(timeline.lastStart.piece, pattern);
    }
    for (const pattern of pool) {
      const manual = new ChronoDanceSharedTimeline({ motionMode: mode, choreography: pattern }, base);
      manual.command({ kind: 'play', at: 60_250 });
      manual.advance(60_250);
      assert.equal(manual.lastStart.piece, pattern);
      assert.equal(manual.count, 1);
    }
  }
});

test('legacy stored selections map at runtime and stay unmodified', () => {
  const aliases = {
    Reassembly: 'scatter', TravelingWave: 'wave', Symmetry: 'symmetry',
    OrbitalDance: 'orbit', Counterflow: 'counterflow', MatrixPulse: 'checker',
  };
  for (const [value, expected] of Object.entries(aliases)) {
    const stored = Object.freeze({ motionMode: 'Active', choreography: value });
    assert.equal(scheduleSettings(stored).piece, expected);
    assert.equal(stored.choreography, value);
  }
  assert.equal(scheduleSettings({ motionMode: 'Elegant', choreography: 'spiral' }).piece, null);
  assert.equal(scheduleSettings({ motionMode: 'Elegant', choreography: 'weave' }).piece, 'weave');
});

test('all twelve scores agree across two samplers after dropped frames', () => {
  for (const pattern of PATTERNS) {
    const epoch = { id: pattern, at: 100, wall };
    const settings = { motionMode: 'Active', choreography: pattern };
    const preview = new ChronoDanceSharedTimeline(settings, epoch);
    const output = new ChronoDanceSharedTimeline(settings, epoch);
    const event = { kind: 'play', at: 1040 };
    preview.command(event);
    output.command(event);
    const { start, end } = preview.program;
    for (let at = start; at < end; at += 33) preview.sample(at);
    for (let at = start; at < start + 2300; at += 142) output.sample(at);
    for (const fraction of [.25, .55, .8, 1]) {
      const at = start + fraction * (end - start);
      assert.deepEqual(preview.sample(at), output.sample(at));
    }
  }
});
