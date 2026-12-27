"""Private certificate payments, published programmes and mail journal."""
import base64, hashlib, hmac, io, json, re, uuid
from datetime import datetime, timezone, timedelta
from html import escape
from pathlib import Path
from urllib.parse import urlparse
from urllib.error import HTTPError
import cloud_state, supabase_client as remote, publishing

TICK='3be57cb16cd3cbd62ea34ba45e9ad3ef1d02e10985f56ae225e336cc1e258666'
def now():
    return datetime.now(timezone.utc).replace(tzinfo=None,microsecond=0)

def key(*args):
    return str(uuid.uuid5(uuid.NAMESPACE_URL,'lex-training:'+json.dumps(args)))

def money(n):
    return f'{n:,} FCFA'.replace(',',' ')

def read(c):
    if cloud_state.enabled():
        return {r['id']:r['payload'] for r in publishing.rows('contents?kind=eq.training_private&status=eq.draft&select=id,payload,created_at&order=id')}
    c.execute('CREATE TABLE IF NOT EXISTS training_private(id TEXT PRIMARY KEY,data TEXT)')
    return {k:json.loads(v) for k,v in c.execute('SELECT * FROM training_private')}

def store(c,records,replace=False):
    # One atomic insert for the registration and the transaction reference.
    if cloud_state.enabled():
        rows=[dict(id=k,kind='training_private',status='draft',title='Gestion privée',payload=v) for k,v in records.items()]
        try:remote.request('/rest/v1/contents'+('?on_conflict=id' if replace else ''),'POST',rows)
        except HTTPError as e:
            if e.code==409:raise ValueError('Paiement ou référence déjà enregistré. Actualisez la page.') from None
            raise
    else:
        import sqlite3
        try:
            c.executemany(('INSERT OR REPLACE' if replace else 'INSERT')+' INTO training_private VALUES(?,?)',[(k,json.dumps(v)) for k,v in records.items()])
            c.commit()
        except sqlite3.IntegrityError:
            c.rollback()
            raise ValueError('Paiement ou référence déjà enregistré.') from None

def snapshot(cert,profession,fee):
    return dict(session=cert.get('session') or 'À confirmer',venue=cert.get('venue') or 'Riviera Palmeraie, Ma Brioche d’Or',
                amount=None if profession.startswith('Autre') or not profession else fee(cert,profession=='Étudiant en droit'))

WARNING="L’auditeur doit régler la totalité du reliquat avant le début de la formation. À défaut, son inscription ne sera pas validée."

def ledger(records,rid):
    # Immutable instalments, including the original single-payment record.
    entries=[]
    while True:
        entry=records.get(payment_key(rid,len(entries)))
        if not entry:return entries
        entries.append(entry)
        if not entry.get('balance'):return entries

def payment_key(rid,index):
    return key('paid',rid) if not index else key('instalment',rid,index)

def participants(c,records,fee):
    certs={r['id']:json.loads(r['payload']) for r in c.execute("SELECT id,payload FROM items WHERE kind='certificate'")}
    result={}
    for r in publishing.inbox(c)['registrations']:
        x=r['details']
        if not isinstance(x,dict) or not str(x.get('course_id')).startswith('certificate:'):continue
        rid=r['id']
        cid=x['course_id'][12:]
        info=x.get('offer') or snapshot(certs.get(cid,{}),x.get('profession') or '',fee)
        entries=ledger(records,rid)
        paid=entries[-1] if entries else None
        result[rid]=paid or dict(**info,id=rid,cid=cid,name=r['name'],email=r['email'],phone=r['phone'],
            title=x.get('course_title',''),mode=x.get('training_mode',''),profile=x.get('profession',''),civility=x.get('civility',''))
        person=result[rid]
        if person['session']=='Février 2027' and cid in AGENDA and key('plan',cid,person['session']) not in records:
            person=dict(person,session=schedules(cid,records)[0]['session'])
        result[rid]=dated(records,person)
    return result

