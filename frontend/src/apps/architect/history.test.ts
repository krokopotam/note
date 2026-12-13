import { describe, expect, it } from 'vitest';
import { History } from './history';

describe('historia undo/redo', () => {
  it('pamięta stany i cofa je po kolei', () => {
    const history = new History<number>();
    history.record(1);
    history.record(2);
    history.record(3);

    expect(history.undoDepth).toBe(3);
    expect(history.undo(4)).toBe(3);
    expect(history.undo(3)).toBe(2);
    expect(history.undo(2)).toBe(1);
    expect(history.undo(1)).toBeNull();
  });

  it('ponawia cofanie i kasuje je po nowej zmianie', () => {
    const history = new History<number>();
    history.record(1);
    history.record(2);

    expect(history.undo(3)).toBe(2);
    expect(history.redo(2)).toBe(3);
    expect(history.redo(3)).toBeNull();

    // Nowa zmiana po ponownym wykonaniu gasi historię ponownego wykonania.
    history.record(9);
    expect(history.canRedo).toBe(false);
  });

  it('stos ma limit — najstarsze stany wypadają', () => {
    const history = new History<number>(3);
    for (const value of [1, 2, 3, 4, 5]) history.record(value);
    expect(history.undoDepth).toBe(3);
    expect(history.undo(6)).toBe(5);
    expect(history.undo(5)).toBe(4);
    expect(history.undo(4)).toBe(3);
    expect(history.undo(3)).toBeNull();
  });

  it('clear zeruje obie historie', () => {
    const history = new History<number>();
    history.record(1);
    history.undo(2);
    history.clear();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });
});