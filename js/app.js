// Obsidian Key: cassaforte delle password, tutta nel telefono. I dati stanno nella memoria locale dell'app
// solo in forma cifrata (vedi cripto.js); si aprono con la password principale, che non viene mai salvata.
import { APP_VERSION } from './version.js';
import { cifra, decifra, chiaveDa, casuali, genera, frase, forza, ITERAZIONI } from './cripto.js';
import { analizzaTesto } from './importa.js';

const $ = s => document.querySelector(s);
const app = $('#app'), nav = $('#nav'), sheet = $('#sheet');
const KEY = 'obsidiankey', KEY_TENTATIVI = 'obsidiankey-tentativi';
const native = window.Android;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oggi = () => new Date().toISOString().slice(0, 10);
const data = ms => new Date(ms).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

export const CATEGORIE = [
  { id: 'social', nome: 'Social', em: '💬' },
  { id: 'email', nome: 'Email', em: '✉️' },
  { id: 'banca', nome: 'Banca e soldi', em: '🏦' },
  { id: 'lavoro', nome: 'Lavoro', em: '💼' },
  { id: 'studio', nome: 'Studio', em: '🎓' },
  { id: 'shopping', nome: 'Shopping', em: '🛍️' },
  { id: 'streaming', nome: 'Streaming', em: '🎬' },
  { id: 'giochi', nome: 'Giochi', em: '🎮' },
  { id: 'altro', nome: 'Altro', em: '🔑' },
];
const cat = id => CATEGORIE.find(c => c.id === id) ?? CATEGORIE.at(-1);
/** Categoria suggerita dal nome dell'app o del sito. */
const INDIZI = [
  ['social', /instagram|facebook|tiktok|twitter|^x$|snapchat|whatsapp|telegram|threads|linkedin|reddit|discord|pinterest|bereal/i],
  ['email', /gmail|outlook|hotmail|libero|virgilio|yahoo|icloud mail|proton|email|posta|pec/i],
  ['banca', /banca|bank|intesa|unicredit|bper|fineco|poste|bancoposta|paypal|satispay|revolut|hype|n26|carta|visa|mastercard|amex|isybank|crédit|credit/i],
  ['streaming', /netflix|spotify|disney|prime video|dazn|now tv|youtube|twitch|apple music|crunchyroll|paramount|sky|infinity/i],
  ['shopping', /amazon|zalando|ebay|shein|temu|vinted|subito|ikea|decathlon|aliexpress|zara|h&m/i],
  ['giochi', /steam|playstation|psn|xbox|epic|nintendo|riot|battle\.net|ea |ubisoft|roblox|minecraft|fortnite/i],
  ['studio', /universit|pegaso|scuola|registro|classroom|moodle|esse3|unisa|studenti/i],
  ['lavoro', /lavoro|aziend|teams|slack|jira|azure|office|vpn|gitlab|github|zoom/i],
];
const indovinaCategoria = nome => INDIZI.find(([, re]) => re.test(nome))?.[0] ?? 'altro';
const COLORI = ['#8b5cf6', '#d946ef', '#06b6d4', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#14b8a6', '#a3e635'];
const colore = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORI[h % COLORI.length]; };
const avatar = v => `<span class="avatar" style="--c:${colore(v.nome || '?')}">${esc((v.nome || '?').trim().charAt(0).toUpperCase())}</span>`;

const LOGO = `<svg class="logo" viewBox="0 0 120 120" aria-hidden="true">
  <defs><linearGradient id="ob1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a2140"/><stop offset="1" stop-color="#07060b"/></linearGradient>
  <linearGradient id="ob2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c4b5fd"/><stop offset=".5" stop-color="#8b5cf6"/><stop offset="1" stop-color="#d946ef"/></linearGradient></defs>
  <path d="M60 6 L104 34 L94 92 L60 114 L26 92 L16 34 Z" fill="url(#ob1)" stroke="url(#ob2)" stroke-width="2.5"/>
  <path d="M60 6 L72 46 L104 34 M72 46 L94 92 M72 46 L48 50 L60 114 M48 50 L16 34 M48 50 L26 92 M60 6 L48 50" fill="none" stroke="#8b5cf6" stroke-opacity=".35" stroke-width="1.2"/>
  <circle cx="60" cy="56" r="11" fill="none" stroke="url(#ob2)" stroke-width="5"/>
  <path d="M60 67 V92 M60 80 h8 M60 87 h6" stroke="url(#ob2)" stroke-width="5" stroke-linecap="round"/>
</svg>`;

// ---------------------------------------------------------------- stato
let busta = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } })();
let sessione = null;   // { chiave, sale, iter } finché la cassaforte è aperta
let V = null;          // contenuto decifrato: { voci, impostazioni }
let tab = 'cassaforte', filtro = 'tutte', cerca = '';
const vuota = () => ({ voci: [], impostazioni: { autoBlocco: 2, gen: { lunghezza: 18, maiuscole: true, numeri: true, simboli: true, evitaSimili: true, modo: 'casuale' }, ultimoBackup: null }, creata: Date.now() });

async function salvaVault() {
  if (!sessione || !V) return;
  busta = await cifra(sessione.chiave, sessione.sale, V, sessione.iter);
  localStorage.setItem(KEY, JSON.stringify(busta));
}
function blocca(motivo = '') {
  sessione = null; V = null; cerca = ''; filtro = 'tutte'; tab = 'cassaforte';
  if (sheet.open) sheet.close();
  sheet.innerHTML = '';
  nav.hidden = true;
  schermataBlocco(motivo);
}

// ---------------------------------------------------------------- avvisi e appunti
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2600); }
let appuntiT;
async function copia(testo, cosa) {
  if (!testo) return;
  let ok = false;
  if (native?.copySecret) ok = native.copySecret(testo);
  else { try { await navigator.clipboard.writeText(testo); ok = true; } catch { ok = false; } }
  if (!ok) { toast('Non riesco a copiare'); return; }
  toast(`${cosa} copiato · si cancella tra 30 secondi`);
  navigator.vibrate?.(15);
  clearTimeout(appuntiT);
  appuntiT = setTimeout(async () => {
    if (native?.clearClipboard) native.clearClipboard();
    else { try { if ((await navigator.clipboard.readText?.()) === testo) await navigator.clipboard.writeText(''); } catch { /* il browser non lo permette */ } }
  }, 30000);
}
function apriSito(url) {
  if (!url) return;
  const u = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  if (!/^https?:\/\/[^\s]+$/i.test(u)) return;
  if (native?.openUrl) native.openUrl(u); else window.open(u, '_blank', 'noopener,noreferrer');
}

