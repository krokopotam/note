import { useArchitect } from './architectStore';
import type { ArchitectDiagramData, ArchitectEdge, ArchitectNode } from '../../api/types';

/**
 * Schowek między zaznaczeniami jednego okna: kopiuj/wklej/duplikuj działają
 * z klawiatury (skróty w ArchitectApp) i z menu kontekstowego (Canvas), więc
 * logika mieszka tutaj, a nie w komponentach.
 */
interface ClipboardPayload {
  nodes: ArchitectNode[];
  edges: ArchitectEdge[];
}

let clipboard: ClipboardPayload | null = null;

export function hasClipboard(): boolean {
  return clipboard !== null && clipboard.nodes.length > 0;
}

/** Pusty schowek — testy wracają do czysta między przypadkami. */
export function clipboardReset(): void {
  clipboard = null;
}

export function copySelection(): void {
  const state = useArchitect.getState();
  const current = state.data;
  if (!current) return;
  const ids = new Set(state.selection);
  if (ids.size === 0) return;
  clipboard = {
    nodes: current.nodes.filter((node) => ids.has(node.id)),
    edges: current.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
  };
}

export function pasteClipboard(): void {
  const state = useArchitect.getState();
  const current = state.data;
  if (!clipboard || !current || state.project?.role === 'read') return;

  const idMap = new Map<string, string>();
  const copies = clipboard.nodes.map((node) => {
    const newId = `n_p${Math.random().toString(36).slice(2, 10)}`;
    idMap.set(node.id, newId);
    return { ...node, id: newId, x: node.x + 30, y: node.y + 30 };
  });
  const edgeCopies = clipboard.edges
    .filter((edge) => idMap.has(edge.from) && idMap.has(edge.to))
    .map((edge) => ({
      ...edge,
      id: `e_p${Math.random().toString(36).slice(2, 10)}`,
      from: idMap.get(edge.from)!,
      to: idMap.get(edge.to)!,
    }));

  const next: ArchitectDiagramData = {
    ...current,
    nodes: [...current.nodes, ...copies],
    edges: [...current.edges, ...edgeCopies],
  };
  state.commit(next);
  state.setSelection(copies.map((node) => node.id));
}