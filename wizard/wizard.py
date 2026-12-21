"""AgentOS wizard: shrinks a model to 4-bit, and writes AgentOS to a drive.

Start it with the launcher for your computer (see README.md), then use the page it opens.
It needs the internet only to fetch llama.cpp's tools and the AgentOS image.
"""
import hashlib, json, lzma, os, re, secrets, shutil, signal, subprocess, sys, tarfile
import threading, urllib.request, webbrowser, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
TOOLS, IMAGES = HERE / "tools", HERE / "images"
WIN, MAC = os.name == "nt", sys.platform == "darwin"
PORT, TOKEN = 7788, secrets.token_urlsafe(24)
REPO = "MidasWall619/poly-71"
CHUNK = 4 << 20
TEST = os.environ.get("WIZARD_TEST") == "1"   # lets the tests use loop devices as drives
ASSETS = {"win": r"bin-win-cpu-x64\.zip$", "mac": r"bin-macos-arm64\.(zip|tar\.gz)$", "linux": r"bin-ubuntu-x64\.(zip|tar\.gz)$"}

job = {"name": "", "lines": [], "pct": None, "done": None, "error": ""}
lock, proc, stop = threading.Lock(), [None], [False]


class Stop(Exception):
    pass


def say(text):
    text = text.rstrip()
    if text:
        job["lines"] = (job["lines"] + [text])[-300:]


def gb(n):
    return f"{n / 1e9:.1f} GB"


def mine(*paths):
    """Running with sudo makes files belong to the administrator. Give them back."""
    uid, gid = os.environ.get("SUDO_UID"), os.environ.get("SUDO_GID")
    if WIN or not uid:
        return
    for p in paths:
        p = Path(p)
        if not p.exists():
            continue
        for q in [p, *(p.rglob("*") if p.is_dir() else [])]:
            try:
                os.lchown(q, int(uid), int(gid))
            except OSError:
                pass


def get(url, accept="application/json"):
    req = urllib.request.Request(url, headers={"User-Agent": "agentos-wizard", "Accept": accept})
    return urllib.request.urlopen(req, timeout=60)


def download(url, dest, size=0):
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".part")
    with get(url, "application/octet-stream") as r, open(tmp, "wb") as f:
        size = size or int(r.headers.get("Content-Length") or 0)
        done = 0
        while b := r.read(CHUNK):
            if stop[0]:
                raise Stop
            f.write(b)
            done += len(b)
            job["pct"] = done / size if size else None
    os.replace(tmp, dest)
    return dest


def run(cmd, cwd=None):
    """Runs a tool, shows its output, and lets Stop end it."""
    say("$ " + " ".join(str(c) for c in cmd))
    kw = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if WIN else {"start_new_session": True}
    p = subprocess.Popen([str(c) for c in cmd], cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kw)
    proc[0], buf = p, b""
    while True:
        b = p.stdout.read1(65536) if hasattr(p.stdout, "read1") else p.stdout.read(4096)
        if not b:
            break
        buf += b
        *parts, buf = re.split(rb"[\r\n]", buf)
        for part in parts:
            line = part.decode("utf-8", "replace")
            m = re.search(r"\[\s*(\d+)/\s*(\d+)\]", line) or re.search(r"(\d+)%\|", line)
            if m:
                job["pct"] = int(m[1]) / int(m[2]) if m.lastindex == 2 else int(m[1]) / 100
                if "%|" in line:
                    continue
            say(line)
    code = p.wait()
    proc[0] = None
    if stop[0]:
        raise Stop
    if code:
        raise RuntimeError(f"{Path(str(cmd[0])).name} stopped with an error (code {code}). The lines above say why.")


def start(name, work):
    if not lock.acquire(blocking=False):
        raise ValueError(f"Already busy: {job['name']}.")
    stop[0] = False
    job.update(name=name, lines=[], pct=None, done=None, error="")

    def go():
        try:
            job["done"] = work()
        except Stop:
            job["error"] = "Stopped."
        except Exception as e:
            job["error"] = str(e)
        finally:
            job["name"], job["pct"] = "", None
            lock.release()
    threading.Thread(target=go, daemon=True).start()


