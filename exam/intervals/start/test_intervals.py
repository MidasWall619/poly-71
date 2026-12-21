import unittest
from intervals import merge


class T(unittest.TestCase):
    def test_merges(self):
        self.assertEqual(merge([(5, 7), (1, 3), (2, 4), (8, 8), (7, 7)]), [(1, 4), (5, 7), (8, 8)])
        self.assertEqual(merge([(1, 10), (2, 3)]), [(1, 10)])
        self.assertEqual(merge([(1, 2), (2, 3)]), [(1, 3)])
        self.assertEqual(merge([]), [])

    def test_input_untouched_and_checked(self):
        data = [(3, 4), (1, 2)]
        merge(data)
        self.assertEqual(data, [(3, 4), (1, 2)])
        self.assertRaises(ValueError, merge, [(3, 1)])
