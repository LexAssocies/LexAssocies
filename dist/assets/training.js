const trainingCall=(action,fields={})=>api('admin/training',{action,...fields});
const trainingMoney=n=>n==null?'À préciser':n.toLocaleString('fr-FR')+' FCFA';
async function trainingDownload(action,id,name){
 const {file}=await trainingCall(action,{id});
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(file),x=>x.charCodeAt(0))]));
 link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
async function trainingBilling(box,d){
 const {people,history,plans}=await trainingCall('list');
 const total=paid=>people.filter(p=>!!p.number===paid).reduce((n,p)=>n+(p.amount||0),0);
 const panel=document.createElement('section');
 panel.className='admin-order';
 panel.innerHTML=`<h2>Suivi des paiements</h2><div class="admin-metrics"><article><strong>${trainingMoney(total(true))}</strong>Encaissés</article><article><strong>${trainingMoney(total(false))}</strong>En attente · tarifs connus</article><article><strong>${people.filter(p=>!p.number).length}</strong>Demandes sans paiement validé</article></div>
 <div class="actions"><button class="btn outline small">Exporter les inscriptions Excel</button></div>
 <p>Le suivi de la demande est indépendant du paiement. Vérifiez l’encaissement avant de valider.</p>
 <div style="overflow:auto"><table style="width:100%;text-align:left" cellpadding="8"><thead><tr><th>Candidat</th><th>Certificat</th><th>Montant</th><th>Paiement</th></tr></thead><tbody>${people.map((p,i)=>`<tr><td>${esc(p.name)}</td><td>${esc(p.title)} · ${esc(p.session)}</td><td>${trainingMoney(p.amount)}</td><td><button class="btn small ${p.number?'outline':''}" data-row="${i}">${p.number?'Payé · Reçu':'Valider le paiement'}</button></td></tr>`).join('')}</tbody></table></div>`;
 box.prepend(panel);
 panel.querySelector('button').onclick=()=>trainingDownload('export','','inscriptions.xlsx').catch(e=>toast(e.message));
 const kinds={initial:'Demande et invitation au paiement',payment:'Confirmation de paiement',programme:'Programme',reminder:'Rappel'};
 const forms=[...box.querySelectorAll('[data-registration-id]')];
 people.forEach((p,i)=>{
  const form=forms.find(f=>f.dataset.registrationId===p.id);
  if(!form)return;
  const plan=plans.find(x=>x.cid===p.cid&&x.session===p.session);
  const logs=history.filter(x=>x.rid===p.id).sort((a,b)=>b.at.localeCompare(a.at));
  const part=document.createElement('section');
  part.innerHTML=`<hr><h3>${p.number?'Paiement validé':'Paiement en attente'} · ${trainingMoney(p.amount)}</h3>
  <p>${esc(p.session)} · ${esc(p.mode)}</p><div class="actions">${p.number?`<button class="btn small" data-pdf>Télécharger le reçu</button><button class="btn small outline" data-send="payment">Renvoyer la confirmation</button>${plan?'<button class="btn small outline" data-send="programme">Renvoyer le programme</button>':''}`:'<button class="btn small" data-pay>Valider le paiement</button>'}</div>
  ${p.number?`<p>${esc(p.date)} · ${esc(p.method)} · ${esc(p.reference)}</p>`:''}
  <details><summary>Historique des emails (${logs.length})</summary>${logs.map(l=>`<p>${esc(l.at.replace('T',' '))} · ${kinds[l.kind]} · ${l.ok?'Accepté par Resend':'Échec · '+esc(l.result)}</p>`).join('')}</details><hr>`;
  form.before(part);
  const row=panel.querySelector('[data-row="'+i+'"]');
  if(p.number){
   row.onclick=part.querySelector('[data-pdf]').onclick=()=>trainingDownload('pdf',p.id,p.number+'.pdf').catch(e=>toast(e.message));
   part.querySelectorAll('[data-send]').forEach(b=>b.onclick=async()=>{
    if(!confirm('Renvoyer à '+p.email+' ?'))return;
    b.disabled=true;
    try{const r=await trainingCall('resend',{id:p.id,kind:b.dataset.send});alert(r.ok?'Email accepté par Resend.':'Échec de l’envoi.');await render()}catch(e){toast(e.message)}finally{b.disabled=false}
   });
   return;
  }
  row.onclick=part.querySelector('[data-pay]').onclick=()=>{
   const modal=document.createElement('dialog');
   modal.style.cssText='border:0;border-radius:12px;max-width:min(92vw,540px);max-height:90dvh;padding:24px;color:#102332;margin:auto';
   modal.innerHTML=`<h2>Valider le paiement</h2><p>${esc(p.name)} · ${esc(p.email)}</p><p>${esc(p.title)} · ${esc(p.session)}</p><form>
   <div class="form-grid"><label>Montant reçu (FCFA)<input type="number" min="1" name="amount" value="${Number(p.amount)||''}" required></label>
   <label>Moyen de paiement<select name="method" required><option value="">Choisir</option><option>Wave</option><option>Mobile Money</option><option>Espèces</option><option>Virement</option></select></label>
   <label>Référence unique<input required maxlength="90" name="reference"></label><label>Date de paiement<input type="date" name="date" max="${new Date().toISOString().slice(0,10)}" required></label></div>
   <p><label><input type="checkbox" style="width:auto" required> J’ai vérifié la réception du montant intégral.</label></p>
   <p role="alert"></p><div class="actions"><button class="btn">Valider et envoyer le reçu</button><button type="button" class="btn outline">Annuler</button></div></form>`;
   document.body.append(modal);modal.onclose=()=>modal.remove();modal.showModal();
   modal.querySelector('[type=button]').onclick=()=>modal.close();
   modal.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const v=Object.fromEntries(new FormData(e.target));const btn=modal.querySelector('button');btn.disabled=true;
    try{const r=await trainingCall('pay',{id:p.id,...v,amount:Number(v.amount)});modal.close();alert(r.ok?'Paiement validé et reçu transmis à Resend.':'Paiement enregistré. Échec de l’envoi, utilisez Renvoyer la confirmation.');await render()}
    catch(err){modal.querySelector('[role=alert]').textContent=err.message}finally{btn.disabled=false}
   };
  };
 });
}
async function trainingSessions(box,d){
 const {people,plans}=await trainingCall('list');
 const certs=d.items.filter(c=>c.kind==='certificate'&&c.status==='published');
 box.innerHTML=`<h2>Sessions de formation</h2><label>Certificat et session<select>${certs.map((c,i)=>`<option value="${i}">${esc(c.title)} · ${esc(c.session||'À confirmer')}</option>`).join('')}</select></label><section class="admin-order"></section>`;
 const select=box.querySelector('select'),area=box.querySelector('section');
 select.onchange=()=>{
  const cert=certs[select.value];if(!cert)return;
  const cid=cert.id,session=cert.session||'À confirmer';
  const plan=plans.find(x=>x.cid===cid&&x.session===session);
  const paid=people.filter(p=>p.number&&p.cid===cid&&p.session===session);
  area.innerHTML=`<h3>${esc(session)} · ${paid.length} participant(s) ayant payé</h3><p>Horaires d’Abidjan. Les participants en ligne reçoivent uniquement le lien de connexion. Rappel automatique dans les 24 heures précédant chaque séance.</p>
  <form><div class="form-grid"><label>Lieu en présentiel<input name="venue" required maxlength="250" value="${esc(plan?.venue||cert.venue||'Riviera Palmeraie, Ma Brioche d’Or')}"></label>
  <label>Visioconférence<input name="link" type="url" placeholder="https://…" value="${esc(plan?.link||'')}"></label></div>
  <div data-slots></div><button class="btn small outline" type="button">+ Ajouter une séance</button><p role="status"></p><button class="btn">Publier les dates et notifier les participants</button></form>`;
  const form=area.querySelector('form'),status=form.querySelector('[role=status]');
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
    await trainingCall('publish',{cid,session,slots,version:plan?.version||0,...Object.fromEntries(new FormData(form))});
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
