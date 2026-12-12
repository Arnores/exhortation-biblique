// Test du serveur sans Cloudflare : node test/test.mjs
import worker, {normContact, mask, stats} from "../src/index.js";
import assert from "node:assert/strict";
const store=new Map(),meta=new Map();
const env={USERS:{get:async k=>store.get(k)??null,put:async(k,v,o)=>{store.set(k,v);if(o&&o.metadata)meta.set(k,o.metadata);else meta.delete(k)},
  list:async({prefix,cursor})=>{const all=[...store.keys()].filter(k=>k.startsWith(prefix)).sort();const i=+(cursor||0);const keys=all.slice(i,i+2).map(name=>({name,metadata:meta.get(name)}));return {keys,list_complete:i+2>=all.length,cursor:String(i+2)}}},TOKEN_SECRET:"test-secret",CHARIOW_API_KEY:"ck",ALLOWED_ORIGINS:"https://arnores.github.io",TRIAL_DAYS:"30"};
const lic={"GOOD-1":{status:"pending_activation",is_active:false,is_expired:false,expires_at:null},"USED-2":{status:"pending_activation"},"REV-3":{status:"revoked"}};
const calls=[];
globalThis.fetch=async(url,o={})=>{calls.push([o.method,url]);const m=url.match(/licenses\/([^/]+)(\/activate)?$/);const k=decodeURIComponent(m[1]);const L=lic[k];
  const J=(s,b)=>new Response(JSON.stringify(b),{status:s});
  if(!L)return J(404,{message:"not found"});
  if(m[2]){if(k==="USED-2")return J(400,{message:"Activation limit reached"});L.status="active";L.is_active=true;L.expires_at=new Date(Date.now()+30*864e5).toISOString();return J(200,{message:"License activated successfully",data:L})}
  return J(200,{data:L})};
