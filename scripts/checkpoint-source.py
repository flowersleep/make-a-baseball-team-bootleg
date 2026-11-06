"""Create a recoverable source checkpoint, excluding runtime caches and user saves."""
from pathlib import Path
from datetime import datetime
import hashlib
import json
import zipfile

source = Path(__file__).resolve().parents[1]
out = source.parents[1] / 'outputs' / 'source-checkpoints'
out.mkdir(parents=True, exist_ok=True)
stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
archive = out / f'Baseball-Team-Source-Checkpoint-{stamp}.zip'
roots = {'src', 'public', 'desktop', 'scripts', 'tests', 'docs', 'data'}
excluded = {'node_modules', '.git', 'screenshots', 'saves', '__pycache__', '.cache'}
files = sorted(p for p in source.rglob('*') if p.is_file()
               and not excluded.intersection(p.relative_to(source).parts)
               and not p.name.startswith('.env')
               and (len(p.relative_to(source).parts) == 1 or p.relative_to(source).parts[0] in roots))
manifest = {'kind': 'incomplete-source-checkpoint', 'createdAt': datetime.now().isoformat(),
            'notReleaseComplete': True, 'files': []}
with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as target:
    for p in files:
        name = p.relative_to(source).as_posix()
        data = p.read_bytes()
        target.writestr('Steam-Source/' + name, data)
        manifest['files'].append({'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    target.writestr('CHECKPOINT-MANIFEST.json', json.dumps(manifest, ensure_ascii=False, indent=2))
with zipfile.ZipFile(archive) as check:
    for row in manifest['files']:
        assert hashlib.sha256(check.read('Steam-Source/' + row['path'])).hexdigest() == row['sha256']
receipt = {'archive': str(archive), 'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
           'bytes': archive.stat().st_size, 'files': len(files), 'allEntriesVerified': True,
           'kind': 'incomplete-source-checkpoint'}
archive.with_suffix('.receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(receipt, ensure_ascii=False))
