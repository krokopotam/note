/**
 * Hexagon Bounce — sam rdzeń fizyki, bez DOM-u.
 *
 * Dwadzieścia numerowanych kół w obracającym się sześciokącie. Ściany są
 * traktowane jako półprzestrzenie wypukłego wielokąta, więc koło nie może
 * przeszyć naczynia nawet przy `ostre`: co podkrok jest rzutowane z powrotem do
 * części wspólnej półprzestrzeni, a jego prędkość jest dopasowywana do
 * prędkości ściany pod kołem.
 *
 * Kolejność na jeden podkrok (240 Hz): całkowanie -> trzy przejścia solwera
 * (impulsy koło–koło i koło–ściana, najpierw dwa z impulsami, ostatnie samo
 * rzutuje) -> `rozluznij`, które dociera resztki nakładek i zawsze ma ostatnie
 * zdanie co do trzymania w środku.
 */

import { randomRng, shuffled } from '../shared/random';
import type { Rng } from '../shared/random';

export const BOKI = 6;
export const PODKROK = 1 / 240;
export const TOLERANCJA = 0.05; // px — kontakt, którego nie trzeba już naprawiać

const PRZJESCIA_SOLVERA = 3;
const ROZLUZ_NAJWIECEJ = 40; // przejścia dociskające nakładki
const SZTYWNOSC = 0.8; // korekta położenia przy impulsie
const MAX_OBROT = 120; // rad/s

export interface Punkt {
  x: number;
  y: number;
}

export interface Kolo extends Punkt {
  id: number;
  vx: number;
  vy: number;
  r: number;
  m: number;
  I: number;
  kat: number;
  obrot: number;
  barwa: number;
}

export interface Naczynie extends Punkt {
  R: number;
  kat: number;
  omega: number;
}

export interface Plaszczyzna {
  nx: number;
  ny: number;
  px: number;
  py: number;
}

export interface Stan {
  kole: Kolo[];
  naczynie: Naczynie;
  grawitacja: number; // px/s², na dół
  sprezystosc: number;
  tarcie: number; // µ
  opor: number; // opór powietrza, 1/s
  oporObrotu: number; // 1/s
  liczba: number;
  pauza: boolean;
  slady: boolean;
  wektory: boolean;
  skalaCzasu: number;
}

export interface Audyt {
  /** najgorsze wniknięcie w ścianę, px */
  sciana: number;
  /** największa nakładka dwóch kół, px */
  styk: number;
  nan: boolean;
}

export interface Symulacja {
  stan: Stan;
  wierzcholki(): Punkt[];
  plaszczyzny(): Plaszczyzna[];
  odNowa(): void;
  /** przesuwia i skaluje scenę razem z naczyniem — okno note zmienia rozmiar */
  dopasuj(x: number, y: number, R: number): void;
  rozeslij(sila: number): void;
  /** zamieszanie: dokłada prędkość kołom blisko wskazanego punktu */
  mieszaj(punkt: Punkt, dx: number, dy: number, promien: number): void;
  krok(h: number): void;
  audyt(): Audyt;
  energia(): number;
}