# ---------- shrinking ----------
def inspect(path):
    p = Path(path).expanduser()
    if p.is_file() and p.suffix.lower() == ".gguf":
        files = [p]
    elif p.is_dir() and (p / "config.json").is_file() and any(p.glob("*.safetensors")):
        size = sum(f.stat().st_size for f in p.glob("*.safetensors"))
        return {"kind": "hf", "path": str(p), "size": size, "name": p.name, "note": "Hugging Face files (.safetensors)"}
    elif p.is_dir():
        files = sorted(f for f in p.glob("*.gguf") if "mmproj" not in f.name.lower())
    else:
        raise ValueError("That isn't a model folder or a .gguf file.")
    if not files:
        raise ValueError("No model was found there: no .safetensors files with a config.json, and no .gguf file.")
    first = next((f for f in files if re.search(r"-0*1-of-\d+\.gguf$", f.name)), files[0])
    m = re.match(r"(.*)-\d+-of-(\d+)\.gguf$", first.name)
    parts = [first.with_name(f"{m[1]}-{n:05d}-of-{m[2]}.gguf") for n in range(1, int(m[2]) + 1)] if m else [first]
    missing = [x.name for x in parts if not x.exists()]
    if missing:
        raise ValueError("Some parts of this model are missing: " + ", ".join(missing))
    name = re.sub(r"(-\d+-of-\d+)?\.gguf$", "", first.name)
    note = "Already 4-bit or smaller, so there's nothing to gain." if re.search(r"(?i)(q[234]_|iq[1-4])", name) else ""
    return {"kind": "gguf", "path": str(first), "size": sum(x.stat().st_size for x in parts), "name": name, "note": note or ".gguf file"}


def llama_tools(need_convert):
    """Fetches llama.cpp's own ready-made tools, once, into the tools folder."""
    say("Looking up the newest llama.cpp release")
    with get("https://api.github.com/repos/ggml-org/llama.cpp/releases/latest") as r:
        rel = json.load(r)
    tag, where = rel["tag_name"], "win" if WIN else "mac" if MAC else "linux"
    home = TOOLS / tag
    exe = next(home.rglob("llama-quantize.exe" if WIN else "llama-quantize"), None) if home.exists() else None
    if not exe:
        asset = next((a for a in rel["assets"] if re.search(ASSETS[where], a["name"])), None)
        if not asset:
            raise RuntimeError(f"llama.cpp {tag} has no ready-made tools for this computer. Get them from "
                               "https://github.com/ggml-org/llama.cpp/releases, or on a Mac run: brew install llama.cpp")
        say(f"Downloading {asset['name']} ({gb(asset['size'])})")
        arch = download(asset["browser_download_url"], home / asset["name"], asset["size"])
        (zipfile.ZipFile(arch) if arch.suffix == ".zip" else tarfile.open(arch)).extractall(home / "bin")
        arch.unlink()
        exe = next((home / "bin").rglob("llama-quantize.exe" if WIN else "llama-quantize"), None)
        if not exe:
            raise RuntimeError("The download didn't contain llama-quantize.")
        if not WIN:
            for f in exe.parent.iterdir():
                f.chmod(0o755)
    script = None
    if need_convert:
        src = home / "src"
        script = next(src.rglob("convert_hf_to_gguf.py"), None) if src.exists() else None
        if not script:
            say(f"Downloading llama.cpp's conversion script for {tag}")
            z = download(f"https://codeload.github.com/ggml-org/llama.cpp/zip/refs/tags/{tag}", home / "src.zip")
            zipfile.ZipFile(z).extractall(src)
            z.unlink()
            script = next(src.rglob("convert_hf_to_gguf.py"))
        venv = TOOLS / "python"
        py = venv / ("Scripts/python.exe" if WIN else "bin/python")
        if not (venv / f"ready-{tag}").exists():
            say("Installing what the conversion script needs. The first time, this downloads about 1 GB.")
            if not py.exists():
                run([sys.executable, "-m", "venv", venv])
            run([py, "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r",
                 script.parent / "requirements" / "requirements-convert_hf_to_gguf.txt"])
            (venv / f"ready-{tag}").touch()
        script = (py, script)
    mine(TOOLS)
    return exe, script


