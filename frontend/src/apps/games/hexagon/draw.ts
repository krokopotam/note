/**
 * Rysowanie Hexagon Bounce. Czysty canvas 2D, bez stanu po za tym, co niesie
 * symulacja — dzięki temu da się to sprawdzić bez okna.
 */

import { BOKI, type Symulacja } from './hexagon';

export interface Widok {
  /** szerokość i wysokość w pikselach CSS */
  w: number;
  h: number;
  dpr: number;
}

const TAU = Math.PI * 2;

export function rysuj(ctx: CanvasRenderingContext2D, sim: Symulacja, widok: Widok): void {
  const stan = sim.stan;
  const n = stan.naczynie;

  ctx.setTransform(widok.dpr, 0, 0, widok.dpr, 0, 0);

  if (stan.slady) {
    ctx.fillStyle = 'rgba(7,10,18,.20)';
    ctx.fillRect(0, 0, widok.w, widok.h);
  } else {
    ctx.fillStyle = '#070a12';
    ctx.fillRect(0, 0, widok.w, widok.h);
    const winieta = ctx.createRadialGradient(
      widok.w / 2,
      widok.h / 2,
      10,
      widok.w / 2,
      widok.h / 2,
      Math.max(widok.w, widok.h) * 0.75,
    );
    winieta.addColorStop(0, 'rgba(40,70,120,.18)');
    winieta.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = winieta;
    ctx.fillRect(0, 0, widok.w, widok.h);
  }

  naczynie();
  for (const b of stan.kole) kolo(b.r, b.x, b.y, b.barwa, b.id, b.kat);
  for (const b of stan.kole) {
    if (!stan.wektory) continue;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,180,84,.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + b.vx * 0.05, b.y + b.vy * 0.05);
    ctx.stroke();
    ctx.restore();
  }
  sciany();

  function sciezka(): void {
    const w = sim.wierzcholki();
    ctx.beginPath();
    ctx.moveTo(w[0].x, w[0].y);
    for (let i = 1; i < w.length; i += 1) ctx.lineTo(w[i].x, w[i].y);
    ctx.closePath();
  }

  function naczynie(): void {
    sciezka();
    const g = ctx.createRadialGradient(n.x, n.y - n.R * 0.2, n.R * 0.05, n.x, n.y, n.R * 1.05);
    g.addColorStop(0, 'rgba(41,58,92,.75)');
    g.addColorStop(0.65, 'rgba(20,28,46,.72)');
    g.addColorStop(1, 'rgba(9,12,20,.85)');
    ctx.fillStyle = g;
    ctx.fill();
  }

  function sciany(): void {
    const w = sim.wierzcholki();
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    sciezka();
    ctx.strokeStyle = 'rgba(90,209,255,.16)';
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(90,209,255,.85)';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = 'rgba(90,209,255,.8)';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // pineski na wierzchołkach — po nich widać, że naczynie się kręci
    ctx.fillStyle = '#cfeeff';
    for (const p of w) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, TAU);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255,255,255,.20)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < BOKI; i += 1) {
      const a = w[i];
      const b = w[(i + 1) % BOKI];
      ctx.beginPath();
      ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.lineTo(n.x, n.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function kolo(r: number, x: number, y: number, barwa: number, id: number, kat: number): void {
    ctx.save();
    ctx.translate(x, y);

    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.05, 0, 0, r * 1.02);
    g.addColorStop(0, `hsl(${barwa},100%,86%)`);
    g.addColorStop(0.5, `hsl(${barwa},85%,62%)`);
    g.addColorStop(1, `hsl(${barwa},80%,34%)`);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = g;
    ctx.shadowColor = `hsla(${barwa},90%,55%,.55)`;
    ctx.shadowBlur = r * 0.5;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.stroke();

    // ---- od tego miejsca rysunek kręci się razem z kołem ----
    ctx.rotate(kat);
    ctx.strokeStyle = 'rgba(255,255,255,.32)';
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, -0.36, 0.36); // kreska orientacji
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.55, 0);
    ctx.lineTo(r * 0.86, 0);
    ctx.stroke();

    const napis = String(id);
    const rozmiar = Math.round(r * (id > 9 ? 0.84 : 1.0));
    ctx.font = `700 ${rozmiar}px ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, r * 0.15);
    ctx.strokeStyle = 'rgba(6,9,16,.62)';
    ctx.strokeText(napis, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillText(napis, 0, 0);

    // kreska pod 1, 6 i 9 — inaczej numer myli się przy dowolnym obrocie
    const szerokosc = ctx.measureText(napis).width;
    let x0 = -szerokosc / 2;
    ctx.lineCap = 'butt';
    for (let d = 0; d < napis.length; d += 1) {
      const znak = napis.charAt(d);
      const szerokoscZnaku = ctx.measureText(znak).width;
      if ('169'.indexOf(znak) >= 0) {
        ctx.beginPath();
        ctx.moveTo(x0 + szerokoscZnaku * 0.1, rozmiar * 0.44);
        ctx.lineTo(x0 + szerokoscZnaku * 0.9, rozmiar * 0.44);
        ctx.lineWidth = Math.max(1.5, rozmiar * 0.1);
        ctx.strokeStyle = '#fff';
        ctx.stroke();
      }
      x0 += szerokoscZnaku;
    }

    ctx.restore();
  }
}
