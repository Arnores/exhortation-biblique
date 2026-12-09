// Serveur d'accès d'« Exhortation Biblique en 1 clic » (Cloudflare Worker).
// - 30 jours d'essai gratuit par personne (numéro WhatsApp ou e-mail), comptés ici et non sur le téléphone.
// - Ensuite, accès avec un code acheté sur Chariow (licence vérifiée avec l'API Chariow).
// - La demande envoyée à l'IA est construite ici : sans accès valide, l'app ne peut plus la produire.
//
// Réglages (wrangler.toml / secrets) :
//   USERS            espace KV (comptes, essais, codes)
//   CHARIOW_API_KEY  clé API Chariow (droits licenses.read et licenses.write), secrète
//   TOKEN_SECRET     longue phrase aléatoire servant à signer les jetons, secrète
//   ALLOWED_ORIGINS  adresses autorisées à appeler le serveur, séparées par des virgules
//   TRIAL_DAYS       durée de l'essai (30 par défaut)
//   PLAN_DAYS        facultatif, durée par produit Chariow si la licence n'a pas de date d'expiration
//   AI               Workers AI (illustrations des messages pour enfants, modèle FLUX.1 schnell)
//   IMAGES_PER_DAY   facultatif, nombre d'illustrations par personne et par jour (30 par défaut)
import {buildPrompt, cleanForm} from "./prompt.js";

const DAY = 86400000;
const CHARIOW = "https://api.chariow.com/v1";
const RECHECK = DAY; // revérifie un code chez Chariow au plus une fois par jour

export default {
  async fetch(req, env) {
    const origin = req.headers.get("origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
    const cors = {
      "access-control-allow-origin": allowed.includes(origin) ? origin : (allowed[0] || "*"),
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type, authorization",
      "access-control-max-age": "86400",
      "vary": "origin",
    };
    if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: cors});
    const reply = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {...cors, "content-type": "application/json; charset=utf-8"}});
    if (req.method !== "POST") return reply({error: "method"}, 405);
    if (allowed.length && !allowed.includes(origin)) return reply({error: "origin"}, 403);

    let body = {};
    try { body = await req.json(); } catch (e) { return reply({error: "bad_request"}, 400); }
    const path = new URL(req.url).pathname.replace(/\/+$/, "");
    try {
      if (path === "/start") return reply(...(await start(env, body)));
      const contact = await readToken(env, req.headers.get("authorization"));
      if (!contact) return reply({error: "login"}, 401);
      if (path === "/status") return reply(await status(env, contact));
      if (path === "/activate") return reply(...(await activate(env, contact, body)));
      if (path === "/prompt") return reply(...(await prompt(env, contact, body)));
      if (path === "/image") return reply(...(await image(env, contact, body)));
      return reply({error: "not_found"}, 404);
    } catch (e) {
      console.error(e && e.stack || e);
      return reply({error: "server"}, 500);
    }
  },
};

// ---------- Identité ----------

