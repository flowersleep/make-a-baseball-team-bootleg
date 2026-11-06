/** Test-cache coordination only. Does not read or alter cache keys, gzip payloads or game state. */
import { createHash, randomUUID } from 'node:crypto';
import { linkSync, lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

export type OwnerStatus = 'alive' | 'dead' | 'unknown';
type Owner = { version: 1; pid: number; token: string; createdAt: string };
type Snapshot = { raw: string; fingerprint: string; pid: number | null; valid: boolean };
export type ProfileCacheLockAttempt =
  | { kind: 'acquired'; release: () => boolean }
  | { kind: 'busy'; reason: string }
  | { kind: 'blocked'; reason: string };

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const alreadyExists = (error: unknown) => (error as NodeJS.ErrnoException).code === 'EEXIST';
const validPid = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 0x7fffffff;

/** ESRCH alone proves absence. EPERM and every other failure preserve the owner. */
export function profileCacheOwnerStatus(pid: number): OwnerStatus {
  try { process.kill(pid, 0); return 'alive'; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'dead' : 'unknown'; }
}

/** Includes inode and timestamps so a replaced file is not mistaken for an earlier lock. */
export function inspectProfileCacheLock(path: string): Snapshot | null {
  try {
    const first = lstatSync(path, { bigint: true });
    if (!first.isFile() || first.isSymbolicLink() || first.size > 4096n) return { raw: '', fingerprint: '', pid: null, valid: false };
    const raw = readFileSync(path, 'utf8'), last = lstatSync(path, { bigint: true });
    const identity = (stat: typeof first) => `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
    if (identity(first) !== identity(last)) return null; // In-flight write/replacement: retry, never remove.
    let pid: number | null = null;
    const trimmed = raw.trim();
    if (/^[1-9][0-9]*$/.test(trimmed)) { const legacy = Number(trimmed); if (validPid(legacy)) pid = legacy; }
    else {
      try {
        const value = JSON.parse(raw) as Partial<Owner>;
        if (value.version === 1 && validPid(value.pid) && typeof value.token === 'string' && value.token.length > 0 && typeof value.createdAt === 'string') pid = value.pid;
      } catch { /* A partial/unknown lock is not evidence of a dead owner. */ }
    }
    const fingerprint = createHash('sha256').update(identity(last)).update('\0').update(raw).digest('hex');
    return { raw, fingerprint, pid, valid: pid !== null };
  } catch (error) { if (missing(error)) return null; throw error; }
}

function unlinkIfPresent(path: string) {
  try { unlinkSync(path); } catch (error) { if (!missing(error)) throw error; }
}

/** Write a complete candidate, then publish it with an atomic no-overwrite hard link.
 * On Windows this requires the local filesystem's hard-link support (the workspace is NTFS).
 * No unsafe fallback to a partially written public lock is used. */
function publish(path: string, owner: Owner): boolean {
  const candidate = `${path}.${owner.pid}.${owner.token}.candidate`;
  let created = false;
  try {
    writeFileSync(candidate, JSON.stringify(owner), { flag: 'wx' });
    created = true;
    try { linkSync(candidate, path); return true; }
    catch (error) { if (alreadyExists(error)) return false; throw error; }
  } finally { if (created) unlinkIfPresent(candidate); }
}

function releaseOwned(path: string, owner: Owner): boolean {
  const current = inspectProfileCacheLock(path);
  if (!current || current.raw !== JSON.stringify(owner)) return false;
  // Our process is alive until this synchronous release completes. A conforming reaper cannot
  // remove our lock, and no new publisher can replace the existing path before this unlink.
  unlinkIfPresent(path);
  return true;
}

/** Attempts once; callers retain the existing bounded wait. Live or uncertain owners are never
 * removed, even if the PID has been reused or the lock is old. Legacy decimal-PID locks are read.
 * A guard serializes reapers of the exact dead generation; new publishers still compete atomically.
 * Mixed old/new cache-lock implementations must not run concurrently during rollout. */
export function tryProfileCacheLock(path: string, probe: (pid: number) => OwnerStatus = profileCacheOwnerStatus): ProfileCacheLockAttempt {
  const owner: Owner = { version: 1, pid: process.pid, token: randomUUID(), createdAt: new Date().toISOString() };
  if (publish(path, owner)) return { kind: 'acquired', release: () => releaseOwned(path, owner) };
  const stale = inspectProfileCacheLock(path);
  if (!stale) return { kind: 'busy', reason: 'lock changed while reading' };
  if (!stale.valid || stale.pid === null) return { kind: 'blocked', reason: 'invalid or partial owner record; preserve lock for inspection after workers stop' };
  const status = probe(stale.pid);
  if (status !== 'dead') return { kind: 'busy', reason: `owner PID ${stale.pid} is ${status}` };

  const guard = `${path}.reap.${stale.fingerprint}`;
  if (!publish(guard, owner)) {
    const other = inspectProfileCacheLock(guard);
    if (!other) return { kind: 'busy', reason: 'recovery changed while reading' };
    if (!other.valid || other.pid === null || probe(other.pid) === 'dead') {
      // Fail closed in the tiny crash window during recovery itself. Recursively deleting an
      // orphan guard without another atomic guard could remove a replacement active owner.
      return { kind: 'blocked', reason: `interrupted or invalid recovery guard; preserve for inspection after workers stop: ${guard}` };
    }
    return { kind: 'busy', reason: 'another process is recovering this lock generation' };
  }
  try {
    const current = inspectProfileCacheLock(path);
    if (!current || current.fingerprint !== stale.fingerprint) return { kind: 'busy', reason: 'owner generation changed during recovery' };
    if (current.pid === null || probe(current.pid) !== 'dead') return { kind: 'busy', reason: 'owner is no longer provably absent' };
    unlinkIfPresent(path);
    // Either this caller or a competing publisher can win. Nothing deletes the winner's lock.
    return publish(path, owner)
      ? { kind: 'acquired', release: () => releaseOwned(path, owner) }
      : { kind: 'busy', reason: 'another process acquired the recovered lock' };
  } finally { releaseOwned(guard, owner); }
}
