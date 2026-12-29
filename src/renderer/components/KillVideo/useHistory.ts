import { useCallback, useState } from 'react';

const maxHistory = 100;

type History<T> = {
  past: T[];
  present: T;
  future: T[];
  // The last committed state. A drag updates present many times, and only
  // becomes an undo step when committed.
  committed: T;
};

/**
 * State with undo and redo.
 *
 * - apply: change the state as one undo step.
 * - preview: change the state without making a step, e.g. while dragging.
 * - commit: make the changes since the last step into one step.
 */
export const useHistory = <T>(init: () => T) => {
  const [history, setHistory] = useState<History<T>>(() => {
    const initial = init();
    return { past: [], present: initial, future: [], committed: initial };
  });

  const preview = useCallback((update: (prev: T) => T) => {
    setHistory((h) => ({ ...h, present: update(h.present) }));
  }, []);

  const commit = useCallback(() => {
    setHistory((h) => {
      if (h.present === h.committed) return h;

      return {
        past: [...h.past, h.committed].slice(-maxHistory),
        present: h.present,
        future: [],
        committed: h.present,
      };
    });
  }, []);

  const apply = useCallback((update: (prev: T) => T) => {
    setHistory((h) => {
      const present = update(h.present);
      if (present === h.present) return h;

      return {
        past: [...h.past, h.committed].slice(-maxHistory),
        present,
        future: [],
        committed: present,
      };
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length < 1) return h;
      const previous = h.past[h.past.length - 1];

      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
        committed: previous,
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length < 1) return h;
      const [next, ...future] = h.future;

      return {
        past: [...h.past, h.present],
        present: next,
        future,
        committed: next,
      };
    });
  }, []);

  /**
   * Start again from a state, forgetting all history.
   */
  const reset = useCallback((state: T) => {
    setHistory({ past: [], present: state, future: [], committed: state });
  }, []);

  return {
    state: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    preview,
    commit,
    apply,
    undo,
    redo,
    reset,
  };
};
