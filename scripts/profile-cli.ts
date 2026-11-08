import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { combineProfileTotals, profileRates, assessProfileRates } from './profile-metrics';
import type { ProfileStudyReport } from './profile-study';
import targets from './data/profile-calibration-targets.json';

export type ProfileCliLeague = 'kbo' | 'npb' | 'mlb';
export function profileLeagueArgument(args: readonly string[]): ProfileCliLeague | undefined {
  const at = args.indexOf('--league'), value = at >= 0 ? args[at + 1] : args.find(x => x.startsWith('--league='))?.slice(9);
  if (value === undefined && at < 0) return undefined;
  if (!['kbo', 'npb', 'mlb'].includes(value ?? '')) throw new Error('--league requires kbo, npb or mlb');
  return value as ProfileCliLeague;
}
export function parseProfileCli(mode: 'calibrate' | 'balance', args: readonly string[]) {
  const league = profileLeagueArgument(args);
  if (!league) throw new Error('A profile study requires --league');
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!;
    if (!flag.startsWith('--')) throw new Error(`Unexpected argument: ${flag}`);
    const equal = flag.indexOf('='), key = equal < 0 ? flag : flag.slice(0, equal);
    if (!['--league', '--seeds', '--seasons', '--jobs', '--output', '--prefix', '--fresh'].includes(key)) throw new Error(`Unknown option: ${key}`);
    const value = key === '--fresh' ? 'true' : equal < 0 ? args[++i] : flag.slice(equal + 1);
    if (!value || value.startsWith('--') || flags.has(key)) throw new Error(`Invalid or duplicate option: ${key}`);
    flags.set(key, value);
  }
  const integer = (key: string, fallback: number) => {
    const n = Number(flags.get(key) ?? fallback);
    if (!Number.isSafeInteger(n) || n < 1 || n > 100) throw new Error(`${key} must be between 1 and 100`);
    return n;
  };
  return { mode, league, seeds: integer('--seeds', 3), seasons: integer('--seasons', mode === 'balance' ? 10 : 1), jobs: Math.min(3, integer('--jobs', 1)),
    output: resolve(flags.get('--output') ?? join('.balance', 'profiles', league, mode)),
    prefix: flags.get('--prefix') ?? 'league-balance', fresh: flags.has('--fresh') };
}
export function profileStudySourceHash(root: string): string {
  const hash = createHash('sha256').update(process.version);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else hash.update(file.slice(root.length)).update(readFileSync(file));
    }
  };
  walk(join(root, 'src'));
  return hash.digest('hex').slice(0, 20);
}
export async function runProfileCli(mode: 'calibrate' | 'balance', args: readonly string[]): Promise<void> {
  const options = parseProfileCli(mode, args), root = process.cwd(), hash = profileStudySourceHash(root);
  mkdirSync(options.output, { recursive: true });
  const bundle = join(options.output, 'profile-runner.mjs');
  await build({ entryPoints: [join(root, 'scripts/profile-runner.ts')], outfile: bundle, bundle: true,
    platform: 'node', format: 'esm', target: 'node22',
    define: { 'import.meta.env': '{"VITEST":true,"DEV":false,"PROD":false,"VITE_LEAGUES":"npb,mlb"}', '__STEAM_DISTRIBUTION__': 'false' },
    banner: { js: "import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);" } });
  const reports: ProfileStudyReport[] = [];
  let failed = false;
  let next = 1;
  const worker = async () => { for (;;) {
    const number = next++;
    if (number > options.seeds) return;
    const config = { ...options, number, hash, root };
    const configFile = join(options.output, `config-${number}.json`);
    writeFileSync(configFile, JSON.stringify(config));
    const exit = await new Promise<number>(resolveCode => {
      const child = spawn(process.execPath, ['--max-old-space-size=12288', bundle, configFile], { stdio: 'inherit' });
      child.on('error', error => { console.error(error); resolveCode(1); });
      child.on('close', code => resolveCode(code ?? 1));
    });
    failed ||= exit !== 0;
    const file = join(options.output, `run-${number}.json`);
    if (existsSync(file)) reports.push(JSON.parse(readFileSync(file, 'utf8')) as ProfileStudyReport);
  } };
  await Promise.all(Array.from({ length: Math.min(options.jobs, options.seeds) }, worker));
  reports.sort((a, b) => a.seed.localeCompare(b.seed));
  const annual = reports.flatMap(r => r.annual), totals = combineProfileTotals(annual.map(r => r.totals));
  const actual = profileRates(totals);
  const target = options.league === 'kbo' ? undefined : targets[options.league].targets;
  const comparison = target ? assessProfileRates(actual, target) : [];
  if (options.league === 'npb') comparison.push({ metric: 'pitcherAVG', expected: .12,
    measured: actual.pitcherAVG ?? null, tolerance: .02,
    passed: actual.pitcherAVG !== null && actual.pitcherAVG !== undefined && actual.pitcherAVG >= .1 && actual.pitcherAVG <= .14 });
  const concentration = reports.map(run => {
    const titles: Record<string, number> = {};
    for (const row of run.annual) if (row.champion) titles[row.champion] = (titles[row.champion] ?? 0) + 1;
    return { seed: run.seed, titles, fiveOrMore: Object.values(titles).some(n => n >= 5) };
  });
  const summary = { ...options, sourceHash: hash, runs: reports.length, completed: reports.filter(r => r.status === 'complete').length,
    totals, actual, comparison, concentration, reports: reports.map(({ seed, status, rosterChecks, error, negativeCash }) => ({ seed, status, rosterChecks, error, negativeCash })) };
  writeFileSync(join(options.output, 'summary.json'), JSON.stringify(summary, null, 2));
  console.table(comparison.length ? comparison : actual);
  console.log(`${summary.completed}/${options.seeds} completed; ${annual.length} seasons; ${totals.games} regular games`);
  if (failed || reports.length !== options.seeds || comparison.some(row => row.passed === false)) process.exitCode = 1;
}
