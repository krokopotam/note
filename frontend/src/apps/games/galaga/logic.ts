/**
 * Galaga — przepisy gry, bez DOM-u.
 *
 * Sześćset na osiemset pikseli pionowej planszy arcade: szyk wrogów u góry,
 * nurkowanie po sinusoidzie, kapsuły po zgładzeniu, sklep między falami.
 * Wszystko na zewnątrz tego pliku (rysowanie, dźwięk, klawiatura) tylko pyta i
 * rysuje — partię da się rozegrać w teście, bez przeglądarki.
 *
 * Jedna rzecz, o którą najłatwiej w takim gatunku: wróg, który wyleci dołem,
 * MUSI wrócić. Wpada wtedy w fazę `powrót`, pojawia się u góry i spokojnie
 * dociera do swojego miejsca w szyku — inaczej fala wisi w nieskończoność.
 */

import { randomRng } from '../shared/random';
import type { Rng } from '../shared/random';

export const SZER = 600;
export const WYS = 800;

export type StanGry = 'tytuł' | 'gra' | 'sklep' | 'pauza' | 'koniec';
export type RodzajWroga = 'pszczoła' | 'motyl' | 'boss';
export type FazaWroga = 'szyk' | 'nurkowanie' | 'powrót';
export type RodzajKapsuly = 'kasa' | 'broń' | 'szybkość' | 'tarcza' | 'życie' | 'litera';

export type Zdarzenie =
  | 'strzał'
  | 'trafiony'
  | 'wybuch'
  | 'trafienie'
  | 'kapsuła'
  | 'bonus'
  | 'kup'
  | 'odmowa'
  | 'fala'
  | 'meteora'
  | 'odrodzenie'
  | 'koniec';

export const LITERY_BONUS = ['B', 'O', 'N', 'U', 'S'];

const POZYCJA_GRACZA = WYS - 86;
const PRĘDKOŚĆ_BASE = 340;
const PRĘDKOŚĆ_MAX = 620;
const OGNIA_BASE = 0.24;
const OSŁONA_MAX = 100;
const NIETYKALNOŚĆ = 2; // s po trafieniu, w tym miga
const ODPORNOŚĆ_PO_ODRODZENIU = 2.2;

/** Punktacja za rodzaj i za to, jak głęboko w szyku stał wróg (wyżej = cenniej). */
const PUNKTY: Record<RodzajWroga, number> = { pszczoła: 50, motyl: 80, boss: 150 };
const KASA: Record<RodzajWroga, number> = { pszczoła: 6, motyl: 10, boss: 45 };
/** Monety lecą do kieszeni od razu — kapsułę trzeba jeszcze złapać. */
const KASA_Z_ZABICIA: Record<RodzajWroga, number> = { pszczoła: 2, motyl: 3, boss: 8 };

export interface Gracz {
  x: number;
  y: number;
  prędkość: number;
  broń: number; // 0 laser, 2x, 3x wachlarz, 3 plasma
  ogniaCo: number;
  chłodzenie: number;
  życia: number;
  osłona: number; // 0..100
  nietykalny: number; // s
  działa: number; // boczne wieżyczki 0..2
  żywy: boolean;
  czekaj: number; // s do odrodzenia
}

export interface Wróg {
  id: number;
  rodzaj: RodzajWroga;
  hp: number;
  x: number;
  y: number;
  slotX: number;
  slotY: number;
  wiersz: number;
  faza: FazaWroga;
  t: number;
  startX: number;
  amplituda: number;
  częstość: number;
  prędkość: number;
  mignięcie: number;
}

export interface Pocisk {
  x: number;
  y: number;
  vx: number;
  vy: number;
  odWroga: boolean;
  plasma: boolean;
}

export interface Kapsuła {
  x: number;
  y: number;
  rodzaj: RodzajKapsuly;
  litera: string | null;
  kwota: number;
  t: number;
}

export interface Odłamek {
  x: number;
  y: number;
  vx: number;
  vy: number;
  życie: number;
  kolor: string;
  rozmiar: number;
}

