/* Shared presentation and publishing tools */
const configFor=k=>state.config?.[k]||{};
const siteDefaults={phone:'+225 05 46 42 04 88',second:'+225 05 74 44 13 75',email:'lexassocies7@gmail.com'};
const siteInfo=()=>({...siteDefaults,...configFor('site')});
function floatingWhatsApp(site){
 const digits=(site.second||site.whatsapp||'').replace(/\D/g,'');
 let link=document.getElementById('whatsapp-float');
 if(!digits){link?.remove();return}
 if(!link){
  link=document.createElement('a');
  link.id='whatsapp-float';
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.title='Contacter LEX ASSOCIÉS sur WhatsApp';
  link.setAttribute('aria-label',link.title);
  link.innerHTML='<svg aria-hidden="true" viewBox="0 0 32 32" fill="white"><path d="M5.1 22.6a12.6 12.6 0 1 1 4.6 4.5L3 29Z" fill="none" stroke="white" stroke-width="2.2" stroke-linejoin="round"/><path d="M11 9c.5-.5 1.8-.6 2.1.1l1.5 3.5c.3.8-.8 1.6-1.3 2.3-.4.6 1.7 3.6 5 4.8.6.2 1.5-1.5 1.9-1.9.3-.3.6-.3 1-.1l3.1 1.5c.8.4.4 2.2-.4 3-1.1 1.1-2.8 1.6-5.6.5C12 20.4 6.1 13.3 11 9Z"/></svg>';
  document.body.append(link);
 }
 link.href='https://wa.me/'+(digits.length===10?'225':'')+digits;
}
function applyBrand(){
 floatingWhatsApp(siteInfo());
 const s=siteInfo();
 if(s.logo)$$('.logo img,.footer-logo').forEach(el=>el.src=s.logo);
 if(s.favicon)$('link[rel=icon]').href=s.favicon;
}
function contactInfo(){
 const s=siteInfo();
 const wa=s.second||s.whatsapp;
 const digits=(wa||'').replace(/\D/g,'');
 const handset='<path d="M6 3H4a2 2 0 0 0-2 2c.8 9 8 16.2 17 17a2 2 0 0 0 2-2v-3l-5-2-2 2a16 16 0 0 1-7-7l2-2-2-5Z"/>';
 const icon=chat=>`<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${chat?'#128647':'#066b76'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${chat?`<path d="M3.4 17.2A10 10 0 1 1 7 20.6L2 22Z"/><g transform="translate(5.4 5.1) scale(.56)" fill="#128647">${handset}</g>`:handset}</svg>`;
 return `<p><a style="display:inline-flex;align-items:center;gap:12px" href="tel:${s.phone.replace(/[^+0-9]/g,'')}">${icon(false)}<span><strong>Téléphone</strong><br>${esc(s.phone)}</span></a></p>`+
 (digits?`<p><a style="display:inline-flex;align-items:center;gap:12px" href="https://wa.me/${digits.length===10?'225'+digits:digits}" target="_blank" rel="noopener noreferrer">${icon(true)}<span><strong>WhatsApp</strong><br>${esc(wa)}</span></a></p>`:'')+
 `<p><a style="display:inline-flex;align-items:center;gap:12px;max-width:100%;overflow-wrap:anywhere" href="mailto:${esc(s.email)}"><svg aria-hidden="true" width="24" height="24" style="flex:none" viewBox="0 0 24 24" fill="none" stroke="#066b76" stroke-width="1.8" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></svg><span><strong>E-mail</strong><br>${esc(s.email)}</span></a></p>`+
 (s.address?`<p><strong>Adresse</strong><br>${esc(s.address)}</p>`:'')+
 ['facebook','linkedin','instagram'].filter(k=>/^https:\/\//.test(s[k])).map(k=>`<a href="${esc(s[k])}" target="_blank" rel="noopener">${k}</a> `).join('');
}
async function getMedia(item,progress,signal){
 const chunks=[];
 for(let i=0;i<item.media.parts.length;i++){
  const r=await fetch('/api/media/'+enc(item.id)+'/'+i,{signal});
  if(!r.ok)throw Error('Fichier indisponible.');
  chunks.push(await r.blob());progress(Math.round(100*chunks.length/item.media.parts.length));
 }
 return URL.createObjectURL(new Blob(chunks,{type:item.kind==='resource'?'application/pdf':'video/mp4'}));
}
const mediaURLs=new Set();
window.addEventListener('hashchange',()=>{for(const url of mediaURLs)URL.revokeObjectURL(url);mediaURLs.clear()});
async function openBook(id){
 const book=state.items.find(i=>i.id===id&&i.media&&i.kind==='resource');
 if(!book){main.innerHTML=empty('Ouvrage indisponible');return}
 main.innerHTML=banner(book.title)+'<div class="wrap section" id="reader">Ouverture…</div>';
 const el=$('#reader');
 try{
 const src=await getMedia(book,n=>el.textContent='Chargement… '+n+' %');
 mediaURLs.add(src);
 el.innerHTML=`<a href="${src}" download="${esc(book.title)}.pdf" class="btn">Télécharger</a><iframe title="Lecture du PDF" style="width:100%;height:80vh;border:0" src="${src}"></iframe>`;
 }catch(e){el.textContent=e.message}
}
function galleryMedia(i){
 const video=i.media||i.youtube;
 const src=i.youtube?`https://i.ytimg.com/vi/${enc(i.youtube)}/hqdefault.jpg`:
  safeUrl(i.media?i.poster:i.image)||(i.media?.hash?.startsWith('d56c20eac682')?'/assets/gallery-d56c20eac682.webp':'');
 return `<button type="button" class="gallery-tile" data-gallery-id="${esc(i.id)}" aria-haspopup="dialog" aria-label="${video?'Lire la vidéo':'Agrandir la photo'} · ${esc(i.title)}">
 ${src?`<img class="gallery-blur" loading="lazy" src="${src}" alt=""><img class="gallery-front" loading="lazy" src="${src}" alt="">`:''}
 ${video?'<span aria-hidden="true">▶</span>':''}</button>`;
}
function openGalleryViewer(trigger){
 const tiles=[...trigger.closest('.gallery-grid').querySelectorAll('[data-gallery-id]')].filter(tile=>tile.getClientRects().length);
 let index=tiles.indexOf(trigger),request,url;
 const viewer=document.createElement('dialog');
 viewer.className='gallery-viewer';
 viewer.setAttribute('aria-label','Galerie des formations');
 viewer.innerHTML=`<div class="gv-bar"><strong aria-live="polite"></strong><button aria-label="Fermer">×</button></div>
 <div class="gv-stage"></div><div class="gv-nav" ${tiles.length<2?'hidden':''}><button aria-label="Précédent">‹</button><button aria-label="Suivant">›</button></div>`;
 const stage=viewer.querySelector('.gv-stage');
 function clear(){
  request?.abort();
  stage.querySelector('video')?.pause();
  stage.replaceChildren();
  if(url){URL.revokeObjectURL(url);url=null}
 }
 async function show(step){
  clear();
  index=(index+step+tiles.length)%tiles.length;
  viewer.querySelector('strong').textContent=`${index+1} / ${tiles.length}`;
  const tile=tiles[index],item=state.items.find(x=>x.kind==='gallery'&&x.id===tile.dataset.galleryId);
  if(!item){stage.textContent='Média indisponible.';return}
  if(item.youtube){
   stage.innerHTML=`<iframe title="${esc(item.title)}" allowfullscreen allow="autoplay" src="https://www.youtube-nocookie.com/embed/${enc(item.youtube)}?autoplay=1"></iframe>`;
   return;
  }
  const preview=tile.querySelector('.gallery-front')?.src;
  if(preview){const img=new Image();img.src=preview;img.alt=item.title;stage.append(img)}
  if(!item.media)return;
  const progress=document.createElement('span');
  progress.setAttribute('role','status');progress.textContent='Chargement…';stage.append(progress);
  request=new AbortController();
  const {signal}=request;
  try{
   const src=await getMedia(item,n=>progress.textContent=n+' %',signal);
   if(signal.aborted){URL.revokeObjectURL(src);return}
   url=src;
   const v=document.createElement('video');
   v.controls=true;v.playsInline=true;v.src=src;v.setAttribute('aria-label',item.title);
   if(preview)v.poster=preview;
   stage.replaceChildren(v);
   v.play().catch(()=>{});
  }catch(err){if(!signal.aborted)progress.textContent='Vidéo indisponible. Réessayez plus tard.'}
 }
 const close=()=>viewer.close();
 viewer.querySelector('.gv-bar button').onclick=close;
 viewer.querySelectorAll('.gv-nav button').forEach((btn,n)=>btn.onclick=()=>show(n?1:-1));
 viewer.onclick=e=>{if(e.target===viewer||e.target===stage)close()};
 viewer.onkeydown=e=>{
  if(e.target.tagName==='VIDEO'||tiles.length<2)return;
  if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();show(e.key==='ArrowRight'?1:-1)}
 };
 window.addEventListener('hashchange',close);
 viewer.onclose=()=>{clear();window.removeEventListener('hashchange',close);viewer.remove()};
 document.body.append(viewer);viewer.showModal();show(0);
}
document.addEventListener('click',e=>{
 const tile=e.target.closest('[data-gallery-id]');
 if(tile)openGalleryViewer(tile);
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-pdf-save]');if(!b)return;
 e.preventDefault();const indicator=b.querySelector('span')||b,original=indicator.textContent;
 if(b.dataset.loading)return;
 b.dataset.loading='1';
 try{
 const i=state.items.find(x=>x.id===b.dataset.pdfSave);
 const src=await getMedia(i,n=>indicator.textContent=n+' %');
 const a=document.createElement('a');a.href=src;a.download=i.title+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(src),60000);
 }catch(err){toast(err.message)}finally{indicator.textContent=original;delete b.dataset.loading}
},true);
async function galleryPoster(file){
 const video=document.createElement('video'),url=URL.createObjectURL(file);
 video.muted=true;video.playsInline=true;
 let timer;
 try{
  await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Aperçu indisponible')),15000);
   video.onerror=()=>reject(Error('Format vidéo illisible'));
   video.onloadedmetadata=()=>video.currentTime=Math.min(1,video.duration/3);
   video.onseeked=resolve;
   video.src=url;
  });
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
  canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
  return await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.85));
 }finally{clearTimeout(timer);video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}