def receipt(p):
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.lib.utils import simpleSplit
    out=io.BytesIO()
    doc=Canvas(out,pagesize=(595,842),invariant=1)
    doc.setTitle(p['number'])
    doc.drawImage(str(Path(__file__).parent/'dist/assets/logo-lex-associes.png'),46,701,125,100,preserveAspectRatio=True,mask='auto')
    doc.setFillColorRGB(.02,.42,.46)
    doc.setFont('Helvetica-Bold',24)
    doc.drawRightString(549,750,'REÇU DE PAIEMENT')
    doc.setFont('Helvetica',13)
    doc.drawRightString(549,722,p['number'])
    doc.setStrokeColorRGB(1,.5,0)
    doc.line(46,690,549,690)
    y=655
    for label,value in [('Participant',p['name']),('Certificat',p['title']),('Session',p.get('dates',p['session'])),('Participation',p['mode']),
                        ('Date de paiement',p['date']),('Moyen',p['method']),('Référence',p['reference']),('Profil',p.get('profile') or 'Non précisé'),
                        ('Frais de formation',money(p['amount'])),('Versements antérieurs',money(p.get('prior',0))),
                        ('Ce versement',money(p.get('received',p['amount']))),('Total versé',money(p['amount']-p.get('balance',0))),
                        ('Reliquat à régler',money(p.get('balance',0)))]:
        if label=='Reliquat à régler' and p.get('balance'):doc.setFillColorRGB(.68,.24,0)
        doc.setFont('Helvetica-Bold',11)
        doc.drawString(46,y,label)
        doc.setFont('Helvetica',12)
        size=12
        while size>6 and any(doc.stringWidth(v,'Helvetica',size)>358 or len(simpleSplit(value,'Helvetica',size,358))>2 for v in simpleSplit(value,'Helvetica',size,358)):size-=1
        doc.setFont('Helvetica',size)
        for line in simpleSplit(value,'Helvetica',size,358):
            doc.drawString(185,y,line)
            y-=15
        y-=13
    if p.get('balance'):
        doc.setFont('Helvetica-Bold',11)
        for i,line in enumerate(simpleSplit('IMPORTANT – '+WARNING,'Helvetica-Bold',11,503)):
            doc.drawString(46,160-i*15,line)
    doc.setFillColorRGB(.02,.42,.46)
    doc.setFont('Helvetica',12)
    doc.saveState()
    doc.setFont('Helvetica-Oblique',13)
    doc.drawCentredString(595/2,105,'Merci pour votre aimable paiement, à très bientôt.')
    doc.restoreState()
    doc.drawString(46,65,'LEX ASSOCIÉS   |   Institut de formation à la pratique juridique   |   lexassocies7@gmail.com')
    doc.save()
    return out.getvalue()

def signature(rid):
    return hmac.new(cloud_state.session_key(),('receipt:'+rid).encode(),'sha256').hexdigest()

def validate_plan(data):
    slots=data['slots']
    if not isinstance(slots,list) or not 1<=len(slots)<=40:raise ValueError('Ajoutez de 1 à 40 séances.')
    clean=[]
    for s in slots:
        a,b=[datetime.strptime(s['day']+' '+s[k],'%Y-%m-%d %H:%M') for k in ('start','end')]
        if b<=a:raise ValueError('La fin doit suivre le début.')
        clean.append(dict(day=a.date().isoformat(),start=a.strftime('%H:%M'),end=b.strftime('%H:%M')))
    clean.sort(key=lambda s:s['day']+s['start'])
    if any(x['day']==y['day'] and x['end']>y['start'] for x,y in zip(clean,clean[1:])):raise ValueError('Deux séances se chevauchent.')
    link=data.get('link','').strip()
    if link and (not link.startswith('https://') or not urlparse(link).hostname or re.search(r'\s',link)):raise ValueError('Lien HTTPS requis.')
    venue=data['venue'].strip()
    if not venue or len(venue)>250 or len(link)>1200:raise ValueError('Vérifiez le lieu et le lien.')
    return dict(cid=data['cid'],session=data['session'],slots=clean,venue=venue,link=link)

def start(slot):
    return datetime.fromisoformat(slot['day']+'T'+slot['start'])