export interface Pierścień {
  x: number;
  y: number;
  r: number;
  życie: number;
}

export interface Gwiazda {
  x: number;
  y: number;
  prędkość: number;
  kolor: string;
  rozmiar: number;
}

export interface Meteora {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  obrót: number;
  kręci: number;
}

export interface Wejście {
  lewo: boolean;
  prawo: boolean;
  strzał: boolean;
  /** palec: środek statku ma jechać do tej osi X (null — brak dotyku) */
  dotyk: number | null;
}

export const BRAK_WEJŚCIA: Wejście = { lewo: false, prawo: false, strzał: false, dotyk: null };

export interface PozycjaSklepu {
  nazwa: string;
  opis: string;
  cena: number;
  dostępne: boolean;
}

export interface Gra {
  stan: StanGry;
  czas: number;
  gracz: Gracz;
  wrogowie: Wróg[];
  pociski: Pocisk[];
  kapsuły: Kapsuła[];
  odłamki: Odłamek[];
  pierścienie: Pierścień[];
  gwiazdy: Gwiazda[];
  meteory: Meteora[];
  fala: number;
  baner: { tekst: string; czas: number } | null;
  wynik: number;
  kasa: number;
  litery: string[];
  sklep: { wybrany: number };
  zdarzenia: Zdarzenie[];
  nextNurk: number;
  meteoSypie: number;
  meteoMiędzy: number;
}

export interface Galaga {
  gra: Gra;
  krok(dt: number, wejście: Wejście): void;
  startPartii(): void;
  startFali(numer: number): void;
  katalog(): PozycjaSklepu[];
  kup(indeks: number): boolean;
  dalej(): void;
  pauza(on: boolean): void;
  wybierz(indeks: number): void;
}

const losowa = (rng: Rng, od: number, do_: number): number => od + rng() * (do_ - od);

const clamp = (v: number, od: number, do_: number): number => Math.max(od, Math.min(do_, v));

/** Trafienie w sensie AABB na środkach — tanio i przewidywalnie. */
function nachodzą(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
}

const Pudełko = {
  gracz: () => ({ w: 25, h: 18 }),
  wrog: (rodzaj: RodzajWroga) => ({
    w: rodzaj === 'boss' ? 32 : rodzaj === 'motyl' ? 27 : 20,
    h: rodzaj === 'boss' ? 30 : 20,
  }),
  kapsuła: () => ({ w: 24, h: 24 }),
  meteora: () => ({ w: 24, h: 20 }),
  pocisk: () => ({ w: 5, h: 12 }),
};

/** Ile wierszy i kolumn ma szyk na danej fali. */
export function składFali(fala: number): { wiersze: number; kolumny: number } {
  return { wiersze: Math.min(5, 3 + Math.floor((fala - 1) / 3)), kolumny: 8 };
}

/** Kto stoi w danym wierszu: wyżej twardsi, dochodzą z kolejnymi falami. */
export function rodzajWiersza(wiersz: number, fala: number): RodzajWroga {
  if (wiersz === 0) return fala >= 3 ? 'boss' : 'motyl';
  if (wiersz === 1) return fala >= 2 ? 'motyl' : 'pszczoła';
  return 'pszczoła';
}

export function czyFalaMeteorytowa(fala: number): boolean {
  return fala % 4 === 0;
}

function gwiazdy(rng: Rng): Gwiazda[] {
  const warstwy = [
    { pr: 18, kolor: '#3d4c68', rozmiar: 1 },
    { pr: 44, kolor: '#8fa6c8', rozmiar: 1 },
    { pr: 92, kolor: '#e7f0ff', rozmiar: 2 },
  ];
  const out: Gwiazda[] = [];
  for (const warstwa of warstwy) {
    for (let i = 0; i < 40; i += 1) {
      out.push({
        x: rng() * SZER,
        y: rng() * WYS,
        prędkość: warstwa.pr,
        kolor: warstwa.kolor,
        rozmiar: warstwa.rozmiar,
      });
    }
  }
  return out;
}