const O="https://arnores.github.io";
const call=async(path,body,token,origin=O)=>{const r=await worker.fetch(new Request("https://x.workers.dev"+path,{method:"POST",headers:{origin,"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body&&!("device" in body)?{...body,device:"devT"}:body)}),env);return [r.status,await r.json()]};
const form={fmt:"exh",dur:30,pub:"Adultes",mod:"1 – Classique",ver:"Darby",theme:"",texts:"",insp:"La foi qui tient bon dans l'épreuve",oral:false};

assert.equal(normContact("01 96 02 25 42"),"2290196022542");
assert.equal(normContact("+229 96022542"),"22996022542");
assert.equal(normContact("A@B.com"),"a@b.com");
assert.equal(normContact("12"),null);

let [s,b]=await call("/start",{contact:"x"});assert.equal(s,400);
[s,b]=await call("/start",{contact:"0196022542",device:"dev1"},null,"https://evil.com");assert.equal(s,403);
[s,b]=await call("/start",{contact:"0196022542",device:"dev1"});assert.equal(s,200);assert.equal(b.state,"trial");assert.equal(b.daysLeft,30);
const tok=b.token;
[s,b]=await call("/prompt",form,tok);assert.equal(s,200);assert.match(b.prompt,/INSPIRATION/);
[s,b]=await call("/prompt",{...form,mod:"inconnu"},tok);assert.equal(s,400);
[s,b]=await call("/prompt",form,tok+"x");assert.equal(s,401);
// même téléphone, autre contact : pas de deuxième essai
[s,b]=await call("/start",{contact:"autre@mail.com",device:"dev1"});assert.equal(b.state,"expired");
const tok2=b.token;
[s,b]=await call("/prompt",form,tok2);assert.equal(s,402);
// reconnexion : l'essai continue, il ne recommence pas
const u=JSON.parse(store.get("u:2290196022542"));u.trialStart-=31*864e5;store.set("u:2290196022542",JSON.stringify(u));
[s,b]=await call("/start",{contact:"+229 01 96 02 25 42",device:"dev9"});assert.equal(b.state,"expired");
[s,b]=await call("/prompt",form,tok);assert.equal(s,402);assert.equal(b.error,"payment_required");
// codes
[s,b]=await call("/activate",{code:"FAUX"},tok);assert.equal(b.error,"code_invalid");
[s,b]=await call("/activate",{code:"REV-3"},tok);assert.equal(b.error,"code_revoked");
[s,b]=await call("/activate",{code:"USED-2"},tok);assert.equal(b.error,"code_used");
[s,b]=await call("/activate",{code:"GOOD-1"},tok);assert.equal(s,200);assert.equal(b.state,"paid");
// licence sans date d'expiration : durée déduite du nom du produit
lic["YEAR-4"]={status:"active",is_active:true,activated_at:new Date().toISOString(),expires_at:null,product:{id:"p2",name:"Exhortation Biblique - 1 an"}};
const store2=JSON.parse(store.get("u:2290196022542"));
{const [s4,b4]=await call("/activate",{code:"YEAR-4"},tok);assert.equal(s4,200);const days=(Date.parse(b4.until)-Date.now())/864e5;assert.ok(days>365&&days<367,String(days))}
lic["MONTH-5"]={status:"active",is_active:true,activated_at:new Date().toISOString(),expires_at:null,product:{id:"p1",name:"Exhortation Biblique - 1 mois"}};
{const [s5,b5]=await call("/activate",{code:"MONTH-5"},tok);const days=(Date.parse(b5.until)-Date.now())/864e5;assert.ok(days>30&&days<32,String(days))}
store.set("u:2290196022542",JSON.stringify(store2));
[s,b]=await call("/prompt",form,tok);assert.equal(s,200);
[s,b]=await call("/activate",{code:"GOOD-1"},tok2);assert.equal(b.error,"code_used");
// révocation détectée au contrôle quotidien
lic["GOOD-1"].status="revoked";const v=JSON.parse(store.get("u:2290196022542"));v.checkedAt-=2*864e5;store.set("u:2290196022542",JSON.stringify(v));
[s,b]=await call("/status",{},tok);assert.equal(b.state,"expired");
// prompt pour enfants : plan accroche / récit / leçons + illustrations
{const t=(await call("/start",{contact:"kid@mail.com",device:"devK"}))[1].token;
 const [sk,bk]=await call("/prompt",{...form,pub:"Enfants (4-11 ans)"},t);assert.equal(sk,200);assert.match(bk.prompt,/## Accroche/);assert.match(bk.prompt,/\[Illustration :/);
 const [sa,ba]=await call("/prompt",form,t);assert.doesNotMatch(ba.prompt,/Illustration :/);
 // illustrations
 let r=await call("/image",{desc:"Noah and the ark"},t);assert.equal(r[0],503);
 const seen=[];env.AI={run:async(m,i)=>{seen.push(i.prompt);return {image:"QUJD"}}};env.IMAGES_PER_DAY="2";
 r=await call("/image",{desc:"Noah and the ark"},t);assert.equal(r[0],200);assert.equal(r[1].image,"data:image/jpeg;base64,QUJD");assert.match(seen[0],/Noah and the ark$/);
 r=await call("/image",{desc:"x"},t);assert.equal(r[0],400);
 r=await call("/image",{desc:"David and Goliath"},t);assert.equal(r[0],200);
 r=await call("/image",{desc:"Zacchaeus in the tree"},t);assert.equal(r[0],429);assert.equal(r[1].error,"image_limit");
 r=await call("/image",{desc:"Noah"},tok2);assert.equal(r[0],402);
 // scène déjà dessinée : resservie depuis le cache, même quota atteint, sans appeler le modèle
 seen.length=0;r=await call("/image",{desc:"Noah  and the ark"},t);assert.equal(r[0],200);assert.equal(r[1].cached,true);assert.equal(seen.length,0);
 env.IMAGES_PER_DAY="100";
 // échec passager : nouvel essai automatique
 let n=0;env.AI={run:async(m,i)=>{if(++n===1)throw new Error("3040: capacity temporarily exceeded");return {image:"RUZH"}}};
 r=await call("/image",{desc:"Jonah and the big fish"},t);assert.equal(r[0],200);assert.equal(r[1].image,"data:image/jpeg;base64,RUZH");assert.equal(n,2);
 // FLUX en panne : modèle de secours (octets PNG)
 const models=[];const png=new Uint8Array(200);png[0]=0x89;png[1]=0x50;
 env.AI={run:async(m,i)=>{models.push(m);if(m.includes("flux"))throw new Error("5000: internal error");return new ReadableStream({start(c){c.enqueue(png);c.close()}})}};
 r=await call("/image",{desc:"Daniel in the lions den"},t);assert.equal(r[0],200);assert.match(r[1].image,/^data:image\/png;base64,/);assert.equal(models.length,3);
 // quota gratuit épuisé : pas d'insistance, erreur dédiée
 models.length=0;env.AI={run:async(m,i)=>{models.push(m);throw new Error("4006: you have used up your daily free allocation of 10,000 neurons")}};
 r=await call("/image",{desc:"Moses parting the sea"},t);assert.equal(r[0],503);assert.equal(r[1].error,"image_quota");assert.equal(models.length,1);
 // tout échoue : image_unavailable avec le détail du premier échec
 env.AI={run:async()=>{throw new Error("5000: internal error")}};
 r=await call("/image",{desc:"Esther before the king"},t);assert.equal(r[0],503);assert.equal(r[1].error,"image_unavailable");assert.match(r[1].detail,/internal error/);
 delete env.AI;
 const [sf,bf]=await call("/prompt",{...form,pub:"Culte en famille"},t);assert.equal(sf,200);assert.match(bf.prompt,/valeurs familiales africaines/);}
// tableau de bord
{const page=await worker.fetch(new Request("https://x.workers.dev/tableau-de-bord"),env);assert.equal(page.status,200);assert.match(await page.text(),/Inscrits au total/);
 const dash=async cle=>{const r=await worker.fetch(new Request("https://x.workers.dev/tableau-de-bord",{method:"POST",headers:{origin:"https://x.workers.dev"},body:JSON.stringify({cle})}),env);return [r.status,await r.json()]};
 let [sd,bd]=await dash("cle-de-test");assert.equal(sd,403,"sans empreinte, fermé");[sd,bd]=await dash("mauvaise");assert.equal(sd,403);
 // compte créé avant le tableau de bord (sans résumé) et compte de vérification du déploiement
 store.set("u:22990000001",JSON.stringify({created:new Date().toISOString(),trialStart:Date.now()-40*864e5,paidUntil:null}));meta.delete("u:22990000001");
 await call("/start",{contact:"verification@exhortation.test"});
 const {createHash}=await import("node:crypto");const cle="cle-de-test";env.ADMIN_KEY_HASH=createHash("sha256").update(cle).digest("hex");
 [sd,bd]=await dash(cle);assert.equal(sd,200,JSON.stringify(bd));
 const users=[...store.keys()].filter(k=>k.startsWith("u:")&&!k.includes("verification")).length;
 assert.equal(bd.count.total,users);assert.equal(bd.count.trial+bd.count.paid+bd.count.expired,users);
 assert.ok(meta.get("u:22990000001"),"résumé ajouté");
 const t=bd.days[13];assert.ok(t.prompts>=5,String(t.prompts));assert.equal(t.images,5);assert.ok(t.active>=2);assert.ok(bd.activeLastHour>=2);
 assert.equal(bd.signupsToday,users);assert.equal(bd.latest.length,Math.min(10,users));
 assert.ok(!JSON.stringify(bd).includes("0196022542"),"pas de numéro en clair");
 // une simple visite ne réécrit pas la fiche du jour plus d'une fois par demi-heure
 const k="s:"+new Date().toISOString().slice(0,10),before=store.get(k);await call("/status",{},tok);assert.equal(store.get(k),before);
 // un échec d'écriture des statistiques ne bloque pas la demande
 const put=env.USERS.put;env.USERS.put=async(k,...r)=>{if(k.startsWith("s:"))throw new Error("quota");return put(k,...r)};
 const [sp]=await call("/prompt",form,(await call("/start",{contact:"kid@mail.com"}))[1].token);assert.equal(sp,200);env.USERS.put=put;
 assert.equal(mask("2290196022542"),"+229 •• •• 42");assert.equal(mask("jean@gmail.com"),"je•••@gmail.com");}
// téléphones d'un compte payé : 2 au plus, libérables depuis le tableau de bord
{lic["DEV-6"]={status:"active",is_active:true,activated_at:new Date().toISOString(),expires_at:new Date(Date.now()+30*864e5).toISOString()};
 const t=(await call("/start",{contact:"abonne@mail.com",device:"p1"}))[1].token;
 assert.equal((await call("/activate",{code:"DEV-6"},t))[0],200);
 assert.equal((await call("/prompt",{...form,device:"p1"},t))[0],200);
 assert.equal((await call("/prompt",{...form,device:"p2"},t))[0],200);
 assert.equal((await call("/prompt",{...form,device:"p1"},t))[0],200);
 let [s3,b3]=await call("/prompt",{...form,device:"p3"},t);assert.equal(s3,403);assert.equal(b3.error,"devices");assert.equal(b3.max,2);
 assert.equal((await call("/image",{desc:"Noah and the ark",device:"p3"},t))[1].error,"devices");
 [s3,b3]=await call("/prompt",{...form,device:""},t);assert.equal(s3,200);
 // un téléphone inutilisé depuis 30 jours libère sa place
 const a=JSON.parse(store.get("u:abonne@mail.com"));a.devs.p2-=31*864e5;store.set("u:abonne@mail.com",JSON.stringify(a));
 assert.equal((await call("/prompt",{...form,device:"p3"},t))[0],200);
 assert.equal((await call("/prompt",{...form,device:"p2"},t))[1].error,"devices");
 // pas d'écriture à chaque demande
 const before=store.get("u:abonne@mail.com");await call("/prompt",{...form,device:"p3"},t);assert.equal(store.get("u:abonne@mail.com"),before);
 // les comptes en essai ne sont pas limités
 const te=(await call("/start",{contact:"essai@mail.com",device:"e1"}))[1].token;
 for(const d of ["e1","e2","e3"])assert.equal((await call("/prompt",{...form,device:d},te))[0],200);
 // libération depuis le tableau de bord
 const lib=async(cle,contact)=>{const r=await worker.fetch(new Request("https://x.workers.dev/tableau-de-bord",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cle,action:"liberer",contact})}),env);return [r.status,await r.json()]};
 assert.equal((await lib("mauvaise","abonne@mail.com"))[0],403);
 let [sl,bl]=await lib("cle-de-test","Abonne@mail.com");assert.equal(sl,200);assert.equal(bl.ok,true);assert.equal(bl.freed,2);
 assert.equal((await lib("cle-de-test","personne@mail.com"))[1].error,"inconnu");
 assert.equal((await call("/prompt",{...form,device:"p9"},t))[0],200);}
console.log("OK: tous les tests passent");
