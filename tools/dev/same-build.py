#!/usr/bin/env python3
"""Compares two builds of the app, ignoring the content hashes in chunk file names and the kernel's cache key. Prints the chunks whose
contents differ; nothing if the builds behave the same.
    python3 tools/dev/same-build.py <dist-before> <dist-after>"""
import os, re, sys
H = re.compile(r'-[A-Za-z0-9_-]{8}(\.(?:js|css|mjs|wasm))')
def load(d):
    out = {}
    for root, _, fs in os.walk(d):
        for f in fs:
            p = os.path.join(root, f); key = H.sub(r'-#\1', os.path.relpath(p, d))
            data = open(p, 'rb').read()
            if f.endswith(('.js', '.html', '.css', '.mjs')):
                text = H.sub(r'-#\1', data.decode('utf8', 'replace'))
                text = re.sub(r'`[0-9a-f]{16}(\||`)', r'`KERNEL_BUILD\1', text)  # the kernel's cache key: a hash of the source text
                data = text.encode()
            out.setdefault(key, []).append(data)
    return out
a, b = load(sys.argv[1]), load(sys.argv[2])
diff = sorted(k for k in set(a) | set(b) if sorted(a.get(k, [])) != sorted(b.get(k, [])))
for k in diff: print('differs:', k)
print('same build' if not diff else f'{len(diff)} files differ')
sys.exit(1 if diff else 0)
