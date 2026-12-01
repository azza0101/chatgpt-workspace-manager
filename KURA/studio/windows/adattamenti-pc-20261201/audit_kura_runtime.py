"""Audit in sola lettura, Python standard. Eseguire sul PC KURA con: py -I -B audit_kura_runtime.py

--watcher-dir, --bridge-dir (cartella app), --comfy-dir consentono percorsi diversi.
--offline salta interamente la verifica dei processi e il GET locale. L'output JSON
non contiene sorgenti, prompt, configurazioni d'account, log o righe di comando.
"""
import argparse
import ast
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys


ENGINE = Path(r"Z:\Comfy-PORTABLE\ComfyUI_windows_portable_nvidia-NEW\ComfyUI_windows_portable\ComfyUI")
NODE = "MiniMaxH3ReferenceToVideo"
OLD_BRIDGE = "1840701f95c249b018773658262f69f2ba1b47f86d8bd65a7440cd95720d071a"
OMNI_FIELDS = ("subject_definitions", "summary", "retention_analysis", "detailed_description",
               "overall_soundscape", "non_diegetic_music")
REQUEST_FIELDS = {"instructions", "input", "messages", "role", "content", "prompt", "model", "text",
                  "stream", "reasoning", "response_format"}
OPERATION_NAMES = {"requests.post", "requests.request", "httpx.post", "urllib.request.Request",
                   "urllib.request.urlopen", "responses.create", "responses.stream"}
MAX_SOURCE = 4 * 1024 * 1024


def read_bytes(path):
    if not path.is_file() or path.stat().st_size > MAX_SOURCE:
        raise ValueError("file mancante o troppo grande")
    with path.open("rb") as handle:
        value = handle.read(MAX_SOURCE + 1)
    if len(value) > MAX_SOURCE:
        raise ValueError("file troppo grande")
    return value


def parse_file(path):
    """Never import production code. Return only a digest and parsed syntax."""
    try:
        data = read_bytes(path)
    except (OSError, ValueError):
        return {"disponibile": False}, None
    info = {"disponibile": True, "sha256": hashlib.sha256(data).hexdigest()}
    try:
        tree = ast.parse(data, filename="python_locale")
    except (ValueError, SyntaxError, UnicodeError, RecursionError):
        info["sintassi_leggibile"] = False
        return info, None
    return info, tree


def symbols(expr):
    if isinstance(expr, ast.Name):
        return expr.id
    if isinstance(expr, ast.Attribute):
        return symbols(expr.value) + "." + expr.attr
    return ""


def literal(node):
    return node.value if isinstance(node, ast.Constant) and isinstance(node.value, str) else ""


def elements(node, kind):
    return [part for part in ast.walk(node) if isinstance(part, kind)] if node is not None else []


def metadata_fields(mapping):
    return sorted(set(filter(None, map(literal, mapping.keys))) & REQUEST_FIELDS)


def known_call(node):
    symbol = symbols(node.func)
    if symbol in OPERATION_NAMES:
        return symbol
    for part in ("responses.create", "responses.stream"):
        if symbol.endswith("." + part):
            return part
    return None


