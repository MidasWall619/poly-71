import unittest
from roman import to_roman, from_roman


class T(unittest.TestCase):
    def test_both_ways(self):
        for n in range(1, 4000):
            self.assertEqual(from_roman(to_roman(n)), n)
        self.assertEqual((to_roman(1994), to_roman(3999), from_roman("mcmxciv")), ("MCMXCIV", "MMMCMXCIX", 1994))

    def test_refuses(self):
        for bad in (0, 4000, -1):
            self.assertRaises(ValueError, to_roman, bad)
        for bad in ("", "IIII", "IC", "VX", "MMMM", "ABC", "XIIV"):
            self.assertRaises(ValueError, from_roman, bad)
