/* Private workspace. Every private read and write is also authorized by the server. */
const adminKinds={formation:'Formation',document:'Document de la boutique',resource:'Ressource de bibliothèque',article:'Article du blog',event:'Événement',live:'Vidéo',trainer:'Formateur',plan:'Abonnement',watch:'Veille juridique',gallery:'Photo de formation',certificate:'Certificat'};
const publicationLabels={draft:'Brouillon',published:'Publié',archived:'Retiré du site'};
const orderLabels={pending:'À préparer',pending_payment:'À préparer (ancienne commande)',processing:'En préparation',completed:'Traitée',cancelled:'Annulée'};
const managedSections=['formations','boutique','bibliotheque','blog','etudiants','professionnels','entreprises'];
const primarySection={formation:'formations',document:'boutique',resource:'bibliotheque',article:'blog'};
function inSection(item,key,sub=''){return (item.placements||[]).some(p=>p.section===key&&(!sub||p.category===sub))||(primarySection[item.kind]===key&&(!sub||item.category===sub));}
const originalAdmin=adminPage;
function adminLayout(tab){return banner('Administration','Votre espace privé pour piloter le site et publier les contenus du cabinet.',false)+`<section class="wrap page-content admin-workspace"><nav class="admin-tabs" aria-label="Navigation administration">${(state.user.role==='editor'?['Contenus','Certificats','Domaines','Galerie','Corbeille','Mon profil']:['Tableau de bord','Contenus','Corbeille','Commandes','Inscriptions','Demandes','Newsletter','Certificats','Domaines','Galerie',...(state.user.role==='owner'?['Utilisateurs']:[]),'Mon profil']).map(t=>`<a class="btn ${tab===t?'':'outline'}" href="#/administration?onglet=${enc(t)}"${tab===t?' aria-current="page"':''}>${t}</a>`).join('')}</nav><div id="admin-content"></div></section>`;}

