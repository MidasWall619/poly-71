import os, struct, tempfile, unittest, wave
from wavinfo import read_info


def make(path, ch=2, rate=48000, width=2, frames=4800, junk=b""):
    with wave.open(path, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(width)
        w.setframerate(rate)
        w.writeframes(b"\0" * frames * ch * width)
    if junk:  # put an extra chunk, of odd size, before "fmt "
        data = open(path, "rb").read()
        chunk = b"LIST" + struct.pack("<I", len(junk)) + junk + (b"\0" if len(junk) % 2 else b"")
        body = data[12:]
        out = b"RIFF" + struct.pack("<I", 4 + len(chunk) + len(body)) + b"WAVE" + chunk + body
        open(path, "wb").write(out)


class T(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()

    def test_reads(self):
        p = os.path.join(self.d, "a.wav")
        make(p, 2, 48000, 2, 4800, junk=b"abc")
        i = read_info(p)
        self.assertEqual((i["channels"], i["sample_rate"], i["bits"], i["frames"]), (2, 48000, 16, 4800))
        self.assertAlmostEqual(i["seconds"], 0.1)
        make(p, 1, 22050, 1, 22050)
        self.assertEqual((read_info(p)["bits"], read_info(p)["seconds"]), (8, 1.0))

    def test_refuses(self):
        p = os.path.join(self.d, "b.wav")
        open(p, "wb").write(b"RIFF\0\0\0\0WAVEjunk")
        self.assertRaises(ValueError, read_info, p)
        open(p, "wb").write(b"not audio at all")
        self.assertRaises(ValueError, read_info, p)
