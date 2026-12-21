"""LEX ASSOCIÉS local platform. Run python server.py; binds to loopback only."""
import base64, hashlib, hmac, json, mimetypes, os, re, secrets, sqlite3, time, uuid
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ.get('LEX_DATA_DIR', '/tmp/lex-associes-data' if os.environ.get('VERCEL') else ROOT/'data'))
DATA.mkdir(parents=True,exist_ok=True)
(DATA/'files').mkdir(exist_ok=True)
PORT=int(os.environ.get('LEX_PORT','4180'))
RELEASE='lex-training-1'
from security import STAFF, initialize_security, suspended, audit, get_security, account_action, recover
from admin_support import initialize_admin, admin_get, admin_post, track_visit, validate_content
import training
import seo
import cloud_state
import publishing
import media_store
try:
 from supabase_client import configured as supabase_configured, request as supabase_request, upload_file as supabase_upload, auth_login as supabase_auth_login, auth_user as supabase_auth_user
except Exception:
 supabase_configured=lambda: False
 supabase_request=lambda *a,**k: []
 supabase_upload=lambda *a,**k: None
 supabase_auth_login=lambda *a,**k: None
 supabase_auth_user=lambda *a,**k: None
class Database(sqlite3.Connection):
 def __exit__(self,*args):
  try:return super().__exit__(*args)
  finally:self.close()

def db():
 c=sqlite3.connect(DATA/'lex.sqlite',timeout=15,factory=Database);c.row_factory=sqlite3.Row;c.execute('PRAGMA foreign_keys=ON');return c
def initialize():
 with db() as c:
  c.executescript('''
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'member',created REAL NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,expires REAL);
  CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,category TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'draft',payload TEXT NOT NULL,updated REAL NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_items_kind_status ON items(kind,status);
  CREATE TABLE IF NOT EXISTS favorites(user_id TEXT REFERENCES users(id) ON DELETE CASCADE,item_id TEXT REFERENCES items(id) ON DELETE CASCADE,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS enrollments(user_id TEXT REFERENCES users(id) ON DELETE CASCADE,item_id TEXT REFERENCES items(id) ON DELETE CASCADE,created REAL,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS progress(user_id TEXT REFERENCES users(id) ON DELETE CASCADE,item_id TEXT REFERENCES items(id) ON DELETE CASCADE,module_id TEXT,completed REAL,PRIMARY KEY(user_id,item_id,module_id));
  CREATE TABLE IF NOT EXISTS cart(user_id TEXT REFERENCES users(id) ON DELETE CASCADE,item_id TEXT REFERENCES items(id) ON DELETE CASCADE,quantity INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),status TEXT NOT NULL,total INTEGER NOT NULL,lines TEXT NOT NULL,created REAL NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id,created);
  CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,user_id TEXT,name TEXT,email TEXT,phone TEXT,subject TEXT,body TEXT,created REAL,status TEXT DEFAULT 'new');
  CREATE TABLE IF NOT EXISTS newsletter(email TEXT PRIMARY KEY,name TEXT,interests TEXT,created REAL);
  CREATE TABLE IF NOT EXISTS event_registrations(user_id TEXT REFERENCES users(id),item_id TEXT REFERENCES items(id) ON DELETE CASCADE,created REAL,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),message TEXT,url TEXT,seen INTEGER DEFAULT 0,created REAL);
  CREATE TABLE IF NOT EXISTS uploads(id TEXT PRIMARY KEY,item_id TEXT REFERENCES items(id) ON DELETE CASCADE,name TEXT,mime TEXT,size INTEGER,path TEXT);
  CREATE TABLE IF NOT EXISTS downloads(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),upload_id TEXT,name TEXT,created REAL);
  CREATE TABLE IF NOT EXISTS attempts(ip TEXT,action TEXT,created REAL);
  CREATE TABLE IF NOT EXISTS certificates(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),item_id TEXT REFERENCES items(id),title TEXT,name TEXT,created REAL,UNIQUE(user_id,item_id));
  CREATE INDEX IF NOT EXISTS idx_attempts ON attempts(ip,action,created);
  ''')
  initialize_admin(c,DATA)
  if 'delivery' not in {r[1] for r in c.execute('PRAGMA table_info(orders)')}:
   c.execute("ALTER TABLE orders ADD COLUMN delivery TEXT NOT NULL DEFAULT '{}'")
  initialize_security(c)
  if not c.execute('SELECT 1 FROM items LIMIT 1').fetchone():
   for item in json.loads((ROOT/'seed.json').read_text(encoding='utf-8')):
    c.execute('INSERT INTO items VALUES(?,?,?,?,?,?,?)',(item['id'],item['kind'],item['title'],item.get('category',''),item.get('status','published'),json.dumps(item,ensure_ascii=False),time.time()))

def pdf_preview(raw):
 import pypdfium2 as pdfium
 from io import BytesIO
 with pdfium.PdfDocument(raw) as doc:
  page=doc[0]
  scale=680/max(page.get_size())
  image=page.render(scale=scale).to_pil()
  buf=BytesIO()
  image.convert('RGB').save(buf,'JPEG',quality=90)
  return buf.getvalue(),len(doc)

def pack(row,full=False):
 p=json.loads(row['payload']);p.update(id=row['id'],kind=row['kind'],title=row['title'],category=row['category'],status=row['status'],updated=row['updated'])
 if row['kind']=='resource':
  if not re.fullmatch(r'/assets/(ivoire|ohada)/[0-9]+[.]pdf',str(p.get('pdf'))):p.pop('pdf',None)
  if not full and p.get('price')==0 and not p.get('media'):
   f=next((a for a in p.get('_attachments',[]) if a.get('preview')),None)
   if f:p.update(pdf='/api/file/'+f['id'],image=p.get('image') or f['preview'],pages=f.get('pages'))
 for key in ('_attachments','_supabase_id','_local_id'):p.pop(key,None)
 if not full:
  for m in p.get('modules',[]):
   m.pop('body',None);m.pop('video',None);m.pop('quiz',None);m.pop('exercise',None);m.pop('correction',None)
 return p
def bootstrap_payload(c,u):
 items=[pack(r) for r in c.execute("SELECT * FROM items WHERE status='published' AND kind!='settings' ORDER BY updated DESC")]
 setup=(not c.execute("SELECT 1 FROM users WHERE role='owner'").fetchone()) and not supabase_configured()
 return {'agenda':training.public_agenda(c),'config':{k:publishing.setting(c,k) for k in ('slides','site','pages')},'items':items,'user':{k:u[k] for k in ('id','name','email','role')} if u else None,'setup':setup,'payments':False,'release':RELEASE}

def remote_items():
 """Read published content from Supabase when it has been populated."""
 if not supabase_configured(): return []
 try:
  rows=supabase_request('/rest/v1/contents?select=id,kind,title,category,status,payload,updated_at&status=eq.published&order=updated_at.desc') or []
  out=[]
  for row in rows:
   p=row.get('payload') if isinstance(row.get('payload'),dict) else {}
   p.update(id=p.get('_local_id') or row.get('id'),kind=row.get('kind'),title=row.get('title'),category=row.get('category',''),status=row.get('status','published'))
   out.append(p)
  return out
 except Exception:
  return []
def password(value,salt=None):
 salt=salt or secrets.token_hex(16)
 return salt+':'+hashlib.pbkdf2_hmac('sha256',value.encode(),bytes.fromhex(salt),600000).hex()
def clean(value,n=5000):return str(value or '').strip()[:n]
def email(value):
 value=clean(value,254).lower()
 if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',value):raise ValueError('Adresse e-mail invalide.')
 return value