def calendar(p,plan,slots,place):
    def safe(v):
        return v.replace('\\','\\\\').replace('\r','').replace('\n','\\n').replace(';','\\;').replace(',','\\,')
    lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//LEX ASSOCIES//Formation//FR','METHOD:PUBLISH']
    for s in slots:
        a=start(s)
        b=datetime.fromisoformat(s['day']+'T'+s['end'])
        lines.extend(['BEGIN:VEVENT','UID:'+key(p['id'],plan['slots'].index(s))+'@lexassocies.com',
          'SEQUENCE:'+str(plan['version']),datetime.fromisoformat(plan['updated']).strftime('DTSTAMP:%Y%m%dT%H%M%SZ'),a.strftime('DTSTART:%Y%m%dT%H%M%SZ'),
          b.strftime('DTEND:%Y%m%dT%H%M%SZ'),'SUMMARY:'+safe(p['title']),'LOCATION:'+safe(place),'END:VEVENT'])
    return ('\r\n'.join(lines+['END:VCALENDAR',''])).encode()

def mail(p,plan,kind,slot=None):
    online=p['mode']=='En ligne'
    place=((plan or {}).get('link') or 'À distance · lien à venir') if online else (plan or p)['venue']
    title={'advance':'Confirmation de réception de votre avance','balance':'Rappel du reliquat de votre formation','payment':'Votre paiement est confirmé','programme':'Votre programme de formation est disponible','reminder':'Rappel de votre prochaine séance'}[kind]
    hello='Bonjour '+(p['civility']+' '+p['name']).strip()+','
    rows=[('Certificat',p['title']),('Session',p.get('dates',p['session'])),('Participation',p['mode']),('Lieu ou accès',place)]
    attachments=[]
    def attach(name,content):
        attachments.append(dict(filename=name,content=base64.b64encode(content).decode()))
    url=''
    if kind in ('payment','advance','balance'):
        rows.extend([('Frais de formation',money(p['amount'])),('Total versé',money(p['amount']-p.get('balance',0))),('Reliquat',money(p.get('balance',0)))])
    if kind in ('advance','balance'):
        rows=[r for r in rows if r[0]!='Lieu ou accès']
        intro=(f"Nous avons reçu votre versement de {money(p['received'])} par {p['method']}. Votre reçu est joint à ce mail." if kind=='advance' else
               'Votre formation commence le '+start(plan['slots'][0]).strftime('%d/%m/%Y à %H:%M')+' (heure d’Abidjan).')
        intro+=' '+WARNING+' Paiement par Wave ou Mobile Money au 05 74 44 13 75.'
        if kind=='advance':attach(p['number']+'.pdf',receipt(p))
    elif kind=='payment':
        intro=f"Nous avons reçu votre paiement de {money(p.get('received',p['amount']))} par {p['method']}. Votre inscription est confirmée. Votre reçu n° {p['number']} est joint à ce mail."
        attach(p['number']+'.pdf',receipt(p))
        if cloud_state.enabled():
            target=p['id']+('~'+str(p['index']) if p.get('index') else '')
            url='https://www.lexassocies.com/api/receipt/'+target+'/'+signature(target)
    else:
        intro='Voici le programme à jour de votre formation.' if not slot else 'Nous vous rappelons la date et les horaires de votre prochaine séance.'
    if kind in ('advance','balance'):pass
    elif plan:
        slots=[slot] if slot else plan['slots']
        for s in slots:
            rows.append((start(s).strftime('%d/%m/%Y'),s['start']+' – '+s['end']+' (heure d’Abidjan)'))
        attach('Ajouter-a-mon-calendrier.ics',calendar(p,plan,slots,place))
        intro+=' Ouvrez le fichier .ics joint pour ajouter les horaires à votre calendrier.'
    else:intro+=' Nous vous communiquerons les dates dès leur publication.'
    closing='Cordialement, L’équipe LEX ASSOCIÉS'
    text='\n\n'.join([hello,intro,url]+[k+' : '+v for k,v in rows]+[closing])
    table=''.join(f'<tr><th align="left">{escape(k)}</th><td>{escape(v)}</td></tr>' for k,v in rows)
    button=f'<p><a style="color:#066b76" href="{url}">Télécharger mon reçu</a></p>' if url else ''
    html=f"""<div style="max-width:560px;margin:auto;color:#102332;font:16px/1.6 Arial,sans-serif">
    <center><img src="https://www.lexassocies.com/assets/logo-lex-associes.png" width="120" alt="LEX ASSOCIÉS"></center>
    <h2 style="color:#067681">{title}</h2><p>{escape(hello)}</p><p style="padding:16px;background:#fff5e7;border-left:4px solid #ff8000">{escape(intro)}</p>
    {button}<table width="100%" cellpadding="8" style="background:#f3f6f8;overflow-wrap:anywhere">{table}</table><p>{closing}</p></div>"""
    return dict(to=[p['email']],subject=title+' – LEX ASSOCIÉS',text=text,html=html,attachments=attachments,reply_to='lexassocies7@gmail.com')

