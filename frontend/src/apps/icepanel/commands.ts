/**
 * Ustrukturyzowane API modelu — furtka przyszłej integracji z lokalnym LLM.
 *
 * Nie ma tu żadnej fikcji AI: to czyste funkcje na dokumencie modelu, które
 * później może napędzać lokalny model językowy. Kontrakt jest celowo mały i jawny:
 *
 * - `applyCommand` — wykonanie polecenia (dodaj/aktualizuj/usuń element albo
 *   relację) na modelu, zwraca nowy model albo opisowy błąd (nigdy nie rzuwa),
 * - `modelToText` — zwięzły tekst modelu do podpowiedzi (LLM czyta i pisze).
 *
 * Reszta aplikacji (store, UI) korzysta z tych samych funkcji czystych co
 * `model.ts`, więc wszystko, co potrafi człowiek, potrafi też polecenie.
 */
import type { IcePanelElement, IcePanelModel, IcePanelRelation } from '../../api/types';
import {
  addElement,
  addRelation,
  KIND_LABELS,
  patchElement,
  patchRelation,
  RELATION_TYPE_LABELS,
  removeElement,
  removeRelation,
  type AddElementInput,
  type AddRelationInput,
} from './model';

export type IcePanelCommand =
  | { op: 'add_element'; input: AddElementInput }
  | { op: 'update_element'; id: string; patch: Partial<Omit<IcePanelElement, 'id'>> }
  | { op: 'remove_element'; id: string }
  | { op: 'add_relation'; input: AddRelationInput }
  | { op: 'update_relation'; id: string; patch: Partial<Omit<IcePanelRelation, 'id'>> }
  | { op: 'remove_relation'; id: string };

export interface CommandResult {
  model: IcePanelModel;
  error: string | null;
}

/** Wykonanie jednego polecenia na modelu. Nigdy nie rzuwa — błąd jest wartością. */
export function applyCommand(model: IcePanelModel, command: IcePanelCommand): CommandResult {
  switch (command.op) {
    case 'add_element': {
      const result = addElement(model, command.input);
      return result.error ? { model, error: result.error } : { model: result.model, error: null };
    }
    case 'update_element': {
      const result = patchElement(model, command.id, command.patch);
      return result.error ? { model, error: result.error } : { model: result.model, error: null };
    }
    case 'remove_element':
      return { model: removeElement(model, command.id), error: null };
    case 'add_relation': {
      const result = addRelation(model, command.input);
      return result.error ? { model, error: result.error } : { model: result.model, error: null };
    }
    case 'update_relation':
      return { model: patchRelation(model, command.id, command.patch), error: null };
    case 'remove_relation':
      return { model: removeRelation(model, command.id), error: null };
    default:
      return { model, error: 'nieznane polecenie' };
  }
}

/**
 * Zwięzły opis modelu tekstem — to, co podaje się LLM-owi jako kontekst:
 * hierarchia z typami i właścicielami plus lista relacji w formie zdań.
 */
export function modelToText(model: IcePanelModel): string {
  const lines: string[] = [];
  const byId = new Map(model.elements.map((element) => [element.id, element]));

  const walk = (parentId: string | null, depth: number): void => {
    for (const element of model.elements) {
      if ((element.parent_id ?? null) !== parentId) continue;
      const extra = [element.technology, element.responsibility].filter(Boolean).join(', ');
      lines.push(`${'  '.repeat(depth)}- [${KIND_LABELS[element.kind]}] ${element.name || element.id}${extra ? ` (${extra})` : ''}`);
      walk(element.id, depth + 1);
    }
  };
  walk(null, 0);

  if (model.relations.length > 0) {
    lines.push('');
    lines.push('Relacje:');
    for (const relation of model.relations) {
      const from = byId.get(relation.from)?.name ?? relation.from;
      const to = byId.get(relation.to)?.name ?? relation.to;
      lines.push(
        `- ${from} ${RELATION_TYPE_LABELS[relation.type] ?? relation.type} ${to}` +
          `${relation.interaction === 'async' ? ' (asynchronicznie)' : ''}`,
      );
    }
  }

  return lines.join('\n');
}
