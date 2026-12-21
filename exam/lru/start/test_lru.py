import unittest
from lru import LRU


class T(unittest.TestCase):
    def test_evicts_least_recent(self):
        c = LRU(2)
        c.put("a", 1)
        c.put("b", 2)
        self.assertEqual(c.get("a"), 1)
        c.put("c", 3)
        self.assertNotIn("b", c)
        self.assertEqual((c.get("a"), c.get("c"), c.get("b", "gone"), len(c)), (1, 3, "gone", 2))
        c.put("a", 9)
        c.put("d", 4)
        self.assertEqual((c.get("a"), "c" in c), (9, False))

    def test_capacity(self):
        self.assertRaises(ValueError, LRU, 0)