def source_report(path, role):
    report, tree = parse_file(path)
    if tree is None:
        return report
    calls = elements(tree, ast.Call)
    literals = [literal(c) for c in elements(tree, ast.Constant)]
    if role == "watcher":
        report["preparatore_nei_sottoprocessi_righe"] = [
            call.lineno for call in calls if symbols(call.func) in {"subprocess.run", "subprocess.Popen"}
            and call.args and any(literal(arg) == "kura_prompt.py" for arg in ast.walk(call.args[0]))]
        report["usa_bridge_locale_7860_letterale"] = any(s.rstrip("/") == "http://127.0.0.1:7860" for s in literals)
        modules = {item.name for n in elements(tree, ast.Import) for item in n.names}
        modules.update(n.module for n in elements(tree, ast.ImportFrom))
        report["moduli_integrazione_trovati"] = sorted(
            modules & {"instruction_sets", "selected_planner", "prompt_adapter"})
    elif role == "preparatore":
        report["invocazioni_adapter_proposto_righe"] = [
            c.lineno for c in calls if symbols(c.func).split(".")[-1] == "send_planning_payload"]
        report["contratto_istruzioni_v1_dichiarato"] = any(
            isinstance(node, ast.Assign) and any(isinstance(target, ast.Name)
            and target.id == "KURA_PLANNER_CONTRACT" for target in node.targets)
            and isinstance(node.value, ast.Constant) and type(node.value.value) is int
            and node.value.value == 1 for node in tree.body)
        dictionaries = [(n.lineno, metadata_fields(n)) for n in elements(tree, ast.Dict)]
        report["dizionari_con_campi_modello"] = [
            {"riga": line, "campi": keys} for line, keys in dictionaries
            if set(keys) & {"instructions", "input", "messages", "prompt"}][:100]
        report["chiamate_riconosciute"] = []
        for call in calls:
            method = known_call(call)
            if method is None:
                continue
            fields = {k.arg for k in call.keywords if k.arg in REQUEST_FIELDS | {"json", "data", "body"}}
            for arg in call.keywords:
                if arg.arg in {"json", "data", "body"} and isinstance(arg.value, ast.Dict):
                    fields.update(metadata_fields(arg.value))
            report["chiamate_riconosciute"].append(
                {"riga": call.lineno, "tipo": method, "campi_diretti": sorted(fields)})
        report["legge_stdin"] = any(symbols(c.func) in {"sys.stdin.read", "sys.stdin.readline", "input"} for c in calls)
        report["host_letterali_noti"] = [label for label in ("chatgpt.com", "api.openai.com")
                                        if any(re.search(r"^https?://" + re.escape(label) + r"(?::[0-9]+)?(?:/|$)", s) for s in literals)]
        report["campi_omni_presenti_nel_sorgente"] = [key for key in OMNI_FIELDS if any(key in s for s in literals)]
    elif role == "bridge":
        report["sha_conforme_guard_archiviato"] = report["sha256"] == OLD_BRIDGE
        report["costruttore_workflow"] = [n.lineno for n in elements(tree, (ast.FunctionDef, ast.AsyncFunctionDef)) if n.name == "build_workflow"]
        report["parser_durata"] = [n.lineno for n in elements(tree, (ast.FunctionDef, ast.AsyncFunctionDef)) if n.name == "parse_duration"]
        report["legge_workflow_api_json_in_loader"] = any(
            symbols(c.func) in {"open", "Path", "pathlib.Path"} and any(literal(n) == "workflow_api.json" for n in ast.walk(c)) for c in calls)
        report["riferimento_post_prompt_comfy"] = any(
            symbols(c.func).endswith(".post") and c.args and any(literal(n) == "/prompt" for n in ast.walk(c.args[0])) for c in calls)
    return report


def dialect(text):
    return {"global_event_nel_valore": bool(re.search(r"(?im)^\s*GLOBAL\b", text) and re.search(r"(?im)^\s*EVENT\b", text)),
            "sei_campi_omni_nel_valore": all(k in text for k in OMNI_FIELDS)}


def template_report(path):
    try:
        raw = read_bytes(path)
        graph = json.loads(raw)
        if not isinstance(graph, dict):
            raise ValueError()
    except (OSError, ValueError, UnicodeError):
        return {"disponibile": False}
    result = {"disponibile": True, "sha256": hashlib.sha256(raw).hexdigest(), "nodi_video": []}
    for record in graph.values():
        if not isinstance(record, dict) or record.get("class_type") != NODE:
            continue
        inputs = record.get("inputs")
        if not isinstance(inputs, dict):
            continue
        initial = inputs.get("prompt")
        chain = []
        if isinstance(initial, str):
            chain.append({"testo_letterale": True, **dialect(initial)})
        visited = set()
        waiting = [initial]
        while waiting and len(chain) < 40:
            link = waiting.pop()
            if not isinstance(link, list) or len(link) != 2 or not isinstance(link[0], (str, int)):
                continue
            ref = str(link[0])
            if ref in visited or ref not in graph:
                continue
            visited.add(ref)
            candidate = graph[ref]
            if not isinstance(candidate, dict) or not isinstance(candidate.get("inputs"), dict):
                continue
            info = candidate["inputs"]
            cls = candidate.get("class_type", "")
            kind = cls if cls in {"PrimitiveStringMultiline", "PrimitiveString", "StringConcatenate", "StringConcatenateText", "StringFunction|pysssss"} else "altra_classe"
            chain.append({"tipo": kind, **dialect("\n".join(v for v in info.values() if isinstance(v, str)))})
            waiting.extend(v for v in info.values() if isinstance(v, list))
        result["nodi_video"].append({"sorgenti_prompt": chain,
                                      "porte_reference": sum(k.startswith("ref_images.") for k in inputs)})
    return result


