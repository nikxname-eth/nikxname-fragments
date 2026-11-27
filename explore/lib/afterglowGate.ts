let revealed = false;
let force: boolean | null = null;

export function afterglowIsOpen(): boolean {
  if (force != null) return force;
  return revealed;
}

export function setAfterglowRevealed(open: boolean) {
  revealed = open;
}

export function withAfterglowForce<T>(include: boolean, run: () => T): T {
  const prev = force;
  force = include;
  try {
    return run();
  } finally {
    force = prev;
  }
}
