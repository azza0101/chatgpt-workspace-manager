"""Import one KURA request from the shared Google Doc; no watcher or AI."""
import os
from pathlib import Path
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from queue_store import QueueStore

DOC_ID = '1nEYdYlfSyF0wTRNbgRCMzimbxS9upmmjyvf0FtQ-thk'
BASE = Path(os.environ['LOCALAPPDATA']) / 'RamblaAIStudio'

def get_text(document):
    parts = []
    for item in document.get('body', {}).get('content', []):
        for element in item.get('paragraph', {}).get('elements', []):
            parts.append(element.get('textRun', {}).get('content', ''))
    return ''.join(parts)

def main():
    credentials = Credentials.from_authorized_user_file(str(BASE / 'token.json'))
    service = build('docs', 'v1', credentials=credentials, cache_discovery=False)
    doc = service.documents().get(documentId=DOC_ID).execute()
    text = get_text(doc)
    if 'Richiesta:' not in text:
        raise SystemExit('Documento senza sezione Richiesta:.')
    brief = text.split('Richiesta:', 1)[1].strip()
    if not brief:
        raise SystemExit('Nessuna richiesta nel documento.')
    queue = QueueStore(BASE / 'kura-queue.sqlite3')
    try:
        job, created = queue.add(DOC_ID, brief)
        print(f'Richiesta {job}: {"nuova" if created else "gia presente"}; stato {queue.status(job)}.')
    finally:
        queue.close()

if __name__ == '__main__':
    main()
