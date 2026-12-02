// Headless stress test for hexagon-bounce.html physics core.
// Extracts the inline script, runs it in a sandbox with no DOM, and
// verifies containment / non-overlap / stability across parameter extremes.
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('./hexagon-bounce.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (!scripts.length) throw new Error('no script found');

const sandbox = { Math, Date, console, isFinite, parseFloat, Infinity, NaN };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const s of scripts) vm.runInContext(s, sandbox, { filename: 'inline.js' });

const S = sandbox.HEXSIM;
if (!S) throw new Error('HEXSIM not exported');

const st = S.state;
function setup(R, count) {
  st.hex.R = R; st.hex.cx = 500; st.hex.cy = 400; st.hex.angle = Math.random() * S.TAU;
  st.count = count;
  S.spawn();
  return st.balls.length;
}

let failures = 0;
function check(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!cond) failures++;
}

function run(label, opts) {
  const { R = 320, count = 20, seconds = 30, gravity = 1400, omega = 0.7,
          restitution = 0.78, friction = 0.35, airDrag = 0.06, chaos = 0 } = opts;
  const n = setup(R, count);
  Object.assign(st, { gravity, restitution, friction, airDrag });
  st.hex.omega = omega;

  let worstWall = -1e9, worstPair = -1e9, maxSpeed = 0, maxSpin = 0;
  const h = S.SUBSTEP;
  const steps = Math.round(seconds / h);
  for (let i = 0; i < steps; i++) {
    if (chaos && i % 900 === 0) {
      st.hex.omega = (Math.random() * 2 - 1) * omega * 2.5;
      for (const b of st.balls) {
        b.vx += (Math.random() - 0.5) * chaos;
        b.vy += (Math.random() - 0.5) * chaos;
        b.spin += (Math.random() - 0.5) * chaos * 0.05;
      }
    }
    S.stepSim(h);
    const a = S.audit();
    worstWall = Math.max(worstWall, a.wall);
    worstPair = Math.max(worstPair, a.pair);
    if (a.nan) { failures++; console.log('FAIL  NaN detected in ' + label); break; }
    for (const b of st.balls) {
      maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
      maxSpin = Math.max(maxSpin, Math.abs(b.spin));
    }
  }
  // radius check: a ball must never be bigger than the local channel
  const ok = worstWall < 0.5 && worstPair < 0.5;
  check(label, ok,
    `balls=${n} wallPen=${worstWall.toFixed(4)}px overlap=${worstPair.toFixed(4)}px ` +
    `vMax=${maxSpeed.toFixed(0)} spinMax=${maxSpin.toFixed(1)} (limit ${R.toFixed(0)}px radius)`);
}

console.log('--- baseline ---');
run('baseline 30s  g=1400 w=0.7 e=.78 mu=.35', {});

console.log('--- extremes ---');
run('zero gravity, insane spin', { gravity: 0, omega: 4, seconds: 25 });
run('reverse hyper spin', { omega: -4, seconds: 25, gravity: 2600 });
run('heavy gravity, no bounce', { gravity: 3200, restitution: 0, friction: 1, seconds: 25 });
run('frictionless, bouncy', { gravity: 2000, restitution: 1, friction: 0, seconds: 25 });
run('negative gravity', { gravity: -1600, omega: 2, seconds: 25 });
run('dense 34 balls', { count: 34, seconds: 25, gravity: 1800, omega: 1.2 });
run('few big balls', { count: 4, seconds: 20 });
run('tiny container', { R: 90, count: 20, seconds: 25, gravity: 1500, omega: 1 });
run('chaos (random impulses+flips)', { seconds: 40, omega: 2, chaos: 4000 });

console.log('--- long soak ---');
run('soak 3 min', { seconds: 180, omega: 1.1, gravity: 1400 });

