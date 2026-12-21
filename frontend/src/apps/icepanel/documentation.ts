/**
 * Dokumentacja architektury: Markdown z jednego modelu + HTML do druku (PDF).
 *
 * Dokument to zrzut AKTUALNEGO STANU — lista kontenerów, komponentów, relacji,
 * technologii i zależności generowana z modelu w chwili eksportu. Niczego
 * nie zapisuje: model pozostaje jedynym źródłem prawdy.
 */
import {
  ICEPANEL_DIRECTIONS,
  ICEPANEL_ELEMENT_KINDS,
  ICEPANEL_INTERACTIONS,
  ICEPANEL_RELATION_TYPES,
} from '@note/shared/manifest';
import type { IcePanelModel } from '../../api/types';
import {
  KIND_LABELS,
  RELATION_TYPE_LABELS,
  normalizeModel,
  structuralModelIssues,
  tierOf,
  validateModel,
} from './model';

/** Tytuł sekcji zależny od poziomu elementu. */
function sectionFor(kind: string): string {
  if (kind === 'software_system' || kind === 'external_system') return 'Systemy';
  if (kind === 'container' || kind === 'container_instance') return 'Kontenery';
  if (kind === 'component' || kind === 'external_component' || kind === 'interface') return 'Komponenty';
  return 'Kod';
}

/**
 * Pełna dokumentacja projektu w Markdownzie: opis, systemy, kontenery,
 * komponenty, kod, relacje, technologie, zależności… czyli wszystko, co
 * człowiek przepycha z Architekta do Wiki — tylko wygenerowane, nie ręcznie pisane.
 */
export function buildMarkdown(model: IcePanelModel, projectName: string, projectDescription = ''): string {
  const lines: string[] = [];
  const byId = new Map(model.elements.map((element) => [element.id, element]));

  lines.push(`# ${projectName}`);
  lines.push('');
  if (projectDescription.trim() !== '') {
    lines.push(projectDescription.trim());
    lines.push('');
  }
  lines.push(`Wygenerowano z NOTE IcePanel · elementów: ${model.elements.length} · relacji: ${model.relations.length}`);
  lines.push('');

  // --- systemy (C1) ------------------------------------------------------------------
  const systems = model.elements.filter((element) => tierOf(element) === 1);
  if (systems.length > 0) {
    lines.push('## Systemy (C1)');
    lines.push('');
    for (const system of systems) {
      lines.push(`### ${system.name || system.id}`);
      if (system.description.trim() !== '') lines.push(system.description.trim());
      const extras = [
        system.technology && `Technologia: ${system.technology}`,
        system.owner && `Właściciel: ${system.owner}`,
      ].filter(Boolean);
      if (extras.length > 0) lines.push(extras.join(' · '));
      lines.push('');
    }
  }

  // --- kontenery (C2) -------------------------------------------------------------------
  const containers = model.elements.filter((element) => tierOf(element) === 2);
  if (containers.length > 0) {
    lines.push('## Kontenery (C2)');
    lines.push('');
    lines.push('| Kontener | System | Technologia | Odpowiedzialność |');
    lines.push('|---|---|---|---|');
    for (const container of containers) {
      const parent = container.parent_id ? byId.get(container.parent_id) : undefined;
      lines.push(
        `| ${container.name || container.id} | ${parent?.name ?? '—'} | ${container.technology || '—'} | ${container.responsibility || container.description || '—'} |`,
      );
    }
    lines.push('');
  }

  // --- komponenty (C3) -------------------------------------------------------------------
  const components = model.elements.filter((element) => tierOf(element) === 3);
  if (components.length > 0) {
    lines.push('## Komponenty (C3)');
    lines.push('');
    lines.push('| Komponent | Kontener | Odpowiedzialność |');
    lines.push('|---|---|---|');
    for (const component of components) {
      const parent = component.parent_id ? byId.get(component.parent_id) : undefined;
      lines.push(
        `| ${component.name || component.id} | ${parent?.name ?? '—'} | ${component.responsibility || component.description || '—'} |`,
      );
    }
    lines.push('');
  }

  // --- kod (C4) ----------------------------------------------------------------------------
  const code = model.elements.filter((element) => tierOf(element) === 4);
  if (code.length > 0) {
    lines.push('## Kod (C4)');
    lines.push('');
    lines.push('| Element | Typ | Rodzic |');
    lines.push('|---|---|---|');
    for (const element of code) {
      const parent = element.parent_id ? byId.get(element.parent_id) : undefined;
      lines.push(`| ${element.name || element.id} | ${KIND_LABELS[element.kind]} | ${parent?.name ?? '—'} |`);
    }
    lines.push('');
  }

  // --- relacje ---------------------------------------------------------------------------------
  if (model.relations.length > 0) {
    lines.push('## Relacje');
    lines.push('');
    lines.push('| Źródło | Relacja | Cel | Tryb | Technologia / protokół |');
    lines.push('|---|---|---|---|---|');
    for (const relation of model.relations) {
      const from = byId.get(relation.from)?.name ?? relation.from;
      const to = byId.get(relation.to)?.name ?? relation.to;
      const mode =
        relation.direction === 'bidirectional'
          ? 'dwukierunkowo'
          : relation.interaction === 'async'
            ? 'asynchronicznie'
            : 'synchronicznie';
      const tech = [relation.technology, relation.protocol].filter(Boolean).join(', ') || '—';
      lines.push(
        `| ${from} | ${RELATION_TYPE_LABELS[relation.type] ?? relation.type} | ${to} | ${mode} | ${tech} |`,
      );
    }
    lines.push('');
  }

  // --- technologie ---------------------------------------------------------------------------------
  const technologies = [...new Set(model.elements.map((element) => element.technology).filter(Boolean))].sort();
  if (technologies.length > 0) {
    lines.push('## Technologie');
    lines.push('');
    for (const technology of technologies) lines.push(`- ${technology}`);
    lines.push('');
  }

  // --- walidacja ------------------------------------------------------------------------------------
  const issues = validateModel(model);
  lines.push('## Walidacja C4');
  lines.push('');
  if (issues.length === 0) {
    lines.push('Brak uwag — model jest spójny.');
  } else {
    for (const issue of issues) lines.push(`- ${issue.message}`);
  }
  lines.push('');

  return lines.join('\n');
}

