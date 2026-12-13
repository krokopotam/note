import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import shell from '../gameShell.module.css';
import { boardStyle } from '../shared/board';
import { randomRng } from '../shared/random';
import {
  COLORS,
  HEIGHT,
  R,
  ROW_H,
  SHOTS_PER_ROW,
  WIDTH,
  aimPath,
  center,
  createGame,
  pathLength,
  pointAlong,
  shoot,
} from './bubbles';
import type { Point, ShooterGame } from './bubbles';
import styles from './BubblesApp.module.css';

/** Board units per millisecond — fast enough to feel like a throw, slow enough to see. */
const FLIGHT_SPEED = 1.25;
const MIN_FLIGHT_MS = 110;

/** Half of "+160" is this wide, so a burst in the corner keeps its number on board. */
const GAIN_MARGIN = R * 8;

/** Directions the shards of a burst fly in. Fixed, so a burst never jitters between renders. */
const SHARDS = Array.from({ length: 8 }, (_, i) => {
  const angle = (Math.PI / 4) * i;
  return [Math.cos(angle), Math.sin(angle)] as const;
});

/**
 * Ambient bubbles rising in the background. Pure decoration with a fixed script
 * (no rng, no state), so the board breathes without ever touching the game.
 */
const AMBIENT = [
  { x: 0.07, r: 5, dur: 13, delay: -3 },
  { x: 0.19, r: 3, dur: 10, delay: -8 },
  { x: 0.31, r: 6, dur: 16, delay: -1 },
  { x: 0.44, r: 3.5, dur: 11, delay: -6 },
  { x: 0.57, r: 4.5, dur: 14, delay: -11 },
  { x: 0.68, r: 3, dur: 9, delay: -4 },
  { x: 0.8, r: 5.5, dur: 15, delay: -9 },
  { x: 0.92, r: 4, dur: 12, delay: -2 },
];

/** From how many popped bubbles the board gets a kick. */
const SHAKE_AFTER = 8;

const word = (popped: number): string | null =>
  popped >= 12 ? 'Rozwałka!' : popped >= 8 ? 'Ekstra!' : popped >= 5 ? 'Seria!' : null;

/** Six shards and a ring, drawn at the spot where a bubble used to be. */
function Burst({ at, color, index }: { at: Point; color: string; index: number }) {
  return (
    <g
      className={styles.burst}
      transform={`translate(${at.x} ${at.y})`}
      style={{ '--i': index } as CSSProperties}
    >
      {/* Błysk w środku, pierścień w kolorze bąbelka i pierścień biały na wierzchu. */}
      <circle r={R * 0.62} className={styles.flash} fill="#ffffff" />
      <circle r={R * 0.72} className={styles.ringInner} stroke={color} />
      <circle r={R} className={styles.ring} />
      {SHARDS.map(([dx, dy], i) => (
        <circle key={`k${i}`} cx={dx * R * 0.9} cy={dy * R * 0.9} r={R * 0.22} fill={color} />
      ))}
      {SHARDS.map(([dx, dy], i) => (
        <circle key={`b${i}`} cx={dx * R * 0.55} cy={dy * R * 0.55} r={R * 0.1} fill="#ffffff" />
      ))}
    </g>
  );
}

/** A bubble that lost its grip: it falls out of the board and fades on the way. */
function Dropout({ at, color, index }: { at: Point; color: string; index: number }) {
  return (
    <g
      className={styles.fall}
      transform={`translate(${at.x} ${at.y})`}
      style={{ '--i': index } as CSSProperties}
    >
      <circle r={R - 1} fill={color} className={styles.bubble} />
    </g>
  );
}

/** Points that arrive where the shot landed, with a word for the bigger chains. */
function Gain({ at, gained, popped }: { at: Point; gained: number; popped: number }) {
  const caption = word(popped);
  // A burst in the corner must not push the number off the board, and it needs
  // room above it to float up in.
  const x = Math.max(GAIN_MARGIN, Math.min(WIDTH - GAIN_MARGIN, at.x));
  const y = Math.max(R * 6, Math.min(HEIGHT - R * 2, at.y));
  return (
    <g className={styles.gain} transform={`translate(${x} ${y})`}>
      <text textAnchor="middle" className={styles.gainText}>
        +{gained}
      </text>
      {caption && (
        <text textAnchor="middle" y={-18} className={styles.gainWord}>
          {caption}
        </text>
      )}
    </g>
  );
}

