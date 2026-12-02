import { describe, expect, it } from 'vitest';
import { PALETA, SPRITEY, rozmiar, znaki } from './sprites';

/**
 * Macierze pikseli to dane jak każda inne: krzywy wiersz rysuje krzywą kulkę,
 * litera bez koloru robi dziurę w sprite. Tego pilnują poniższe checki.
 */
describe('spritey Galagi', () => {
  it('każdy wiersz ma tyle samo znaków co pierwszy', () => {
    for (const [nazwa, sprite] of Object.entries(SPRITEY)) {
      for (const klatka of sprite.klatki) {
        for (const wiersz of klatka) expect(wiersz.length, `${nazwa}: ${wiersz}`).toBe(klatka[0].length);
        expect(klatka.length, `${nazwa}: klatki różnej wysokości`).toBe(sprite.klatki[0].length);
      }
    }
  });

  it('każda litera ma kolor w palecie', () => {
    for (const znak of znaki()) expect(PALETA[znak], `brak koloru dla ${znak}`).toBeTruthy();
  });

  it('rozmiar liczony jest od macierzy, a pudełko trafienia mieści się w nim', () => {
    for (const [nazwa, sprite] of Object.entries(SPRITEY)) {
      const { w, h } = rozmiar(nazwa);
      expect(w).toBe(SPRITEY[nazwa].klatki[0][0].length * sprite.skala);
      expect(h).toBe(sprite.klatki[0].length * sprite.skala);
      expect(sprite.trafienie.w).toBeLessThanOrEqual(w);
      expect(sprite.trafienie.h).toBeLessThanOrEqual(h);
    }
  });

  it('pszczoła i motyl machają dwiema klatkami, reszta ma jedną', () => {
    expect(SPRITEY.pszczoła.klatki).toHaveLength(2);
    expect(SPRITEY.motyl.klatki).toHaveLength(2);
    expect(SPRITEY.statek.klatki).toHaveLength(1);
    expect(SPRITEY.boss.klatki).toHaveLength(1);
  });
});
