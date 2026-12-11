// Importazione da testo libero (es. una nota di Samsung Notes copiata e incollata): riconosce gli account
// scritti nei modi più comuni. Tutto avviene sul telefono; il testo incollato non viene salvato.
//
// Formati riconosciuti:
//   Account Instagram             Instagram - pippo - Segreta123      Instagram: pippo / Segreta123
//   Nome utente: pippo            Netflix | mario@gmail.com | abc     Gmail mario@gmail.com Segreta123
//   Password: Segreta123
//   Pin: 12345                    (blocchi separati da una riga vuota, oppure un account per riga)
//
// Le righe "Etichetta: valore" che non sono email, utente, password, sito o note (Pin, Code, Puk, Numero, CF,
// Carta…) diventano campi in più dell'account, con la loro etichetta così com'è scritta.

const ETICHETTE = [
  ['email', /^(e-?mail|mail|posta|indirizzo e-?mail)$/i],
  ['password', /^(password|passw|pass|pw|pwd|psw|psswd|passwd|parola d'ordine|pass word|pswd)$/i],
  ['utente', /^(user|username|user name|utente|nome utente|nomeutente|login|id|user ?id|nick|nickname|codice cliente)$/i],
  ['url', /^(sito|url|link|web|site|website)$/i],
  ['nome', /^(nome|app|servizio|applicazione)$/i],
  ['note', /^(note|nota)$/i],
];
const SEP_ETICHETTA = /^\s*([A-Za-zÀ-ÿ0-9'. -]{1,30}?)\s*[:=]\s*(.*)$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const URL = /^(https?:\/\/|www\.)\S+$|^[a-z0-9-]+(\.[a-z0-9-]+)*\.(it|com|net|org|eu|io|app|tv|me|info|gov|edu)(\/\S*)?$/i;
const pulisci = s => s.replace(/^[\s•·\-–—*>#]+/, '').replace(/[\s,;|]+$/, '').trim();
/** "Account Università:" → "Università". */
export const pulisciNome = n => n.replace(/^\s*account\s+/i, '').replace(/[\s:=]+$/, '').trim();

/** "www.zalando.it" → "Zalando". */
const nomeDa = sito => { const d = sito.replace(/^(https?:\/\/)?(www\.)?/i, '').split(/[./]/)[0]; return d.charAt(0).toUpperCase() + d.slice(1); };
function tipoEtichetta(e) { const t = ETICHETTE.find(([, re]) => re.test(e.trim())); return t?.[0] ?? null; }
const etichettaVera = (m) => m && !/^https?$/i.test(m[1].trim()) && m[2].trim() !== '';

/** Mette un valore senza etichetta nel campo più probabile. */
function assegna(v, valore) {
  valore = valore.trim();
  if (!valore) return;
  if (!v.email && EMAIL.test(valore) && valore.match(EMAIL)[0] === valore) { v.email = valore; return; }
  if (!v.url && URL.test(valore)) { v.url = valore.replace(/^https?:\/\//i, ''); return; }
  if (!v.nome) { if (v.url) v.nome = nomeDa(v.url); else { v.nome = valore; return; } }
  if (!v.password && (v.email || v.utente)) { v.password = valore; return; }   // c'è già chi accede: ora la password
  if (!v.utente && !looksLikePassword(valore)) { v.utente = valore; return; }
  if (!v.password) { v.password = valore; return; }
  v.note = v.note ? `${v.note}\n${valore}` : valore;
}
/** Una parola con cifre e lettere miste o simboli sembra più una password che un nome utente. */
function looksLikePassword(s) {
  const classi = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(re => re.test(s)).length;
  return classi >= 3 || (classi >= 2 && /[^A-Za-z0-9._@-]/.test(s));
}

/** Righe che descrivono un account (con o senza etichette) → voce. */
function daRighe(righe) {
  const v = { nome: '', url: '', utente: '', email: '', password: '', note: '', campi: [] };
  righe.forEach((riga, i) => {
    const r = pulisci(riga);
    if (!r) return;
    const m = r.match(SEP_ETICHETTA), tipo = m && tipoEtichetta(m[1]);
    // in un blocco la prima riga è il nome (anche "Account Università:"), a meno che non sia già un campo
    if (righe.length > 1 && !v.nome && (i === 0 || !etichettaVera(m)) && !(tipo && tipo !== 'nome' && etichettaVera(m))) {
      v.nome = tipo === 'nome' && etichettaVera(m) ? m[2].trim() : r;
      return;
    }
    if (etichettaVera(m) && (tipo || righe.length > 1)) {
      const etichetta = m[1].trim(), val = m[2].trim();
      if (tipo === 'note') v.note = v.note ? `${v.note}\n${val}` : val;
      else if (tipo && !v[tipo]) v[tipo] = tipo === 'url' ? val.replace(/^https?:\/\//i, '') : val;
      else v.campi.push({ etichetta: etichetta.charAt(0).toUpperCase() + etichetta.slice(1), valore: val });
      return;
    }
    // riga singola "Nome: utente / password" oppure "Nome: utente password"
    if (etichettaVera(m) && !v.nome) {
      v.nome = m[1].trim();
      for (const pezzo of dividi(m[2])) assegna(v, pezzo);
      return;
    }
    for (const pezzo of dividi(r)) assegna(v, pezzo);
  });
  v.nome = pulisciNome(v.nome);
  return v;
}
/** Divide una riga nei suoi pezzi: trattini, barre, punto e virgola, tabulazioni o spazi multipli. */
function dividi(r) {
  const forti = r.split(/\s+[-–—|/]\s+|\s*\|\s*|\s*;\s*|\t+|\s{2,}/).map(s => s.trim()).filter(Boolean);
  if (forti.length > 1) return forti;
  return r.split(/\s+/).filter(Boolean);   // "Gmail mario@gmail.com Segreta123"
}

/** Testo libero → elenco di account trovati. */
export function analizzaTesto(testo) {
  const righe = testo.replace(/\r/g, '').replace(/ /g, ' ').split('\n');
  const blocchi = [];
  let corrente = [];
  for (const r of righe) {
    if (!r.trim()) { if (corrente.length) blocchi.push(corrente); corrente = []; } else corrente.push(r);
  }
  if (corrente.length) blocchi.push(corrente);
  const voci = [];
  for (const b of blocchi) {
    const conEtichette = b.filter(r => etichettaVera(pulisci(r).match(SEP_ETICHETTA))).length;
    // blocco "a righe" (nome + campi) oppure elenco con un account per riga
    const perRiga = b.length === 1 || (!conEtichette && b.every(r => dividi(pulisci(r)).length >= 2));
    if (perRiga) for (const r of b) voci.push(daRighe([r]));
    else voci.push(daRighe(b));
  }
  for (const v of voci) {   // senza nome: lo si ricava dal sito o dall'email
    if (!v.nome && (v.url || v.email)) {
      const dominio = (v.url || v.email.split('@')[1]).replace(/^www\./, '').split(/[./]/)[0];
      v.nome = dominio.charAt(0).toUpperCase() + dominio.slice(1);
    }
  }
  return voci.filter(v => v.nome && (v.password || v.utente || v.email || v.campi.length));
}