def node_runtime():
    link = http.client.HTTPConnection("127.0.0.1", 8188, timeout=3)
    try:
        link.request("GET", "/object_info/" + NODE)
        response = link.getresponse()
        body = response.read(1024 * 1024 + 1)
        if response.status != 200 or len(body) > 1024 * 1024:
            return {"verifica": "metadati_non_disponibili"}, ""
        node = json.loads(body).get(NODE)
        if not isinstance(node, dict):
            return {"verifica": "nodo_assente"}, ""
        inputs = node.get("input", {})
        visible = all(isinstance(x, dict) for x in (inputs, inputs.get("required", {}), inputs.get("optional", {}))) if isinstance(inputs, dict) else False
        has_prompt = visible and any("prompt" in inputs.get(k, {}) for k in ("required", "optional"))
        raw_module = node.get("python_module", "")
        return {"verifica": "nodo_registrato", "porta_prompt": has_prompt}, raw_module if isinstance(raw_module, str) else ""
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return {"verifica": "non_raggiungibile_o_risposta_inattesa"}, ""
    finally:
        link.close()


def local_node(comfy, module):
    # Resolve only the module named by Comfy. No scan across other models, users or installations.
    parts = module.split(".")
    if len(parts) < 2 or parts[0] not in {"comfy_extras", "custom_nodes"} or not all(re.fullmatch(r"[a-zA-Z0-9_-]+", p) for p in parts):
        return {"risolto": False}
    root = comfy.resolve()
    entry = root.joinpath(*parts)
    if root not in entry.resolve().parents:
        return {"risolto": False}
    if entry.with_suffix(".py").is_file():
        candidates = [entry.with_suffix(".py")]
    elif entry.is_dir():
        candidates = []
        for directory, subs, files in os.walk(entry, followlinks=False):
            here = Path(directory)
            subs[:] = [s for s in subs if not s.startswith(".") and s not in {"tests", "examples", "venv", "node_modules", "__pycache__"} and not (here / s).is_symlink() and root in (here / s).resolve().parents]
            candidates.extend(here / f for f in files if f.endswith(".py"))
            if len(candidates) > 350:  # Be explicit instead of scanning a large workspace.
                return {"risolto": False, "limite_scansione": True}
    else:
        return {"risolto": False}
    found = []
    for file in candidates:
        if root not in file.resolve().parents:
            continue
        meta, tree = parse_file(file)
        for cls in elements(tree, ast.ClassDef):
            if cls.name != NODE:
                continue
            literals = [literal(n) for n in elements(cls, ast.Constant)]
            found.append({"sha256_file":meta["sha256"], "riga_classe":cls.lineno,
                          "campi_omni_nel_codice_classe":[k for k in OMNI_FIELDS if any(k in v for v in literals)]})
    return {"risolto": bool(found), "classi_identificate":found}


