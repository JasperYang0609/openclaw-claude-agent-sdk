#!/usr/bin/env python3
"""Synthetic archives only; never execute or extract a host."""
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("release_host_manifest", Path(__file__).with_name("release-host-manifest.py"))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class ManifestTest(unittest.TestCase):
    def archive(self, extras=(), missing=None, commit="29cd8209971f4400a7d7548b9a461e2563b2b75c"):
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

    def test_sorted_inventory_excludes_dependencies_without_extracting(self):
        path = self.archive()
        files = reader.manifest(path)
        self.assertEqual(len(files), 4)
        self.assertEqual(files, sorted(files))
        self.assertEqual(list(path.parent.iterdir()), [path])

    def test_missing_runtime_or_declaration_capability_refuses(self):
        for path in ("package/dist/runtime.mjs", "package/dist/public.d.ts"):
            with self.subTest(path=path), self.assertRaisesRegex(ValueError, "capability surfaces"):
                reader.manifest(self.archive(missing=path))

    def test_wrong_host_build_refuses(self):
        with self.assertRaisesRegex(ValueError, "build identity"):
            reader.manifest(self.archive(commit="c690870c055d6fa0c7b421b5e95ed207b2f79704"))

    def test_traversal_and_foreign_root_refuse(self):
        for path in ("package/dist/../../escape", "package/dist//x", "outside/file", "/package/dist/x"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                reader.manifest(self.archive(extras=[(path, "file")]))

    def test_link_and_duplicate_core_refuse(self):
        for record in (("package/dist/linked.mjs", "link"), ("package/dist/runtime.mjs", "file")):
            with self.subTest(record=record), self.assertRaisesRegex(ValueError, "Linked, special or duplicate"):
                reader.manifest(self.archive(extras=[record]))


if __name__ == "__main__":
    unittest.main()
