'use strict';

(() => {
  const { limits, pieces, mediumPieces, legacyPieces, planProgram, poseForTime, stopped } = globalThis.ChronoDanceMotion;
  const minuteMs = 60_000;
  const graceMs = 250;

  function scheduleSettings(settings) {
    const mode = Object.hasOwn(limits, settings.motionMode) ? settings.motionMode : 'Elegant';
    const pool = mode === 'Elegant' ? mediumPieces : pieces;
    const value = settings.choreography;
    const piece = Object.hasOwn(legacyPieces, value) ? legacyPieces[value] : value;
    return {
      mode, pool,
      frequency: [0, 1, 5, 10, 30].includes(settings.danceEveryMinutes) ? settings.danceEveryMinutes : 1,
      piece: pool.includes(piece) ? piece : null,
      playOnStart: settings.playOnStart === true,
    };
  }

  class ChronoDanceSharedTimeline {
    constructor(settings, epoch) {
      this.settings = scheduleSettings(settings);
      this.id = epoch.id;
      this.anchor = { at: epoch.at, wall: epoch.wall };
      this.initial = poseForTime(epoch.wall);
      this.cursor = epoch.at;
      this.nextMinute = Math.floor(epoch.wall / minuteMs) + 1;
      this.rotation = 0;
      this.count = 0;
      this.offset = 0;
      this.pausedAt = null;
      this.manualMinute = null;
      this.lastAutomaticMinute = -Infinity;
      this.displayMinute = Math.floor(epoch.wall / minuteMs);
      if (this.settings.playOnStart && this.settings.mode !== 'Quiet') {
        this.manualMinute = Math.floor(epoch.wall / minuteMs);
        this.begin('startup', epoch.at, epoch.wall, this.settings.mode);
      }
    }

    wallAt(at) { return this.anchor.wall + at - this.anchor.at; }
    animationTime(at) { return (this.pausedAt ?? at) - this.offset; }

    begin(kind, at, wall, mode) {
      const { pool } = this.settings;
      const piece = mode === 'Quiet' ? 'quiet' : this.settings.piece ?? pool[this.rotation % pool.length];
      if (mode !== 'Quiet' && !this.settings.piece) this.rotation++;
      const start = this.animationTime(at);
      const previous = this.program;
      const initial = previous ? previous.sample(start).map(hand => hand.angle) : this.initial;
      this.program = planProgram({
        id: this.id + ':' + ++this.count, start, mode, piece,
        destination: poseForTime(wall), previous: previous?.end > start ? previous : null,
        initial, targetWall: wall,
      });
      this.lastStart = { kind, hostAt: at, minute: Math.floor(wall / minuteMs), piece };
      this.displayMinute = this.lastStart.minute;
    }

    advance(at, includeBoundary = true) {
      if (at < this.cursor) return;
      if (this.pausedAt === null) {
        for (;;) {
          const boundaryWall = this.nextMinute * minuteMs;
          const boundary = this.anchor.at + boundaryWall - this.anchor.wall + graceMs;
          if (boundary > at || (!includeBoundary && boundary === at)) break;
          const minute = this.nextMinute++;
          if (minute === this.manualMinute) continue;
          const frequency = this.settings.frequency;
          const mode = minute > this.lastAutomaticMinute && frequency && minute % frequency === 0 ? this.settings.mode : 'Quiet';
          this.lastAutomaticMinute = Math.max(this.lastAutomaticMinute, minute);
          this.begin('minute', boundary, boundaryWall, mode);
        }
      }
      this.cursor = at;
    }

    command({ at, wall, kind }) {
      if (kind === 'resync') {
        // A correction after sleep, disconnection or a wall-clock jump skips missed triggers.
        this.cursor = at;
        if (Math.abs(wall - this.wallAt(at)) > 5 * minuteMs) this.lastAutomaticMinute = -Infinity;
        this.anchor = { at, wall };
        this.nextMinute = Math.floor(wall / minuteMs) + 1;
        this.manualMinute = null;
        if (this.pausedAt === null && this.displayMinute !== this.nextMinute - 1)
          this.begin('resync', at, wall, 'Quiet');
        return;
      }
      this.advance(at, false);
      const targetWall = this.wallAt(at);
      const minute = Math.floor(targetWall / minuteMs);
      switch (kind) {
        case 'play':
          if (this.pausedAt !== null) this.resume(at, targetWall, false);
          if (this.lastStart?.hostAt === at && this.lastStart.kind === 'play') break;
          this.manualMinute = minute;
          this.begin('play', at, targetWall, this.settings.mode);
          break;
        case 'pause':
          this.pausedAt ??= at;
          break;
        case 'resume':
          this.resume(at, targetWall, true);
          break;
        default: throw new RangeError('Unknown ChronoDance command');
      }
    }

    resume(at, wall, retarget) {
      if (this.pausedAt === null) return;
      this.offset += at - this.pausedAt;
      this.pausedAt = null;
      const minute = Math.floor(wall / minuteMs);
      this.nextMinute = minute + 1;
      if (retarget && this.displayMinute !== minute) this.begin('resume', at, wall, 'Quiet');
    }

    sample(at) {
      const logical = this.animationTime(at);
      return {
        id: this.program?.id ?? this.id + ':0',
        phase: this.pausedAt === null ? this.program?.phaseAt(logical) ?? 'settled' : 'paused',
        piece: this.program?.piece ?? 'quiet',
        startedAt: this.lastStart?.hostAt ?? this.anchor.at,
        targetWall: this.program?.targetWall ?? this.anchor.wall,
        moving: this.pausedAt === null && Boolean(this.program && logical < this.program.end),
        hands: this.program?.sample(logical) ?? this.initial.map(angle => ({
          ...stopped(angle), startTime: this.anchor.at, duration: 0, targetAngle: angle, direction: 0,
        })),
      };
    }
  }

  // Translate the WebView's local clock origin via a round trip; the host timestamp
  // is authoritative. Min-RTT samples damp dispatcher scheduling asymmetry.
  class HostMonotonicCalibration {
    constructor() { this.samples = []; this.era = -1; this.last = -Infinity; }
    observe(sent, received, host, era) {
      if (this.era !== era) { this.era = era; this.samples = []; this.last = -Infinity; }
      this.samples.push({ rtt: Math.max(0, received - sent), offset: host - (sent + received) / 2 });
      if (this.samples.length > 8) this.samples.shift();
    }
    now(local) {
      if (!this.samples.length) return null;
      const best = this.samples.reduce((a,b) => a.rtt <= b.rtt ? a : b);
      this.last = Math.max(this.last, local + best.offset);
      return this.last;
    }
  }

  globalThis.ChronoDanceTimeline = Object.freeze({ ChronoDanceSharedTimeline, HostMonotonicCalibration, scheduleSettings });
})();