def shrink(src, out_dir, keep_big):
    info, out_dir = inspect(src), Path(out_dir).expanduser()
    if not out_dir.is_dir():
        raise ValueError("The folder for the result doesn't exist.")
    big = out_dir / f"{info['name']}-BF16.gguf"
    small = out_dir / f"{info['name']}-Q4_K_M.gguf"
    if small.exists():
        raise ValueError(f"{small.name} is already there. Move or rename it first.")
    need = info["size"] * (1.35 if info["kind"] == "hf" else 0.4) + 5e9
    free = shutil.disk_usage(out_dir).free
    if free < need:
        raise ValueError(f"Not enough space there: this needs about {gb(need)}, and {gb(free)} is free.")
    exe, convert = llama_tools(info["kind"] == "hf")
    if info["kind"] == "hf":
        say("Step 1 of 2: turning the model into one full-size .gguf file. Expect an hour or more.")
        job["pct"] = 0
        run([convert[0], convert[1], info["path"], "--outtype", "bf16", "--outfile", big])
        source = big
    else:
        source = Path(info["path"])
    say(("Step 2 of 2: " if info["kind"] == "hf" else "") + "shrinking it to 4-bit (Q4_K_M)")
    job["pct"] = 0
    extra = ["--allow-requantize"] if re.search(r"(?i)q[5-8]_", source.name) else []
    run([exe, *extra, source, small, "Q4_K_M"])
    with open(small, "rb") as f:
        if f.read(4) != b"GGUF":
            raise RuntimeError("The 4-bit file wasn't made properly.")
    if info["kind"] == "hf" and not keep_big:
        big.unlink()
        say(f"Removed the in-between file {big.name}. Your original model is untouched.")
    mine(small, big)
    return f"Done: {small} ({gb(small.stat().st_size)}). Copy it to an exFAT USB drive and add it in AgentOS."


# ---------- the image ----------
def newest_image():
    with get(f"https://api.github.com/repos/{REPO}/releases?per_page=30") as r:
        for rel in json.load(r):
            assets = {a["name"]: a for a in rel["assets"]}
            if rel["tag_name"].startswith("agentos-") and "agentos.img.xz" in assets and not rel["draft"]:
                return rel["tag_name"], assets
    raise RuntimeError("No AgentOS release was found on GitHub yet.")


def fetch_image():
    tag, assets = newest_image()
    dest = IMAGES / tag / "agentos.img.xz"
    want = get(assets["agentos.img.xz.sha256"]["browser_download_url"], "*/*").read().decode().split()[0]
    if dest.exists() and sha256(dest) == want:
        return f"{tag} is already downloaded and checked: {dest}"
    say(f"Downloading AgentOS {tag} ({gb(assets['agentos.img.xz']['size'])})")
    download(assets["agentos.img.xz"]["browser_download_url"], dest, assets["agentos.img.xz"]["size"])
    say("Checking the download")
    if sha256(dest) != want:
        dest.unlink()
        raise RuntimeError("The download was damaged, so it was removed. Try again.")
    mine(IMAGES)
    return f"Downloaded and checked: {dest}"


def sha256(f):
    h = hashlib.sha256()
    with open(f, "rb") as s:
        while b := s.read(CHUNK):
            h.update(b)
    return h.hexdigest()


# ---------- drives ----------
def sh(*cmd):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=60)


def ps(script):
    r = sh("powershell", "-NoProfile", "-NonInteractive", "-Command", script)
    if r.returncode:
        raise RuntimeError(r.stderr.strip() or "PowerShell failed.")
    return r.stdout


