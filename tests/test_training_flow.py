"""Run standalone with temporary database and no network."""
import os,sys,tempfile,uuid,json,base64,io
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
os.environ.update(LEX_DATA_DIR=tempfile.mkdtemp(),SUPABASE_URL='',VERCEL='')
import server,training as t
from datetime import timedelta
from openpyxl import load_workbook
server.initialize()
out=[]
def send(message):
    out.append(message)
    return True,'sent'
def call(action,**args):
    return t.handle(c,dict(action=action,**args),'test',server.certificate_fee,send)
def rejected(action,**args):
    try:call(action,**args)
    except ValueError:return
    raise AssertionError(action)
with server.db() as c:
    server.publishing.catalogue(c)
    agenda=t.public_agenda(c)
    assert len(agenda)==9 and sum(map(len,agenda.values()))==25
    assert len(agenda['montage-dossier-appel-offres'])==1 and len(agenda['contrats-immobiliers'])==3
    for cid,plans in agenda.items():
        for session in plans:
            end=session['deadline']
            picked=t.select_session(c,cid,{},session['session'],end,end)
            assert len(picked['slots'])==2 and t.label(picked['slots'])==picked['dates']
            try:t.select_session(c,cid,{},session['session'],end,session['slots'][0]['day'])
            except ValueError:pass
            else:raise AssertionError('Clôture non respectée')
    ids=[]
    for i in range(3):
        rid=str(uuid.uuid4())
        ids.append(rid)
        body=dict(course_id='certificate:gestion-personnel',course_title='Gestion du personnel',profession='Étudiant en droit',training_mode='En ligne' if i else 'Présentiel',civility='Madame')
        c.execute('INSERT INTO messages(id,name,email,phone,subject,body,created,status) VALUES(?,?,?,?,?,?,?,?)',(rid,'Candidat fictif','example@example.org','0000','INSCRIPTION_FORMATION:certificate:gestion-personnel',json.dumps(body),1,'a_contacter'))
    c.commit()
    payment=dict(id=ids[0],amount=35000,method='Wave',reference='ABC',date=(t.now()-timedelta(days=1)).date().isoformat())
    rejected('pay',**dict(payment,amount=40000))
    assert call('pay',**payment)['ok']
    rejected('pay',**payment)
    rejected('pay',**dict(payment,id=ids[1]))
    assert base64.b64decode(call('pdf',id=ids[0])['file']).startswith(b'%PDF')
    a=t.now().replace(minute=0,second=0)+timedelta(hours=6)
    if a.hour>20:a+=timedelta(hours=4)
    s=dict(day=a.date().isoformat(),start=a.strftime('%H:%M'),end=(a+timedelta(hours=1)).strftime('%H:%M'))
    plan=dict(cid='gestion-personnel',session=t.schedules('gestion-personnel',{})[0]['session'],deadline=(a-timedelta(days=1)).date().isoformat(),slots=[s],venue='Abidjan',link='https://example.org/video',version=0)
    rejected('publish',**dict(plan,slots=[s,s]))
    call('publish',**plan)
    rejected('publish',**dict(plan,version=1))
    t.tick(c,send)
    t.tick(c,send)
    assert len(out)==3 and 'example.org/video' not in out[1]['html']
    call('pay',**dict(payment,id=ids[1],reference='DEF'))
    assert len(out[-1]['attachments'])==2 and 'example.org/video' in out[-1]['text']
    t.tick(c,send)
    assert len(out)==5
    call('publish',**dict(plan,venue='Bureau',version=1))
    t.tick(c,send)
    assert len(out)==7
    assert load_workbook(io.BytesIO(base64.b64decode(call('export')['file']))).active.max_row==4
    assert len(call('list')['history'])==7
    for i,total in enumerate([35000,40000]):
        rid=str(uuid.uuid4())
        body.update(profession='Étudiant en droit' if i==0 else 'Professionnel du droit')
        c.execute('INSERT INTO messages(id,name,email,phone,subject,body,created,status) VALUES(?,?,?,?,?,?,?,?)',(rid,'Test','test@example.org','000','INSCRIPTION_FORMATION:certificate:gestion-personnel',json.dumps(body),1,'a_contacter'))
        c.commit()
        advance=dict(payment,id=rid,amount=10000,reference='advance'+str(i))
        assert call('pay',**advance)['balance']==total-10000
        assert t.money(total-10000) in out[-1]['text'] and 'example.org/video' not in out[-1]['text']
        assert len(out[-1]['attachments'])==1
        first=call('pdf',id=rid,index=0)['file']
        rejected('pay',**dict(advance,reference='stale'))
        rejected('pay',**dict(advance,index=1,amount=total))
        rejected('resend',id=rid,kind='programme')
        before=len(out)
        t.tick(c,send)
        t.tick(c,send)
        assert len(out)==before+1 and 'reliquat' in out[-1]['subject']
        assert not call('pay',**dict(advance,index=1,amount=total-10000,reference='final'+str(i)))['balance']
        assert 'inscription est confirmée' in out[-1]['text']
        assert call('pdf',id=rid,index=0)['file']==first
        assert call('pdf',id=rid,index=1)['file']!=first
        t.tick(c,send)
    cid=plan['cid']
    extra=dict(plan,new=True,trainer='Test',capacity=2,slots=[dict(s,day='2032-04-20')],deadline='2032-04-19')
    call('publish',**extra)
    rejected('publish',**extra)
    row=next(x for x in t.public_agenda(c)[cid] if x['slots']==extra['slots'])
    assert 'trainer' not in row and all('trainer' not in x for x in call('list')['plans'])
    assert row['available']==2 and 'link' not in row and 'actor' not in row
    flags=dict(cid=cid,session=row['session'],version=row['version'])
    call('archive',archived=True,**flags)
    assert row not in t.public_agenda(c)[cid]
    assert any(x['archived'] for x in call('list')['agenda'][cid])
    call('archive',archived=False,**flags)
    assert row in t.public_agenda(c)[cid]
    initial=next(x for x in t.public_agenda(c)[cid] if x['session']==plan['session'])
    assert initial['available']<10
    call('archive',cid=cid,session=initial['session'],version=initial['version'],archived=True)
    assert call('pdf',id=rid,index=0)['file']==first
    one=load_workbook(io.BytesIO(base64.b64decode(call('export',ids=[rid])['file']))).active
    assert one.max_row==2 and one['K2'].value=='Payé'
    rejected('export',ids=['unknown'])
    before=len(call('list')['people'])
    assert call('remove_tests',ids=[rid])['removed']==1
    assert len(call('list')['people'])==before-1 and not t.ledger(t.read(c),rid)
    rejected('remove_tests',ids=[ids[0]])
    rejected('remove_registrations',ids=[ids[0],'unknown'])
    rejected('remove_registrations',ids=[])
    assert call('remove_registrations',ids=ids[:2])['removed']==2
    remaining={p['id'] for p in call('list')['people']}
    assert ids[2] in remaining and not remaining.intersection(ids[:2])
    backup=json.loads(c.execute('SELECT data FROM training_trash ORDER BY rowid DESC LIMIT 1').fetchone()[0])
    assert {m['id'] for m in backup['messages']}==set(ids[:2]) and backup['records']
    print('OK')
