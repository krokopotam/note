/**
 * Model C4: wszystkie operacje na ARCHITEKTURZE jako czyste funkcje.
 *
 * Funkcja dostaje model i zwraca nową kopię (nie mutuje), więc historia
 * Undo/Redo to stos kopii, a testy nie potrzebują ani DOM-u, ani Reacta.
 * To tutaj żyją reguły, które decydują o zachowaniu aplikacji:
 *
 * - hierarchia system → kontener → komponent → kod (poziomy C4),
 * - kontenery/pakiety/węzły grupują elementy tego samego lub niższego poziomu,
 * - usunięcie elementu zabiera jego architekturę podrzędną i relacje,
 * - relacje są pełnoprawnymi obiektami modelu (typ, tryb wymiany, kierunek).
 *
 * GŁÓWNA RÓŻNICA względem modelu Architekta: tutaj nie ma węzłów ani
 * konektorów diagramu — są ELEMENTY architektoniczne z trwałymi id. Diagramy
 * (widoki) to tylko sposoby patrzenia na ten model; ich logika siedzi w
 * `derive.ts`, a pozycje elementów w danych widoku.
 */
import {
  ICEPANEL_ELEMENT_KINDS,
  ICEPANEL_GROUPING_KINDS,
  ICEPANEL_KIND_TIERS,
  ICEPANEL_LEVELS,
  ICEPANEL_RELATION_TYPES,
} from '@note/shared/manifest';
import type { IcePanelElement, IcePanelModel, IcePanelRelation } from '../../api/types';

