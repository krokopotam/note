/**
 * Pianka Galagi: macierze pikseli zamiast plików graficznych.
 *
 * Każdy sprite to wiersze znaków, gdzie kropka to dziura, a litera to kolor z
 * `PALETA`. `draw.ts` praży z tego obrazki na płótnach poza ekranem, więc w
 * pętli rysowania zostaje już tylko `drawImage`. Test pilnuje, że wiersze tego
 * samego sprite'a mają tyle samo znaków — inaczej macierz rysuje krzywo.
 */

export const PALETA: Record<string, string> = {
  w: '#f4f8ff',
  y: '#ffd23f',
  o: '#ff8a3d',
  r: '#ff4d4d',
  g: '#56e39f',
  c: '#5ad1ff',
  b: '#4c74ff',
  p: '#ff5ad1',
  k: '#2c3a55',
  d: '#111a2b',
};

export interface Sprite {
  /** wiersze znaków; kropka = przeźroczysty */
  klatki: string[][];
  /** ile pikseli płótna na jedną kratkę macierzy */
  skala: number;
  /** pudełko trafienia w pikselach płótna */
  trafienie: { w: number; h: number };
}

export const SPRITEY: Record<string, Sprite> = {
  statek: {
    skala: 3,
    trafienie: { w: 25, h: 18 },
    klatki: [
      [
        '.....w.....',
        '.....w.....',
        '....ccc....',
        '...ccccc...',
        'w..ccccc..w',
        'ww.cycyc.ww',
        'wwwcccccwww',
        '.w..c.c..w.',
      ],
    ],
  },

  pszczoła: {
    skala: 3,
    trafienie: { w: 20, h: 20 },
    klatki: [
      [
        '.b....b.',
        'bb.yy.bb',
        '.byyyyb.',
        'bbyyyybb',
        '.yy..yy.',
        'y.rrrr.y',
        '..rrrr..',
        '..y..y..',
      ],
      [
        '..b..b..',
        '..b..b..',
        '.byyyyb.',
        'bbyyyybb',
        '.yy..yy.',
        'y.rrrr.y',
        '..rrrr..',
        '.y....y.',
      ],
    ],
  },

  motyl: {
    skala: 3,
    trafienie: { w: 27, h: 20 },
    klatki: [
      [
        '..p.....p..',
        '.ppp...ppp.',
        '.ppp.p.ppp.',
        '..ppwwwpp..',
        '....www....',
        '....w.w....',
        '..p.....p..',
        '.p.......p.',
      ],
      [
        '..p.....p..',
        '.ppp...ppp.',
        '..pp.p.pp..',
        '..ppwwwpp..',
        '....www....',
        '...wwwww...',
        '..pp...pp..',
        '.p.......p.',
      ],
    ],
  },

  boss: {
    skala: 3,
    trafienie: { w: 32, h: 30 },
    klatki: [
      [
        '...gg..gg...',
        '...g....g...',
        '..rrrrrrrr..',
        '.rrrrggrrrr.',
        'rrrrrggrrrrr',
        'rrggggggggrr',
        'r.gggggggg.r',
        '..gg.ww.gg..',
        '...gggggg...',
        '..gg.gg.gg..',
        '.gg..gg..gg.',
        '.g...gg...g.',
      ],
    ],
  },

  meteora: {
    skala: 3,
    trafienie: { w: 24, h: 20 },
    klatki: [
      [
        '...ooo....',
        '..ooooo...',
        '.ooooooo..',
        'ooooooooo.',
        'ooooodoooo',
        '.oooooooo.',
        '..oooooo..',
        '...oooo...',
      ],
    ],
  },

  kapsuła: {
    skala: 3,
    trafienie: { w: 24, h: 24 },
    klatki: [
      [
        '.kkkkkk.',
        'kwwwwwwk',
        'kw....wk',
        'kw....wk',
        'kw....wk',
        'kw....wk',
        'kwwwwwwk',
        '.kkkkkk.',
      ],
    ],
  },

  działo: {
    skala: 3,
    trafienie: { w: 12, h: 15 },
    klatki: [
      [
        '..c..',
        '.ccc.',
        'ccccc',
        'cwcwc',
        'ccccc',
        '.d.d.',
      ],
    ],
  },
};

/** Rozmiar sprite'a w pikselach płótna (szerokość, wysokość pierwszej klatki). */
export function rozmiar(nazwa: string, klatka = 0): { w: number; h: number } {
  const sprite = SPRITEY[nazwa];
  const klatki = sprite.klatki;
  const macierz = klatki[Math.min(klatka, klatki.length - 1)];
  return { w: macierz[0].length * sprite.skala, h: macierz.length * sprite.skala };
}

/** Znaki użyte w macierzach — test sprawdza, że każdy jest w palecie. */
export function znaki(): string[] {
  const out = new Set<string>();
  for (const sprite of Object.values(SPRITEY)) {
    for (const klatka of sprite.klatki) {
      for (const wiersz of klatka) {
        for (const znak of wiersz) if (znak !== '.') out.add(znak);
      }
    }
  }
  return [...out].sort();
}
