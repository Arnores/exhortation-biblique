// Page du tableau de bord (servie par le serveur à l'adresse /tableau-de-bord).
// Les chiffres ne s'affichent qu'avec la clé ; la page elle-même ne contient aucune donnée.
export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Tableau de bord · Exhortation Biblique</title>
<style>
:root{--bg:#f6f3ee;--card:#fff;--ink:#2b2118;--mute:#7a6b5c;--acc:#7b3f00;--trial:#c98a2b;--paid:#2f7d4f;--exp:#a33;--line:#e6ddd2}
*{box-sizing:border-box}body{margin:0;font:16px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink)}
main{max-width:860px;margin:auto;padding:16px}
h1{font-size:20px;margin:4px 0 2px;color:var(--acc)}h2{font-size:16px;margin:22px 0 8px}
.sub{color:var(--mute);font-size:13px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.dot{width:9px;height:9px;border-radius:50%;background:var(--paid);display:inline-block;animation:p 2s infinite}
@keyframes p{50%{opacity:.3}}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.n{font-size:30px;font-weight:700;font-variant-numeric:tabular-nums}.l{color:var(--mute);font-size:13px}
.trial .n{color:var(--trial)}.paid .n{color:var(--paid)}.exp .n{color:var(--exp)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:14px}
th,td{padding:7px 8px;white-space:nowrap;text-align:right;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}th:first-child,td:first-child{text-align:left}
th{color:var(--mute);font-weight:600;font-size:12px}tr:last-child td{border-bottom:0}
.bar{display:inline-block;height:8px;border-radius:4px;background:var(--acc);opacity:.75;vertical-align:middle;margin-right:6px}
.tag{font-size:12px;padding:2px 8px;border-radius:10px;color:#fff}.t-trial{background:var(--trial)}.t-paid{background:var(--paid)}.t-expired{background:var(--exp)}
button,input{font:inherit;padding:9px 12px;border-radius:9px;border:1px solid var(--line)}button{background:var(--acc);color:#fff;border:0;cursor:pointer}
#login{display:none;margin-top:30px}#login input{width:100%;max-width:340px;margin:8px 0}
.err{color:var(--exp);font-size:14px}.note{color:var(--mute);font-size:12px;margin-top:18px}
</style></head><body><main>
<h1>Exhortation Biblique · Utilisateurs</h1>
<div class="sub"><span class="dot"></span><span id="when">Chargement…</span><button id="refresh" style="padding:4px 10px;font-size:13px">Actualiser</button></div>
<div id="login"><p>Entrez la clé du tableau de bord :</p><input id="key" type="password" autocomplete="current-password"><br><button id="go">Ouvrir</button> <span class="err" id="err"></span></div>
<div id="out"></div>
<h2>Changement de téléphone</h2>
<p class="l">Un compte payé fonctionne sur 2 téléphones au plus. Un téléphone inutilisé pendant 30 jours libère sa place tout seul. Si un abonné a perdu ou changé de téléphone, saisissez son numéro ou son e-mail pour libérer ses téléphones tout de suite.</p>
<input id="freeC" placeholder="Numéro ou e-mail de l'abonné" style="width:100%;max-width:340px"> <button id="freeB">Libérer</button> <span class="l" id="freeM"></span>
<p class="note">Mise à jour automatique toutes les 2 minutes. « Actifs » : personnes qui ont ouvert l'app ou préparé un message. « Messages préparés » : demandes envoyées à l'IA depuis l'app. Les numéros sont masqués.</p>
</main><script>
const $=id=>document.getElementById(id);
let key=localStorage.getItem("ebc-admin")||"";
const m=location.hash.match(/cle=([^&]+)/);
if(m){key=decodeURIComponent(m[1]);localStorage.setItem("ebc-admin",key);history.replaceState(null,"",location.pathname)}
const fmtDay=d=>new Date(d+"T12:00:00Z").toLocaleDateString("fr-FR",{weekday:"short",day:"numeric"});
const lab={trial:"Essai",paid:"Abonné",expired:"Expiré"};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function card(n,l,cls=""){return '<div class="card '+cls+'"><div class="n">'+n+'</div><div class="l">'+l+'</div></div>'}
async function load(){
  if(!key){$("login").style.display="block";$("when").textContent="Clé requise";return}
  let r;
  try{r=await fetch(location.pathname,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cle:key})})}
  catch(e){$("when").textContent="Pas de connexion, nouvel essai bientôt";return}
  if(r.status===403){localStorage.removeItem("ebc-admin");key="";$("out").innerHTML="";$("login").style.display="block";$("err").textContent="Clé incorrecte";$("when").textContent="Clé requise";return}
  if(!r.ok){$("when").textContent="Erreur du serveur ("+r.status+")";return}
  const d=await r.json();$("login").style.display="none";
  const t=d.days[d.days.length-1],c=d.count;
  const max=Math.max(1,...d.days.map(x=>Math.max(x.active,x.prompts)));
  $("out").innerHTML=
   '<div class="grid">'+card(c.total,"Inscrits au total")+card(c.trial,"Essais gratuits en cours","trial")+card(c.paid,"Abonnés payants","paid")+card(c.expired,"Essai terminé sans abonnement","exp")+'</div>'+
   '<h2>Aujourd’hui</h2><div class="grid">'+card(d.activeLastHour,"Actifs dans la dernière heure")+card(t.active,"Actifs aujourd’hui")+card(t.prompts,"Messages préparés")+card(d.signupsToday,"Nouvelles inscriptions")+(t.images?card(t.images,"Illustrations"):"")+'</div>'+
   '<h2>Inscriptions</h2><div class="grid">'+card(d.signups7,"7 derniers jours")+card(d.signups30,"30 derniers jours")+'</div>'+
   '<h2>14 derniers jours</h2><table><tr><th>Jour</th><th>Inscrits</th><th>Actifs</th><th>Messages</th><th>Images</th></tr>'+
   d.days.slice().reverse().map(x=>'<tr><td>'+fmtDay(x.day)+'</td><td>'+x.signups+'</td><td><span class="bar" style="width:'+Math.round(36*x.active/max)+'px"></span>'+x.active+'</td><td>'+x.prompts+'</td><td>'+x.images+'</td></tr>').join("")+'</table>'+
   '<h2>Dernières inscriptions</h2><table><tr><th>Contact</th><th>Date</th><th>État</th></tr>'+
   (d.latest.length?d.latest.map(u=>'<tr><td>'+esc(u.who)+'</td><td>'+new Date(u.created).toLocaleString("fr-FR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+'</td><td><span class="tag t-'+u.state+'">'+lab[u.state]+'</span></td></tr>').join(""):'<tr><td colspan="3">Aucune inscription pour l’instant</td></tr>')+'</table>';
  $("when").textContent="En direct · mis à jour à "+new Date(d.now).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"});
}
$("go").onclick=()=>{key=$("key").value.trim();if(key){localStorage.setItem("ebc-admin",key);$("err").textContent="";load()}};
$("key").onkeydown=e=>{if(e.key==="Enter")$("go").click()};
$("refresh").onclick=load;
$("freeB").onclick=async()=>{const c=$("freeC").value.trim();if(!c||!key)return;$("freeM").textContent="…";
  try{const r=await fetch(location.pathname,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cle:key,action:"liberer",contact:c})});const d=await r.json();
  $("freeM").textContent=d.ok?"Fait : "+d.freed+" téléphone(s) libéré(s) pour "+d.contact+".":d.error==="inconnu"?"Aucun compte avec ce numéro ou cet e-mail.":"Erreur."}catch(e){$("freeM").textContent="Pas de connexion."}};
setInterval(()=>{if(document.visibilityState==="visible")load()},120000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")load()});
load();
</script></body></html>`;