/** Licznik + losowość: id elementu ma być unikalne w sesji, nie w kosmosie. */
let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}_${counter}_${Math.random().toString(36).slice(2, 8)}`;
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Pusty model — tak zaczyna się każdy nowy projekt. */
export function emptyModel(): IcePanelModel {
  return { format: 1, elements: [], relations: [] };
}

export function elementById(model: IcePanelModel, id: string): IcePanelElement | undefined {
  return model.elements.find((element) => element.id === id);
}

export function relationById(model: IcePanelModel, id: string): IcePanelRelation | undefined {
  return model.relations.find((relation) => relation.id === id);
}

// --- poziomy C4 -------------------------------------------------------------------------

/**
 * Poziom hierarchii elementu: 0 aktor, 1 system, 2 kontener, 3 komponent, 4 kod.
 * Manifest to zwykły JS, więc tabela typów ma szeroki klucz — nieznany typ
 * dostaje poziom 0 (aktor), czyli „nie zagłębiaj się".
 */
export function tierOf(element: IcePanelElement): number {
  const tiers = ICEPANEL_KIND_TIERS as Record<string, number>;
  return tiers[element.kind] ?? 0;
}

/** Czy element może zawierać architekturę podrzędną (zagłębiać się w niego). */
export function canHaveChildren(element: IcePanelElement): boolean {
  const tier = tierOf(element);
  if (tier >= 1 && tier <= 3) return true;
  return ICEPANEL_GROUPING_KINDS.includes(element.kind);
}

/** Poziom widoku „wewnątrz" elementu danego poziomu hierarchii. */
export function childLevelForTier(tier: number): (typeof ICEPANEL_LEVELS)[number] | null {
  if (tier === 1) return 'c2';
  if (tier === 2) return 'c3';
  if (tier === 3) return 'c4';
  if (tier === 4) return 'c4';
  return null;
}

/** Poziom widoku „na zewnątrz" elementu danego poziomu hierarchii. */
export function levelForTier(tier: number): (typeof ICEPANEL_LEVELS)[number] | null {
  if (tier === 1) return 'c1';
  if (tier === 2) return 'c2';
  if (tier === 3) return 'c3';
  if (tier === 4) return 'c4';
  return null;
}

export const LEVEL_LABELS: Record<(typeof ICEPANEL_LEVELS)[number], string> = {
  landscape: 'Krajobraz',
  c1: 'Kontekst (C1)',
  c2: 'Kontenery (C2)',
  c3: 'Komponenty (C3)',
  c4: 'Kod (C4)',
  deployment: 'Wdrożenie',
  dynamic: 'Dynamiczny',
};

export const KIND_LABELS: Record<string, string> = {
  person: 'Człowiek',
  software_system: 'System',
  external_system: 'System zewnętrzny',
  container: 'Kontener',
  container_instance: 'Instancja kontenera',
  deployment_node: 'Węzeł wdrożenia',
  component: 'Komponent',
  external_component: 'Komponent zewnętrzny',
  interface: 'Interfejs',
  class: 'Klasa',
  abstract_class: 'Klasa abstrakcyjna',
  enum: 'Wyliczenie',
  package: 'Pakiet',
  module: 'Moduł',
  function: 'Funkcja',
  method: 'Metoda',
  code_interface: 'Interfejs (kod)',
};

export const RELATION_TYPE_LABELS: Record<string, string> = {
  uses: 'używa',
  delivers_data_to: 'dostarcza dane do',
  sends_data_to: 'wysyła dane do',
  interacts_with: 'współdziała z',
  depends_on: 'zależy od',
  calls: 'woła',
  implements: 'implementuje',
  extends: 'dziedziczy po',
  contains: 'zawiera',
  publishes: 'publikuje do',
  consumes: 'konsumuje',
};

// --- hierarchia ---------------------------------------------------------------------------

/** Dzieci elementu (bez zagnieżdżonych wnuków). */
export function childrenOf(model: IcePanelModel, id: string): IcePanelElement[] {
  return model.elements.filter((element) => element.parent_id === id);
}

/** Łańcuch ancestorów: [rodzic, dziadek, …, korzeń]. */
export function ancestorsOf(model: IcePanelModel, id: string): IcePanelElement[] {
  const result: IcePanelElement[] = [];
  const seen = new Set<string>([id]);
  let current = elementById(model, id);
  while (current?.parent_id) {
    const parent = elementById(model, current.parent_id);
    if (!parent || seen.has(parent.id)) break;
    result.push(parent);
    seen.add(parent.id);
    current = parent;
  }
  return result;
}

/** Korzeń łańcucha (system najwyższego poziomu). */
export function rootOf(model: IcePanelModel, id: string): IcePanelElement | undefined {
  const chain = ancestorsOf(model, id);
  return chain.length > 0 ? chain[chain.length - 1] : elementById(model, id);
}

/**
 * Czy element może zostać dzieckiem rodzica — reguły hierarchii C4:
 * - standardowo: dziecko o dokładnie jeden poziom niżej (system→kontener→…);
 * - typy grupujące (pakiet, moduł, węzeł, klasa, kontener): dziecko nie może
 *   być wyższym poziomem od rodzica (węzeł mieści kontenery, pakiet klasy).
 */
export function canBeChildOf(model: IcePanelModel, child: IcePanelElement, parent: IcePanelElement): boolean {
  if (!canHaveChildren(parent)) return false;
  if (child.id === parent.id) return false;
  const childTier = tierOf(child);
  const parentTier = tierOf(parent);
  // Pętla w hierarchii byłaby architektonicznym absurdem — sprawdzamy łańcuch w górę.
  let cursor: IcePanelElement | undefined = parent;
  const seen = new Set<string>([child.id]);
  while (cursor) {
    if (seen.has(cursor.id)) return false;
    seen.add(cursor.id);
    cursor = cursor.parent_id ? elementById(model, cursor.parent_id) : undefined;
  }
  if (ICEPANEL_GROUPING_KINDS.includes(parent.kind)) return childTier >= parentTier;
  return childTier === parentTier + 1;
}

// --- operacje na elementach -------------------------------------------------------------------

export interface AddElementInput {
  kind: (typeof ICEPANEL_ELEMENT_KINDS)[number];
  name: string;
  parentId?: string | null;
  description?: string;
  technology?: string;
  responsibility?: string;
  protocol?: string;
  environment?: string;
  owner?: string;
}

/**
 * Nowy element modelu. Rodzica trzeba podać jawnie albo przyjąć regułę:
 * pierwszy system/kontener w próżni zostaje korzeniem. Zwraca błąd, gdy
 * hierarchia by nie wyszła — wywołanie z panelu UI pokazuje ten komunikat.
 */
export function addElement(
  model: IcePanelModel,
  input: AddElementInput,
): { model: IcePanelModel; element: IcePanelElement; error: string | null } {
  const element: IcePanelElement = {
    id: newId(input.kind === 'person' ? 'per' : 'el'),
    kind: input.kind,
    name: input.name.trim().slice(0, 200),
    description: input.description ?? '',
    technology: input.technology ?? '',
    responsibility: input.responsibility ?? '',
    protocol: input.protocol ?? '',
    environment: input.environment ?? '',
    owner: input.owner ?? '',
    parent_id: input.parentId ?? null,
    props: {},
    custom_fields: [],
  };

  if (element.parent_id !== null) {
    const parent = elementById(model, element.parent_id);
    if (!parent) return { model, element, error: 'rodzic nie istnieje' };
    if (!canBeChildOf(model, element, parent)) {
      return { model, element, error: `„${KIND_LABELS[element.kind]}” nie może być w „${KIND_LABELS[parent.kind]}”` };
    }
  }

  return { model: { ...model, elements: [...model.elements, element] }, element, error: null };
}

/** Zmiana właściwości elementu; zmiana rodzica przechodzi walidację hierarchii. */
export function patchElement(
  model: IcePanelModel,
  id: string,
  patch: Partial<Omit<IcePanelElement, 'id'>>,
): { model: IcePanelModel; error: string | null } {
  const element = elementById(model, id);
  if (!element) return { model, error: 'element nie istnieje' };

  if (patch.parent_id !== undefined && patch.parent_id !== element.parent_id) {
    if (patch.parent_id === null) {
      // Wyrzucenie z hierarchii ma sens tylko dla poziomów najwyższych.
      const tier = tierOf(element);
      if (tier > 1) return { model, error: 'tylko system może stać bez rodzica' };
    } else {
      const parent = elementById(model, patch.parent_id);
      if (!parent) return { model, error: 'rodzic nie istnieje' };
      if (!canBeChildOf(model, element, parent)) {
        return { model, error: 'nowy rodzic łamie hierarchię C4' };
      }
    }
  }

  const next = {
    ...model,
    elements: model.elements.map((item) => (item.id === id ? { ...item, ...patch, id: item.id } : item)),
  };

  const nextElement = next.elements.find((item) => item.id === id);
  if (
    patch.kind !== undefined &&
    nextElement?.parent_id === null &&
    tierOf(nextElement) > 1 &&
    nextElement.kind !== 'deployment_node'
  ) {
    return { model, error: 'tylko system lub węzeł wdrożenia może stać bez rodzica' };
  }

  if (patch.kind !== undefined || patch.parent_id !== undefined) {
    const affected = structuralModelIssues(next).find((issue) => issue.elementId === id);
    if (affected) return { model, error: affected.message };
  }

  // Do not reject unrelated edits to an older, already-invalid document. Only
  // a newly introduced structural issue blocks the patch.
  const before = new Set(structuralModelIssues(model).map(structuralIssueKey));
  const introduced = structuralModelIssues(next).find((issue) => !before.has(structuralIssueKey(issue)));
  if (introduced) return { model, error: introduced.message };

  return { model: next, error: null };
}

/**
 * Usunięcie elementu: razem z nim leci CAŁA jego architektura podrzędna
 * (rekurencyjnie) i wszystkie relacje, które się o niego opierają. Puste
 * „gniazdo" po usuniętym systemie nic nie wnosi — tak jak w Architekt.
 */
export function removeElement(model: IcePanelModel, id: string): IcePanelModel {
  const doomed = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const element of model.elements) {
      if (element.parent_id && doomed.has(element.parent_id) && !doomed.has(element.id)) {
        doomed.add(element.id);
        grew = true;
      }
    }
  }
  return {
    ...model,
    elements: model.elements.filter((element) => !doomed.has(element.id)),
    relations: model.relations.filter(
      (relation) => !doomed.has(relation.from) && !doomed.has(relation.to),
    ),
  };
}

// --- operacje na relacjach ------------------------------------------------------------------------

export interface AddRelationInput {
  from: string;
  to: string;
  type?: string;
  label?: string;
  description?: string;
  technology?: string;
  protocol?: string;
  interaction?: 'sync' | 'async' | 'none';
  direction?: 'unidirectional' | 'bidirectional';
}

export function addRelation(
  model: IcePanelModel,
  input: AddRelationInput,
): { model: IcePanelModel; relation: IcePanelRelation; error: string | null } {
  if (!elementById(model, input.from) || !elementById(model, input.to)) {
    return {
      model,
      relation: null as unknown as IcePanelRelation,
      error: 'oba elementy muszą istnieć w modelu',
    };
  }
  const relation: IcePanelRelation = {
    id: newId('rel'),
    from: input.from,
    to: input.to,
    type: (ICEPANEL_RELATION_TYPES.includes(input.type ?? 'uses') ? input.type : 'uses') as IcePanelRelation['type'],
    label: input.label ?? '',
    description: input.description ?? '',
    technology: input.technology ?? '',
    protocol: input.protocol ?? '',
    interaction: input.interaction ?? 'sync',
    direction: input.direction ?? 'unidirectional',
    dashed: false,
    props: {},
    custom_fields: [],
  };
  return { model: { ...model, relations: [...model.relations, relation] }, relation, error: null };
}

export function patchRelation(
  model: IcePanelModel,
  id: string,
  patch: Partial<Omit<IcePanelRelation, 'id'>>,
): IcePanelModel {
  return {
    ...model,
    relations: model.relations.map((relation) =>
      relation.id === id ? { ...relation, ...patch, id: relation.id } : relation,
    ),
  };
}

export function removeRelation(model: IcePanelModel, id: string): IcePanelModel {
  return { ...model, relations: model.relations.filter((relation) => relation.id !== id) };
}

// --- nawigacja między poziomami -------------------------------------------------------------------

/**
 * Dokąd prowadzi zagłębianie się w element:
 * - z krajobrazu (fokus = null) w system → najpierw jego kontekst (C1),
 * - w każdym innym przypadku → „domowy" widok wnętrza elementu
 *   (system→kontenery C2, kontener→komponenty C3, komponent→kod C4,
 *   klasa→jej metody C4), czy to jest fokus, czy element obok.
 *
 * Ta sama reguła dla fokusu i dla sąsiada upraszcza nawigację: kliknięcie
 * elementu zawsze otwira diagram jego wnętrza. Zwraca null, gdy zagłębianie
 * nie ma sensu (człowiek) albo element nie istnieje.
 */
export function drillTarget(
  model: IcePanelModel,
  view: { focus_id: string | null; level: string },
  elementId: string,
): { focusId: string; level: (typeof ICEPANEL_LEVELS)[number] } | null {
  const element = elementById(model, elementId);
  if (!element || tierOf(element) === 0) return null;

  if (view.focus_id === null && view.level === 'landscape') {
    return { focusId: elementId, level: 'c1' };
  }
  const level = childLevelForTier(tierOf(element));
  return level ? { focusId: elementId, level } : null;
}

/**
 * Powrót o jeden poziom — cofnięcie ścieżki zagłębiania:
 * - fokus ma rodzica → widok rodzica (jego architektura wewnętrzna),
 * - fokus jest korzeniem systemu i jesteśmy w C2 → kontekst tego systemu (C1),
 *   bo to nim wchodzimy do kontenerów, a nie od razu do krajobrazu,
 * - korzeń w C1 (albo bez fokusu) → krajobraz.
 * Null = już jesteśmy w krajobrazie.
 */
export function upTarget(
  model: IcePanelModel,
  view: { focus_id: string | null; level: string },
): { focusId: string | null; level: (typeof ICEPANEL_LEVELS)[number] } | null {
  if (!view.focus_id) return null;
  const element = elementById(model, view.focus_id);
  if (!element) return { focusId: null, level: 'landscape' };
  const parent = element.parent_id ? elementById(model, element.parent_id) : undefined;
  if (parent) {
    const level = childLevelForTier(tierOf(parent));
    return { focusId: parent.id, level: level ?? 'c4' };
  }
  if (view.level === 'c2') return { focusId: element.id, level: 'c1' };
  return { focusId: null, level: 'landscape' };
}

/** Okruszki nawigacji: łańcuch ancestorów fokusu + sam fokus (od korzenia). */
export function breadcrumbPath(model: IcePanelModel, focusId: string | null): IcePanelElement[] {
  if (!focusId) return [];
  const chain = ancestorsOf(model, focusId).reverse();
  const focus = elementById(model, focusId);
  return focus ? [...chain, focus] : chain;
}

// --- wyszukiwanie i dependencje ---------------------------------------------------------------------

/** Wynik wyszukiwarki architektury: pasuje nazwa, opis, technologia, właściciel, odpowiedzialność. */
export function searchModel(model: IcePanelModel, query: string): IcePanelElement[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];
  return model.elements.filter((element) =>
    [element.name, element.description, element.technology, element.owner, element.responsibility]
      .some((value) => value.toLowerCase().includes(needle)),
  );
}

/** Kto korzysta z elementu (relacje wchodzące). */
export function dependentsOf(model: IcePanelModel, id: string): IcePanelRelation[] {
  return model.relations.filter((relation) => relation.to === id);
}

/** Od czego element zależy (relacje wychodzące). */
export function dependenciesOf(model: IcePanelModel, id: string): IcePanelRelation[] {
  return model.relations.filter((relation) => relation.from === id);
}

/** Elementy osierocone: bez żadnej relacji (poza aktorami na start). */
export function orphansOf(model: IcePanelModel): IcePanelElement[] {
  return model.elements.filter(
    (element) =>
      tierOf(element) >= 1 &&
      !model.relations.some((relation) => relation.from === element.id || relation.to === element.id),
  );
}

/**
 * Ścieżka komunikacji od do (BFS po relacjach skierowanych). Zwraca listę id
 * elementów albo null, gdy połączenia nie ma.
 */
export function communicationPath(model: IcePanelModel, fromId: string, toId: string): string[] | null {
  if (fromId === toId) return [fromId];
  const outgoing = new Map<string, string[]>();
  for (const relation of model.relations) {
    const list = outgoing.get(relation.from) ?? [];
    list.push(relation.to);
    outgoing.set(relation.from, list);
  }
  const queue: string[][] = [[fromId]];
  const seen = new Set<string>([fromId]);
  while (queue.length > 0) {
    const path = queue.shift() as string[];
    const last = path[path.length - 1];
    for (const next of outgoing.get(last) ?? []) {
      if (next === toId) return [...path, next];
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}

// --- walidacja C4 --------------------------------------------------------------------------------------

export interface Issue {
  kind: 'orphan' | 'missing_parent' | 'hierarchy' | 'missing_target' | 'missing_description' | 'duplicate_id';
  elementId?: string;
  relationId?: string;
  message: string;
}

/** Structural errors shared by patching and JSON import; warnings are separate. */
export function structuralModelIssues(model: IcePanelModel): Issue[] {
  const issues: Issue[] = [];
  const byId = new Map<string, IcePanelElement>();
  const seen = new Set<string>();

  for (const element of model.elements) {
    if (seen.has(element.id)) {
      issues.push({ kind: 'duplicate_id', elementId: element.id, message: `duplikat id „${element.id}”` });
    }
    seen.add(element.id);
    byId.set(element.id, element);
  }

  for (const element of model.elements) {
    if (element.parent_id === null) continue;
    const parent = byId.get(element.parent_id);
    if (!parent) {
      issues.push({
        kind: 'missing_parent',
        elementId: element.id,
        message: `„${element.name || element.id}” wskazuje na nieistniejącego rodzica`,
      });
    } else if (!canBeChildOf(model, element, parent)) {
      issues.push({
        kind: 'hierarchy',
        elementId: element.id,
        message: `„${element.name || element.id}” (${KIND_LABELS[element.kind]}) nie pasuje do „${parent.name || parent.id}” (${KIND_LABELS[parent.kind]})`,
      });
    }
  }

  const relationIds = new Set<string>();
  for (const relation of model.relations) {
    if (relationIds.has(relation.id)) {
      issues.push({ kind: 'duplicate_id', relationId: relation.id, message: `duplikat id relacji „${relation.id}”` });
    }
    relationIds.add(relation.id);
    if (!byId.has(relation.from) || !byId.has(relation.to)) {
      issues.push({
        kind: 'missing_target',
        relationId: relation.id,
        message: 'relacja wskazuje na nieistniejący element',
      });
    }
  }
  return issues;
}

function structuralIssueKey(issue: Issue): string {
  return `${issue.kind}:${issue.elementId ?? ''}:${issue.relationId ?? ''}`;
}

/**
 * Walidacja architektury: kontenery/komponenty bez rodzica, łamiąca hierarchię,
 * relacje w próżnię, duplikaty id i braki opisowe (ostrzeżenia, nie blokady).
 */
export function validateModel(model: IcePanelModel): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();

  for (const element of model.elements) {
    if (seen.has(element.id)) {
      issues.push({ kind: 'duplicate_id', elementId: element.id, message: `duplikat id „${element.id}”` });
    }
    seen.add(element.id);

    const tier = tierOf(element);
    if (element.parent_id === null) {
      if (tier >= 2 && element.kind !== 'deployment_node') {
        issues.push({
          kind: 'orphan',
          elementId: element.id,
          message: `„${element.name || element.id}” (${KIND_LABELS[element.kind]}) nie ma rodzica`,
        });
      }
    } else {
      const parent = elementById(model, element.parent_id);
      if (!parent) {
        issues.push({
          kind: 'missing_parent',
          elementId: element.id,
          message: `„${element.name || element.id}” wskazuje na nieistniejącego rodzica`,
        });
      } else if (!canBeChildOf(model, element, parent)) {
        issues.push({
          kind: 'hierarchy',
          elementId: element.id,
          message: `„${element.name || element.id}” (${KIND_LABELS[element.kind]}) nie pasuje do „${parent.name || parent.id}” (${KIND_LABELS[parent.kind]})`,
        });
      }
    }

    if (element.name.trim() === '') {
      issues.push({ kind: 'missing_description', elementId: element.id, message: 'element bez nazwy' });
    }
    if ((element.kind === 'software_system' || element.kind === 'container') && element.description.trim() === '') {
      issues.push({
        kind: 'missing_description',
        elementId: element.id,
        message: `„${element.name || element.id}” nie ma opisów`,
      });
    }
  }

  for (const relation of model.relations) {
    if (!seen.has(relation.from) || !seen.has(relation.to)) {
      issues.push({
        kind: 'missing_target',
        relationId: relation.id,
        message: 'relacja wskazuje na nieistniejący element',
      });
    }
  }

  return issues;
}

// --- normalizacja ------------------------------------------------------------------------------------

/**
 * Naprawa/podniesienie danych z pliku lub starszej wersji aplikacji.
 * Zwraca null, gdy kształtu nie da się odczytać (format z przyszłości).
 */
export function normalizeModel(raw: unknown): IcePanelModel | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const format = Number(source.format ?? 1);
  if (!Number.isInteger(format) || format < 1 || format > 1) return null;

  const elements = Array.isArray(source.elements) ? source.elements : [];
  const relations = Array.isArray(source.relations) ? source.relations : [];

  return {
    format: 1,
    elements: elements
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => ({
        id: String(item.id ?? newId('el')),
        kind: (ICEPANEL_ELEMENT_KINDS as string[]).includes(String(item.kind))
          ? (String(item.kind) as IcePanelElement['kind'])
          : 'software_system',
        name: String(item.name ?? ''),
        description: String(item.description ?? ''),
        technology: String(item.technology ?? ''),
        responsibility: String(item.responsibility ?? ''),
        protocol: String(item.protocol ?? ''),
        environment: String(item.environment ?? ''),
        owner: String(item.owner ?? ''),
        parent_id: typeof item.parent_id === 'string' ? item.parent_id : null,
        props: (item.props && typeof item.props === 'object' ? item.props : {}) as IcePanelElement['props'],
        custom_fields: Array.isArray(item.custom_fields) ? item.custom_fields : [],
      })),
    relations: relations
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => ({
        id: String(item.id ?? newId('rel')),
        from: String(item.from ?? ''),
        to: String(item.to ?? ''),
        type: (ICEPANEL_RELATION_TYPES as string[]).includes(String(item.type))
          ? (String(item.type) as IcePanelRelation['type'])
          : 'uses',
        label: String(item.label ?? ''),
        description: String(item.description ?? ''),
        technology: String(item.technology ?? ''),
        protocol: String(item.protocol ?? ''),
        interaction: (['sync', 'async', 'none'].includes(String(item.interaction))
          ? String(item.interaction)
          : 'sync') as IcePanelRelation['interaction'],
        direction: item.direction === 'bidirectional' ? 'bidirectional' : 'unidirectional',
        dashed: Boolean(item.dashed),
        props: (item.props && typeof item.props === 'object' ? item.props : {}) as IcePanelRelation['props'],
        custom_fields: Array.isArray(item.custom_fields) ? item.custom_fields : [],
      })),
  };
}
