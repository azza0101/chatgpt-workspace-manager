"""Bundle the pinned Omni files and the selected test style for offline Apps Script use."""
import base64
import hashlib
import json
from pathlib import Path
from textwrap import wrap

def bundle(material, output):
    original = material / "plugin-omni-originale-2.5.7"
    archive = []
    for asset in sorted(original.rglob("*")):
        if asset.is_file():
            data = asset.read_bytes()
            archive.append({"path": asset.relative_to(original).as_posix(),
                            "sha256": hashlib.sha256(data).hexdigest(),
                            "base64": base64.b64encode(data).decode("ascii")})
    if len(archive) != 6:
        raise ValueError("Expected the six original Omni 2.5.7 files")
    style = (material / "stile-fisso-esperimenti-20261201/stili/05_attuale_senza_veicoli_generici.txt").read_bytes().decode("utf-8")
    # Keep the generated asset readable in the Apps Script editor.
    lines = ["// Generated from the archival files by build_instruction_seeds.py.",
             "const KURA_OMNI_FILES_ = ["]
    for asset in archive:
        lines += ["  {", "    path: " + json.dumps(asset['path']) + ",",
                  "    sha256: " + json.dumps(asset['sha256']) + ",",
                  "    base64: [" + ",\n      ".join(json.dumps(part) for part in wrap(asset['base64'], 120)) + "].join('')", "  },"]
    lines += ["];", "const KURA_TESTED_STYLE_ = " + json.dumps(style,ensure_ascii=False) + ";", ""]
    output.write_text("\n".join(lines), encoding="utf-8")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("material", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    bundle(args.material, args.output)
