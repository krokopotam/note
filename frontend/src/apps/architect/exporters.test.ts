import { describe, expect, it } from 'vitest';
import { buildSvg, nodeParts, parseProjectJson, projectToJson, shapeParts } from './exporters';
import { addEdge, addNode, emptyDiagram } from './model';
import type { ArchitectDiagramData } from '../../api/types';

const diagram = (): ArchitectDiagramData => {
  let data = emptyDiagram();
  const first = addNode(data, { id: 'postgres', base: 'cylinder', category: 'database', w: 120, h: 90, fill: '#d9f2e3', icon: '🐘' }, 0, 0);
  data = first.data;
  const second = addNode(data, { id: 'webapp', base: 'roundrect', category: 'app', w: 140, h: 70, fill: '#dcebff' }, 300, 0);
  data = second.data;
  data = addEdge(data, second.node.id, first.node.id, { label: 'TCP : 5432' }).data;
  return data;
};

describe('eksport — deskryptory kształtów', () => {
  it('każda podstawa daje część rysowalną', () => {
    const bases = ['rect', 'roundrect', 'ellipse', 'diamond', 'hexagon', 'trapez', 'container', 'note', 'cylinder', 'cloud', 'actor', 'package', 'component', 'line'] as const;
    for (const base of bases) {
      const node = {
        id: 'x', shape: base, base, category: 'basic', x: 0, y: 0, w: 100, h: 60, rotation: 0,
        text: '', fill: '#fff', stroke: '#000', stroke_width: 1, opacity: 1, font_size: 13,
        font_color: '', bold: false, italic: false, underline: false, align: 'center' as const,
        icon: '', container: base === 'container', auto_size: false, locked: false, hidden: false,
        layer_id: 'default', parent_id: null, z: 0, props: {}, custom_fields: [],
      };
      expect(shapeParts(node).length, base).toBeGreaterThan(0);
    }
  });

  it('etykieta i tekst nie mają kształtu, ale mają treść', () => {
    const node = {
      id: 'x', shape: 'label', base: 'label', category: 'basic', x: 0, y: 0, w: 100, h: 40, rotation: 0,
      text: 'Etykieta', fill: '', stroke: '', stroke_width: 1, opacity: 1, font_size: 13,
      font_color: '', bold: false, italic: false, underline: false, align: 'center' as const,
      icon: '', container: false, auto_size: false, locked: false, hidden: false,
      layer_id: 'default', parent_id: null, z: 0, props: {}, custom_fields: [],
    };
    expect(shapeParts(node)).toHaveLength(0);
    expect(nodeParts(node).some((part) => part.attrs['data-text'] === 'Etykieta')).toBe(true);
  });
});

describe('eksport — położenie tekstu (TASK-006)', () => {
  const figure = () => {
    const { node } = addNode(emptyDiagram(), { id: 'r', base: 'rect', category: 'basic', w: 120, h: 60, fill: '#fff' }, 0, 0);
    return node;
  };

  it('nad elementem: każda linia leży nad górną krawędzią', () => {
    const node = figure();
    const texts = nodeParts({ ...node, text: 'Podpis', text_pos: 'top' }).filter((part) => part.tag === 'text');
    expect(texts.length).toBeGreaterThan(0);
    for (const part of texts) expect(Number(part.attrs.y)).toBeLessThan(node.y);
  });

  it('pod elementem: każda linia leży pod dolną krawędzią', () => {
    const node = figure();
    const texts = nodeParts({ ...node, text: 'Podpis', text_pos: 'bottom' }).filter((part) => part.tag === 'text');
    expect(texts.length).toBeGreaterThan(0);
    for (const part of texts) expect(Number(part.attrs.y)).toBeGreaterThan(node.y + node.h);
  });

  it('wielolinijkowy blok „nad” wciąż mieści się cały nad elementem', () => {
    const node = figure();
    const long = 'trzy linie tekstu które przy szerokości sto dwudziestu pikseli muszą się zawijać';
    const texts = nodeParts({ ...node, text: long, text_pos: 'top' }).filter((part) => part.tag === 'text');
    expect(texts.length).toBeGreaterThan(1);
    for (const part of texts) expect(Number(part.attrs.y)).toBeLessThan(node.y);
  });

  it('bez pola — tekst w środku pudełka jak dotąd', () => {
    const node = figure();
    const texts = nodeParts({ ...node, text: 'Podpis' }).filter((part) => part.tag === 'text');
    expect(texts.length).toBe(1);
    const y = Number(texts[0].attrs.y);
    expect(y).toBeGreaterThan(node.y);
    expect(y).toBeLessThan(node.y + node.h);
  });
});

describe('eksport — SVG', () => {
  it('składa samodzielny SVG z węzłami, konektorami i etykietą', () => {
    const svg = buildSvg(diagram());
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('</svg>');
    expect(svg).toContain('TCP : 5432');
    // dwa węzły + ich teksty
    expect(svg.match(/<g/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('pomija węzły z ukrytą warstwą', () => {
    const data = diagram();
    const hidden = {
      ...data,
      layers: data.layers.map((layer) => ({ ...layer, visible: false })),
    };
    const svg = buildSvg(hidden);
    expect(svg).not.toContain('TCP : 5432');
  });

  it('uciega znaki XML w tekstach', () => {
    let data = emptyDiagram();
    const node = addNode(data, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#fff' }, 0, 0);
    data = {
      ...node.data,
      nodes: node.data.nodes.map((item) => ({ ...item, text: '<script>alert("x")</script>' })),
    };
    const svg = buildSvg(data);
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
});

describe('eksport — JSON projektu', () => {
  it('round-trip: eksport IMPORT', () => {
    const data = diagram();
    const json = projectToJson({ name: 'Projekt', description: 'Opis', diagrams: [{ name: 'Diagram 1', description: '', data }] });
    const parsed = parseProjectJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.name).toBe('Projekt');
    expect(parsed!.diagrams).toHaveLength(1);
    expect(parsed!.diagrams[0].data.nodes).toHaveLength(2);
    expect(parsed!.diagrams[0].data.edges[0].label).toBe('TCP : 5432');
  });

  it('odrzuca śmieci i cudzy format', () => {
    expect(parseProjectJson('nie JSON')).toBeNull();
    expect(parseProjectJson('{"format":"cos-innego"}')).toBeNull();
    expect(parseProjectJson('{"format":"note-architect-project","diagrams":"nie lista"}')).toBeNull();
    expect(parseProjectJson('null')).toBeNull();
  });

  it('obcina absurdalnie długie nazwy', () => {
    const json = JSON.stringify({
      format: 'note-architect-project',
      name: 'x'.repeat(500),
      diagrams: [{ name: 'y'.repeat(500), data: { format: 1, nodes: [], edges: [], layers: [], view: {} } }],
    });
    const parsed = parseProjectJson(json);
    expect(parsed!.name).toHaveLength(200);
    expect(parsed!.diagrams[0].name).toHaveLength(200);
  });
});