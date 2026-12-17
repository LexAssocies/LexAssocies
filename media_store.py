"""Bounded blocks for uploads across stateless instances."""
import base64, hashlib, json, re, secrets,time
import supabase_client as storage

BLOCK=2*1024*1024
def write(root,key,raw):
    if storage.configured():
        storage.upload_file('course-files','library/'+key,raw)
    else:
        folder=root/'library'
        folder.mkdir(exist_ok=True)
        (folder/key).write_bytes(raw)

def read(root,key):
    if storage.configured():return storage.download_file('course-files','library/'+key)
    return (root/'library'/key).read_bytes()

def upload(root,data,preview):
    raw=base64.b64decode(data['content'],validate=True)
    index=int(data['index'])
    if not 0<=index<32 or not 0<len(raw)<=BLOCK:raise ValueError('Taille de fichier invalide.')
    uid=data.get('uid') if index else secrets.token_hex(20)
    if not re.fullmatch('[a-f0-9]{40}',uid):raise ValueError('Fichier invalide.')
    digest=hashlib.sha256(raw).hexdigest()
    write(root,uid+'-'+str(index)+'-'+digest,raw)
    result={'uid':uid,'hash':digest}
    if not data.get('last'):return result
    hashes=data['previous']+[digest]
    if len(hashes)!=index+1 or any(not re.fullmatch('[a-f0-9]{64}',h) for h in hashes):raise ValueError('Envoi incomplet.')
    content=b''.join(read(root,uid+'-'+str(i)+'-'+h) for i,h in enumerate(hashes[:-1]))+raw
    if content.startswith(b'%PDF-'):
        try:cover,pages=preview(content)
        except Exception:raise ValueError('PDF illisible ou protégé par mot de passe.')
        name=uid+'.jpg'
        if storage.configured():storage.upload_file('course-files','covers/'+name,cover,'image/jpeg')
        else:
            (root/'covers').mkdir(exist_ok=True)
            (root/'covers'/name).write_bytes(cover)
        result.update(image='/api/cover/'+name,pages=pages,ext='pdf')
    elif content[4:8]==b'ftyp':result.update(ext='mp4')
    else:raise ValueError('Choisissez un fichier PDF ou MP4 valide.')
    result.update(parts=hashes,size=len(content))
    return result

def validate(media,kind):
    parts=media.get('parts',[])
    if (not re.fullmatch('[a-f0-9]{40}',media.get('uid','')) or not 1<=len(parts)<=32 or
        any(not re.fullmatch('[a-f0-9]{64}',x) for x in parts) or
        media.get('ext')!={'resource':'pdf','gallery':'mp4'}.get(kind,'invalid')):
        raise ValueError('Support invalide.')
