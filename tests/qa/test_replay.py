import unittest

from replay import compare


class ValidatorTests(unittest.TestCase):
    def setUp(self):
        self.state = [1, 240, 7] + [0] * 35 + [1, 7, 1, 0, 0, .78, .4, 8]
        self.state[27] = self.state[37] = 1

    def test_malformed_packets(self):
        for index, value in [(1, 60), (2, 8), (3, 7), (4, 2), (6, -1), (9, float('nan')),
                             (27, 2), (38, 0), (39, 6), (40, 9), (41, -1), (45, -1)]:
            with self.subTest(index=index):
                bad = self.state.copy()
                bad[index] = value
                with self.assertRaises(ValueError):
                    compare(self.state, bad, 7)

    def test_discrete_event_order_and_continuous_tolerance(self):
        compare(self.state, self.state, 7)
        changed = self.state.copy()
        changed[9] += 1e-10
        compare(self.state, changed, 7)
        changed[9] = .001
        with self.assertRaisesRegex(ValueError, 'field 9'):
            compare(self.state, changed, 7)
        changed = self.state.copy()
        changed[40] = 4
        with self.assertRaisesRegex(ValueError, 'field 40'):
            compare(self.state, changed, 7)


if __name__ == '__main__':
    unittest.main()
