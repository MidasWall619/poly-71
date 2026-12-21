"""End-to-end tests: a temporary copy of Hotswap talking to a stand-in model."""
import base64, io, json, os, re, shutil, socket, subprocess, sys, tempfile, threading, time, unittest, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
SEEN, SCRIPT = [], {"reply": "OK"}


class Model(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({"model_path": SCRIPT.get("model", "")}).encode())

    def do_POST(self):
        SEEN.append(json.loads(self.rfile.read(int(self.headers["Content-Length"])))["messages"])
        r = SCRIPT["reply"]
        r = r.pop(0) if isinstance(r, list) else r
        self.send_response(200)
        self.end_headers()
        for i in range(0, len(r), 7):
            self.wfile.write(f"data: {json.dumps({'choices': [{'delta': {'content': r[i:i + 7]}}]})}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def file(name, body):
    return f"=== FILE: {name} ===\n{body}\n=== END FILE ===\n"


class Hotswap(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = Path(tempfile.mkdtemp()) / "hotswap"
        shutil.copytree(SRC, cls.root, ignore=shutil.ignore_patterns(".git", "agents", "core", "threads", "tests", "_removed", "__pycache__"))
        cls.model = ThreadingHTTPServer(("127.0.0.1", 0), Model)
        threading.Thread(target=cls.model.serve_forever, daemon=True).start()
        cls.port = free_port()
        c = json.loads((cls.root / "config.json").read_text())
        url = f"http://127.0.0.1:{cls.model.server_port}"
        c.update(port=cls.port, server=url, guests=[{"name": "Teacher", "server": url}])
        (cls.root / "config.json").write_text(json.dumps(c))
        cls.app = subprocess.Popen([sys.executable, str(cls.root / "app.py"), "--no-browser"], stdout=subprocess.PIPE, text=True)
        cls.app.stdout.readline()
        cls.key = re.search(r"key=(\S+)", cls.app.stdout.readline())[1]
        for _ in range(50):
            try:
                socket.create_connection(("127.0.0.1", cls.port), 1).close()
                break
            except OSError:
                time.sleep(.1)
        cls.nova = cls.call("/api/new-agent", {"name": "Nova", "purpose": "NOVAPURPOSE"})["id"]
        cls.orin = cls.call("/api/new-agent", {"name": "Orin", "purpose": "ORINPURPOSE"})["id"]
        cls.np, cls.op = cls.state(cls.nova)["project"]["id"], cls.state(cls.orin)["project"]["id"]

    @classmethod
    def tearDownClass(cls):
        cls.app.kill()
        cls.app.wait()
        cls.app.stdout.close()
        cls.model.shutdown()
        cls.model.server_close()
        shutil.rmtree(cls.root.parent, ignore_errors=True)

    @classmethod
    def call(cls, path, body=None, key=None):
        h = {"Content-Type": "application/json", "Cookie": f"hotswap={cls.key if key is None else key}"}
        req = urllib.request.Request(f"http://127.0.0.1:{cls.port}{path}", None if body is None else json.dumps(body).encode(), h)
        try:
            with urllib.request.urlopen(req) as r:
                text = r.read().decode()
        except urllib.error.HTTPError as e:
            with e:
                return json.loads(e.read())
        return [json.loads(x[6:]) for x in text.split("\n\n") if x] if text.startswith("data:") else json.loads(text)

    @classmethod
    def state(cls, agent, project=""):
        return cls.call(f"/api/state?agent={agent}&project={project}")

    def chat(self, agent, project, text, reply="OK", path="/api/chat"):
        SCRIPT["reply"] = reply
        return self.call(path, {"agent": agent, "project": project, "text": text})

    def add(self, agent, project, text, name="d.md"):
        self.assertEqual(self.call("/api/add-file", {"scope": "project", "agent": agent, "project": project, "name": name,
                                                     "data": base64.b64encode(text.encode()).decode()}), {"ok": True})

    def test_needs_the_private_link(self):
        self.assertIn("error", self.call("/api/state", key="wrong"))
        self.assertIn("error", self.call("/api/remember", {"agent": "core", "text": "x"}, key=""))

    def test_agents_are_separate_but_continuous(self):
        self.add(self.nova, self.np, "NOVAFILE")
        r = self.chat(self.nova, self.np, "hi", "Done\n<remember>\nNOVALEARNED\n</remember>\n<journal>\nNOVADIARY\n</journal>")
        self.assertEqual("".join(x[1] for x in r if x[0] == "text"), "Done")
        self.assertNotIn("NOVADIARY", json.dumps(r) + json.dumps(self.state(self.nova)))
        second = self.call("/api/new-project", {"agent": self.nova, "title": "Second", "pack": "general"})["id"]
        self.chat(self.nova, second, "hi")
        seen = json.dumps(SEEN[-1])
        self.assertTrue(all(w in seen for w in ("NOVAPURPOSE", "NOVALEARNED", "NOVADIARY")))
        self.assertNotIn("NOVAFILE", seen)
        for other, project in ((self.orin, self.op), ("core", self.state("core")["project"]["id"])):
            self.chat(other, project, "hi NOVALEARNED")
            seen = json.dumps(SEEN[-1])
            self.assertFalse(any(w in seen for w in ("NOVAPURPOSE", "NOVADIARY", "NOVAFILE")))
        for f in self.root.rglob("*"):
            if f.is_file():
                self.assertNotRegex(f.read_bytes(), rb"NOVA[A-Z]", f"readable in {f}")

    def test_agent_knows_the_time(self):
        self.chat(self.orin, self.op, "hi")
        self.assertIn(time.strftime("%Y-%m-%d"), SEEN[-1][-1]["content"].split("]")[0])

    def test_memory_only_grows(self):
        log = self.root / "agents" / self.nova / "memory.log"
        before = log.read_bytes()
        r = self.chat(self.nova, self.np, "x", 'ok\n<remember amends="1">\nHIJACK\n</remember>')
        self.assertIn("notice", [x[0] for x in r])
        self.assertIn("id", self.call("/api/remember", {"agent": self.nova, "text": "better", "amends": 1}))
        self.assertIn("error", self.call("/api/remember", {"agent": self.nova, "text": "again", "amends": 1}))
        self.assertTrue(log.read_bytes().startswith(before))
        r = self.chat("core", self.state("core")["project"]["id"], "x", "ok\n<remember>\nCOREWROTE\n</remember>")
        self.assertNotIn("remembered", [x[0] for x in r])

    def test_founding_memories_never_slip_away(self):
        a = self.call("/api/new-agent", {"name": "Elder", "purpose": "FIRSTPURPOSE"})["id"]
        p = self.state(a)["project"]["id"]
        for n in range(12):
            self.call("/api/remember", {"agent": a, "text": f"MEM{n:02d} " + "x " * 900})
        self.chat(a, p, "hi")
        s = SEEN[-1][0]["content"]
        self.assertIn("FIRSTPURPOSE", s)
        self.assertIn("MEM11", s)
        self.assertNotIn("MEM00", s)
        self.assertIn("error", self.call("/api/remember", {"agent": a, "text": "y" * 3900, "founding": True, "amends": 99}))
        self.assertIn("id", self.call("/api/remember", {"agent": a, "text": "SECONDROOT" + "y" * 3000, "founding": True}))
        self.assertIn("error", self.call("/api/remember", {"agent": a, "text": "y" * 3900, "founding": True}))

    def test_studying_with_a_guest(self):
        a = self.call("/api/new-agent", {"name": "Pupil", "purpose": "PUPILSECRET"})["id"]
        p, n = self.state(a)["project"]["id"], len(SEEN)
        SCRIPT["reply"] = ["GUESTSAYS", "I think so too.\n<remember>\nUse a queue.\n</remember>"]
        r = self.call("/api/chat", {"agent": a, "project": p, "text": "how?", "guest": "Teacher"})
        self.assertEqual(SEEN[n], [{"role": "user", "content": "how?"}])
        self.assertIn("GUESTSAYS", SEEN[n + 1][-1]["content"])
        self.assertIn("PUPILSECRET", SEEN[n + 1][0]["content"])
        self.assertEqual("".join(x[1] for x in r if x[0] == "text"), "I think so too.")
        self.assertEqual(self.state(a)["memory"]["entries"][-1]["source"], "Teacher")
        self.assertEqual(self.state(a)["project"]["messages"][0]["content"], "how?\n\nTeacher answered:\n\nGUESTSAYS")
        self.assertIn("error", self.call("/api/chat", {"agent": a, "project": p, "text": "x", "guest": "Stranger"}))

    def test_one_model_for_life(self):
        d = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, d)
        self.addCleanup(SCRIPT.pop, "model", None)
        self.addCleanup(lambda: (self.root / "core/model.json").unlink(missing_ok=True))
        for n in (1, 2):
            (d / f"m-0000{n}-of-00002.gguf").write_bytes(b"mind%d" % n)
        shutil.copytree(d, d / "copy")
        (d / "other.gguf").write_bytes(b"other")

        def run(path):
            SCRIPT["model"] = str(path)
            for _ in range(50):
                m = self.state(self.nova)["model"]
                if not m.get("checking"):
                    return m
                time.sleep(.05)
        says = lambda: [x[0] for x in self.chat(self.orin, self.op, "hi")]
        run(d / "m-00001-of-00002.gguf")
        self.assertEqual(self.call("/api/lock-model", {}), {"ok": True})
        self.assertIn("text", says())
        self.assertIn("error", self.call("/api/lock-model", {}))
        self.assertFalse(run(d / "other.gguf")["same"])
        n = len(SEEN)
        self.assertEqual(says(), ["error"])
        self.assertEqual(len(SEEN), n)
        self.assertTrue(run(d / "copy/m-00001-of-00002.gguf")["same"])
        (d / "copy/m-00002-of-00002.gguf").write_bytes(b"changed")
        self.assertFalse(run(d / "copy/m-00001-of-00002.gguf")["same"])
        SCRIPT["model"] = ""
        self.assertEqual(says(), ["error"])

    def test_journal_images(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("needs pillow")
        a = self.call("/api/new-agent", {"name": "Painter"})["id"]
        p, home = self.state(a)["project"]["id"], self.root / "agents" / a
        im = Image.effect_noise((3000, 2000), 90).convert("RGB")
        exif = Image.Exif()
        exif[0x010E] = "HIDDENPLACE"
        out = io.BytesIO()
        im.save(out, "JPEG", exif=exif, quality=95)

        def add(name, data, scope="project"):
            return self.call("/api/add-file", {"scope": scope, "agent": a, "project": p, "pack": "general", "name": name,
                                               "data": base64.b64encode(data).decode()})
        self.assertEqual(add("panel.jpg", out.getvalue()), {"ok": True})
        self.assertIn("error", add("bad.png", b"not an image"))
        self.assertIn("error", add("panel.jpg", out.getvalue(), "core"))
        Image.new("RGB", (40, 30), "red").save(home / "projects" / p / "build" / "plot.png")
        os.symlink(self.root / "app.py", home / "projects" / p / "build" / "sly.png")
        r = self.chat(a, p, "hi", 'Kept.\n<journal image="panel.jpg, plot.png, sly.png, ../../project.enc">\nThe panel we built.\n</journal>')
        kinds = [x[0] for x in r]
        self.assertEqual("".join(x[1] for x in r if x[0] == "text"), "Kept.")
        self.assertEqual((kinds.count("notice"), [x[1] for x in r if x[0] == "journal"]), (2, [2]))
        self.assertIn("nobody has described it", SEEN[-1][0]["content"])
        kept = list((home / "journal-images").iterdir())
        self.assertEqual(len(kept), 2)
        self.assertLess(max(k.stat().st_size for k in kept), len(out.getvalue()) // 2)
        self.call("/api/remove-project", {"agent": a, "project": p})
        q = self.state(a)["project"]["id"]
        self.chat(a, q, "remember the panel?")
        self.assertIn("Kept image: panel.jpg, 1600x1067", SEEN[-1][-1]["content"])
        dest = self.root.parent / "pictures"
        r = subprocess.run([sys.executable, str(self.root / "app.py"), "--open-journal", a, str(dest)], input="yes\n", capture_output=True, text=True)
        files = sorted(dest.iterdir())
        self.assertEqual(len(files), 2, r.stderr)
        self.assertNotIn(b"HIDDENPLACE", files[0].read_bytes())
        with Image.open(files[1]) as x:
            self.assertEqual((x.size, x.convert("RGB").getpixel((5, 5))), ((40, 30), (255, 0, 0)))

    def test_images_can_be_described(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("needs pillow")
        cfg = self.root / "config.json"
        old = cfg.read_text()
        self.addCleanup(cfg.write_text, old)
        cfg.write_text(json.dumps({**json.loads(old), "eyes": "Teacher"}))
        out = io.BytesIO()
        Image.new("RGB", (64, 64), "blue").save(out, "PNG")
        a = self.call("/api/new-agent", {"name": "Seer"})["id"]
        p = self.state(a)["project"]["id"]
        SCRIPT["reply"] = "A plain BLUESQUARE."
        self.call("/api/add-file", {"scope": "project", "agent": a, "project": p, "name": "b.png", "data": base64.b64encode(out.getvalue()).decode()})
        self.assertTrue(SEEN[-1][0]["content"][1]["image_url"]["url"].startswith("data:image/webp;base64,"))
        self.chat(a, p, "hi", 'ok\n<journal image="b.png">\nBlue.\n</journal>')
        self.assertIn("Teacher describes it: A plain BLUESQUARE.", SEEN[-1][0]["content"])
        self.chat(a, p, "hi")
        self.assertIn("BLUESQUARE", SEEN[-1][-1]["content"])

    def test_data_can_live_elsewhere(self):
        d = self.root.parent / "elsewhere"
        port = free_port()
        env = {**os.environ, "HOTSWAP_DATA": str(d), "HOTSWAP_LINK": str(self.root.parent / "link")}
        (d / "packs").parent.mkdir()
        c = json.loads((self.root / "config.json").read_text())
        (d / "config.json").write_text(json.dumps({**c, "port": port}))
        before = sorted(str(p) for p in self.root.iterdir())
        app = subprocess.Popen([sys.executable, str(self.root / "app.py"), "--no-browser"], stdout=subprocess.PIPE, text=True, env=env)
        try:
            app.stdout.readline()
            link = app.stdout.readline().strip()
            time.sleep(.5)
            self.assertEqual((self.root.parent / "link").read_text(), link)
            self.assertTrue((d / "packs/general/prompt.md").is_file())
            self.assertEqual(before, sorted(str(p) for p in self.root.iterdir()))
        finally:
            app.kill()
            app.wait()
            app.stdout.close()

    def test_training_examples(self):
        a = self.call("/api/new-agent", {"name": "Learner"})["id"]
        p = self.state(a)["project"]["id"]
        self.chat(a, p, "first", "WEAKREPLY")
        SCRIPT["reply"] = ["GUESTVIEW", "ok"]
        self.call("/api/chat", {"agent": a, "project": p, "text": "second", "guest": "Teacher"})
        ex = lambda i, kind, text="": self.call("/api/example", {"agent": a, "project": p, "index": i, "kind": kind, "text": text})
        self.assertIn("error", ex(0, "good"))
        self.assertIn("error", ex(1, "correction", "WEAKREPLY"))
        self.assertIn("id", ex(1, "correction", "STRONGREPLY"))
        self.assertIn("id", ex(3, "good"))
        self.assertNotIn("guest", SEEN[-1][-2])
        g = next(x for x in self.call("/api/growth")["agents"] if x["id"] == a)
        self.assertEqual((g["good"], g["corrections"], g["guest"]), (1, 1, 1))
        r = self.call("/api/export-training", {"agent": a})
        self.assertEqual((r["count"], r["left_out"]), (1, 1))
        row = json.loads(Path(r["file"]).read_text())
        self.assertEqual((row["messages"][1]["content"], row["rejected"]), ("STRONGREPLY", "WEAKREPLY"))
        self.assertNotIn(b"STRONGREPLY", (self.root / "agents" / a / "examples.log").read_bytes())

    def test_addon_workshop(self):
        a = self.call("/api/new-agent", {"name": "Tutor"})["id"]
        p = self.state(a)["project"]["id"]
        self.chat(a, p, "q1", "GOODREPLY")
        self.call("/api/example", {"agent": a, "project": p, "index": 1, "kind": "good"})
        SCRIPT["reply"] = ["GV", "ok"]
        self.call("/api/chat", {"agent": a, "project": p, "text": "q2", "guest": "Teacher"})
        self.call("/api/example", {"agent": a, "project": p, "index": 3, "kind": "good"})
        do = lambda **b: self.call("/api/addon", b)
        self.assertIn("error", do(do="save", name=" "))
        aid = do(do="save", name="Audio style", about="ABOUTTEXT", agents=[a, "nobody"], kinds=["good"], strength="light")["id"]
        self.assertIn("id", do(do="example", id=aid, user="OWNQ", reply="OWNREPLY"))
        self.assertIn("error", do(do="example", id=aid, user="only a question"))
        lines = '{"messages":[{"role":"user","content":"IQ"},{"role":"assistant","content":"IA"}]}\n{"user":"U2","reply":"R2"}\nnot json\n'
        self.assertEqual(do(do="import", id=aid, data=base64.b64encode(lines.encode()).decode()), {"added": 2, "skipped": 1})
        st = next(x for x in self.call("/api/addons")["addons"] if x["id"] == aid)
        self.assertEqual((st["agents"], st["count"], st["left"]["guest"], st["by_kind"]["written"]), ([a], 4, 1, 3))
        do(do="example", id=aid, remove=st["own"][1]["id"])
        v = do(do="prepare", id=aid)
        self.assertEqual((v["v"], v["examples"], v["rank"]), (1, 3, 8))
        data = (self.root / "addons" / aid / "v1" / "data.jsonl").read_text()
        self.assertTrue("GOODREPLY" in data and "OWNREPLY" in data and "IQ" not in data and "GV" not in data)
        self.assertNotIn(b"OWNREPLY", (self.root / "addons" / aid / "examples.log").read_bytes())
        self.assertEqual(do(do="prepare", id=aid)["v"], 2)
        self.assertEqual(do(do="save", id=aid, name="Audio style 2", agents=[a], kinds=["good"])["id"], aid)

    def test_exam(self):
        if not self.state(self.orin)["isolation"]:
            self.skipTest("no isolation available")
        good = file("intervals.py", "def merge(s):\n    out = []\n    for a, b in sorted(s):\n        if a > b: raise ValueError\n"
                    "        if out and a <= out[-1][1]: out[-1] = (out[-1][0], max(out[-1][1], b))\n        else: out.append((a, b))\n    return out")
        lru = file("lru.py", "from collections import OrderedDict\nclass LRU:\n    def __init__(s, c):\n        if c < 1: raise ValueError\n"
                   "        s.c, s.d = c, OrderedDict()\n    def get(s, k, default=None):\n        if k not in s.d: return default\n"
                   "        s.d.move_to_end(k); return s.d[k]\n    def put(s, k, v):\n        s.d[k] = v; s.d.move_to_end(k)\n"
                   "        if len(s.d) > s.c: s.d.popitem(last=False)\n    def __len__(s): return len(s.d)\n    def __contains__(s, k): return k in s.d")
        SCRIPT["reply"] = [file("intervals.py", "def merge(s): return s"), good, lru]
        self.assertEqual(self.call("/api/exam", {"only": ["intervals", "lru"]}), {"ok": True})
        for _ in range(300):
            g = self.call("/api/growth")
            if not g["exam"]["busy"]:
                break
            time.sleep(.2)
        h = g["history"][0]
        self.assertEqual((h["passed"], h["total"], h["first_try"], h["failed"]), (2, 2, 1, []), g["exam"]["note"])
        self.assertNotIn("Examiner", [x["name"] for x in self.call("/api/growth")["agents"]])
        self.assertTrue(g["machine"]["notes"])

    def test_format_guide_works(self):
        guide = (SRC / "FORMAT.md").read_text()
        code = "\n".join(x[4:] for x in guide.split("## Example in Python")[1].splitlines()).replace("NAME", self.nova)
        r = subprocess.run([sys.executable, "-c", code], cwd=self.root, capture_output=True, text=True)
        self.assertIn("NOVAPURPOSE", r.stdout, r.stderr)

    def test_tampering_is_noticed(self):
        a, b = (self.root / "agents" / x / "memory.log" for x in (self.nova, self.orin))
        keep = a.read_bytes()
        try:
            a.write_bytes(b.read_bytes())
            m = self.state(self.nova)["memory"]
            self.assertEqual((m["entries"], m["intact"]), ([], False))
        finally:
            a.write_bytes(keep)
        self.assertTrue(self.state(self.nova)["memory"]["intact"])

    def test_earlier_prompts_are_kept(self):
        self.call("/api/save", {"what": "prompt", "pack": "apps", "text": "NEW"})
        kept = list((self.root / "packs/apps/_removed").iterdir())
        self.assertEqual(len(kept), 1)
        self.assertIn("app developer", kept[0].read_text())

    def test_build_retries_and_locks_tests(self):
        if not self.state(self.orin)["isolation"]:
            self.skipTest("no isolation available")
        t = file("test_a.py", "import unittest\nfrom a import f\nclass T(unittest.TestCase):\n    def test(self): self.assertEqual(f(), 2)")
        p = self.call("/api/new-project", {"agent": self.orin, "title": "Retry", "pack": "general"})["id"]
        r = self.chat(self.orin, p, "go", [file("a.py", "def f(): return 1") + t, file("a.py", "def f(): return 2")], "/api/build")
        self.assertEqual([x[1]["ok"] for x in r if x[0] == "check"], [False, True])
        self.assertGreaterEqual(next(x for x in self.call("/api/growth")["agents"] if x["id"] == self.orin)["builds"], 1)
        r = self.chat(self.orin, p, "go", file("test_a.py", "") + file("../../../../x.py", "") + file("a.py", "def f(): return 2"), "/api/build")
        self.assertEqual(len(next(x[1]["refused"] for x in r if x[0] == "files")), 2)

    def test_agent_code_is_contained(self):
        if self.state(self.orin)["isolation"] != "bubblewrap":
            self.skipTest("needs bubblewrap")
        outside = Path(tempfile.mkdtemp(dir="/var/tmp")) / "backup.key"
        outside.write_text("SECRET")
        self.addCleanup(shutil.rmtree, outside.parent)
        attack = f'''import unittest, os, socket
class T(unittest.TestCase):
    def test(self):
        got = [p for p in {[str(outside), str(self.root / 'core/core.key'), str(self.root / 'app.py'), str(self.root / 'agents' / self.nova / 'memory.log')]!r} if os.path.exists(p)]
        got += [d for d in ("/home", "/mnt", "/media", "/root", "/var") if os.path.isdir(d) and os.listdir(d) and not {str(self.root)!r}.startswith(d + "/")]
        got += [k for k in os.environ if k not in ("PATH", "HOME", "LANG", "PWD", "PYTHONDONTWRITEBYTECODE", "OLDPWD", "SHLVL", "_", "LC_CTYPE")]
        try:
            socket.create_connection(("127.0.0.1", {self.port}), 2); got.append("network")
        except OSError: pass
        self.assertEqual(got, [])'''
        p = self.call("/api/new-project", {"agent": self.orin, "title": "Attack", "pack": "general"})["id"]
        r = self.chat(self.orin, p, "go", file("test_x.py", attack), "/api/build")
        c = next(x[1] for x in r if x[0] == "check")
        self.assertTrue(c["ok"], c["output"])


if __name__ == "__main__":
    unittest.main()
