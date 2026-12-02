"""Adapter at the existing preparer's final, already-authenticated send boundary.

A locally inspected kura_prompt.py calls send_planning_payload(payload, send) instead
of send(payload). The caller retains ownership of the model, endpoint and transport.
For unselected jobs this wrapper is transparent. The watcher will not run selected
jobs until the local script declares the adapter and calls it explicitly.
"""
import ast
import hashlib
import json
import os
from pathlib import Path

from instruction_sets import ERR_PREPARER, InstructionError, digest

CONTRACT_ENV = 'KURA_SELECTED_INSTRUCTIONS_V1'
RELAY_OUTPUT_CONTRACT = (
    '\n\nTechnical output contract: return exactly one JSON object with one string field "prompt". '
    'The value is the complete English Prompt Relay for the scene, beginning with GLOBAL on its own line, '
    'followed by scene description and timed EVENT start-end | description lines. '
    'Use the requested video duration in seconds and end the final EVENT at that duration. '
    'The fixed visual style is applied separately by the program.'
)


def check_preparer(script):
    try:
        tree = ast.parse(script.read_bytes())
    except (OSError, SyntaxError, ValueError) as exc:
        raise InstructionError(ERR_PREPARER) from exc
    declares_contract = any(isinstance(node, ast.Assign) and
        any(isinstance(target, ast.Name) and target.id == 'KURA_PLANNER_CONTRACT' for target in node.targets) and
        isinstance(node.value, ast.Constant) and type(node.value.value) is int and node.value.value == 1
        for node in tree.body)
    calls_adapter = any(isinstance(node, ast.Call) and (
        isinstance(node.func, ast.Name) and node.func.id == 'send_planning_payload' or
        isinstance(node.func, ast.Attribute) and node.func.attr == 'send_planning_payload'
    ) for node in ast.walk(tree))
    if not (declares_contract and calls_adapter):
        raise InstructionError(ERR_PREPARER)


def send_planning_payload(payload, send):
    """Call this once on the final provider payload; return the transport's original result."""
    contract = os.environ.get(CONTRACT_ENV)
    if not contract:
        return send(payload)
    path = Path(contract)
    spec = json.loads(path.read_text(encoding='utf-8'))
    text = spec['instructions']
    inputs = payload.get('input') if isinstance(payload, dict) else None
    if (not isinstance(text, str) or
        not isinstance(payload, dict) or not isinstance(payload.get('instructions'), str) or
        payload.get('previous_response_id') or payload.get('prompt') or
        not isinstance(inputs, (str, list)) or
        isinstance(inputs,list) and any(isinstance(x,dict) and x.get('role') in ('developer','system') for x in inputs)):
        raise InstructionError(ERR_PREPARER)
    checksum = hashlib.sha256(text.encode('utf-8')).hexdigest()
    if checksum != spec['sha256']:
        raise InstructionError(ERR_PREPARER)
    # Keep the selected text byte-for-byte, and retain the preparer's output
    # protocol after it. Otherwise a set can accidentally remove the JSON schema.
    outgoing = dict(payload, instructions=text+RELAY_OUTPUT_CONTRACT)
    # Exclusive creation also stops an unnoticed second send in this selected job.
    try:
        with path.with_suffix('.receipt').open('x', encoding='utf-8') as receipt:
            receipt.write(checksum)
    except FileExistsError as exc:
        raise InstructionError(ERR_PREPARER) from exc
    return send(outgoing)

