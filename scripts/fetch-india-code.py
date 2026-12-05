#!/usr/bin/env python3
"""Rebuilds src/lib/legal/statute-data/index.json from India Code (indiacode.gov.in, the official database).
India Code keeps every section of a central Act as its own record, with the section number and official heading.
Usage: python3 scripts/fetch-india-code.py            (all Acts below)
       python3 scripts/fetch-india-code.py nia bns   (some of them)
Needs network access to indiacode.gov.in. It stops without writing if an Act looks incomplete (a gap in its numbering,
a duplicate, a record from another Act or a State). After a run, compare the printed counts with the official Act."""
import json, re, subprocess, sys, urllib.parse, datetime, pathlib

API = 'https://indiacode.gov.in/server/api'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'src/lib/legal/statute-data/index.json'
# key: (name, year, aliases, India Code act_id of the CENTRAL Act). The id is on every section record of the Act.
ACTS = {
    'nia': ('Negotiable Instruments Act', 1881, ['NI Act'], 'AC_CEN_2_33_00042_00042_1523271998701'),
    'bns': ('Bharatiya Nyaya Sanhita', 2023, [], 'AC_CEN_5_23_00048_2023-45_1719292564123'),
    'bnss': ('Bharatiya Nagarik Suraksha Sanhita', 2023, [], 'AC_CEN_5_23_00049_202346_1719552320687'),
    'bsa': ('Bharatiya Sakshya Adhiniyam', 2023, [], 'AC_CEN_5_23_00049_2023-47_1719292804654'),
    'cpc': ('Code of Civil Procedure', 1908, [], 'AC_CEN_3_20_00051_190805_1523340333624'),
}

def get(url):
    for _ in range(3):
        out = subprocess.run(['curl', '-sL', '-m', '90', url], capture_output=True, text=True).stdout
        try: return json.loads(out)
        except ValueError: pass
    sys.exit('Could not read ' + url)

def md(item, key):
    return ((item['metadata'].get(key) or [{}])[0]).get('value')

def sections(act_id):
    rows, page = [], 0
    while True:
        q = urllib.parse.urlencode({'query': f'dc.identifier.act_id:{act_id}', 'dsoType': 'ITEM', 'size': 100, 'page': page})
        d = get(f'{API}/discover/search/objects?{q}')['_embedded']['searchResult']
        rows += [o['_embedded']['indexableObject'] for o in d['_embedded']['objects']]
        page += 1
        if page >= d['page']['totalPages']: return [r for r in rows if md(r, 'dc.identifier.collection') == 'SECTION']

def build(key):
    name, year, aliases, act_id = ACTS[key]
    rows = sections(act_id)
    full = f'{name}, {year}'.lower()
    stray = [r['name'] for r in rows if md(r, 'dc.identifier.state_name') != 'CENTRAL' or (md(r, 'dc.identifier.act_name') or '').lower().replace('the ', '', 1).strip() != full]
    nums = [md(r, 'dc.identifier.section_number').strip().upper() for r in rows]
    dup = sorted({n for n in nums if nums.count(n) > 1})
    plain = {int(re.match(r'\d+', n).group()) for n in nums if re.match(r'\d+', n)}
    gaps = [i for i in range(1, max(plain, default=0) + 1) if i not in plain]
    if not rows or stray or dup or gaps:
        sys.exit(f'{full}: not written. sections={len(rows)} other-act-or-state={stray[:3]} duplicates={dup[:5]} gaps={gaps[:10]}')
    prov = {n: r['name'].strip() for n, r in zip(nums, rows)}
    print(f'{name}, {year}: {len(prov)} sections, numbered 1 to {max(plain)}, no gaps or duplicates.')
    return {'name': name, 'year': year, 'aliases': aliases, 'unit': 'section', 'source': 'indiacode.gov.in',
            'retrievedOn': datetime.date.today().isoformat(), 'provisions': dict(sorted(prov.items(), key=lambda kv: (int(re.match(r'\d+', kv[0]).group()), kv[0])))}

if __name__ == '__main__':
    keys = sys.argv[1:] or list(ACTS)
    built = {k: build(k) for k in keys}
    old = json.loads(OUT.read_text()) if OUT.exists() else []
    keep = [e for e in old if not any(e['name'] == b['name'] and e['year'] == b['year'] for b in built.values())]
    OUT.write_text(json.dumps(keep + list(built.values()), ensure_ascii=False, indent=1) + '\n')
    print('Wrote', OUT)