def notify_contact(name,address,phone,subject,body,recipient=None):
 recipient=recipient or os.environ.get('CONTACT_NOTIFICATION_EMAIL','lexassocies7@gmail.com').strip()
 if not recipient:return False,'missing_recipient'
 lines=['Nouveau message reçu depuis le formulaire de contact LEX ASSOCIÉS.','',f'Nom : {name}',f'E-mail : {address or "Non renseigné"}',f'Téléphone : {phone or "Non renseigné"}',f'Objet : {subject or "Sans objet"}','','Message :',body]
 message={'to':[recipient],'subject':'Nouveau message — site LEX ASSOCIÉS','text':'\n'.join(lines)}
 if address:message['reply_to']=address
 return send_message_email(message)

def certificate_fee(cert,student):
 key='student_fee' if student else 'professional_fee'
 if key in cert:
  value=cert[key]
  return value if type(value) is int and value>=0 else None
 label='Étudiants' if student else 'Professionnels'
 match=re.search(r'(?:^|\|)\s*'+label+r'\s*:\s*([0-9][0-9\s]*)FCFA\s*(?:\||$)',cert.get('fees') or '',re.I)
 return int(''.join(match[1].split())) if match else None

def notify_candidate(name,mail,title,mode,profession,cert,site=None):
 from html import escape
 if re.search(r'[,;<>\s]',mail):return False,'invalid_address'
 site=site or {}
 student=profession=='Étudiant en droit'
 other=profession.startswith('Autre')
 profile=profession if other else ('Étudiant' if student else 'Professionnel')
 fee=None if other else certificate_fee(cert,student)
 rows=[('Certificat',title),('Profil',profile),('Session',cert.get('dates') or cert.get('session') or 'À confirmer'),
       ('Durée',cert.get('training_duration') or '6 heures en 2 séances'),('Type de formation',mode),
       ('Lieu','À distance' if mode=='En ligne' else cert.get('venue') or 'Riviera Palmeraie, Ma Brioche d’Or')]
 if cert.get('trainer'):rows.append(('Formateur',cert['trainer']))
 if cert.get('slots'):
  rows.extend([(x['day'][8:]+'/'+x['day'][5:7]+' (Abidjan)',x['start']+' – '+x['end']) for x in cert['slots']])
 heading='Votre inscription est enregistrée !'
 greeting=f'Bonjour {name},'
 intro='Nous avons le plaisir de vous confirmer l’enregistrement de votre demande d’inscription à la Masterclass de la pratique juridique organisée par LEX ASSOCIÉS.'
 recap='Récapitulatif de votre inscription'
 action='Finalisez votre inscription'
 subject='Confirmation de votre inscription'
 if fee:
  subject+=' et invitation au paiement'
  amount=f'{fee:,}'.replace(',',' ')
  payment=['Afin de confirmer définitivement votre participation, nous vous invitons à procéder au règlement de la totalité des frais de formation.',
           f'Montant à régler : {amount} FCFA','Numéro de paiement : 05 74 44 13 75','Moyens de paiement : Wave et Mobile Money',
           'Dès la validation de votre paiement, vous recevrez un email de confirmation définitive de votre inscription ainsi que les informations complémentaires relatives au déroulement de la formation.']
  note='En cas de non-réception de mail après votre paiement, veuillez contacter le numéro de paiement sus-indiqué pour la prise en compte de votre inscription.'
 else:
  payment=['Cette formation est gratuite.' if fee==0 else 'Veuillez contacter notre équipe au 05 74 44 13 75 pour confirmer le tarif applicable avant tout paiement.']
  note=''
 closing='Nous vous remercions pour votre confiance et nous réjouissons de vous accueillir prochainement parmi nos auditeurs.'
 signature='Cordialement,\nL’équipe LEX ASSOCIÉS\nInstitut de formation à la pratique juridique'
 text='\n\n'.join([heading,greeting,intro,recap,'\n'.join(f'{k} : {v}' for k,v in rows),action,*payment,closing,signature])
 table=''.join(f'<tr><th align="left" style="color:#066b76">{k}</th><td>{escape(str(v))}</td></tr>' for k,v in rows)
 box=''.join('<p>'+(f'<strong>{line}</strong>' if i in (1,2,3) else line)+'</p>' for i,line in enumerate(payment))
 html=f"""<div lang="fr" style="max-width:560px;margin:auto;padding:20px;font:16px/1.55 Arial,sans-serif;color:#08162d">
 <div style="text-align:center;border-bottom:3px solid #067681"><img src="https://www.lexassocies.com/assets/logo-lex-associes.png" width="120" alt="LEX ASSOCIÉS"></div>
 <h1 style="color:#066b76;font-size:24px">{heading}</h1><p>{escape(greeting)}</p><p>{intro}</p>
 <h2 style="font-size:18px">{recap}</h2><table width="100%" cellpadding="8" style="background:#f3f6f8;font-size:15px">{table}</table>
 <div style="margin-top:20px;padding:8px 16px;background:#fff5e7;border-left:4px solid #ff8000"><h2 style="font-size:19px;color:#066b76">{action}</h2>{box}</div>
 <p>{closing}</p><p>{signature.replace(chr(10),'<br>')}</p>"""
 if note:
  text+='\n\nIMPORTANT\n'+note
  html+=f'<p style="border-top:1px solid #ddd;padding-top:14px"><strong>IMPORTANT</strong><br>{note}</p>'
 return send_message_email({'to':[mail],'subject':subject+' – LEX ASSOCIÉS','text':text,'html':html+'</div>','reply_to':site.get('email') or 'lexassocies7@gmail.com'})

def notify_registration_admin(name,mail,phone,profession,title,planned,civility,mode,session):
 lines=['Une nouvelle demande d’inscription est à traiter.', '',
        f'Certificat : {title}', f'Session : {session}', f'Type de formation : {mode}', f'Civilité : {civility}', f'Nom et prénoms : {name}', f'Téléphone : {phone}',
        f'E-mail : {mail}', f'Profil professionnel : {profession}',
        f'Date d’inscription souhaitée : {planned:%d/%m/%Y}', '',
        'Retrouvez cette demande dans Administration > Inscriptions.',
        'https://www.lexassocies.com/administration?onglet=Inscriptions']
 message={'to':['lexassocies7@gmail.com'],'subject':'Nouvelle demande d’inscription à un certificat – LEX ASSOCIÉS','text':'\n'.join(lines)}
 if not re.search(r'[,;<>\s]',mail):message['reply_to']=mail
 return send_message_email(message)

def send_message_email(message):
 api_key=os.environ.get('RESEND_API_KEY','').strip()
 sender=os.environ.get('RESEND_FROM_EMAIL','').strip()
 if not api_key:return False,'missing_api_key'
 if not sender:return False,'missing_from_email'
 event=message.pop('_key',None)
 message['from']=sender
 request=Request('https://api.resend.com/emails',data=json.dumps(message).encode('utf-8'),headers={'User-Agent':'LexAssocies/1.0','Authorization':f'Bearer {api_key}','Content-Type':'application/json'},method='POST')
 if event:request.add_header("Idempotency-Key",event)
 try:
  with urlopen(request,timeout=8) as response:
   if 200<=response.status<300:return True,'sent'
   return False,f'resend_http_{response.status}'
 except HTTPError as exc:return False,f'resend_http_{exc.code}'
 except URLError as exc:
  reason=getattr(exc,'reason',None)
  return False,'resend_timeout' if isinstance(reason,TimeoutError) else 'resend_connection_error'
 except TimeoutError:return False,'resend_timeout'
 except Exception:return False,'resend_unknown_error'