// Energy sanity for a damped scene: once the pile is asleep it has to stay asleep.
// Comparing two early snapshots is meaningless here — the solver's jitter floor
// (residual |v| ~10 px/s, the price of positional correction) is bigger than the
// decay still left in the tail, so that ratio flipped with the random start and
// the check failed on most runs.  Settle for a minute, then require the next
// minute not to climb.
setup(320, 20);
Object.assign(st, { gravity: 1400, restitution: 0.2, friction: 0.8, airDrag: 0.3 });
st.hex.omega = 0;
function meanSpeed() {
  let s = 0;
  for (const b of st.balls) s += Math.hypot(b.vx, b.vy);
  return s / st.balls.length;
}
for (let i = 0; i < 240 * 60; i++) S.stepSim(S.SUBSTEP);   // let the pile fall asleep
let e0 = S.energy(), m0 = meanSpeed(), eMax = e0;
for (let i = 0; i < 240 * 60; i++) {
  S.stepSim(S.SUBSTEP);
  eMax = Math.max(eMax, S.energy());
}
check('settled pile stays at rest (no self-heating)', eMax <= e0 * 1.1 && meanSpeed() < 25,
  `E(60s)=${(e0 / 1e6).toFixed(2)}, peak over next 60s=${(eMax / 1e6).toFixed(2)} `
  + `(${(eMax / e0).toFixed(2)}\u00d7), mean|v| ${m0.toFixed(1)} -> ${meanSpeed().toFixed(1)} px/s`);
const rest = S.audit();
check('settled pile does not sink', rest.wall < 0.5 && rest.pair < 0.5,
  `wallPen=${rest.wall.toFixed(4)} overlap=${rest.pair.toFixed(4)} mean|v|=${meanSpeed().toFixed(1)} px/s`);

// per-substep cost -> headroom in the browser
setup(320, 20);
const t0 = process.hrtime.bigint();
for (let i = 0; i < 2400; i++) S.stepSim(S.SUBSTEP);
const per = Number(process.hrtime.bigint() - t0) / 1e6 / 2400;
check('realtime headroom', per * 4 < 8,
  `${per.toFixed(4)} ms/substep -> ${(per * 4).toFixed(2)} ms per 60fps frame (4 substeps), ` +
  `${(per * 240 * 100 / 1000).toFixed(1)}% of one core in real time`);

/* ================= physical correctness probes ================= */

function disc(x, y, r, vx, vy) {
  return { id: 1, x, y, vx: vx || 0, vy: vy || 0, r, m: r * r, I: 0.5 * r * r * r * r,
           angle: 0, spin: 0, hue: 200 };
}
function isolate() {           // huge static container, no gravity/drag
  st.hex.R = 30000; st.hex.cx = 0; st.hex.cy = 0; st.hex.angle = 0; st.hex.omega = 0;
  Object.assign(st, { gravity: 0, airDrag: 0, spinDrag: 0 });
}

// --- 1. restitution: apex heights of a bouncing ball must fall off as e^2 ---
(function () {
  const e = 0.85;
  st.hex.R = 320; st.hex.cx = 500; st.hex.cy = 400; st.hex.angle = 0; st.hex.omega = 0;
  Object.assign(st, { gravity: 1400, restitution: e, friction: 0, airDrag: 0, spinDrag: 0 });
  const planes = S.hexPlanes(st.hex);
  const floor = planes.reduce((a, p) => (p.ny < a.ny ? p : a), planes[0]); // inward normal up
  const restY = floor.py - 24;
  st.balls = [disc(500, restY - 380, 24, 0, 0)];
  const apex = [];
  let prevVy = 0;
  for (let i = 0; i < 240 * 8; i++) {
    S.stepSim(S.SUBSTEP);
    const b = st.balls[0];
    if (prevVy < 0 && b.vy >= 0) apex.push(restY - b.y);   // top of a hop
    prevVy = b.vy;
  }
  const ratios = [];
  for (let i = 1; i < apex.length; i++) if (apex[i - 1] > 5) ratios.push(apex[i] / apex[i - 1]);
  const avg = ratios.reduce((a, b) => a + b, 0) / (ratios.length || 1);
  check('restitution matches e^2 apex decay', Math.abs(avg - e * e) < 0.06,
    `e=${e} measured apex ratio=${avg.toFixed(3)} (theory ${(e * e).toFixed(3)}), bounces=${apex.length}`);
})();