// ---------------------------------------------------------------- primo avvio e sblocco
const misuratore = pw => { const f = forza(pw); return `<div class="forza f${f.punti}"><i></i><i></i><i></i><i></i><i></i><span>${f.testo}</span></div>`; };
function schermataBenvenuto() {
  nav.hidden = true;
  app.innerHTML = `<section class="porta">
    ${LOGO}<h1>Obsidian Key</h1><p class="motto">Le tue password, chiuse nella pietra.</p>
    <div class="vetro">
      <h2>Crea la password principale</h2>
      <p class="note">È l'unica che dovrai ricordare: apre la cassaforte. Non viene salvata da nessuna parte e <b>nessuno può recuperarla</b> se la dimentichi, nemmeno io.</p>
      <label class="campo"><span>Password principale</span><input type="password" id="pw1" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
      <div id="forzaPw1">${misuratore('')}</div>
      <label class="campo"><span>Ripetila</span><input type="password" id="pw2" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
      <p class="note">Consiglio: una frase di 4 parole, ad esempio <i>${esc(frase())}</i>. Lunga, ma facile da ricordare.</p>
      <button class="primario" data-crea>Crea la cassaforte</button>
    </div>
    <p class="note piccola">Tutto resta sul telefono, cifrato con AES-256. Niente account, niente server.</p>
  </section>`;
  $('#pw1').focus();
}
async function crea() {
  const p1 = $('#pw1').value, p2 = $('#pw2').value;
  if (p1.length < 8) return toast('Almeno 8 caratteri');
  if (forza(p1).punti < 2) return toast('Troppo facile: allungala o usa una frase');
  if (p1 !== p2) return toast('Le due password non coincidono');
  attesa('Preparo la cassaforte…');
  const sale = casuali(16), chiave = await chiaveDa(p1, sale);
  sessione = { chiave, sale, iter: ITERAZIONI };
  V = vuota();
  await salvaVault();
  entra();
  toast('Cassaforte creata 🔐');
}
const improntaAttiva = () => !!(native?.biometricEnabled?.() && native.biometricAvailable?.());
function schermataBlocco(motivo = '') {
  nav.hidden = true;
  const bio = improntaAttiva();
  app.innerHTML = `<section class="porta">
    ${LOGO}<h1>Obsidian Key</h1>
    <div class="vetro">
      ${motivo ? `<p class="note centro">${esc(motivo)}</p>` : ''}
      ${bio ? '<button class="impronta" data-impronta aria-label="Sblocca con l\'impronta"><svg viewBox="0 0 24 24"><path d="M12 11v3a8 8 0 0 1-1.5 4.7M8.5 7.6A4.5 4.5 0 0 1 16.5 10v4a12 12 0 0 1-.8 4.3M7.5 11.5v2.5a5 5 0 0 1-1 3M5 8a8 8 0 0 1 14 2.5v3.5M12 2.5a9.5 9.5 0 0 1 6.5 2.6M5.5 5.2A9.5 9.5 0 0 1 9 3M19.7 17.5c.2-.9.3-1.8.3-2.7"/></svg><span>Tocca per usare l\'impronta</span></button>' : ''}
      <label class="campo"><span>${bio ? 'Oppure scrivi la password principale' : 'Password principale'}</span><input type="password" id="pwSblocca" autocomplete="current-password" autocapitalize="off" spellcheck="false" enterkeyhint="go"></label>
      <button class="${bio ? 'secondario' : 'primario'}" data-sblocca>Sblocca</button>
      <p class="note centro" id="msgBlocco"></p>
    </div>
  </section>`;
  if (bio) setTimeout(() => { if (!sessione && document.visibilityState === 'visible') native.biometricUnlock(); }, 350);
  else setTimeout(() => $('#pwSblocca')?.focus(), 50);
  controllaVersione();
}
// Risposte del guscio Android all'impronta
window.bioPassword = pw => { if (!sessione) sbloccaCon(pw, true); };
window.bioAnnullato = () => { if (!sessione) $('#pwSblocca')?.focus(); };
window.bioFatto = (ok, motivo) => {
  if (ok) { toast('👆 Impronta attivata: dalla prossima volta basta il dito'); if (sessione && tab === 'impostazioni') renderImpostazioni(); return; }
  if (motivo === 'nuova-impronta') { const m = $('#msgBlocco'); if (m) m.textContent = 'Hai aggiunto un\'impronta nuova sul telefono: per sicurezza scrivi la password e riattiva l\'impronta dalle Impostazioni.'; schermataBloccoSenzaBio(); return; }
  toast('Impronta non riuscita: usa la password');
};
function schermataBloccoSenzaBio() { if (!sessione) { $('[data-impronta]')?.remove(); $('#pwSblocca')?.focus(); } }
function attesa(testo) {
  app.innerHTML = `<section class="porta">${LOGO}<p class="motto pulsa">${esc(testo)}</p></section>`;
}
const sblocca = () => sbloccaCon($('#pwSblocca').value);
async function sbloccaCon(pw, daImpronta = false) {
  if (!pw) return;
  const t = JSON.parse(localStorage.getItem(KEY_TENTATIVI) ?? '{"n":0,"fino":0}');
  if (Date.now() < t.fino) { $('#msgBlocco').textContent = `Troppi tentativi: riprova tra ${Math.ceil((t.fino - Date.now()) / 1000)} secondi`; return; }
  const btn = $('[data-sblocca]'); btn.disabled = true; btn.textContent = 'Apro…';
  try {
    const r = await decifra(busta, pw);
    sessione = { chiave: r.chiave, sale: r.sale, iter: r.iter };
    V = { ...vuota(), ...r.oggetto, impostazioni: { ...vuota().impostazioni, ...r.oggetto.impostazioni } };
    localStorage.removeItem(KEY_TENTATIVI);
    entra();
  } catch (e) {
    if (daImpronta) {   // la password salvata con l'impronta non vale più (cambiata altrove): si disattiva
      native?.biometricDisable?.(); btn.disabled = false; btn.textContent = 'Sblocca'; schermataBloccoSenzaBio();
      $('#msgBlocco').textContent = 'L\'impronta va riattivata: scrivi la password principale.';
      return;
    }
    t.n++; if (t.n >= 5) t.fino = Date.now() + Math.min(300, 15 * 2 ** (t.n - 5)) * 1000;
    localStorage.setItem(KEY_TENTATIVI, JSON.stringify(t));
    btn.disabled = false; btn.textContent = 'Sblocca';
    $('#pwSblocca').value = ''; $('#pwSblocca').focus();
    $('#msgBlocco').textContent = e.message === 'password' ? `Password sbagliata${t.n >= 3 ? ` (${t.n} tentativi)` : ''}` : 'Dati non leggibili';
    navigator.vibrate?.([30, 50, 30]);
  }
}
function entra() { attivita(); nav.hidden = false; render(); }

