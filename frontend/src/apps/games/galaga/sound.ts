/**
 * Dźwięki Galagi — synteza na `AudioContext`, bez plików.
 *
 * Wspólny generator gier (`../shared/sound.ts`) zna jedną oscylację na zdarzenie,
 * a tu wybuch i meteora potrzebują szumu, więc ten jeden plik dokłada bufor
 * białego szumu przez filtr. Interfejs (`play` / `setEnabled` / `enabled` /
 * `dispose`) jest ten sam, więc widok nie musi nic wiedzieć o różnicy.
 *
 * Zepsuty dźwięk nie ma prawa zepsuć partii: każde wyjście do przeglądarki
 * jest w `try/catch`, a bez `AudioContext` gra po prostu milczy.
 */

export type Dźwięk =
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

export interface Generator {
  play(nazwa: Dźwięk): void;
  /**
   * Budzi `AudioContext`. Przeglądarka rodzi go uśpionego i nie puści dźwięku,
   * dopóki ktoś nie woła tego z obsługi `keydown` / `pointerdown`.
   */
  odblokuj(): void;
  setEnabled(on: boolean): void;
  enabled(): boolean;
  dispose(): void;
}

interface Ton {
  od: number;
  do: number;
  czas: number;
  typ: OscillatorType;
  głośność: number;
  opóźnienie?: number;
}

interface Szum {
  czas: number;
  od: number;
  do: number;
  głośność: number;
}

const TONY: Record<Dźwięk, Ton[]> = {
  strzał: [{ od: 1180, do: 380, czas: 0.09, typ: 'square', głośność: 0.05 }],
  trafiony: [{ od: 640, do: 220, czas: 0.06, typ: 'square', głośność: 0.07 }],
  wybuch: [{ od: 320, do: 60, czas: 0.34, typ: 'sawtooth', głośność: 0.1 }],
  trafienie: [
    { od: 220, do: 90, czas: 0.26, typ: 'square', głośność: 0.12 },
    { od: 150, do: 60, czas: 0.32, typ: 'sawtooth', głośność: 0.09 },
  ],
  kapsuła: [
    { od: 880, do: 1320, czas: 0.1, typ: 'triangle', głośność: 0.1 },
    { od: 1320, do: 1760, czas: 0.12, typ: 'triangle', głośność: 0.09, opóźnienie: 0.08 },
  ],
  bonus: [
    { od: 660, do: 660, czas: 0.1, typ: 'square', głośność: 0.1 },
    { od: 880, do: 880, czas: 0.1, typ: 'square', głośność: 0.1, opóźnienie: 0.1 },
    { od: 1320, do: 1320, czas: 0.22, typ: 'square', głośność: 0.11, opóźnienie: 0.2 },
  ],
  kup: [{ od: 520, do: 1040, czas: 0.14, typ: 'square', głośność: 0.1 }],
  odmowa: [{ od: 200, do: 120, czas: 0.12, typ: 'square', głośność: 0.08 }],
  fala: [{ od: 420, do: 900, czas: 0.3, typ: 'triangle', głośność: 0.1 }],
  meteora: [{ od: 500, do: 120, czas: 0.2, typ: 'sawtooth', głośność: 0.09 }],
  odrodzenie: [{ od: 300, do: 900, czas: 0.36, typ: 'triangle', głośność: 0.1 }],
  koniec: [
    { od: 440, do: 440, czas: 0.16, typ: 'square', głośność: 0.11 },
    { od: 330, do: 330, czas: 0.16, typ: 'square', głośność: 0.11, opóźnienie: 0.18 },
    { od: 220, do: 110, czas: 0.5, typ: 'square', głośność: 0.11, opóźnienie: 0.36 },
  ],
};

const SZUMY: Partial<Record<Dźwięk, Szum>> = {
  wybuch: { czas: 0.36, od: 2400, do: 180, głośność: 0.14 },
  trafienie: { czas: 0.3, od: 1600, do: 140, głośność: 0.12 },
  meteora: { czas: 0.22, od: 900, do: 200, głośność: 0.1 },
  koniec: { czas: 0.6, od: 1200, do: 90, głośność: 0.1 },
};

export function createSound(getContext?: () => AudioContext | null): Generator {
  let kontekst: AudioContext | null | undefined;
  let buforSzumu: AudioBuffer | null = null;
  let on = true;

  const kontekstFor = (): AudioContext | null => {
    if (kontekst !== undefined) return kontekst;
    try {
      kontekst = getContext ? getContext() : new AudioContext();
    } catch {
      kontekst = null;
    }
    return kontekst;
  };

  /** Jeden bufor białego szumu na cały czas gry — odtwarzany z różną prędkością. */
  function szum(ctx: AudioContext): AudioBuffer | null {
    if (buforSzumu) return buforSzumu;
    try {
      const długość = Math.floor(ctx.sampleRate * 0.7);
      const bufor = ctx.createBuffer(1, długość, ctx.sampleRate);
      const dane = bufor.getChannelData(0);
      for (let i = 0; i < długość; i += 1) dane[i] = Math.random() * 2 - 1;
      buforSzumu = bufor;
    } catch {
      buforSzumu = null;
    }
    return buforSzumu;
  }

  return {
    odblokuj() {
      const ctx = kontekstFor();
      try {
        if (ctx && ctx.state === 'suspended') void ctx.resume();
      } catch {
        /* bez resume też zagramy, jak tylko przeglądarka pozwoli */
      }
    },
    play(nazwa) {
      if (!on) return;
      const ctx = kontekstFor();
      if (!ctx) return;
      try {
        const teraz = ctx.currentTime;
        for (const ton of TONY[nazwa] ?? []) {
          const start = teraz + (ton.opóźnienie ?? 0);
          const oscylator = ctx.createOscillator();
          const wzmocnienie = ctx.createGain();
          oscylator.type = ton.typ;
          oscylator.frequency.setValueAtTime(ton.od, start);
          oscylator.frequency.exponentialRampToValueAtTime(Math.max(20, ton.do), start + ton.czas);
          wzmocnienie.gain.setValueAtTime(ton.głośność, start);
          wzmocnienie.gain.exponentialRampToValueAtTime(0.0005, start + ton.czas);
          oscylator.connect(wzmocnienie).connect(ctx.destination);
          oscylator.start(start);
          oscylator.stop(start + ton.czas + 0.02);
        }
        const przepis = SZUMY[nazwa];
        const bufor = przepis ? szum(ctx) : null;
        if (przepis && bufor) {
          const źródło = ctx.createBufferSource();
          źródło.buffer = bufor;
          const filtr = ctx.createBiquadFilter();
          filtr.type = 'lowpass';
          filtr.frequency.setValueAtTime(przepis.od, teraz);
          filtr.frequency.exponentialRampToValueAtTime(Math.max(60, przepis.do), teraz + przepis.czas);
          const wzmocnienie = ctx.createGain();
          wzmocnienie.gain.setValueAtTime(przepis.głośność, teraz);
          wzmocnienie.gain.exponentialRampToValueAtTime(0.0005, teraz + przepis.czas);
          źródło.connect(filtr).connect(wzmocnienie).connect(ctx.destination);
          źródło.start(teraz);
          źródło.stop(teraz + przepis.czas + 0.02);
        }
      } catch {
        // cisza jest lepsza niż wyjątek w pętli gry
      }
    },
    setEnabled(value) {
      on = value;
    },
    enabled() {
      return on;
    },
    dispose() {
      try {
        kontekst?.close();
      } catch {
        /* już zamknięty */
      }
      kontekst = undefined;
      buforSzumu = null;
    },
  };
}
