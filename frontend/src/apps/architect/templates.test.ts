import { describe, expect, it } from 'vitest';
import { ArchitectDiagramDataSchema } from '@note/shared/schemas';
import { TEMPLATES, templateById } from './templates';

/**
 * Każdy szablon musi budować dane, które przejdą walidację API — bo to one
 * lądują w bazie tak, jak każdy inny diagram.
 */
describe('szablony', () => {
  it('każdy szablon buduje poprawny diagram', () => {
    for (const template of TEMPLATES) {
      const data = template.build();
      const parsed = ArchitectDiagramDataSchema.safeParse(data);
      expect(parsed.success, `${template.id}: ${JSON.stringify(parsed.error?.issues?.slice(0, 2))}`).toBe(true);
      expect(data.nodes.length, template.id).toBeGreaterThan(2);
      expect(data.edges.length, template.id).toBeGreaterThan(1);
    }
  });

  it('żaden konektor nie wisi w powietrzu', () => {
    for (const template of TEMPLATES) {
      const data = template.build();
      const ids = new Set(data.nodes.map((node) => node.id));
      for (const edge of data.edges) {
        expect(ids.has(edge.from), `${template.id}: ${edge.from}`).toBe(true);
        expect(ids.has(edge.to), `${template.id}: ${edge.to}`).toBe(true);
      }
    }
  });

  it('znajduje szablon po id i zwraca null dla nieznanego', () => {
    expect(templateById('three-tier')).toBeTruthy();
    expect(templateById('nie-taki-szablon')).toBeNull();
  });

  it('szablony mają unikalne id', () => {
    const ids = TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});