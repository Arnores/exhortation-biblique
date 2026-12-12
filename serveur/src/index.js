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
//   AI               Workers AI (illustrations des messages pour enfants, modèle FLUX.1 schnell,
//                    nouvel essai puis modèles de secours en cas d'échec, scènes déjà dessinées gardées 30 jours)
//   IMAGES_PER_DAY   facultatif, nombre d'illustrations par personne et par jour (30 par défaut)
//   MAX_DEVICES      facultatif, nombre de téléphones par compte payé (2 par défaut)
//   ADMIN_KEY_HASH   empreinte SHA-256 de la clé du tableau de bord (la clé elle-même n'est pas dans le code)
//
// Tableau de bord privé : ouvrir /tableau-de-bord sur l'adresse du serveur, avec la clé.
import {buildPrompt, cleanForm} from "./prompt.js";
import {DASHBOARD_HTML} from "./dashboard.js";

const DAY = 86400000;
const CHARIOW = "https://api.chariow.com/v1";
const RECHECK = DAY; // revérifie un code chez Chariow au plus une fois par jour

export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname.replace(/\/+$/, "");
    if (path === "/tableau-de-bord") return dashboard(req, env);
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
    // Statistiques : écrites après la réponse, sans jamais faire échouer la demande.
    const track = (contact, kind) => {
      const job = record(env, contact, kind).catch(e => console.error("stats", e && e.message));
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else return job;
    };
    try {
      if (path === "/start") {
        const r = await start(env, body);
        if (r[1] === 200) await track(r[0].contact, "seen");
        return reply(...r);
      }
      const contact = await readToken(env, req.headers.get("authorization"));
      if (!contact) return reply({error: "login"}, 401);
      if (path === "/status") { await track(contact, "seen"); return reply(await status(env, contact)); }
      if (path === "/activate") return reply(...(await activate(env, contact, body)));
      // Un compte payé ne sert que sur un nombre limité de téléphones (contre le partage du numéro).
      if (path === "/prompt" || path === "/image") {
        const refused = await deviceGate(env, contact, body.device);
        if (refused) return reply(refused, 403);
      }
      if (path === "/prompt") {
        const r = await prompt(env, contact, body);
        if (r[1] === 200) await track(contact, "prompt");
        return reply(...r);
      }
      if (path === "/image") {
        const r = await image(env, contact, body);
        if (r[1] === 200) await track(contact, "image");
        return reply(...r);
      }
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
// Le résumé (métadonnées) permet au tableau de bord de compter les comptes sans les ouvrir un par un.
const userMeta = u => ({c: u.created, t: u.trialStart, p: u.paidUntil || null});
const putUser = (env, contact, u) => env.USERS.put("u:" + contact, JSON.stringify(u), {metadata: userMeta(u)});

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

// ---------- Téléphones d'un compte payé ----------

const DEVICE_IDLE = 30 * DAY; // un téléphone inutilisé pendant 30 jours libère sa place
const DEVICE_TOUCH = DAY;     // date d'utilisation réécrite au plus une fois par jour (limite d'écritures Cloudflare)

// Renvoie null si le téléphone peut servir, sinon la réponse d'erreur.
// Seuls les comptes payés sont limités : l'essai est déjà lié au téléphone qui l'a démarré.
export async function deviceGate(env, contact, rawDevice, now = Date.now()) {
  const u = await getUser(env, contact);
  if (!u || access(env, u, now).state !== "paid") return null;
  const max = +env.MAX_DEVICES || 2;
  const device = typeof rawDevice === "string" ? rawDevice.slice(0, 80) : "";
  // Ancienne version de l'app (sans identifiant de téléphone) : laissée passer pendant la transition.
  if (!device) return null;
  const devs = {};
  for (const [id, t] of Object.entries(u.devs || {})) if (now - t < DEVICE_IDLE) devs[id] = t;
  const pruned = Object.keys(devs).length !== Object.keys(u.devs || {}).length;
  if (devs[device] && now - devs[device] < DEVICE_TOUCH && !pruned) return null;
  if (!devs[device] && Object.keys(devs).length >= max) {
    const free = new Date(Math.min(...Object.values(devs)) + DEVICE_IDLE).toISOString();
    return {error: "devices", max, free};
  }
  devs[device] = now;
  u.devs = devs;
  await putUser(env, contact, u);
  return null;
}

// Tableau de bord : libère tous les téléphones d'un compte (téléphone perdu ou changé).
async function freeDevices(env, raw) {
  const contact = normContact(raw);
  const u = contact && (await getUser(env, contact));
  if (!u) return {error: "inconnu"};
  const n = Object.keys(u.devs || {}).length;
  delete u.devs;
  await putUser(env, contact, u);
  return {ok: true, contact: mask(contact), freed: n};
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
// Modèles de secours, essayés seulement si FLUX échoue deux fois (hors quota épuisé).
const IMAGE_FALLBACKS = ["@cf/lykon/dreamshaper-8-lcm", "@cf/bytedance/stable-diffusion-xl-lightning"];
const IMAGE_STYLE = "Colorful children's Bible storybook illustration, warm, joyful and gentle, soft rounded shapes, bright friendly colors. Present-day scenes show West African children and families. Bible scenes are set in ancient Israel with clothing of that time. No text, no letters, no words in the image. Scene: ";
const IMAGE_CACHE_TTL = 30 * 86400; // une scène déjà dessinée est resservie pendant 30 jours, sans rien consommer
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Quota gratuit Workers AI (10 000 neurones par jour, remis à zéro à minuit UTC) épuisé : inutile d'insister.
const quotaError = msg => /\b4006\b|daily free allocation|neurons/i.test(msg);

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// Réponse d'un modèle d'image → data URL (FLUX renvoie {image: base64}, les autres un flux d'octets PNG).
async function toDataUrl(out) {
  if (!out) return null;
  if (typeof out.image === "string" && out.image) return "data:image/jpeg;base64," + out.image;
  let bytes = null;
  if (out instanceof Uint8Array) bytes = out;
  else if (out instanceof ArrayBuffer) bytes = new Uint8Array(out);
  else if (typeof out.getReader === "function") bytes = new Uint8Array(await new Response(out).arrayBuffer());
  if (!bytes || bytes.length < 100) return null;
  const mime = bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : "image/jpeg";
  return "data:" + mime + ";base64," + b64(bytes);
}
async function draw(env, desc) {
  const prompt = IMAGE_STYLE + desc;
  const tries = [[IMAGE_MODEL, {prompt, steps: 4}], [IMAGE_MODEL, {prompt, steps: 4}],
    ...IMAGE_FALLBACKS.map(m => [m, {prompt, num_steps: m.includes("lightning") ? 4 : 8, width: 768, height: 768}])];
  let first = "";
  for (let i = 0; i < tries.length; i++) {
    const [model, input] = tries[i];
    try {
      const url = await toDataUrl(await env.AI.run(model, input));
      if (url) return {url};
      if (!first) first = model + " : réponse sans image";
    } catch (e) {
      const msg = String(e && e.message || e).slice(0, 200);
      console.error("image", model, msg);
      if (!first) first = msg;
      if (quotaError(msg)) return {quota: true, detail: msg};
    }
    if (i === 0) await sleep(1500);
  }
  return {detail: first};
}

async function image(env, contact, body) {
  let u = await getUser(env, contact);
  if (!u) return [{error: "login"}, 401];
  u = await recheck(env, contact, u);
  const a = access(env, u);
  if (a.state === "expired") return [{error: "payment_required", contact, ...a}, 402];
  const desc = typeof body.desc === "string" ? body.desc.replace(/\s+/g, " ").trim().slice(0, 400) : "";
  if (desc.length < 5) return [{error: "form"}, 400];
  const ckey = "imgc:" + await sha(desc.toLowerCase());
  const cached = await env.USERS.get(ckey);
  if (cached) return [{image: cached, cached: true}, 200];
  if (!env.AI) return [{error: "image_unavailable"}, 503];
  const key = "img:" + contact + ":" + new Date().toISOString().slice(0, 10);
  const used = +(await env.USERS.get(key)) || 0;
  if (used >= (+env.IMAGES_PER_DAY || 30)) return [{error: "image_limit"}, 429];
  const r = await draw(env, desc);
  if (r.quota) return [{error: "image_quota", detail: r.detail}, 503];
  if (!r.url) return [{error: "image_unavailable", detail: r.detail}, 503];
  await env.USERS.put(key, String(used + 1), {expirationTtl: 2 * 86400});
  try { await env.USERS.put(ckey, r.url, {expirationTtl: IMAGE_CACHE_TTL}); } catch (e) { console.error("cache image", e && e.message); }
  return [{image: r.url}, 200];
}

// ---------- Statistiques et tableau de bord ----------

// Compte de vérification créé à chaque déploiement : exclu des chiffres.
const TEST_CONTACT = "verification@exhortation.test";
const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
async function shortId(contact) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(contact)));
  return [...h.slice(0, 6)].map(x => x.toString(16).padStart(2, "0")).join("");
}

