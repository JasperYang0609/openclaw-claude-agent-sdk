#!/usr/bin/env python3
"""Read (never extract/execute) the exact host archive's core file inventory."""
import hashlib
import json
import re
import sys
import tarfile

CAPABILITIES = ["prepareTranscript", "appendAssistantMessage", "invokeTool", "readTurnSnapshot", "readSettledTurnSnapshot", "supportsConfiguredMcpTools", "includeConfiguredMcp"]


def manifest(archive):
    files = []
    seen = set()
    runtime = set()
    declarations = set()
    metadata = {}
    total = 0
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            if member.name in ("package", "package/") and member.isdir():
                continue
            if not member.name.startswith("package/"):
                raise ValueError("Host archive must have a package/ root")
            relative = member.name[8:].rstrip("/")
            if not relative:
                continue
            if any(part in ("", ".", "..") for part in relative.split("/")) or "\\" in relative or any(ord(c) < 32 or ord(c) == 127 for c in relative):
                raise ValueError("Unsafe host archive path")
            selected = relative.startswith("dist/") or ("/" not in relative and relative.endswith((".mjs", ".cjs", ".js", ".json")))
            if not selected or member.isdir():
                continue
            if not member.isfile() or relative in seen:
                raise ValueError("Linked, special or duplicate core file")
            if member.size > 64 * 1024 * 1024:
                raise ValueError("Oversized core file")
            total += member.size
            if total > 1024 * 1024 * 1024 or len(files) >= 30000:
                raise ValueError("Oversized core inventory")
            seen.add(relative)
            with tar.extractfile(member) as stream:
                content = stream.read(member.size + 1)
            if len(content) != member.size:
                raise ValueError("Truncated core file")
            files.append([relative, hashlib.sha256(content).hexdigest(), member.size])
            if relative in ("package.json", "dist/build-info.json"):
                metadata[relative] = json.loads(content)
            if relative.endswith((".js", ".mjs", ".d.ts")):
                found = {name for name in CAPABILITIES if re.search(rb"\b" + name.encode() + rb"\b", content)}
                (declarations if relative.endswith(".d.ts") else runtime).update(found)
    if metadata.get("package.json", {}).get("name") != "openclaw" or metadata.get("package.json", {}).get("version") != "2026.12.3":
        raise ValueError("Wrong host package version")
    build = metadata.get("dist/build-info.json", {})
    if build.get("version") != "2026.12.3" or build.get("commit") != "29cd8209971f4400a7d7548b9a461e2563b2b75c":
        raise ValueError("Wrong patched-host build identity")
    if set(CAPABILITIES) != runtime or set(CAPABILITIES) != declarations:
        raise ValueError("Required patched capability surfaces are absent from runtime/declarations")
    return sorted(files)


if __name__ == "__main__":
    try:
        print(json.dumps(manifest(sys.argv[1]), separators=(",", ":")))
    except (ValueError, OSError, tarfile.TarError, IndexError) as error:
        sys.exit("Host manifest refused: " + str(error))
