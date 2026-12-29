import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import shell from '../gameShell.module.css';
import {
  BALL_R,
  MIN_POWER,
  POCKETS,
  RAIL,
  TABLE,
  bookShot,
  createRack,
  cueBall,
  leftToPot,
  predict,
  resting,
  step,
  strike,
} from '../billiards/billiards';
import type { Point, World } from '../billiards/billiards';
import {
  BALL_LIFT,
  CAMERA_MODES,
  FOV_DEGREES,
  SCALE,
  cameraFor,
  fitFor,
  poseFromPosition,
  tableToScene,
} from './camera';
import type { CameraMode, FreePose } from './camera';
import { ControlStrip } from '../billiards/ControlStrip';
import {
  afterAimTap,
  aimingActive,
  clamp,
  DEFAULT_CONTROLS,
  DISTANCE,
  dragEffect,
  loadControls,
  pinchDistance,
  saveControls,
  strikesOnRelease,
  TILT,
  viewDrag,
} from '../billiards/controls';
import type { AimMode, CameraWanted, Controls, Trigger } from '../billiards/controls';
import styles from './Billiards3dApp.module.css';

/** What the HUD shows; the scene reports it when a shot finishes. */
interface Hud {
  score: number;
  shots: number;
  left: number;
  fouls: number;
  won: boolean;
  /** While the balls roll there is nothing to strike. */
  moving: boolean;
  cueDown: boolean;
  gained: number;
  foul: boolean;
  seq: number;
}

interface Engine {
  strike: (power: number) => void;
  reset: () => void;
  setMode: (mode: CameraMode) => void;
  setControls: (controls: Controls) => void;
  setCamera: (camera: CameraWanted) => void;
  setDistance: (distance: number) => void;
  setPower: (power: number) => void;
  dispose: () => void;
}

interface SceneHooks {
  onHud: (hud: Hud) => void;
  /** Pulling the cue moves the same slider the button shot reads. */
  onPower?: (power: number) => void;
  /** The hand took the camera; React keeps that frame as „Własny”. */
  onCamera?: (camera: CameraWanted) => void;
}

const hudOf = (world: World): Hud => {
  const last = world.last;
  return {
    score: world.score,
    shots: world.shots,
    left: leftToPot(world),
    fouls: world.fouls,
    won: world.won,
    moving: !resting(world),
    cueDown: cueBall(world).potted,
    gained: last?.potted.filter((entry) => entry.id !== 0).length
      ? (last?.gained ?? 0)
      : 0,
    foul: Boolean(last?.foul),
    seq: last?.seq ?? 0,
  };
};

const FLASHES = 8;

/** Texture aspect 2:1 keeps texels square on the sphere (2π around, π pole to pole). */
const BALL_TEX = { width: 512, height: 256 };

/**
 * A proper pool ball: solid colour or a white ball with a coloured equator band,
 * plus the number on two opposite patches. The old belt was a separate open
 * cylinder sticking out of the sphere and read as a plastic ring, not a stripe.
 */
