#!/usr/bin/env python3
"""Synthetic archives only; never execute or extract a host."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location("release_host_manifest", Path(__file__).with_name("release-host-manifest.py"))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class ManifestTest(unittest.TestCase):
    def archive(self, extras=(), missing=None, commit="0a0458c34d79b1c3e3edebf0b08811d4e4c6c6f2"):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "host.tgz"
        content = {
            "package/package.json": json.dumps({"name": "openclaw", "version": "2026.12.3"}),
            "package/dist/build-info.json": json.dumps({"version": "2026.12.3", "commit": commit}),
            "package/dist/runtime.mjs": " ".join(reader.CAPABILITIES),
            "package/dist/public.d.ts": " ".join(reader.CAPABILITIES),
            "package/node_modules/vendor/index.js": "not part of the host core fingerprint",
        }
        if missing:
            content[missing] = "stock without required capabilities"
        with tarfile.open(path, "w:gz") as tar:
            root = tarfile.TarInfo("package")
            root.type = tarfile.DIRTYPE
            tar.addfile(root)
            for name, text in content.items():
                info = tarfile.TarInfo(name)
                data = text.encode()
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
            for name, kind in extras:
                info = tarfile.TarInfo(name)
                if kind == "link":
                    info.type = tarfile.SYMTYPE
                    info.linkname = "/outside"
                tar.addfile(info, io.BytesIO(b""))
        return path

    def read_manifest(self, path):
        return reader.manifest(path, hashlib.sha256(path.read_bytes()).hexdigest())

    def test_sorted_inventory_excludes_dependencies_without_extracting(self):
        path = self.archive()
        files = self.read_manifest(path)
        self.assertEqual(len(files), 4)
        self.assertEqual(files, sorted(files))
        self.assertEqual(list(path.parent.iterdir()), [path])

    def test_missing_runtime_or_declaration_capability_refuses(self):
        for path in ("package/dist/runtime.mjs", "package/dist/public.d.ts"):
            with self.subTest(path=path), self.assertRaisesRegex(ValueError, "capability surfaces"):
                self.read_manifest(self.archive(missing=path))

    def test_wrong_host_build_refuses(self):
        with self.assertRaisesRegex(ValueError, "build identity"):
            self.read_manifest(self.archive(commit="c690870c055d6fa0c7b421b5e95ed207b2f79704"))

    def test_traversal_and_foreign_root_refuse(self):
        for path in ("package/dist/../../escape", "package/dist//x", "outside/file", "/package/dist/x"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.read_manifest(self.archive(extras=[(path, "file")]))

    def test_link_and_duplicate_core_refuse(self):
        for record in (("package/dist/linked.mjs", "link"), ("package/dist/runtime.mjs", "file")):
            with self.subTest(record=record), self.assertRaisesRegex(ValueError, "Linked, special or duplicate"):
                self.read_manifest(self.archive(extras=[record]))

    def test_wrong_digest_refuses_before_parsing(self):
        path = self.archive()
        with mock.patch.object(reader.tarfile, "open") as parse:
            with self.assertRaisesRegex(ValueError, "archive digest"):
                reader.manifest(path, "0" * 64)
            parse.assert_not_called()

    def test_production_default_requires_fixed_release_digest(self):
        self.assertEqual(reader.HOST_SHA256, "387a91dc3162cb74cf121399f61592111721ea23cc4666235df2794730cee409")
        with self.assertRaisesRegex(ValueError, "archive digest"):
            reader.manifest(self.archive())

    def test_oversized_archive_refuses_before_parsing(self):
        with mock.patch.object(reader, "MAX_ARCHIVE_BYTES", 8), self.assertRaisesRegex(ValueError, "Oversized host archive"):
            reader.manifest(self.archive(), "0" * 64)

    def test_path_a_b_a_swap_cannot_change_verified_manifest(self):
        path = self.archive()
        original = path.read_bytes()
        expected = self.read_manifest(path)
        replacement = self.archive(extras=[("package/dist/unverified.js", "file")]).read_bytes()
        original_open = reader.tarfile.open

        def swap_while_opening(*args, **kwargs):
            backup = path.with_name("original.tgz")
            path.rename(backup)
            path.write_bytes(replacement)
            try:
                return original_open(*args, **kwargs)
            finally:
                path.unlink()
                backup.rename(path)

        with mock.patch.object(reader.tarfile, "open", side_effect=swap_while_opening) as parse:
            actual = reader.manifest(path, hashlib.sha256(original).hexdigest())
            parse.assert_called_once()
        self.assertEqual(actual, expected)
        self.assertEqual(path.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
