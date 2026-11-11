import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectProfileCacheLock, tryProfileCacheLock, type OwnerStatus } from './setup/profile-cache-lock';

let dir: string, lock: string;
const deadPid = 2147483647;
const probe = (pid: number): OwnerStatus => pid === deadPid ? 'dead' : 'alive';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'profile-cache-lock-')); lock = join(dir, 'fixture.json.gz.lock'); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

it('publishes a complete owner, admits one writer and releases only its own token', () => {
  const first = tryProfileCacheLock(lock, probe);
  expect(first.kind).toBe('acquired');
  const owner = JSON.parse(readFileSync(lock, 'utf8'));
  expect(owner.pid).toBe(process.pid); expect(owner.token).toBeTruthy();
  expect(readdirSync(dir)).toEqual(['fixture.json.gz.lock']);
  expect(tryProfileCacheLock(lock, probe).kind).toBe('busy');
  if (first.kind !== 'acquired') throw new Error('No lease');
  expect(first.release()).toBe(true); expect(first.release()).toBe(false);
  const second = tryProfileCacheLock(lock, probe);
  expect(second.kind).toBe('acquired');
  expect(JSON.parse(readFileSync(lock, 'utf8')).token).not.toBe(owner.token);
  expect(first.release()).toBe(false);
  if (second.kind === 'acquired') expect(second.release()).toBe(true);
});

it('recovers a dead legacy PID without altering any cache bytes and leaves no recovery files', () => {
  const cache = lock.slice(0, -5), payload = Buffer.from([31, 139, 1, 2, 3]);
  writeFileSync(cache, payload); writeFileSync(lock, String(deadPid));
  const lease = tryProfileCacheLock(lock, probe);
  expect(lease.kind).toBe('acquired'); expect(readFileSync(cache)).toEqual(payload);
  expect(readdirSync(dir).some((name) => name.includes('.reap.') || name.endsWith('.candidate'))).toBe(false);
  if (lease.kind === 'acquired') expect(lease.release()).toBe(true);
});

it('preserves active, reused and uncertain PIDs regardless of record age', () => {
  for (const raw of [String(process.pid), JSON.stringify({ version: 1, pid: process.pid, token: 'older-process', createdAt: '2000-01-01T00:00:00Z' })]) {
    writeFileSync(lock, raw);
    expect(tryProfileCacheLock(lock, () => 'alive').kind).toBe('busy'); expect(readFileSync(lock, 'utf8')).toBe(raw);
    expect(tryProfileCacheLock(lock, () => 'unknown').kind).toBe('busy'); expect(readFileSync(lock, 'utf8')).toBe(raw);
  }
});

it('fails closed on partial, invalid or oversized locks rather than deleting unknown ownership', () => {
  for (const raw of ['', '{"version":1,', '0', '-12', 'not-a-pid', 'x'.repeat(4097)]) {
    writeFileSync(lock, raw);
    expect(tryProfileCacheLock(lock, () => 'dead').kind).toBe('blocked'); expect(readFileSync(lock, 'utf8')).toBe(raw);
  }
});

it('rechecks the file generation and PID after winning the recovery guard', () => {
  writeFileSync(lock, String(deadPid));
  let probes = 0;
  const result = tryProfileCacheLock(lock, () => {
    probes++;
    if (probes === 1) { unlinkSync(lock); writeFileSync(lock, String(process.pid)); }
    return 'dead';
  });
  expect(result.kind).toBe('busy'); expect(readFileSync(lock, 'utf8')).toBe(String(process.pid));
  expect(readdirSync(dir)).toEqual(['fixture.json.gz.lock']);
  writeFileSync(lock, String(deadPid)); probes = 0;
  const recoveredPid = tryProfileCacheLock(lock, () => ++probes === 1 ? 'dead' : 'alive');
  expect(recoveredPid.kind).toBe('busy'); expect(readFileSync(lock, 'utf8')).toBe(String(deadPid));
});

it('preserves an active recovery guard and reports a dead recovery guard explicitly', () => {
  writeFileSync(lock, String(deadPid));
  const fingerprint = inspectProfileCacheLock(lock)!.fingerprint;
  const guard = `${lock}.reap.${fingerprint}`;
  writeFileSync(guard, JSON.stringify({ version: 1, pid: process.pid, token: 'reaper', createdAt: '2026-01-01' }));
  expect(tryProfileCacheLock(lock, probe).kind).toBe('busy'); expect(readFileSync(lock, 'utf8')).toBe(String(deadPid));
  writeFileSync(guard, String(deadPid));
  const interrupted = tryProfileCacheLock(lock, probe);
  expect(interrupted.kind).toBe('blocked');
  expect(interrupted.kind !== 'acquired' && interrupted.reason).toMatch(/recovery guard/);
  expect(readFileSync(lock, 'utf8')).toBe(String(deadPid));
});