AGENDA=json.loads(Path(__file__).with_name('agenda2027.json').read_text())
MONTHS='janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split()

def label(slots):
    dates=[start(x) for x in slots]
    return ' et '.join(f"{d.day} {MONTHS[d.month-1]} {d.year}" for d in dates)

def schedules(cid,records):
    result=[]
    rows=list(AGENDA.get(cid,[]))
    ids={label(r['slots']) for r in rows}
    rows.extend(r for r in records.values() if r.get('cid')==cid and r.get('slots') and r.get('deadline') and r['session'] not in ids)
    for row in rows:
        session=row.get('session') or label(row['slots'])
        plan=records.get(key('plan',cid,session),{})
        slots=plan.get('slots',row['slots'])
        minutes=sum(int((datetime.fromisoformat(x['day']+'T'+x['end'])-start(x)).total_seconds()/60) for x in slots)
        capacity=plan.get('capacity',10)
        used=sum(1 for x in records.values() if x.get('cid')==cid and x.get('number') and not x.get('balance') and
                 (x.get('session')==session or (x.get('session')=='Février 2027' and row is rows[0] and not records.get(key('plan',cid,'Février 2027')))))
        result.append(dict(cid=cid,session=session,capacity=capacity,available=max(0,capacity-used),
            archived=records.get(key('archive',cid,session),{}).get('archived',False),dates=label(slots),deadline=plan.get('deadline',row['deadline']),
            venue=plan.get('venue','Riviera Palmeraie, Ma Brioche d’Or'),slots=slots,updated=plan.get('updated','2026-12-20T00:00:00'),version=plan.get('version',0),
            duration=f"{minutes//60} h"+(f" {minutes%60:02}" if minutes%60 else '')+f" en {len(slots)} séances"))
    return result

def agenda_for(records):
    ids=set(AGENDA)|{x['cid'] for x in records.values() if x.get('slots') and x.get('deadline')}
    return {cid:sorted(schedules(cid,records),key=lambda x:start(x['slots'][0])) for cid in ids}

def public_agenda(c):
    if cloud_state.enabled():
        fields='cid,session,slots,deadline,venue,capacity,updated,version,archived,number,balance'
        projection=','.join(f'{k}:payload->{k}' for k in fields.split(','))
        query='contents?kind=eq.training_private&status=eq.draft&or=(payload->>cid.not.is.null,payload->>archived.not.is.null)&order=id&select=id,created_at,'+projection
        records={r['id']:{k:v for k,v in r.items() if v is not None} for r in publishing.rows(query.replace('>', '%3E'))}
    else:records=read(c)
    return {cid:[x for x in rows if not x['archived']] for cid,rows in agenda_for(records).items()}

def plan_for(records,p):
    cid,session=p['cid'],p['session']
    existing=records.get(key('plan',cid,session))
    if existing:return existing
    options=schedules(cid,records)
    if options and session=='Février 2027':return plan_for(records,options[0])
    return next((x for x in options if x['session']==session),None)

def select_session(c,cid,cert,choice,today,planned):
    agenda=public_agenda(c)
    if cid not in agenda:return cert
    plan=next((x for x in agenda[cid] if x['session']==choice),None)
    if not plan or not plan["available"]:raise ValueError('Choisissez une session disponible.')
    if max(today,planned)>plan['deadline']:raise ValueError('La date limite de cette session est dépassée.')
    return dict(cert,session=plan['session'],dates=plan['dates'],training_duration=plan['duration'],venue=plan['venue'],slots=plan['slots'],deadline=plan['deadline'])

def dated(records,p):
    plan=plan_for(records,p)
    return dict(p,dates=label(plan['slots']),venue=plan['venue']) if plan else p

