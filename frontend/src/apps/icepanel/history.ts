/**
 * Historia Undo/Redo jako stos migawek — ten sam wzorzec co w Architekt
 * (apps/architect/history.ts), tylko z nazwą tej aplikacji: migawka zamiast
 * operacji, bo model i widok to dokumenty JSON. Limit 80 kroków — tyle
 * historycznych stanów mieści się w pamięci bez zająknięcia.
 *
 * Stos jest WSPÓLNY dla modelu i widoku: każdy wpis pamięta, którego dokumentu
 * dotyczy, więc cofanie działa jak u użytkownika — „co zrobiłem ostatnio".
 */
export interface HistoryEntry<TModel, TView> {
  doc: 'model' | 'view';
  model: TModel;
  view: TView;
}

export class History<TModel, TView> {
  private undoStack: HistoryEntry<TModel, TView>[] = [];
  private redoStack: HistoryEntry<TModel, TView>[] = [];

  constructor(private readonly limit = 80) {}

  /**
   * Zapamiętaj stan PRZED zmianą — wołane przez store przed każdą operacją.
   * `doc` mówi, który dokument zmiana dotyczy (drugi jedzie bez zmian).
   */
  record(doc: 'model' | 'view', model: TModel, view: TView): void {
    this.undoStack.push({ doc, model, view });
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    // Każda nowa zmiana gasi historię ponownego wykonania — tak jak w edytorach.
    this.redoStack = [];
  }

  /** Cofnij: zwraca poprzedni stan albo null, gdy cofać nie ma czego. */
  undo(currentModel: TModel, currentView: TView): HistoryEntry<TModel, TView> | null {
    const previous = this.undoStack.pop();
    if (previous === undefined) return null;
    this.redoStack.push({ doc: previous.doc, model: currentModel, view: currentView });
    return previous;
  }

  /** Ponów: zwraca stan z powrotem albo null. */
  redo(currentModel: TModel, currentView: TView): HistoryEntry<TModel, TView> | null {
    const next = this.redoStack.pop();
    if (next === undefined) return null;
    this.undoStack.push({ doc: next.doc, model: currentModel, view: currentView });
    return next;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