/** Ucieczka HTML-owa dla pól modelu (nazwa kontenera z `<` nie wywróci druku). */
function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * HTML do druku (PDF przez drukarkę przeglądarki): ten sam zrzut co Markdown,
 * tylko sformatowany pod stronę. Zwraca kompletny dokument — okno druku
 * dostaje go jako `srcdoc` iframe'a, więc styl żyje w jednym miejscu.
 */
export function buildHtml(model: IcePanelModel, projectName: string, projectDescription = ''): string {
  const markdown = buildMarkdown(model, projectName, projectDescription);
  const body = markdownToHtmlBody(markdown);
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8" />
<title>${esc(projectName)} — dokumentacja NOTE IcePanel</title>
<style>
  body { font-family: Georgia, 'Times New Roman', serif; color: #1a2233; max-width: 860px; margin: 32px auto; padding: 0 24px; line-height: 1.5; }
  h1 { font-size: 26px; border-bottom: 2px solid #1a2233; padding-bottom: 8px; }
  h2 { font-size: 19px; margin-top: 28px; border-bottom: 1px solid #c8d2e4; padding-bottom: 4px; }
  h3 { font-size: 16px; margin-top: 18px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; margin: 10px 0; }
  th, td { border: 1px solid #c8d2e4; padding: 5px 8px; text-align: left; vertical-align: top; }
  th { background: #eef2f9; }
  ul { padding-left: 20px; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

/**
 * Minimalny konwerter Markdown→HTML dla dokumentu generowanego wyżej
 * (nagłówki, tabele, listy, akapity). Nie jest to pełny CommonMark — to
 * format, który sami produkujemy, więc wystarczy go znać.
 */
function markdownToHtmlBody(markdown: string): string {
  const out: string[] = [];
  const rows: string[][] = [];

  const flushTable = (): void => {
    if (rows.length === 0) return;
    out.push('<table>');
    rows.forEach((row, index) => {
      const tag = index === 0 ? 'th' : 'td';
      out.push(`<tr>${row.map((cell) => `<${tag}>${esc(cell)}</${tag}>`).join('')}</tr>`);
    });
    out.push('</table>');
    rows.length = 0;
  };

  for (const line of markdown.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|')) {
      const cells = trimmed.split('|').slice(1, -1).map((cell) => cell.trim());
      // Wiersz separadora (|---|---|) pomijamy.
      if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) continue;
      rows.push(cells);
      continue;
    }
    flushTable();

    if (trimmed === '') continue;
    if (trimmed.startsWith('### ')) {
      out.push(`<h3>${esc(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      out.push(`<h2>${esc(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      out.push(`<h1>${esc(trimmed.slice(2))}</h1>`);
    } else if (trimmed.startsWith('- ')) {
      out.push(`<ul><li>${esc(trimmed.slice(2))}</li></ul>`);
    } else {
      out.push(`<p>${esc(trimmed)}</p>`);
    }
  }
  flushTable();
  return out.join('\n');
}

/** Pobranie Markdownu jako pliku (bez zależności od DOM-u w testach). */
export function downloadTextFile(filename: string, content: string, mime = 'text/markdown'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Eksport całego projektu do pliku JSON (import/eksport, kopia zapasowa). */
export function projectExport(model: IcePanelModel, projectName: string): string {
  return JSON.stringify(
    {
      format: 1,
      app: 'note-icepanel',
      exported_at: new Date().toISOString(),
      project: projectName,
      model,
    },
    null,
    2,
  );
}

/** Import pliku eksportu: zwraca model albo null, gdy plik jest nieczytelny. */
export function parseProjectImport(raw: string): { model: IcePanelModel; projectName: string } | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed?.app !== 'note-icepanel' || !parsed.model || typeof parsed.model !== 'object') return null;
    const rawModel = parsed.model as Record<string, unknown>;
    if (!Array.isArray(rawModel.elements) || !Array.isArray(rawModel.relations)) return null;
    if (rawModel.format !== undefined && rawModel.format !== 1) return null;
    const validElements = rawModel.elements.every((item) => {
      if (!item || typeof item !== 'object') return false;
      const element = item as Record<string, unknown>;
      return (
        typeof element.id === 'string' &&
        element.id.length > 0 &&
        typeof element.kind === 'string' &&
        (ICEPANEL_ELEMENT_KINDS as string[]).includes(element.kind) &&
        (element.parent_id === undefined || element.parent_id === null || typeof element.parent_id === 'string')
      );
    });
    const validRelations = rawModel.relations.every((item) => {
      if (!item || typeof item !== 'object') return false;
      const relation = item as Record<string, unknown>;
      return (
        typeof relation.id === 'string' &&
        relation.id.length > 0 &&
        typeof relation.from === 'string' &&
        typeof relation.to === 'string' &&
        (relation.type === undefined ||
          (typeof relation.type === 'string' && (ICEPANEL_RELATION_TYPES as string[]).includes(relation.type))) &&
        (relation.interaction === undefined ||
          (typeof relation.interaction === 'string' && (ICEPANEL_INTERACTIONS as string[]).includes(relation.interaction))) &&
        (relation.direction === undefined ||
          (typeof relation.direction === 'string' && (ICEPANEL_DIRECTIONS as string[]).includes(relation.direction)))
      );
    });
    if (!validElements || !validRelations) return null;
    const normalized = normalizeModel(rawModel);
    if (!normalized || structuralModelIssues(normalized).length > 0) return null;
    return {
      model: normalized,
      projectName: typeof parsed.project === 'string' ? parsed.project : 'Zaimportowany model',
    };
  } catch {
    return null;
  }
}

/** Podsumowanie sekcji dla panelu (ile elementów danego poziomu). */
export function modelStats(model: IcePanelModel): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const element of model.elements) {
    const label = sectionFor(element.kind);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => ({ label, count }));
}