def deliver(c,records,p,kind,send,slot=None,manual=False):
    plan=plan_for(records,p)
    p=dated(records,p)
    if p.get('balance') and kind not in ('advance','balance'):raise ValueError('Paiement incomplet.')
    if kind not in ('payment','advance') and not plan:raise ValueError('Aucune date publiée.')
    version=plan['version'] if plan else 0
    if kind=='advance':slot=p['number']
    event=key(p['id'],kind,slot if slot else version if kind=='programme' else 0)
    if manual:event=str(uuid.uuid4())
    old=records.get(event,{})
    if old.get('ok'):return True
    log=dict(type='mail',receipt_no=p['number'],rid=p['id'],kind=kind,at=now().isoformat(),ok=False,version=version)
    try:
        msg=mail(p,plan,kind,slot)
        msg['_key']=event
        log['ok'],log['result']=send(msg)
    except Exception:log['result']='generation_error'
    store(c,{event:log},True)
    records[event]=log
    return log['ok']

def archived(records,p):
    return records.get(key('archive',p['cid'],p['session']),{}).get('archived',False)

def pending(records,p):
    if archived(records,p):return []
    plan=plan_for(records,p)
    if p.get('balance'):
        if key(p['id'],'advance',p['number']) not in records:return [('advance',None)]
        if plan:
            first=plan['slots'][0]
            if now()<start(first)<=now()+timedelta(days=3) and not records.get(key(p['id'],'balance',first),{}).get('ok'):
                return [('balance',first)]
        return []
    payment=records.get(key(p['id'],'payment',0),{})
    if not payment:return [('payment',None)]
    if not plan:return []
    jobs=[]
    if payment.get('version')!=plan['version'] and key(p['id'],'programme',plan['version']) not in records:
        jobs.append(('programme',None))
    for s in plan['slots']:
        if now()<start(s)<=now()+timedelta(hours=24) and not records.get(key(p['id'],'reminder',s),{}).get('ok'):
            jobs.append(('reminder',s))
    return jobs

def tick(c,send):
    records=read(c)
    latest=[ledger(records,p['id'])[-1] for p in records.values() if p.get('number') and not p.get('index')]
    work=[(p,k,s) for p in latest for k,s in pending(records,p)]
    work.sort(key=lambda job:records.get(key(job[0]['id'],job[1],job[2]),{}).get('at',''))
    failed=0
    for p,k,s in work[:8]:
        if not deliver(c,records,p,k,send,s):failed+=1
    return dict(remaining=max(0,len(work)-8),failed=failed)

def export(rows):
    from openpyxl import Workbook
    wb=Workbook()
    sheet=wb.active
    sheet.title='Inscriptions'
    sheet.append(['Nom','E-mail','Téléphone','Certificat','Session','Profil','Participation','Tarif FCFA','Total versé','Reliquat','Paiement','Date','Moyen','Référence','Reçu'])
    for p in rows:
        sheet.append([p.get('dates',p['session']) if k=='session' else p.get(k) for k in ['name','email','phone','title','session','profile','mode','amount']]+
                     [p['amount']-p.get('balance',0) if p.get('number') else 0,p.get('balance',0) if p.get('number') else p['amount'],
                      'Partiel' if p.get('balance') else 'Payé' if p.get('number') else 'En attente']+[p.get(k) for k in ['date','method','reference','number']])
        for cell in sheet[sheet.max_row]:
            if cell.data_type=='f':cell.data_type='s'
    for col in sheet.columns:sheet.column_dimensions[col[0].column_letter].width=26
    sheet.freeze_panes='A2'
    sheet.auto_filter.ref=sheet.dimensions
    out=io.BytesIO()
    wb.save(out)
    return out.getvalue()

