"""Read submitted requests from individual Google Docs tabs without invoking AI."""
import re

READY = re.compile(r'\*\*\s*\Z')
RESULT = re.compile(r'(?m)^\s*\[KURA-STATO\]')

def tab_text(tab):
    body = tab.get('documentTab', {}).get('body', {})
    return ''.join(element.get('textRun', {}).get('content', '')
        for item in body.get('content', [])
        for element in item.get('paragraph', {}).get('elements', []))

def requests_from_tabs(tabs):
    for tab in tabs:
        props = tab.get('tabProperties', {})
        text = tab_text(tab)
        # A tab is a single submitted story. Status is never part of the brief.
        text = RESULT.split(text, maxsplit=1)[0]
        match = READY.search(text)
        if match:
            brief = text[:match.start()].strip()
            if brief and props.get('tabId'):
                yield props['tabId'], props.get('title', ''), brief
        yield from requests_from_tabs(tab.get('childTabs', []))
