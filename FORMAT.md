# How the data is stored

For whoever needs to read this without Hotswap. Everything uses common standards: UTF-8 text, JSON, SQLite, SHA-256, HKDF and AES-256-GCM. You need `core/core.key`. Without it, the encrypted parts can't be read by anyone.

## Not encrypted

- `packs/`: tuning prompts and settings, as text and JSON
- `core/library/` and each project's `build/`: ordinary files
- `core/model.json`: the name of the model and its fingerprint. The fingerprint is SHA-256 over the raw SHA-256 digests of the model's files, in order
- `agents/NAME/agent.json`: the agent's name and its permanent ID, `uid`
- The large and portable libraries: ordinary files in `Kind/Topic/`. `catalogue.db` is SQLite, and `catalogue.csv` opens in any spreadsheet

## Encrypted

**A sealed box** is 12 bytes of nonce, then AES-256-GCM output (the data, then a 16-byte tag). Each has a label, given to AES-GCM as "additional data". With the wrong label it won't open.

**Keys**

1. `core/core.key` holds 32 bytes in base64.
2. HKDF-SHA256 (no salt, 32 bytes out) turns it into two keys: info `core-data` for the core's own data, and info `agent-keys` for unlocking agents.
3. `agents/NAME/key.enc` is a sealed box holding that agent's 32-byte key. It opens with the `agent-keys` key and the label `agent-key|UID`.

Below, OWNER is the agent's `uid`, or `core` for the core.

**Projects:** `projects/ID/project.enc` is a sealed box, label `OWNER|project|ID`. Inside is JSON with the title, brief and messages.

**Project files:** `projects/ID/files/NAME.enc` is a sealed box, label `OWNER|file`. Inside is the original file.

**Image descriptions:** `projects/ID/files/NAME.about` is a sealed box, label `OWNER|about`. Inside is JSON with the image's size and a description.

**Journal images:** `journal-images/IMAGEID.enc` is a sealed box, label `OWNER|journal-image|IMAGEID`. Inside is a WebP image. IMAGEID is its SHA-256.

**Memories and journals:** `memory.log` and `journal.log` have one JSON entry per line, with `id`, `time` and `box`, a sealed box in base64. The label is:

    OWNER|memory|ID|TIME|HASH        (or OWNER|journal|...)

HASH is the SHA-256, in lowercase hex, of the previous line without its line break, or of nothing for the first line. Inside is JSON:

- `text`: the entry
- `by`: `user`, `agent` or `app`
- `amends`: the entry it corrects, if any. The newest amendment is the current version
- `founding`: always in view (memory only)
- `images`: pictures kept with a journal entry, each with its `id` (the IMAGEID above), original `name`, size and description
- `source`: the guest it was learned with, if any

Lines are only ever added. If a line won't open, it was damaged or changed, but the lines around it can still be read.

## Example in Python

    import base64, hashlib, json
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    def unseal(key, box, label):
        return AESGCM(key).decrypt(box[:12], box[12:], label.encode())

    core = base64.b64decode(open("core/core.key").read())
    wrap = HKDF(hashes.SHA256(), 32, None, b"agent-keys").derive(core)
    uid = json.load(open("agents/NAME/agent.json"))["uid"]
    key = unseal(wrap, open("agents/NAME/key.enc", "rb").read(), "agent-key|" + uid)

    last = ""
    for line in open("agents/NAME/memory.log", encoding="utf-8").read().split("\n"):
        if line.strip():
            e = json.loads(line)
            label = f"{uid}|memory|{e['id']}|{e['time']}|{hashlib.sha256(last.encode()).hexdigest()}"
            print(e["id"], e["time"], json.loads(unseal(key, base64.b64decode(e["box"]), label)))
            last = line