def handle(c,d,actor,fee,send):
    records=read(c)
    people=participants(c,records,fee)
    action=d['action']
    if action=='list':
        return dict(agenda=agenda_for(records),people=[dict(p,entries=ledger(records,p['id'])) for p in people.values()],plans=[{k:v for k,v in x.items() if k!='trainer'} for x in records.values() if x.get('slots')],
                    history=[x for x in records.values() if x.get('type')=='mail'])
    if action in ('remove_tests','remove_registrations'):
        ids=d.get('ids')
        if not isinstance(ids,list) or not 1<=len(ids)<=20 or any(not isinstance(i,str) or i not in people for i in ids) or len(set(ids))!=len(ids):
            raise ValueError('Actualisez les inscriptions.')
        ids=set(ids)
        if action=='remove_tests' and any(not re.search(r'\btest\b',people[i]['name'],re.I) for i in ids):
            raise ValueError('Opération réservée aux inscriptions de test.')
        messages=[m for m in publishing.inbox(c)['registrations'] if m['id'] in ids]
        if len(messages)!=len(ids):raise ValueError('Sélection modifiée.')
        linked={k:v for k,v in records.items() if v.get('rid') in ids or (v.get('number') and v.get('id') in ids)}
        backup=str(uuid.uuid4())
        data=dict(actor=actor,removed=now().isoformat(),messages=messages,records=linked)
        if cloud_state.enabled():
            root='/rest/v1/contents?kind=eq.training_private'
            remote.request('/rest/v1/contents','POST',dict(id=backup,kind='training_private',status='archived',title='Candidatures retirées',payload=data))
            if remote.request(root+'&select=payload&id=eq.'+backup)!=[dict(payload=data)]:
                raise ValueError('Sauvegarde non vérifiée.')
            if linked:remote.request(root+'&status=eq.draft&id=in.('+','.join(linked)+')','DELETE')
            remote.request('/rest/v1/messages?subject=like.INSCRIPTION_FORMATION%25&id=in.('+','.join(str(uuid.UUID(i)) for i in ids)+')','DELETE')
        else:
            c.execute('CREATE TABLE IF NOT EXISTS training_trash(id TEXT PRIMARY KEY,data TEXT)')
            c.execute('INSERT INTO training_trash VALUES(?,?)',(backup,json.dumps(data)))
            c.executemany('DELETE FROM training_private WHERE id=?',[(k,) for k in linked])
            c.executemany('DELETE FROM messages WHERE id=?',[(i,) for i in ids])
            c.commit()
        if ids.intersection(m['id'] for m in publishing.inbox(c)['registrations']) or set(linked).intersection(read(c)):
            raise ValueError('Suppression incomplète. Actualisez la page.')
        return dict(removed=len(ids))
    if action=='export':
        ids=d.get('ids',list(people))
        if not isinstance(ids,list) or any(not isinstance(i,str) or i not in people for i in ids):
            raise ValueError('Actualisez la liste des inscriptions avant l’export.')
        return dict(file=base64.b64encode(export(people[i] for i in dict.fromkeys(ids))).decode())
    if action=='archive':
        row=next((x for x in schedules(d['cid'],records) if x['session']==d['session']),None)
        if not row or row['version']!=d['version'] or type(d['archived'])!=bool:raise ValueError('Actualisez les sessions.')
        store(c,{key('archive',d['cid'],d['session']):dict(archived=d['archived'],actor=actor)},True)
        return dict(ok=True)
    if action=='publish':
        if d.get('new'):d=dict(d,session='session-'+uuid.uuid4().hex)
        plan=validate_plan(d)
        cert=c.execute("SELECT payload FROM items WHERE id=? AND kind='certificate' AND status='published'",(plan['cid'],)).fetchone()
        options=schedules(plan['cid'],records)
        selected=next((x for x in options if x['session']==plan['session']),None)
        if selected and selected['archived']:raise ValueError('Restaurez cette session avant modification.')
        if selected or d.get('new') or d.get('deadline'):
            if any(x['session']!=plan['session'] and not x['archived'] and x['slots']==plan['slots'] for x in options):raise ValueError('Ce programme existe déjà.')
            base=selected or {}
            capacity=int(d.get('capacity',base.get('capacity',10)))
            if not 1<=capacity<=10000 or capacity<base.get('capacity',0)-base.get('available',0):raise ValueError('Vérifiez le nombre de places confirmées.')
            plan.update(capacity=capacity)
            deadline=datetime.strptime(d.get('deadline') or base.get('deadline',''),'%Y-%m-%d')
            if deadline.date()>=start(plan['slots'][0]).date():raise ValueError('La clôture doit précéder la première séance.')
            plan['deadline']=deadline.date().isoformat()
        if not cert or (not selected and not d.get("new") and (json.loads(cert[0]).get('session') or 'À confirmer')!=plan['session']):
            raise ValueError('Vérifiez la session du certificat.')
        ident=key('plan',plan['cid'],plan['session'])
        prev=records.get(ident,{})
        if prev.get('version',0)!=d['version']:raise ValueError('Programme modifié. Actualisez la page.')
        if prev and all(prev.get(k)==v for k,v in plan.items()):raise ValueError('Programme identique. Aucun nouvel envoi.')
        plan.update(version=d['version']+1,actor=actor,updated=now().isoformat())
        store(c,{ident:plan},True)
        return dict(ok=True)
    rid=str(uuid.UUID(d['id']))
    p=people[rid]
    if action!='pdf' and archived(records,p):raise ValueError('Cette session est archivée.')
    if action=='pay':
        entries=ledger(records,rid)
        if entries and not p.get('balance'):raise ValueError('Paiement déjà enregistré.')
        if d.get('index',0)!=len(entries):raise ValueError('Un versement a déjà été enregistré. Actualisez la fiche.')
        amount=d['amount']
        total=p['amount'] if p['amount'] is not None else d.get('total')
        if type(total)!=int or not 0<total<=9007199254740991:raise ValueError('Précisez le tarif total.')
        remaining=p.get('balance',total)
        if type(amount)!=int or not 0<amount<=remaining:raise ValueError('Montant supérieur au reliquat ou invalide.')
        method=d['method']
        ref=d['reference'].strip()
        day=datetime.strptime(d['date'],'%Y-%m-%d')
        if day>now() or method not in ('Wave','Mobile Money','Espèces','Virement') or not 1<=len(ref)<=90:
            raise ValueError('Vérifiez la date, la référence et le moyen de paiement.')
        if p['mode'] not in ('Présentiel','En ligne'):raise ValueError('Type de participation manquant.')
        plan=plan_for(records,p)
        if entries and day<datetime.strptime(p['date'],'%d/%m/%Y'):raise ValueError('Date antérieure au dernier versement.')
        if plan and (entries or amount<remaining) and day.date()>=start(plan['slots'][0]).date():raise ValueError('Le règlement doit précéder la première séance.')
        p=dict(p,index=len(entries),prior=total-remaining,received=amount,balance=remaining-amount,amount=total,method=method,date=day.strftime('%d/%m/%Y'),reference=ref,
                 number=f'RP-LEX-{day.year}-'+rid.replace('-','').upper()+'-'+str(len(entries)+1),actor=actor)
        receipt(p)
        batch={payment_key(rid,len(entries)):p,key('ref',method,ref.casefold()):dict(rid=rid)}
        row=next((x for x in schedules(p['cid'],records) if x['session']==p['session']),None)
        if row:
            if not row['available']:raise ValueError('Session complète.')
            if not p['balance']:
                # A removed registration may leave a gap between occupied seats.
                seats=(key('seat',p['cid'],p['session'],i) for i in range(row['capacity']))
                seat=next((k for k in seats if k not in records),None)
                if seat is None:raise ValueError('Session complète.')
                batch[seat]=dict(rid=rid)
        store(c,batch)
        return dict(ok=deliver(c,records,p,'advance' if p['balance'] else 'payment',send),balance=p['balance'])
    if not p.get('number'):raise ValueError('Validez le paiement au préalable.')
    if 'index' in d:
        entries=ledger(records,rid)
        if type(d['index'])!=int or not 0<=d['index']<len(entries):raise ValueError('Versement introuvable.')
        if action=='resend' and d['index']!=len(entries)-1:raise ValueError('Seul le dernier reçu peut être renvoyé.')
        p=entries[d['index']]
    if action=='pdf':return dict(file=base64.b64encode(receipt(dated(records,p))).decode())
    if action=='resend' and d['kind'] in (('advance',) if p.get('balance') else ('payment','programme')):
        return dict(ok=deliver(c,records,p,d['kind'],send,manual=True))
    if action=='dispatch':
        jobs=pending(records,p)
        return dict(ok=all(deliver(c,records,p,k,send,s) for k,s in jobs))
    raise ValueError('Action invalide.')
