export interface History<T> {
  past: T[];
  future: T[];
}
export function record<T>(history: History<T>, value: T): History<T> {
  return { past: [...history.past, value].slice(-50), future: [] };
}
export function step<T>(
  history: History<T>,
  value: T,
  direction: 'undo' | 'redo',
) {
  const stack = direction === 'undo' ? history.past : history.future;
  if (!stack.length) return { history, value };
  return {
    value: stack[stack.length - 1],
    history:
      direction === 'undo'
        ? { past: stack.slice(0, -1), future: [...history.future, value] }
        : { past: [...history.past, value], future: stack.slice(0, -1) },
  };
}