// Numéro (chiffres seulement, indicatif 229 ajouté aux numéros béninois) ou e-mail en minuscules.
export function normContact(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 120 ? s : null;
  let d = s.replace(/[^\d]/g, "");
  if (s.startsWith("00")) d = d.slice(2);
  if (d.length === 8 || (d.length === 10 && d.startsWith("01"))) d = "229" + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
}

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(env, text) {
  if (!env.TOKEN_SECRET) throw new Error("TOKEN_SECRET manquant");
  const key = await crypto.subtle.importKey("raw", enc.encode(env.TOKEN_SECRET), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
async function makeToken(env, contact) {
  const c = b64u(enc.encode(contact));
  return c + "." + (await hmac(env, c));
}
async function readToken(env, header) {
  const t = String(header || "").replace(/^Bearer\s+/i, "");
  const [c, sig] = t.split(".");
  if (!c || !sig || (await hmac(env, c)) !== sig) return null;
  try { return new TextDecoder().decode(Uint8Array.from(atob(c.replace(/-/g, "+").replace(/_/g, "/")), ch => ch.charCodeAt(0))); } catch (e) { return null; }
}

// ---------- Comptes ----------

const getUser = async (env, contact) => JSON.parse((await env.USERS.get("u:" + contact)) || "null");
const putUser = (env, contact, u) => env.USERS.put("u:" + contact, JSON.stringify(u));

// État d'accès d'un compte : essai, payé ou terminé.
function access(env, u, now = Date.now()) {
  const trialDays = env.TRIAL_DAYS != null && env.TRIAL_DAYS !== "" ? +env.TRIAL_DAYS : 30;
  const trialEnd = u.trialStart + trialDays * DAY;
  if (u.paidUntil === "lifetime" || (u.paidUntil && Date.parse(u.paidUntil) > now))
    return {state: "paid", until: u.paidUntil === "lifetime" ? null : u.paidUntil};
  if (now < trialEnd) return {state: "trial", until: new Date(trialEnd).toISOString(), daysLeft: Math.ceil((trialEnd - now) / DAY)};
  return {state: "expired", trialEnded: new Date(trialEnd).toISOString(), paidEnded: u.paidUntil || null};
}

// Inscription (ou reconnexion) : démarre l'essai la première fois seulement.
async function start(env, body) {
  const contact = normContact(body.contact);
  if (!contact) return [{error: "contact"}, 400];
  const device = typeof body.device === "string" ? body.device.slice(0, 80) : "";
  let u = await getUser(env, contact);
  if (!u) {
    // Un téléphone qui a déjà eu un essai sous un autre contact n'en obtient pas un deuxième.
    const prev = device && (await env.USERS.get("d:" + device));
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    u = {created: new Date().toISOString(), trialStart: prev ? 0 : Date.now(), name, device, license: null, paidUntil: null};
    await putUser(env, contact, u);
    if (device && !prev) await env.USERS.put("d:" + device, contact);
  }
  return [{token: await makeToken(env, contact), contact, ...access(env, u)}, 200];
}

async function status(env, contact) {
  const u = await getUser(env, contact);
  if (!u) return {error: "login"};
  return {contact, ...access(env, await recheck(env, contact, u))};
}

// ---------- Codes Chariow ----------

async function chariow(env, method, path, body) {
  let res;
  try {
    res = await fetch(CHARIOW + path, {
      method,
      headers: {"authorization": "Bearer " + env.CHARIOW_API_KEY, "accept": "application/json", ...(body ? {"content-type": "application/json"} : {})},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    return {status: 0, json: null}; // Chariow injoignable
  }
  let json = null;
  try { json = await res.json(); } catch (e) {}
  return {status: res.status, json};
}

// Fin de l'accès : date d'expiration donnée par Chariow, sinon durée déduite du produit
// (PLAN_DAYS = {"id_produit": jours}, ou nom du produit contenant « an » / « mois »), 31 jours par défaut.
function licenseUntil(d, env = {}) {
  if (d.expires_at) return d.expires_at;
  let plans = {};
  try { plans = JSON.parse(env.PLAN_DAYS || "{}"); } catch (e) {}
  const p = d.product || {};
  const name = String(p.name || "").toLowerCase();
  const days = +plans[p.id] || (/\ban\b|ann[ée]e|annuel|12 mois/.test(name) ? 366 : 31);
  const startMs = Date.parse(d.activated_at || d.created_at || "") || Date.now();
  return new Date(startMs + days * DAY).toISOString();
}

// Saisie d'un code acheté sur Chariow.
async function activate(env, contact, body) {
  const key = String(body.code || "").trim();
  if (key.length < 4 || key.length > 120 || /[\s/?#]/.test(key)) return [{error: "code_invalid"}, 400];
  const u = await getUser(env, contact);
  if (!u) return [{error: "login"}, 401];

  // Un code ne sert qu'à un seul compte.
  const owner = await env.USERS.get("l:" + key);
  if (owner && owner !== contact) return [{error: "code_used"}, 409];

  const path = "/licenses/" + encodeURIComponent(key);
  let r = await chariow(env, "GET", path);
  if (r.status === 404) return [{error: "code_invalid"}, 404];
  if (r.status !== 200 || !r.json || !r.json.data) return [{error: "chariow"}, 502];
  let d = r.json.data;
  if (d.status === "revoked") return [{error: "code_revoked"}, 400];
  if (d.status === "expired" || d.is_expired) return [{error: "code_expired"}, 400];

  if (!owner && d.status === "pending_activation") {
    r = await chariow(env, "POST", path + "/activate", {device_identifier: "compte:" + contact});
    if (r.status === 200 && r.json && r.json.data) d = r.json.data;
    else {
      const msg = String(r.json && (r.json.message || r.json.error) || "");
      if (/limit/i.test(msg)) return [{error: "code_used"}, 409];
      if (/expired/i.test(msg)) return [{error: "code_expired"}, 400];
      if (/revoked/i.test(msg)) return [{error: "code_revoked"}, 400];
      if (!/already|no activation/i.test(msg)) return [{error: "chariow"}, 502];
      // Produit sans activation : le code est déjà actif, on garde les données lues plus haut.
    }
  }
  if (!(d.is_active || d.status === "active")) return [{error: "code_invalid"}, 400];

  u.license = key;
  u.licenses = [...new Set([...(u.licenses || []), key])];
  u.paidUntil = licenseUntil(d, env);
  u.checkedAt = Date.now();
  await env.USERS.put("l:" + key, contact);
  await putUser(env, contact, u);
  return [{contact, ...access(env, u)}, 200];
}

// Revérifie le code chez Chariow une fois par jour (code remboursé ou révoqué, date changée).
async function recheck(env, contact, u) {
  if (!u.license || Date.now() - (u.checkedAt || 0) < RECHECK) return u;
  try {
    const r = await chariow(env, "GET", "/licenses/" + encodeURIComponent(u.license));
    if (r.status === 200 && r.json && r.json.data) {
      const d = r.json.data;
      u.paidUntil = d.status === "revoked" ? null : licenseUntil(d, env);
      u.checkedAt = Date.now();
      await putUser(env, contact, u);
    } else if (r.status === 404) {
      u.paidUntil = null;
      u.checkedAt = Date.now();
      await putUser(env, contact, u);
    }
  } catch (e) { /* Chariow injoignable : on garde l'état connu */ }
  return u;
}

// ---------- Demande pour l'IA ----------

async function prompt(env, contact, body) {
  let u = await getUser(env, contact);
  if (!u) return [{error: "login"}, 401];
  u = await recheck(env, contact, u);
  const a = access(env, u);
  if (a.state === "expired") return [{error: "payment_required", contact, ...a}, 402];
  const F = cleanForm(body);
  if (!F) return [{error: "form"}, 400];
  return [{prompt: buildPrompt(F), contact, ...a}, 200];
}

// ---------- Illustrations (messages pour enfants) ----------

const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const IMAGE_STYLE = "Colorful children's Bible storybook illustration, warm, joyful and gentle, soft rounded shapes, bright friendly colors. Present-day scenes show West African children and families. Bible scenes are set in ancient Israel with clothing of that time. No text, no letters, no words in the image. Scene: ";

async function image(env, contact, body) {
  let u = await getUser(env, contact);
  if (!u) return [{error: "login"}, 401];
  u = await recheck(env, contact, u);
  const a = access(env, u);
  if (a.state === "expired") return [{error: "payment_required", contact, ...a}, 402];
  const desc = typeof body.desc === "string" ? body.desc.replace(/\s+/g, " ").trim().slice(0, 400) : "";
  if (desc.length < 5) return [{error: "form"}, 400];
  if (!env.AI) return [{error: "image_unavailable"}, 503];
  const key = "img:" + contact + ":" + new Date().toISOString().slice(0, 10);
  const used = +(await env.USERS.get(key)) || 0;
  if (used >= (+env.IMAGES_PER_DAY || 30)) return [{error: "image_limit"}, 429];
  let out;
  try { out = await env.AI.run(IMAGE_MODEL, {prompt: IMAGE_STYLE + desc, steps: 4}); }
  catch (e) { console.error("image", e && e.message); return [{error: "image_unavailable"}, 503]; }
  if (!out || !out.image) return [{error: "image_unavailable"}, 503];
  await env.USERS.put(key, String(used + 1), {expirationTtl: 2 * 86400});
  return [{image: "data:image/jpeg;base64," + out.image}, 200];
}