export function utwórzGra(opcje: { rng?: Rng } = {}): Galaga {
  const rng = opcje.rng ?? randomRng();
  let kolejneId = 1;

  const gra: Gra = {
    stan: 'tytuł',
    czas: 0,
    gracz: nowyGracz(),
    wrogowie: [],
    pociski: [],
    kapsuły: [],
    odłamki: [],
    pierścienie: [],
    gwiazdy: gwiazdy(rng),
    meteory: [],
    fala: 1,
    baner: null,
    wynik: 0,
    kasa: 0,
    litery: [],
    sklep: { wybrany: 0 },
    zdarzenia: [],
    nextNurk: 1.4,
    meteoSypie: 0,
    meteoMiędzy: 0,
  };

  function nowyGracz(): Gracz {
    return {
      x: SZER / 2,
      y: POZYCJA_GRACZA,
      prędkość: PRĘDKOŚĆ_BASE,
      broń: 0,
      ogniaCo: OGNIA_BASE,
      chłodzenie: 0,
      życia: 3,
      osłona: OSŁONA_MAX,
      nietykalny: 1,
      działa: 0,
      żywy: true,
      czekaj: 0,
    };
  }

  function wróg(rodzaj: RodzajWroga, slotX: number, slotY: number, wiersz: number): Wróg {
    return {
      id: kolejneId++,
      rodzaj,
      hp: rodzaj === 'boss' ? 3 : 1,
      x: slotX,
      y: slotY,
      slotX,
      slotY,
      wiersz,
      faza: 'szyk',
      t: 0,
      startX: slotX,
      amplituda: 0,
      częstość: 3,
      prędkość: 170,
      mignięcie: 0,
    };
  }

  function startFali(numer: number): void {
    gra.fala = numer;
    gra.pociski = [];
    gra.kapsuły = [];
    gra.meteory = [];
    gra.wrogowie = [];
    gra.meteoSypie = 0;
    gra.meteoMiędzy = 0;
    gra.nextNurk = Math.max(0.6, 1.6 - numer * 0.05);

    if (czyFalaMeteorytowa(numer)) {
      gra.baner = { tekst: 'METEORY!', czas: 1.8 };
      gra.meteoSypie = 11 + Math.min(9, numer * 0.5);
      return;
    }

    const { wiersze, kolumny } = składFali(numer);
    const margines = 78;
    const rozstawX = (SZER - margines * 2) / (kolumny - 1);
    const góra = 116 + Math.min(72, numer * 6);
    for (let w = 0; w < wiersze; w += 1) {
      for (let k = 0; k < kolumny; k += 1) {
        const rodzaj = rodzajWiersza(w, numer);
        gra.wrogowie.push(wróg(rodzaj, margines + k * rozstawX, góra + w * 54, w));
      }
    }
    gra.baner = { tekst: `FALA ${numer}`, czas: 1.6 };
  }

  function startPartii(): void {
    gra.gracz = nowyGracz();
    gra.wynik = 0;
    gra.kasa = 0;
    gra.litery = [];
    gra.odłamki = [];
    gra.pierścienie = [];
    gra.sklep = { wybrany: 0 };
    gra.stan = 'gra';
    startFali(1);
  }

  /* ---------------- sklep ---------------- */

  function katalog(): PozycjaSklepu[] {
    const g = gra.gracz;
    return [
      {
        nazwa: 'Ulepszenie broni',
        opis: g.broń >= 3 ? 'maksimum' : `poziom ${g.broń + 1} → ${g.broń + 2}`,
        cena: 120,
        dostępne: g.broń < 3,
      },
      { nazwa: 'Szybkostrzelność', opis: 'ognia co −15%', cena: 100, dostępne: g.ogniaCo > 0.09 },
      { nazwa: 'Dodatkowe życie', opis: `${g.życia} → ${g.życia + 1}`, cena: 200, dostępne: g.życia < 9 },
      {
        nazwa: 'Boczne działo',
        opis: `${g.działa} → ${Math.min(2, g.działa + 1)}`,
        cena: 160,
        dostępne: g.działa < 2,
      },
      {
        nazwa: 'Napełnij osłonę',
        opis: `${Math.round(g.osłona)} → 100`,
        cena: 80,
        dostępne: g.osłona < OSŁONA_MAX,
      },
    ];
  }

  function kup(indeks: number): boolean {
    const pozycje = katalog();
    const pozycja = pozycje[indeks];
    if (!pozycja || !pozycja.dostępne || gra.kasa < pozycja.cena) {
      gra.zdarzenia.push('odmowa');
      return false;
    }
    gra.kasa -= pozycja.cena;
    const g = gra.gracz;
    if (indeks === 0) g.broń = Math.min(3, g.broń + 1);
    else if (indeks === 1) g.ogniaCo = Math.max(0.075, g.ogniaCo * 0.85);
    else if (indeks === 2) g.życia += 1;
    else if (indeks === 3) g.działa += 1;
    else if (indeks === 4) g.osłona = OSŁONA_MAX;
    gra.zdarzenia.push('kup');
    return true;
  }

  function wybierz(indeks: number): void {
    gra.sklep.wybrany = clamp(indeks, 0, katalog().length - 1);
  }

  function dalej(): void {
    if (gra.stan !== 'sklep') return;
    gra.stan = 'gra';
    startFali(gra.fala);
  }

  function pauza(on: boolean): void {
    if (on && gra.stan === 'gra') gra.stan = 'pauza';
    else if (!on && gra.stan === 'pauza') gra.stan = 'gra';
  }

  /* ---------------- efekty ---------------- */

  function wybuch(x: number, y: number, kolor: string, siła = 1): void {
    const liczba = Math.round(8 + 8 * siła);
    for (let i = 0; i < liczba; i += 1) {
      const kąt = rng() * Math.PI * 2;
      const v = losowa(rng, 40, 240) * siła;
      gra.odłamki.push({
        x,
        y,
        vx: Math.cos(kąt) * v,
        vy: Math.sin(kąt) * v,
        życie: losowa(rng, 0.25, 0.6),
        kolor: i % 3 === 0 ? '#f4f8ff' : kolor,
        rozmiar: i % 4 === 0 ? 3 : 2,
      });
    }
    gra.pierścienie.push({ x, y, r: 6, życie: 0.3 });
  }

  function strzel(gracz: Gracz): void {
    const prędkość = gracz.broń === 3 ? 980 : 820;
    const plasma = gracz.broń === 3;
    const seria: Array<{ x: number; vx: number }> = [];
    if (gracz.broń === 1) {
      seria.push({ x: gracz.x - 9, vx: 0 });
      seria.push({ x: gracz.x + 9, vx: 0 });
    } else if (gracz.broń === 2) {
      seria.push({ x: gracz.x, vx: 0 });
      seria.push({ x: gracz.x - 11, vx: -170 });
      seria.push({ x: gracz.x + 11, vx: 170 });
    } else seria.push({ x: gracz.x, vx: 0 });

    for (const strzał of seria) {
      gra.pociski.push({ x: strzał.x, y: gracz.y - 16, vx: strzał.vx, vy: -prędkość, odWroga: false, plasma });
    }
    for (let d = 0; d < gracz.działa; d += 1) {
      const bok = d === 0 ? -1 : 1;
      gra.pociski.push({
        x: gracz.x + bok * 30,
        y: gracz.y - 6,
        vx: 0,
        vy: -prędkość,
        odWroga: false,
        plasma: false,
      });
    }
    gra.zdarzenia.push('strzał');
  }

  function pociskWroga(x: number, y: number): void {
    const celuj = clamp((gra.gracz.x - x) * 0.35, -110, 110);
    gra.pociski.push({ x, y, vx: celuj, vy: Math.min(430, 300 + gra.fala * 12), odWroga: true, plasma: false });
  }

  function upuść(x: number, y: number, rodzajWroga: RodzajWroga): void {
    const szansa = rodzajWroga === 'boss' ? 0.6 : rodzajWroga === 'motyl' ? 0.24 : 0.16;
    if (rng() > szansa) return;
    const los = rng();
    if (los < 0.44) {
      gra.kapsuły.push({
        x,
        y,
        rodzaj: 'kasa',
        litera: null,
        kwota: Math.round(KASA[rodzajWroga] * losowa(rng, 0.8, 1.8)),
        t: 0,
      });
      return;
    }
    if (los < 0.56) {
      gra.kapsuły.push({ x, y, rodzaj: 'broń', litera: 'W', kwota: 0, t: 0 });
      return;
    }
    if (los < 0.66) {
      gra.kapsuły.push({ x, y, rodzaj: 'szybkość', litera: 'S', kwota: 0, t: 0 });
      return;
    }
    if (los < 0.78) {
      gra.kapsuły.push({ x, y, rodzaj: 'tarcza', litera: 'H', kwota: 0, t: 0 });
      return;
    }
    if (los < 0.84) {
      gra.kapsuły.push({ x, y, rodzaj: 'życie', litera: '1UP', kwota: 0, t: 0 });
      return;
    }
    const brakujące = LITERY_BONUS.filter((litera) => !gra.litery.includes(litera));
    if (brakujące.length === 0) {
      gra.kapsuły.push({ x, y, rodzaj: 'kasa', litera: null, kwota: 30, t: 0 });
      return;
    }
    gra.kapsuły.push({
      x,
      y,
      rodzaj: 'litera',
      litera: brakujące[Math.floor(rng() * brakujące.length)],
      kwota: 0,
      t: 0,
    });
  }

  function podnieś(kapsuła: Kapsuła): void {
    const g = gra.gracz;
    gra.zdarzenia.push('kapsuła');
    if (kapsuła.rodzaj === 'kasa') gra.kasa += kapsuła.kwota;
    else if (kapsuła.rodzaj === 'broń') {
      if (g.broń < 3) g.broń += 1;
      else gra.wynik += 300;
    } else if (kapsuła.rodzaj === 'szybkość') {
      if (g.prędkość < PRĘDKOŚĆ_MAX) g.prędkość = Math.min(PRĘDKOŚĆ_MAX, g.prędkość + 45);
      else gra.kasa += 25;
    } else if (kapsuła.rodzaj === 'tarcza') g.osłona = OSŁONA_MAX;
    else if (kapsuła.rodzaj === 'życie') g.życia = Math.min(9, g.życia + 1);
    else if (kapsuła.rodzaj === 'litera' && kapsuła.litera) {
      if (!gra.litery.includes(kapsuła.litera)) gra.litery.push(kapsuła.litera);
      if (gra.litery.length === LITERY_BONUS.length) {
        gra.wynik += 5000 * gra.fala;
        gra.litery = [];
        gra.zdarzenia.push('bonus');
      }
    }
    gra.wynik += 25;
  }

  function trafionyGracz(): void {
    const g = gra.gracz;
    if (g.nietykalny > 0 || !g.żywy) return;
    g.osłona -= 34;
    g.nietykalny = NIETYKALNOŚĆ;
    gra.zdarzenia.push('trafienie');
    if (g.osłona > 0) return;

    g.życia -= 1;
    g.osłona = OSŁONA_MAX;
    g.żywy = false;
    g.czekaj = 1.1;
    wybuch(g.x, g.y, '#5ad1ff', 1.4);
    if (g.życia <= 0) {
      g.życia = 0;
      gra.stan = 'koniec';
      gra.zdarzenia.push('koniec');
      return;
    }
    gra.zdarzenia.push('odrodzenie');
  }

  function zabij(wroga: Wróg): void {
    gra.wynik += PUNKTY[wroga.rodzaj] * (1 + wroga.wiersz);
    gra.kasa += KASA_Z_ZABICIA[wroga.rodzaj];
    gra.zdarzenia.push('wybuch');
    wybuch(wroga.x, wroga.y, wroga.rodzaj === 'boss' ? '#56e39f' : '#ffd23f', wroga.rodzaj === 'boss' ? 1.3 : 1);
    upuść(wroga.x, wroga.y, wroga.rodzaj);
    gra.wrogowie = gra.wrogowie.filter((k) => k !== wroga);
  }

  /* ---------------- nurkowanie ---------------- */

  function wyślijSzyk(): void {
    const szyk = gra.wrogowie.filter((k) => k.faza === 'szyk');
    if (szyk.length === 0) return;
    const liczba = 1 + (gra.fala >= 3 ? 1 : 0) + (gra.fala >= 6 ? 1 : 0);
    // dolne wiersze lecą pierwsze — są najbliżej gracza
    szyk.sort((a, b) => b.slotY - a.slotY);
    for (let i = 0; i < Math.min(liczba, szyk.length); i += 1) {
      const wroga = szyk[i];
      wroga.faza = 'nurkowanie';
      wroga.t = 0;
      wroga.startX = wroga.x;
      wroga.amplituda = losowa(rng, 55, 135);
      wroga.częstość = losowa(rng, 2.2, 3.8);
      wroga.prędkość = Math.min(330, 150 + gra.fala * 8 + losowa(rng, 0, 30));
    }
  }

  function ruchNurkowania(wroga: Wróg, dt: number): void {
    wroga.t += dt;
    wroga.y += wroga.prędkość * dt;
    const tłumienie = 1 / (1 + wroga.t * 0.35);
    wroga.x = wroga.startX + Math.sin(wroga.t * wroga.częstość) * wroga.amplituda * tłumienie;
    if (gra.gracz.żywy) {
      wroga.x += clamp(gra.gracz.x - wroga.x, -90, 90) * 0.25 * dt;
    }
    wroga.x = clamp(wroga.x, 16, SZER - 16);

    if (rng() < dt * (0.4 + gra.fala * 0.04) && wroga.y < WYS - 260) pociskWroga(wroga.x, wroga.y + 14);

    if (wroga.y > WYS + 40) {
      // anty-blokada: wypada dołem, wchodzi górą i wraca na swoje miejsce
      wroga.faza = 'powrót';
      wroga.t = 0;
      wroga.y = -50 - rng() * 60;
      wroga.x = clamp(wroga.slotX, 24, SZER - 24);
    }
  }

  function ruchPowrotu(wroga: Wróg, dt: number): void {
    wroga.t += dt;
    const docelX = wroga.slotX + przesuwSzyku();
    const docelY = wroga.slotY;
    const v = 220 + gra.fala * 6;
    const dx = docelX - wroga.x;
    const dy = docelY - wroga.y;
    const d = Math.hypot(dx, dy);
    if (d < 5 || wroga.t > 6) {
      wroga.faza = 'szyk';
      wroga.t = 0;
      return;
    }
    wroga.x += (dx / d) * Math.min(v * dt, d);
    wroga.y += (dy / d) * Math.min(v * dt, d);
  }

  const przesuwSzyku = (): number => Math.sin(gra.czas * 0.9) * 22;

  /* ---------------- główny krok ---------------- */

  function ruchGwiazd(dt: number): void {
    for (const g of gra.gwiazdy) {
      g.y += g.prędkość * dt;
      if (g.y > WYS) {
        g.y = -2;
        g.x = rng() * SZER;
      }
    }
  }

  function ruchCząstek(dt: number): void {
    for (const o of gra.odłamki) {
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.vy += 220 * dt;
      o.życie -= dt;
    }
    gra.odłamki = gra.odłamki.filter((o) => o.życie > 0);
    for (const p of gra.pierścienie) {
      p.r += 130 * dt;
      p.życie -= dt;
    }
    gra.pierścienie = gra.pierścienie.filter((p) => p.życie > 0);
  }

  function ruchPocisków(dt: number): void {
    for (const p of gra.pociski) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    gra.pociski = gra.pociski.filter((p) => p.y > -30 && p.y < WYS + 30 && p.x > -30 && p.x < SZER + 30);
  }

  function kolizjePocisków(): void {
    for (const p of gra.pociski) {
      if (p.odWroga) {
        const g = gra.gracz;
        if (g.żywy && nachodzą({ x: p.x, y: p.y, ...Pudełko.pocisk() }, { x: g.x, y: g.y, ...Pudełko.gracz() })) {
          p.y = WYS + 999;
          trafionyGracz();
        }
        continue;
      }
      for (const wroga of gra.wrogowie) {
        if (wroga.faza === 'powrót') continue; // wraca na miejsce i nie przeszkadza
        if (!nachodzą({ x: p.x, y: p.y, ...Pudełko.pocisk() }, { x: wroga.x, y: wroga.y, ...Pudełko.wrog(wroga.rodzaj) })) {
          continue;
        }
        p.y = -999;
        wroga.hp -= 1;
        wroga.mignięcie = 0.12;
        gra.zdarzenia.push('trafiony');
        if (wroga.hp <= 0) zabij(wroga);
        break;
      }
      for (const m of gra.meteory) {
        if (!nachodzą({ x: p.x, y: p.y, ...Pudełko.pocisk() }, { x: m.x, y: m.y, ...Pudełko.meteora() })) continue;
        p.y = -999;
        m.hp -= 1;
        if (m.hp <= 0) {
          m.y = WYS + 9999;
          gra.wynik += 120;
          gra.kasa += 8;
          gra.zdarzenia.push('meteora');
          wybuch(m.x, m.y, '#ff8a3d', 1.1);
        }
        break;
      }
    }
    gra.meteory = gra.meteory.filter((m) => m.y < WYS + 9000);
    gra.pociski = gra.pociski.filter((p) => p.y > -900 && p.y < WYS + 900);
  }

  function kolizjeCiał(): void {
    const g = gra.gracz;
    if (!g.żywy) return;
    for (const wroga of gra.wrogowie) {
      if (wroga.faza === 'powrót') continue;
      if (nachodzą({ x: g.x, y: g.y, ...Pudełko.gracz() }, { x: wroga.x, y: wroga.y, ...Pudełko.wrog(wroga.rodzaj) })) {
        zabij(wroga);
        trafionyGracz();
        return;
      }
    }
    for (const m of gra.meteory) {
      if (nachodzą({ x: g.x, y: g.y, ...Pudełko.gracz() }, { x: m.x, y: m.y, ...Pudełko.meteora() })) {
        m.y = WYS + 9999;
        wybuch(m.x, m.y, '#ff8a3d', 1);
        trafionyGracz();
        return;
      }
    }
  }

  function ruchKapsuł(dt: number): void {
    const g = gra.gracz;
    for (const k of gra.kapsuły) {
      k.t += dt;
      k.y += 120 * dt;
      if (g.żywy && nachodzą({ x: k.x, y: k.y, ...Pudełko.kapsuła() }, { x: g.x, y: g.y, ...Pudełko.gracz() })) {
        k.y = WYS + 9999;
        podnieś(k);
      }
    }
    gra.kapsuły = gra.kapsuły.filter((k) => k.y < WYS + 40);
  }

  function sypMeteory(dt: number): void {
    if (gra.meteoSypie <= 0) return;
    gra.meteoSypie -= dt;
    gra.meteoMiędzy -= dt;
    if (gra.meteoMiędzy > 0) return;
    gra.meteoMiędzy = Math.max(0.14, 0.4 - gra.fala * 0.012);
    const zLewej = rng() < 0.5;
    gra.meteory.push({
      x: zLewej ? losowa(rng, -40, SZER * 0.5) : losowa(rng, SZER * 0.5, SZER + 40),
      y: -30,
      vx: (zLewej ? 1 : -1) * losowa(rng, 60, 150),
      vy: losowa(rng, 160, 260),
      hp: 2,
      obrót: rng() * Math.PI,
      kręci: losowa(rng, -3, 3),
    });
  }

  function koniecFali(): boolean {
    if (czyFalaMeteorytowa(gra.fala)) return gra.meteoSypie <= 0 && gra.meteory.length === 0;
    return gra.wrogowie.length === 0;
  }

  function następnaFala(): void {
    gra.fala += 1;
    // Czysty plansza zawsze coś płaci, inaczej sklep świeci pustkami.
    gra.kasa += 20 + gra.fala * 5;
    if ((gra.fala - 1) % 3 === 0) {
      gra.stan = 'sklep';
      gra.sklep.wybrany = 0;
      gra.zdarzenia.push('fala');
      return;
    }
    startFali(gra.fala);
    gra.zdarzenia.push('fala');
  }

  function krokGracza(dt: number, wejście: Wejście): void {
    const g = gra.gracz;
    if (!g.żywy) {
      g.czekaj -= dt;
      if (g.czekaj <= 0) {
        g.żywy = true;
        g.x = SZER / 2;
        g.nietykalny = ODPORNOŚĆ_PO_ODRODZENIU;
      }
      return;
    }

    if (g.nietykalny > 0) g.nietykalny -= dt;

    if (wejście.dotyk !== null) {
      const docelowe = clamp(wejście.dotyk, 22, SZER - 22);
      const krok = g.prędkość * 1.7 * dt;
      g.x += clamp(docelowe - g.x, -krok, krok);
    } else {
      const kierunek = (wejście.prawo ? 1 : 0) - (wejście.lewo ? 1 : 0);
      g.x += kierunek * g.prędkość * dt;
    }
    g.x = clamp(g.x, 22, SZER - 22);

    g.chłodzenie -= dt;
    if (wejście.strzał && g.chłodzenie <= 0) {
      strzel(g);
      g.chłodzenie = g.broń === 3 ? g.ogniaCo * 0.6 : g.ogniaCo;
    }
  }

  /** Kołysanie całego szyku — ten sam ruch na ekranie tytułowym i w grze. */
  function kołyszSzyk(): void {
    const przesuw = przesuwSzyku();
    for (const wroga of gra.wrogowie) {
      if (wroga.faza === 'szyk') {
        wroga.x = wroga.slotX + przesuw;
        wroga.y = wroga.slotY;
      }
    }
  }

  function krok(dt: number, wejście: Wejście): void {
    const h = clamp(dt, 0, 0.05);
    if (gra.stan === 'pauza') return; // pauza mrozi wszystko, także zegar
    gra.czas += h;
    ruchGwiazd(h);
    ruchCząstek(h);

    if (gra.baner) {
      gra.baner.czas -= h;
      if (gra.baner.czas <= 0) gra.baner = null;
    }

    // Ekran tytułowy to pokaz: szyk oddycha, nikt nie strzela.
    if (gra.stan === 'tytuł') {
      kołyszSzyk();
      return;
    }
    if (gra.stan !== 'gra') return; // sklep i koniec partii są statyczne

    krokGracza(h, gra.gracz.żywy ? wejście : BRAK_WEJŚCIA);

    for (const wroga of gra.wrogowie) {
      if (wroga.mignięcie > 0) wroga.mignięcie -= h;
      if (wroga.faza === 'nurkowanie') ruchNurkowania(wroga, h);
      else if (wroga.faza === 'powrót') ruchPowrotu(wroga, h);
    }
    kołyszSzyk();

    if (!czyFalaMeteorytowa(gra.fala)) {
      gra.nextNurk -= h;
      if (gra.nextNurk <= 0) {
        wyślijSzyk();
        gra.nextNurk = Math.max(0.5, 2 - gra.fala * 0.1) * losowa(rng, 0.6, 1.4);
      }
    } else {
      sypMeteory(h);
      for (const m of gra.meteory) {
        m.x += m.vx * h;
        m.y += m.vy * h;
        m.obrót += m.kręci * h;
      }
      gra.meteory = gra.meteory.filter((m) => m.y < WYS + 60 && m.x > -80 && m.x < SZER + 80);
    }

    ruchPocisków(h);
    kolizjePocisków();
    kolizjeCiał();
    ruchKapsuł(h);

    if (gra.stan === 'gra' && gra.gracz.żywy && koniecFali()) następnaFala();
  }

  startFali(1);
  gra.stan = 'tytuł';

  return { gra, krok, startPartii, startFali, katalog, kup, dalej, pauza, wybierz };
}