function certificateAdmin(box,d){
 const records=d.items.filter(i=>i.kind==='certificate'&&i.status!=='archived');
 box.innerHTML=`<div class="account-heading"><div><h2>Certificats</h2><p>Ajoutez et publiez les certificats qui apparaîtront dans le catalogue public.</p></div><button class="btn" id="certificate-new">Ajouter un certificat</button></div><div class="certificate-admin-list">${records.map(i=>`<article class="list-row"><div><h3>${esc(i.title)}</h3><p>${esc(i.category||'Domaine non renseigné')} · <b>${publicationLabels[i.status]||i.status}</b>${i.featured?' · Mis en avant sur l’accueil':''}</p></div><div class="actions"><button class="btn outline small" data-certificate-edit="${esc(i.id)}">Modifier</button><button class="text-link" data-certificate-remove="${esc(i.id)}">Retirer du site</button></div></article>`).join('')||'<p>Aucun certificat ajouté pour le moment.</p>'}</div><div id="certificate-editor-host"></div>`;
 const host=$('#certificate-editor-host');
 const open=(record={kind:'certificate',status:'draft',category:'Droit social',objectives:[],featured:false})=>{
  const item=structuredClone(record);
  host.innerHTML=`<form id="certificate-form" class="certificate-editor"><h2>${item.id?'Modifier le certificat':'Ajouter un certificat'}</h2><input type="hidden" name="id" value="${esc(item.id||'')}"><input type="hidden" name="image" value="${esc(item.image||'')}"><div class="certificate-upload-preview">${item.image?`<img src="${safeUrl(item.image)}" alt="Aperçu de l’affiche">`:'<p class="muted">Aucune affiche choisie.</p>'}</div><label>Affiche du certificat <input type="file" id="certificate-file" accept="image/png,image/jpeg,image/webp" ${item.image?'':'required'}></label><p class="tiny">Image PNG, JPEG ou WebP · 2 Mo maximum.</p><div class="form-grid"><label>Nom du certificat<input name="title" required maxlength="250" value="${esc(item.title||'')}"></label><label>Domaine<select name="category">${['Droit social','Procédures juridiques','Recouvrement de créances','Droit des affaires','Droit des sociétés','Droit immobilier','Autre'].map(v=>`<option ${v===(item.category||'Droit social')?'selected':''}>${v}</option>`).join('')}</select></label><label class="field full">Description courte<textarea name="summary" required maxlength="1000">${esc(item.summary||'')}</textarea></label><label class="field full">Objectifs du certificat <span class="muted">(un objectif par ligne)</span><textarea name="objectives" required maxlength="5000">${esc((item.objectives||[]).join('\n'))}</textarea></label><label>Format<input name="format" maxlength="120" value="${esc(item.format||'En présentiel et en ligne')}"></label><label>Public<input name="public" maxlength="200" value="${esc(item.public||'Étudiants en droit et professionnels du droit')}"></label><label>Publication<select name="status"><option value="draft" ${item.status==='draft'?'selected':''}>Brouillon</option><option value="published" ${item.status==='published'?'selected':''}>Publié</option></select></label><label class="certificate-featured"><input type="checkbox" name="featured" ${item.featured?'checked':''}> Mettre en avant sur l’accueil (parmi les 6 affichés)</label></div><div class="actions"><button class="btn">Enregistrer</button><button class="btn outline" type="button" id="certificate-cancel">Annuler</button></div><div class="feedback" role="status"></div></form>`;
  const f=$('#certificate-form'),file=$('#certificate-file'),preview=$('.certificate-upload-preview',f);$('#certificate-cancel').onclick=()=>host.innerHTML='';
  file.onchange=async()=>{const selected=file.files[0];if(!selected)return;const b=$('button.btn',f),msg=$('.feedback',f);b.disabled=true;file.disabled=true;msg.textContent='Chargement de l’affiche…';try{if(!selected.type.startsWith('image/'))throw Error('Choisissez une image.');if(selected.size>2*1024*1024)throw Error('L’affiche doit faire 2 Mo maximum.');const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Impossible de lire cette image.'));reader.readAsDataURL(selected);});const result=await api('admin/cover-upload',{content});f.elements.image.value=result.image;preview.innerHTML=`<img src="${safeUrl(result.image)}" alt="Aperçu de l’affiche">`;msg.textContent='Affiche chargée. Enregistrez le certificat pour appliquer les changements.';msg.className='feedback success';}catch(err){msg.textContent=err.message;msg.className='feedback error';}finally{b.disabled=false;file.disabled=false;file.value='';}};
  f.onsubmit=async e=>{e.preventDefault();const b=$('button.btn',f),msg=$('.feedback',f);b.disabled=true;try{const v=Object.fromEntries(new FormData(f));if(!v.image)throw Error('Choisissez une affiche.');const objectives=v.objectives.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(!objectives.length)throw Error('Ajoutez au moins un objectif.');await api('admin/item',{item:{...item,id:v.id||undefined,kind:'certificate',status:v.status,title:v.title,category:v.category,summary:v.summary,description:v.summary,objectives,image:v.image,format:v.format,public:v.public,featured:f.elements.featured.checked,modules:[],placements:[],price:null}});await refresh();await render();toast('Certificat enregistré.');}catch(err){msg.textContent=err.message;msg.className='feedback error';}finally{b.disabled=false;}};
  host.scrollIntoView({behavior:'smooth',block:'start'});
 };
 $('#certificate-new').onclick=()=>open();$$('[data-certificate-edit]').forEach(b=>b.onclick=()=>open(records.find(i=>i.id===b.dataset.certificateEdit)));$$('[data-certificate-remove]').forEach(b=>b.onclick=async()=>{if(!confirm('Retirer ce certificat du catalogue ? Il restera disponible dans la corbeille.'))return;try{await api('admin/archive',{id:b.dataset.certificateRemove});await refresh();await render();toast('Certificat retiré du site.');}catch(err){toast(err.message);}});
}

adminPage=async function(params){
 if(!state.user){adminAccess();return;}
 if(!['owner','admin','editor'].includes(state.user.role)){main.innerHTML=banner('Accès réservé')+`<section class="wrap section"><p>Ce compte ne dispose pas des droits d’administration.</p>${button('Mon compte','#/compte')}</section>`;return;}
 const tab=params.get('onglet')||(state.user.role==='editor'?'Contenus':'Tableau de bord');
 if(state.user.role==='editor'&&!['Contenus','Certificats','Domaines','Galerie','Corbeille','Mon profil'].includes(tab)){main.innerHTML=adminLayout('Contenus');$('#admin-content').textContent='Votre rôle donne accès uniquement aux contenus et à votre profil.';return;}
 if(['Utilisateurs','Mon profil'].includes(tab)){await securityPage(tab);return;}
 if(['Demandes','Newsletter'].includes(tab)){await originalAdmin(params);return;}
 const token=pageToken;const [d,stats]=await Promise.all([api('admin'),state.user.role==='editor'?Promise.resolve({}):api('admin/overview?days='+(params.get('jours')||'30'))]);if(token!==pageToken)return;
 main.innerHTML=adminLayout(tab);
 const box=$('#admin-content');
 if(tab==='Domaines'){fieldsAdmin(box,d);return;}
 if(tab==='Certificats'){certificateAdmin(box,d);return;}
 if(tab==='Galerie'){
  const photos=d.items.filter(i=>i.kind==='gallery'&&i.status!=='archived');
  box.innerHTML=`<div class="account-heading"><div><h2>Photos de la galerie</h2><p>Ajoutez des photos de sessions et choisissez où elles apparaissent.</p></div><button class="btn" id="gallery-new">Ajouter une photo</button></div><div class="notice">Les images publiées peuvent apparaître sur la page Galerie, sur l’accueil, ou aux deux endroits. Les photos ne seront visibles qu’après publication.</div><div class="gallery-admin-list">${photos.map(i=>`<article class="gallery-admin-card"><img src="${safeUrl(i.image)}" alt=""><div><h3>${esc(i.title)}</h3><p>${esc(i.session_date||'Date non renseignée')} · ${publicationLabels[i.status]}</p><p class="tiny">${(i.gallery_targets||[]).map(t=>t==='accueil'?'Accueil':'Galerie').join(' · ')||'Aucun emplacement choisi'}</p></div><div class="actions"><button class="btn outline small" data-gallery-edit="${esc(i.id)}">Modifier</button><button class="text-link" data-gallery-remove="${esc(i.id)}">Retirer</button></div></article>`).join('')||'<p>Aucune photo pour le moment.</p>'}</div><div id="gallery-editor-host"></div>`;
  const host=$('#gallery-editor-host');
  const open=(item={kind:'gallery',status:'draft',gallery_targets:['galerie','accueil']})=>{
   host.innerHTML=`<form id="gallery-form" class="gallery-editor"><h2>${item.id?'Modifier la photo':'Ajouter une photo'}</h2><input type="hidden" name="id" value="${esc(item.id||'')}"><input type="hidden" name="image" value="${esc(item.image||'')}"><div class="gallery-upload-preview">${item.image?`<img src="${safeUrl(item.image)}" alt="Aperçu de la photo">`:'<p class="muted">Aucune photo choisie.</p>'}</div><label>Photo de la session<input type="file" id="gallery-file" accept="image/png,image/jpeg,image/webp" ${item.image?'':'required'}></label><p class="tiny">Les grandes photos sont automatiquement réduites pour accélérer leur affichage.</p><div class="form-grid"><label>Titre / session<input name="title" required maxlength="250" value="${esc(item.title||'')}"></label><label>Date de la session <span class="muted">(facultatif)</span><input name="session_date" type="date" value="${esc(item.session_date||'')}"></label><label class="field full">Légende <span class="muted">(facultatif)</span><textarea name="description" maxlength="1200">${esc(item.description||'')}</textarea></label><label>Publication<select name="status"><option value="draft" ${item.status==='draft'?'selected':''}>Brouillon</option><option value="published" ${item.status==='published'?'selected':''}>Publié</option></select></label><fieldset class="gallery-targets"><legend>Afficher la photo sur</legend><label><input type="checkbox" name="target-gallery" ${(item.gallery_targets||[]).includes('galerie')?'checked':''}> La page Galerie</label><label><input type="checkbox" name="target-home" ${(item.gallery_targets||[]).includes('accueil')?'checked':''}> La section Galerie de l’accueil</label></fieldset></div><div class="actions"><button class="btn">Enregistrer</button><button class="btn outline" type="button" id="gallery-cancel">Annuler</button></div><div class="feedback" role="status"></div></form>`;
   const f=$('#gallery-form'),file=$('#gallery-file'),preview=$('.gallery-upload-preview',f);$('#gallery-cancel').onclick=()=>host.innerHTML='';
   file.onchange=async()=>{const selected=file.files[0];if(!selected)return;const b=$('button.btn',f),msg=$('.feedback',f);b.disabled=true;file.disabled=true;msg.textContent='Optimisation et chargement de la photo…';try{if(!selected.type.startsWith('image/'))throw Error('Choisissez une image.');const image=await new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(selected);img.onload=()=>{const scale=Math.min(1,1800/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Impossible de préparer cette image.')),'image/webp',.82);};img.onerror=()=>reject(Error('Impossible de lire cette image.'));img.src=url;});if(image.size>2*1024*1024)throw Error('Cette photo reste trop volumineuse après optimisation.');const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Impossible de lire cette image.'));reader.readAsDataURL(image);});const result=await api('admin/cover-upload',{content});f.elements.image.value=result.image;preview.innerHTML=`<img src="${safeUrl(result.image)}" alt="Aperçu de la photo">`;msg.textContent='Photo chargée. Enregistrez pour publier les changements.';msg.className='feedback success';}catch(err){msg.textContent=err.message;msg.className='feedback error';}finally{b.disabled=false;file.disabled=false;file.value='';}};
   f.onsubmit=async e=>{e.preventDefault();const b=$('button.btn',f),msg=$('.feedback',f);b.disabled=true;try{const v=Object.fromEntries(new FormData(f));const targets=[];if(f.elements['target-gallery'].checked)targets.push('galerie');if(f.elements['target-home'].checked)targets.push('accueil');if(!v.image)throw Error('Choisissez d’abord une photo.');if(!targets.length)throw Error('Choisissez au moins un emplacement.');await api('admin/item',{item:{...item,id:v.id||undefined,kind:'gallery',category:'Sessions de formation',title:v.title,description:v.description,session_date:v.session_date,image:v.image,status:v.status,gallery_targets:targets,placements:[],modules:[],price:null}});await refresh();toast('Photo enregistrée.');await render();}catch(err){msg.textContent=err.message;msg.className='feedback error';}finally{b.disabled=false;}};
   host.scrollIntoView({behavior:'smooth',block:'start'});
  };
  $('#gallery-new').onclick=()=>open();$$('[data-gallery-edit]').forEach(b=>b.onclick=()=>open(photos.find(i=>i.id===b.dataset.galleryEdit)));$$('[data-gallery-remove]').forEach(b=>b.onclick=async()=>{if(!confirm('Retirer cette photo de la Galerie et de l’accueil ?'))return;try{await api('admin/archive',{id:b.dataset.galleryRemove});await refresh();await render();toast('Photo retirée.');}catch(err){toast(err.message);}});return;
 }
 if(tab==='Tableau de bord'){
  box.innerHTML=`<div class="account-heading"><h2>Fréquentation & activité</h2><label>Période <select id="stats-period">${[7,30,90].map(n=>`<option value="${n}" ${n===stats.days?'selected':''}>${n} derniers jours</option>`).join('')}</select></label></div><div class="admin-metrics">${[[stats.totals.visitors,'Visiteurs mesurés'],[stats.totals.sessions,'Sessions'],[stats.totals.views,'Pages vues'],[d.orders.filter(o=>['pending','pending_payment','processing'].includes(o.status)).length,'Commandes à traiter']].map(([n,l])=>`<article><strong>${n}</strong><span>${l}</span></article>`).join('')}</div><p class="muted">La mesure commence à son activation et concerne les visiteurs qui l’acceptent. Un visiteur correspond à un navigateur, pas nécessairement à une personne. Les visites des administrateurs sont exclues.</p><div class="two-col admin-panels"><section><h2>Pages les plus consultées</h2>${stats.pages.length?`<div class="table-scroll"><table><thead><tr><th>Page</th><th>Vues</th><th>Visiteurs</th></tr></thead><tbody>${stats.pages.map(p=>`<tr><td>${esc(pageName(p.page))}</td><td>${p.views}</td><td>${p.visitors}</td></tr>`).join('')}</tbody></table></div>`:'<p>Aucune visite mesurée pour le moment.</p>'}</section><section><h2>Navigation des visiteurs</h2><p>Liens internes suivis depuis les pages publiques.</p>${stats.clicks.map(p=>`<div class="list-row"><span>${esc(pageName(p.page))} → ${esc(pageName(p.target))}</span><b>${p.clicks}</b></div>`).join('')||'<p>Aucun clic mesuré pour le moment.</p>'}</section></div><h2>Évolution quotidienne</h2>${stats.daily.length?`<div class="admin-chart">${stats.daily.map(p=>`<div><span>${esc(p.day)}</span><meter min="0" max="${Math.max(...stats.daily.map(x=>x.views),1)}" value="${p.views}"></meter><span>${p.views} vues · ${p.visitors} visiteurs</span></div>`).join('')}</div>`:'<p>Les premières visites apparaîtront ici.</p>'}<p>Temps actif moyen mesuré par session : ${stats.totals.sessions?Math.round(stats.totals.seconds/stats.totals.sessions):0} secondes.</p>`;
  $('#stats-period').onchange=e=>location.hash='#/administration?jours='+e.target.value;return;
 }
 if(tab==='Inscriptions'){
  box.innerHTML=`<div class="account-heading"><div><h2>Demandes d’inscription</h2><p>Contactez les personnes intéressées et confirmez avec elles les modalités de leur formation. Aucun paiement n’est pris en ligne.</p></div></div>${d.registrations.map(r=>{const x=r.details||{};const labels={a_contacter:'À contacter',en_attente:'En attente',confirmee:'Confirmée'};return `<article class="admin-order"><div class="account-heading"><div><h3>${esc(x.course_title||'Formation')}</h3><p>${esc(r.name)} · ${date(r.created)}</p></div><strong>${labels[r.status]||'À contacter'}</strong></div><dl class="order-delivery"><dt>E-mail</dt><dd><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></dd><dt>Téléphone / WhatsApp</dt><dd><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></dd><dt>Profil professionnel</dt><dd>${esc(x.profession||'Non renseignée')}</dd>${x.registration_date?`<dt>Date d’inscription envisagée</dt><dd>${esc(x.registration_date.split('-').reverse().join('/'))}</dd>`:`<dt>Ville / pays</dt><dd>${esc(x.location||'Non renseigné')}</dd><dt>Contact souhaité</dt><dd>${esc(({whatsapp:'WhatsApp',telephone:'Téléphone',email:'E-mail'})[x.contact_method]||'Non précisé')}</dd><dt>Message</dt><dd class="prose">${esc(x.message||'Aucun message')}</dd>`}</dl><form data-registration-id="${esc(r.id)}"><div class="form-grid"><label>Suivi<select name="status">${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${v===r.status?'selected':''}>${l}</option>`).join('')}</select></label><label>Note interne<textarea name="internal_note" maxlength="3000" placeholder="Échange avec le candidat, prochaine action…">${esc(x.internal_note||'')}</textarea></label></div><button class="btn small">Enregistrer le suivi</button><div class="feedback" role="status"></div></form></article>`;}).join('')||'<p>Aucune demande d’inscription pour le moment.</p>'}`;
  $$('[data-registration-id]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const b=$('button',f);b.disabled=true;try{await api('admin/registration',{id:f.dataset.registrationId,...Object.fromEntries(new FormData(f))});toast('Suivi de l’inscription enregistré.');await render();}catch(err){feedback(f,err.message,true);}finally{b.disabled=false;}});return;
 }
 if(tab==='Corbeille'){
  const archived=d.items.filter(i=>i.status==='archived');
  box.innerHTML=`<div class="account-heading"><div><h2>Corbeille</h2><p>Les contenus retirés du site restent ici jusqu’à leur restauration.</p></div></div>${archived.length?archived.map(i=>`<div class="list-row"><div><h3>${esc(i.title)}</h3><p>${adminKinds[i.kind]} · ${esc(i.category)} · Retiré du site</p></div><button class="text-link" data-archive="${esc(i.id)}" data-restore="true">Restaurer et publier</button></div>`).join(''):'<p>Aucun contenu dans la corbeille.</p>'}`;
  $$('[data-archive]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api('admin/archive',{id:b.dataset.archive,restore:true});await refresh();await render();toast('Contenu restauré et publié.');}catch(err){toast(err.message);b.disabled=false;}}); return;
 }
 if(tab==='Commandes'){
  box.innerHTML=`<div class="account-heading"><h2>Suivi des commandes</h2><label>Afficher <select id="order-filter"><option value="">Toutes les commandes</option>${Object.entries(orderLabels).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label></div><p>Retrouvez les coordonnées de livraison et préparez les commandes des clients.</p><div id="order-list"></div>`;
  const draw=()=>{$('#order-list').innerHTML=stats.orders.filter(o=>!$('#order-filter').value||o.status===$('#order-filter').value).map(o=>`<article class="admin-order"><div class="account-heading"><div><h3>Commande ${esc(o.id.slice(0,10))}</h3><p>${esc(o.name)} · ${esc(o.email)} · ${date(o.created)}</p></div><strong>${money(o.total)}</strong></div>${o.delivery&&o.delivery.last_name?`<dl class="order-delivery"><dt>Nom et prénoms</dt><dd>${esc(o.delivery.last_name)} ${esc(o.delivery.first_name)}</dd><dt>Téléphone</dt><dd>${esc(o.delivery.phone)}</dd><dt>Adresse de livraison</dt><dd class="prose">${esc(o.delivery.address)}</dd></dl>`:'<p class="muted">Coordonnées de livraison non renseignées pour cette ancienne commande.</p>'}<ul>${o.lines.map(l=>`<li>${esc(l.title)} — ${l.quantity} × ${money(l.price)}</li>`).join('')}</ul><form data-order-id="${esc(o.id)}"><div class="form-grid"><label>Statut<select name="status">${Object.entries(orderLabels).map(([v,l])=>`<option value="${v}" ${v===o.status?'selected':''}>${l}</option>`).join('')}</select></label><label>Note interne<textarea name="note" maxlength="3000" placeholder="Suivi, échange avec le client, prochaine action…"></textarea></label></div><button class="btn small">Enregistrer le traitement</button><div class="feedback" role="status"></div></form>${o.history.length?`<details><summary>Historique du traitement</summary>${o.history.map(h=>`<p>${date(h.created)} · ${orderLabels[h.status]}<br>${esc(h.note)}</p>`).join('')}</details>`:''}</article>`).join('')||'<p>Aucune commande pour cette sélection.</p>';$$('[data-order-id]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const b=$('button',f);b.disabled=true;try{await api('admin/order',{id:f.dataset.orderId,...Object.fromEntries(new FormData(f))});toast('Traitement enregistré.');await render();}catch(err){feedback(f,err.message,true);}finally{b.disabled=false;}});};$('#order-filter').onchange=draw;draw();return;
 }
 box.innerHTML=`<div class="account-heading"><div><h2>Gérer les contenus</h2><p>Publiez, modifiez ou retirez les contenus de chaque rubrique.</p></div><button class="btn" id="new-item">Ajouter un contenu</button></div><div class="admin-filters"><label>Page<select id="content-section"><option value="">Toutes les pages</option>${managedSections.map(k=>`<option value="${k}">${labels[k]}</option>`).join('')}</select></label><label>Publication<select id="content-status"><option value="">Tous les statuts</option>${Object.entries(publicationLabels).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label><label>Rechercher<input id="content-search" placeholder="Titre ou rubrique"></label></div><div id="content-list"></div><p style="margin-top:24px"><a class="btn outline" href="#/administration?onglet=Corbeille">Ouvrir la corbeille</a></p>`;
 const draw=()=>{const section=$('#content-section').value,status=$('#content-status').value,q=$('#content-search').value.toLocaleLowerCase('fr');const list=d.items.filter(i=>i.kind!=='training_fields'&&i.kind!=='gallery'&&i.kind!=='certificate'&&i.status!=='archived'&&(!section||inSection(i,section))&&(!status||i.status===status)&&(!q||(i.title+' '+i.category).toLocaleLowerCase('fr').includes(q)));$('#content-list').innerHTML=`<p class="muted">${list.length} contenu(s)</p>`+list.map(i=>`<div class="list-row"><div><h3>${esc(i.title)}</h3><p>${adminKinds[i.kind]} · ${esc(i.category)} · <b>${publicationLabels[i.status]}</b>${i.demo?' · Exemple':''}</p><p class="tiny">${[...new Set([primarySection[i.kind],...(i.placements||[]).map(p=>p.section)].filter(Boolean))].map(k=>labels[k]).join(' · ')}</p></div><div class="actions"><button class="btn outline small" data-edit="${esc(i.id)}">Modifier</button><button class="text-link" data-archive="${esc(i.id)}" data-restore="${i.status==='archived'}">${i.status==='archived'?'Restaurer et publier':'Retirer du site'}</button></div></div>`).join('');$$('[data-edit]').forEach(b=>b.onclick=()=>editor(d.items.find(i=>i.id===b.dataset.edit)));$$('[data-archive]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api('admin/archive',{id:b.dataset.archive,restore:b.dataset.restore==='true'});await refresh();await render();toast(b.dataset.restore==='true'?'Contenu restauré et publié.':'Contenu déplacé dans la corbeille.');}catch(err){toast(err.message);b.disabled=false;}});};['content-section','content-status','content-search'].forEach(id=>$('#'+id).oninput=draw);draw();$('#new-item').onclick=()=>editor({kind:({formations:'formation',boutique:'document',bibliotheque:'resource',blog:'article'})[$('#content-section').value]||'resource',status:'draft',modules:[],price:null,language:'Français',placements:[]});
};
function pageName(path){const key=path.split('/')[1];return key?(labels[key]||({'contenu':'Fiche','domaine':'Domaine','recherche':'Recherche','abonnements':'Abonnements'})[key]||key)+(path.split('/')[2]?' / '+decodeURIComponent(path.split('/').slice(2).join('/')):''):'Accueil';}
function adminAccess(){
 const setup=state.setup;main.innerHTML=banner('Administration','Accès privé réservé à l’équipe LEX ASSOCIÉS.',false)+`<section class="wrap section"><form id="admin-access" class="form-card"><h2>${setup?'Configurer le premier administrateur':'Connexion administrateur'}</h2>${setup?'<p>Le code de configuration se trouve dans le fichier local <b>data/admin-setup-code.txt</b> du projet.</p><label>Code de configuration<input name="setup_code" required autocomplete="off" type="password"></label><label>Nom complet<input name="name" required></label>':''}<label>Adresse e-mail<input name="email" type="email" required autocomplete="username"></label><label>Mot de passe<input name="password" type="password" required minlength="10" autocomplete="${setup?'new-password':'current-password'}"></label><button class="btn">${setup?'Créer mon compte administrateur':'Se connecter'}</button><div class="feedback" role="status"></div></form></section>`;
 $('#admin-access').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=$('button',f);b.disabled=true;try{await api(setup?'admin/setup':'login',Object.fromEntries(new FormData(f)));await refresh();await render();}catch(err){feedback(f,err.message,true);}finally{b.disabled=false;}};
}
const originalEditor=editor;
const previousRubriqueLink=rubriqueLink;
rubriqueLink=function(key,sub){return ['etudiants','professionnels','entreprises'].includes(key)?routeLink(key,sub):previousRubriqueLink(key,sub);};
community=function(key,params){
 const sub=params.get('categorie')||'';const list=state.items.filter(i=>inSection(i,key,sub));
 main.innerHTML=banner(labels[key],{etudiants:'Apprenez, révisez et préparez votre avenir professionnel.',professionnels:'Les ressources utiles à votre métier et à votre pratique.',entreprises:'Formation, documentation et accompagnement des entreprises.'}[key])+`<section class="wrap page-content">${rubriques(key,sub)}<div class="actions" style="margin:30px 0">${button('Explorer les formations','#/formations?public='+enc(labels[key]))}${button(key==='entreprises'?'Demander un devis':'Contacter l’équipe','#/contact?objet='+enc(sub||labels[key]),'outline')}</div>${sub?`<h2>${esc(sub)}</h2><div class="grid">${list.map(card).join('')||empty('Les contenus de cette rubrique seront publiés prochainement.','Le cabinet prépare les ressources de cet espace.')}</div>`:categories[key].map(cat=>{const entries=list.filter(i=>inSection(i,key,cat));return entries.length?`<section class="community-section"><h2>${esc(cat)}</h2><div class="grid">${entries.map(card).join('')}</div></section>`:'';}).join('')||empty('Les contenus seront publiés prochainement.','Sélectionnez une rubrique pour explorer cet espace.')}</section>`;
};
editor=function(source){
 const item=structuredClone(source);originalEditor(item);const f=$('#editor-form');
 f.insertAdjacentHTML('afterbegin','<div class="full notice">Un brouillon est visible uniquement dans cet espace. « Publié » rend le contenu visible dans ses rubriques. Un tarif vide affiche « Tarif à confirmer » ; 0 signifie gratuit. Le nombre de modules est calculé automatiquement.</div>');
 for(const [name,map] of [['kind',adminKinds],['status',publicationLabels]]){const el=f.elements[name];el.innerHTML=Object.entries(map).map(([v,l])=>`<option value="${v}" ${v===item[name]?'selected':''}>${l}</option>`).join('');}
 const pdfHint=document.createElement('p');
 pdfHint.className='full muted';
 pdfHint.textContent='Pour un ouvrage en libre accès, indiquez un prix de 0, enregistrez la fiche puis joignez un PDF. Sa première page servira de couverture si aucune image n’est choisie.';
 f.elements.category.closest('.field').after(pdfHint);
 const categoryInput=f.elements.category;categoryInput.outerHTML='<select name="category" required></select>';
 const placementHTML=`<fieldset class="full placement-editor"><legend>Pages et rubriques où afficher ce contenu</legend><p>Le type de contenu détermine son catalogue principal. Cochez ses rubriques complémentaires, notamment dans les espaces Étudiants, Professionnels et Entreprises.</p>${managedSections.filter(key=>key!=="bibliotheque").map(key=>`<details ${['etudiants','professionnels','entreprises'].includes(key)?'open':''}><summary>${labels[key]}</summary><div class="placement-options">${categories[key].filter(s=>!/^Tous|^Toutes/.test(s)).map((cat,n)=>`<label><input type="checkbox" name="placement" value="${key}:${n}" data-section="${key}" data-category="${esc(cat)}" ${(item.placements||[]).some(p=>p.section===key&&p.category===cat)?'checked':''}>${esc(cat)}</label>`).join('')}</div></details>`).join('')}</fieldset>`;
 f.insertAdjacentHTML('beforeend',placementHTML);
 const moduleSection=$('#module-editors').parentElement;
 function adapt(){pdfHint.hidden=f.elements.kind.value!=='resource';const kind=f.elements.kind.value,key=primarySection[kind];const options=kind==='formation'?domains:(categories[key]||categories[{event:'evenements'}[kind]]||['Général']).filter(x=>!/^Tous|^Toutes/.test(x));const current=f.elements.category.value||item.category;f.elements.category.innerHTML=(kind==='resource'?'<option value="">Choisir une catégorie</option>':'')+options.map(v=>`<option ${v===current?'selected':''}>${esc(v)}</option>`).join('');for(const name of ['level','trainer','duration','format','language','accessDuration'])f.elements[name].closest('.field').hidden=kind!=='formation';for(const name of ['date','time','location','capacity'])f.elements[name].closest('.field').hidden=kind!=='event';moduleSection.hidden=kind!=='formation';}
 f.elements.kind.onchange=adapt;adapt();
 const save=f.onsubmit;f.onsubmit=async e=>{item.placements=$$('[name="placement"]:checked',f).map(el=>({section:el.dataset.section,category:el.dataset.category}));const b=f.querySelector('button:not([type])');b.disabled=true;try{await save(e);}finally{b.disabled=false;}};
 // Keep the save action after the page-placement choices.
 f.append(f.querySelector('.feedback').parentElement);
 compactModules(f);
 coverImageEditor(f);
};

// Keep all values in the form while showing only the selected module.
function compactModules(form){
 const box=$('#module-editors',form),addButton=$('#add-module',form);
 const picker=document.createElement('div');picker.className='module-picker';
 picker.innerHTML='<label for="module-choice">Module à modifier</label><select id="module-choice"></select><p class="tiny" role="status"></p>';
 box.before(picker);
 const choice=$('select',picker),summary=$('p',picker);
 let active=null;
 const modules=()=>$$('.module-editor',box);
 function show(el){
  active=el;modules().forEach(m=>m.hidden=m!==active);
  choice.value=active?.dataset.id||'';
 }
 function update(preferred=active){
  const list=modules();
  choice.replaceChildren(...list.map((m,n)=>new Option('Module '+(n+1)+' — '+($('[name="mtitle"]',m).value.trim()||'Nouveau module'),m.dataset.id)));
  picker.hidden=!list.length;
  summary.textContent=list.length+' module'+(list.length>1?'s':'')+' · Un seul formulaire est affiché à la fois.';
  show(list.includes(preferred)?preferred:list[0]||null);
  list.forEach((m,n)=>{
   let row=$('.module-order',m);
   if(!row){row=document.createElement('div');row.className='module-order';row.innerHTML='<button type="button" class="text-link">Monter le module</button><button type="button" class="text-link">Descendre le module</button>';m.prepend(row);}
   row.children[0].disabled=n===0;row.children[1].disabled=n===list.length-1;
   row.children[0].onclick=()=>{if(m.previousElementSibling){box.insertBefore(m,m.previousElementSibling);update(m);}};
   row.children[1].onclick=()=>{if(m.nextElementSibling){box.insertBefore(m.nextElementSibling,m);update(m);}};
   $('.remove-module',m).onclick=()=>{m.remove();update(list[n+1]||list[n-1]);};
  });
 }
 choice.onchange=()=>show(modules().find(m=>m.dataset.id===choice.value));
 box.addEventListener('input',e=>{if(e.target.name==='mtitle')update();});
 // Reveal an invalid hidden module before the browser focuses its required field.
 form.addEventListener('invalid',e=>{const m=e.target.closest('.module-editor');if(m)show(m);},true);
 const add=addButton.onclick;
 addButton.onclick=()=>{add();const m=modules().at(-1);update(m);$('[name="mtitle"]',m).focus();};
 if(!modules().length&&form.elements.kind.value==='formation')add();
 update();
}

function coverImageEditor(form){
 const input=form.elements.image,field=input.closest('.field');
 const advanced=document.createElement('details');advanced.innerHTML='<summary>Utiliser une adresse d’image</summary>';
 advanced.append(input.closest('label'));field.append(advanced);
 const controls=document.createElement('div');controls.className='cover-image-editor';
 controls.innerHTML='<h3>Image de couverture</h3><div class="cover-preview"></div><label>Choisir une image<input type="file" accept="image/png,image/jpeg,image/webp"></label><p class="tiny">PNG, JPEG ou WebP · 2 Mo maximum. Enregistrez le contenu pour appliquer votre choix sur le site.</p><button type="button" class="text-link">Retirer l’image</button><p role="status" class="feedback"></p>';
 field.prepend(controls);
 const file=$('input',controls),preview=$('.cover-preview',controls),remove=$('button',controls),message=$('[role="status"]',controls);
 const draw=()=>{const src=safeUrl(input.value);preview.innerHTML=src?`<img src="${src}" alt="Aperçu de l’image de couverture">`:'<p class="muted">Aucune image de couverture.</p>';remove.hidden=!input.value;};
 input.addEventListener('input',draw);draw();
 remove.onclick=()=>{input.value='';file.value='';draw();message.textContent='Image retirée. Enregistrez le contenu pour confirmer.';};
 file.onchange=async()=>{
  const selected=file.files[0];if(!selected)return;
  const save=form.querySelector('button:not([type])');save.disabled=true;file.disabled=true;remove.disabled=true;message.textContent='Chargement de l’image…';message.className='feedback';
  try{
   if(selected.size>2*1024*1024)throw Error('Choisissez une image de 2 Mo maximum.');
   const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Impossible de lire cette image.'));reader.readAsDataURL(selected);});
   const result=await api('admin/cover-upload',{content});input.value=result.image;draw();message.textContent='Image chargée. Enregistrez le contenu pour la publier.';message.className='feedback success';
  }catch(err){message.textContent=err.message;message.className='feedback error';}
  finally{save.disabled=false;file.disabled=false;remove.disabled=false;file.value='';}
 };
}

function fieldsAdmin(box,d){
 const fields=trainingFields(d.items).map(f=>({...f}));
 box.innerHTML=`<h2>Domaines de formation</h2><p>Les quatre premiers domaines apparaissent sur l’accueil.</p>
 <form class="certificate-editor" id="field-edit">
 <label>Domaine<input name="title" required maxlength="140"></label>
 <label>Description<textarea name="description" required maxlength="350"></textarea></label>
 <label>Icône<select name="icon">${Object.entries({scale:'Balance',file:'Document',case:'Entreprise',users:'Personnes',home:'Maison',shield:'Protection',book:'Livre'}).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
 <div><button class="btn">Ajouter</button> <button type="reset" class="btn outline">Annuler</button></div></form>
 <p role="status"></p><div class="certificate-admin-list"></div>`;
 const form=box.querySelector('form'),list=box.querySelector('.certificate-admin-list'),msg=box.querySelector('[role=status]');
 let editing=-1,busy=false;
 function render(){
 list.innerHTML=fields.map((f,i)=>`<article><div><strong>${i+1}. ${esc(f.title)}</strong><p>${esc(f.description)}</p></div><div class="actions"><button class="btn outline small" data-edit="${i}">Modifier</button><button class="text-link" data-remove="${i}">Supprimer</button></div></article>`).join('');
 }
 form.onreset=()=>{editing=-1;form.querySelector('button').textContent='Ajouter'};
 async function save(next){
 if(busy)return;
 busy=true;box.inert=true;
 try{
 const item={id:'training-fields',kind:'training_fields',title:'Domaines de formation',fields:next,status:'published',category:'Formations'};
 await api('admin/item',{item});
 state.items=[item,...state.items.filter(i=>i.kind!==item.kind)];
 fields.splice(0,fields.length,...next);form.reset();render();msg.textContent='Liste publiée.';
 }catch(e){msg.textContent=e.message}finally{busy=false;box.inert=false}
 }
 form.onsubmit=e=>{
 e.preventDefault();
 const next=fields.slice(),f=Object.fromEntries(new FormData(form));
 f.title=f.title.trim();f.description=f.description.trim();
 if(editing<0)next.push(f);else next[editing]={...fields[editing],...f};
 save(next);
 };
 list.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-remove')){
 const n=Number(b.dataset.remove);
 if(confirm('Supprimer « '+fields[n].title+' » ?'))save(fields.filter((_,i)=>i!==n));
 return;
 }
 editing=Number(b.dataset.edit);
 for(const key of ['title','description','icon'])form.elements.namedItem(key).value=fields[editing][key];
 form.querySelector('button').textContent='Enregistrer';form.elements.namedItem('title').focus();
 };
 render();
}