class App(SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT/'dist'),**kwargs)
 def log_message(self,*args):pass
 def headers_security(self):
  self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','same-origin');self.send_header('X-Frame-Options','DENY')
 def reply(self,data,status=200,cookie=None):
  if status<400 and getattr(self,'cart_user',None) and getattr(self,'transaction',None) and cloud_state.enabled():
   cart=[dict(x) for x in self.transaction.execute('SELECT item_id,quantity FROM cart WHERE user_id=?',(self.cart_user,))]
   cart_cookie=f'lex_cart={cloud_state.sign_cart(self.cart_user,cart)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800'
   cookie=(cookie if isinstance(cookie,list) else [cookie] if cookie else [])+[cart_cookie]
  if status<400 and getattr(self,'transaction',None):
   if getattr(self,'audit_actor',None):
    audit(self.transaction,self.audit_actor,self.audit_action,self.audit_target)
    self.audit_actor=None
   self.transaction.commit();self.transaction=None
  raw=json.dumps(data,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.headers_security()
  self.send_header('X-Lex-Release',RELEASE)
  if cookie:
   for value in (cookie if isinstance(cookie,(list,tuple)) else [cookie]): self.send_header('Set-Cookie',value)
  self.end_headers();self.wfile.write(raw)
 def identity(self,c):
  if cloud_state.enabled():
   signed=re.search(r'(?:^|;\s*)lex_cloud=([^;]+)',self.headers.get('Cookie',''))
   if signed:
    claims=cloud_state.verify_user(signed.group(1))
    if claims:
     try:uuid.UUID(claims['id']);remote_id=True
     except ValueError:remote_id=False
     if remote_id:
      profile=supabase_request('/rest/v1/profiles?select=name,role,suspended&id=eq.'+claims['id']) or []
      if not profile or profile[0].get('suspended'):return None
      claims['role']=profile[0]['role'];claims['name']=profile[0].get('name') or claims['name']
     if not c.execute('SELECT 1 FROM users WHERE id=?',(claims['id'],)).fetchone():c.execute('INSERT OR IGNORE INTO users VALUES(?,?,?,?,?,?)',(claims['id'],claims['name'],claims['email'],password(secrets.token_urlsafe(24)),claims['role'],time.time()))
     c.execute('UPDATE users SET name=?,role=? WHERE id=?',(claims['name'],claims['role'],claims['id']))
     found=c.execute('SELECT * FROM users WHERE id=?',(claims['id'],)).fetchone()
     if found and not suspended(c,found['id']):return found
  cookie=self.headers.get('Cookie','');match=re.search(r'(?:^|;\s*)lex_session=([a-f0-9]{64})(?:;|$)',cookie)
  if match:
   found=c.execute('SELECT users.* FROM users JOIN sessions ON sessions.user_id=users.id WHERE token=? AND expires>? AND NOT EXISTS(SELECT 1 FROM user_security WHERE user_id=users.id AND suspended=1)',(hashlib.sha256(match[1].encode()).hexdigest(),time.time())).fetchone()
   if found:return found
  sm=re.search(r'(?:^|;\s*)lex_supabase=([^;]+)',cookie)
  if sm and supabase_configured():
   try:
    remote=supabase_auth_user(sm.group(1)); mail=remote.get('email');
    if mail:
      found=c.execute('SELECT * FROM users WHERE email=?',(mail,)).fetchone()
      if found:return found
      prof=(supabase_request('/rest/v1/profiles?select=name,role,suspended&id=eq.'+remote.get('id','')) or [])
      if not prof or not prof[0].get('suspended'):
       rid=secrets.token_hex(12); c.execute('INSERT OR IGNORE INTO users VALUES(?,?,?,?,?,?)',(rid,prof[0].get('name') if prof else mail.split('@')[0],mail,password(secrets.token_urlsafe(24)),prof[0].get('role','member') if prof else 'member',time.time())); return c.execute('SELECT * FROM users WHERE email=?',(mail,)).fetchone()
   except Exception: pass
  return None
 def need(self,c,admin=False):
  u=self.identity(c)
  if not u:raise PermissionError('Connectez-vous pour continuer.')
  if admin and u['role'] not in STAFF:raise PermissionError('Accès réservé à l’administration.')
  return u
 def load_cart(self,c,uid):
  if not cloud_state.enabled():return
  match=re.search(r'(?:^|;\s*)lex_cart=([^;]+)',self.headers.get('Cookie',''))
  if match:
   c.execute('DELETE FROM cart WHERE user_id=?',(uid,))
   for item in cloud_state.verify_cart(match.group(1),uid):
    if c.execute("SELECT 1 FROM items WHERE id=? AND status='published'",(item['item_id'],)).fetchone():
     c.execute('INSERT OR IGNORE INTO cart VALUES(?,?,?)',(uid,item['item_id'],item['quantity']))
 def allowed_host(self):
  host=self.headers.get('Host','').split(':')[0].lower()
  return host in ('localhost','127.0.0.1') or bool(os.environ.get('VERCEL'))
 def allowed_origin(self):
  origin=self.headers.get('Origin','')
  if origin in (f'http://localhost:{PORT}',f'http://127.0.0.1:{PORT}'): return True
  return bool(os.environ.get('VERCEL')) and urlparse(origin).scheme=='https' and urlparse(origin).netloc.lower()==self.headers.get('Host','').lower()
 def do_GET(self):
  if not self.allowed_host():return self.reply({'error':'Hôte non autorisé.'},403)
  path=urlparse(self.path).path
  if path.startswith('/api/receipt/'):
   try:
    _,_,_,rid,token=path.split('/')
    if not hmac.compare_digest(token,training.signature(rid)):raise ValueError()
    with db() as c:
     rid,_,index=rid.partition('~')
     records=training.read(c)
     paid=training.dated(records,records[training.payment_key(str(uuid.UUID(rid)),int(index or 0))])
     raw=training.receipt(paid)
   except Exception:return self.reply({'error':'Reçu indisponible.'},404)
   self.send_response(200);self.send_header('Content-Type','application/pdf');self.send_header('Cache-Control','private,no-store')
   self.send_header('Content-Disposition','attachment; filename="'+paid['number']+'.pdf"');self.send_header('Content-Length',str(len(raw)))
   self.headers_security();self.end_headers();self.wfile.write(raw);return
  if path.startswith('/api/cover/'):
   name=path.rsplit('/',1)[-1]
   if not re.fullmatch(r'[a-f0-9]{40}\.(png|jpg|webp)',name):return self.reply({'error':'Image introuvable.'},404)
   try:
    if supabase_configured():
     from supabase_client import download_file
     raw=download_file('course-files','covers/'+name)
    else:raw=(DATA/'covers'/name).read_bytes()
    self.send_response(200);self.send_header('Content-Type',{'png':'image/png','jpg':'image/jpeg','webp':'image/webp'}[name.rsplit('.',1)[-1]])
    self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','public, max-age=31536000, immutable');self.headers_security();self.end_headers();self.wfile.write(raw)
   except Exception:self.reply({'error':'Image indisponible.'},404)
   return
  if path=='/api/seo':
   with db() as c:
    if 'certificat' in self.path or 'contenu' in self.path:publishing.catalogue(c)
    return self.reply(seo.metadata(c,parse_qs(urlparse(self.path).query).get('route',['/'])[0],self.headers.get('Host','')))
  if path in ('/robots.txt','/sitemap.xml'):
   with db() as c:
    if path=='/sitemap.xml':publishing.catalogue(c)
    body=seo.robots(self.headers.get('Host','')) if path=='/robots.txt' else seo.sitemap(c,self.headers.get('Host',''))
   return self.page_response(body,'text/plain' if path=='/robots.txt' else 'application/xml')
  if path=='/index.html':
   self.send_response(301);self.send_header('Location','/');self.end_headers();return
  if not path.startswith('/api/') and (path=='/' or not Path(path).suffix):
   with db() as c:
    catalog_page=path.strip('/') in (*seo.KINDS,'certificats') or path.startswith('/contenu/')
    if catalog_page:publishing.catalogue(c)
    body,meta=seo.document(c,self.path,self.headers.get('Host',''))
    if catalog_page and cloud_state.enabled() and not re.search(r'(?:^|; *)lex_(cloud|supabase|session)=',self.headers.get('Cookie','')):
     payload=json.dumps(bootstrap_payload(c,None),ensure_ascii=True).replace('<',chr(92)+'u003c')
     body=body.replace('window.lexBootstrap=window.lexBootstrap||fetch','window.lexBootstrap='+payload+';window.lexBootstrap=window.lexBootstrap||fetch',1)
   return self.page_response(body,'text/html',meta['status'],meta['robots'])
  if not path.startswith('/api/'):
   if path=='/':self.path='/index.html'
   return super().do_GET()
  try:
   with db() as c:
    publishing.catalogue(c)
    u=self.identity(c)
    if path.startswith('/api/media/'):
     ident,part=path.split('/')[-2:]
     row=c.execute("SELECT * FROM items WHERE id=? AND kind IN ('resource','gallery') AND status='published'",(ident,)).fetchone()
     if not row:return self.reply({'error':'Indisponible'},404)
     obj=json.loads(row['payload'])
     if row['kind']=='resource' and obj.get('price')!=0:raise PermissionError()
     media=obj['media'];index=int(part)
     if not 0<=index<len(media['parts']):return self.reply({'error':'Indisponible'},404)
     raw=media_store.read(DATA,media['uid']+'-'+str(index)+'-'+media['parts'][index])
     self.send_response(200);self.send_header('Content-Length',str(len(raw)));self.send_header('Content-Type','application/octet-stream');self.headers_security();self.end_headers();self.wfile.write(raw);return
    if path=='/api/bootstrap':
     # Une seule source alimente l'administration et le site public pendant
     # la migration : la base locale validée par le cabinet. Supabase est une
     # sauvegarde et ne doit pas injecter de doublons dans le catalogue.
     return self.reply(bootstrap_payload(c,u))
    if path.startswith('/api/item/'):
     itemid=unquote(path.split('/')[-1]);r=c.execute('SELECT * FROM items WHERE id=?',(itemid,)).fetchone()
     if not r or r['kind']=='settings' or (r['status']!='published' and (not u or u['role'] not in STAFF)):return self.reply({'error':'Contenu introuvable.'},404)
     access=bool(u and (u['role'] in STAFF or c.execute('SELECT 1 FROM enrollments WHERE user_id=? AND item_id=?',(u['id'],itemid)).fetchone()))
     data=pack(r,access);data['access']=access
     if not u or u['role'] not in STAFF:
      for m in data.get('modules',[]):
       for q in m.get('quiz',[]):q.pop('correct',None)
     data['files']=[dict(x) for x in c.execute('SELECT id,name,mime,size FROM uploads WHERE item_id=?',(itemid,))]
     data['completed']=[x[0] for x in c.execute('SELECT module_id FROM progress WHERE user_id=? AND item_id=?',(u['id'],itemid))] if u else []
     return self.reply(data)
    if path=='/api/account':
     u=self.need(c);uid=u['id'];result={}
     self.load_cart(c,uid)
     if cloud_state.enabled():cloud_state.sync_orders(c)
     result['favorites']=[x[0] for x in c.execute('SELECT item_id FROM favorites WHERE user_id=?',(uid,))]
     result['enrollments']=[dict(x) for x in c.execute('SELECT item_id,created FROM enrollments WHERE user_id=?',(uid,))]
     result['progress']=[dict(x) for x in c.execute('SELECT item_id,module_id,completed FROM progress WHERE user_id=?',(uid,))]
     result['cart']=[dict(x) for x in c.execute('SELECT item_id,quantity FROM cart WHERE user_id=?',(uid,))]
     result['orders']=[dict(x) for x in c.execute('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC',(uid,))]
     result['events']=[x[0] for x in c.execute('SELECT item_id FROM event_registrations WHERE user_id=?',(uid,))]
     result['notifications']=[dict(x) for x in c.execute('SELECT * FROM notifications WHERE user_id=? ORDER BY created DESC',(uid,))]
     result['downloads']=[dict(x) for x in c.execute('SELECT name,created FROM downloads WHERE user_id=? ORDER BY created DESC',(uid,))]
     result['certificates']=[dict(x) for x in c.execute('SELECT id,title,created FROM certificates WHERE user_id=? ORDER BY created DESC',(uid,))]
     return self.reply(result)
    if path.startswith('/api/certificate/'):
     u=self.need(c);cert=c.execute('SELECT * FROM certificates WHERE id=? AND user_id=?',(path.split('/')[-1],u['id'])).fetchone()
     if not cert:return self.reply({'error':'Attestation introuvable.'},404)
     def pdf_text(s):return s.replace('\\','\\\\').replace('(','\\(').replace(')','\\)').encode('cp1252','replace')
     texts=[(25,65,730,'LEX ASSOCIÉS'),(22,65,665,'ATTESTATION DE FIN DE PARCOURS'),(13,65,610,'Cette attestation confirme la validation du parcours par'),(19,65,570,cert['name'][:65]),(13,65,525,cert['title'][:82]),(11,65,450,'Date : '+time.strftime('%d/%m/%Y',time.gmtime(cert['created']))),(10,65,425,'Référence : '+cert['id']),(10,65,370,'Validation des modules et des évaluations du parcours.'),(9,65,340,'Cette attestation ne constitue pas un diplôme reconnu par l’État.')]
     stream=b'\n'.join(b'BT /F1 '+str(sz).encode()+b' Tf '+str(x).encode()+b' '+str(y).encode()+b' Td ('+pdf_text(t)+b') Tj ET' for sz,x,y,t in texts)
     objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream']
     raw=b'%PDF-1.4\n';offsets=[0]
     for n,obj in enumerate(objects,1):offsets.append(len(raw));raw+=str(n).encode()+b' 0 obj\n'+obj+b'\nendobj\n'
     xref=len(raw);raw+=b'xref\n0 6\n0000000000 65535 f \n'+b''.join(f'{o:010d} 00000 n \n'.encode() for o in offsets[1:])+b'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+str(xref).encode()+b'\n%%EOF'
     self.send_response(200);self.send_header('Content-Type','application/pdf');self.send_header('Content-Disposition','attachment; filename="attestation-lex-associes.pdf"');self.send_header('Content-Length',str(len(raw)));self.headers_security();self.end_headers();self.wfile.write(raw);return
    if path=='/api/security':
     return self.reply(get_security(c,self.need(c)))
    if path=='/api/admin/audit':
     u=self.need(c,True)
     if u['role']=='editor':raise PermissionError('Accès réservé aux administrateurs.')
     return self.reply({'events':[dict(r) for r in c.execute('SELECT * FROM audit ORDER BY id DESC LIMIT 300')]})
    if path=='/api/admin/overview':
     u=self.need(c,True)
     if u['role']=='editor':raise PermissionError('Accès réservé aux administrateurs.')
     if cloud_state.enabled():cloud_state.sync_orders(c)
     return self.reply(admin_get(c,parse_qs(urlparse(self.path).query)))
    if path=='/api/admin':
     u=self.need(c,True)

     if u['role']=='editor':return self.reply({'items':[pack(r,True) for r in c.execute("SELECT * FROM items WHERE status!='unavailable' AND kind!='settings' ORDER BY updated DESC")],'messages':[],'registrations':[],'newsletter':[],'orders':[],'users':[]})
     return self.reply({**publishing.inbox(c),'notification':publishing.setting(c,'notifications').get('recipient',os.environ.get('CONTACT_NOTIFICATION_EMAIL','lexassocies7@gmail.com')),'items':[pack(r,True) for r in c.execute("SELECT * FROM items WHERE status!='unavailable' AND kind!='settings' ORDER BY updated DESC")],'orders':[],'users':[]})
    if path.startswith('/api/file/'):
     r=c.execute('SELECT uploads.*,items.payload,items.status,items.kind FROM uploads JOIN items ON uploads.item_id=items.id WHERE uploads.id=?',(path.split('/')[-1],)).fetchone()
     if not r:return self.reply({'error':'Fichier introuvable.'},404)
     p=json.loads(r['payload'])
     public_pdf=r['kind']=='resource' and r['status']=='published' and p.get('price')==0 and any(a.get('id')==r['id'] and a.get('preview') for a in p.get('_attachments',[]))
     if not public_pdf:u=self.need(c)
     if not public_pdf and u['role'] not in STAFF and (r['status']!='published' or (p.get('price')!=0 and not c.execute('SELECT 1 FROM enrollments WHERE user_id=? AND item_id=?',(u['id'],r['item_id'])).fetchone())):raise PermissionError('Ce contenu nécessite un accès autorisé.')
     if r['path'].startswith('supabase:'):
      from supabase_client import download_file
      raw=download_file('course-files',r['path'][9:])
     else:raw=(DATA/'files'/r['path']).read_bytes()
     if public_pdf:
      self.send_response(200);self.send_header('Content-Type','application/pdf');self.send_header('Content-Disposition','inline');self.send_header('Content-Length',str(len(raw)));self.headers_security();self.end_headers();self.wfile.write(raw);return
     c.execute('INSERT INTO downloads VALUES(?,?,?,?,?)',(secrets.token_hex(12),u['id'],r['id'],r['name'],time.time()));self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+__import__('urllib.parse',fromlist=['quote']).quote(r['name']));self.send_header('Content-Length',str(len(raw)));self.headers_security();self.end_headers();self.wfile.write(raw);return
    return self.reply({'error':'Page introuvable.'},404)
  except PermissionError as e:self.reply({'error':str(e)},403)
  except Exception:self.reply({'error':'Le service est momentanément indisponible.'},500)
 def page_response(self,body,mime,status=200,robots=None):
  raw=body.encode('utf-8');self.send_response(status);self.send_header('Content-Type',mime+'; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.headers_security()
  if robots:self.send_header('X-Robots-Tag',robots)
  self.end_headers();self.wfile.write(raw)
 def do_POST(self):
  if not self.allowed_host() or not self.allowed_origin():
   return self.reply({'error':'Origine non autorisée.'},403)
  try:
   length=int(self.headers.get('Content-Length','0'))
   if length>15*1024*1024:raise ValueError('Fichier trop volumineux (10 Mo maximum).')
   data=json.loads(self.rfile.read(length));path=urlparse(self.path).path;now=time.time()
   if path=='/api/training-tick':
    token=self.headers.get('X-Lex-Tick','')
    if not token or not hmac.compare_digest(hashlib.sha256(token.encode()).hexdigest(),training.TICK):raise PermissionError('Accès refusé.')
    with db() as c:return self.reply(training.tick(c,send_message_email))
   with db() as c:
    publishing.catalogue(c)
    self.transaction=c
    if path=='/api/visit':
     visitor=self.identity(c)
     return self.reply(track_visit(c,data,now,visitor,self.headers))
    if path in ('/api/register','/api/login','/api/admin/setup','/api/recover','/api/contact','/api/newsletter','/api/formation-registration'):
     n=c.execute('SELECT COUNT(*) FROM attempts WHERE ip=? AND action=? AND created>?',(self.client_address[0],path,now-600)).fetchone()[0]
     if n>=30:return self.reply({'error':'Trop de tentatives. Réessayez dans quelques minutes.'},429)
     c.execute('INSERT INTO attempts VALUES(?,?,?)',(self.client_address[0],path,now));c.execute('DELETE FROM attempts WHERE created<?',(now-3600,));c.commit()
    if path=='/api/recover':return self.reply(recover(c,data,password,email))
    if path in ('/api/register','/api/login','/api/admin/setup'):
     mail=email(data.get('email'));pw=clean(data.get('password'),256)
     if path in ('/api/register','/api/admin/setup'):
      if len(pw)<10:raise ValueError('Choisissez un mot de passe de 10 caractères minimum.')
      name=clean(data.get('name'),160)
      if not name:raise ValueError('Indiquez votre nom.')
      if not c.in_transaction:c.execute('BEGIN IMMEDIATE')
      role='member'
      if path=='/api/admin/setup':
       if c.execute("SELECT 1 FROM users WHERE role='owner'").fetchone():raise ValueError('Un administrateur est déjà configuré.')
       if not hmac.compare_digest(clean(data.get('setup_code'),100),(DATA/'admin-setup-code.txt').read_text().strip()):raise PermissionError('Code de configuration incorrect.')
       role='owner'
      try:c.execute('INSERT INTO users VALUES(?,?,?,?,?,?)',(secrets.token_hex(12),name,mail,password(pw),role,now))
      except sqlite3.IntegrityError:raise ValueError('Cette adresse est déjà utilisée. Connectez-vous.')
     u=c.execute('SELECT * FROM users WHERE email=?',(mail,)).fetchone()
     local_ok=bool(u and not suspended(c,u['id']) and hmac.compare_digest(password(pw,u['password'].split(':')[0]),u['password']))
     remote_token=None
     if not local_ok and path=='/api/login' and supabase_configured():
      try:
       remote=supabase_auth_login(mail,pw); remote_token=remote.get('access_token'); profile=(supabase_request('/rest/v1/profiles?select=id,name,role,suspended&id=eq.'+remote['user']['id']) or [])
       if remote.get('user') and (not profile or not profile[0].get('suspended')):
        rid=remote['user']['id']; name=(profile[0].get('name') if profile else '') or mail.split('@')[0]
        role=(profile[0].get('role') if profile else 'member') or 'member'
        if not u:c.execute('INSERT INTO users VALUES(?,?,?,?,?,?)',(rid,name,mail,password(secrets.token_urlsafe(24)),role,now))
        c.execute('UPDATE users SET name=?,role=? WHERE email=?',(name,role,mail));u=c.execute('SELECT * FROM users WHERE email=?',(mail,)).fetchone();local_ok=True
      except Exception: pass
     if not local_ok:raise ValueError('E-mail ou mot de passe incorrect.')
     # Même pour un compte local existant, établir une session Supabase
     # persistante afin que les requêtes suivantes Vercel restent authentifiées.
     if path=='/api/login' and supabase_configured() and not remote_token:
      try: remote_token=supabase_auth_login(mail,pw).get('access_token')
      except Exception: pass
     token=secrets.token_hex(32);c.execute('DELETE FROM sessions WHERE expires<?',(now,));c.execute('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),u['id'],now+86400*7));cookies=[f'lex_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800']
     if remote_token: cookies.append(f'lex_supabase={remote_token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600')
     if cloud_state.enabled():cookies.append(f'lex_cloud={cloud_state.sign_user(u)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800')
     return self.reply({'ok':True},cookie=cookies)
    if path=='/api/logout':
     u=self.identity(c)
     cookie=self.headers.get('Cookie','');match=re.search(r'lex_session=([a-f0-9]{64})',cookie)
     if match:c.execute('DELETE FROM sessions WHERE token=?',(hashlib.sha256(match[1].encode()).hexdigest(),))
     return self.reply({'ok':True},cookie=['lex_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0','lex_supabase=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0','lex_cloud=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'])
    if path=='/api/formation-registration':
     itemid=clean(data.get('course_id'),120);course_title=''
     if itemid.startswith('certificate:'):
      certificate_id=itemid.split(':',1)[1]
      certificate=c.execute("SELECT title,payload FROM items WHERE id=? AND kind='certificate' AND status='published'",(certificate_id,)).fetchone()
      if not certificate:raise ValueError('Ce certificat n’est plus disponible pour les inscriptions.')
      course_title=certificate['title']
     else:
      row=c.execute("SELECT id,title,kind,status FROM items WHERE id=?",(itemid,)).fetchone()
      if not row or row['kind']!='formation' or row['status']!='published':raise ValueError('Cette formation n’est plus disponible pour les inscriptions.')
      course_title=row['title']
     name=clean(data.get('name'),160);mail=email(data.get('email'));phone=clean(data.get('phone'),40)
     if not name:raise ValueError('Indiquez votre nom complet.')
     if not re.fullmatch(r'[+0-9(). /-]{6,40}',phone) or len(re.sub(r'\D','',phone))<6:raise ValueError('Indiquez un numéro de téléphone ou WhatsApp valide.')
     if data.get('consent') is not True:raise ValueError('Votre accord est nécessaire pour être recontacté.')
     civility=data.get('civility')
     mode=data.get('training_mode')
     if civility not in ('Madame','Mademoiselle','Monsieur'):raise ValueError('Choisissez votre civilité.')
     if mode not in ('Présentiel','En ligne'):raise ValueError('Choisissez le type de formation.')
     profession=clean(data.get('profession'),160)
     if profession not in ['Professionnel du droit', 'Clerc de commissaire de justice', 'Juriste d’entreprise', 'Juriste en cabinet', 'Étudiant en droit', 'Autre']:raise ValueError('Choisissez votre profil professionnel.')
     if profession=='Autre':
      other=clean(data.get('other_profile'),150)
      if not other:raise ValueError('Précisez votre profil professionnel.')
      profession='Autre – '+other
     from datetime import date as registration_day
     try:planned=registration_day.fromisoformat(str(data.get('registration_date','')))
     except ValueError:raise ValueError('Choisissez une date d’inscription valide.') from None
     today=time.strftime('%Y-%m-%d',time.gmtime(now))
     if itemid.startswith('certificate:'):
      chosen=training.select_session(c,certificate_id,json.loads(certificate['payload']),data.get('session'),today,planned.isoformat())
     if planned.isoformat()<today:raise ValueError('Choisissez aujourd’hui ou une date ultérieure.')
     details={'course_id':itemid,'course_title':course_title,'civility':civility,'training_mode':mode,'profession':profession,'registration_date':planned.isoformat(),'consent':True,'internal_note':''}
     if itemid.startswith('certificate:'):
      details['offer']=training.snapshot(chosen,profession,certificate_fee)
     mid=str(uuid.uuid4());subject='INSCRIPTION_FORMATION:'+itemid;body=json.dumps(details,ensure_ascii=False)
     c.execute('INSERT INTO messages(id,name,email,phone,subject,body,created,status) VALUES(?,?,?,?,?,?,?,?)',(mid,name,mail,phone,subject,body,now,'a_contacter'))
     if supabase_configured():
      try:supabase_request('/rest/v1/messages','POST',{'id':mid,'name':name,'email':mail,'phone':phone,'subject':subject,'body':body,'status':'a_contacter'},None)
      except Exception:raise ValueError('La demande n’a pas pu être enregistrée. Réessayez dans quelques instants.') from None
     c.commit()
     if itemid.startswith('certificate:'):
      sent,reason=False,'unexpected_error'
      try:
       sent,reason=notify_candidate(f'{civility} {name}',mail,course_title,mode,profession,chosen,publishing.setting(c,'site'))
       if not sent:print('candidate_email',mid,reason,flush=True)
      except Exception:print('candidate_email',mid,'unexpected_error',flush=True)
      try:
       if not cloud_state.enabled():training.read(c)
       training.store(c,{training.key('initial',mid):dict(type='mail',rid=mid,kind='initial',at=training.now().isoformat(),ok=sent,result=reason)})
      except Exception:print('candidate_log_failed',mid,flush=True)
      try:
       sent,reason=notify_registration_admin(name,mail,phone,profession,course_title,planned,civility,mode,chosen.get('dates') or chosen.get('session'))
       if not sent:print('registration_admin_email',mid,reason,flush=True)
      except Exception:print('registration_admin_email',mid,'unexpected_error',flush=True)
     return self.reply({'ok':True,'message':'Votre demande d’inscription est transmise. Notre équipe vous contactera pour confirmer les modalités de la formation.'})
    if path=='/api/contact':
     name=clean(data.get('name'),160);body=clean(data.get('message'));mail=email(data.get('email'))
     if not name or not body:raise ValueError('Complétez votre nom et votre message.')
     mid=str(uuid.uuid4()); phone=clean(data.get('phone'),40); subject=clean(data.get('subject'),160)
     if subject.startswith('INSCRIPTION_FORMATION:'):subject='Contact : '+subject
     c.execute('INSERT INTO messages(id,name,email,phone,subject,body,created) VALUES(?,?,?,?,?,?,?)',(mid,name,mail,phone,subject,body,now))
     if supabase_configured():
      try: supabase_request('/rest/v1/messages','POST',{'id':mid,'name':name,'email':mail,'phone':phone,'subject':subject,'body':body},None)
      except Exception:raise ValueError('Message non enregistré. Réessayez.')
     notified,email_error=notify_contact(name,mail,phone,subject,body,publishing.setting(c,'notifications').get('recipient'))
     return self.reply({'ok':True,'email_sent':notified,'email_error_code':None if notified else email_error,'message':'Votre demande est enregistrée et consultable par le cabinet dans son administration.'})
    if path=='/api/newsletter':
     if not data.get('consent'):raise ValueError('Votre accord est nécessaire pour vous inscrire.')
     mail=email(data.get('email')); name=clean(data.get('name'),160); interests=json.dumps(data.get('interests',[]))
     c.execute('INSERT INTO newsletter VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,interests=excluded.interests',(mail,name,interests,now))
     if supabase_configured():
      try: supabase_request('/rest/v1/newsletter?on_conflict=email','POST',{'email':mail,'name':name,'interests':interests},None)
      except Exception:raise ValueError('Abonnement non enregistré. Réessayez.')
     return self.reply({'ok':True,'message':'Votre inscription est enregistrée. Vous pourrez demander sa suppression au cabinet.'})
    u=self.need(c);uid=u['id']
    if path in ('/api/cart','/api/order'):
     self.load_cart(c,uid);self.cart_user=uid
    if path.startswith('/api/security/'):
     result=account_action(c,path,data,u,password,email)
     if result is None:return self.reply({'error':'Action inconnue.'},404)
     return self.reply(result)
    if path=='/api/profile':
     name=clean(data.get('name'),160)
     if not name:raise ValueError('Indiquez votre nom.')
     c.execute('UPDATE users SET name=? WHERE id=?',(name,uid))
     if data.get('new_password'):
      old=clean(data.get('current_password'),256);new=clean(data['new_password'],256)
      if not hmac.compare_digest(password(old,u['password'].split(':')[0]),u['password']):raise ValueError('Mot de passe actuel incorrect.')
      if len(new)<10:raise ValueError('10 caractères minimum pour le nouveau mot de passe.')
      c.execute('UPDATE users SET password=? WHERE id=?',(password(new),uid));c.execute('DELETE FROM sessions WHERE user_id=?',(uid,));c.execute('DELETE FROM account_tokens WHERE user_id=?',(uid,))
     audit(c,u,'Profil modifié',uid)
     return self.reply({'ok':True})
    if path=='/api/notifications':c.execute('UPDATE notifications SET seen=1 WHERE user_id=?',(uid,));return self.reply({'ok':True})
    if path.startswith('/api/admin/'):
     if not c.in_transaction:c.execute('BEGIN IMMEDIATE')
     u=self.need(c,True)
     if path=='/api/admin/media':
      return self.reply(media_store.upload(DATA,data,pdf_preview))
     if path=='/api/admin/settings':
      publishing.configure(c,data.get('key'),data.get('value'),u['role'])
      return self.reply({'ok':True})
     if u['role']=='editor' and path not in ('/api/admin/item','/api/admin/upload','/api/admin/upload-remove','/api/admin/cover-upload','/api/admin/archive'):raise PermissionError('Le rôle rédacteur est limité aux contenus.')
     self.audit_actor=u;self.audit_action=path;self.audit_target=clean(data.get('id') or data.get('item_id') or data.get('item',{}).get('title'),250)
     if path=='/api/admin/training':
      self.audit_action+='/' + clean(data.get('action'),30)
      return self.reply(training.handle(c,data,u['id'],certificate_fee,send_message_email))
     if path=='/api/admin/order' and cloud_state.enabled():cloud_state.sync_orders(c)
     handled=admin_post(c,path,data,uid,now)
     if handled is not None:return self.reply(handled)
     if path=='/api/admin/cover-upload':
      raw=base64.b64decode(data.get('content',''),validate=True)
      if not raw or len(raw)>2*1024*1024:raise ValueError('Choisissez une image de 2 Mo maximum.')
      ext='png' if raw.startswith(b'\x89PNG\r\n\x1a\n') else 'jpg' if raw.startswith(b'\xff\xd8\xff') else 'webp' if raw.startswith(b'RIFF') and raw[8:12]==b'WEBP' else None
      if not ext:raise ValueError('Choisissez une image PNG, JPEG ou WebP valide.')
      name=secrets.token_hex(20)+'.'+ext;mime={'png':'image/png','jpg':'image/jpeg','webp':'image/webp'}[ext]
      if supabase_configured():supabase_upload('course-files','covers/'+name,raw,mime)
      else:
       (DATA/'covers').mkdir(exist_ok=True);(DATA/'covers'/name).write_bytes(raw)
      return self.reply({'ok':True,'image':'/api/cover/'+name})
     if path=='/api/admin/item':
      p=data.get('item',{});itemid=clean(p.get('id'),120) or secrets.token_hex(10);title=clean(p.get('title'),250);kind=p.get('kind');status=p.get('status','draft')
      if itemid.startswith('config-'):raise ValueError('Identifiant réservé.')
      if kind not in ('formation','document','resource','article','event','live','trainer','plan','watch','gallery','certificate','training_fields'):raise ValueError('Type de contenu invalide.')
      if kind=='training_fields':
       fields=p.get('fields')
       if itemid!='training-fields' or status!='published' or not isinstance(fields,list) or len(fields)>300:raise ValueError('Liste de domaines invalide.')
       names=set()
       for field in fields:
        if not isinstance(field,dict) or any(not isinstance(field.get(k),str) or not field[k].strip() or len(field[k])>limit for k,limit in [('title',140),('description',350)]):raise ValueError('Vérifiez les titres et descriptions.')
        key=field['title'].strip().casefold()
        if key in names:raise ValueError('Ce domaine existe déjà.')
        names.add(key)
      elif itemid=='training-fields':raise ValueError('Identifiant réservé.')
      if not title:raise ValueError('Un titre est obligatoire.')
      if status not in ('draft','published','archived'):raise ValueError('Statut invalide.')
      existing=c.execute('SELECT payload FROM items WHERE id=?',(itemid,)).fetchone()
      p.pop('_supabase_id',None)
      if existing:
       stored=json.loads(existing['payload']);p['_attachments']=stored.get('_attachments',[])
       if stored.get('_supabase_id'):p['_supabase_id']=stored['_supabase_id']
      else:p.pop('_attachments',None)
      p['price']=None if p.get('price') is None or p.get('price')=='' else int(p['price'])
      if p['price'] is not None and p['price']<0:raise ValueError('Prix invalide.')
      if p.get('media'):media_store.validate(p['media'],kind)
      validate_content(p)
      p['modules']=p.get('modules',[])
      for i,m in enumerate(p['modules']):
       m['id']=m.get('id') or f'module-{i+1}'
       if m.get('video') and not str(m['video']).startswith('https://'):raise ValueError('La vidéo doit utiliser une adresse HTTPS.')
      c.execute('INSERT INTO items VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,category=excluded.category,status=excluded.status,payload=excluded.payload,updated=excluded.updated',(itemid,kind,title,clean(p.get('category'),120),status,json.dumps(p,ensure_ascii=False),now))
      if supabase_configured():
       cloud_state.save_content(itemid,kind,title,clean(p.get('category'),120),status,p)
      return self.reply({'ok':True,'id':itemid})
     if path=='/api/admin/upload':
      itemid=clean(data.get('item_id'),120)
      if not c.execute('SELECT 1 FROM items WHERE id=?',(itemid,)).fetchone():raise ValueError('Enregistrez le contenu avant de joindre un fichier.')
      name=Path(clean(data.get('name'),180)).name
      if Path(name).suffix.lower() not in ('.pdf','.docx','.xlsx','.pptx','.txt','.png','.jpg','.jpeg','.mp4'):raise ValueError('Format non pris en charge.')
      raw=base64.b64decode(data.get('content',''),validate=True)
      if len(raw)>10*1024*1024:raise ValueError('10 Mo maximum par fichier.')
      fid=secrets.token_hex(20);mime=mimetypes.guess_type(name)[0] or 'application/octet-stream';file_path=fid
      row=c.execute('SELECT * FROM items WHERE id=?',(itemid,)).fetchone();p=json.loads(row['payload'])
      if supabase_configured():
       # Storage keys must remain ASCII; keep the original name in metadata.
       storage_path='attachments/'+fid+Path(name).suffix.lower()
       supabase_upload('course-files',storage_path,raw,mime)
       file_path='supabase:'+storage_path
      else:(DATA/'files'/fid).write_bytes(raw)
      attachment={'id':fid,'name':name,'mime':mime,'size':len(raw),'path':file_path}
      if row['kind']=='resource' and mime=='application/pdf':
       try:cover,pages=pdf_preview(raw)
       except Exception:raise ValueError('Aperçu impossible. Vérifiez que le PDF est lisible et sans mot de passe.')
       key=fid+'.jpg'
       if supabase_configured():supabase_upload('course-files','covers/'+key,cover,'image/jpeg')
       else:
        (DATA/'covers').mkdir(exist_ok=True)
        (DATA/'covers'/key).write_bytes(cover)
       attachment.update(preview='/api/cover/'+key,pages=pages)
      p['_attachments']=[*p.get('_attachments',[]),attachment]
      if supabase_configured():cloud_state.save_content(itemid,row['kind'],row['title'],row['category'],row['status'],p)
      c.execute('INSERT INTO uploads VALUES(?,?,?,?,?,?)',(fid,itemid,name,mime,len(raw),file_path))
      c.execute('UPDATE items SET payload=?,updated=? WHERE id=?',(json.dumps(p),now,itemid))
      return self.reply({'ok':True,'id':fid})
     if path=='/api/admin/upload-remove':
      fid=clean(data.get('id'),120);itemid=clean(data.get('item_id'),120)
      file=c.execute('SELECT * FROM uploads WHERE id=? AND item_id=?',(fid,itemid)).fetchone()
      if not file:raise ValueError('Fichier introuvable.')
      row=c.execute('SELECT * FROM items WHERE id=?',(itemid,)).fetchone();p=json.loads(row['payload'])
      p['_attachments']=[f for f in p.get('_attachments',[]) if f['id']!=fid]
      if supabase_configured():cloud_state.save_content(itemid,row['kind'],row['title'],row['category'],row['status'],p)
      c.execute('DELETE FROM uploads WHERE id=?',(fid,))
      c.execute('UPDATE items SET payload=?,updated=? WHERE id=?',(json.dumps(p),now,itemid))
      return self.reply({'ok':True})
     if path=='/api/admin/registration':
      rid=clean(data.get('id'),80);status=clean(data.get('status'),30);note=clean(data.get('internal_note'),3000)
      if status not in ('a_contacter','en_attente','confirmee'):raise ValueError('Choisissez un statut valide.')
      publishing.update_registration(c,rid,status,note)
      return self.reply({'ok':True})
     if path=='/api/admin/message':
      mid=clean(data.get('id'),120)
      if supabase_configured():supabase_request('/rest/v1/messages?id=eq.'+str(uuid.UUID(mid)),'PATCH',{'status':'processed'})
      c.execute("UPDATE messages SET status='processed' WHERE id=?",(mid,))
      return self.reply({'ok':True})
     if path=='/api/admin/newsletter-delete':
      mail=email(data.get('email'))
      if supabase_configured():supabase_request('/rest/v1/newsletter?email=eq.'+publishing.quote(mail,safe=''),'DELETE')
      c.execute('DELETE FROM newsletter WHERE email=?',(mail,))
      return self.reply({'ok':True})
     return self.reply({'error':'Action d’administration inconnue. Actualisez la page pour charger la dernière version.'},404)
    if path=='/api/order':
     delivery={k:clean(data.get(k),n) for k,n in [('last_name',100),('first_name',100),('phone',40),('address',1000)]}
     if not all(delivery.values()):raise ValueError('Complétez votre nom, vos prénoms, votre téléphone et votre adresse de livraison.')
     if not re.fullmatch(r'[+0-9(). /-]{6,40}',delivery['phone']) or len(re.sub(r'\D','',delivery['phone']))<6:raise ValueError('Indiquez un numéro de téléphone valide.')
     request_id=clean(data.get('request_id'),80)
     if not re.fullmatch(r'[a-zA-Z0-9-]{16,80}',request_id):raise ValueError('Identifiant de commande invalide. Rouvrez le formulaire.')
     oid=str(uuid.uuid5(uuid.NAMESPACE_URL,'lex-associes:order:'+uid+':'+request_id))
     if cloud_state.enabled():cloud_state.sync_orders(c)
     if c.execute('SELECT 1 FROM orders WHERE id=? AND user_id=?',(oid,uid)).fetchone():
      c.execute('DELETE FROM cart WHERE user_id=?',(uid,))
      return self.reply({'ok':True,'id':oid,'message':'Votre commande a été transmise à notre équipe.'})
     rows=list(c.execute("SELECT items.*,cart.quantity FROM cart JOIN items ON items.id=cart.item_id WHERE cart.user_id=? AND items.status='published'",(uid,)))
     if not rows:raise ValueError('Votre panier est vide.')
     lines=[];total=0
     for r in rows:
      p=pack(r);price=p.get('price')
      if not p.get('purchasable') or p.get('demo') or not isinstance(price,int) or price<=0:raise ValueError('Un article ne peut pas être commandé.')
      lines.append({'id':r['id'],'title':r['title'],'price':price,'quantity':r['quantity']});total+=price*r['quantity']
     if supabase_configured():cloud_state.save_order(oid,u,total,lines,delivery)
     c.execute('INSERT INTO orders(id,user_id,status,total,lines,created,delivery) VALUES(?,?,?,?,?,?,?)',(oid,uid,'pending',total,json.dumps(lines),now,json.dumps(delivery)))
     c.execute('DELETE FROM cart WHERE user_id=?',(uid,))
     return self.reply({'ok':True,'id':oid,'message':'Votre commande a été transmise à notre équipe.'})
    itemid=clean(data.get('id'),120);r=c.execute("SELECT * FROM items WHERE id=? AND status='published'",(itemid,)).fetchone()
    if not r:raise ValueError('Contenu introuvable.')
    p=pack(r,True)
    if path=='/api/favorite':
     if data.get('remove'):c.execute('DELETE FROM favorites WHERE user_id=? AND item_id=?',(uid,itemid))
     else:c.execute('INSERT OR IGNORE INTO favorites VALUES(?,?)',(uid,itemid))
    elif path=='/api/certificate':
     modules=p.get('modules',[])
     if p['kind']!='formation' or p.get('demo') or not p.get('attestation') or not modules or not all(m.get('body') for m in modules):raise ValueError('Ce parcours ne permet pas la délivrance d’une attestation.')
     completed={x[0] for x in c.execute('SELECT module_id FROM progress WHERE user_id=? AND item_id=?',(uid,itemid))}
     if not all(m['id'] in completed for m in modules):raise ValueError('Validez tous les modules et leurs évaluations avant de demander votre attestation.')
     cid=secrets.token_hex(12);c.execute('INSERT OR IGNORE INTO certificates VALUES(?,?,?,?,?,?)',(cid,uid,itemid,p['title'],u['name'],now));cid=c.execute('SELECT id FROM certificates WHERE user_id=? AND item_id=?',(uid,itemid)).fetchone()[0]
     return self.reply({'ok':True,'id':cid})
    elif path=='/api/cart':
     if data.get('remove'):c.execute('DELETE FROM cart WHERE user_id=? AND item_id=?',(uid,itemid))
     else:
      if not p.get('purchasable') or p.get('demo') or not isinstance(p.get('price'),int) or p['price']<=0:raise ValueError('Cet article n’est pas encore disponible à l’achat.')
      if c.execute('SELECT count(*) FROM cart WHERE user_id=?',(uid,)).fetchone()[0]>=20 and not c.execute('SELECT 1 FROM cart WHERE user_id=? AND item_id=?',(uid,itemid)).fetchone():raise ValueError('20 articles différents maximum par commande.')
      q=max(1,min(10,int(data.get('quantity',1))));c.execute('INSERT INTO cart VALUES(?,?,?) ON CONFLICT(user_id,item_id) DO UPDATE SET quantity=excluded.quantity',(uid,itemid,q))
    elif path=='/api/enroll':
     if p['kind']!='formation' or p.get('price')!=0 or not p.get('modules'):raise ValueError('L’inscription gratuite n’est pas disponible pour cette formation.')
     c.execute('INSERT OR IGNORE INTO enrollments VALUES(?,?,?)',(uid,itemid,now))
    elif path=='/api/progress':
     if not c.execute('SELECT 1 FROM enrollments WHERE user_id=? AND item_id=?',(uid,itemid)).fetchone():raise PermissionError('Inscrivez-vous à cette formation.')
     module=next((m for m in p.get('modules',[]) if m['id']==data.get('module')),None)
     if not module or not module.get('body'):raise ValueError('Ce module n’est pas encore disponible.')
     for n,q in enumerate(module.get('quiz',[])):
      if str(data.get('answers',{}).get(str(n)))!=str(q.get('correct')):raise ValueError('Une réponse est incorrecte. Relisez le module et réessayez.')
     c.execute('INSERT OR IGNORE INTO progress VALUES(?,?,?,?)',(uid,itemid,module['id'],now))
    elif path=='/api/event':
     if p['kind']!='event' or not p.get('date') or p.get('demo'):raise ValueError('Les inscriptions ouvriront après confirmation de l’événement.')
     if p.get('price',0)>0:raise ValueError('Le paiement doit être activé pour cet événement.')
     if not c.in_transaction:c.execute('BEGIN IMMEDIATE')
     count=c.execute('SELECT count(*) FROM event_registrations WHERE item_id=?',(itemid,)).fetchone()[0]
     if p.get('capacity') and count>=int(p['capacity']):raise ValueError('Cet événement est complet.')
     c.execute('INSERT OR IGNORE INTO event_registrations VALUES(?,?,?)',(uid,itemid,now))
     c.execute('INSERT INTO notifications VALUES(?,?,?,?,?,?)',(secrets.token_hex(12),uid,'Inscription confirmée : '+p['title'],'#/contenu/'+itemid,0,now))
    else:return self.reply({'error':'Action introuvable.'},404)
    return self.reply({'ok':True})
  except (ValueError,KeyError,TypeError) as e:self.reply({'error':str(e)},400)
  except PermissionError as e:self.reply({'error':str(e)},403)
  except Exception:self.reply({'error':'Impossible d’enregistrer. Réessayez.'},500)

if __name__=='__main__':
 initialize();print(f'LEX ASSOCIÉS : http://localhost:{PORT}',flush=True)
 ThreadingHTTPServer(('127.0.0.1',PORT),App).serve_forever()