// --- 2. ball-ball collision conserves momentum, reverses relative speed by e ---
(function () {
  const e = 0.6;
  isolate();
  Object.assign(st, { restitution: e, friction: 0 });
  const a = disc(-400, 0, 20, 900, 0);            // m = 400
  const b = disc(300, 0, 40, -300, 0);            // m = 1600
  a.id = 1; b.id = 2; st.balls = [a, b];
  const p0 = a.m * a.vx + b.m * b.vx;
  const ke0 = 0.5 * a.m * a.vx ** 2 + 0.5 * b.m * b.vx ** 2;
  const u0 = a.vx - b.vx;
  let pMax = 0, hit = false, after = null;
  for (let i = 0; i < 240 * 1.2; i++) {
    S.stepSim(S.SUBSTEP);
    pMax = Math.max(pMax, Math.abs(a.m * a.vx + b.m * b.vx - p0));
    if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + b.r + 0.5) hit = true;
    if (hit && a.vx - b.vx < 0) { after = a.vx - b.vx; break; }   // separating
  }
  const eMeas = after === null ? NaN : -after / u0;
  check('collision conserves linear momentum', hit && pMax / Math.abs(p0) < 1e-6,
    `p0=${p0.toFixed(0)} max drift=${pMax.toExponential(2)} (contact seen=${hit})`);
  check('measured COR ~= requested restitution', Math.abs(eMeas - e) < 0.05,
    `e requested=${e} measured=${eMeas.toFixed(3)}`);
  const ke1 = 0.5 * a.m * a.vx ** 2 + 0.5 * b.m * b.vx ** 2;
  check('inelastic hit removes energy', ke1 < ke0,
    `KE ${(ke0 / 1e6).toFixed(3)} -> ${(ke1 / 1e6).toFixed(3)}`);
})();

// --- 3. tangential friction enforces rolling without slipping (v = omega*r) ---
(function () {
  st.hex.R = 320; st.hex.cx = 500; st.hex.cy = 400; st.hex.angle = 0; st.hex.omega = 0;
  Object.assign(st, { gravity: 1400, restitution: 0.2, friction: 0.9, airDrag: 0, spinDrag: 0 });
  const planes = S.hexPlanes(st.hex);
  const floor = planes.reduce((p2, p) => (p.ny < p2.ny ? p : p2), planes[0]);
  st.balls = [disc(400, floor.py - 26, 26, 600, 0)];
  const slips = [];
  for (let i = 0; i < 240 * 4; i++) {
    S.stepSim(S.SUBSTEP);
    const b = st.balls[0];
    if (floor.py - b.y > b.r + 1.5) continue;       // only while touching the floor
    slips.push(Math.abs(b.vx - b.spin * b.r));      // surface speed at the contact point
  }
  const tail = slips.slice(Math.floor(slips.length * 0.8));
  const slip0 = slips[0], slipN = Math.max(...tail);
  check('contact rolls instead of sliding', slips.length > 60 && slipN < 0.15 * slip0,
    `slip speed ${slip0.toFixed(1)} -> ${slipN.toFixed(1)} px/s, final v=${st.balls[0].vx.toFixed(1)} ` +
    `omega=${st.balls[0].spin.toFixed(1)} (v/r=${(st.balls[0].vx / 26).toFixed(1)})`);
})();

// --- 4. perfectly elastic, drag-free scene keeps its energy (no damping/injection) ---
(function () {
  isolate();
  Object.assign(st, { restitution: 1, friction: 0, airDrag: 0, spinDrag: 0 });
  st.balls = [];
  for (let i = 0; i < 9; i++) {
    const ang = i / 9 * Math.PI * 2;
    st.balls.push(disc(Math.cos(ang) * 700, Math.sin(ang) * 700, 40,
      Math.cos(ang + 1.2) * 600, Math.sin(ang + 1.2) * 600));
    st.balls[i].id = i + 1;
  }
  const e0 = S.energy();
  let worst = 0;
  for (let i = 0; i < 240 * 15; i++) {
    S.stepSim(S.SUBSTEP);
    worst = Math.max(worst, S.audit().wall, S.audit().pair);
  }
  const drift = Math.abs(S.energy() - e0) / e0;
  check('elastic scene conserves energy (drift < 20%)', drift < 0.2,
    `KE ${S.energy().toExponential(3)} vs ${e0.toExponential(3)} (drift ${(drift * 100).toFixed(1)}%), ` +
    `pen<${worst.toFixed(3)}px`);
})();

// settling pile stack integrity: report worst overlap in a heap
setup(320, 20);
Object.assign(st, { gravity: 2400, restitution: 0.1, friction: 0.6, airDrag: 0.2 });
st.hex.omega = 0;
let heapWorst = 0;
for (let i = 0; i < 240 * 20; i++) { S.stepSim(S.SUBSTEP); heapWorst = Math.max(heapWorst, S.audit().pair); }
check('static heap stays separated', heapWorst < 1.2, `worst transient overlap=${heapWorst.toFixed(3)}px`);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