function ballTexture(
  ball: { id: number; color: string; striped: boolean },
  anisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = BALL_TEX.width;
  canvas.height = BALL_TEX.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const { width, height } = BALL_TEX;
    ctx.fillStyle = ball.striped ? '#f7f3e8' : ball.color;
    ctx.fillRect(0, 0, width, height);
    if (ball.striped) {
      ctx.fillStyle = ball.color;
      ctx.fillRect(0, height * 0.24, width, height * 0.52);
    }
    const radius = height * 0.105;
    for (const side of [0.25, 0.75]) {
      const cx = width * side;
      const cy = height / 2;
      ctx.fillStyle = '#f7f3e8';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18202e';
      ctx.font = `700 ${Math.round(radius * 1.25)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ball.id), cx, cy + 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/**
 * Builds the table and runs it.
 *
 * Everything imperative lives here: three.js objects, the pointer, the frame
 * loop. React only owns the HUD and the buttons, so the scene never waits for a
 * render and a render never waits for the scene.
 */
function buildScene(host: HTMLElement, hooks: SceneHooks): Engine {
  const { onHud } = hooks;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0d1420');
  scene.fog = new THREE.Fog('#0d1420', 26, 46);

  const camera = new THREE.PerspectiveCamera(FOV_DEGREES, 1, 0.1, 120);
  camera.position.set(0, 6, 9);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- light ---------------------------------------------------------------
  scene.add(new THREE.HemisphereLight('#cfe4ff', '#1b2230', 0.75));
  const lamp = new THREE.DirectionalLight('#fff4dc', 1.5);
  lamp.position.set(3.5, 14, 5);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.camera.left = -11;
  lamp.shadow.camera.right = 11;
  lamp.shadow.camera.top = 8;
  lamp.shadow.camera.bottom = -8;
  lamp.shadow.bias = -0.0012;
  scene.add(lamp);
  // Doświetlenie od strony widza: bez niego biała kula jest ciemno-szara.
  const fill = new THREE.DirectionalLight('#c8dcff', 0.55);
  fill.position.set(-7, 5, -8);
  scene.add(fill);
  const glow = new THREE.PointLight('#ffd9a0', 22, 22, 2);
  glow.position.set(0, 4.6, 0);
  scene.add(glow);

  // --- table ---------------------------------------------------------------
  const wood = track(new THREE.MeshStandardMaterial({ color: '#5c3520', roughness: 0.62 }));
  const cloth = track(new THREE.MeshStandardMaterial({ color: '#157a4f', roughness: 0.95 }));
  const cushion = track(new THREE.MeshStandardMaterial({ color: '#0f5f3e', roughness: 0.9 }));
  const hole = track(new THREE.MeshStandardMaterial({ color: '#080b11', roughness: 1 }));

  const table = new THREE.Group();
  scene.add(table);

  const bedGeo = track(new THREE.BoxGeometry(TABLE.width * SCALE, 0.32, TABLE.height * SCALE));
  const bed = new THREE.Mesh(bedGeo, cloth);
  bed.position.y = -0.16;
  bed.receiveShadow = true;
  table.add(bed);

  const railLongGeo = track(
    new THREE.BoxGeometry((TABLE.width + RAIL * 2) * SCALE, 0.42, RAIL * SCALE),
  );
  const railShortGeo = track(
    new THREE.BoxGeometry(RAIL * SCALE, 0.42, (TABLE.height + RAIL * 2) * SCALE),
  );
  const halfW = (TABLE.width / 2) * SCALE;
  const halfH = (TABLE.height / 2) * SCALE;
  for (const [geo, x, z] of [
    [railLongGeo, 0, -(halfH + (RAIL / 2) * SCALE)],
    [railLongGeo, 0, halfH + (RAIL / 2) * SCALE],
    [railShortGeo, -(halfW + (RAIL / 2) * SCALE), 0],
    [railShortGeo, halfW + (RAIL / 2) * SCALE, 0],
  ] as [THREE.BufferGeometry, number, number][]) {
    const rail = new THREE.Mesh(geo, wood);
    rail.position.set(x, 0.05, z);
    rail.castShadow = true;
    rail.receiveShadow = true;
    table.add(rail);
  }

  // Cushions: the rubber the balls bounce off, just inside the wooden frame.
  const cushionLongGeo = track(
    new THREE.BoxGeometry(TABLE.width * SCALE, 0.26, RAIL * 0.42 * SCALE),
  );
  const cushionShortGeo = track(
    new THREE.BoxGeometry(RAIL * 0.42 * SCALE, 0.26, TABLE.height * SCALE),
  );
  for (const [geo, x, z] of [
    [cushionLongGeo, 0, -(halfH + (RAIL * 0.21) * SCALE)],
    [cushionLongGeo, 0, halfH + (RAIL * 0.21) * SCALE],
    [cushionShortGeo, -(halfW + (RAIL * 0.21) * SCALE), 0],
    [cushionShortGeo, halfW + (RAIL * 0.21) * SCALE, 0],
  ] as [THREE.BufferGeometry, number, number][]) {
    const strip = new THREE.Mesh(geo, cushion);
    strip.position.set(x, -0.02, z);
    strip.receiveShadow = true;
    table.add(strip);
  }

  const pocketGeo = track(new THREE.CylinderGeometry(BALL_R * 2.1 * SCALE, BALL_R * 1.75 * SCALE, 0.5, 22));
  for (const pocket of POCKETS) {
    const at = tableToScene(pocket);
    const mesh = new THREE.Mesh(pocketGeo, hole);
    mesh.position.set(at.x, -0.06, at.z);
    table.add(mesh);
  }

  // The head string: where the white ball is placed from.
  const lineGeo = track(new THREE.BoxGeometry(0.015, 0.002, TABLE.height * SCALE));
  const lineMat = track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16 }));
  const headLine = new THREE.Mesh(lineGeo, lineMat);
  const headAt = tableToScene({ x: TABLE.width * 0.22, y: TABLE.height / 2 });
  headLine.position.set(headAt.x, 0.002, 0);
  table.add(headLine);

  const floorGeo = track(new THREE.CircleGeometry(34, 48));
  const floorMat = track(new THREE.MeshStandardMaterial({ color: '#080d16', roughness: 1 }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.2;
  table.add(floor);

  // --- balls ---------------------------------------------------------------
  const ballGeo = track(new THREE.SphereGeometry(BALL_LIFT, 32, 20));
  const dotGeo = track(new THREE.SphereGeometry(BALL_LIFT * 0.2, 10, 8));
  const meshes: THREE.Mesh[] = [];
  const world0 = createRack();
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  for (const ball of world0.balls) {
    let material: THREE.MeshStandardMaterial;
    if (ball.cue) {
      material = track(
        new THREE.MeshStandardMaterial({ color: '#f7f3e8', roughness: 0.22, metalness: 0.04 }),
      );
    } else {
      const map = track(ballTexture(ball, anisotropy));
      material = track(
        new THREE.MeshStandardMaterial({ map, roughness: 0.22, metalness: 0.04 }),
      );
    }
    const mesh = new THREE.Mesh(ballGeo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (!ball.cue) {
      // Racked balls sit with different stripe orientations, like real ones; a
      // fixed pole-up texture made every striped ball look like a white cap
      // from the high phone camera.
      mesh.rotation.set(
        Math.PI / 2 + Math.sin(ball.id * 1.7) * 0.45,
        ball.id * 1.9,
        Math.cos(ball.id * 2.3) * 0.7,
      );
    }
    scene.add(mesh);
    meshes[ball.id] = mesh;

    if (ball.cue) {
      const dot = new THREE.Mesh(dotGeo, track(new THREE.MeshStandardMaterial({ color: '#d84a4a', roughness: 0.4 })));
      dot.position.set(0, BALL_LIFT * 0.86, 0);
      mesh.add(dot);
    }
  }

  // --- cue stick -----------------------------------------------------------
  const stick = new THREE.Group();
  const shaftGeo = track(new THREE.CylinderGeometry(0.028, 0.052, 2.5, 14));
  const shaft = new THREE.Mesh(shaftGeo, track(new THREE.MeshStandardMaterial({ color: '#d8a35c', roughness: 0.5 })));
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = -1.25;
  shaft.castShadow = true;
  const tipMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 12)),
    track(new THREE.MeshStandardMaterial({ color: '#63b4e8', roughness: 0.4 })),
  );
  tipMesh.rotation.z = Math.PI / 2;
  tipMesh.position.x = -0.04;
  stick.add(shaft, tipMesh);
  scene.add(stick);

  // --- aim ------------------------------------------------------------------
  const guideMat = track(
    new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.16, gapSize: 0.14, transparent: true, opacity: 0.75 }),
  );
  const guide = new THREE.Line(new THREE.BufferGeometry(), guideMat);
  guide.visible = false;
  scene.add(guide);
  const tangentMat = track(
    new THREE.LineBasicMaterial({ color: '#ffd83d', transparent: true, opacity: 0.8 }),
  );
  const tangent = new THREE.Line(new THREE.BufferGeometry(), tangentMat);
  scene.add(tangent);
  const ghostGeo = track(new THREE.TorusGeometry(BALL_LIFT, 0.014, 8, 28));
  const ghostMat = track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
  const ghost = new THREE.Mesh(ghostGeo, ghostMat);
  ghost.rotation.x = -Math.PI / 2;
  scene.add(ghost);

  // --- pocket flashes -------------------------------------------------------
  const flashGeo = track(new THREE.RingGeometry(BALL_LIFT * 1.1, BALL_LIFT * 1.9, 26));
  const flashes = Array.from({ length: FLASHES }, () => {
    const mesh = new THREE.Mesh(
      flashGeo,
      track(new THREE.MeshBasicMaterial({ color: '#ffd83d', transparent: true, opacity: 0, side: THREE.DoubleSide })),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, started: -1 };
  });
  let flashNext = 0;

  // --- state ---------------------------------------------------------------
  let world = world0;
  // `aim` is an angle ON THE TABLE, never on the screen. The physics reads table
  // angles and the scene mirrors z, so a screen angle here would fire the ball to
  // the other side of the table from where the guide points.
  let aim = 0;
  let mode: CameraMode = 'behind';
  let controls: Controls = DEFAULT_CONTROLS;
  // Where the camera stands and who decides that. `auto` trusts the presets,
  // `free` hands the screen to the finger (and puts the cue to sleep), `placed`
  // keeps the frame the player set and lets the cue aim inside it.
  let cameraWanted: CameraWanted = 'auto';
  let yaw = Math.PI / 2;
  let tilt = TILT.base;
  let distance = DISTANCE.base;
  /** Which pointers are down, so a second finger becomes a camera gesture. */
  const pointers = new Map<number, Point>();
  type ViewGesture =
    | { kind: 'single'; id: number; start: Point; frame: FreePose; gap: number }
    | { kind: 'two'; start: Point; frame: FreePose; gap: number };
  let viewGesture: ViewGesture | null = null;
  let frameAtGrab = { yaw, tilt, distance };
  /** Czy React już wie, że kule lecą. */
  let reported = false;
  let grabbed: { x: number; y: number; id: number } | null = null;
  let aimAtGrab = aim;
  let loaded = 0;
  /** Power used by the button, keyboard and wheel; pulling updates the same value. */
  let power = 0.6;
  let everPulled = false;
  let pull = 0; // how far the cue is pulled back, animated
  let striking = -1;
  const potted: { id: number; color: string; pocket: number; at: Point }[] = [];
  const sinking = new Map<number, number>();
  let cushions = 0;

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const rollAxis = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const easeTarget = new THREE.Vector3();

  const setGuidePoints = (line: THREE.Line, points: { x: number; y: number; z: number }[]) => {
    line.geometry.dispose();
    line.geometry = new THREE.BufferGeometry().setFromPoints(
      points.map((point) => new THREE.Vector3(point.x, BALL_LIFT, point.z)),
    );
    line.computeLineDistances();
  };

  /**
   * The pose the eye gets, or `null` for the camera's own judgement.
   *
   * A frame the player placed wins and does not move on its own. With `auto` the
   * only thing that turns the view is the player turning the table, and then it is
   * the yaw that moves, never the tilt or the distance.
   */
  const wantedPose = (): FreePose | null => {
    if (cameraWanted !== 'auto') return { yaw, tilt, distance };
    if (controls.aim === 'table') return { yaw, tilt: TILT.base, distance: DISTANCE.base };
    return null;
  };

  /** Hits the white ball; both triggers (pull and button) come through here. */
  const fire = (strength: number) => {
    if (!aimingActive(cameraWanted)) return;
    if (strength < MIN_POWER || !resting(world) || world.won || cueBall(world).potted) return;
    world = strike(world, aim, strength);
    striking = performance.now();
  };

  const roundPower = (value: number): number => Math.round(clamp(value, 0, 1) * 100) / 100;

  /** Keep the button/slider in step with a cue pull. */
  const setPower = (next: number) => {
    const rounded = roundPower(next);
    if (rounded === power) return;
    power = rounded;
    hooks.onPower?.(rounded);
  };

  /**
   * Turn a pointer event into a direction on the table.
   *
   * Absolute pointing is what a finger expects on a phone (tap where the shot
   * should go) and what a mouse already does on a monitor. The cue ball itself is
   * ignored so clicking it does not snap the line to zero.
   */
  const aimFromPointer = (event: PointerEvent): boolean => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      ),
      camera,
    );
    if (!raycaster.ray.intersectPlane(plane, hit)) return false;
    const at = tableToScene(cueBall(world));
    const dx = hit.x - at.x;
    const dz = hit.z - at.z;
    if (Math.hypot(dx, dz) < BALL_LIFT * 0.9) return false;
    // tableToScene keeps the axes turning the same way, so this angle is both a
    // scene angle and a table angle — the physics can use it as it stands.
    aim = Math.atan2(dz, dx);
    return true;
  };

  /** Move the camera by hand from an automatic preset without a jump. */
  const freezeView = () => {
    if (cameraWanted !== 'auto') return;
    const at = tableToScene(cueBall(world));
    const pose = poseFromPosition(at, {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
    });
    yaw = pose.yaw;
    tilt = pose.tilt;
    distance = pose.distance;
    cameraWanted = 'placed';
    hooks.onCamera?.('placed');
  };

  const beginSingleView = (event: PointerEvent) => {
    freezeView();
    viewGesture = {
      kind: 'single',
      id: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      frame: { yaw, tilt, distance },
      gap: 0,
    };
  };

  const beginTwoFingerView = () => {
    const points = [...pointers.values()];
    if (points.length < 2) return;
    const [a, b] = points;
    freezeView();
    grabbed = null;
    loaded = 0;
    everPulled = false;
    viewGesture = {
      kind: 'two',
      start: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      frame: { yaw, tilt, distance },
      gap: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    const now = { x: event.clientX, y: event.clientY };
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId, now);

    // Setting the view: the whole screen belongs to the camera, balls can roll.
    if (viewGesture) {
      if (viewGesture.kind === 'two') {
        if (pointers.size < 2) return;
        const [a, b] = [...pointers.values()];
        const grabbedView = viewDrag(viewGesture.start, {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
        yaw = viewGesture.frame.yaw + grabbedView.spin;
        tilt = clamp(viewGesture.frame.tilt + grabbedView.lift, TILT.min, TILT.max);
        const gap = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        distance = clamp(
          pinchDistance(viewGesture.frame.distance, viewGesture.gap, gap),
          DISTANCE.min,
          DISTANCE.max,
        );
        return;
      }
      if (viewGesture.id !== event.pointerId) return;
      const dragged = viewDrag(viewGesture.start, now);
      yaw = viewGesture.frame.yaw + dragged.spin;
      tilt = clamp(viewGesture.frame.tilt + dragged.lift, TILT.min, TILT.max);
      return;
    }

    if (grabbed) {
      if (grabbed.id !== event.pointerId) return;
      if (!resting(world)) {
        grabbed = null;
        loaded = 0;
        everPulled = false;
        return;
      }
      const effect = dragEffect(grabbed, now);
      if (controls.aim === 'table') {
        // Turning the table: the world spins and the shot follows the eyes.
        yaw = frameAtGrab.yaw + effect.spin;
        aim = yaw;
      } else {
        // Sideways swings the cue, down (towards the player) loads it. A pure
        // vertical pull never turns the cue, so aiming stays put while loading.
        aim = aimAtGrab + effect.spin;
      }
      loaded = effect.power;
      if (loaded > 0) everPulled = true;
      if (everPulled) setPower(loaded);
      return;
    }

    if (!resting(world)) return;
    if (!aimingActive(cameraWanted) || controls.aim === 'table') return;
    // A mouse aims by hovering; a finger only gets a position once it touches.
    if (event.pointerType !== 'mouse') return;
    aimFromPointer(event);
  };

  const onPointerDown = (event: PointerEvent) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic events in tests have no real pointer to capture.
    }
    try {
      canvas.focus({ preventScroll: true });
    } catch {
      // Older browsers ignore the options bag.
    }

    // A second finger and a right-click always mean „move the camera”.
    if (pointers.size >= 2) {
      beginTwoFingerView();
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      beginSingleView(event);
      return;
    }
    if (!aimingActive(cameraWanted)) {
      beginSingleView(event);
      return;
    }
    if (!resting(world) || world.won || cueBall(world).potted) return;
    if (controls.aim !== 'table') aimFromPointer(event);
    grabbed = { x: event.clientX, y: event.clientY, id: event.pointerId };
    aimAtGrab = aim;
    frameAtGrab = { yaw, tilt, distance };
    loaded = 0;
    everPulled = false;
  };

  const finishPointer = (event: PointerEvent, cancelled: boolean) => {
    pointers.delete(event.pointerId);

    if (viewGesture) {
      if (viewGesture.kind === 'two') {
        if (pointers.size === 0) viewGesture = null;
        else if (pointers.size === 1) {
          const [id, at] = [...pointers.entries()][0];
          viewGesture = {
            kind: 'single',
            id,
            start: at,
            frame: { yaw, tilt, distance },
            gap: 0,
          };
        }
        return;
      }
      if (viewGesture.id === event.pointerId) viewGesture = null;
      return;
    }

    if (!grabbed || grabbed.id !== event.pointerId) return;
    const strength = loaded;
    grabbed = null;
    loaded = 0;
    everPulled = false;
    // With the button trigger a pull only loads the cue; it never strikes.
    if (!cancelled && strikesOnRelease(controls.trigger)) fire(strength);
  };

  const onPointerUp = (event: PointerEvent) => finishPointer(event, false);
  const onPointerCancel = (event: PointerEvent) => finishPointer(event, true);

  const turnAim = (delta: number) => {
    aim += delta;
    if (controls.aim === 'table') yaw = aim;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!aimingActive(cameraWanted)) return;
    const step = event.shiftKey ? 0.12 : 0.035;
    if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
      event.preventDefault();
      turnAim(-step);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
      event.preventDefault();
      turnAim(step);
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
      event.preventDefault();
      setPower(power + (event.shiftKey ? 0.15 : 0.05));
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') {
      event.preventDefault();
      setPower(power - (event.shiftKey ? 0.15 : 0.05));
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      fire(power);
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (!aimingActive(cameraWanted)) return;
    event.preventDefault();
    setPower(power + (event.deltaY < 0 ? 0.05 : -0.05));
  };

  const onContextMenu = (event: Event) => event.preventDefault();
  const onPointerEnter = () => {
    try {
      canvas.focus({ preventScroll: true });
    } catch {
      // Older browsers ignore the options bag.
    }
  };

  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.tabIndex = 0;
  canvas.setAttribute(
    'aria-label',
    'Stół bilarda 3D: przeciągnij, aby wycelować i naciągnąć kij; prawy przycisk lub dwa palce obracają kamerę',
  );
  canvas.style.cursor = aimingActive(cameraWanted) ? 'crosshair' : 'grab';
  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);

  /** Proporcje płótna — z nich liczy się kadr. */
  let aspect = 640 / 400;

  const resize = () => {
    const width = host.clientWidth || 640;
    const height = host.clientHeight || 400;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Telefon trzymany pionowo ma ten sam kąt widzenia, ale połowę szerokości:
    // bez tego oku trzeba odsunąć, inaczej stół jest ucięty na bandach.
    aspect = width / height;
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  let frame = 0;
  let last = performance.now();

  const tick = (now: number) => {
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    last = now;

    if (!resting(world)) {
      const next = step(world, dt);
      world = next.world;
      cushions += next.events.cushions.length;
      for (const event of next.events.potted) {
        potted.push({ id: event.ball.id, color: event.ball.color, pocket: event.pocket, at: event.at });
        sinking.set(event.ball.id, now);
        const flash = flashes[flashNext];
        flashNext = (flashNext + 1) % FLASHES;
        flash.started = now;
        flash.mesh.visible = true;
        flash.mesh.position.set(tableToScene(event.at).x, 0.02, tableToScene(event.at).z);
      }
      if (resting(world)) {
        world = bookShot(world, potted, cushions);
        potted.length = 0;
        cushions = 0;
        onHud(hudOf(world));
      }
    }

    // React musi wiedzieć, że kule lecą: `Uderz` gaśnie na czas ruchu.
    const rolling = !resting(world);
    if (reported !== rolling) {
      reported = rolling;
      onHud(hudOf(world));
    }

    // Balls: position, and a sink when one drops.
    for (const ball of world.balls) {
      const mesh = meshes[ball.id];
      const at = tableToScene(ball);
      if (!ball.potted) {
        mesh.position.set(at.x, BALL_LIFT, at.z);
        mesh.visible = true;
        mesh.scale.setScalar(1);
        // Rolling look: spin around the axis perpendicular to travel, so the
        // number and stripe turn the way a ball on cloth really does.
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > 0) {
          rollAxis.set(ball.vy / speed, 0, -ball.vx / speed);
          mesh.rotateOnWorldAxis(rollAxis, (speed * dt) / BALL_LIFT);
        }
      } else {
        const started = sinking.get(ball.id) ?? now;
        const part = Math.min(1, (now - started) / 340);
        mesh.position.set(at.x, BALL_LIFT - part * 0.9, at.z);
        mesh.scale.setScalar(Math.max(0.05, 1 - part));
        mesh.visible = part < 1;
      }
    }

    // Cue stick: sits behind the white ball, pulls with the drag, snaps on strike.
    const cue = cueBall(world);
    const cueAt = tableToScene(cue);
    const stillQueued =
      aimingActive(cameraWanted) && resting(world) && !cue.potted && !world.won;
    const wantPull = striking < 0 ? (grabbed ? loaded * 0.55 : 0.03) : 0;
    pull += (wantPull - pull) * Math.min(1, dt * 12);
    let offset = BALL_LIFT * 1.3 + pull;
    if (striking >= 0) {
      const part = (now - striking) / 130;
      if (part >= 1) striking = -1;
      else offset = BALL_LIFT * 1.3 + 0.55 * (1 - part) * (1 - part) * -0.35;
    }
    stick.visible = stillQueued;
    stick.position.set(cueAt.x, BALL_LIFT * 1.05, cueAt.z);
    stick.rotation.y = -aim;
    stick.position.x -= Math.cos(aim) * offset;
    stick.position.z -= Math.sin(aim) * offset;

    // Aim line and ghost ball.
    if (stillQueued) {
      const plan = predict(world, aim);
      const points = plan.path.map((point) => tableToScene(point));
      setGuidePoints(guide, points);
      guide.visible = points.length > 1;
      if (plan.ghost) {
        const g = tableToScene(plan.ghost);
        ghost.position.set(g.x, 0.012, g.z);
        ghost.visible = true;
        if (plan.target) {
          const t = tableToScene(plan.target);
          setGuidePoints(tangent, [
            { x: t.x, y: 0, z: t.z },
            { x: t.x + (t.x - g.x) * 3.5, y: 0, z: t.z + (t.z - g.z) * 3.5 },
          ]);
          tangent.visible = true;
        } else {
          tangent.visible = false;
        }
      } else {
        ghost.visible = false;
        tangent.visible = false;
      }
    } else {
      guide.visible = false;
      ghost.visible = false;
      tangent.visible = false;
    }

    for (const flash of flashes) {
      if (flash.started < 0) continue;
      const part = (now - flash.started) / 520;
      if (part >= 1) {
        flash.started = -1;
        flash.mesh.visible = false;
        continue;
      }
      const material = flash.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 1 - part;
      flash.mesh.scale.setScalar(0.7 + part * 2.1);
    }

    // Camera eases towards its pose so the view glides instead of jumping.
    const auto = cameraWanted === 'auto';
    const view = cameraWanted === 'auto' ? mode : 'free';
    const pose = wantedPose();
    // Kadr liczony z rogów stołu: okno może być szerokie albo wysokie, stół ma
    // zawsze tyle samo rogów. Kadru z ręki nie ruszamy — jego dystans jest wyborem.
    const poseAt = (value: number) => cameraFor(view, cueAt, pose, { fit: value, aspect });
    const fit = auto ? fitFor(poseAt, aspect) : 1;
    const cam = poseAt(fit);
    camPos.set(cam.position.x, cam.position.y, cam.position.z);
    camTarget.set(cam.target.x, cam.target.y, cam.target.z);
    camera.up.set(cam.up.x, cam.up.y, cam.up.z);
    const ease = 1 - Math.exp(-dt * 7);
    camera.position.lerp(camPos, ease);
    easeTarget.lerp(camTarget, ease);
    camera.lookAt(easeTarget);

    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  };
  easeTarget.copy(camTarget);
  frame = requestAnimationFrame(tick);

  return {
    strike: (power: number) => {
      fire(power);
    },
    reset: () => {
      world = createRack();
      potted.length = 0;
      cushions = 0;
      sinking.clear();
      for (const mesh of meshes) if (mesh) mesh.visible = true;
      onHud(hudOf(world));
    },
    setMode: (next: CameraMode) => {
      mode = next;
    },
    setControls: (next: Controls) => {
      // Switching to a turning table starts from wherever the cue already points,
      // so the shot being lined up stays lined up.
      controls = next;
      if (next.aim === 'table') yaw = aim;
    },
    setCamera: (next: CameraWanted) => {
      cameraWanted = next;
      canvas.style.cursor = aimingActive(cameraWanted) ? 'crosshair' : 'grab';
    },
    setDistance: (next: number) => {
      distance = clamp(next, DISTANCE.min, DISTANCE.max);
    },
    setPower: (next: number) => {
      power = roundPower(next);
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      for (const item of disposables) item.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Line) object.geometry.dispose();
      });
      renderer.dispose();
      canvas.remove();
    },
  };
}

/** Zdanie w panelu zmienia się razem z widełkami — czyta się to, czego się używa. */
function stripHint(camera: CameraWanted, aim: AimMode, trigger: Trigger): string {
  if (camera === 'free') {
    return 'Trzymasz kamerę: przeciągnij, aby obrócić kadr i go pochylić; celowanie śpi. Stuknij „Kij” albo „Stół”, aby wrócić — kadr zostanie jako „Własny”.';
  }
  const views = 'W każdej chwili prawy przycisk albo dwa palce obracają kamerę, a szczypanie ją przybliża.';
  const steer =
    aim === 'table'
      ? 'Przeciągnij w bok, aby obrócić stół, i w tył, aby naciągnąć kij.'
      : 'Dotknij sukna albo przesuń myszką, aby wycelować; w bok obracasz kij, w dół go naciągasz. Kółko i strzałki zmieniają siłę, spacja uderza.' +
        (camera === 'placed' ? ' Kadr znad ustawiania został.' : '');
  const base = `${steer} ${views}`;
  return trigger === 'button'
    ? `${base} Przy „Guziku” uderza tylko przycisk „Uderz”.`
    : `${base} Puszczenie palca uderza.`;
}

/** Bilard 3D: ten sam stół co w 2D, tylko że z trzecim wymiarem. */
export function Billiards3dApp() {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [hud, setHud] = useState<Hud>(hudOf(createRack()));
  const [power, setPower] = useState(0.6);
  const [mode, setMode] = useState<CameraMode>('behind');
  const [controls, setControls] = useState<Controls>(() => loadControls());
  const [camera, setCamera] = useState<CameraWanted>('auto');
  const [distance, setDistance] = useState(Math.round(DISTANCE.base * 10));

  useEffect(() => {
    if (!host.current) return undefined;
    let built: Engine | null = null;
    try {
      built = buildScene(host.current, {
        onHud: setHud,
        onPower: setPower,
        onCamera: setCamera,
      });
    } catch {
      // No WebGL (or a driver that refused halfway): the 2D table is the same game.
      host.current.replaceChildren();
      setBroken(true);
      return undefined;
    }
    engine.current = built;
    setReady(true);
    return () => {
      built?.dispose();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    engine.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    engine.current?.setControls(controls);
    // The choice is remembered in this browser; games keep out of the database.
    saveControls(controls);
  }, [controls]);

  useEffect(() => {
    engine.current?.setCamera(camera);
  }, [camera]);

  useEffect(() => {
    engine.current?.setDistance(distance / 10);
  }, [distance]);

  useEffect(() => {
    engine.current?.setPower(power);
  }, [power]);

  /** Tapping an aiming option wakes the cue up but keeps the frame it was set in. */
  const chooseAim = (mode: AimMode) => {
    setControls({ ...controls, aim: mode });
    setCamera(afterAimTap);
  };

  return (
    <div className={shell.shell} data-testid="billiard3d">
      <div className={shell.hud}>
        <span key={hud.score} className={styles.score}>
          Punkty <strong>{hud.score}</strong>
          {hud.seq > 0 && hud.gained !== 0 && (
            <span key={hud.seq} className={styles.pop} data-testid="billiard3d-pop">
              {hud.gained > 0 ? `+${hud.gained}` : hud.gained}
            </span>
          )}
        </span>
        <span>
          Strzały <strong>{hud.shots}</strong>
        </span>
        <span>
          Do wbicia <strong>{hud.left}</strong>
        </span>
        <span className={hud.fouls > 0 ? styles.fouls : undefined}>
          Faule <strong>{hud.fouls}</strong>
        </span>
        <span className={shell.hudSpacer} />
      </div>

      <div className={`${shell.stage} ${styles.stage}`} ref={host} data-testid="billiard3d-stage">
        {broken && (
          <div className={styles.fallback} data-testid="billiard3d-nogl">
            <p>Ten silnik rysowania nie ma tu czym rysować.</p>
            <p>Przeglądarka nie dała WebGL — spróbuj bilarda 2D, ten sam stół z góry.</p>
          </div>
        )}
        {ready && hud.won && (
          <div className={styles.won} data-testid="billiard3d-won">
            <p>Stół sprzątnięty!</p>
            <p>
              {hud.score} punktów w {hud.shots} strzała{hud.shots === 1 ? 'ch' : 'ch'}
            </p>
          </div>
        )}
      </div>

      <ControlStrip
        controls={controls}
        onAim={chooseAim}
        onTrigger={(trigger) => setControls({ ...controls, trigger })}
        camera={camera}
        onCamera={setCamera}
        placedAvailable={camera !== 'auto'}
        // Presety nie mają sensu, gdy kadr trzyma palec.
        presets={
          camera === 'free'
            ? undefined
            : CAMERA_MODES.map((option) => ({ id: option.id, label: option.label }))
        }
        preset={camera === 'auto' ? mode : null}
        onPreset={(id) => {
          setCamera('auto');
          setMode(id as CameraMode);
        }}
        onStrike={() => engine.current?.strike(power)}
        disabled={hud.moving || hud.cueDown || hud.won}
        power={
          <label className={styles.slider}>
            <span>Siła</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(power * 100)}
              onChange={(event) => setPower(Number(event.target.value) / 100)}
              aria-label="Siła uderzenia"
              data-testid="billiard3d-power"
            />
          </label>
        }
        hint={stripHint(camera, controls.aim, controls.trigger)}
        testid="billiard3d"
      >
        {camera !== 'auto' && (
          <label className={styles.panelRow}>
            Dystans
            <input
              type="range"
              min={Math.round(DISTANCE.min * 10)}
              max={Math.round(DISTANCE.max * 10)}
              value={distance}
              onChange={(event) => setDistance(Number(event.target.value))}
              data-testid="billiard3d-distance"
            />
          </label>
        )}
        <button type="button" className={styles.panelAction} onClick={() => engine.current?.reset()}>
          Nowy bilard
        </button>
      </ControlStrip>
    </div>
  );
}
