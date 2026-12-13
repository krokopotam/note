/**
 * Historia Undo/Redo jako stos migawek.
 *
 * Migawka zamiast operacji, bo diagram to jeden dokument JSON: kopia
 * stanu jest tańsza w pisaniu niż rejestr różnic, a przy 5000 węzłach i tak
 * trzeba będzie limitować stos. Limit 80 kroków — tyle historycznych stanów
 * mieści się w pamięci bez zająknięcia, a więcej niż człowiek cofa z rzędu.
 */
export class History<T> {
  private undoStack: T[] = [];
  private redoStack: T[] = [];

  constructor(private readonly limit = 80) {}

  /** Zapamiętaj stan PRZED zmianą — wołane przez store przed każdą operacją. */
  record(state: T): void {
    this.undoStack.push(state);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    // Każda nowa zmiana gasi historię ponownego wykonania — tak jak w edytorach.
    this.redoStack = [];
  }

  /** Cofnij: zwraca poprzedni stan albo null, gdy cofać nie ma czego. */
  undo(current: T): T | null {
    const previous = this.undoStack.pop();
    if (previous === undefined) return null;
    this.redoStack.push(current);
    return previous;
  }

  /** Ponów: zwraca stan z powrotem albo null. */
  redo(current: T): T | null {
    const next = this.redoStack.pop();
    if (next === undefined) return null;
    this.undoStack.push(current);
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

  get undoDepth(): number {
    return this.undoStack.length;
  }

  get redoDepth(): number {
    return this.redoStack.length;
  }
}