const trainingCall=(action,fields={})=>api('admin/training',{action,...fields});
const trainingMoney=n=>n==null?'À préciser':n.toLocaleString('fr-FR')+' FCFA';
async function trainingDownload(action,id,name,index,ids){
 const {file}=await trainingCall(action,{id,index,ids});
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(file),x=>x.charCodeAt(0))]));
 link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
async function trainingBilling(box,d){
 const {people,history,plans,agenda}=await trainingCall('list');
 const due=p=>p.number?p.balance||0:p.amount;
 const paid=p=>p.number?p.amount-due(p):0;
 const full=p=>p.number&&!p.balance;
 const panel=document.createElement('section');
 panel.className='admin-order';
 panel.innerHTML=`<h2>Suivi des paiements</h2><div class="billing-filters">
 <label>Certificat<select data-cert><option value="">Tous les certificats</option></select></label>
 <label>Session<select data-session-filter></select></label>
 <label>Paiement<select data-payment><option value="">Tous les paiements</option><option value="full">Payé</option><option value="part">Paiement partiel</option><option value="none">Sans versement</option></select></label>
 <button type="button" class="btn small outline" data-clear>Réinitialiser</button></div>
 <p data-count role="status"></p><div data-totals></div>
 <div class="actions"><button class="btn outline small">Exporter les inscriptions Excel</button><button type="button" class="btn outline small" data-remove-registrations disabled>Supprimer la sélection</button></div>
 <p>Le suivi de la demande est indépendant du paiement. Vérifiez l’encaissement avant de valider.</p>
 <div style="overflow:auto"><table style="width:100%;text-align:left" cellpadding="8"><thead><tr><th>Candidat</th><th>Certificat</th><th>Tarif</th><th>Versé</th><th>Reliquat</th><th>Paiement</th></tr></thead><tbody>${people.map((p,i)=>`<tr><td><label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" style="width:18px;height:18px;flex:none;margin:0" aria-label="Sélectionner ${esc(p.name)}" data-select-registration="${esc(p.id)}">${esc(p.name)}</label></td><td>${esc(p.title)} · ${esc(p.dates||p.session)}</td><td>${trainingMoney(p.amount)}</td><td>${trainingMoney(paid(p))}</td><td>${trainingMoney(due(p))}</td><td><button class="btn small ${p.number?'outline':''}" data-row="${i}">${full(p)?'Payé · Reçu':p.balance?'Partiel · Compléter':'Enregistrer un paiement'}</button></td></tr>`).join('')}</tbody></table></div>`;
 box.prepend(panel);
 const kinds={advance:'Avance',balance:'Rappel de reliquat',initial:'Demande et invitation au paiement',payment:'Confirmation de paiement',programme:'Programme',reminder:'Rappel'};
 const forms=[...box.querySelectorAll('[data-registration-id]')];
 const cert=panel.querySelector('[data-cert]'),session=panel.querySelector('[data-session-filter]'),payment=panel.querySelector('[data-payment]');
 const download=panel.querySelector('.actions button');
 const titles=new Map(rankedCertificates(d.items,agenda).map(x=>[x.id,`Certificat ${x.number} · ${x.title}`]));
 for(const p of people)if(!titles.has(p.cid))titles.set(p.cid,p.title);
 for(const [id,title] of titles)cert.add(new Option(title,id));
 const sessionKey=p=>JSON.stringify([p.cid,p.session]);
 function sessions(){
  const choices=new Map();
  for(const [cid,title] of titles){
   if(cert.value&&cid!==cert.value)continue;
   let n=0;
   for(const x of agenda[cid]||[]){
    const label=x.archived?'Archivée':'Session '+(++n);
    choices.set(sessionKey(x),label+' · '+x.dates+(cert.value?'':' · '+title));
   }
  }
  for(const p of people)if((!cert.value||cert.value===p.cid)&&!choices.has(sessionKey(p)))
   choices.set(sessionKey(p),(p.dates||p.session)+(cert.value?'':' · '+p.title));
  session.replaceChildren(new Option('Toutes les sessions',''));
  for(const [key,label] of choices)session.add(new Option(label,key));
 }
 const tableRows=panel.querySelectorAll('tbody tr');
 const remove=panel.querySelector('[data-remove-registrations]');
 const selection=()=>[...panel.querySelectorAll('[data-select-registration]:checked')].map(x=>x.dataset.selectRegistration);
 function updateSelection(){
  const count=selection().length;
  remove.disabled=!count;
  remove.textContent='Supprimer la sélection'+(count?' ('+count+')':'');
 }
 panel.onchange=e=>{
  if(!e.target.matches('[data-select-registration]'))return;
  if(selection().length>20){e.target.checked=false;toast('Sélectionnez au maximum 20 candidatures à la fois.')}
  updateSelection();
 };
 remove.onclick=async()=>{
  const ids=selection();
  const names=people.filter(p=>ids.includes(p.id)).map(p=>p.name+' · '+p.title+' · '+(p.dates||p.session||'')+' · Versé '+trainingMoney(paid(p)));
  const dialog=document.createElement('dialog');
  dialog.style.cssText='max-width:min(90vw,650px);margin:auto;padding:22px;border:0;border-radius:12px';
  dialog.innerHTML=`<h2>Supprimer ${ids.length} candidature${ids.length>1?"s":""} ?</h2><p>Les versements et reçus associés seront retirés et les places libérées. Une copie privée sera conservée.</p><ul>${names.map(n=>`<li>${esc(n)}</li>`).join('')}</ul><button class="btn outline">Annuler</button> <button class="btn" data-confirm>Confirmer la suppression</button><p role="alert"></p>`;
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.querySelector('[data-confirm]').onclick=async e=>{
   e.target.disabled=true;
   try{await trainingCall('remove_registrations',{ids});dialog.close();await refresh();await render();toast(ids.length===1?'Candidature supprimée.':ids.length+' candidatures supprimées.')}
   catch(err){dialog.querySelector('[role=alert]').textContent=err.message}
  };
  dialog.showModal();
 };
 function filter(){
  const rows=people.filter((p,i)=>{
   const status=full(p)?'full':p.balance?'part':'none';
   const match=(!cert.value||cert.value===p.cid)&&(!session.value||session.value===sessionKey(p))&&(!payment.value||payment.value===status);
   tableRows[i].hidden=!match;
   if(!match){const check=tableRows[i].querySelector('[data-select-registration]');if(check)check.checked=false}
   return match;
  });
  const ids=new Set(rows.map(p=>p.id));
  for(const form of forms)form.closest('article').hidden=!ids.has(form.dataset.registrationId)&&(!!cert.value||!!session.value||!!payment.value);
  panel.querySelector('[data-count]').textContent=rows.length?rows.length+' inscription'+(rows.length>1?'s':'')+' sur '+people.length:'Aucune inscription pour cette sélection.';
  const sum=fn=>trainingMoney(rows.reduce((n,p)=>n+(fn(p)||0),0));
  panel.querySelector('[data-totals]').innerHTML=`<div class="admin-metrics">${[
 ['Total attendu · tarifs connus',sum(p=>p.amount)],['Total encaissé',sum(paid)],['Reste à encaisser · tarifs connus',sum(due)],
 ['Paiements intégraux',rows.filter(full).length],['Paiements partiels',rows.filter(p=>p.balance).length],['Sans versement',rows.filter(p=>!p.number).length]
 ].map(([label,n])=>`<article><strong>${n}</strong>${label}</article>`).join('')}</div>
`;
  updateSelection();
  download.disabled=!rows.length;
  download.onclick=()=>trainingDownload('export','','inscriptions.xlsx',undefined,[...ids]).catch(e=>toast(e.message));
 }
 cert.onchange=()=>{sessions();filter()};
 session.onchange=payment.onchange=filter;
 panel.querySelector('[data-clear]').onclick=()=>{cert.value=payment.value='';cert.onchange()};
 cert.onchange();
 people.forEach((p,i)=>{
  const form=forms.find(f=>f.dataset.registrationId===p.id);
  if(!form)return;
  const follow=form.elements.status;
  const badge=form.closest('article')?.querySelector('.account-heading strong');
  if(full(p)){
   follow.value='confirmee';
   if(badge)badge.textContent='Inscription confirmée';
  }else{
   if(follow.value==='confirmee')follow.value='en_attente';
   follow.querySelector('option[value="confirmee"]')?.remove();
   if(badge)badge.textContent=p.balance?'Paiement partiel':'En attente de paiement';
  }
  const plan=plans.find(x=>x.cid===p.cid&&x.session===p.session)||state.agenda?.[p.cid]?.find(x=>x.session===p.session);
  const logs=history.filter(x=>x.rid===p.id).sort((a,b)=>b.at.localeCompare(a.at));
  const part=document.createElement('section');
  part.innerHTML=`<hr><h3>${full(p)?'Paiement intégral':p.balance?'Paiement partiel':'En attente de paiement'} · ${trainingMoney(p.amount)}</h3>
  <p>${esc(p.dates||p.session)} · ${esc(p.mode)} · Versé ${trainingMoney(paid(p))} · <strong>Reliquat ${trainingMoney(due(p))}</strong></p>
  ${p.entries.map((v,j)=>`<div class="actions"><strong>${esc(v.date)} · ${trainingMoney(v.received??v.amount)}</strong> ${esc(v.method)} · ${esc(v.reference)}
  <button class="btn small outline" data-pdf="${j}">Reçu n° ${j+1}</button>
  ${j!==p.entries.length-1?'':`<button class="btn small outline" data-index="${j}" data-send="${v.balance?'advance':'payment'}">Renvoyer le reçu</button>`}</div>`).join('')}
  <div class="actions">${full(p)?(plan?'<button class="btn small outline" data-send="programme">Renvoyer le programme</button>':''):`<button class="btn small" data-pay>${p.balance?'Enregistrer un nouveau versement':'Enregistrer un paiement'}</button>`}</div>

  <details><summary>Historique des emails (${logs.length})</summary>${logs.map(l=>`<p>${esc(l.at.replace('T',' '))} · ${kinds[l.kind]} · ${l.ok?'Accepté par Resend':'Échec · '+esc(l.result)}</p>`).join('')}</details><hr>`;
  form.before(part);
  const row=panel.querySelector('[data-row="'+i+'"]');
  part.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=()=>trainingDownload('pdf',p.id,p.entries[b.dataset.pdf].number+'.pdf',Number(b.dataset.pdf)).catch(e=>toast(e.message)));

   part.querySelectorAll('[data-send]').forEach(b=>b.onclick=async()=>{
    if(!confirm('Renvoyer à '+p.email+' ?'))return;
    b.disabled=true;
    try{const r=await trainingCall('resend',{id:p.id,kind:b.dataset.send,index:b.dataset.index===undefined?undefined:Number(b.dataset.index)});alert(r.ok?'Email accepté par Resend.':'Échec de l’envoi.');await render()}catch(e){toast(e.message)}finally{b.disabled=false}
   });
  if(full(p)){row.onclick=()=>part.querySelectorAll('[data-pdf]')[p.entries.length-1].click();return;}

  row.onclick=part.querySelector('[data-pay]').onclick=()=>{
   const modal=document.createElement('dialog');
   modal.style.cssText='border:0;border-radius:12px;max-width:min(92vw,540px);max-height:90dvh;padding:24px;color:#102332;margin:auto';
   modal.innerHTML=`<h2>Enregistrer un versement</h2><p>${esc(p.name)} · ${esc(p.email)}</p><p>${esc(p.title)} · ${esc(p.dates||p.session)}</p><form>
   <p>Tarif de la formation · <strong>${trainingMoney(p.amount)}</strong><br>Déjà versé · ${trainingMoney(paid(p))}</p>
   ${p.amount==null?'<label>Tarif total convenu (FCFA)<input type="number" name="total" min="1" required></label>':''}
   <div class="form-grid"><label>Montant reçu (FCFA)<input type="number" min="1" name="amount" required></label>
   <label>Moyen de paiement<select name="method" required><option value="">Choisir</option><option>Wave</option><option>Mobile Money</option><option>Espèces</option><option>Virement</option></select></label>
   <label>Référence unique<input required maxlength="90" name="reference"></label><label>Date de paiement<input type="date" name="date" max="${new Date().toISOString().slice(0,10)}" required></label></div>
   <p style="padding:14px;background:#fff4e5"><strong aria-live="polite" data-balance></strong></p>
   <p><label><input type="checkbox" style="width:auto" required> J’ai vérifié la réception de ce versement.</label></p>
   <p role="alert"></p><div class="actions"><button class="btn">Valider et envoyer le reçu</button><button type="button" class="btn outline">Annuler</button></div></form>`;
   document.body.append(modal);modal.onclose=()=>modal.remove();modal.showModal();
   modal.querySelector('[type=button]').onclick=()=>modal.close();
   const fields=modal.querySelector('form').elements;
   const calculate=()=>{
    const total=p.amount??Number(fields.total.value),limit=total-paid(p),left=limit-Number(fields.amount.value);
    fields.amount.max=limit;
    modal.querySelector('[data-balance]').textContent=!total?'Précisez le tarif total':left<0?'Le versement dépasse le montant dû':('Reliquat après versement · '+trainingMoney(left));
   };
   modal.oninput=calculate;calculate();
   modal.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const v=Object.fromEntries(new FormData(e.target));const btn=modal.querySelector('button');btn.disabled=true;
    try{const r=await trainingCall('pay',{id:p.id,...v,index:p.entries.length,total:p.amount??Number(v.total),amount:Number(v.amount)});modal.close();alert(r.ok?'Versement enregistré. Reliquat · '+trainingMoney(r.balance):'Paiement enregistré. Échec de l’envoi, utilisez Renvoyer le reçu.');await render()}
    catch(err){modal.querySelector('[role=alert]').textContent=err.message}finally{btn.disabled=false}
   };
  };
 });
}
async function trainingSessions(box,d){
 const {people,plans,agenda}=await trainingCall('list');
 const certs=rankedCertificates(d.items,agenda).flatMap(c=>{
  const rows=(agenda[c.id]||[]).map(x=>({...c,session:x.session,agenda:x}));
  if(!rows.length||people.some(p=>p.cid===c.id&&p.session===c.session&&!rows.some(r=>r.session===p.session)))rows.push(c);
  return [...rows,{...c,fresh:true,session:''}];
 });
 box.innerHTML=`<h2>Sessions de formation</h2><label>Certificat et session<select>${certs.map((c,i)=>`<option value="${i}">Certificat ${c.number} · ${esc(c.title)} · ${esc(c.fresh?'+ Nouvelle session':(c.agenda?.archived?'[Archivée] ':'')+(c.agenda?.dates||c.session||'À confirmer'))}</option>`).join('')}</select></label><section class="admin-order"></section>`;
 const select=box.querySelector('select'),area=box.querySelector('section');
 select.onchange=()=>{
  const cert=certs[select.value];if(!cert)return;
  const cid=cert.id,session=cert.session||'À confirmer';
  const plan=cert.fresh?null:plans.find(x=>x.cid===cid&&x.session===session)||cert.agenda;
  const group=people.filter(p=>!cert.fresh&&p.cid===cid&&p.session===session);
  const paid=group.filter(p=>p.number&&!p.balance);
  area.innerHTML=`<h3>${cert.fresh?'Nouvelle session':esc(cert.agenda?.dates||session)}</h3>
  ${cert.agenda?`<button type="button" data-archive class="btn small outline">${cert.agenda.archived?'Restaurer':'Archiver'} la session</button>`:''}
  <details><summary>${group.length} demande(s) · ${paid.length} inscription(s) confirmée(s)</summary>
  <ul>${group.map(p=>`<li>${esc(p.name)} · ${esc(p.mode)} · ${!p.number?'En attente':p.balance?'Avance versée':'Payé'}</li>`).join('')}</ul></details>
  <p>Horaires d’Abidjan. Les participants en ligne reçoivent uniquement le lien de connexion. Rappel de reliquat à J−3 pour les paiements partiels. Rappel automatique dans les 24 heures précédant chaque séance.</p>
  <form><div class="form-grid"><label>Fin des inscriptions incluse<input type="date" name="deadline" required value="${esc(cert.agenda?.deadline||'')}"></label>
  <label>Places disponibles au total<input type="number" name="capacity" min="${Math.max(1,paid.length)}" max="10000" required value="${cert.agenda?.capacity||10}"></label>
  <label>Lieu en présentiel<input name="venue" required maxlength="250" value="${esc(plan?.venue||cert.venue||'Riviera Palmeraie, Ma Brioche d’Or')}"></label>
  <label>Visioconférence<input name="link" type="url" placeholder="https://…" value="${esc(plan?.link||'')}"></label></div>
  <div data-slots></div><button class="btn small outline" type="button">+ Ajouter une séance</button><p role="status"></p><button class="btn">Publier les dates et notifier les participants</button></form>`;
  const form=area.querySelector('form'),status=form.querySelector('[role=status]');
  if(cert.agenda){
   const archive=area.querySelector('[data-archive]');
   archive.onclick=async()=>{
    if(!confirm(archive.textContent+' ? Les dossiers et paiements seront conservés.'))return;
    archive.disabled=true;
    try{await trainingCall('archive',{cid,session,version:cert.agenda.version,archived:!cert.agenda.archived});await render()}
    catch(e){alert(e.message);archive.disabled=false}
   };
   if(cert.agenda.archived){form.remove();return}
  }
  function add(s={}){
   const row=document.createElement('div');row.className='form-grid';row.style.margin='16px 0';
   row.innerHTML=`<label>Date<input required type="date" value="${esc(s.day||'')}"></label><label>Début<input required type="time" value="${esc(s.start||'')}"></label><label>Fin<input required type="time" value="${esc(s.end||'')}"></label><button class="btn small outline" type="button">Retirer</button>`;
   row.querySelector('button').onclick=()=>row.remove();form.querySelector('[data-slots]').append(row);
  }
  (plan?.slots||[{}]).forEach(add);
  form.querySelector('[type=button]:not([data-slots] button)').onclick=()=>add();
  form.onsubmit=async e=>{
   e.preventDefault();
   const slots=[...form.querySelectorAll('[data-slots]>div')].map(row=>{const [day,start,end]=[...row.querySelectorAll('input')].map(x=>x.value);return {day,start,end}});
   if(!slots.length){status.textContent='Ajoutez une séance.';return}
   if(!confirm('Publier le programme et notifier '+paid.length+' participant(s) ?'))return;
   const btn=form.lastElementChild;btn.disabled=select.disabled=true;
   try{
    await trainingCall('publish',{new:!!cert.fresh,cid,session,slots,version:plan?.version||0,...Object.fromEntries(new FormData(form))});
    let failed=0;
    for(const [i,p] of paid.entries()){
     status.textContent='Programme publié · Notification '+(i+1)+' / '+paid.length;
     try{if(!(await trainingCall('dispatch',{id:p.id})).ok)failed++}catch{failed++}
    }
    alert('Programme publié. '+(failed?failed+' envoi(s) à vérifier dans Inscriptions.':'Notifications traitées.'));await render();
   }catch(err){status.textContent=err.message}finally{btn.disabled=select.disabled=false}
  };
 };
 select.onchange();
}
