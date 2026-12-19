#!/usr/bin/env python3
"""Build step for English Daily.

Run before every push:
    python3 scripts/build.py

It writes precache.json (everything the service worker should keep for offline)
and stamps sw.js with a version hash so devices pick up the new cache.
Adding a day is a data change: drop the JSON in data/days, add it to
data/index.json, add the audio under audio/<day-id>/, then run this script.
"""
import hashlib
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INCLUDE = {'.html', '.css', '.js', '.json', '.mp3', '.wav', '.woff2', '.png', '.svg', '.webmanifest'}
SKIP_DIRS = {'.git', 'scripts', 'node_modules'}
SKIP_FILES = {'precache.json'}


def walk():
    files = []
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for n in names:
            if n in SKIP_FILES or n.startswith('.'):
                continue
            rel = os.path.relpath(os.path.join(base, n), ROOT).replace(os.sep, '/')
            if os.path.splitext(n)[1].lower() in INCLUDE:
                files.append(rel)
    return sorted(files)


def main():
    files = walk()
    precache = ['./' + f for f in files if f != 'index.html']
    precache.insert(0, './index.html')

    with open(os.path.join(ROOT, 'precache.json'), 'w', encoding='utf-8') as f:
        json.dump(precache, f, indent=0)
        f.write('\n')

    h = hashlib.md5()
    for rel in files:
        p = os.path.join(ROOT, rel)
        h.update(rel.encode())
        h.update(str(os.path.getsize(p)).encode())
    version = h.hexdigest()[:10]

    sw_path = os.path.join(ROOT, 'sw.js')
    sw = open(sw_path, encoding='utf-8').read()
    sw = re.sub(r"const VERSION = '[^']*';", "const VERSION = '%s';" % version, sw)
    open(sw_path, 'w', encoding='utf-8').write(sw)

    audio = len([f for f in files if f.endswith('.mp3')])
    print('precache: %d files · audio: %d · version %s' % (len(precache), audio, version))


if __name__ == '__main__':
    main()