// ---------------------------------------------------------------- cassaforte
const ordinate = () => [...V.voci].sort((a, b) => (b.preferito - a.preferito) || a.nome.localeCompare(b.nome, 'it', { sensitivity: 'base' }));
function visibili() {
  const q = cerca.trim().toLowerCase();
  return ordinate().filter(v => (filtro === 'tutte' || (filtro === 'preferiti' ? v.preferito : v.categoria === filtro))
    && (!q || [v.nome, v.url, v.utente, v.email, v.note, ...(v.campi ?? []).map(c => (segreto(c.etichetta) ? c.etichetta : `${c.etichetta} ${c.valore}`))].some(x => (x ?? '').toLowerCase().includes(q))));
}
function renderCassaforte() {
  const usate = CATEGORIE.filter(c => V.voci.some(v => v.categoria === c.id));
  app.innerHTML = `<header class="testa"><div class="titolo">${LOGO}<div><h1>Cassaforte</h1><small>${V.voci.length} ${V.voci.length === 1 ? 'account' : 'account'}</small></div></div>
      <button class="icona" data-blocca aria-label="Blocca">🔒</button></header>
    <div class="cerca"><input id="cerca" type="search" placeholder="Cerca app, sito, utente…" value="${esc(cerca)}" autocomplete="off" spellcheck="false"></div>
    <div class="chips">
      <button class="chip ${filtro === 'tutte' ? 'on' : ''}" data-filtro="tutte">Tutte</button>
      ${V.voci.some(v => v.preferito) ? `<button class="chip ${filtro === 'preferiti' ? 'on' : ''}" data-filtro="preferiti">⭐ Preferiti</button>` : ''}
      ${usate.map(c => `<button class="chip ${filtro === c.id ? 'on' : ''}" data-filtro="${c.id}">${c.em} ${c.nome}</button>`).join('')}
    </div>
    <div id="lista" class="lista"></div>
    <button class="fab" data-nuova aria-label="Aggiungi">＋</button>`;
  renderLista();
}
function renderLista() {
  const el = $('#lista'); if (!el) return;
  const vs = visibili();
  el.innerHTML = vs.length ? vs.map(v => `<div class="voce" data-apri="${v.id}">${avatar(v)}
      <span class="vT"><b>${esc(v.nome)}${v.preferito ? ' <i class="stella">★</i>' : ''}</b><small>${esc(v.utente || v.email || (v.campi ?? []).map(c => c.etichetta).join(' · ') || cat(v.categoria).nome)}</small></span>
      ${v.utente || v.email ? `<button class="icona piccola" data-copia="${v.id}:${v.utente ? 'utente' : 'email'}" aria-label="Copia utente">👤</button>` : ''}
      ${v.password ? `<button class="icona piccola oro" data-copia="${v.id}:password" aria-label="Copia password">🔑</button>`
        : v.campi?.length ? `<button class="icona piccola oro" data-copia-campo="${v.id}:0" aria-label="Copia ${esc(v.campi[0].etichetta)}">🔢</button>` : ''}
    </div>`).join('')
    : V.voci.length ? '<p class="vuoto">Nessun risultato.</p>'
    : `<div class="vuoto grande">${LOGO}<b>La cassaforte è vuota</b><p>Tocca ＋ per salvare il primo account: nome dell'app o del sito, utente, email e password.</p><button class="secondario" data-importa-testo>📝 Oppure importale tutte da una nota</button></div>`;
}

function schedaVoce(id) {
  if (!V) return;
  const v = V.voci.find(x => x.id === id); if (!v) return;
  const f = forza(v.password), riga = (etichetta, valore, chiave, extra = '') => (valore ? `<div class="riga"><span><small>${etichetta}</small><b class="${chiave === 'password' ? 'segreto' : ''}" ${chiave === 'password' ? 'id="pwVista"' : ''}>${chiave === 'password' ? '•'.repeat(Math.min(14, valore.length)) : esc(valore)}</b></span>${extra}<button class="icona piccola" data-copia="${v.id}:${chiave}" aria-label="Copia">⧉</button></div>` : '');
  sheet.innerHTML = `<div class="scheda">
    <div class="sTesta">${avatar(v)}<div><h2>${esc(v.nome)}</h2><small>${cat(v.categoria).em} ${cat(v.categoria).nome}</small></div>
      <button class="icona" data-preferito="${v.id}" aria-label="Preferito">${v.preferito ? '★' : '☆'}</button><button class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
    ${v.url ? `<div class="riga"><span><small>Sito</small><b>${esc(v.url)}</b></span><button class="icona piccola" data-sito="${v.id}" aria-label="Apri il sito">↗</button></div>` : ''}
    ${riga('Nome utente', v.utente, 'utente')}
    ${riga('Email', v.email, 'email')}
    ${riga('Password', v.password, 'password', `<button class="icona piccola" data-mostra="${v.id}" aria-label="Mostra">👁</button>`)}
    ${v.password ? `<div class="forzaRiga">${misuratore(v.password)}</div>` : ''}
    ${(v.campi ?? []).map((c, i) => `<div class="riga"><span><small>${esc(c.etichetta)}</small><b class="${segreto(c.etichetta) ? 'segreto' : ''}" id="campo${i}">${segreto(c.etichetta) ? '•'.repeat(Math.min(10, c.valore.length)) : esc(c.valore)}</b></span>
      ${segreto(c.etichetta) ? `<button class="icona piccola" data-mostra-campo="${v.id}:${i}" aria-label="Mostra">👁</button>` : ''}<button class="icona piccola" data-copia-campo="${v.id}:${i}" aria-label="Copia">⧉</button></div>`).join('')}
    ${v.note ? `<div class="riga note"><span><small>Note</small><p>${esc(v.note)}</p></span></div>` : ''}
    ${v.storico?.length ? `<details class="storico"><summary>Password precedenti (${v.storico.length})</summary>${v.storico.map((s, i) => `<div class="riga"><span><small>fino al ${data(s.fino)}</small><b class="segreto">${'•'.repeat(10)}</b></span><button class="icona piccola" data-copia-storico="${v.id}:${i}" aria-label="Copia">⧉</button></div>`).join('')}</details>` : ''}
    <p class="note piccola">Aggiunto il ${data(v.creata)}${v.modificata !== v.creata ? ` · modificato il ${data(v.modificata)}` : ''}${f.punti < 2 && v.password ? ' · ⚠️ password debole' : ''}</p>
    <div class="azioni"><button class="secondario" data-modifica="${v.id}">Modifica</button><button class="pericolo" data-elimina="${v.id}">Elimina</button></div>
  </div>`;
  if (!sheet.open) sheet.showModal();
}

/** I campi con PIN, PUK, codici o password restano nascosti finché non li mostri. */
const segreto = etichetta => /pin|puk|code|codic|cod\b|pass|pw|psw|cvv|cvc|otp|segret|chiave|key|risposta/i.test(etichetta);
const rigaCampo = (c = { etichetta: '', valore: '' }) => `<div class="rigaCampo"><input name="campoE" value="${esc(c.etichetta)}" placeholder="Nome (es. PIN)" autocomplete="off" spellcheck="false">
  <input name="campoV" value="${esc(c.valore)}" placeholder="Valore" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" class="icona piccola" data-togli-campo aria-label="Togli">✕</button></div>`;

