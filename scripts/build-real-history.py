"""Build src/content/history/real-history.json: the real season records (wins, losses, ties, rank, champion and
runner-up) of the clubs the three leagues' fictional clubs stand for. Names never enter the file, only game club ids.

Sources (see docs/REAL-HISTORY.md): KBO and NPB season pages on Wikipedia (ko/en), MLB the Lahman database
(Teams.csv, 1901-2021) and the 2022-2025 season pages. Run: python scripts/build-real-history.py <raw-dir>
where <raw-dir> holds kbo-raw.txt, npb-raw.txt, mlb-2022-2025.txt and Teams.csv."""
import csv, json, sys, os

raw = sys.argv[1]
out = {'kbo': [], 'npb': [], 'mlb': []}

# KBO: YEAR|rank|id|W|L|T and YEAR|CHAMPION|id|RUNNERUP|id
kbo = {}
for line in open(os.path.join(raw, 'kbo-raw.txt'), encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#'): continue
    f = line.split('|')
    y = int(f[0]); season = kbo.setdefault(y, {'rows': {}, 'c': None, 'r': None})
    if f[1] == 'CHAMPION':
        season['c'] = f[2] or None; season['r'] = f[4] or None
    else:
        season['rows'][f[2]] = [f[2], int(f[3]), int(f[4]), int(f[5]), int(f[1])]
for y in sorted(kbo):
    s = kbo[y]
    out['kbo'].append({'y': y, 'rows': sorted(s['rows'].values(), key=lambda r: r[4]), 'c': s['c'], 'r': s['r']})

# NPB: YEAR|C|code:W-L-T,... (order = rank) and YEAR|JS|champ|runner
NPB = {'G': 'npb-c01', 'T': 'npb-c02', 'D': 'npb-c03', 'C': 'npb-c04', 'S': 'npb-c05', 'W': 'npb-c06',
       'H': 'npb-p01', 'B': 'npb-p02', 'L': 'npb-p03', 'E': 'npb-p04', 'M': 'npb-p05', 'F': 'npb-p06'}
npb = {}
for line in open(os.path.join(raw, 'npb-raw.txt'), encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#'): continue
    f = line.split('|')
    y = int(f[0]); season = npb.setdefault(y, {'rows': [], 'c': None, 'r': None})
    if f[1] == 'JS':
        season['c'] = NPB.get(f[2]); season['r'] = NPB.get(f[3])
        continue
    side = 'central' if f[1] == 'C' else 'pacific'
    for rank, cell in enumerate(f[2].split(','), 1):
        code, rec = cell.split(':'); w, l, t = map(int, rec.split('-'))
        if code in NPB: season['rows'].append([NPB[code], w, l, t, rank, side])
for y in sorted(npb):
    s = npb[y]
    out['npb'].append({'y': y, 'rows': s['rows'], 'c': s['c'], 'r': s['r']})

# MLB: Lahman franchise ids to the game's clubs.
MLB = {'BAL': 'mlb-bal', 'BOS': 'mlb-bos', 'NYY': 'mlb-nya', 'TBD': 'mlb-tb', 'TOR': 'mlb-tor', 'CHW': 'mlb-cha', 'CLE': 'mlb-cle',
       'DET': 'mlb-det', 'KCR': 'mlb-kc', 'MIN': 'mlb-min', 'HOU': 'mlb-hou', 'ANA': 'mlb-laa', 'OAK': 'mlb-sac', 'SEA': 'mlb-sea',
       'TEX': 'mlb-tex', 'ATL': 'mlb-atl', 'FLA': 'mlb-mia', 'NYM': 'mlb-nyn', 'PHI': 'mlb-phi', 'WSN': 'mlb-was', 'CHC': 'mlb-chn',
       'CIN': 'mlb-cin', 'MIL': 'mlb-mil', 'PIT': 'mlb-pit', 'STL': 'mlb-stl', 'ARI': 'mlb-ari', 'COL': 'mlb-col', 'LAD': 'mlb-lan',
       'SDP': 'mlb-sd', 'SFG': 'mlb-sf'}
mlb = {}
for r in csv.DictReader(open(os.path.join(raw, 'Teams.csv'), encoding='utf-8')):
    y = int(r['yearID'])
    if y < 1901 or r['lgID'] not in ('AL', 'NL') or r['franchID'] not in MLB: continue
    s = mlb.setdefault(y, {'rows': [], 'c': None, 'pennants': []})
    w, l, g = int(r['W']), int(r['L']), int(r['G'])
    side = r['lgID'].lower()
    s['rows'].append([MLB[r['franchID']], w, l, max(0, g - w - l), int(r['Rank']), side])
    if r['WSWin'] == 'Y': s['c'] = MLB[r['franchID']]
    if r['LgWin'] == 'Y': s['pennants'].append(MLB[r['franchID']])
for line in open(os.path.join(raw, 'mlb-2022-2025.txt'), encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#'): continue
    f = line.split('|'); y = int(f[0])
    s = mlb.setdefault(y, {'rows': [], 'c': None, 'pennants': []})
    if f[1] == 'WS':
        s['c'] = MLB[f[2]]; s['pennants'] = [MLB[x] for x in f[6].split(',')]
        continue
    s['rows'].append([MLB[f[3]], int(f[4]), int(f[5]), 0, 0, f[1].lower()])
for y in sorted(mlb):
    s = mlb[y]
    if y >= 2022:  # division ranks from the listed order within each division
        pass
    runner = next((p for p in s['pennants'] if p != s['c']), None) if s['c'] else None
    out['mlb'].append({'y': y, 'rows': s['rows'], 'c': s['c'], 'r': runner})
# 2022-2025: rank = order within (league, division) as listed.
div = {}
for line in open(os.path.join(raw, 'mlb-2022-2025.txt'), encoding='utf-8'):
    f = line.strip().split('|')
    if len(f) == 6 and f[1] in ('AL', 'NL'):
        key = (int(f[0]), f[1], f[2]); div[key] = div.get(key, 0) + 1
        season = next(x for x in out['mlb'] if x['y'] == int(f[0]))
        row = next(x for x in season['rows'] if x[0] == MLB[f[3]])
        row[4] = div[key]

# Checks: every club once per season, records non-negative.
for league, seasons in out.items():
    for s in seasons:
        ids = [r[0] for r in s['rows']]
        assert len(ids) == len(set(ids)), (league, s['y'], ids)
        assert all(r[1] >= 0 and r[2] >= 0 and r[3] >= 0 for r in s['rows']), (league, s['y'])
dest = os.path.join(os.path.dirname(__file__), '..', 'src', 'content', 'history', 'real-history.json')
os.makedirs(os.path.dirname(dest), exist_ok=True)
json.dump(out, open(dest, 'w', encoding='utf-8'), separators=(',', ':'))
print({k: (v[0]['y'], v[-1]['y'], len(v), sum(len(s['rows']) for s in v)) for k, v in out.items()}, os.path.getsize(dest))
