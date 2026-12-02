import base64
import hashlib
import json
import sqlite3
import unittest

from execution_receipts import receipt_row, pending_receipts, publish_receipts


class ReceiptWireTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.execute('CREATE TABLE sheet_requests(request_id TEXT,job_key TEXT,state TEXT)')
        self.db.execute('CREATE TABLE jobs(tab_id TEXT,prompt TEXT,seed INTEGER,reference TEXT,config_json TEXT,prompt_id TEXT)')
        self.db.execute('CREATE TABLE render_variants(request_id TEXT,variant INTEGER,seed INTEGER,config_json TEXT,prompt_id TEXT)')
        self.db.execute('INSERT INTO sheet_requests VALUES (?,?,?)', ('request-1','sheet:request-1','done'))
        config={'width':608,'height':1056,'duration_seconds':5,'steps':4,'advanced':{'reference_image':'C:\\private\\ref.png','sampler':'euler'}}
        self.db.execute('INSERT INTO jobs VALUES (?,?,?,?,?,?)',('sheet:request-1','GLOBAL\nEVENT 0-5 | Action',0,'C:\\private\\ref.png',json.dumps(config),'p1'))
        self.db.execute('INSERT INTO render_variants VALUES (?,?,?,?,?)',('sheet:request-1',1,0,json.dumps(config),'p1'))

    def test_receipt_is_integrity_checked_and_uses_actual_values(self):
        row=receipt_row(self.db,'request-1')
        raw=base64.b64decode(''.join(chunk[1:] for chunk in row[2:]),validate=True)
        self.assertEqual(hashlib.sha256(raw).hexdigest(),row[1])
        data=json.loads(raw)
        self.assertEqual(data['schema'],1)
        self.assertEqual(data['requestId'],'request-1')
        self.assertEqual(data['source'],'sqlite')
        self.assertEqual(data['config']['seed'],0)
        self.assertEqual(data['config']['sampler'],'euler')
        self.assertNotIn('reference_image',data['config'])
        self.assertNotIn('C:\\private',raw.decode())

    def test_completed_only_and_deduplicate_existing(self):
        self.assertEqual(len(pending_receipts(self.db,{})),1)
        row=receipt_row(self.db,'request-1')
        self.assertEqual(pending_receipts(self.db,{'request-1':row[1]}),[])
        self.db.execute("UPDATE sheet_requests SET state='rendering'")
        self.assertEqual(pending_receipts(self.db,{}),[])

    def test_missing_prompt_is_not_published(self):
        self.db.execute("UPDATE jobs SET prompt=NULL")
        self.assertIsNone(receipt_row(self.db,'request-1'))

    def test_publisher_recovers_a_lost_response_without_duplicate(self):
        rows=[['ID richiesta','SHA-256','Dati 1']]
        class FakeSheet:
            calls=0
            def read(self): return [r[:] for r in rows]
            def append(self,row):
                self.calls+=1
                rows.append(row)
                if self.calls==1: raise ConnectionError('response lost')
        sheet=FakeSheet()
        with self.assertRaises(ConnectionError): publish_receipts(self.db,sheet)
        self.assertEqual(publish_receipts(self.db,sheet),0)
        self.assertEqual(len(rows),2)

    def test_conflicting_or_duplicate_receipt_fails_closed(self):
        row=receipt_row(self.db,'request-1')
        class FakeSheet:
            def read(self): return [['ID richiesta','SHA-256','Dati 1'],row,row]
            def append(self,row): self.fail('unexpected append')
        with self.assertRaisesRegex(ValueError,'duplicat'):
            publish_receipts(self.db,FakeSheet())

    def test_hash_without_valid_content_never_counts_as_published(self):
        row=receipt_row(self.db,'request-1')
        class FakeSheet:
            def read(self): return [['ID richiesta','SHA-256','Dati 1'],[row[0],row[1],'~YQ==']]
            def append(self,value): raise AssertionError('unexpected append')
        with self.assertRaisesRegex(ValueError,'incoerente'):
            publish_receipts(self.db,FakeSheet())

if __name__ == '__main__': unittest.main()