# Arguments and source text from live programs never leave PowerShell. The only output is a fixed schema of counts.
WIN_STATUS = r"""
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$out=@{}
foreach ($row in @(@('bridge',7860,$env:KURA_AUDIT_BRIDGE),@('comfy',8188,$env:KURA_AUDIT_ENGINE),@('watcher',0,$env:KURA_AUDIT_WATCHER))) {
  $name=$row[0]; $port=$row[1]; $wanted=$row[2]
  $hits=0; $newer=0; $listeners=0
  if ($port -eq 0) {
    $procs=@(Get-CimInstance Win32_Process -Filter "(Name='python.exe' OR Name='pythonw.exe') AND CommandLine LIKE '%kura_watcher.py%'")
  } else {
    $sockets=@(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq $port -and $_.LocalAddress -eq '127.0.0.1' })
    $listeners=$sockets.Count
    $procs=@(foreach ($sock in $sockets) { Get-CimInstance Win32_Process -Filter ('ProcessId='+$sock.OwningProcess) })
  }
  foreach ($proc in $procs) {
    $arg=[regex]::Match([string]$proc.CommandLine,'^\s*(?:"[^"]+"|[^\s"]+)\s+(?:(?:-[BEIOPqSsuvx]+)\s+)*(?:"([^"]+)"|([^\s"]+))(?:\s|$)')
    if (!$arg.Success) {continue}
    $file=($arg.Groups[1].Value+$arg.Groups[2].Value).Replace('/','\')
    $fullMatch=[string]::Equals($file,$wanted,[StringComparison]::OrdinalIgnoreCase)
    if (!$fullMatch -and $name -eq 'comfy' -and $file -in @('ComfyUI\main.py','.\ComfyUI\main.py')) {
      $fullMatch=[string]::Equals($proc.ExecutablePath,$env:KURA_AUDIT_ENGINE_PYTHON,[StringComparison]::OrdinalIgnoreCase)
    }
    if ($fullMatch) {
      $hits++
      if ((Get-Item -LiteralPath $wanted).LastWriteTimeUtc -gt $proc.CreationDate.ToUniversalTime()) {$newer++}
    }
  }
  $out[$name]=@{match=$hits;newer=$newer;loopback_listeners=$listeners}
}
$out|ConvertTo-Json -Compress
"""


def process_status(watcher, bridge, comfy):
    if os.name != "nt":
        return {"verifica": "richiede_windows"}
    env = dict(os.environ, KURA_AUDIT_BRIDGE=str(bridge.resolve()),
               KURA_AUDIT_WATCHER=str(watcher.resolve()), KURA_AUDIT_ENGINE=str((comfy / "main.py").resolve()),
               KURA_AUDIT_ENGINE_PYTHON=str((comfy.parent / "python_embeded" / "python.exe").resolve()))
    try:
        child = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", WIN_STATUS],
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=25, env=env,
                               creationflags=subprocess.CREATE_NO_WINDOW)
        report = json.loads(child.stdout.decode("ascii"))
        if child.returncode or set(report) != {"watcher","comfy","bridge"}:
            raise ValueError()
        for item in report.values():
            if set(item) != {"match","newer","loopback_listeners"} or not all(type(v) is int and v >= 0 for v in item.values()):
                raise ValueError()
        return {"verifica":"eseguita", "conteggi":report}
    except (OSError, ValueError, TypeError, AttributeError, subprocess.TimeoutExpired):
        return {"verifica":"indisponibile"}


def main():
    folder = Path.home() / "Documents" / "ChatGPT" / "REEL SOFT"
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--watcher-dir", type=Path, default=folder / "kura-prototipo")
    cli.add_argument("--bridge-dir", type=Path, default=folder / "kura-studio-rules" / "app")
    cli.add_argument("--comfy-dir", type=Path, default=ENGINE)
    cli.add_argument("--offline", action="store_true")
    args = cli.parse_args()
    watcher, provider = args.watcher_dir / "kura_watcher.py", args.watcher_dir / "kura_prompt.py"
    bridge = args.bridge_dir / "server.py"
    result = {"watcher":source_report(watcher,"watcher"), "preparatore":source_report(provider,"preparatore"),
              "bridge":source_report(bridge,"bridge"), "workflow_candidato":template_report(args.bridge_dir / "workflow_api.json")}
    if not args.offline:
        metadata, module = node_runtime()
        result["runtime_comfy"] = metadata
        result["sorgente_nodo_runtime"] = local_node(args.comfy_dir,module)
        result["processi"] = process_status(watcher, bridge, args.comfy_dir)
    result["limiti"] = [
        "Le righe e i campi sono indizi statici. Wrapper, alias, flussi condizionali e template dinamici richiedono lettura del sorgente locale.",
        "Un nodo registrato e un input prompt testuale non dimostrano il supporto al formato Omni o l'uso del set creativo.",
        "Conteggi match=0 possono derivare da un avvio relativo non riconosciuto; newer>0 indica un file modificato dopo l'avvio. Nessun processo viene avviato o riavviato, salvo PowerShell per la lettura delle metadata.",
    ]
    print(json.dumps(result, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
