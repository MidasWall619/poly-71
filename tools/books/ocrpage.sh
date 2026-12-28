#!/bin/bash
# ocrpage.sh <pdf> <page> <outdir> <lang>: one page to text, skipped if done
pdf="$1"; pg="$2"; out="$3"; lang="${4:-eng}"; f=$(printf "%s/p%04d.txt" "$out" "$pg")
[ -s "$f" ] && exit 0
tmp=$(mktemp -d); pdftoppm -f "$pg" -l "$pg" -r 200 -gray "$pdf" "$tmp/x" 2>/dev/null
img=$(ls "$tmp"/x* 2>/dev/null | head -1); if [ -n "$img" ]; then tesseract "$img" "$tmp/o" --psm 6 -l "$lang" >/dev/null 2>&1; cp "$tmp/o.txt" "$f.part" 2>/dev/null && mv "$f.part" "$f"; fi; rm -rf "$tmp"
[ -s "$f" ] || echo "" > "$f"
