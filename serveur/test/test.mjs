// Test du serveur sans Cloudflare : node test/test.mjs
import worker, {normContact} from "../src/index.js";
import assert from "node:assert/strict";
const store=new Map();
const env={USERS:{get:async k=>store.get(k)??null,put:async(k,v)=>{store.set(k,v)}},TOKEN_SECRET:"test-secret",CHARIOW_API_KEY:"ck",ALLOWED_ORIGINS:"https://arnores.github.io",TRIAL_DAYS:"30"};
const lic={"GOOD-1":{status:"pending_activation",is_active:false,is_expired:false,expires_at:null},"USED-2":{status:"pending_activation"},"REV-3":{status:"revoked"}};
const calls=[];
globalThis.fetch=async(url,o={})=>{calls.push([o.method,url]);const m=url.match(/licenses\/([^/]+)(\/activate)?$/);const k=decodeURIComponent(m[1]);const L=lic[k];
  const J=(s,b)=>new Response(JSON.stringify(b),{status:s});
  if(!L)return J(404,{message:"not found"});
  if(m[2]){if(k==="USED-2")return J(400,{message:"Activation limit reached"});L.status="active";L.is_active=true;L.expires_at=new Date(Date.now()+30*864e5).toISOString();return J(200,{message:"License activated successfully",data:L})}
  return J(200,{data:L})};
const O="https://arnores.github.io";
const call=async(path,body,token,origin=O)=>{const r=await worker.fetch(new Request("https://x.workers.dev"+path,{method:"POST",headers:{origin,"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)}),env);return [r.status,await r.json()]};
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
 delete env.AI;
 const [sf,bf]=await call("/prompt",{...form,pub:"Culte en famille"},t);assert.equal(sf,200);assert.match(bf.prompt,/valeurs familiales africaines/);}
console.log("OK: tous les tests passent");