let bozza = null;
function schedaModifica(id = null) {
  const v = id ? V.voci.find(x => x.id === id) : null;
  bozza = v ? { ...v } : { id: null, nome: '', url: '', utente: '', email: '', password: '', note: '', categoria: '', preferito: false };
  sheet.innerHTML = `<form class="scheda" id="formVoce" autocomplete="off">
    <div class="sTesta"><div><h2>${v ? 'Modifica account' : 'Nuovo account'}</h2></div><button type="button" class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
    <label class="campo"><span>App o sito *</span><input name="nome" value="${esc(bozza.nome)}" placeholder="es. Instagram" autocomplete="off" required></label>
    <label class="campo"><span>Indirizzo del sito</span><input name="url" value="${esc(bozza.url)}" placeholder="es. instagram.com" inputmode="url" autocapitalize="off" spellcheck="false"></label>
    <label class="campo"><span>Nome utente</span><input name="utente" value="${esc(bozza.utente)}" autocapitalize="off" spellcheck="false" autocomplete="off"></label>
    <label class="campo"><span>Email</span><input name="email" type="email" value="${esc(bozza.email)}" inputmode="email" autocapitalize="off" spellcheck="false" autocomplete="off"></label>
    <label class="campo"><span>Password</span><span class="conTasti"><input name="password" type="password" value="${esc(bozza.password)}" autocapitalize="off" spellcheck="false" autocomplete="new-password">
      <button type="button" class="icona piccola" data-occhio aria-label="Mostra">👁</button><button type="button" class="icona piccola oro" data-genera-qui aria-label="Genera">🎲</button></span></label>
    <div id="forzaForm">${misuratore(bozza.password)}</div>
    <div class="campo"><span>Altri campi (PIN, codici, numeri…)</span><div id="campiExtra">${(bozza.campi ?? []).map(rigaCampo).join('')}</div>
      <div class="chips aggiungi">${['PIN', 'PUK', 'Code', 'Numero', 'Codice fiscale', 'Altro'].map(e => `<button type="button" class="chip" data-aggiungi-campo="${e === 'Altro' ? '' : e}">＋ ${e}</button>`).join('')}</div></div>
    <label class="campo"><span>Categoria</span><select name="categoria">${CATEGORIE.map(c => `<option value="${c.id}" ${(bozza.categoria || indovinaCategoria(bozza.nome)) === c.id ? 'selected' : ''}>${c.em} ${c.nome}</option>`).join('')}</select></label>
    <label class="campo"><span>Note</span><textarea name="note" rows="3" placeholder="PIN, domande di sicurezza, codici di recupero…">${esc(bozza.note)}</textarea></label>
    <button class="primario" type="submit">Salva</button>
  </form>`;
  if (!sheet.open) sheet.showModal();
  if (!v) setTimeout(() => sheet.querySelector('[name=nome]')?.focus(), 50);
}
async function salvaVoce(form) {
  const d = Object.fromEntries(new FormData(form));
  const nome = d.nome.trim();
  if (!nome) return toast('Scrivi il nome dell\'app o del sito');
  const ora = Date.now(), v = bozza.id ? V.voci.find(x => x.id === bozza.id) : null;
  const fd = new FormData(form), etichette = fd.getAll('campoE'), valori = fd.getAll('campoV');
  const campi = etichette.map((e, i) => ({ etichetta: e.trim() || 'Campo', valore: valori[i] })).filter(c => c.valore.trim());
  const pulito = { nome, url: d.url.trim(), utente: d.utente.trim(), email: d.email.trim(), password: d.password, note: d.note.trim(), categoria: d.categoria, campi };
  if (v) {
    if (v.password && v.password !== pulito.password) v.storico = [{ password: v.password, fino: ora }, ...(v.storico ?? [])].slice(0, 5);
    const pwCambiata = v.password !== pulito.password;
    Object.assign(v, pulito, { modificata: ora });
    if (pwCambiata) v.pwData = ora;
  } else {
    V.voci.push({ id: crypto.randomUUID(), ...pulito, preferito: false, creata: ora, modificata: ora, pwData: ora, storico: [] });
  }
  await salvaVault();
  const id = v?.id ?? V.voci.at(-1).id;
  render();
  schedaVoce(id);
  toast(v ? 'Modifiche salvate' : 'Account salvato 🔐');
}

// ---------------------------------------------------------------- generatore
let ultimaGenerata = '';
function nuovaPassword() { const g = V.impostazioni.gen; return g.modo === 'frase' ? frase(Math.max(3, Math.round(g.lunghezza / 5))) : genera(g); }
function renderGeneratore() {
  if (!V) return;
  const g = V.impostazioni.gen;
  ultimaGenerata = nuovaPassword();
  const interruttore = (k, testo) => `<label class="interr"><input type="checkbox" data-gen="${k}" ${g[k] ? 'checked' : ''}><span></span>${testo}</label>`;
  app.innerHTML = `<header class="testa"><div class="titolo">${LOGO}<div><h1>Generatore</h1><small>password impossibili da indovinare</small></div></div></header>
    <div class="vetro generata"><code id="generata">${esc(ultimaGenerata)}</code><div id="forzaGen">${misuratore(ultimaGenerata)}</div>
      <div class="azioni"><button class="secondario" data-rigenera>↻ Un'altra</button><button class="primario" data-copia-generata>Copia</button></div></div>
    <div class="seg"><button data-modo="casuale" class="${g.modo !== 'frase' ? 'on' : ''}">Caratteri casuali</button><button data-modo="frase" class="${g.modo === 'frase' ? 'on' : ''}">Frase di parole</button></div>
    <div class="vetro">
      <label class="campo"><span>${g.modo === 'frase' ? 'Parole' : 'Lunghezza'}: <b id="lungTxt">${g.modo === 'frase' ? Math.max(3, Math.round(g.lunghezza / 5)) : g.lunghezza}</b></span><input type="range" min="${g.modo === 'frase' ? 15 : 8}" max="${g.modo === 'frase' ? 40 : 40}" step="${g.modo === 'frase' ? 5 : 1}" value="${g.lunghezza}" data-lung></label>
      ${g.modo === 'frase' ? '<p class="note">Parole a caso separate da trattini, con una maiuscola e un numero: facili da scrivere sul telefono e da ricordare.</p>'
        : `${interruttore('maiuscole', 'Maiuscole (A-Z)')}${interruttore('numeri', 'Numeri (0-9)')}${interruttore('simboli', 'Simboli (!@#…)')}${interruttore('evitaSimili', 'Evita caratteri che si confondono (l, 1, O, 0)')}`}
    </div>`;
}
function aggiornaGenerata() {
  ultimaGenerata = nuovaPassword();
  $('#generata').textContent = ultimaGenerata;
  $('#forzaGen').innerHTML = misuratore(ultimaGenerata);
}