def drives():
    """Every whole drive, with the ones that hold this computer's own system marked."""
    out = []
    if WIN:
        raw = json.loads(ps("Get-Disk | Select-Object Number,FriendlyName,SerialNumber,Size,BusType,IsBoot,IsSystem | ConvertTo-Json -Compress") or "[]")
        for d in raw if isinstance(raw, list) else [raw]:
            out.append({"id": str(d["Number"]), "path": rf"\\.\PhysicalDrive{d['Number']}", "name": (d["FriendlyName"] or "Drive").strip(),
                        "serial": (d["SerialNumber"] or "").strip(), "size": int(d["Size"]), "bus": str(d["BusType"]),
                        "system": bool(d["IsBoot"] or d["IsSystem"])})
    elif MAC:
        import plistlib
        boot = plistlib.loads(sh("diskutil", "info", "-plist", "/").stdout.encode()).get("ParentWholeDisk")
        disks = plistlib.loads(sh("diskutil", "list", "-plist", "physical").stdout.encode()).get("WholeDisks", [])
        for d in disks:
            i = plistlib.loads(sh("diskutil", "info", "-plist", d).stdout.encode())
            out.append({"id": d, "path": f"/dev/r{d}", "name": i.get("MediaName", "Drive").strip(), "serial": i.get("DiskUUID", ""),
                        "size": int(i.get("TotalSize") or i.get("Size") or 0), "bus": i.get("BusProtocol", ""),
                        "system": d == boot or bool(i.get("Internal"))})
    else:
        tree = json.loads(sh("lsblk", "-J", "-b", "-o", "NAME,PATH,SIZE,MODEL,SERIAL,TRAN,TYPE,MOUNTPOINTS").stdout)
        own = {"/", "/boot", "/boot/efi", "/usr", "/var", "/home", "[SWAP]"}

        def mounts(n):
            return [m for m in n.get("mountpoints") or [] if m] + [m for c in n.get("children", []) for m in mounts(c)]
        for d in tree["blockdevices"]:
            if d["type"] != "disk" and not (TEST and d["type"] == "loop"):
                continue
            out.append({"id": d["path"], "path": d["path"], "name": (d.get("model") or d["name"]).strip(), "serial": (d.get("serial") or "").strip(),
                        "size": int(d["size"]), "bus": d.get("tran") or "", "system": bool(own & set(mounts(d))), "mounts": mounts(d)})
    for d in out:
        d["gb"] = round(d["size"] / 1e9)
    return [d for d in out if d["size"] >= 1e9]


