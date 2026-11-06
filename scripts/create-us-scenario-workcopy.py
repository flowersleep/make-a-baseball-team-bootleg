"""Create an isolated editing copy while the original history audit is running."""
from pathlib import Path
import argparse, hashlib, json, shutil

parser = argparse.ArgumentParser()
parser.add_argument('destination', type=Path)
args = parser.parse_args()
source = Path(__file__).resolve().parents[1]
target = args.destination.resolve()
if target.parent != source.parent or target == source or target.exists():
    raise SystemExit('Use a new sibling directory in the current work folder')
target.mkdir()
roots = {'src', 'public', 'desktop', 'scripts', 'tests', 'docs', 'data'}
excluded = {'node_modules', '.git', 'screenshots', 'saves', '__pycache__', '.cache'}
manifest = {'source': str(source), 'destination': str(target), 'files': []}
for file in sorted(source.rglob('*')):
    relative = file.relative_to(source)
    if not file.is_file() or excluded.intersection(relative.parts) or file.name.startswith('.env'):
        continue
    if len(relative.parts) > 1 and relative.parts[0] not in roots:
        continue
    destination = target / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(file, destination)
    digest = hashlib.sha256(file.read_bytes()).hexdigest()
    assert hashlib.sha256(destination.read_bytes()).hexdigest() == digest
    manifest['files'].append({'path': relative.as_posix(), 'sha256': digest})
(target / 'WORKCOPY-BASELINE.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
print(json.dumps({'destination': str(target), 'verifiedFiles': len(manifest['files']), 'runtimeCopied': False}))