/** Bąbelki: celuj, trafiaj, strącaj to, co wisi na jednym bąbelku. */
export function BubblesApp() {
  const [game, setGame] = useState<ShooterGame>(() => createGame(randomRng()));
  const [aim, setAim] = useState<Point>({ x: WIDTH / 2, y: 40 });
  const [flight, setFlight] = useState<{ path: Point[]; color: string } | null>(null);
  const [travelled, setTravelled] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  // Where the shot has to be booked once the bubble has flown there.
  const pending = useRef<Point | null>(null);
  // Ids for defs are unique per window: the desk can open the game twice.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const origin = { x: WIDTH / 2, y: HEIGHT + R };
  const guide = useMemo(() => aimPath(game, origin, aim).path, [game, aim.x, aim.y]);
  const guideEnd = guide.length > 1 ? guide[guide.length - 1] : null;

  const fire = useCallback(
    (target: Point) => {
      if (flight) return; // one bubble in the air at a time
      setFlight({ path: aimPath(game, origin, target, false).path, color: game.current });
      pending.current = target;
    },
    // `origin` is a constant of the board, so nothing extra belongs in here.
    [flight, game, setFlight],
  );

  // The bubble actually travels: the guide line becomes its route, and the shot
  // is booked only when it gets there.
  useEffect(() => {
    if (!flight) return undefined;
    const total = pathLength(flight.path);
    const duration = Math.max(MIN_FLIGHT_MS, total / FLIGHT_SPEED);
    const started = performance.now();
    let frame = 0;

    const advance = (now: number) => {
      const part = Math.min(1, (now - started) / duration);
      setTravelled(total * part);
      if (part < 1) {
        frame = requestAnimationFrame(advance);
        return;
      }
      const target = pending.current;
      pending.current = null;
      setFlight(null);
      setTravelled(0);
      if (target) setGame((current) => shoot(current, target, randomRng()));
    };

    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [flight]);

  /** Screen pixels into the board's own coordinates. */
  const where = (event: { clientX: number; clientY: number }): Point => {
    const box = svg.current?.getBoundingClientRect();
    // A hidden window reports a zero-size box: dividing by it would aim at NaN.
    if (!box || box.width === 0 || box.height === 0) return aim;
    return {
      x: ((event.clientX - box.left) / box.width) * WIDTH,
      y: ((event.clientY - box.top) / box.height) * HEIGHT,
    };
  };

  const bubbles = useMemo(
    () =>
      game.grid.flatMap((row, y) =>
        row.map((color, x) => {
          if (!color) return null;
          const cx = x * R * 2 + R + ((y + game.parity) % 2 === 1 ? R : 0);
          const cy = y * ROW_H + R;
          return (
            <g key={`${y}-${x}`}>
              <circle
                data-testid="bubble"
                className={styles.bubble}
                cx={cx}
                cy={cy}
                r={R - 1}
                fill={color}
              />
              {/* Połysk: gradient od błyku do ciemniejszej krawędzi + twarda kropka
                  światła. Tylko warstwa widoku — kolizje i siatka są w logice. */}
              <circle
                cx={cx}
                cy={cy}
                r={R - 1}
                fill={`url(#${uid}gloss)`}
                pointerEvents="none"
              />
              <circle
                cx={cx - R * 0.36}
                cy={cy - R * 0.42}
                r={R * 0.16}
                fill="#ffffff"
                opacity="0.85"
                pointerEvents="none"
              />
            </g>
          );
        }),
      ),
    [game.grid, game.parity, uid],
  );

  const restart = () => {
    pending.current = null;
    setFlight(null);
    setTravelled(0);
    setGame(createGame(randomRng()));
  };

  const toNextRow = SHOTS_PER_ROW - (game.shots % SHOTS_PER_ROW);
  const outcome = game.last;
  // Popped cells are remembered from the shot, and the ceiling push flips the
  // sheet right after it — so effects are drawn with the parity the shot saw.
  const shotParity = outcome?.pushed ? 1 - game.parity : game.parity;
  const flying = flight
    ? [0, 10, 20, 30].map((back, i) => ({
        point: pointAlong(flight.path, Math.max(0, travelled - back)),
        ghost: i > 0,
      }))
    : [];
  const glowIndex = Math.max(0, COLORS.indexOf(flight ? flight.color : ''));
  const bigChain = (outcome?.popped.length ?? 0) >= SHAKE_AFTER;

  // The turret barrel points where the player aims; the dome hides its root.
  const pivot = { x: WIDTH / 2, y: HEIGHT + R * 1.1 };
  const barrelAngle =
    (Math.atan2(aim.y - pivot.y, aim.x - pivot.x) * 180) / Math.PI + 90;

  return (
    <div className={shell.shell} data-testid="bubbles">
      <div className={shell.hud}>
        <span key={game.score} className={styles.score}>
          Punkty <strong>{game.score}</strong>
        </span>
        <span className={toNextRow === 1 ? styles.soon : undefined}>
          Strzały do nowego wiersza <strong>{toNextRow}</strong>
        </span>
        <span className={shell.hudSpacer} />
        <span className={styles.swatchLabel}>
          Następny
          <span className={styles.swatch} style={{ background: game.next }} />
        </span>
        <button type="button" className={shell.action} onClick={restart}>
          Nowa gra
        </button>
      </div>

      <div className={shell.stage}>
        <svg
          ref={svg}
          className={`${shell.board} ${styles.board}`}
          style={boardStyle(WIDTH / HEIGHT)}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          onPointerMove={(event) => setAim(where(event))}
          onPointerDown={(event) => setAim(where(event))}
          onPointerUp={() => !game.over && fire(aim)}
          data-testid="bubbles-board"
        >
          <defs>
            <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16233c" />
              <stop offset="55%" stopColor="#0e1626" />
              <stop offset="100%" stopColor="#0a0f1a" />
            </linearGradient>
            <radialGradient id={`${uid}gloss`} cx="0.35" cy="0.3" r="0.95">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
              <stop offset="30%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="62%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="88%" stopColor="#000000" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.3" />
            </radialGradient>
            <radialGradient id={`${uid}vignette`} cx="0.5" cy="0.42" r="0.85">
              <stop offset="0%" stopColor="#000000" stopOpacity="0" />
              <stop offset="72%" stopColor="#000000" stopOpacity="0" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.38" />
            </radialGradient>
            <radialGradient id={`${uid}halo`} cx="0.5" cy="0.5" r="0.5">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}barrel`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#3a4761" />
              <stop offset="45%" stopColor="#232e42" />
              <stop offset="100%" stopColor="#141c2b" />
            </linearGradient>
            <radialGradient id={`${uid}dome`} cx="0.5" cy="0.25" r="1">
              <stop offset="0%" stopColor="#3a4761" />
              <stop offset="100%" stopColor="#101826" />
            </radialGradient>
            {COLORS.map((color, i) => (
              <radialGradient key={color} id={`${uid}glow${i}`} cx="0.5" cy="0.5" r="0.5">
                <stop offset="0%" stopColor={color} stopOpacity="0.5" />
                <stop offset="60%" stopColor={color} stopOpacity="0.16" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>

          <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill={`url(#${uid}bg)`} />

          {/* Bąbelki w tle: dekoracja z ustalonym scenariuszem, bez stanu gry. */}
          <g className={styles.ambient} pointerEvents="none">
            {AMBIENT.map((b, i) => (
              <circle
                key={i}
                cx={b.x * WIDTH}
                cy={HEIGHT + 30}
                r={b.r}
                className={styles.ambientBubble}
                style={{ '--d': `${b.dur}s`, '--delay': `${b.delay}s` } as CSSProperties}
              />
            ))}
          </g>

          {/* Cała scena drgnie raz przy wielkiej serii; klucz przełącza animację. */}
          <g key={bigChain ? `shake-${outcome?.seq}` : 'steady'} className={bigChain ? styles.shake : undefined}>
            <line
              x1={0}
              y1={HEIGHT * 0.78}
              x2={WIDTH}
              y2={HEIGHT * 0.78}
              className={`${styles.danger} ${toNextRow === 1 ? styles.dangerClose : ''}`}
            />
            {guide.length > 1 && !flight && (
              <>
                <polyline
                  points={guide.map((point) => `${point.x},${point.y}`).join(' ')}
                  className={styles.guide}
                />
                {/* Celownik na końcu linii: gdzie wyląduje kula. */}
                <g
                  className={styles.reticle}
                  transform={`translate(${guideEnd ? guideEnd.x : 0} ${guideEnd ? guideEnd.y : 0})`}
                  pointerEvents="none"
                >
                  <circle r={R * 0.85} className={styles.reticleRing} />
                  <circle r={R * 0.22} className={styles.reticleDot} />
                </g>
              </>
            )}

            {/* The sheet slides in when the ceiling pushes a row down. */}
            <g
              key={outcome?.pushed ? `push-${game.shots}` : 'sheet'}
              className={outcome?.pushed ? styles.sheet : undefined}
            >
              {bubbles}
            </g>

            {/* Armata: kopuła, lufa celująca w kursor i załadowany bąbelek. */}
            <g key={`launcher-${game.shots}`} className={styles.recoil}>
              <g transform={`rotate(${barrelAngle} ${pivot.x} ${pivot.y})`}>
                <rect
                  x={pivot.x - R * 0.58}
                  y={pivot.y - R * 2.6}
                  width={R * 1.16}
                  height={R * 2.8}
                  rx={R * 0.5}
                  fill={`url(#${uid}barrel)`}
                  stroke="rgba(0, 0, 0, 0.45)"
                  strokeWidth="1.5"
                />
                <rect
                  x={pivot.x - R * 0.58}
                  y={pivot.y - R * 2.6}
                  width={R * 0.3}
                  height={R * 2.6}
                  rx={R * 0.15}
                  fill="rgba(255, 255, 255, 0.12)"
                />
              </g>
              <circle
                cx={pivot.x}
                cy={pivot.y}
                r={R * 1.7}
                fill={`url(#${uid}dome)`}
                stroke="rgba(0, 0, 0, 0.45)"
                strokeWidth="1.5"
              />
              <circle cx={origin.x} cy={origin.y - R} r={R - 1} fill={game.current} className={styles.loaded} />
              <circle
                cx={origin.x}
                cy={origin.y - R}
                r={R - 1}
                fill={`url(#${uid}gloss)`}
                pointerEvents="none"
              />
            </g>

            {/* What the last shot destroyed: bursts, drops, points. */}
            {outcome && (
              <g key={outcome.seq} className={styles.fx} data-testid="shot-fx">
                {/* Pierścień osiadania: miejsce, w którym kulka zakotwiczyła. */}
                <circle
                  cx={outcome.landing.x}
                  cy={outcome.landing.y}
                  r={R}
                  className={styles.settle}
                  pointerEvents="none"
                />
                {outcome.dropped.map((gone, index) => (
                  <Dropout
                    key={`drop-${gone.row}-${gone.col}`}
                    at={center(gone.row, gone.col, shotParity)}
                    color={gone.color}
                    index={index}
                  />
                ))}
                {outcome.popped.map((gone, index) => (
                  <Burst
                    key={`pop-${gone.row}-${gone.col}`}
                    at={center(gone.row, gone.col, shotParity)}
                    color={gone.color}
                    index={index}
                  />
                ))}
                {outcome.gained > 0 && (
                  <Gain at={outcome.landing} gained={outcome.gained} popped={outcome.popped.length} />
                )}
              </g>
            )}

            {flight && (
              <g data-testid="flying-bubble" className={styles.fx}>
                {/* Poświata w kolorze kuli jedzie razem z nią. */}
                <circle
                  cx={flying[0].point.x}
                  cy={flying[0].point.y}
                  r={R * 2.3}
                  fill={`url(#${uid}glow${glowIndex})`}
                />
                {flying.map(({ point, ghost }, i) =>
                  ghost ? (
                    <circle
                      key={i}
                      cx={point.x}
                      cy={point.y}
                      r={(R - 1) * (0.8 - i * 0.14)}
                      fill={flight.color}
                      className={styles.trail}
                    />
                  ) : (
                    <circle
                      key={i}
                      cx={point.x}
                      cy={point.y}
                      r={R - 1}
                      fill={flight.color}
                      className={styles.loaded}
                    />
                  ),
                )}
              </g>
            )}
          </g>

          <rect
            x={0}
            y={0}
            width={WIDTH}
            height={HEIGHT}
            fill={`url(#${uid}vignette)`}
            pointerEvents="none"
          />

          {(game.over || game.won) && (
            <g className={styles.over}>
              <rect x={0} y={0} width={WIDTH} height={HEIGHT} className={styles.dim} />
              <circle cx={WIDTH / 2} cy={HEIGHT / 2} r={HEIGHT * 0.42} fill={`url(#${uid}halo)`} />
              <text x={WIDTH / 2} y={HEIGHT / 2 - 8} textAnchor="middle" className={styles.overText}>
                {game.won ? 'Plansza czysta!' : 'Zaszedł za nisko'}
              </text>
              <text x={WIDTH / 2} y={HEIGHT / 2 + 16} textAnchor="middle" className={styles.overScore}>
                {game.score} punktów
              </text>
            </g>
          )}
        </svg>
      </div>

      <div className={shell.hud}>
        <span className={styles.legend}>
          {COLORS.map((color) => (
            <span key={color} className={styles.legendDot} style={{ background: color }} />
          ))}
        </span>
        <span className={shell.hudSpacer} />
        <span>Trzy takie same pękają, pęknięte ściąga to co pod nimi.</span>
      </div>
      <p className={shell.hint}>Przesuń palcem albo myszą, żeby celować; puść, żeby strzelić.</p>
    </div>
  );
}