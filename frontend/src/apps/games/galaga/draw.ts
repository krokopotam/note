/**
 * Rysowanie Galagi.
 *
 * Macierze pikseli z `sprites.ts` praży się raz do płócien poza ekranem, więc w
 * pętli zostaje samo `drawImage`. Płótno ma 600 × 800 i skaluje się wyłącznie
 * przez CSS z `image-rendering: pixelated` — żadnego liczenia skali w kodzie.
 */

import { PALETA, SPRITEY } from './sprites';
import { SZER, WYS } from './logic';
import type { Gra, RodzajWroga } from './logic';

const KLATKA_OKWNO = 0.16; // co tyle sekund machamy skrzydłami

const cache = new Map<string, HTMLCanvasElement>();

/** Która klatka animacji leci w tej chwili. */
export function klatkaAnimacji(czas: number, liczbaKlatek: number): number {
  if (liczbaKlatek <= 1) return 0;
  return Math.floor(czas / KLATKA_OKWNO) % liczbaKlatek;
}

function narysujMacierz(macierz: string[], skala: number, nadruk: string | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = macierz[0].length * skala;
  canvas.height = macierz.length * skala;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  for (let y = 0; y < macierz.length; y += 1) {
    for (let x = 0; x < macierz[y].length; x += 1) {
      const znak = macierz[y][x];
      if (znak === '.') continue;
      ctx.fillStyle = nadruk ?? PALETA[znak] ?? '#ffffff';
      ctx.fillRect(x * skala, y * skala, skala, skala);
    }
  }
  return canvas;
}

function sprite(nazwa: string, klatka = 0, nadruk: string | null = null): HTMLCanvasElement {
  const definicja = SPRITEY[nazwa];
  const klucz = `${nazwa}:${klatka}:${nadruk ?? 'barwa'}`;
  const gotowy = cache.get(klucz);
  if (gotowy) return gotowy;
  const klatki = definicja.klatki;
  const narysowany = narysujMacierz(klatki[Math.min(klatka, klatki.length - 1)], definicja.skala, nadruk);
  cache.set(klucz, narysowany);
  return narysowany;
}

/** Twarz biała na trafienie — ten sam kształt, tylko w jednym kolorze. */
function błysk(nazwa: string, klatka = 0): HTMLCanvasElement {
  return sprite(nazwa, klatka, '#ffffff');
}

export function wyczyśćCache(): void {
  cache.clear();
}

const SPRITE_WROGA: Record<RodzajWroga, string> = {
  pszczoła: 'pszczoła',
  motyl: 'motyl',
  boss: 'boss',
};

const KOLOR_KAPSULY: Record<string, string> = {
  kasa: '#56e39f',
  broń: '#ffd23f',
  szybkość: '#5ad1ff',
  tarcza: '#56e39f',
  życie: '#ff5ad1',
  litera: '#f4f8ff',
};

export function rysuj(ctx: CanvasRenderingContext2D, gra: Gra): void {
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#05070d';
  ctx.fillRect(0, 0, SZER, WYS);

  for (const g of gra.gwiazdy) {
    ctx.fillStyle = g.kolor;
    ctx.fillRect(Math.round(g.x), Math.round(g.y), g.rozmiar, g.rozmiar);
  }

  for (const p of gra.pierścienie) {
    ctx.strokeStyle = `rgba(255,232,180,${Math.max(0, p.życie / 0.3).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const klatka = klatkaAnimacji(gra.czas, 2);

  for (const k of gra.kapsuły) {
    const obraz = sprite('kapsuła');
    ctx.drawImage(obraz, Math.round(k.x - obraz.width / 2), Math.round(k.y - obraz.height / 2));
    const litera = k.rodzaj === 'kasa' ? '$' : (k.litera ?? '?');
    ctx.fillStyle = KOLOR_KAPSULY[k.rodzaj] ?? '#ffffff';
    ctx.font = k.rodzaj === 'życie' ? 'bold 10px ui-monospace, monospace' : 'bold 15px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(litera, Math.round(k.x), Math.round(k.y + 1));
  }

  for (const w of gra.wrogowie) {
    const nazwa = SPRITE_WROGA[w.rodzaj];
    const obraz = sprite(nazwa, w.rodzaj === 'boss' ? 0 : klatka);
    const x = Math.round(w.x - obraz.width / 2);
    const y = Math.round(w.y - obraz.height / 2);
    if (w.faza === 'powrót') ctx.globalAlpha = 0.55;
    ctx.drawImage(obraz, x, y);
    if (w.mignięcie > 0) ctx.drawImage(błysk(nazwa, w.rodzaj === 'boss' ? 0 : klatka), x, y);
    ctx.globalAlpha = 1;
  }

  for (const m of gra.meteory) {
    const obraz = sprite('meteora');
    ctx.save();
    ctx.translate(Math.round(m.x), Math.round(m.y));
    ctx.rotate(m.obrót);
    ctx.drawImage(obraz, -Math.round(obraz.width / 2), -Math.round(obraz.height / 2));
    ctx.restore();
  }

  const gracz = gra.gracz;
  if (gracz.żywy && miga(gracz.nietykalny, gra.czas)) {
    for (let d = 0; d < gracz.działa; d += 1) {
      const bok = d === 0 ? -1 : 1;
      const obraz = sprite('działo');
      ctx.drawImage(obraz, Math.round(gracz.x + bok * 30 - obraz.width / 2), Math.round(gracz.y - 4 - obraz.height / 2));
    }
    const statek = sprite('statek');
    ctx.drawImage(statek, Math.round(gracz.x - statek.width / 2), Math.round(gracz.y - statek.height / 2));
  }

  for (const p of gra.pociski) {
    if (p.odWroga) {
      ctx.fillStyle = '#ff4d4d';
      ctx.fillRect(Math.round(p.x - 2), Math.round(p.y - 7), 4, 12);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(Math.round(p.x - 1), Math.round(p.y - 5), 2, 8);
    } else if (p.plasma) {
      ctx.fillStyle = '#5ad1ff';
      ctx.fillRect(Math.round(p.x - 3), Math.round(p.y - 9), 6, 18);
      ctx.fillStyle = '#f4f8ff';
      ctx.fillRect(Math.round(p.x - 1), Math.round(p.y - 7), 2, 14);
    } else {
      ctx.fillStyle = '#f4f8ff';
      ctx.fillRect(Math.round(p.x - 1), Math.round(p.y - 7), 3, 14);
    }
  }

  for (const o of gra.odłamki) {
    ctx.globalAlpha = Math.max(0, Math.min(1, o.życie * 2.4));
    ctx.fillStyle = o.kolor;
    ctx.fillRect(Math.round(o.x), Math.round(o.y), o.rozmiar, o.rozmiar);
  }
  ctx.globalAlpha = 1;
}

/** Po trafieniu statek miga: co drugą ramkę przez ostatnie dwie sekundy. */
export function miga(nietykalny: number, czas: number): boolean {
  if (nietykalny <= 0) return true;
  return Math.floor(czas * 12) % 2 === 0;
}
