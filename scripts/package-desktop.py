"""Package the supplied Electron runtime; never includes Kaspena's old simulator/Steam layer."""
from pathlib import Path
import argparse, shutil, json, hashlib

p = argparse.ArgumentParser()
p.add_argument('--runtime', required=True, type=Path)
p.add_argument('--out', required=True, type=Path)
p.add_argument('--distribution', choices=['steam','legacy'], default='steam')
args = p.parse_args()
source = Path(__file__).resolve().parents[1]
runtime, out = args.runtime.resolve(), args.out.resolve()
if out == runtime or runtime in out.parents:
    raise SystemExit('Output must be separate from the original runtime')
if not (source/'dist/index.html').is_file():
    raise SystemExit('Run npm run build first')
if args.distribution == 'steam':
    manifest_path = source/'dist/distribution-manifest.json'
    if not manifest_path.is_file(): raise SystemExit('Steam manifest missing; run npm run build:steam')
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    if manifest.get('distribution') != 'steam' or manifest.get('generativeStory') is not False:
        raise SystemExit('Steam distribution policy is not enabled')
for name in ['THIRD-PARTY-NOTICES.txt','THIRD-PARTY-NOTICES.provenance.json']:
    expected = source/'public/legal'/name
    built = source/'dist/legal'/name
    if not expected.is_file() or not built.is_file() or expected.read_bytes() != built.read_bytes():
        raise SystemExit('Missing or stale third-party notices; run npm run build')
out.mkdir(parents=True, exist_ok=True)
names = ['chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll','ffmpeg.dll','icudtl.dat','libEGL.dll','libGLESv2.dll','LICENSE.electron.txt','LICENSES.chromium.html','resources.pak','snapshot_blob.bin','v8_context_snapshot.bin','vk_swiftshader_icd.json','vk_swiftshader.dll','vulkan-1.dll']
for name in names:
    source_file = runtime/name
    if name == 'LICENSE.electron.txt' and not source_file.exists(): source_file = runtime/'LICENSE'
    # ANGLE is built into recent official Electron distributions.
    if name in ['libEGL.dll', 'libGLESv2.dll'] and not source_file.exists(): continue
    shutil.copy2(source_file, out/name)
for name in ['dxcompiler.dll','dxil.dll','version']:
    if (runtime/name).is_file(): shutil.copy2(runtime/name,out/name)
executable = runtime/'Kaspena.exe'
if not executable.is_file(): executable=runtime/'BaseballTeam.exe'
if not executable.is_file(): executable=runtime/'electron.exe'
shutil.copy2(executable,out/'BaseballTeam.exe')
shutil.copytree(runtime/'locales',out/'locales',dirs_exist_ok=True)
app = out/'resources/app'
app.mkdir(parents=True,exist_ok=True)
shutil.copytree(source/'dist',app/'renderer',dirs_exist_ok=True)
# These unreferenced original PWA logos are not used by the native game.
for name in ['icon.svg','icon-180.png','icon-192.png','icon-512.png','manifest.webmanifest']:
    (app/'renderer'/name).unlink(missing_ok=True)
(app/'desktop').mkdir(exist_ok=True)
for name in ['main.cjs','preload.cjs','protocol.cjs','save-files.cjs','json-parts.mjs','messages.json']:
    shutil.copy2(source/'desktop'/name,app/'desktop'/name)
(app/'package.json').write_text(json.dumps({'name':'baseball-team-port','version':'0.2.0','private':True,'main':'desktop/main.cjs'},indent=2),encoding='utf-8')
receipt = {'runtime_source':str(runtime), 'executable_sha256':hashlib.sha256((out/'BaseballTeam.exe').read_bytes()).hexdigest(), 'original_game_removed':not (out/'resources/app.asar').exists(), 'renderer_sha256':hashlib.sha256((app/'renderer/index.html').read_bytes()).hexdigest(), 'save_location':'saves', 'simulation':'shared simulation with league profiles; presentation uses recorded game events'}
receipt['distribution'] = args.distribution
receipt['desktop_sha256'] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((app/'desktop').iterdir()) if p.is_file()}
receipt['electron_version'] = (runtime/'version').read_text().strip() if (runtime/'version').is_file() else '33.4.11'
(out/'package-receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'output':str(out),'renderer_bytes':(app/'renderer/index.html').stat().st_size,'original_game_removed':receipt['original_game_removed']}))