// ---------------------------------------------------------------- salute delle password
function analisi() {
  const conPw = V.voci.filter(v => v.password);
  const deboli = conPw.filter(v => forza(v.password).punti < 2);
  const conteggio = new Map(); conPw.forEach(v => conteggio.set(v.password, (conteggio.get(v.password) ?? 0) + 1));
  const riusate = conPw.filter(v => conteggio.get(v.password) > 1);
  const vecchie = conPw.filter(v => Date.now() - (v.pwData ?? v.creata) > 365 * 86400000);
  const problemi = new Set([...deboli, ...riusate, ...vecchie].map(v => v.id));
  const punteggio = conPw.length ? Math.round(100 * (1 - problemi.size / conPw.length)) : 100;
  return { deboli, riusate, vecchie, punteggio, totale: conPw.length };
}
function renderSalute() {
  const a = analisi(), gruppo = (titolo, testo, lista, em) => `<h3>${em} ${titolo} <small>${lista.length}</small></h3>
    ${lista.length ? `<div class="lista">${lista.map(v => `<div class="voce" data-apri="${v.id}">${avatar(v)}<span class="vT"><b>${esc(v.nome)}</b><small>${esc(v.utente || v.email || '')}</small></span><span class="chev">›</span></div>`).join('')}</div>` : `<p class="note">${testo}</p>`}`;
  const giorni = V.impostazioni.ultimoBackup ? Math.floor((Date.now() - V.impostazioni.ultimoBackup) / 86400000) : null;
  app.innerHTML = `<header class="testa"><div class="titolo">${LOGO}<div><h1>Salute</h1><small>come stanno le tue password</small></div></div></header>
    <div class="vetro punteggio"><div class="anello" style="--p:${a.punteggio}"><b>${a.punteggio}</b><small>/100</small></div>
      <p>${!a.totale ? 'Aggiungi qualche account per vedere il punteggio.' : a.punteggio >= 90 ? 'Ottimo lavoro: le tue password sono in forma! 💪' : a.punteggio >= 60 ? 'Non male, ma qualche password va cambiata.' : 'Diverse password sono a rischio: cambiale con il generatore.'}</p></div>
    ${giorni == null || giorni > 30 ? `<div class="avviso">💾 ${giorni == null ? 'Non hai ancora fatto un backup.' : `Ultimo backup ${giorni} giorni fa.`} Se perdi il telefono o disinstalli l'app, senza backup le password sono perse. <button class="link" data-tab-vai="impostazioni">Fai un backup</button></div>` : ''}
    ${gruppo('Riutilizzate', 'Nessuna password ripetuta. Bene così!', a.riusate, '♻️')}
    ${gruppo('Deboli', 'Nessuna password debole.', a.deboli, '⚠️')}
    ${gruppo('Vecchie (più di un anno)', 'Tutte cambiate nell\'ultimo anno.', a.vecchie, '⏳')}
    <p class="note piccola">Se una password è uguale su più siti, quando uno di questi viene violato sono a rischio anche gli altri.</p>`;
}

// ---------------------------------------------------------------- impostazioni e backup
function renderImpostazioni() {
  if (!V) return;
  const s = V.impostazioni;
  app.innerHTML = `<header class="testa"><div class="titolo">${LOGO}<div><h1>Impostazioni</h1><small>versione ${APP_VERSION}</small></div></div></header>
    ${native ? `<h3>👆 Impronta digitale</h3>
      ${!native.biometricAvailable ? '<p class="note">Per sbloccare con l\'impronta serve la versione nuova dell\'app: tocca il pulsante viola in alto “Aggiorna l\'app” (se non lo vedi, chiudi e riapri Obsidian Key).</p>'
        : !native.biometricAvailable() ? '<p class="note">Registra prima un\'impronta nelle impostazioni del telefono (Sicurezza → Impronte digitali), poi torna qui.</p>'
        : native.biometricEnabled() ? `<div class="lista menu"><div class="voce"><span class="em">👆</span><span class="vT"><b>Sblocco con l'impronta attivo</b><small>all'apertura basta appoggiare il dito</small></span><button class="mini rosso" data-disattiva-impronta>Disattiva</button></div></div>`
        : `<div class="lista menu"><button class="voce" data-attiva-impronta><span class="em">👆</span><span class="vT"><b>Sblocca con l'impronta</b><small>niente più password a ogni apertura</small></span><span class="chev">›</span></button></div>`}
      <p class="note piccola">La password principale resta cifrata nell'hardware sicuro del telefono e si sblocca solo con un'impronta registrata. Se aggiungi un'impronta nuova, l'impronta si disattiva da sola per sicurezza.</p>` : ''}
    <h3>🔒 Blocco automatico</h3>
    <div class="seg">${[1, 2, 5, 10].map(m => `<button data-autoblocco="${m}" class="${s.autoBlocco === m ? 'on' : ''}">${m} min</button>`).join('')}</div>
    <p class="note">Dopo questo tempo senza toccare lo schermo la cassaforte si chiude. Si chiude anche se esci dall'app per più di 30 secondi.</p>
    <div class="lista menu">
      <button class="voce" data-blocca><span class="em">🔒</span><span class="vT"><b>Blocca adesso</b></span></button>
      <button class="voce" data-cambia-master><span class="em">🗝️</span><span class="vT"><b>Cambia la password principale</b></span><span class="chev">›</span></button>
    </div>
    <h3>📋 Importa</h3>
    <div class="lista menu">
      <button class="voce" data-importa-testo><span class="em">📝</span><span class="vT"><b>Importa da Samsung Notes</b><small>o da qualsiasi testo con le tue password</small></span><span class="chev">›</span></button>
    </div>
    <h3>💾 Backup</h3>
    <p class="note">Il backup è un file cifrato con la tua password principale: puoi salvarlo su Drive, mandartelo per email o tenerlo sul PC. Senza la password nessuno può leggerlo.
      ${s.ultimoBackup ? `<br>Ultimo backup: <b>${data(s.ultimoBackup)}</b>.` : '<br><b>Non hai ancora fatto un backup.</b>'}</p>
    <div class="lista menu">
      <button class="voce" data-esporta><span class="em">📤</span><span class="vT"><b>Salva il backup</b><small>file .okey</small></span><span class="chev">›</span></button>
      <button class="voce" data-importa><span class="em">📥</span><span class="vT"><b>Ripristina da un backup</b><small>anche da un altro telefono</small></span><span class="chev">›</span></button>
    </div>
    <h3>🛡️ Sicurezza</h3>
    <p class="note">Tutto resta su questo telefono, cifrato con AES-256-GCM e una chiave ricavata dalla password principale (PBKDF2, ${ITERAZIONI.toLocaleString('it-IT')} passaggi). La password principale non viene mai salvata. Niente account, niente server: l'app non invia i tuoi dati da nessuna parte.</p>
    <div class="lista menu"><button class="voce rossa" data-cancella-tutto><span class="em">🗑️</span><span class="vT"><b>Cancella tutto</b><small>elimina la cassaforte da questo telefono</small></span></button></div>`;
}
async function esporta() {
  await salvaVault();
  V.impostazioni.ultimoBackup = Date.now();
  await salvaVault();
  const nome = `obsidian-key-backup-${oggi()}.okey`, testo = JSON.stringify(busta);
  if (native?.shareFile) { if (!native.shareFile(nome, 'application/json', testo)) toast('Backup non riuscito'); else toast('Backup salvato in Download/ObsidianKey'); }
  else {
    const file = new File([testo], nome, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Backup Obsidian Key' }); } catch { /* annullato */ } }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  }
  render();
}
// ---------------------------------------------------------------- importazione da una nota (Samsung Notes o altro testo)
let trovate = [];
function schedaImportaTesto() {
  sheet.innerHTML = `<div class="scheda"><div class="sTesta"><div><h2>Importa da una nota</h2><small>Samsung Notes, Keep, un file di testo…</small></div><button class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
    <ol class="passi">
      <li>Apri la nota in Samsung Notes, tieni premuto sul testo e scegli <b>Seleziona tutto</b>, poi <b>Copia</b>.</li>
      <li>Torna qui, tieni premuto nel riquadro e scegli <b>Incolla</b>.</li>
    </ol>
    <label class="campo"><span>Testo della nota</span><textarea id="testoImport" rows="9" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Instagram&#10;user: mario.rossi&#10;pw: ••••••&#10;&#10;Netflix - mario@gmail.com - ••••••"></textarea></label>
    <p class="note">Va bene quasi ogni formato: un account per blocco (nome, poi utente e password su righe diverse) oppure un account per riga, separato da trattini o barre. Prima di salvare potrai controllare tutto.</p>
    <div class="azioni"><button class="secondario" data-file-testo>📄 Scegli un file .txt</button><button class="primario" data-analizza>Analizza</button></div>
  </div>`;
  if (!sheet.open) sheet.showModal();
}
function analizza(testo) {
  trovate = analizzaTesto(testo);
  if (!trovate.length) return toast('Non ho trovato account in questo testo');
  const chiave = v => `${v.nome}|${v.utente}|${v.email}`.toLowerCase();
  const esistenti = new Set(V.voci.map(chiave));
  trovate.forEach(v => { v.doppione = esistenti.has(chiave(v)); });
  const campo = (i, k, etichetta, extra = '') => `<label><small>${etichetta}</small><input data-imp="${i}:${k}" value="${esc(trovate[i][k])}" autocomplete="off" autocapitalize="off" spellcheck="false" ${extra}></label>`;
  sheet.innerHTML = `<div class="scheda"><div class="sTesta"><div><h2>${trovate.length} account trovati</h2><small>controlla e correggi prima di salvare</small></div><button class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
    <div class="anteprima">${trovate.map((v, i) => `<div class="imp ${v.doppione ? 'doppio' : ''}">
      <label class="impTesta"><input type="checkbox" data-imp-scegli="${i}" ${v.doppione ? '' : 'checked'}>${avatar(v)}<b>${esc(v.nome)}</b>${v.doppione ? '<small>già presente</small>' : !v.password ? '<small class="manca">senza password</small>' : ''}</label>
      <div class="impCampi">${campo(i, 'nome', 'Nome')}${campo(i, 'utente', 'Utente')}${campo(i, 'email', 'Email', 'inputmode="email"')}${campo(i, 'password', 'Password')}
        ${v.campi.map((c, j) => `<label><small>${esc(c.etichetta)}</small><input data-impc="${i}:${j}" value="${esc(c.valore)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`).join('')}</div>
      ${v.note ? `<p class="note piccola">Note: ${esc(v.note)}</p>` : ''}</div>`).join('')}</div>
    <button class="primario" data-salva-import>Salva gli account scelti</button>
    <p class="note piccola">Dopo l'importazione cancella la nota da Samsung Notes (e dal suo cestino): lì le password non sono protette.</p>
  </div>`;
  aggiornaContoImport();
}
function aggiornaContoImport() {
  const n = sheet.querySelectorAll('[data-imp-scegli]:checked').length, b = sheet.querySelector('[data-salva-import]');
  if (b) { b.textContent = n ? `Salva ${n} ${n === 1 ? 'account' : 'account'}` : 'Scegli almeno un account'; b.disabled = !n; }
}
async function salvaImport() {
  const ora = Date.now();
  let n = 0;
  trovate.forEach((v, i) => {
    if (!sheet.querySelector(`[data-imp-scegli="${i}"]`)?.checked) return;
    const val = k => sheet.querySelector(`[data-imp="${i}:${k}"]`)?.value.trim() ?? '';
    const nome = val('nome'); if (!nome) return;
    const campi = v.campi.map((c, j) => ({ etichetta: c.etichetta, valore: sheet.querySelector(`[data-impc="${i}:${j}"]`)?.value ?? c.valore })).filter(c => c.valore.trim());
    V.voci.push({ id: crypto.randomUUID(), nome, url: v.url, utente: val('utente'), email: val('email'), password: sheet.querySelector(`[data-imp="${i}:password"]`).value, note: v.note, campi,
      categoria: indovinaCategoria(`${nome} ${v.url}`), preferito: false, creata: ora, modificata: ora, pwData: ora, storico: [] });
    n++;
  });
  trovate = [];
  await salvaVault();
  sheet.close(); tab = 'cassaforte'; filtro = 'tutte'; render();
  toast(`${n} account importati 🔐 Ora fai un backup e cancella la nota`);
}

let bustaImport = null;
async function leggiBackup(file) {
  try {
    const b = JSON.parse(await file.text());
    if (b?.app !== 'obsidian-key') throw new Error();
    bustaImport = b;
    sheet.innerHTML = `<div class="scheda"><div class="sTesta"><div><h2>Ripristina backup</h2><small>${esc(file.name)}</small></div><button class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
      <label class="campo"><span>Password principale del backup</span><input type="password" id="pwImport" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <p class="note">È la password principale che usavi quando hai fatto il backup.</p>
      <div class="azioni"><button class="secondario" data-ripristina="unisci">Aggiungi ai miei</button><button class="primario" data-ripristina="sostituisci">Sostituisci tutto</button></div></div>`;
    if (!sheet.open) sheet.showModal();
  } catch { toast('Non è un backup di Obsidian Key'); }
}
async function ripristina(modo) {
  const pw = $('#pwImport').value;
  try {
    const r = await decifra(bustaImport, pw);
    const voci = r.oggetto.voci ?? [];
    if (modo === 'sostituisci') {
      if (!confirm(`Sostituire i tuoi ${V.voci.length} account con i ${voci.length} del backup?`)) return;
      V.voci = voci;
    } else {
      const chiave = v => `${v.nome}|${v.utente}|${v.email}`.toLowerCase();
      const esistenti = new Set(V.voci.map(chiave));
      const nuove = voci.filter(v => !esistenti.has(chiave(v))).map(v => ({ ...v, id: crypto.randomUUID() }));
      V.voci.push(...nuove);
      toast(`${nuove.length} account aggiunti`);
    }
    await salvaVault(); bustaImport = null; sheet.close(); tab = 'cassaforte'; render();
    if (modo === 'sostituisci') toast(`Ripristinati ${voci.length} account`);
  } catch (e) { toast(e.message === 'password' ? 'Password del backup sbagliata' : 'Backup non leggibile'); }
}
function schedaCambiaMaster() {
  sheet.innerHTML = `<div class="scheda"><div class="sTesta"><div><h2>Cambia la password principale</h2></div><button class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
    <label class="campo"><span>Password attuale</span><input type="password" id="mOld" autocomplete="current-password" autocapitalize="off" spellcheck="false"></label>
    <label class="campo"><span>Nuova password</span><input type="password" id="mNew" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
    <div id="forzaNew">${misuratore('')}</div>
    <label class="campo"><span>Ripeti la nuova</span><input type="password" id="mNew2" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
    <p class="note">I backup fatti prima resteranno apribili solo con la password vecchia: dopo il cambio fanne uno nuovo.</p>
    <button class="primario" data-salva-master>Cambia</button></div>`;
  sheet.showModal();
}
async function cambiaMaster() {
  const vecchia = $('#mOld').value, n1 = $('#mNew').value, n2 = $('#mNew2').value;
  try { await decifra(busta, vecchia); } catch { return toast('Password attuale sbagliata'); }
  if (n1.length < 8 || forza(n1).punti < 2) return toast('La nuova password è troppo facile');
  if (n1 !== n2) return toast('Le due password nuove non coincidono');
  const btn = $('[data-salva-master]'); btn.disabled = true; btn.textContent = 'Cifro di nuovo…';
  const sale = casuali(16);
  sessione = { chiave: await chiaveDa(n1, sale), sale, iter: ITERAZIONI };
  await salvaVault();
  sheet.close(); toast('Password principale cambiata. Ricordati di fare un nuovo backup');
  if (native?.biometricEnabled?.()) native.biometricEnroll(n1);   // l'impronta deve conoscere la password nuova
}

// ---------------------------------------------------------------- disegno e tocchi
function render() {
  if (!V) return;
  if (!sessione) return;
  for (const b of nav.querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === tab);
  ({ cassaforte: renderCassaforte, generatore: renderGeneratore, salute: renderSalute, impostazioni: renderImpostazioni })[tab]();
}
document.addEventListener('click', async e => {
  const on = s => e.target.closest(s);
  let el;
  if (on('[data-crea]')) return crea();
  if (on('[data-sblocca]')) return sblocca();
  if (on('[data-impronta]')) { if (!sessione) native?.biometricUnlock?.(); return; }
  if (!sessione) return;
  if (on('[data-attiva-impronta]')) {
    sheet.innerHTML = `<div class="scheda"><div class="sTesta"><div><h2>Sblocco con l'impronta</h2></div><button class="icona" data-chiudi aria-label="Chiudi">✕</button></div>
      <p class="note">Scrivi la password principale un'ultima volta, poi appoggia il dito sul sensore.</p>
      <label class="campo"><span>Password principale</span><input type="password" id="pwImpronta" autocomplete="current-password" autocapitalize="off" spellcheck="false"></label>
      <button class="primario" data-conferma-impronta>Continua</button></div>`;
    sheet.showModal(); setTimeout(() => $('#pwImpronta')?.focus(), 50); return;
  }
  if (on('[data-conferma-impronta]')) {
    const pw = $('#pwImpronta').value;
    try { await decifra(busta, pw); } catch { toast('Password principale sbagliata'); return; }
    sheet.close(); native.biometricEnroll(pw); return;
  }
  if (on('[data-disattiva-impronta]')) { native?.biometricDisable?.(); toast('Sblocco con l\'impronta disattivato'); renderImpostazioni(); return; }
  if (on('[data-chiudi]')) { sheet.close(); return; }
  if ((el = on('#nav button'))) { tab = el.dataset.tab; render(); scrollTo(0, 0); return; }
  if ((el = on('[data-tab-vai]'))) { tab = el.dataset.tabVai; render(); scrollTo(0, 0); return; }
  if (on('[data-blocca]')) return blocca();
  if ((el = on('[data-filtro]'))) { filtro = el.dataset.filtro; renderCassaforte(); return; }
  if ((el = on('[data-copia]'))) {
    e.stopPropagation();
    const [id, campo] = el.dataset.copia.split(':'), v = V.voci.find(x => x.id === id);
    return copia(v?.[campo], { password: 'Password', utente: 'Nome utente', email: 'Email' }[campo]);
  }
  if ((el = on('[data-copia-campo]'))) {
    e.stopPropagation();
    const [id, i] = el.dataset.copiaCampo.split(':'), c = V.voci.find(x => x.id === id)?.campi?.[+i];
    return copia(c?.valore, c?.etichetta);
  }
  if ((el = on('[data-mostra-campo]'))) {
    const [id, i] = el.dataset.mostraCampo.split(':'), c = V.voci.find(x => x.id === id)?.campi?.[+i], b = $(`#campo${i}`);
    if (!c || !b) return;
    const nascondi = () => { b.textContent = '•'.repeat(Math.min(10, c.valore.length)); delete b.dataset.vista; };
    if (b.dataset.vista) nascondi(); else { b.textContent = c.valore; b.dataset.vista = '1'; setTimeout(() => { if (b.isConnected && b.dataset.vista) nascondi(); }, 15000); }
    return;
  }
  if ((el = on('[data-aggiungi-campo]'))) {
    $('#campiExtra').insertAdjacentHTML('beforeend', rigaCampo({ etichetta: el.dataset.aggiungiCampo, valore: '' }));
    const righe = $('#campiExtra').querySelectorAll('.rigaCampo'), ultima = righe[righe.length - 1];
    (el.dataset.aggiungiCampo ? ultima.querySelector('[name=campoV]') : ultima.querySelector('[name=campoE]')).focus();
    return;
  }
  if ((el = on('[data-togli-campo]'))) { el.closest('.rigaCampo').remove(); return; }
  if ((el = on('[data-copia-storico]'))) { const [id, i] = el.dataset.copiaStorico.split(':'); return copia(V.voci.find(x => x.id === id)?.storico?.[+i]?.password, 'Password precedente'); }
  if ((el = on('[data-mostra]'))) {
    const v = V.voci.find(x => x.id === el.dataset.mostra), b = $('#pwVista');
    if (b.dataset.vista) { b.textContent = '•'.repeat(Math.min(14, v.password.length)); delete b.dataset.vista; }
    else { b.textContent = v.password; b.dataset.vista = '1'; setTimeout(() => { if (b.isConnected && b.dataset.vista) { b.textContent = '•'.repeat(Math.min(14, v.password.length)); delete b.dataset.vista; } }, 15000); }
    return;
  }
  if ((el = on('[data-sito]'))) return apriSito(V.voci.find(x => x.id === el.dataset.sito)?.url);
  if ((el = on('[data-preferito]'))) { const v = V.voci.find(x => x.id === el.dataset.preferito); v.preferito = !v.preferito; await salvaVault(); schedaVoce(v.id); render(); return; }
  if (on('[data-nuova]')) return schedaModifica();
  if ((el = on('[data-modifica]'))) return schedaModifica(el.dataset.modifica);
  if ((el = on('[data-elimina]'))) {
    const v = V.voci.find(x => x.id === el.dataset.elimina);
    if (!confirm(`Eliminare "${v.nome}"? Non si può annullare.`)) return;
    V.voci = V.voci.filter(x => x !== v); await salvaVault(); sheet.close(); render(); toast('Account eliminato'); return;
  }
  if (on('[data-occhio]')) { const i = sheet.querySelector('[name=password]'); i.type = i.type === 'password' ? 'text' : 'password'; return; }
  if (on('[data-genera-qui]')) { const i = sheet.querySelector('[name=password]'); i.value = nuovaPassword(); i.type = 'text'; $('#forzaForm').innerHTML = misuratore(i.value); return; }
  if ((el = on('[data-apri]'))) return schedaVoce(el.dataset.apri);
  if (on('[data-rigenera]')) return aggiornaGenerata();
  if (on('[data-copia-generata]')) return copia(ultimaGenerata, 'Password');
  if ((el = on('[data-modo]'))) { V.impostazioni.gen.modo = el.dataset.modo; if (el.dataset.modo === 'frase') V.impostazioni.gen.lunghezza = Math.max(15, Math.round(V.impostazioni.gen.lunghezza / 5) * 5); await salvaVault(); renderGeneratore(); return; }
  if ((el = on('[data-autoblocco]'))) { V.impostazioni.autoBlocco = +el.dataset.autoblocco; await salvaVault(); renderImpostazioni(); return; }
  if (on('[data-cambia-master]')) return schedaCambiaMaster();
  if (on('[data-salva-master]')) return cambiaMaster();
  if (on('[data-esporta]')) return esporta();
  if (on('[data-importa]')) { $('#fileBackup').value = ''; $('#fileBackup').click(); return; }
  if (on('[data-importa-testo]')) return schedaImportaTesto();
  if (on('[data-file-testo]')) { $('#fileTesto').value = ''; $('#fileTesto').click(); return; }
  if (on('[data-analizza]')) { const t = $('#testoImport'); const testo = t.value; t.value = ''; return analizza(testo); }
  if (on('[data-salva-import]')) return salvaImport();
  if ((el = on('[data-ripristina]'))) return ripristina(el.dataset.ripristina);
  if (on('[data-cancella-tutto]')) {
    const s = prompt('Per cancellare tutta la cassaforte da questo telefono scrivi CANCELLA. Senza un backup le password sono perse per sempre.');
    if (s?.trim().toUpperCase() !== 'CANCELLA') return;
    localStorage.removeItem(KEY); native?.biometricDisable?.(); busta = null; sessione = null; V = null; sheet.close(); schermataBenvenuto(); return;
  }
});
document.addEventListener('submit', e => { if (e.target.id === 'formVoce') { e.preventDefault(); salvaVoce(e.target); } });
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'pwSblocca') sblocca();
  if (e.target.id === 'pw2') crea();
});
document.addEventListener('input', async e => {
  const t = e.target;
  if (t.id === 'pw1') $('#forzaPw1').innerHTML = misuratore(t.value);
  if (t.id === 'mNew') $('#forzaNew').innerHTML = misuratore(t.value);
  if (!sessione) return;
  if (t.id === 'cerca') { cerca = t.value; renderLista(); }
  if (t.name === 'password' && t.closest('#formVoce')) $('#forzaForm').innerHTML = misuratore(t.value);
  if (t.name === 'nome' && t.closest('#formVoce') && !bozza.id) { const s = t.form.categoria; s.value = indovinaCategoria(t.value); }
  if (t.matches('[data-lung]')) {
    V.impostazioni.gen.lunghezza = +t.value;
    $('#lungTxt').textContent = V.impostazioni.gen.modo === 'frase' ? Math.max(3, Math.round(+t.value / 5)) : t.value;
    aggiornaGenerata();
  }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'fileBackup' && t.files[0] && sessione) return leggiBackup(t.files[0]);
  if (t.id === 'fileTesto' && t.files[0] && sessione) { const testo = await t.files[0].text(); t.value = ''; return analizza(testo); }
  if (t.matches('[data-imp-scegli]')) return aggiornaContoImport();
  if (t.matches('[data-gen]')) {
    V.impostazioni.gen[t.dataset.gen] = t.checked;
    if (!['maiuscole', 'numeri', 'simboli'].some(k => V.impostazioni.gen[k])) { V.impostazioni.gen.maiuscole = true; renderGeneratore(); }
    else aggiornaGenerata();
    await salvaVault();
  }
  if (t.matches('[data-lung]')) await salvaVault();
});