// Une fiche par jour : messages préparés (p), illustrations (i), dernière activité de chaque personne (a),
// sous un identifiant court et anonyme. Une simple visite n'écrit qu'une fois par demi-heure par personne,
// pour rester loin de la limite gratuite de Cloudflare (1 000 écritures par jour).
export async function record(env, contact, kind, now = Date.now()) {
  if (!contact || contact === TEST_CONTACT) return;
  const key = "s:" + today(now);
  const day = JSON.parse((await env.USERS.get(key)) || "null") || {p: 0, i: 0, a: {}};
  const id = await shortId(contact);
  if (kind === "seen" && day.a[id] && now - day.a[id] < 30 * 60000) return;
  day.a[id] = now;
  if (kind === "prompt") day.p++;
  if (kind === "image") day.i++;
  await env.USERS.put(key, JSON.stringify(day), {expirationTtl: 400 * 86400});
}

async function sha256hex(text) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)))].map(x => x.toString(16).padStart(2, "0")).join("");
}

// Numéro ou e-mail masqué : assez pour reconnaître une personne qu'on connaît, pas pour la contacter.
export function mask(contact) {
  if (contact.includes("@")) {
    const [a, d] = contact.split("@");
    return a.slice(0, 2) + "•••@" + d;
  }
  return "+" + contact.slice(0, 3) + " •• •• " + contact.slice(-2);
}

