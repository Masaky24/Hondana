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


class EngineSettingsTests(unittest.TestCase):
    def test_only_whitelisted_values_reach_the_engine(self):
        api = api_with_fake_engine()
        api.engine.graphql = lambda query, variables=None, timeout=None: (
            api.engine.calls.append((query, variables)) or {"setSettings": {"settings": {}}})
        api.save_engine_settings({"excludeCompleted": True, "globalUpdateInterval": 12, "autoDownloadNewChaptersLimit": 5})
        patch = api.engine.calls[0][1]["input"]["settings"]
        self.assertEqual(patch, {"excludeCompleted": True, "globalUpdateInterval": 12.0, "autoDownloadNewChaptersLimit": 5})
        for value in ({}, [], {"downloadsPath": "C:/"}, {"ip": "0.0.0.0"}, {"excludeCompleted": "true"},
                      {"globalUpdateInterval": 1}, {"globalUpdateInterval": True},
                      {"autoDownloadNewChaptersLimit": 51}, {"autoDownloadNewChaptersLimit": 2.5}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                api.save_engine_settings(value)
        self.assertEqual(len(api.engine.calls), 1)


class StrictInputTests(unittest.TestCase):
    def test_strings_are_not_booleans(self):
        self.assertIs(server.strict_bool(False, "read"), False)
        self.assertIs(server.strict_bool(None, "finished", False), False)
        for value in ("false", "true", 0, 1, None, []):
            with self.subTest(value=value), self.assertRaises(ValueError):
                server.strict_bool(value, "read")

    def test_extensions_from_other_stores_are_not_updated(self):
        api = api_with_fake_engine()
        api.engine.graphql = lambda query, variables=None, timeout=None: (
            api.engine.calls.append(query) or {"extension": {"pkgName": "eu.kanade.x", "storeIndexUrl": "https://example.invalid/index.min.json",
                                                             "isInstalled": True, "hasUpdate": True}})
        with self.assertRaises(ValueError):
            api.extension_action("eu.kanade.x", "update")
        self.assertEqual(len(api.engine.calls), 1, "No debe llegar a la mutación")


class ImageKindTests(unittest.TestCase):
    def test_type_comes_from_the_bytes(self):
        import io
        cases = {b"\xff\xd8\xff\xe0rest": "image/jpeg", b"\x89PNG\r\n\x1a\nrest": "image/png",
                 b"GIF89a....": "image/gif", b"RIFF\x00\x00\x00\x00WEBPVP8 ": "image/webp",
                 b"\x00\x00\x00\x1cftypavif": "image/avif", b"BM\x00\x00": "image/bmp",
                 b"<html>": None, b"": None, b"%PDF-1.7": None}
        for head, kind in cases.items():
            with self.subTest(head=head):
                self.assertEqual(server.image_kind(head), kind)
        stream = server._Prefixed(b"abc", io.BytesIO(b"defgh"))
        self.assertEqual(stream.read(2) + stream.read(4) + stream.read(), b"abcdefgh")


if __name__ == "__main__":
    unittest.main()