// ---------------------------------------------------------------- blocco automatico
let ultimaAttivita = Date.now(), nascostaDa = 0;
const attivita = () => { ultimaAttivita = Date.now(); };
for (const ev of ['pointerdown', 'keydown', 'scroll', 'input']) document.addEventListener(ev, attivita, { passive: true });
setInterval(() => { if (sessione && Date.now() - ultimaAttivita > V.impostazioni.autoBlocco * 60000) blocca('Bloccata per inattività'); }, 5000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { nascostaDa = Date.now(); return; }
  if (sessione && nascostaDa && Date.now() - nascostaDa > 30000) blocca();
  if (!sessione) controllaVersione();
});
/** Tasto Indietro di Android: chiude la finestra aperta, poi torna alla cassaforte. */
window.appBack = () => {
  if (sheet.open) { sheet.close(); return true; }
  if (sessione && tab !== 'cassaforte') { tab = 'cassaforte'; render(); return true; }
  return false;
};

// ---------------------------------------------------------------- aggiornamenti
async function controllaVersione() {
  if (sessione || APP_VERSION === 'dev') return;   // mai mentre la cassaforte è aperta
  try { const v = (await (await fetch('version.txt', { cache: 'no-store' })).text()).trim(); if (v && v !== APP_VERSION) location.reload(); } catch { /* offline */ }
}
setInterval(controllaVersione, 120000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
let apkNuovo = null;
const piuNuova = (a, b) => { const pa = a.split('.').map(Number), pb = b.split('.').map(Number); for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0); return false; };
async function controllaApk() {
  if (!native?.appVersion) return;
  try {
    const rel = await (await fetch('https://api.github.com/repos/Gavao/obsidian-key/releases/latest')).json();
    const v = rel.tag_name?.replace(/^v/, ''), file = rel.assets?.find(a => a.name.endsWith('.apk'));
    apkNuovo = v && file && piuNuova(v, native.appVersion()) ? { v, url: file.browser_download_url } : null;
    const b = $('#aggiornaApk'); b.hidden = !apkNuovo; if (apkNuovo) b.textContent = `⬆️ Aggiorna l'app alla versione ${apkNuovo.v}`;
  } catch { /* offline */ }
}
$('#aggiornaApk').addEventListener('click', () => { if (apkNuovo) { native.installUpdate(apkNuovo.url); toast('Download in corso: al termine si apre l\'installazione'); } });

// avvio
if (busta) schermataBlocco(); else schermataBenvenuto();
controllaApk();