async function dashboard(req, env) {
  const headers = {"cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer"};
  if (req.method === "GET") return new Response(DASHBOARD_HTML, {headers: {...headers, "content-type": "text/html; charset=utf-8"}});
  const json = (d, s = 200) => new Response(JSON.stringify(d), {status: s, headers: {...headers, "content-type": "application/json; charset=utf-8"}});
  if (req.method !== "POST") return json({error: "method"}, 405);
  let body = {};
  try { body = await req.json(); } catch (e) {}
  const expected = String(env.ADMIN_KEY_HASH || "").toLowerCase();
  if (!expected || (await sha256hex(String(body.cle || ""))) !== expected) return json({error: "cle"}, 403);
  if (body.action === "liberer") return json(await freeDevices(env, body.contact));
  try { return json(await stats(env)); }
  catch (e) { console.error(e && e.stack || e); return json({error: "server"}, 500); }
}

export async function stats(env, now = Date.now()) {
  const users = [];
  let cursor;
  do {
    const page = await env.USERS.list({prefix: "u:", cursor});
    for (const k of page.keys) {
      const contact = k.name.slice(2);
      if (contact === TEST_CONTACT) continue;
      let m = k.metadata;
      if (!m) { // compte créé avant le tableau de bord : on lui ajoute son résumé une fois pour toutes
        const u = await getUser(env, contact);
        if (!u) continue;
        await putUser(env, contact, u);
        m = userMeta(u);
      }
      users.push({contact, created: m.c, trialStart: m.t, paidUntil: m.p});
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);

  const count = {total: users.length, trial: 0, paid: 0, expired: 0, noTrial: 0};
  const signups = {};
  for (const u of users) {
    const a = access(env, u, now);
    count[a.state]++;
    if (!u.trialStart && a.state !== "paid") count.noTrial++;
    u.state = a.state;
    const d = String(u.created || "").slice(0, 10);
    signups[d] = (signups[d] || 0) + 1;
  }

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = today(now - i * DAY);
    const s = JSON.parse((await env.USERS.get("s:" + d)) || "null") || {p: 0, i: 0, a: {}};
    days.push({day: d, signups: signups[d] || 0, active: Object.keys(s.a).length, prompts: s.p, images: s.i, last: Object.entries(s.a)});
  }
  // Personnes actives dans la dernière heure (aujourd'hui et hier, pour passer minuit)
  const recent = new Set();
  for (const d of days.slice(-2)) for (const [id, t] of d.last) if (now - t < 3600000) recent.add(id);
  days.forEach(d => delete d.last);
  const sum = n => Object.entries(signups).filter(([d]) => d >= today(now - (n - 1) * DAY)).reduce((a, [, v]) => a + v, 0);

  const latest = users.filter(u => u.created).sort((a, b) => String(b.created).localeCompare(String(a.created))).slice(0, 10)
    .map(u => ({who: mask(u.contact), created: u.created, state: u.state}));
  return {now: new Date(now).toISOString(), count, activeLastHour: recent.size, signupsToday: sum(1), signups7: sum(7), signups30: sum(30), days, latest};
}
