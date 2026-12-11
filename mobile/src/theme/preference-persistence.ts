export const appearances = ["System", "Light", "Dark"] as const;
export type Preference = typeof appearances[number];

export function createPreferencePersistence(read: () => Promise<string | null>, write: (value: Preference) => Promise<void>) {
  let chosen = false;
  let queue = Promise.resolve();
  return {
    restore(apply: (value: Preference) => void) {
      let active = true;
      void read().then((value) => {
        if (active && !chosen && (value === "System" || value === "Light" || value === "Dark")) apply(value);
      }).catch(() => undefined);
      return () => { active = false; };
    },
    save(value: Preference) {
      chosen = true;
      queue = queue.then(() => write(value)).catch(() => undefined);
      return queue;
    },
  };
}
