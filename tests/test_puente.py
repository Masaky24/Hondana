# SPDX-License-Identifier: MPL-2.0
"""Validation rules of the v0.2 bridge that must hold without a running engine."""
import unittest

from desktop import server


class FakeEngine:
    def __init__(self):
        self.calls = []

    def graphql(self, query, variables=None, timeout=None):
        self.calls.append((query, variables))
        return {}


def api_with_fake_engine():
    api = object.__new__(server.ReaderApi)
    api.engine = FakeEngine()
    return api


class IdTests(unittest.TestCase):
    def test_bounded_id_accepts_ints_and_digit_strings(self):
        self.assertEqual(server.bounded_id(7), 7)
        self.assertEqual(server.bounded_id("42", minimum=1), 42)

    def test_bounded_id_rejects_unsafe_values(self):
        for value in (True, None, 1.5, "1e3", "", " 1", "12345678901234567890", "abc"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                server.bounded_id(value)
        with self.assertRaises(ValueError):
            server.bounded_id(0, minimum=1)
        with self.assertRaises(ValueError):
            server.bounded_id(server.INT_LIMIT + 1)

    def test_id_list_bounds(self):
        self.assertEqual(server.id_list([1, "2"]), [1, 2])
        for value in ([], "1", None, list(range(1, 2002)), [0]):
            with self.subTest(size=len(value) if isinstance(value, list) else value), self.assertRaises(ValueError):
                server.id_list(value)


class ErrorTests(unittest.TestCase):
    def test_unknown_id_is_not_found(self):
        error = server.GraphQLError("The field at path '/manga' was declared as a non null type, but the code "
                                    "involved in retrieving data has wrongly returned a null value.")
        self.assertEqual(server.motor_error(error, "client/manga")[:2], (404, "not_found"))

    def test_empty_page_list_stays_engine_error(self):
        error = server.GraphQLError("Exception while fetching data (/fetchChapterPages) : Collection is empty.")
        self.assertEqual(server.motor_error(error, "client/pages")[1], "engine_error")


class PreferenceTests(unittest.TestCase):
    def test_manga_meta_only_known_keys(self):
        api = api_with_fake_engine()
        self.assertEqual(api.set_manga_meta(5, "yomu.lector", '{"mode":"webtoon"}'), {"saved": True})
        for key, value in (("otra.clave", "x"), ("yomu.lector", 3), ("yomu.lector", "x" * 4097)):
            with self.subTest(key=key), self.assertRaises(ValueError):
                api.set_manga_meta(5, key, value)
        self.assertEqual(len(api.engine.calls), 1)

    def test_settings_must_be_small_objects(self):
        api = api_with_fake_engine()
        api.save_settings({"theme": "light"})
        self.assertEqual(api.engine.calls[0][1]["input"]["meta"]["key"], server.SETTINGS_KEY)
        for value in ([], "x", {"big": "x" * 17000}):
            with self.subTest(kind=type(value).__name__), self.assertRaises(ValueError):
                api.save_settings(value)
        self.assertEqual(len(api.engine.calls), 1)


if __name__ == "__main__":
    unittest.main()
