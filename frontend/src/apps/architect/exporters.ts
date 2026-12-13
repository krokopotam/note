/**
 * Rysowanie i eksport diagramu.
 *
 * Jedno źródło prawdy o KSZTAŁTACH: `shapeParts` zwraca deskryptory elementów
 * SVG, a React (NodeView) i eksport (buildSvg) renderują z nich każdy swoje.
 * Dzięki temu diagram wyeksportowany do PNG/SVG wygląda dokładnie tak samo jak
 * na ekranie — ten sam kod policzył ścieżki, kolory i zawijanie tekstu.
 */
import type { ArchitectDiagramData, ArchitectEdge, ArchitectNode } from '../../api/types';
import { headPath, nodesBounds, pointOnPolyline, routeEdge, wrapText } from './geometry';
import { visibleNodes } from './model';

/** Deskryptor jednego elementu SVG (tag + atrybuty w konwencji Reacta). */
export interface ShapePart {
  tag: 'path' | 'rect' | 'ellipse' | 'circle' | 'line' | 'image' | 'text';
  /** `undefined` znaczy „ten atrybut w ogóle” — renderujący pomijają go. */
  attrs: Record<string, string | number | undefined>;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Części kształtu węzła (bez tekstu — ten rysuje `textParts`, bo zależy od
 * czcionki i wyrównania, których eksport i React muszą użyć tych samych).
 */
export function shapeParts(node: ArchitectNode): ShapePart[] {
  const { x, y, w, h } = node;
  const fill = node.fill || 'transparent';
  const stroke = node.stroke || '#5b6b85';
  const strokeWidth = node.stroke_width;
  const opacity = node.opacity;
  const common = { fill, stroke, 'stroke-width': strokeWidth, opacity };

  switch (node.base) {
    case 'rect':
      return [{ tag: 'rect', attrs: { x, y, width: w, height: h, rx: 3, ...common } }];
    case 'roundrect':
      return [{ tag: 'rect', attrs: { x, y, width: w, height: h, rx: 12, ...common } }];
    case 'ellipse':
      return [
        {
          tag: 'ellipse',
          attrs: { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2, ...common },
        },
      ];
    case 'diamond':
      return [
        {
          tag: 'path',
          attrs: {
            d: `M${round(x + w / 2)} ${round(y)} L${round(x + w)} ${round(y + h / 2)} L${round(x + w / 2)} ${round(y + h)} L${round(x)} ${round(y + h / 2)} Z`,
            ...common,
          },
        },
      ];
    case 'hexagon': {
      const cut = Math.min(w, h) * 0.25;
      return [
        {
          tag: 'path',
          attrs: {
            d: `M${round(x + cut)} ${round(y)} L${round(x + w - cut)} ${round(y)} L${round(x + w)} ${round(y + h / 2)} L${round(x + w - cut)} ${round(y + h)} L${round(x + cut)} ${round(y + h)} L${round(x)} ${round(y + h / 2)} Z`,
            ...common,
          },
        },
      ];
    }
    case 'trapez': {
      const inset = w * 0.18;
      return [
        {
          tag: 'path',
          attrs: {
            d: `M${round(x + inset)} ${round(y)} L${round(x + w - inset)} ${round(y)} L${round(x + w)} ${round(y + h)} L${round(x)} ${round(y + h)} Z`,
            ...common,
          },
        },
      ];
    }
    case 'container':
      return [
        { tag: 'rect', attrs: { x, y, width: w, height: h, rx: 8, ...common, 'fill-opacity': 0.55 } },
        {
          tag: 'line',
          attrs: { x1: x, y1: y + 22, x2: x + w, y2: y + 22, stroke, 'stroke-width': 1, opacity: 0.6 },
        },
      ];
    case 'note': {
      const fold = Math.min(14, w * 0.15, h * 0.2);
      return [
        {
          tag: 'path',
          attrs: {
            d: `M${round(x)} ${round(y)} L${round(x + w - fold)} ${round(y)} L${round(x + w)} ${round(y + fold)} L${round(x + w)} ${round(y + h)} L${round(x)} ${round(y + h)} Z`,
            ...common,
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M${round(x + w - fold)} ${round(y)} L${round(x + w - fold)} ${round(y + fold)} L${round(x + w)} ${round(y + fold)} Z`,
            fill: stroke,
            stroke: 'none',
            opacity: 0.35,
          },
        },
      ];
    }
    case 'label':
      return [];
    case 'text':
      return [];
    case 'image': {
      const src = typeof node.props.src === 'string' ? node.props.src : '';
      const parts: ShapePart[] = [
        {
          tag: 'rect',
          attrs: { x, y, width: w, height: h, rx: 4, fill: '#f2f4f8', stroke, 'stroke-width': strokeWidth, opacity },
        },
      ];
      if (/^(https?:|data:image\/)/i.test(src)) {
        parts.push({ tag: 'image', attrs: { href: src, x, y, width: w, height: h, preserveAspectRatio: 'xMidYMid slice' } });
      }
      // Bez adresu zostaje pusta ramka — adres wstawia się w inspektorze.
      return parts;
    }
    case 'cylinder': {
      const ry = Math.min(h * 0.14, 16);
      return [
        {
          tag: 'path',
          attrs: {
            d: `M${round(x)} ${round(y + ry)} A${round(w / 2)} ${round(ry)} 0 0 1 ${round(x + w)} ${round(y + ry)} L${round(x + w)} ${round(y + h - ry)} A${round(w / 2)} ${round(ry)} 0 0 1 ${round(x)} ${round(y + h - ry)} Z`,
            ...common,
          },
        },
        {
          tag: 'ellipse',
          attrs: { cx: x + w / 2, cy: y + ry, rx: w / 2, ry, ...common },
        },
      ];
    }
    case 'cloud': {
      // Chmura z trzech łuków — skalowana do pudełka węzła.
      const cx = x + w / 2;
      const cy = y + h * 0.58;
      const r = Math.min(w, h) * 0.3;
      return [
        {
          tag: 'path',
          attrs: {
            d: [
              `M${round(cx - w * 0.32)} ${round(cy + h * 0.18)}`,
              `a${round(r)} ${round(r)} 0 0 1 ${round(-r * 0.2)} ${round(-r * 1.5)}`,
              `a${round(r * 1.25)} ${round(r * 1.25)} 0 0 1 ${round(r * 2.1)} ${round(-r * 0.9)}`,
              `a${round(r * 1.1)} ${round(r * 1.1)} 0 0 1 ${round(r * 1.6)} ${round(r * 1.1)}`,
              `a${round(r * 0.9)} ${round(r * 0.9)} 0 0 1 ${round(-r * 0.5)} ${round(r * 1.6)}`,
              'Z',
            ].join(' '),
            ...common,
          },
        },
      ];
    }
    case 'actor': {
      const cx = x + w / 2;
      const headR = Math.min(w, h) * 0.16;
      const headY = y + headR + 4;
      const bodyTop = headY + headR;
      const bodyBottom = y + h * 0.62;
      const legSpread = w * 0.28;
      return [
        { tag: 'circle', attrs: { cx, cy: headY + headR, r: headR, ...common } },
        {
          tag: 'path',
          attrs: {
            d: `M${round(cx)} ${round(bodyTop)} L${round(cx)} ${round(bodyBottom)} M${round(cx - w * 0.3)} ${round(bodyTop + h * 0.14)} L${round(cx + w * 0.3)} ${round(bodyTop + h * 0.14)} M${round(cx)} ${round(bodyBottom)} L${round(cx - legSpread)} ${round(y + h)} M${round(cx)} ${round(bodyBottom)} L${round(cx + legSpread)} ${round(y + h)}`,
            fill: 'none',
            stroke,
            'stroke-width': Math.max(1.5, strokeWidth),
            opacity,
          },
        },
      ];
    }
    case 'package': {
      const tabW = Math.min(w * 0.4, 70);
      return [
        {
          tag: 'path',
          attrs: {
            d: `M${round(x)} ${round(y + 6)} L${round(x)} ${round(y)} L${round(x + tabW * 0.5)} ${round(y)} L${round(x + tabW * 0.7)} ${round(y + 8)} L${round(x + w)} ${round(y + 8)} L${round(x + w)} ${round(y + h)} L${round(x)} ${round(y + h)} Z`,
            ...common,
          },
        },
      ];
    }
    case 'component': {
      const plug = Math.min(10, w * 0.08);
      return [
        { tag: 'rect', attrs: { x, y, width: w, height: h, rx: 2, ...common } },
        { tag: 'rect', attrs: { x: x - plug, y: y + h * 0.22, width: plug, height: plug, fill, stroke, 'stroke-width': 1 } },
        { tag: 'rect', attrs: { x: x - plug, y: y + h * 0.62, width: plug, height: plug, fill, stroke, 'stroke-width': 1 } },
      ];
    }
    case 'line':
      return [
        {
          tag: 'line',
          attrs: { x1: x, y1: y + h / 2, x2: x + w, y2: y + h / 2, stroke: node.stroke || '#333', 'stroke-width': Math.max(1.5, node.stroke_width), opacity },
        },
      ];
    default:
      return [{ tag: 'rect', attrs: { x, y, width: w, height: h, rx: 3, ...common } }];
  }
}

/**
 * Części tekstu węzła: ikona (jeśli jest) i przewinięte linie. Domyślnie
 * wyśrodkowane w pudełku (kontenery piszą pod górną belką, notatki niżej
 * załamania); `text_pos` przenosi cały blok nad element albo pod niego.
 * Każdy deskryptor niesie treść w `data-text` — React i eksport czytają
 * z tego samego miejsca, więc nie ma rozjazdu między ekranem a plikiem.
 */
export function textParts(node: ArchitectNode): ShapePart[] {
  if (!node.text && !node.icon) return [];
  const lines = wrapText(node.text ?? '', node.w - 16, node.font_size);
  const fontSize = node.font_size;
  const lineHeight = fontSize * 1.25;
  const topInset = node.base === 'container' ? 26 : node.base === 'note' ? 18 : 0;
  const hasIcon = Boolean(node.icon);
  const iconSize = fontSize * 1.6;
  const blockHeight = (hasIcon ? iconSize + 4 : 0) + lines.length * lineHeight;
  const position = node.text_pos ?? 'center';
  // `top` dokleja dno bloku 8 px nad elementem, `bottom` startuje 8 px pod nim.
  let cursorY =
    position === 'top'
      ? node.y - 10 - blockHeight + fontSize
      : position === 'bottom'
        ? node.y + node.h + 8 + fontSize
        : node.base === 'container' || node.base === 'note'
          ? node.y + topInset + fontSize
          : node.y + node.h / 2 - blockHeight / 2 + fontSize;

  const anchor = node.align === 'left' ? 'start' : node.align === 'right' ? 'end' : 'middle';
  const textX = node.align === 'left' ? node.x + 10 : node.align === 'right' ? node.x + node.w - 10 : node.x + node.w / 2;
  const color = node.font_color || '#1c2430';

  const parts: ShapePart[] = [];
  if (hasIcon) {
    parts.push({
      tag: 'text',
      attrs: {
        x: node.x + node.w / 2,
        y: cursorY,
        'text-anchor': 'middle',
        'font-size': iconSize,
        'font-weight': node.bold ? 700 : 400,
        'data-text': node.icon,
      },
    });
    cursorY += iconSize + 4;
  }

  lines.forEach((line, index) => {
    parts.push({
      tag: 'text',
      attrs: {
        x: textX,
        y: cursorY + index * lineHeight,
        'text-anchor': anchor,
        'font-size': fontSize,
        'font-weight': node.bold ? 700 : 400,
        'font-style': node.italic ? 'italic' : 'normal',
        'text-decoration': node.underline ? 'underline' : 'none',
        fill: color,
        'data-text': line,
      },
    });
  });
  return parts;
}

/** Komplet części węzła: kształt + tekst z treścią. */
export function nodeParts(node: ArchitectNode): ShapePart[] {
  return [...shapeParts(node), ...textParts(node)];
}

/** Kolor linii konektora: własny albo domyślny grafit. */
function edgeColor(edge: ArchitectEdge): string {
  return edge.color || '#425066';
}

/** Trasa + końcówki + etykieta jednego konektora jako deskryptory. */
export function edgeParts(edge: ArchitectEdge, from: ArchitectNode, to: ArchitectNode): ShapePart[] {
  const route = routeEdge(edge, from, to);
  const color = edgeColor(edge);
  const parts: ShapePart[] = [];

  parts.push({
    tag: 'path',
    attrs: {
      d: route.d,
      fill: 'none',
      stroke: color,
      'stroke-width': edge.width,
      'stroke-dasharray': edge.dashed ? '6 4' : undefined,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
  });

  const startHead = headPath(edge.start_head, route.points[0], route.startAngle + Math.PI);
  if (startHead) {
    parts.push({ tag: 'path', attrs: { d: startHead, fill: edge.start_head === 'arrow' || edge.start_head === 'triangle' || edge.start_head === 'diamond' ? color : 'none', stroke: color, 'stroke-width': 1.2 } });
  }
  const endHead = headPath(edge.end_head, route.points[route.points.length - 1], route.endAngle);
  if (endHead) {
    parts.push({ tag: 'path', attrs: { d: endHead, fill: edge.end_head === 'arrow' || edge.end_head === 'triangle' || edge.end_head === 'diamond' ? color : 'none', stroke: color, 'stroke-width': 1.2 } });
  }

  if (edge.label) {
    const labelPoint = pointOnPolyline(route.points, edge.label_t);
    const width = edge.label.length * 7 + 10;
    parts.push({
      tag: 'rect',
      attrs: {
        x: labelPoint.x - width / 2,
        y: labelPoint.y - 10,
        width,
        height: 18,
        rx: 4,
        fill: '#ffffff',
        stroke: 'none',
        opacity: 0.9,
      },
    });
    parts.push({
      tag: 'text',
      attrs: {
        x: labelPoint.x,
        y: labelPoint.y + 3.5,
        'text-anchor': 'middle',
        'font-size': 11,
        fill: '#334155',
        'data-text': edge.label,
      },
    });
  }

  return parts;
}

export interface SvgOptions {
  /** Tło: białe do druku/PNG, ciemne do podglądu w motywie ciemnym. */
  background?: string;
  /** Zapas wokół diagramu (px). */
  padding?: number;
  /** Skala wyjściowa (1 = piksele diagramu = piksele obrazu). */
  scale?: number;
}

/**
 * Kompletny, samodzielny SVG diagramu: xmlns, viewBox, tło, konektory pod
 * węzłami, węzły w kolejności `z`. Ten sam string jedzie do pliku, do PNG
 * (przez canvas) i do okna druku.
 */
export function buildSvg(data: ArchitectDiagramData, options: SvgOptions = {}): string {
  const background = options.background ?? '#ffffff';
  const padding = options.padding ?? 40;
  const nodes = visibleNodes(data);
  const bounds = nodesBounds(nodes, padding);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ordered = [...nodes].sort((a, b) => a.z - b.z);

  const chunks: string[] = [];
  chunks.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${round(bounds.x)} ${round(bounds.y)} ${round(bounds.w)} ${round(bounds.h)}" width="${Math.round(bounds.w)}" height="${Math.round(bounds.h)}" font-family="Inter, 'Segoe UI', system-ui, sans-serif">`,
  );
  chunks.push(`<rect x="${round(bounds.x)}" y="${round(bounds.y)}" width="${round(bounds.w)}" height="${round(bounds.h)}" fill="${background}"/>`);

  for (const edge of data.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    if (!layerVisible(data, edge.layer_id)) continue;
    chunks.push(...partsToSvg(edgeParts(edge, from, to)));
  }

  for (const node of ordered) {
    if (!layerVisible(data, node.layer_id)) continue;
    const transform = node.rotation ? ` transform="rotate(${node.rotation} ${round(node.x + node.w / 2)} ${round(node.y + node.h / 2)})"` : '';
    chunks.push(`<g${transform}>`);
    chunks.push(...partsToSvg(nodeParts(node)));
    chunks.push('</g>');
  }

  chunks.push('</svg>');
  return chunks.join('\n');
}

function layerVisible(data: ArchitectDiagramData, layerId: string): boolean {
  const layer = data.layers.find((entry) => entry.id === layerId);
  return layer ? layer.visible : true;
}

function partsToSvg(parts: ShapePart[]): string[] {
  return parts.map((part) => {
    const attrs = Object.entries(part.attrs)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => `${toSvgAttr(key)}="${escapeXml(String(value))}"`)
      .join(' ');
    const text = part.attrs['data-text'];
    if (part.tag === 'text' && typeof text === 'string') {
      return `<text ${attrs}>${escapeXml(text)}</text>`;
    }
    return `<${part.tag} ${attrs}/>`;
  });
}

/** React trzyma atrybuty w konwencji camelCase; SVG chce kebab-case. */
function toSvgAttr(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** PNG z SVG: przeglądarka rasteryzuje plik przez canvas (tylko w przeglądarce). */
export async function svgToPngBlob(svg: string, scale = 2, background = '#ffffff'): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const svgNode = parsed.documentElement;
  const width = Number(svgNode.getAttribute('width')) || 800;
  const height = Number(svgNode.getAttribute('height')) || 600;

  const image = new Image();
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('svg load failed'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Zapis pliku na dysk — jedna funkcja dla PNG, SVG i JSON. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Eksport całego projektu: metadane + wszystkie diagramy, z wersją formatu. */
export function projectToJson(input: {
  name: string;
  description: string;
  diagrams: Array<{ name: string; description: string; data: ArchitectDiagramData }>;
}): string {
  return JSON.stringify(
    {
      format: 'note-architect-project',
      version: 1,
      exported_at: new Date().toISOString(),
      name: input.name,
      description: input.description,
      diagrams: input.diagrams.map((diagram) => ({
        name: diagram.name,
        description: diagram.description,
        data: diagram.data,
      })),
    },
    null,
    2,
  );
}

export interface ProjectImport {
  name: string;
  description: string;
  diagrams: Array<{ name: string; description: string; data: ArchitectDiagramData }>;
}

/**
 * Import pliku projektu: walidacja kształtu i odrzucenie czegokolwiek
 * nieznanego. Zwraca null zamiast rzucać — okno pokazuje komunikat po polsku.
 */
export function parseProjectJson(text: string): ProjectImport | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const source = parsed as Record<string, unknown>;
  if (source.format !== 'note-architect-project') return null;
  if (!Array.isArray(source.diagrams)) return null;

  const diagrams: ProjectImport['diagrams'] = [];
  for (const entry of source.diagrams) {
    if (!entry || typeof entry !== 'object') return null;
    const item = entry as Record<string, unknown>;
    if (typeof item.name !== 'string' || !item.data || typeof item.data !== 'object') return null;
    diagrams.push({
      name: item.name.slice(0, 200),
      description: typeof item.description === 'string' ? item.description.slice(0, 2000) : '',
      data: item.data as ArchitectDiagramData,
    });
  }

  return {
    name: typeof source.name === 'string' ? source.name.slice(0, 200) : 'Import',
    description: typeof source.description === 'string' ? source.description.slice(0, 2000) : '',
    diagrams,
  };
}

/**
 * Wydruk diagramu: nowe okno z samym SVG i arkuszem „tylko diagram".
 * `window.open` potrafi zostać zablokowane — zwracamy false, a okno
 * application pokazuje wtedy komunikat zamiast udawać druk.
 */
export function printSvg(svg: string): boolean {
  if (typeof window === 'undefined') return false;
  const opened = window.open('', '_blank', 'width=1024,height=768');
  if (!opened) return false;
  opened.document.write(
    `<!doctype html><html><head><title>Diagram</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh}svg{max-width:100%;height:auto}@page{margin:10mm}</style></head><body>${svg}</body></html>`,
  );
  opened.document.close();
  opened.focus();
  setTimeout(() => opened.print(), 300);
  return true;
}