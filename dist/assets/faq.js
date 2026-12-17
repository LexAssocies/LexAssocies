const faqLinks={apropos:'Découvrir LEX ASSOCIÉS',formateurs:'Nos formateurs',formations:'Nos formations',certificats:'Nos certificats',bibliotheque:'Ouvrir la bibliothèque',contact:'Contacter l’équipe'};
const faqDefaults=[
 ['Découvrir LEX ASSOCIÉS','scale',[
 ['Qu’est-ce que LEX ASSOCIÉS ?','Fondé par des praticiens, LEX ASSOCIÉS est un institut de formation à la pratique juridique. Depuis 2021, il accompagne les étudiants et les professionnels en Côte d’Ivoire et dans l’espace OHADA.','apropos'],
 ['À qui s’adressent les formations ?','Les étudiants en droit peuvent préparer leur premier stage. Les professionnels peuvent approfondir une technique juridique et les entreprises et cabinets peuvent former leurs équipes.','formations'],
 ['Qui sont les formateurs ?','Des avocats, magistrats, commissaires de justice, notaires et juristes d’entreprise en exercice partagent leur expérience. La fiche du certificat précise les intervenants lorsqu’ils sont annoncés.','formateurs'],
 ['Pourquoi choisir LEX ASSOCIÉS ?','Vous travaillez sur des situations inspirées de dossiers réels. Pour recouvrer une créance, par exemple, vous apprenez à examiner les pièces, à choisir une procédure et à rédiger les actes nécessaires.','apropos']]],
 ['Formations et certificats','cap',[
 ['Quels sont les certificats proposés ?','Le catalogue couvre notamment le droit social, la rédaction d’actes, la création de sociétés et le recouvrement de créances. Ouvrez une fiche pour consulter ses objectifs et sa prochaine session.','certificats'],
 ['Puis-je suivre une formation en ligne ?','Oui. Vérifiez le format sur la fiche du certificat et précisez à l’équipe que vous souhaitez participer à distance lorsqu’elle vous contacte.','certificats'],
 ['Où se déroulent les formations en présentiel ?','Les sessions en présentiel se déroulent à Abidjan. Contactez l’équipe pour connaître l’adresse exacte de votre session.','contact'],
 ['Quelle est la durée des formations ?','Pour connaître le nombre d’heures et les horaires, indiquez à l’équipe le certificat et la session qui vous intéressent.','contact'],
 ['Un certificat est-il délivré en fin de formation ?','Oui, les parcours du catalogue « Nos certificats » prévoient la remise d’un certificat en fin de formation. L’équipe peut vous préciser les conditions de délivrance avant votre inscription.','certificats'],
 ['Quels supports pédagogiques sont fournis ?','Selon le thème, vous recevez les textes de loi applicables et des modèles d’actes à réutiliser, par exemple des contrats, requêtes, assignations ou mandats.','bibliotheque']]],
 ['Inscriptions et tarifs','file',[
 ['Comment m’inscrire à un certificat ?','Dans « Nos certificats », ouvrez la fiche choisie et cliquez sur « S’inscrire ». Remplissez les champs obligatoires et envoyez le formulaire. La date à sélectionner est celle à laquelle vous prévoyez de vous inscrire. L’équipe vous recontactera pour finaliser votre inscription.','certificats'],
 ['Dois-je créer un compte pour m’inscrire ?','Non. Vous pouvez envoyer votre demande directement depuis la fiche du certificat, sans créer de compte.','certificats'],
 ['Comment savoir si ma demande a été enregistrée ?','Le message « Demande transmise » apparaît à l’écran. Un e-mail récapitulatif est envoyé à l’adresse indiquée. Si vous ne le trouvez pas, vérifiez vos courriers indésirables puis contactez-nous. L’équipe vous contactera pour confirmer votre participation.','contact'],
 ['Quels sont les tarifs et les modalités de paiement ?','Consultez la rubrique « Tarifs » de la fiche lorsqu’elle est renseignée. Pour confirmer le montant et les moyens de paiement acceptés, contactez l’équipe en précisant le certificat choisi.','contact'],
 ['Puis-je m’inscrire à plusieurs certificats ?','Envoyez une demande pour chaque certificat souhaité. Avant de finaliser vos inscriptions, vérifiez avec l’équipe que les horaires sont compatibles.','certificats']]],
 ['Stages et insertion professionnelle','case',[
 ['LEX ASSOCIÉS garantit-il un stage ?','Oui. Un stage est garanti aux auditeurs ayant suivi les 7 modules.','apropos'],
 ['Quelles sont les conditions pour bénéficier du stage ?','Vous devez avoir suivi les 7 modules. Contactez l’équipe pour identifier les modules concernés et connaître les démarches de mise en stage.','contact'],
 ['Puis-je suivre les formations sans expérience professionnelle ?','Les formations s’adressent aussi aux étudiants qui préparent leur premier stage. Indiquez votre niveau d’études à l’équipe pour choisir un parcours adapté.','formations']]],
 ['Bibliothèque juridique','book',[
 ['Comment consulter les ouvrages ?','Ouvrez la bibliothèque, choisissez une catégorie et cliquez sur « Consulter » sous la couverture de l’ouvrage.','bibliotheque'],
 ['Puis-je télécharger les documents ?','Oui. Cliquez sur « Télécharger » sur la fiche de l’ouvrage pour enregistrer le PDF sur votre téléphone ou votre ordinateur.','bibliotheque'],
 ['Comment rechercher un texte juridique ?','Saisissez un titre, une année ou un mot-clé comme « travail ». La recherche parcourt les quatre catégories, même sans accents. Cliquez sur « Effacer » pour revenir à la catégorie de départ.','bibliotheque']]],
 ['Entreprises et cabinets','users',[
 ['Peut-on inscrire plusieurs collaborateurs ?','Pour une demande de groupe, indiquez le nombre de participants, leurs fonctions et les thèmes souhaités. L’équipe vous recontactera pour étudier les modalités.','contact'],
 ['Proposez-vous des formations sur mesure ?','Vous pouvez soumettre un besoin spécifique au cabinet. Décrivez les situations que votre équipe rencontre et les compétences à développer pour permettre au cabinet d’étudier votre demande.','contact'],
 ['Comment demander un devis ?','Dans le formulaire de contact, précisez le nom de votre organisation, le thème, l’effectif, la période souhaitée et le format envisagé, en ligne ou en présentiel.','contact']]]
];
function faqGroups(){
 const saved=configFor('pages').faqGroups;
 return faqDefaults.map(([title,symbol,rows],i)=>[title,symbol,saved?.[i]??rows]);
}
function faqPage(){
 const site=siteInfo(),wa=(site.second||site.whatsapp||'').replace(/\D/g,'');
 main.innerHTML=banner('Questions fréquentes')+`<section class="wrap section help-page">
 <div class="library-search" role="search"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" aria-label="Rechercher dans les questions et réponses" placeholder="Rechercher une question"><button hidden>Effacer</button></div>
 <div class="library-count" role="status"></div>
 <div class="help-groups">${faqGroups().filter(g=>g[2].length).map(([title,symbol,rows])=>`<section><h2>${icon(symbol)}${esc(title)}</h2>
 ${rows.map(([q,a,k])=>`<details><summary>${esc(q)}</summary><p>${esc(a)}</p>${Object.hasOwn(faqLinks,k)?`<a href="#/${k}">${faqLinks[k]} →</a>`:''}</details>`).join('')}</section>`).join('')}</div>
 <aside><h2>Vous n’avez pas trouvé la réponse à votre question ?</h2><div class="actions">${wa?`<a class="btn outline" href="https://wa.me/${wa.length===10?'225'+wa:wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>`:''}${button('Nous contacter','#/contact')}</div></aside></section>`;
 const field=$('.help-page input'),clear=$('.help-page button'),status=$('.help-page [role=status]');
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const groups=$$('.help-groups section').map(el=>({el,entries:$$('details',el).map(d=>[d,norm($('h2',el).textContent+' '+$('summary',d).textContent+' '+$('p',d).textContent)])}));
 field.oninput=()=>{
  const query=norm(field.value),words=query.split(' ');let count=0;
  clear.hidden=!field.value;
  for(const {el,entries} of groups){
   const before=count;
   for(const [d,text] of entries){d.hidden=!words.every(w=>text.includes(w));if(!d.hidden)count++}
   el.hidden=count===before;
  }
  status.textContent=!query?'':count?count+' résultat'+(count>1?'s':''):'Aucun résultat. Essayez un autre mot ou contactez-nous.';
 };
 clear.onclick=()=>{field.value='';field.oninput();field.focus()};
}
function faqEditor(box){
 studioForm(box,'Questions fréquentes',faqGroups().map(([title,,rows],i)=>`<fieldset class="help-edit"><legend>${esc(title)}</legend><div>${rows.map(faqFields).join('')}</div><button type="button" class="btn outline small" data-add="${i}">Ajouter une question</button></fieldset>`).join(''),async()=>{
 const faqGroups=$$('.help-edit',box).map(group=>$$('.help-row',group).map(row=>['input','textarea','select'].map(tag=>$(tag,row).value.trim())));
 if(!faqGroups.flat().length||faqGroups.flat().some(([q,a])=>!q||!a))throw Error('Renseignez les questions et les réponses.');
 await saveConfig('pages',{...configFor('pages'),faqGroups});
 },form=>{
 form.addEventListener('click',e=>{
 const b=e.target;
 if(b.hasAttribute('data-add')){
 const host=b.previousElementSibling;
 host.insertAdjacentHTML('beforeend',faqFields([]));$('input',host.lastElementChild).focus();
 }
 if(b.hasAttribute('data-drop')&&confirm('Retirer cette question ? La suppression prendra effet après enregistrement.'))b.closest('.help-row').remove();
 });
 });
}
function faqFields([q='',a='',k='']){
 return `<div class="help-row"><label>Question<input required maxlength="240" value="${esc(q)}"></label>
 <label>Réponse<textarea required rows="4" maxlength="3000">${esc(a)}</textarea></label>
 <label>Lien associé<select><option value="">Aucun</option>${Object.entries(faqLinks).map(([key,label])=>`<option value="${key}" ${key===k?'selected':''}>${label}</option>`).join('')}</select></label>
 <button type="button" class="text-link" data-drop>Retirer cette question</button></div>`;
}
