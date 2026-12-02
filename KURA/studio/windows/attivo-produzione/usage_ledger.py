"""Local usage records. Missing measurements stay NULL."""
def ensure_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS usage_records (
       request_id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
       scene TEXT, version INTEGER, kind TEXT, gpt_calls INTEGER, model TEXT,
       input_tokens INTEGER, cached_input_tokens INTEGER, output_tokens INTEGER,
       reasoning_tokens INTEGER, total_tokens INTEGER, gpt_latency REAL,
       render_seconds REAL, outcome TEXT)''')
    db.commit()

def record_usage(db,request_id,*,scene,version,kind,calls,usage,latency,outcome,model=None,render_seconds=None):
    usage=usage or {}
    zero=calls==0
    def field(name): return 0 if zero else usage.get(name)
    def nested(container,key): return 0 if zero else (usage.get(container) or {}).get(key)
    with db:
        db.execute('''INSERT INTO usage_records(request_id,scene,version,kind,gpt_calls,model,
          input_tokens,cached_input_tokens,output_tokens,reasoning_tokens,total_tokens,gpt_latency,render_seconds,outcome)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(request_id) DO UPDATE SET scene=excluded.scene,version=excluded.version,kind=excluded.kind,
          gpt_calls=excluded.gpt_calls,model=excluded.model,input_tokens=excluded.input_tokens,
          cached_input_tokens=excluded.cached_input_tokens,output_tokens=excluded.output_tokens,
          reasoning_tokens=excluded.reasoning_tokens,total_tokens=excluded.total_tokens,
          gpt_latency=excluded.gpt_latency,render_seconds=excluded.render_seconds,outcome=excluded.outcome''',
          (request_id,scene,version,kind,calls,model,field('input_tokens'),nested('input_tokens_details','cached_tokens'),
           field('output_tokens'),nested('output_tokens_details','reasoning_tokens'),field('total_tokens'),latency,render_seconds,outcome))

def summary(db):
    db.row_factory=__import__('sqlite3').Row
    result={}
    for label,days in (('day',1),('week',7),('month',30)):
        row=db.execute('''SELECT count(*) requests, SUM(input_tokens) input_tokens, SUM(cached_input_tokens) cached_input_tokens,
          SUM(output_tokens) output_tokens,SUM(reasoning_tokens) reasoning_tokens,SUM(total_tokens) total_tokens,
          SUM(CASE WHEN total_tokens IS NULL THEN 1 ELSE 0 END) unknown_usage,
          SUM(CASE WHEN outcome='done' THEN 1 ELSE 0 END) generations,
          SUM(CASE WHEN outcome='done' AND gpt_calls=0 THEN 1 ELSE 0 END) without_ai FROM usage_records
          WHERE created_at >= datetime('now','localtime',?)''',(f'-{days} days',)).fetchone()
        result[label]=dict(row)
    result['scenes']=[dict(x) for x in db.execute('''SELECT scene,count(*) requests,SUM(total_tokens) total_tokens,
        SUM(CASE WHEN total_tokens IS NULL THEN 1 ELSE 0 END) unknown_usage,
        SUM(CASE WHEN outcome='done' THEN 1 ELSE 0 END) generations,
        SUM(CASE WHEN outcome='done' AND gpt_calls=0 THEN 1 ELSE 0 END) without_ai FROM usage_records GROUP BY scene ORDER BY scene''')]
    db.row_factory=None
    return result
