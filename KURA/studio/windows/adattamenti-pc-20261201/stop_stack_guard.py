"""Fail closed if the verified local ComfyUI or bridge stack changes."""
import hashlib
import datetime
import json
import os
import re
from pathlib import Path
import subprocess

ENGINE=Path(r'Z:\Comfy-PORTABLE\ComfyUI_windows_portable_nvidia-NEW\ComfyUI_windows_portable\ComfyUI')
BRIDGE=Path(r'C:\Users\Utente\Documents\ChatGPT\REEL SOFT\kura-studio-rules\app\server.py')
FILES={
 ENGINE/'server.py':'52618f91c663dc6524a028162212e0434fc9239618ddc0efbf7c605027081c8c',
 ENGINE/'execution.py':'14e3467c28f1b1be4999450470a03bc124017e9adfe744aa9d4a1acaa14b10b4',
 ENGINE/'comfy_execution'/'jobs.py':'872323c80241a0126bd7d688cf8211b6289334775a4c5d7fb3dff1942dd804e9',
 BRIDGE:'1840701f95c249b018773658262f69f2ba1b47f86d8bd65a7440cd95720d071a',
}

def _processes():
    # I parametri completi restano dentro PowerShell. In uscita solo identità e verifica.
    script = r"""
$ErrorActionPreference = 'Stop'
$comparison = [StringComparison]::OrdinalIgnoreCase
foreach ($port in 7860,8188) {
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop |
        Where-Object { $_.LocalAddress -eq '127.0.0.1' })
    if ($listeners.Count -ne 1) { throw 'Listener non univoco' }
    $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $listeners[0].OwningProcess)
    $line = [string]$p.CommandLine
    # Per gli avvii supportati, ricava l'argomento script Python. Nessun dump degli argomenti.
    $match = [regex]::Match($line, '^\s*(?:"[^"]+"|[^\s"]+)\s+(?:(?:-[BEIOPqSsuvx]+)\s+)*(?:"([^"]+)"|([^\s"]+))(?:\s|$)')
    $entry = ''
    if ($match.Success) {
        $entry = ($match.Groups[1].Value + $match.Groups[2].Value).Replace('/', '\')
    }
    if ($port -eq 8188) {
        $isEntry = [string]::Equals($entry, $env:KURA_GUARD_ENGINE, $comparison) -or
            [string]::Equals($entry, 'ComfyUI\main.py', $comparison) -or
            [string]::Equals($entry, '.\ComfyUI\main.py', $comparison)
        $ok = $isEntry -and [string]::Equals($p.ExecutablePath, $env:KURA_GUARD_PYTHON, $comparison)
    } else {
        $ok = [string]::Equals($entry, $env:KURA_GUARD_BRIDGE, $comparison)
    }
    [pscustomobject]@{port=$port; pid=[int]$p.ProcessId; start=$p.CreationDate.ToUniversalTime().ToString('o'); verified=[bool]$ok}
}
"""
    env = os.environ.copy()
    env.update(KURA_GUARD_ENGINE=str(ENGINE / "main.py"),
               KURA_GUARD_PYTHON=str(ENGINE.parent / "python_embeded" / "python.exe"),
               KURA_GUARD_BRIDGE=str(BRIDGE))
    command = ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
               "& { " + script + " } | ConvertTo-Json -Compress"]
    runner = subprocess.run(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            text=True, timeout=15, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if runner.returncode:
        raise ValueError("Verifica dei processi non riuscita")
    entries = json.loads(runner.stdout)
    if not isinstance(entries, list) or len(entries) != 2:
        raise ValueError("Risposta sui processi non valida")
    allowed = {"port", "pid", "start", "verified"}
    if any(not isinstance(item, dict) or set(item) != allowed or item["verified"] is not True
           or type(item["pid"]) is not int or not isinstance(item["start"], str) for item in entries):
        raise ValueError("Processo non verificato")
    result = {item["port"]: (item["pid"], item["start"]) for item in entries}
    if set(result) != {7860, 8188}:
        raise ValueError("Identità dei listener non valida")
    return result


def _valid_sources():
    for path, expected in FILES.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            return False
    config = json.loads((BRIDGE.parent.parent / "config.json").read_text(encoding="utf-8-sig"))
    engine_url = config.get("engine_url", "http://127.0.0.1:8188") if isinstance(config, dict) else None
    return isinstance(engine_url, str) and engine_url.rstrip("/") == "http://127.0.0.1:8188"


class StackGuard:
    def __init__(self):
        self.baseline = None

    def valid(self):
        # The watcher can start before either listener. Each check authenticates
        # the running stack from scratch; StopIntegration pins its identity per job.
        self.baseline = None
        try:
            if not _valid_sources():
                return False
            processes = _processes()
            for path in FILES:
                port = 7860 if path == BRIDGE else 8188
                # PowerShell emits seven fractional digits; Python 3.10 accepts six.
                stamp=re.sub(r'(\.\d{6})\d+',r'\1',processes[port][1].replace('Z','+00:00'))
                started = datetime.datetime.fromisoformat(stamp)
                if path.stat().st_mtime > started.timestamp():
                    return False
            self.baseline = processes
        except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
            return False
        return True

    @property
    def identity(self):
        return json.dumps(self.baseline, sort_keys=True, separators=(',', ':')) if self.baseline else None


