'use strict';

(() => {
  const { targetAngles } = typeof module === 'object' && module.exports ? require('./glyphs.js') : globalThis.ClockClockGlyphs;
  const scores = typeof module === 'object' && module.exports ? require('./choreography.js') : globalThis.ClockClockChoreography;
  const { PATTERNS, MEDIUM_PATTERNS, buildScore, layouts, resolve } = scores;
  const screenOrder = [...layouts].sort((a, b) => a.row - b.row || a.col - b.col || a.hand - b.hand);
  const pieces = Object.freeze([...PATTERNS]);
  const mediumPieces = Object.freeze([...MEDIUM_PATTERNS]);
  const legacyPieces = Object.freeze({
    Reassembly: 'scatter', TravelingWave: 'wave', Symmetry: 'symmetry',
    OrbitalDance: 'orbit', Counterflow: 'counterflow', MatrixPulse: 'checker',
  });
  const normalize = angle => ((angle % 360) + 360) % 360;
  function travel(from, to, direction = 'shortest', turns = 0) {
    const clockwise = normalize(to - from);
    const base = direction === 'clockwise' ? clockwise :
      direction === 'counterclockwise' ? (clockwise ? clockwise - 360 : 0) :
      clockwise >= 180 ? clockwise - 360 : clockwise;
    return base + (direction === 'counterclockwise' || base < 0 ? -1 : 1) * turns * 360;
  }
  const activeLimits = Object.freeze({ speed: 280, acceleration: 400 });
  const limits = Object.freeze({
    Quiet: Object.freeze({ speed: 200, acceleration: 450 }),
    Elegant: activeLimits,
    Active: activeLimits,
  });
  const stopped = angle => ({ angle, velocity: 0, acceleration: 0 });

  function split(points, t = .5) {
    const row = [...points], left = [row[0]], right = [row.at(-1)];
    for (let size = row.length - 1; size; size--) {
      for (let i = 0; i < size; i++) row[i] += (row[i + 1] - row[i]) * t;
      left.push(row[0]);
      right.push(row[size - 1]);
    }
    return [left, right.reverse()];
  }
  function value(points, t) {
    if (t <= 0) return points[0];
    if (t >= 1) return points.at(-1);
    return split(points, t)[0].at(-1);
  }
  function derivative(points, seconds) {
    return points.slice(1).map((point, i) => (point - points[i]) * (points.length - 1) / seconds);
  }
  function contained(points, limit, depth = 0) {
    if (points.every(point => Math.abs(point) <= limit + 1e-7)) return true;
    if (depth === 8 || Math.abs(points[0]) > limit + 1e-7 || Math.abs(points.at(-1)) > limit + 1e-7) return false;
    return split(points).every(half => contained(half, limit, depth + 1));
  }
  function curve(from, to, startTime, seconds) {
    const t2 = seconds ** 2;
    const position = [
      0, from.velocity * seconds / 5,
      2 * from.velocity * seconds / 5 + from.acceleration * t2 / 20,
      to.angle - from.angle - 2 * to.velocity * seconds / 5 + to.acceleration * t2 / 20,
      to.angle - from.angle - to.velocity * seconds / 5,
      to.angle - from.angle,
    ];
    const velocity = derivative(position, seconds);
    const acceleration = derivative(velocity, seconds);
    const duration = seconds * 1000;
    const direction = Math.sign(to.angle - from.angle) || Math.sign(from.velocity);
    const track = { startTime, duration, targetAngle: to.angle, direction };
    return {
      ...track, velocity, acceleration,
      sample(at) {
        const fraction = Math.max(0, Math.min(1, (at - startTime) / duration));
        const pose = fraction === 0 ? from : fraction === 1 ? to : {
          angle: from.angle + value(position, fraction),
          velocity: value(velocity, fraction),
          acceleration: value(acceleration, fraction),
        };
        return { ...track, ...pose };
      },
    };
  }

  class ChronoDanceTrajectoryPlanner {
    constructor(boundary) { this.limits = boundary; }
    validates(track) {
      if (track.restDistance !== undefined) {
        const seconds = track.duration / 1000;
        return 1.875 * track.restDistance / seconds <= this.limits.speed + 1e-7 &&
          (10 / Math.sqrt(3)) * track.restDistance / (seconds * seconds) <= this.limits.acceleration + 1e-7;
      }
      return contained(track.velocity, this.limits.speed) && contained(track.acceleration, this.limits.acceleration);
    }
    restingDuration(distance, minimum) {
      const { speed, acceleration } = this.limits;
      const length = Math.abs(distance);
      // ClockClock24 rounds the acceleration constant up from 10 / sqrt(3).
      return Math.max(minimum, 1875 * length / speed, 1000 * Math.sqrt(5.773503 * length / acceleration));
    }
    restingTrack(from, to, at, duration) {
      return { ...curve(stopped(from), stopped(to), at, duration / 1000), restDistance: Math.abs(to - from) };
    }
    plan(from, to, startTime, minimum = 80) {
      const distance = Math.abs(to.angle - from.angle);
      const { speed, acceleration } = this.limits;
      if (!from.velocity && !from.acceleration && !to.velocity && !to.acceleration) {
        const seconds = Math.max(minimum / 1000, distance * 1.88 / speed,
          Math.sqrt(distance * 5.8 / acceleration));
        return curve(from, to, startTime, seconds);
      }
      const floor = Math.max(minimum / 1000, distance / speed, Math.abs(to.velocity - from.velocity) / acceleration);
      for (let seconds = floor; seconds <= Math.max(24, floor * 4); seconds *= 1.055) {
        const track = curve(from, to, startTime, seconds);
        if (this.validates(track)) return track;
      }
      throw new RangeError('No feasible trajectory for the requested boundary conditions');
    }
    brake(from, at) {
      if (!from.velocity && !from.acceleration) return null;
      const first = Math.max(.045, Math.abs(from.velocity) / this.limits.acceleration * .7);
      for (let seconds = first; seconds <= 4; seconds *= 1.09) {
        const end = from.angle + seconds * (from.velocity / 2 + from.acceleration * seconds / 12);
        const track = curve(from, stopped(end), at, seconds);
        if (from.velocity && track.velocity.some(speed => speed * Math.sign(from.velocity) < -1e-6)) continue;
        if (this.validates(track)) return track;
      }
      return null;
    }
  }

  function poseForDigits(digits) {
    const source = targetAngles(digits);
    return screenOrder.map(hand => source[hand.index]);
  }
  function poseForTime(localWall) {
    const date = new Date(localWall);
    return poseForDigits(String(date.getUTCHours()).padStart(2, '0') + String(date.getUTCMinutes()).padStart(2, '0'));
  }
  function planProgram({ id, start, mode, piece, destination, previous, initial, targetWall }) {
    const planner = new ChronoDanceTrajectoryPlanner(limits[mode]);
    const brakeLimits = previous?.phaseAt(start) === 'brake' ? previous.brakeLimits : limits[previous?.mode ?? mode];
    const brakes = new ChronoDanceTrajectoryPlanner(brakeLimits);
    const from = previous ? previous.sample(start) : initial.map(stopped);
    const paths = from.map(() => []);
    const corrections = from.map((hand, i) => {
      let brakeStart = start;
      let state = hand;
      let brake = brakes.brake(state, brakeStart);
      // Keep the old provably safe curve until there is room to brake continuously.
      while (!brake && (state.velocity || state.acceleration) && previous && brakeStart < previous.end) {
        brakeStart = Math.min(previous.end, brakeStart + 32);
        state = previous.sampleHand(i, brakeStart);
        brake = brakes.brake(state, brakeStart);
      }
      if (brake) paths[i].push(brake);
      return { brakeStart, ready: brake ? brakeStart + brake.duration : brakeStart, angle: brake?.targetAngle ?? state.angle };
    });
    const phases = [];
    let phaseStart = Math.max(start, ...corrections.map(item => item.ready));
    if (phaseStart > start) phases.push({ name: 'brake', start, end: phaseStart });
    const positions = corrections.map(item => item.angle);
    const score = mode === 'Quiet' ? [] : buildScore(piece, mode === 'Elegant' ? 'medium' : 'active');
    score.push({
      name: '回到时间', pose: hand => destination[(hand.row * 8 + hand.col) * 2 + hand.hand],
      direction: 0, turns: 0, delay: mode === 'Quiet' ? 0 : hand => hand.col * 35,
      minimum: mode === 'Quiet' ? 1100 : 1900, hold: 0,
    });
    for (const phase of score) {
      const distances = screenOrder.map((hand, i) => {
        const direction = resolve(phase.direction, hand);
        return travel(positions[i], resolve(phase.pose, hand),
          direction > 0 ? 'clockwise' : direction < 0 ? 'counterclockwise' : 'shortest',
          resolve(phase.turns, hand));
      });
      const delays = screenOrder.map(hand => resolve(phase.delay, hand));
      const moving = distances.some(distance => Math.abs(distance) > 1e-8);
      const duration = moving ? Math.max(...distances.map(distance => planner.restingDuration(distance, phase.minimum))) : 0;
      const movementEnd = phaseStart + duration + (moving ? Math.max(...delays) : 0);
      const end = movementEnd + phase.hold;
      if (moving) for (let i = 0; i < positions.length; i++) {
        const angle = positions[i] + distances[i];
        paths[i].push(planner.restingTrack(positions[i], angle, phaseStart + delays[i], duration));
        positions[i] = angle;
      }
      phases.push({ name: phase.name, start: phaseStart, movementEnd, end });
      phaseStart = end;
    }
    function sampleHand(i, at) {
      if (at < corrections[i].brakeStart) return previous?.sampleHand(i, at) ?? from[i];
      const track = paths[i].findLast(item => at >= item.startTime);
      if (track) return track.sample(at);
      return { ...stopped(corrections[i].angle), startTime: start, duration: 0, targetAngle: corrections[i].angle, direction: 0 };
    }
    return { id, start, end: phaseStart, mode, piece, brakeLimits, phases, paths, targetWall, sampleHand,
      sample: at => paths.map((_, i) => sampleHand(i, at)),
      phaseAt: at => phases.find(phase => at >= phase.start && at < phase.end)?.name ?? 'settled' };
  }

  globalThis.ChronoDanceMotion = Object.freeze({
    ChronoDanceTrajectoryPlanner, planProgram, poseForDigits, poseForTime, limits, pieces, mediumPieces, legacyPieces, stopped, normalize, travel,
  });
})();