def flash(image, drive_id, typed_gb):
    image = Path(image).expanduser()
    if not image.is_file() or not re.search(r"\.img(\.xz)?$", image.name):
        raise ValueError("Choose an AgentOS image file (.img.xz or .img).")
    first = next((d for d in drives() if d["id"] == drive_id), None)
    if not first or first["system"]:
        raise ValueError("That drive can't be written: it isn't there, or this computer runs from it.")
    if str(typed_gb).strip() != str(first["gb"]):
        raise ValueError(f"To confirm, type the drive's size exactly: {first['gb']}")
    if first["size"] < 16e9:
        raise ValueError("That drive is smaller than 16 GB, too small for AgentOS.")

    def same():  # the drive list can change while you read it, so check again right before erasing
        now = next((d for d in drives() if d["id"] == drive_id), None)
        if not now or now["system"] or (now["name"], now["serial"], now["size"]) != (first["name"], first["serial"], first["size"]):
            raise RuntimeError("The drives changed since you chose. Nothing was written. Look at the list again.")
    same()
    say(f"Writing AgentOS to {first['name']}, {gb(first['size'])}. Everything on it is being replaced.")
    prepare(first)
    raw = open(image, "rb")
    total_in = image.stat().st_size
    src = lzma.LZMAFile(raw) if image.suffix == ".xz" else raw
    h, written = hashlib.sha256(), 0
    dev = open(first["path"], "r+b", buffering=0)
    try:
        head = src.read(CHUNK)  # the drive's table is written last, so no system grabs the drive halfway
        h.update(head)
        dev.seek(len(head))
        written = len(head)
        while b := src.read(CHUNK):
            if stop[0]:
                raise Stop
            h.update(b)
            put(dev, b)
            written += len(b)
            job["pct"] = 0.9 * raw.tell() / total_in
        dev.seek(0)
        put(dev, head)
        say("Making sure every byte has reached the drive")
        try:
            os.fsync(dev.fileno())
        except OSError:
            pass
        if hasattr(os, "posix_fadvise"):
            os.posix_fadvise(dev.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
        say("Reading it back to check")
        dev.seek(0)
        back, left = hashlib.sha256(), written
        while left:
            b = dev.read(min(CHUNK, left))
            if not b:
                break
            back.update(b)
            left -= len(b)
            job["pct"] = 0.9 + 0.1 * (1 - left / written)
        if back.hexdigest() != h.hexdigest():
            raise RuntimeError("The drive didn't read back the same as the image. Try a different drive or enclosure.")
    finally:
        dev.close()
        raw.close()
        finish(first)
    return f"AgentOS was written to {first['name']} and checked ({gb(written)}). You can unplug it."


def put(dev, b):
    view = memoryview(b)
    while view:
        n = dev.write(view)
        view = view[n:]


def prepare(d):
    if WIN:
        n = int(d["id"])
        say("Removing the drive's old partitions")
        ps(f"Set-Disk -Number {n} -IsReadOnly $false -ErrorAction SilentlyContinue; "
           f"if ((Get-Disk -Number {n}).PartitionStyle -ne 'RAW') {{ Clear-Disk -Number {n} -RemoveData -RemoveOEM -Confirm:$false }}")
        if ps(f"(Get-Partition -DiskNumber {n} -ErrorAction SilentlyContinue | Measure-Object).Count").strip() not in ("", "0"):
            raise RuntimeError("Windows wouldn't release the drive. Close anything using it and try again.")
        sh("powershell", "-NoProfile", "-Command", f"Set-Disk -Number {n} -IsOffline $true")  # so Windows leaves it alone while writing
    elif MAC:
        r = sh("diskutil", "unmountDisk", "force", d["id"])
        if r.returncode:
            raise RuntimeError("The Mac wouldn't release the drive: " + r.stderr.strip())
    else:
        for m in sorted(d.get("mounts", []), key=len, reverse=True):
            r = sh("swapoff", "-a") if m == "[SWAP]" else sh("umount", m)
            if r.returncode:
                raise RuntimeError(f"Couldn't release {m}: {r.stderr.strip()}")


def finish(d):
    if WIN:
        sh("powershell", "-NoProfile", "-Command", f"Set-Disk -Number {int(d['id'])} -IsOffline $false; Update-Disk -Number {int(d['id'])}")
    elif MAC:
        sh("diskutil", "eject", d["id"])
    else:
        sh("sync")


def admin():
    if WIN:
        return sh("net", "session").returncode == 0
    return os.geteuid() == 0


def browse(path):
    if not path:
        if WIN:
            return {"path": "", "up": None, "dirs": [f"{c}:\\" for c in "CDEFGHIJKLMNOPQRSTUVWXYZ" if os.path.exists(f"{c}:\\")], "files": []}
        path = os.path.expanduser(f"~{os.environ.get('SUDO_USER', '')}")
    p = Path(path)
    dirs, files = [], []
    try:
        for e in sorted(os.scandir(p), key=lambda e: e.name.lower()):
            if e.name.startswith((".", "$")):
                continue
            if e.is_dir(follow_symlinks=False):
                dirs.append(e.path)
            elif re.search(r"\.(gguf|img|xz)$", e.name, re.I):
                files.append(e.path)
    except OSError as e:
        return {"path": str(p), "up": str(p.parent), "dirs": [], "files": [], "error": str(e)}
    up = "" if WIN and p.parent == p else str(p.parent) if p.parent != p else None
    return {"path": str(p), "up": up, "dirs": dirs[:400], "files": files[:400]}


# ---------- page ----------
class Page(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, kind="application/json", extra=()):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        for k, v in [("Content-Type", kind), ("Content-Length", str(len(data))), ("Cache-Control", "no-store"), *extra]:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def ok(self):
        host = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
        origin = self.headers.get("Origin")
        cookie = any(secrets.compare_digest(c.strip().encode(), f"wizard={TOKEN}".encode()) for c in self.headers.get("Cookie", "").split(";"))
        return self.headers.get("Host") in host and (not origin or origin.split("://")[-1] in host) and cookie

    def do_GET(self):
        u = urlsplit(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/" and secrets.compare_digest(q.get("key", "").encode(), TOKEN.encode()):
            return self.send(302, b"", "text/plain", [("Location", "/"), ("Set-Cookie", f"wizard={TOKEN}; HttpOnly; SameSite=Strict; Path=/")])
        if not self.ok():
            return self.send(403, {"error": "Open the wizard with the link shown when it started."})
        try:
            if u.path == "/":
                return self.send(200, PAGE.encode(), "text/html; charset=utf-8")
            if u.path == "/api/job":
                return self.send(200, {**job, "busy": lock.locked()})
            if u.path == "/api/browse":
                return self.send(200, browse(q.get("path", "")))
            if u.path == "/api/inspect":
                return self.send(200, inspect(q["path"]))
            if u.path == "/api/drives":
                return self.send(200, {"drives": drives(), "admin": admin(), "images": [str(f) for f in sorted(IMAGES.rglob("*.img.xz"), reverse=True)]})
            self.send(404, {"error": "Not found"})
        except Exception as e:
            self.send(400, {"error": str(e)})

    def do_POST(self):
        if not self.ok() or not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.send(403, {"error": "Not allowed"})
        try:
            b = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path == "/api/shrink":
                start("Shrinking the model", lambda: shrink(b["model"], b["out"], b.get("keep")))
            elif self.path == "/api/fetch":
                start("Downloading AgentOS", fetch_image)
            elif self.path == "/api/flash":
                if not admin():
                    raise ValueError("Writing a drive needs administrator rights. Close this and start the wizard with its launcher.")
                start("Writing AgentOS", lambda: flash(b["image"], b["drive"], b["confirm"]))
            elif self.path == "/api/stop":
                stop[0] = True
                p = proc[0]
                if p:
                    if WIN:
                        sh("taskkill", "/F", "/T", "/PID", str(p.pid))
                    else:
                        os.killpg(p.pid, signal.SIGTERM)
            self.send(200, {"ok": True})
        except Exception as e:
            self.send(400, {"error": str(e)})


PAGE = r"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AgentOS wizard</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#eef1f0,#151a1b);--pane:light-dark(#fff,#1e2526);--ink:light-dark(#182022,#e4eae8);--dim:light-dark(#566366,#9aa8a8);--line:light-dark(#cfd7d5,#344042);--hot:light-dark(#b23a12,#ff8a5c);--on:light-dark(#fff,#1b0d06);--ok:light-dark(#17693f,#6fd29b);--bad:light-dark(#a3202d,#ff8f98)}
*{box-sizing:border-box}body{margin:0 auto;max-width:880px;padding:24px 18px 60px;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:0 0 4px}p{margin:4px 0}.dim{color:var(--dim)}.bad{color:var(--bad)}.ok{color:var(--ok)}
section{background:var(--pane);border:1px solid var(--line);border-radius:10px;padding:18px;margin-top:18px}
button,input{font:inherit;color:inherit}button{background:var(--pane);border:1px solid var(--line);border-radius:6px;padding:7px 12px;cursor:pointer}button:disabled{opacity:.5;cursor:default}.go{background:var(--hot);color:var(--on);border-color:transparent;font-weight:600}
input[type=text]{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:7px 10px;width:100%}:focus-visible{outline:2px solid var(--hot);outline-offset:2px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}.row input[type=text]{flex:1;min-width:200px;width:auto}label.step{display:block;font-weight:600;margin-top:14px}
#browser{border:1px solid var(--line);border-radius:6px;margin-top:8px;max-height:280px;overflow:auto}#browser button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:6px 10px;overflow-wrap:anywhere}#browser .file{font-weight:600}
.drive{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:6px;padding:10px;margin-top:6px}.drive input{margin-top:4px}.drive.sys{opacity:.55}
progress{width:100%;height:10px;accent-color:var(--hot)}pre{background:var(--bg);border-radius:6px;padding:10px;max-height:260px;overflow:auto;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;margin:8px 0 0}
</style></head><body>
<h1>AgentOS wizard</h1><p class="dim">Two jobs, one at a time. Nothing is erased without you typing to confirm.</p>
<section><h2>1. Shrink a model to 4-bit</h2><p class="dim">Makes a Q4_K_M copy that fits in memory. Your original is never changed.</p>
<label class="step" for="model">The model: its folder, or its .gguf file</label><div class="row"><input type="text" id="model"><button data-pick="model">Browse</button><button id="check">Check</button></div><p id="minfo" class="dim"></p>
<label class="step" for="out">Where to put the result</label><div class="row"><input type="text" id="out"><button data-pick="out">Browse</button></div>
<div class="row"><label><input type="checkbox" id="keep"> Also keep the full-size in-between file (large)</label></div>
<div class="row"><button class="go" id="shrink">Shrink</button></div></section>
<section><h2>2. Write AgentOS to a drive</h2><p class="dim">For the M.2, put it in a USB enclosure, or fit it in this computer. Everything on the chosen drive is replaced.</p>
<p id="adm"></p>
<label class="step" for="image">The AgentOS image</label><div class="row"><input type="text" id="image" placeholder="agentos.img.xz"><button data-pick="image">Browse</button><button id="fetch">Download the newest</button></div>
<label class="step">The drive<button id="refresh" style="margin-left:10px;padding:2px 10px">Refresh</button></label><div id="drives"></div>
<label class="step" for="confirm">To confirm, type the chosen drive's size in GB</label><div class="row"><input type="text" id="confirm" inputmode="numeric" style="max-width:140px;flex:0"><button class="go" id="flash">Erase and write</button></div></section>
<section id="jobbox" hidden><h2 id="jobname"></h2><progress id="bar"></progress><p id="result"></p><pre id="log"></pre><div class="row"><button id="stop">Stop</button></div></section>
<div id="pick" hidden></div>
<script>
const $=i=>document.getElementById(i),mk=(t,x,c)=>{const e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e};let target=null,busy=false;
async function api(p,b){const r=await fetch(p,b&&{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}),j=await r.json();if(!r.ok)throw Error(j.error);return j}
const size=n=>(n/1e9).toFixed(1)+" GB";
async function browse(path){const d=await api("/api/browse?path="+encodeURIComponent(path||"")),box=$("browser");box.replaceChildren();
 if(d.up!=null)box.append(Object.assign(mk("button","⬆ Up"),{onclick:()=>browse(d.up)}));
 if(d.path&&target!=="image")box.append(Object.assign(mk("button","✓ Use this folder: "+d.path,"file"),{onclick:()=>use(d.path)}));
 for(const x of d.dirs)box.append(Object.assign(mk("button","📁 "+x.split(/[\\/]/).filter(Boolean).pop()),{onclick:()=>browse(x)}));
 for(const f of d.files)if(target!=="out")box.append(Object.assign(mk("button","📄 "+f.split(/[\\/]/).pop(),"file"),{onclick:()=>use(f)}));
 if(d.error)box.append(mk("p",d.error,"bad"))}
function use(p){$(target).value=p;$("browser").remove();if(target==="model")check()}
for(const b of document.querySelectorAll("[data-pick]"))b.onclick=()=>{$("browser")?.remove();target=b.dataset.pick;const box=mk("div");box.id="browser";b.parentElement.after(box);browse($(target).value.replace(/[\\/][^\\/]*\.[a-z0-9]+$/i,""))};
async function check(){$("minfo").className="dim";try{const i=await api("/api/inspect?path="+encodeURIComponent($("model").value));$("minfo").textContent=i.note+", "+size(i.size)+". The 4-bit copy will be about "+size(i.size*(i.kind==="hf"?.3:.3))+".";if(!$("out").value)$("out").value=i.path.replace(/[\\/][^\\/]+$/,"")}catch(e){$("minfo").textContent=e.message;$("minfo").className="bad"}}
$("check").onclick=check;
async function act(p,b){try{await api(p,b);poll()}catch(e){show(e.message)}}
function show(m){$("jobbox").hidden=false;$("result").textContent=m;$("result").className="bad"}
$("shrink").onclick=()=>act("/api/shrink",{model:$("model").value,out:$("out").value,keep:$("keep").checked});
$("fetch").onclick=()=>act("/api/fetch",{});$("stop").onclick=()=>api("/api/stop",{});
$("flash").onclick=()=>{const d=document.querySelector("input[name=drive]:checked");if(!d)return show("Choose a drive first.");
 if(!confirm("Erase "+d.dataset.label+" and write AgentOS to it? Everything on that drive will be gone."))return;act("/api/flash",{image:$("image").value,drive:d.value,confirm:$("confirm").value})};
async function drives(){try{const d=await api("/api/drives");$("adm").textContent=d.admin?"":"Writing a drive needs administrator rights: start the wizard with its launcher.";$("adm").className="bad";
 if(!$("image").value&&d.images.length)$("image").value=d.images[0];
 $("drives").replaceChildren(...d.drives.map(x=>{const l=mk("label",null,"drive"+(x.system?" sys":"")),r=mk("input"),t=mk("div");r.type="radio";r.name="drive";r.value=x.id;r.disabled=x.system;r.dataset.label=x.name+", "+x.gb+" GB";
  t.append(mk("b",x.name+", "+x.gb+" GB"),mk("div",[x.bus,x.serial&&"serial "+x.serial,x.system?"this computer's own drive, so it can't be chosen":""].filter(Boolean).join(" · "),"dim"));l.append(r,t);return l}))}catch(e){$("drives").textContent=e.message}}
$("refresh").onclick=drives;
async function poll(){const j=await api("/api/job");$("jobbox").hidden=!j.busy&&!j.done&&!j.error&&!j.lines.length;$("jobname").textContent=j.busy?j.name:(j.error?"Stopped":"Finished");
 $("bar").hidden=!j.busy;if(j.pct==null)$("bar").removeAttribute("value");else $("bar").value=j.pct;$("stop").hidden=!j.busy;
 $("result").textContent=j.error||j.done||"";$("result").className=j.error?"bad":"ok";const lg=$("log"),end=lg.scrollHeight-lg.scrollTop-lg.clientHeight<30;lg.textContent=j.lines.join("\n");if(end)lg.scrollTop=lg.scrollHeight;
 for(const b of document.querySelectorAll(".go,#fetch"))b.disabled=j.busy;if(busy&&!j.busy)drives();busy=j.busy;if(j.busy)setTimeout(poll,1000)}
drives();poll();
</script></body></html>"""

if __name__ == "__main__":
    for d in (TOOLS, IMAGES):
        d.mkdir(exist_ok=True)
    mine(TOOLS, IMAGES)
    link = f"http://127.0.0.1:{PORT}/?key={TOKEN}"
    print(f"\nAgentOS wizard is running. If your browser didn't open, open this link:\n{link}\n\nKeep this window open. Close it to stop the wizard.\n", flush=True)
    if "--no-browser" not in sys.argv:
        user = os.environ.get("SUDO_USER")
        if MAC and user:
            subprocess.Popen(["sudo", "-u", user, "open", link])
        else:
            threading.Timer(.8, webbrowser.open, [link]).start()
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Page).serve_forever()
    except KeyboardInterrupt:
        pass
