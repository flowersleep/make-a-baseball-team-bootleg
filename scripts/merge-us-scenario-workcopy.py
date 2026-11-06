"""Merge a reviewed editing copy after its original history run has stopped.

Existing files must match the recorded baseline or the candidate exactly.
This never removes files or overwrites unrelated newer primary changes.
"""
from pathlib import Path
import argparse, hashlib, json, shutil

parser = argparse.ArgumentParser()
parser.add_argument('--apply', action='store_true')
parser.add_argument('--require-chain', type=Path)
args = parser.parse_args()
candidate = Path(__file__).resolve().parents[1]
manifest = json.loads((candidate/'WORKCOPY-BASELINE.json').read_text(encoding='utf-8'))
primary = Path(manifest['source']).resolve()
if primary.parent != candidate.parent or primary == candidate:
    raise SystemExit('Unexpected source or destination')
run = json.loads((primary.parent/'audits/us-initializer-current-20261030-0839/run-receipt.json').read_text())
if not (run.get('passed') and run.get('sourceUnchanged') and run.get('exitCode') == 0):
    raise SystemExit('The original source history run has not completed successfully')
if args.require_chain:
    chain = json.loads(args.require_chain.read_text(encoding='utf-8'))
    if not (chain.get('endedAt') and chain.get('runtimeUnchanged') and chain.get('sourceUnchanged')):
        raise SystemExit('The required gameplay audit has not stopped with unchanged sources')
baseline = {r['path']:r['sha256'] for r in manifest['files']}
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
roots = {'src', 'tests', 'scripts'}
paths = [p for root in roots for p in (candidate/root).rglob('*') if p.is_file() and '__pycache__' not in p.parts]
paths.append(candidate/'vite.config.ts')
changes = []
for p in sorted(paths):
    rel = p.relative_to(candidate).as_posix()
    sha = digest(p)
    if baseline.get(rel) == sha:
        continue
    dest = primary/rel
    if dest.exists() and digest(dest) not in {baseline.get(rel), sha}:
        raise SystemExit('Primary has independent changes: '+rel)
    changes.append({'path':rel, 'before':digest(dest) if dest.exists() else None, 'after':sha})
report = {'candidate':str(candidate),'primary':str(primary),'applied':args.apply,'files':changes}
if args.apply:
    for row in changes:
        dest = primary/row['path']
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not dest.exists() or digest(dest) != row['after']:
            shutil.copy2(candidate/row['path'], dest)
        assert digest(dest) == row['after']
    (candidate/'WORKCOPY-MERGE.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
