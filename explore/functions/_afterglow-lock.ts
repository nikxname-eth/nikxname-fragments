export const UNLOCK_MS = Date.parse('2026-11-04T00:00:00Z');

type LockEnv = { AFTERGLOW_NOW?: string };

export function isLocked(env?: LockEnv): boolean {
  const now = env?.AFTERGLOW_NOW ? Date.parse(env.AFTERGLOW_NOW) : Date.now();
  return now < UNLOCK_MS;
}