async function uploadAsset(file,report){
 const encode=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(blob)});
 if(file.type.startsWith('image/')){
 if(file.size>2097152){
 const img=await createImageBitmap(file),canvas=document.createElement('canvas');
 const scale=Math.min(1,2000/Math.max(img.width,img.height));
 canvas.width=img.width*scale;canvas.height=img.height*scale;canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
 file=await new Promise(r=>canvas.toBlob(r,'image/webp',.89));img.close();
 }
 return (await api('admin/cover-upload',{content:await encode(file)})).image;
 }
 const block=2097152,previous=[];let uid;
 if(file.size>block*32)throw Error('Le fichier dépasse 64 Mo.');
 for(let pos=0;pos<file.size;pos+=block){
 report('Transfert '+(previous.length+1)+' / '+Math.ceil(file.size/block));
 const last=pos+block>=file.size;
 const result=await api('admin/media',{content:await encode(file.slice(pos,pos+block)),index:previous.length,uid,last,previous});
 if(last)return result;
 previous.push(result.hash);uid=result.uid;
 }
 throw Error('Fichier vide.');
}
const studioInput=(title,key,value='',type='text',attrs='')=>`<label>${title}<input name="${key}" type="${type}" value="${esc(String(value??''))}" ${attrs}></label>`;
const studioArea=(title,key,value='')=>`<label>${title}<textarea rows="4" name="${key}">${esc(value)}</textarea></label>`;
const studioFile=(title,key,accept='image/png,image/jpeg,image/webp')=>studioInput(title,key,'','file','accept="'+accept+'"');
const saveConfig=(key,value)=>api('admin/settings',{key,value});
function studioForm(box,title,html,save,after){
 box.innerHTML=`<form class="studio-form"><h2>${title}</h2>${html}<div class="actions"><button class="btn" type="submit">Enregistrer</button><button class="btn outline" type="button" data-cancel>Annuler</button></div><p role="status"></p></form>`;
 const f=$('form',box);$('[data-cancel]',f).onclick=()=>render();
 f.onsubmit=async e=>{
 e.preventDefault();const v=Object.fromEntries(new FormData(f)),msg=$('[role=status]',f);
 f.inert=true;msg.textContent='Enregistrement…';
 try{await save(v,t=>msg.textContent=t);await refresh();await render();toast('Modifications enregistrées.')}
 catch(err){msg.textContent=err.message||'Échec du chargement.'}finally{f.inert=false}
 };
 after?.(f);
}
function settingsPanel(box,d){
 const s=siteInfo();
 studioForm(box,'Paramètres du site',`<h3>Coordonnées publiques</h3><div class="studio-pair">${studioInput('Téléphone','phone',s.phone,'tel','required')}${studioInput('WhatsApp avec indicatif','second',s.second||s.whatsapp,'tel','required')}${studioInput('E-mail public','email',s.email,'email','required')}</div>${studioInput('Adresse','address',s.address)}
 <div class="studio-pair">${['Facebook','LinkedIn','Instagram'].map(k=>studioInput(k,k.toLowerCase(),s[k.toLowerCase()],'url','pattern="https://.+"')).join('')}</div>
 <h3>Identité visuelle</h3><div class="studio-pair">${studioFile('Logo','logo')}${studioFile('Favicon carré','favicon')}</div>
 <h3>Notifications privées</h3>${studioInput('Destinataire des demandes de contact','recipient',d.notification,'email','required')}`,async({recipient,...v},report)=>{
 for(const k of ['logo','favicon'])v[k]=v[k].size?await uploadAsset(v[k],report):s[k];
 if(recipient!==d.notification)await saveConfig('notifications',{recipient});
 await saveConfig('site',v);
 });
}
const defaultSlides=[
 {title:'Bientôt la reprise',image:'/assets/reprise.png',layout:'reprise'},
 {title:'Maîtriser la pratique juridique',image:'/assets/masterclass-hero.webp',layout:'masterclass'},
 {title:'Nos modules',image:'/assets/modules-hero.webp',layout:'programme'},
 {title:'Groupe de jeunes',image:'/assets/hero-slide-2.webp',position:50,mobile:52},
 {title:'Thémis',image:'/assets/hero-slide-1.webp',position:58,mobile:61}
].map(s=>({...s,enabled:true}));
function slidesPanel(box){
 const cfg=configFor('slides'),slides=structuredClone(cfg.slides||defaultSlides);
 const display=()=>slides.map((s,i)=>`<fieldset class="studio-slide">
 <legend>Diapositive ${i+1}</legend><img alt="" src="${safeUrl(s.image)}">
 <div>${studioInput('Nom', 'name',s.title,'text','required')}
 ${studioFile('Remplacer l’image','image')}
 <label><input type="checkbox" name="enabled" ${s.enabled?'checked':''}> Afficher</label>
 ${s.layout?'<p>Affiche avec composition originale. Le remplacement crée une diapositive photo.</p>':''}
 <div class="studio-pair">${studioInput('Cadrage horizontal PC (%)','position',s.position??50,'range')}${studioInput('Cadrage mobile (%)','mobile',s.mobile??50,'range')}
 ${studioInput('Hauteur PC (%)','vertical',s.vertical??50,'range')}${studioInput('Hauteur mobile (%)','mobileY',s.mobileY??50,'range')}</div>
 <div class="actions"><button type="button" data-move="-1">↑ Monter</button><button type="button" data-move="1">↓ Descendre</button><button type="button" data-delete>Retirer</button></div></div></fieldset>`).join('');
 const copy=heroCopy();
 studioForm(box,'Carrousel',`${studioInput('Secondes par image','seconds',cfg.seconds||5,'number','min="2" max="60" required')}
 <details><summary>Textes et boutons des photos</summary>${Object.entries(copy).map(([k,v])=>studioInput(({heading:'Titre',description:'Présentation',primary:'Bouton principal',secondary:'Second bouton',primaryLink:'Lien principal',secondaryLink:'Second lien'})[k],k,v,'text','required')).join('')}</details>
 <div id="slide-stack">${display()}</div><button type="button" class="btn outline" id="add-slide">Ajouter une image</button>`,async(v,report)=>{
 const rows=$$('.studio-slide',box);
 if(!rows.some(r=>$('[name=enabled]',r).checked))throw Error('Gardez au moins une image active.');
 for(const row of rows){
 const s=row.model,file=$('[name=image]',row).files[0];
 if(!s.image&&!file)throw Error('Sélectionnez une image.');
 if(file){s.image=await uploadAsset(file,report);delete s.layout;s.custom=true}
 }
 for(const key of Object.keys(copy))copy[key]=v[key];
 for(const k of ['primaryLink','secondaryLink'])if(!/^(#\/|https:\/\/)/.test(copy[k]))throw Error('Utilisez un lien #/ ou https://');
 await saveConfig('slides',{slides:rows.map(r=>r.model),copy,seconds:Number(v.seconds)});
 },f=>{
 function bind(row,s){
 row.model=s;const img=$('img',row);
 row.oninput=e=>{
 const input=e.target;
 if(input.name==='image'){if(input.files[0])img.src=URL.createObjectURL(input.files[0]);return}
 if(input.name==='name')s.title=input.value;
 else if(input.name==='enabled')s.enabled=input.checked;
 else{s[input.name]=Number(input.value);s.adjusted=true}
 const mobile=input.name.startsWith('mobile');
 img.style.aspectRatio=mobile?'1.6':'2.7';img.style.objectPosition=(mobile?s.mobile??50:s.position??50)+'% '+(mobile?s.mobileY??50:s.vertical??50)+'%';
 };
 row.onclick=e=>{
 const b=e.target;
 if(b.hasAttribute('data-delete')&&confirm('Retirer cette diapositive ?'))row.remove();
 if(b.dataset.move==='-1')row.previousElementSibling?.before(row);
 if(b.dataset.move==='1')row.nextElementSibling?.after(row);
 };
 }
 $$('.studio-slide',f).forEach((r,i)=>bind(r,slides[i]));
 $('#add-slide').onclick=()=>{
 const s={title:'Nouvelle photo',enabled:true};slides.push(s);
 const temp=document.createElement('div');temp.innerHTML=display();const row=temp.lastElementChild;
 $('#slide-stack').append(row);bind(row,s);row.scrollIntoView({block:'center'});
 };
 });
}
function heroCopy(){
 return {heading:'Maîtrisez la pratique juridique.',description:'La plateforme juridique dédiée à la formation, à la documentation et à la pratique du droit en Côte d’Ivoire et dans l’espace OHADA.',primary:'Découvrir nos certificats',secondary:'Explorer la bibliothèque',primaryLink:'#/certificats',secondaryLink:'#/bibliotheque',...configFor('slides').copy};
}
function applySlides(){
 const config=configFor('slides'),copy=heroCopy(),container=$('.hero-slides');
 $('.hero-content h2').textContent=copy.heading;$('.hero-content p').textContent=copy.description;
 $$('.hero-content .actions a').forEach((a,i)=>{
 const name=i?'secondary':'primary';a.textContent=copy[name];
 if(/^(#\/|https:\/\/)/.test(copy[name+'Link']))a.href=copy[name+'Link'];
 });
 const slides=config.slides||defaultSlides;
 const templates=[...container.children],dots=$('.hero-dots');
 container.replaceChildren();dots.replaceChildren();
 slides.filter(s=>s.enabled).forEach((s,i)=>{
 const slide=s.layout?templates.find(t=>t.classList.contains(s.layout)).cloneNode(true):document.createElement('div');
 slide.classList.add('hero-slide');slide.classList.toggle('active',i===0);slide.setAttribute('aria-hidden',String(i!==0));
 if(s.layout==='reprise'){
 const text=slide.firstElementChild,body=document.createElement('div');
 body.className='reprise-body';body.append(...text.childNodes,$('.hero-content .actions').cloneNode(true));text.replaceWith(body);
 }
 if(!s.layout){
 slide.style.backgroundImage='url("'+s.image+'")';
 slide.classList.add('managed-photo');
 const pos=s.image==='/assets/hero-slide-2.webp'&&!s.adjusted?'50% -6.5vw':(s.position??50)+'% '+(s.vertical??50)+'%';
 slide.style.setProperty('--desktop-pos',pos);
 slide.style.setProperty('--phone-pos',(s.mobile??50)+'% '+(s.mobileY??50)+'%');
 slide.style.setProperty('--tablet-pos',(s.position??50)+'% '+(s.vertical??50)+'%');
 }
 container.append(slide);const dot=document.createElement('button');dot.className='hero-dot'+(i?'':' active');dot.setAttribute('aria-label',s.title);dot.setAttribute('aria-pressed',String(!i));dots.append(dot);
 });
 dots.hidden=container.children.length<2;
}
const pageDefs={apropos:['À propos de nous',aboutPage,'.lex-intro h1,.lex-intro h2,.lex-intro p:not(:has(*)),.lex-intro p em,.lex-intro p strong,.lex-intro li:not(:has(*)),.lex-intro li span,.lex-intro li strong'],formateurs:['Nos formateurs',trainersPage,'.section-heading h2,.section-heading p,.card h3,.card p,.about-section h2,.about-section p'],accueil:['Accueil',home,'.section-title h2,.section-title p,.audience h2,.audience p,.ribbon b,.ribbon span']};
function pageCopy(key,root){
 const values=configFor('pages')[key]||[];
 $$(pageDefs[key][2],root).forEach((el,i)=>{if(values[i]!=null&&values[i]!==el.textContent)el.textContent=values[i]});
}
function pagesPanel(box,key='apropos'){
 const [name,draw,selector]=pageDefs[key],root=document.createElement('div');
 draw(undefined,root);
 const nodes=$$(selector,root);
 studioForm(box,'Pages du site',`<label>Page<select id="page-picker">${Object.entries(pageDefs).map(([k,[label]])=>`<option value="${k}" ${k===key?'selected':''}>${label}</option>`).join('')}</select></label>
 ${nodes.map((n,i)=>studioArea((n.matches('h2,h3,summary,b')?'Titre ':'Texte ')+(i+1),'text'+i,n.textContent)).join('')}`,async v=>{
 await saveConfig('pages',{...configFor('pages'),[key]:nodes.map((n,i)=>v['text'+i])})
 });
 $('#page-picker').onchange=e=>pagesPanel(box,e.target.value);
}
function newsletterPanel(box,rows){
 const interests=n=>{if(Array.isArray(n.interests))return n.interests;try{const v=JSON.parse(n.interests);return Array.isArray(v)?v:[]}catch{return []}};
 const topics=[...new Set(rows.flatMap(interests))];
 box.innerHTML=`<h2>Newsletter</h2><div class="admin-filters"><input type="search" placeholder="Nom ou e-mail" aria-label="Rechercher un abonné"><select aria-label="Centre d’intérêt"><option value="">Tous les sujets</option>${topics.map(t=>'<option>'+esc(t)+'</option>').join('')}</select><button class="btn outline">Exporter en CSV</button></div><p role="status"></p><div class="studio-scroll"><table><thead><tr><th>Nom</th><th>E-mail</th><th>Centres d’intérêt</th><th>Date</th><th>Action</th></tr></thead><tbody></tbody></table></div>`;
 let list=[];
 const draw=()=>{
 const q=$('input',box).value.toLowerCase(),t=$('select',box).value;
 list=rows.filter(n=>(n.name+' '+n.email).toLowerCase().includes(q)&&(!t||interests(n).includes(t)));
 $('[role=status]',box).textContent=list.length+' sur '+rows.length+' abonnés';
 $('tbody',box).innerHTML=list.map((n,i)=>`<tr><td>${esc(n.name)}</td><td>${esc(n.email)}</td><td>${esc(interests(n).join(', '))}</td><td>${date(n.created)}</td><td><button class="text-link" data-unsub="${i}">Désabonner</button></td></tr>`).join('');
 };
 box.oninput=draw;draw();
 $('tbody',box).onclick=async e=>{
 const n=list[e.target.dataset.unsub];if(!n||!confirm('Désabonner '+n.email+' ?'))return;
 try{await api('admin/newsletter-delete',{email:n.email});rows.splice(rows.indexOf(n),1);draw()}catch(err){toast(err.message)}
 };
 $('button',box).onclick=()=>{
 const csv=[['Nom','E-mail','Sujets','Date'],...list.map(n=>[n.name,n.email,interests(n).join(', '),date(n.created)])].map(line=>line.map(x=>'"'+String(x??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv'}));a.download='abonnes-lex.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000);
 };
}
function studioList(box,d,kind){
 const book=kind==='resource',product=kind==='document';
 const name=book?'Bibliothèque':product?'Boutique':'Galerie';
 const list=d.items.filter(i=>i.kind===kind&&i.status!=='archived'&&!i.demo);
 const categoriesList=book?categories.bibliotheque:product?categories.boutique.slice(1):['Sessions de formation'];
 const add=book?'Ajouter un ouvrage':product?'Ajouter un produit':'Ajouter une photo ou vidéo';
 box.innerHTML=`<div class="account-heading"><h2>${name} · ${list.length}</h2><button class="btn">${add}</button></div><div class="studio-pair"><input type="search" aria-label="Rechercher" placeholder="Rechercher par titre"><select aria-label="Catégorie"><option value="">Toutes les catégories</option>${categoriesList.map(c=>'<option>'+esc(c)+'</option>').join('')}</select></div><div id="studio-results"></div>`;
 const draw=()=>{
 const q=$('input',box).value.toLowerCase(),cat=$('select',box).value;
 $('#studio-results').innerHTML=list.map((i,n)=>i.title.toLowerCase().includes(q)&&(!cat||cat===i.category)?`<article class="studio-record">${i.image?`<img alt="" src="${safeUrl(i.image)}" loading="lazy">`:''}<div><h3>${esc(i.title)}</h3><small>${esc(i.category)} · ${publicationLabels[i.status]} ${i.year?esc(i.year):''} ${product?money(i.price):''}</small></div><div class="actions"><button class="btn outline small" data-edit="${n}">Modifier</button><button class="text-link" data-remove="${n}">Retirer</button></div></article>`:'').join('')||'<p>Aucun résultat.</p>';
 };
 draw();box.oninput=draw;
 function edit(i){
 box.oninput=null;
 const gallery=!book&&!product;
 const cats=[...new Set([...categoriesList,i.category].filter(Boolean))];
 const targets=i.gallery_targets||['accueil','galerie'];
 const checked=x=>x?'checked':'';
 const extra=book?`${studioInput('Année de publication','year',i.year,'text','maxlength="20"')}${studioFile('PDF · 64 Mo maximum','file','application/pdf')}<small>${i.pdf||i.media?'Le fichier actuel est conservé si vous ne le remplacez pas.':'La première page servira de couverture.'}</small>`:product?`${studioInput('Prix en FCFA','price',i.price,'number','min="0" required')}<label><input name="available" type="checkbox" ${checked(i.purchasable??true)}> Disponible à la commande</label>`:
 `${studioFile(i.id?'Remplacer la photo ou vidéo':'Photo ou vidéo','asset','image/png,image/jpeg,image/webp,video/mp4')}
 <small>JPG, PNG, WebP ou vidéo MP4 (64 Mo maximum).</small>
 <div class="gallery-upload-preview" hidden></div>
 <details ${i.youtube?'open':''}><summary>Ou utiliser un lien YouTube</summary>
 ${studioInput('Lien YouTube','youtube',i.youtube?'https://youtu.be/'+i.youtube:'','url')}</details>
 <fieldset class="gallery-targets"><legend>Afficher sur</legend>
 <label><input type="checkbox" name="accueil" ${checked(targets.includes('accueil'))}> Accueil</label><label><input type="checkbox" name="galerie" ${checked(targets.includes('galerie'))}> Galerie</label></fieldset>`;
 studioForm(box,i.id?'Modifier · '+name:add,gallery?extra:`
 ${studioInput('Titre','title',i.title,'text','maxlength="250" required')}
 <label>Catégorie<select name="category" required>${cats.map(c=>`<option ${i.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
 ${extra}${i.image?`<img class="studio-thumb" src="${safeUrl(i.image)}" alt="Visuel actuel">`:''}
 ${studioFile('Couverture personnalisée','picture')}
 ${studioArea('Description','description',i.description)}
 <label>Publication<select name="status"><option value="draft">Brouillon</option><option value="published" ${i.status==='published'?'selected':''}>Publié</option></select></label>`,async(v,report)=>{
 const item=gallery?{...i,kind,status:'published',category:i.category||'Sessions de formation'}:{...i,kind,title:v.title,category:v.category,description:v.description,status:v.status};
 if(book){
 item.year=v.year;item.price=i.price??0;
 if(v.file.size){
 if(item.price!==0)throw Error('Ce document payant doit rester en accès protégé.');
 item.media=await uploadAsset(v.file,report);
 if(item.media.ext!=='pdf')throw Error('PDF attendu.');
 item.pages=item.media.pages;item.image=item.media.image;delete item.pdf;
 }
 if(!item.pdf&&!item.media&&item.status==='published'&&!i._attachments?.length)throw Error('Joignez le PDF avant publication.');
 }
 if(product){item.price=Number(v.price);item.purchasable=!!v.available}
 if(gallery){
 if(!v.asset.size&&!v.youtube&&!i.media&&!i.image)throw Error('Choisissez une photo ou une vidéo.');
 if(v.asset.size&&!['image/png','image/jpeg','image/webp','video/mp4'].includes(v.asset.type))throw Error('Format non pris en charge.');
 const video=v.asset.type==='video/mp4';
 v.video=video?v.asset:{size:0};
 v.picture=video?{size:0}:v.asset;
 if(v.asset.size||!i.title)item.title=(video||v.youtube?'Vidéo':'Photo')+' de formation · '+new Date().toLocaleString('fr-FR');
 item.gallery_targets=['accueil','galerie'].filter(k=>v[k]);
 if(!item.gallery_targets.length)throw Error('Choisissez au moins un emplacement.');
 if(v.video.size&&v.picture.size)throw Error('Choisissez une photo ou une vidéo.');
 if(v.video.size||v.picture.size){delete item.poster;delete item.youtube;delete item.media;delete item.image}
 if(v.video.size){item.media=await uploadAsset(v.video,report);if(item.media.ext!=='mp4')throw Error('MP4 attendu.');
  report('Création de l’aperçu vidéo…');
  try{item.poster=await uploadAsset(await galleryPoster(v.video),report)}
  catch{toast('Aperçu indisponible pour cette vidéo.')}
 }
 else if(!v.picture.size&&v.youtube){
 const match=v.youtube.match(/^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?:[?&#].*)?$/);
 if(!match)throw Error('Lien YouTube invalide.');
 item.youtube=match[1];delete item.poster;delete item.media;delete item.image;
 }else delete item.youtube;
 }
 if(v.picture.size)item.image=await uploadAsset(v.picture,report);
 await api('admin/item',{item});
 },f=>{
  if(!gallery)return;
  f.querySelector('[type=submit]').textContent='Publier';
  const preview=f.querySelector('.gallery-upload-preview'),input=f.elements.asset;
  const current=i.image||i.poster||(i.media?.hash?.startsWith('d56c20eac682')?'/assets/gallery-d56c20eac682.webp':'');
  let url;
  const release=()=>{if(url)URL.revokeObjectURL(url);url=null};
  const observer=new MutationObserver(()=>{if(!f.isConnected){release();observer.disconnect()}});
  observer.observe(main,{childList:true,subtree:true});
  input.onchange=()=>{
   release();
   const file=input.files[0];
   preview.hidden=!file&&!current;
   if(preview.hidden)return;
   if(file)f.elements.youtube.value='';
   const video=file?.type==='video/mp4',el=document.createElement(video?'video':'img');
   if(video){el.controls=true;el.playsInline=true}else el.alt='Aperçu';
   el.style.cssText='max-height:340px;max-width:100%;object-fit:contain';
   if(file)el.src=url=URL.createObjectURL(file);
   else el.src=safeUrl(current);
   preview.replaceChildren(el);
  };
  input.onchange();
  f.elements.youtube.oninput=()=>{release();input.value='';preview.replaceChildren();preview.hidden=true};
 });
 box.scrollIntoView({block:'start'});
 }
 $('button',box).onclick=()=>edit({});
 $('#studio-results').onclick=async e=>{
 const a=e.target.dataset;
 if(a.edit!=null)edit(list[a.edit]);
 if(a.remove!=null&&confirm('Retirer ce contenu du site et le déplacer dans la corbeille ?')){
 try{await api('admin/archive',{id:list[a.remove].id});await render()}catch(err){toast(err.message)}
 }
 };
}
function studioTabs(){
 const content=['Carrousel','Domaines','Certificats','Bibliothèque','Boutique','Galerie','Pages du site','FAQ'];
 return [...(state.user.role==='editor'?content:['Tableau de bord',...content,'Inscriptions','Sessions de formation','Commandes','Newsletter','Demandes','Paramètres']),...(state.user.role==='owner'?['Utilisateurs']:[]),'Corbeille','Mon profil'];
}
function dashboardLinks(box,d,stats){
 const count=k=>d.items.filter(i=>!i.demo&&i.status==='published'&&i.kind===k).length;
 const cards=[['Inscriptions','À contacter',d.registrations.filter(i=>i.status==='a_contacter').length],['Demandes','Nouveaux messages',d.messages.filter(m=>m.status!=='processed').length],['Commandes','Commandes en attente',stats.orders.filter(o=>['pending','pending_payment'].includes(o.status)).length],['Newsletter','Abonnés',d.newsletter.length],['Certificats','Certificats publiés',count('certificate')],['Bibliothèque','Ouvrages publiés',count('resource')],['Inscriptions','Inscriptions',d.registrations.length],['Boutique','Produits',count('document')]];
 box.insertAdjacentHTML('afterbegin',`<h2>Tableau de bord</h2><div class="studio-kpi">${cards.map(([key,label,n])=>`<a href="#/administration?onglet=${enc(key)}"><strong>${n}</strong>${label}</a>`).join('')}</div>
 <div class="actions">${['Certificats','Bibliothèque','Galerie','Boutique'].map((k,i)=>button(['+ Certificat','+ Ouvrage','+ Média','+ Produit'][i],'#/administration?onglet='+enc(k)+'&ajout=1','outline small')).join('')}</div>
 <h3>Dernières inscriptions</h3>${d.registrations.slice(0,3).map(r=>`<p>${esc(r.name)} · ${esc(r.details?.course_title||'Formation')} · ${date(r.created)}</p>`).join('')||'<p>Aucune inscription.</p>'}<hr>`);
}
