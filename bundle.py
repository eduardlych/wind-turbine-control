# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
"""Build the stand-alone wind-step experiment as a reproducible Python zipapp."""
import argparse
from pathlib import Path
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SOURCES = ("replay.py", "steps.py", "benchmark.py")


def build(path):
    # Include only the three portable modules and their licence. The CLI
    # already has an if __name__ == "__main__" block.
    contents = {"LICENSE": (ROOT / "LICENSE").read_bytes().replace(b"\r\n", b"\n")}
    for name in SOURCES:
        data = (ROOT / name).read_bytes().replace(b"\r\n", b"\n")
        if not data.startswith(b"# SPDX-License-Identifier: MIT\n"):
            raise ValueError(f"Missing MIT marker in {name}")
        contents["__main__.py" if name == "benchmark.py" else name] = data
    with ZipFile(path, "x") as archive:
        for name, data in contents.items():
            entry = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New .pyz file")
    args = parser.parse_args()
    try:
        build(args.output)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