export function utwórzSymulacja(opcje: { rng?: Rng; liczba?: number } = {}): Symulacja {
  const rng = opcje.rng ?? randomRng();
  const stan: Stan = {
    kole: [],
    naczynie: { x: 0, y: 0, R: 0, kat: 0, omega: 0.7 },
    grawitacja: 1400,
    sprezystosc: 0.78,
    tarcie: 0.35,
    opor: 0.06,
    oporObrotu: 0.25,
    liczba: opcje.liczba ?? 20,
    pauza: false,
    slady: false,
    wektory: false,
    skalaCzasu: 1,
  };

  const n = stan.naczynie;

  const najwyzej = (): number => 6 * (n.R || 300);

  function wierzcholki(): Punkt[] {
    const out: Punkt[] = [];
    for (let i = 0; i < BOKI; i += 1) {
      const a = n.kat + (i * Math.PI * 2) / BOKI;
      out.push({ x: n.x + n.R * Math.cos(a), y: n.y + n.R * Math.sin(a) });
    }
    return out;
  }

  /** wewnętrzne normalsne półprzestrzeni, po jednej na bok */
  function plaszczyzny(): Plaszczyzna[] {
    const w = wierzcholki();
    const out: Plaszczyzna[] = [];
    for (let i = 0; i < BOKI; i += 1) {
      const a = w[i];
      const b = w[(i + 1) % BOKI];
      let nx = -(b.y - a.y);
      let ny = b.x - a.x;
      const dl = Math.hypot(nx, ny) || 1;
      nx /= dl;
      ny /= dl;
      if (nx * (n.x - a.x) + ny * (n.y - a.y) < 0) {
        nx = -nx;
        ny = -ny;
      }
      out.push({ nx, ny, px: a.x, py: a.y });
    }
    return out;
  }

  /** prędkość punktu ściany pod kołem — czysty obrót wokół środka */
  function predkoscSciany(x: number, y: number): Punkt {
    return { x: -n.omega * (y - n.y), y: n.omega * (x - n.x) };
  }

  function wSrodku(x: number, y: number, margines: number, pl: Plaszczyzna[]): boolean {
    return pl.every((p) => (x - p.px) * p.nx + (y - p.py) * p.ny >= margines);
  }

  /** punkty siatki, które mieszczą się w naczynie — start bez wkładek w siebie */
  function siatka(r: number, potrzeba: number): Array<[number, number]> {
    const pl = plaszczyzny();
    const krok = r * 2.3;
    const punkty: Array<[number, number]> = [];
    const zasieg = Math.ceil(n.R / krok) + 1;
    for (let gy = -zasieg; gy <= zasieg; gy += 1) {
      for (let gx = -zasieg; gx <= zasieg; gx += 1) {
        const x = n.x + gx * krok + ((gy & 1) === 1 ? krok * 0.5 : 0);
        const y = n.y + gy * krok * 0.87;
        if (wSrodku(x, y, r + 3, pl)) punkty.push([x, y]);
      }
    }
    // losowa kolejność, żeby start nie był równym rzędem
    return shuffled(punkty, rng).slice(0, potrzeba);
  }

  function rzutujKolo(b: Kolo, pl: Plaszczyzna[]): void {
    for (let przejscie = 0; przejscie < 6; przejscie += 1) {
      let ruszyl = false;
      for (const p of pl) {
        const glebia = b.r - ((b.x - p.px) * p.nx + (b.y - p.py) * p.ny);
        if (glebia > 0) {
          b.x += p.nx * glebia;
          b.y += p.ny * glebia;
          ruszyl = true;
        }
      }
      if (!ruszyl) return;
    }
  }

  function rzutujWszystkie(): void {
    const pl = plaszczyzny();
    for (const b of stan.kole) rzutujKolo(b, pl);
  }

  function odNowa(): void {
    if (n.R <= 0) return;
    let punkty: Array<[number, number]> | null = null;
    let r = 0;
    for (let proba = 0; proba < 16; proba += 1) {
      const kandydat = n.R * 0.112 * Math.pow(0.93, proba);
      const propozycja = siatka(kandydat, stan.liczba);
      if (propozycja.length >= stan.liczba) {
        punkty = propozycja;
        r = kandydat;
        break;
      }
    }
    if (!punkty) {
      r = n.R * 0.035;
      punkty = siatka(r, stan.liczba);
    }

    stan.kole = [];
    for (let i = 0; i < stan.liczba; i += 1) {
      const pkt = punkty[i] ?? [n.x, n.y];
      stan.kole.push({
        id: i + 1,
        x: pkt[0],
        y: pkt[1],
        vx: (rng() - 0.5) * 320,
        vy: (rng() - 0.5) * 320,
        r,
        m: r * r,
        I: 0.5 * r * r * r * r,
        kat: rng() * Math.PI * 2,
        obrot: (rng() - 0.5) * 4,
        barwa: ((i * 360) / stan.liczba + 14) % 360,
      });
    }
    for (let i = 0; i < 40; i += 1) rzutujWszystkie();
  }

  function dopasuj(x: number, y: number, R: number): void {
    if (n.R > 0 && R > 0) {
      const k = R / n.R;
      for (const b of stan.kole) {
        b.x = x + (b.x - n.x) * k;
        b.y = y + (b.y - n.y) * k;
        b.vx *= k;
        b.vy *= k;
        b.r *= k;
        b.m = b.r * b.r;
        b.I = 0.5 * b.r * b.r * b.r * b.r;
        b.obrot /= k;
      }
    }
    n.x = x;
    n.y = y;
    n.R = R;
    if (stan.kole.length > 0) rzutujWszystkie();
  }

  /** Gauss-Seidel na samych położeniach: zdejmuje nakładki, ściana ma głos ostatni */
  function rozluznij(): void {
    const kole = stan.kole;
    const pl = plaszczyzny();
    for (let przejscie = 0; przejscie < ROZLUZ_NAJWIECEJ; przejscie += 1) {
      let najgorsza = 0;
      for (let i = 0; i < kole.length; i += 1) {
        const a = kole[i];
        for (let j = i + 1; j < kole.length; j += 1) {
          const b = kole[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const rr = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-9) {
            d = 1e-9;
            dx = rr * 1e-9;
            dy = 0;
          }
          const glebia = rr - d;
          if (glebia > najgorsza) najgorsza = glebia;
          const nx = dx / d;
          const ny = dy / d;
          const waga = a.m + b.m;
          a.x -= nx * glebia * (b.m / waga);
          a.y -= ny * glebia * (b.m / waga);
          b.x += nx * glebia * (a.m / waga);
          b.y += ny * glebia * (a.m / waga);
        }
      }
      for (const b of kole) rzutujKolo(b, pl);
      if (najgorsza < 0.02) return;
    }
  }

  function pary(h: number, zImpulsami: boolean): void {
    const kole = stan.kole;
    const e = stan.sprezystosc;
    const µ = stan.tarcie;
    const narzut = Math.abs(stan.grawitacja) * h;
    const progSpoczynku = 4 * narzut + 25;

    for (let i = 0; i < kole.length; i += 1) {
      const a = kole[i];
      for (let j = i + 1; j < kole.length; j += 1) {
        const b = kole[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const rr = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;

        const d = Math.sqrt(d2);
        let nx: number;
        let ny: number;
        if (d < 1e-9) {
          nx = 1;
          ny = 0;
        } else {
          nx = dx / d;
          ny = dy / d;
        }

        // ---- korekta położenia, ważona masą ----
        const glebia = rr - d;
        const waga = a.m + b.m;
        const k = glebia * SZTYWNOSC;
        a.x -= nx * k * (b.m / waga);
        a.y -= ny * k * (b.m / waga);
        b.x += nx * k * (a.m / waga);
        b.y += ny * k * (a.m / waga);

        if (!zImpulsami) continue;

        // ---- impuls normalny ----
        const rax = nx * a.r;
        const ray = ny * a.r;
        const rbx = -nx * b.r;
        const rby = -ny * b.r;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        let Jn = 0;
        if (vn < 0) {
          const eU = -vn > progSpoczynku ? e : 0;
          Jn = (-(1 + eU) * vn) / (1 / a.m + 1 / b.m);
          a.vx -= (Jn * nx) / a.m;
          a.vy -= (Jn * ny) / a.m;
          b.vx += (Jn * nx) / b.m;
          b.vy += (Jn * ny) / b.m;
        }

        // ---- impuls styczny (Coulomb) -> obrot ----
        const scax = a.vx - a.obrot * ray;
        const scay = a.vy + a.obrot * rax;
        const scbx = b.vx - b.obrot * rby;
        const scby = b.vy + b.obrot * rbx;
        let tx = scbx - scax;
        let ty = scby - scay;
        const tnn = tx * nx + ty * ny;
        tx -= tnn * nx;
        ty -= tnn * ny;
        const ts = Math.hypot(tx, ty);
        if (ts <= 1e-6) continue;
        tx /= ts;
        ty /= ts;
        const ca = rax * ty - ray * tx;
        const cb = rbx * ty - rby * tx;
        const mianownik = 1 / a.m + 1 / b.m + (ca * ca) / a.I + (cb * cb) / b.I;
        let jt = -ts / mianownik;
        const mRedukowana = (a.m * b.m) / waga;
        const maxJt = µ * (Math.abs(Jn) + Math.abs(tnn) * mRedukowana + mRedukowana * (narzut + 60 * h));
        if (jt > maxJt) jt = maxJt;
        else if (jt < -maxJt) jt = -maxJt;
        a.vx -= (jt * tx) / a.m;
        a.vy -= (jt * ty) / a.m;
        b.vx += (jt * tx) / b.m;
        b.vy += (jt * ty) / b.m;
        a.obrot -= (jt * ca) / a.I;
        b.obrot += (jt * cb) / b.I;
      }
    }
  }

  function sciany(h: number, zImpulsami: boolean): void {
    const µ = stan.tarcie;
    const e = stan.sprezystosc;
    const pl = plaszczyzny();
    const narzut = Math.abs(stan.grawitacja) * h;
    const progSpoczynku = 4 * narzut + 25;
    const przesuw = Math.abs(n.omega) * n.R * h; // ile ściana przejedzie w podkroku

    for (const b of stan.kole) {
      // ---- rzutowanie do środka ----
      for (let przejscie = 0; przejscie < 6; przejscie += 1) {
        let ruszyl = false;
        for (const p of pl) {
          const glebia = b.r - ((b.x - p.px) * p.nx + (b.y - p.py) * p.ny);
          if (glebia > 0) {
            b.x += p.nx * glebia;
            b.y += p.ny * glebia;
            ruszyl = true;
          }
        }
        if (!ruszyl) break;
      }

      // ---- odpowiedź prędkości na ruchome ściany ----
      for (const p of pl) {
        const dystans = (b.x - p.px) * p.nx + (b.y - p.py) * p.ny;
        if (dystans > b.r + przesuw + TOLERANCJA) continue;

        const wv = predkoscSciany(b.x - p.nx * b.r, b.y - p.ny * b.r);
        const vn = (b.vx - wv.x) * p.nx + (b.vy - wv.y) * p.ny;
        let Jn = 0;
        if (vn < 0) {
          const eU = zImpulsami && -vn > progSpoczynku ? e : 0;
          Jn = -(1 + eU) * vn * b.m;
          b.vx += (Jn * p.nx) / b.m;
          b.vy += (Jn * p.ny) / b.m;
        }
        if (!zImpulsami) continue;

        const rcx = -p.nx * b.r;
        const rcy = -p.ny * b.r;
        const sx = b.vx - b.obrot * rcy;
        const sy = b.vy + b.obrot * rcx;
        let rx = sx - wv.x;
        let ry = sy - wv.y;
        const rn = rx * p.nx + ry * p.ny;
        rx -= rn * p.nx;
        ry -= rn * p.ny;
        const ts = Math.hypot(rx, ry);
        if (ts <= 1e-6) continue;
        const tx = rx / ts;
        const ty = ry / ts;
        const cr = rcx * ty - rcy * tx;
        const mianownik = 1 / b.m + (cr * cr) / b.I;
        let jt = -ts / mianownik;
        const maxJt = µ * (Math.abs(Jn) + b.m * (narzut + 60 * h));
        if (jt > maxJt) jt = maxJt;
        else if (jt < -maxJt) jt = -maxJt;
        b.vx += (jt * tx) / b.m;
        b.vy += (jt * ty) / b.m;
        b.obrot += (jt * cr) / b.I;
      }
    }
  }

  function krok(h: number): void {
    const kole = stan.kole;
    n.kat = (n.kat + n.omega * h) % (Math.PI * 2);

    const opor = Math.max(0, 1 - stan.opor * h);
    const oporObrotu = Math.max(0, 1 - stan.oporObrotu * h);
    const limit = najwyzej();

    for (const b of kole) {
      b.vy += stan.grawitacja * h;
      b.vx *= opor;
      b.vy *= opor;
      b.obrot *= oporObrotu;
      const predkosc = Math.hypot(b.vx, b.vy);
      if (predkosc > limit) {
        const k = limit / predkosc;
        b.vx *= k;
        b.vy *= k;
      }
      if (b.obrot > MAX_OBROT) b.obrot = MAX_OBROT;
      else if (b.obrot < -MAX_OBROT) b.obrot = -MAX_OBROT;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.kat = (b.kat + b.obrot * h) % (Math.PI * 2);
    }

    for (let it = 0; it < PRZJESCIA_SOLVERA; it += 1) {
      const impulsy = it < 2; // impulsy na początku, rzutowanie po nich
      pary(h, impulsy);
      sciany(h, impulsy);
    }
    rozluznij();

    const czaPa = najwyzej(); // impulsy nie mogą rozpędzić koła w nieskończoność
    for (const b of kole) {
      const v2 = Math.hypot(b.vx, b.vy);
      if (v2 > czaPa) {
        const k = czaPa / v2;
        b.vx *= k;
        b.vy *= k;
      }
    }
  }

  function rozeslij(sila: number): void {
    for (const b of stan.kole) {
      b.vx += (rng() - 0.5) * sila;
      b.vy += (rng() - 0.5) * sila;
      b.obrot = (rng() - 0.5) * 30;
    }
  }

  function mieszaj(punkt: Punkt, dx: number, dy: number, promien: number): void {
    for (const b of stan.kole) {
      const d = Math.hypot(b.x - punkt.x, b.y - punkt.y);
      if (d >= promien) continue;
      const oslabienie = 1 - d / promien;
      b.vx += dx * 14 * oslabienie;
      b.vy += dy * 14 * oslabienie;
      b.obrot += dx * 0.02 * oslabienie;
    }
  }

  function audyt(): Audyt {
    const pl = plaszczyzny();
    let sciana = 0;
    let styk = 0;
    let nan = false;
    for (const b of stan.kole) {
      if (!isFinite(b.x) || !isFinite(b.y)) nan = true;
      for (const p of pl) {
        sciana = Math.max(sciana, b.r - ((b.x - p.px) * p.nx + (b.y - p.py) * p.ny));
      }
    }
    for (let i = 0; i < stan.kole.length; i += 1) {
      for (let j = i + 1; j < stan.kole.length; j += 1) {
        const a = stan.kole[i];
        const c = stan.kole[j];
        styk = Math.max(styk, a.r + c.r - Math.hypot(c.x - a.x, c.y - a.y));
      }
    }
    return { sciana, styk, nan };
  }

  function energia(): number {
    let suma = 0;
    for (const b of stan.kole) {
      suma += 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.I * b.obrot * b.obrot;
    }
    return suma;
  }

  return { stan, wierzcholki, plaszczyzny, odNowa, dopasuj, rozeslij, mieszaj, krok, audyt, energia };
}
