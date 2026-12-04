'use strict';

const { travel: shortest } = globalThis.ChronoDanceMotion;
const { ChronoDanceSharedTimeline, HostMonotonicCalibration } = globalThis.ChronoDanceTimeline;

function draw(canvas, context, pose) {
  const { width, height } = canvas;
  const scale = Math.min(width / 2557, height / 615);
  context.fillStyle = '#1d1d1d';
  context.fillRect(0, 0, width, height);
  context.save();
  context.translate((width - 2557 * scale) / 2, (height - 615 * scale) / 2);
  context.scale(scale, scale);
  context.lineWidth = 9;
  context.lineCap = 'round';
  context.strokeStyle = '#fff';
  context.fillStyle = '#000';
  for (let face = 0; face < 24; face++) {
    const row = Math.floor(face / 8);
    const col = face % 8;
    const x = 2557 / 2 + (col - 3.5) * 190 + (Math.floor(col / 2) - 1.5) * 94;
    const y = 615 / 2 + (row - 1) * 190;
    context.beginPath();
    context.arc(x, y, 89, 0, 2 * Math.PI);
    context.fill();
    for (let hand = 0; hand < 2; hand++) {
      const angle = pose[face * 2 + hand];
      const radians = angle * Math.PI / 180;
      context.globalAlpha = 0.33 + 0.67 * Math.min(1, Math.abs(shortest(angle, 225)) / 20);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 83.15 * Math.sin(radians), y - 83.15 * Math.cos(radians));
      context.stroke();
    }
    context.globalAlpha = 1;
  }
  context.restore();
}

function start(settings) {
  const geometry = settings.ActionGeometry;
  if (!geometry || !Number.isInteger(geometry.width) || !Number.isInteger(geometry.height) ||
      geometry.width < 1 || geometry.height < 1 || geometry.width * geometry.height > 16777216) return;
  const canvas = document.querySelector('#clock');
  canvas.width = geometry.width;
  canvas.height = geometry.height;
  const context = canvas.getContext('2d', { alpha: false });
  const front = window.pixBuddy;
  const shared = typeof front?.readChronoDanceTimeline === 'function';
  const calibration = new HostMonotonicCalibration();
  const frameInterval = settings.framesPerSecond === 10 ? 103 : 200;
  let engine, frameTimer, syncTimer, ended = false, cursor = 0, lastFrameId, lastPhase;
  let lastLocal, localAnchor;

  function render(at) {
    if (ended || !engine) return;
    const before = performance.now();
    const frame = engine.sample(at);
    if (frame.moving || frame.id !== lastFrameId || frame.phase !== lastPhase) {
      draw(canvas, context, frame.hands.map(hand => hand.angle));
      const startEncode = performance.now();
      const jpeg = canvas.toDataURL('image/jpeg', .90);
      front.submitFrame(jpeg, {
        requestedFps: settings.framesPerSecond === 10 ? 10 : 5,
        jpegMs: performance.now() - startEncode,
        drawMs: startEncode - before,
      });
      lastFrameId = frame.id;
      lastPhase = frame.phase;
    }
    frameTimer = setTimeout(tick, Math.max(0, (frame.moving ? frameInterval : 250) - (performance.now() - before)));
  }

  function tick() {
    const local = performance.now();
    if (!shared) {
      const date = new Date(), wall = date.getTime() - date.getTimezoneOffset() * 60000;
      if (!engine) {
        localAnchor = { id: 'local', at: local, wall };
        engine = new ChronoDanceSharedTimeline(settings, localAnchor);
      } else if (local - lastLocal > 3000 ||
          Math.abs(wall - (localAnchor.wall + local - localAnchor.at)) > 250) {
        localAnchor = { at: local, wall };
        engine.command({ ...localAnchor, kind: 'resync' });
      }
      lastLocal = local;
      engine.advance(local);
      render(local);
      return;
    }
    const now = calibration.now(local);
    if (now != null) render(now);
  }

  if (shared) {
    window.__chronoDanceSample = at => {
      if (!engine) return null;
      const frame = engine.sample(at);
      return { id: frame.id, phase: frame.phase, piece: frame.piece, startedAt: frame.startedAt, targetWall: frame.targetWall,
        angles: frame.hands.map(hand => hand.angle) };
    };
    const requests = new Map();
    let sequence = 0, lastReply = -1;
    front.onChronoDanceTimeline(snapshot => {
      const local = performance.now(), sent = requests.get(snapshot.request);
      if (ended || sent === undefined || snapshot.request <= lastReply) return;
      lastReply = snapshot.request;
      for (const key of requests.keys()) if (key <= lastReply) requests.delete(key);
      calibration.observe(sent, local, snapshot.now, snapshot.era);
      if (!engine || engine.id !== snapshot.epoch.id) {
        engine = new ChronoDanceSharedTimeline(settings, snapshot.epoch);
        cursor = 0;
      }
      for (const event of snapshot.events) {
        if (event.sequence <= cursor) continue;
        engine.command(event);
        cursor = event.sequence;
      }
      engine.advance(snapshot.now);
      if (!frameTimer) tick();
    });
    const sync = () => {
      if (ended) return;
      clearTimeout(syncTimer);
      const request = ++sequence;
      requests.set(request, performance.now());
      if (requests.size > 8) requests.delete(request - 8);
      front.readChronoDanceTimeline(request, cursor);
      syncTimer = setTimeout(sync, document.hidden ? 500 : 200);
    };
    front.onChronoDanceClockChanged?.(sync);
    sync();
  } else if (front?.submitFrame) tick();
  window.addEventListener('pagehide', () => {
    ended = true;
    clearTimeout(frameTimer);
    clearTimeout(syncTimer);
  }, { once: true });
}

window.addEventListener('pixbuddy-start', ({ detail }) => start(detail), { once: true });
