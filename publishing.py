"""Built-in catalogue and durable back-office data."""
import json,time,uuid,re
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import quote
import supabase_client as remote
import cloud_state

ROOT=Path(__file__).parent
BOOKS=json.loads((ROOT/'library-books.json').read_text(encoding='utf8'))
CERTS=json.loads((ROOT/'certificate-programs.json').read_text(encoding='utf8'))
DEFAULTS=BOOKS+[dict(x,kind='certificate',session=x.get('session','Février 2027')) for x in CERTS]
def catalogue(c):
    if cloud_state.enabled():cloud_state.sync_catalogue(c)
    for x in DEFAULTS:
        c.execute("""INSERT INTO items VALUES(?,?,?,?,'published',?,0)
        ON CONFLICT(id) DO UPDATE SET status='published' WHERE items.status='unavailable' AND items.updated=0""",
        (x['id'],x['kind'],x['title'],x['category'],json.dumps(x)))

def setting(c,key):
    row=c.execute("SELECT payload FROM items WHERE id=? AND kind='settings' AND status!='unavailable'",('config-'+key,)).fetchone()
    return json.loads(row[0])['value'] if row else {}

def configure(c,key,value,role):
    if key not in ('site','slides','pages','notifications'):raise ValueError('Rubrique inconnue.')
    if role=='editor' and key not in ('slides','pages'):raise PermissionError()
    if not isinstance(value,dict) or len(json.dumps(value))>220000:raise ValueError('Paramètres invalides.')
    if key=='notifications' and not re.fullmatch(r'[^\s@,]+@[^\s@,]+\.[^\s@,]+',value.get('recipient','')):raise ValueError('Adresse invalide.')
    if key=='site':
        if not re.fullmatch(r'[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+',value.get('email','')):raise ValueError('Adresse publique invalide.')
        for k in ['phone','second','whatsapp']:
            if (value.get(k) or k=='phone') and not re.fullmatch(r'[+0-9(). /-]{6,40}',value.get(k,'')):raise ValueError('Numéro de téléphone invalide.')
    if key=='slides':
        slides=value.get('slides',[])
        if not isinstance(slides,list) or not any(isinstance(s,dict) and s.get('enabled') for s in slides):raise ValueError('Gardez une diapositive active.')
        if not 2<=float(value.get('seconds',5))<=60:raise ValueError('Durée invalide.')
        for s in slides:
            if not isinstance(s,dict) or s.get('layout') not in (None,'programme','masterclass','reprise') or not re.fullmatch(r'/(assets/[\w.-]+|api/cover/[a-f0-9]{40}\.(png|jpg|webp))',s.get('image','')):raise ValueError('Image invalide.')

    status='draft' if key=='notifications' else 'published'
    ident='config-'+key
    p={'value':value}
    if cloud_state.enabled():cloud_state.save_content(ident,'settings',key,'',status,p)
    c.execute('INSERT OR REPLACE INTO items VALUES(?,?,?,?,?,?,?)',(ident,'settings',key,'',status,json.dumps(p),time.time()))

def rows(query):
    offset=0
    while True:
        batch=remote.request('/rest/v1/'+query+'&limit=500&offset='+str(offset)) or []
        if not batch:return
        for row in batch:
            row['created']=datetime.fromisoformat(row.pop('created_at').replace('Z','+00:00')).timestamp()
            yield row
        if len(batch)<500:return
        offset+=len(batch)

def inbox(c):
    if remote.configured():
        messages=rows('messages?select=id,name,email,phone,subject,body,status,created_at&order=created_at.desc,id')
        subscribers=list(rows('newsletter?select=name,email,interests,created_at&order=created_at.desc,email'))
    else:
        messages=map(dict,c.execute('SELECT * FROM messages ORDER BY created DESC'))
        subscribers=list(map(dict,c.execute('SELECT * FROM newsletter ORDER BY created DESC')))
    result={'newsletter':subscribers,'messages':[],'registrations':[]}
    for m in messages:
        if (m['subject'] or '').startswith('INSCRIPTION_FORMATION:'):
            try:m['details']=json.loads(m['body'])
            except (ValueError,TypeError):m['details']={}
            result['registrations'].append(m)
        else:result['messages'].append(m)
    return result

def update_registration(c,rid,status,note):
    if remote.configured():
        query='/rest/v1/messages?id=eq.'+str(uuid.UUID(rid))+'&subject=like.INSCRIPTION_FORMATION%25'
        found=remote.request(query+'&select=body') or []
        row=found[0] if found else None
    else:row=c.execute("SELECT body FROM messages WHERE id=? AND subject LIKE 'INSCRIPTION_FORMATION:%'",(rid,)).fetchone()
    if not row:raise ValueError('Inscription introuvable.')
    details=json.loads(row['body'])
    details['internal_note']=note
    body=json.dumps(details,ensure_ascii=False)
    if remote.configured():remote.request(query,'PATCH',{'status':status,'body':body})
    c.execute('UPDATE messages SET status=?,body=? WHERE id=?',(status,body,rid))

def visits(c,days):
    if not cloud_state.enabled():return
    since=datetime.fromtimestamp(time.time()-days*86400,timezone.utc).isoformat()
    for v in rows('visits?select=*&order=created_at.desc,id&created_at=gte.'+quote(since)):
        c.execute('INSERT OR IGNORE INTO visits VALUES(?,?,?,?,?,?,?,?)',tuple(v[k] for k in ('id','visitor','session','page','event','target','seconds','created')))
