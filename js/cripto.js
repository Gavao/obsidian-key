// Cifratura della cassaforte con le funzioni crittografiche del browser (Web Crypto), niente librerie esterne.
// Dalla password principale si ricava una chiave AES-256 con PBKDF2-SHA256 (600.000 passaggi, sale casuale);
// i dati si cifrano con AES-GCM e un vettore casuale nuovo a ogni salvataggio. La chiave non lascia mai la memoria
// e non è esportabile: senza la password principale i dati salvati sono illeggibili, anche per chi li copia.

export const ITERAZIONI = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();

const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const casuali = n => crypto.getRandomValues(new Uint8Array(n));

/** Chiave AES dalla password principale e dal sale. */
export async function chiaveDa(password, sale, iterazioni = ITERAZIONI) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sale, iterations: iterazioni },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Busta cifrata: tutto ciò che serve per riaprirla con la password (tranne la password). */
export async function cifra(chiave, sale, oggetto, iterazioni = ITERAZIONI) {
  const iv = casuali(12);
  const dati = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chiave, enc.encode(JSON.stringify(oggetto))));
  return { app: 'obsidian-key', v: 1, kdf: { alg: 'PBKDF2-SHA256', iter: iterazioni, sale: b64(sale) }, iv: b64(iv), dati: b64(dati) };
}

/** Apre una busta: restituisce { oggetto, chiave, sale } oppure lancia un errore se la password è sbagliata. */
export async function decifra(busta, password) {
  if (busta?.app !== 'obsidian-key' || !busta.kdf) throw new Error('formato');
  const sale = unb64(busta.kdf.sale), iter = busta.kdf.iter;
  const chiave = await chiaveDa(password, sale, iter);
  let chiaro;
  try {
    chiaro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(busta.iv) }, chiave, unb64(busta.dati));
  } catch {
    throw new Error('password');
  }
  return { oggetto: JSON.parse(dec.decode(chiaro)), chiave, sale, iter };
}

// ---------------------------------------------------------------- generatore e forza delle password
const GRUPPI = {
  minuscole: 'abcdefghijklmnopqrstuvwxyz',
  maiuscole: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numeri: '0123456789',
  simboli: '!@#$%&*?-_=+.:;',
};
const SIMILI = /[Il1O0o]/g;

/** Numero casuale uniforme in [0, n) senza sbilanciamenti. */
function intero(n) {
  const max = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= max);
  return buf[0] % n;
}

/** Password casuale: almeno un carattere per ogni gruppo scelto. */
export function genera({ lunghezza = 18, maiuscole = true, numeri = true, simboli = true, evitaSimili = true } = {}) {
  const scelti = ['minuscole', maiuscole && 'maiuscole', numeri && 'numeri', simboli && 'simboli'].filter(Boolean)
    .map(g => (evitaSimili ? GRUPPI[g].replace(SIMILI, '') : GRUPPI[g]));
  const tutti = scelti.join('');
  const out = scelti.map(g => g[intero(g.length)]);
  while (out.length < lunghezza) out.push(tutti[intero(tutti.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = intero(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

const PAROLE = ('ambra ancora aquila arancia argento astro balena barca bosco brezza cactus calamita cammino candela cascata castello cielo cigno cometa conchiglia corallo cristallo delfino duna eclissi edera falco faro farfalla fenice fiume foresta fragola fulmine galassia gelso geyser giada ginepro girasole gufo iceberg isola lampo lanterna lava leone limone luna lupo magnolia marea melograno meteora miele mirtillo montagna muschio nebbia neve nuvola oasi ombra onda orchidea orso ossidiana pagoda palma panda pepe perla pianeta pino pioggia polvere prisma quarzo radice razzo riccio rubino salvia scoglio sentiero smeraldo sole sorgente stella tempesta tigre topazio torre tramonto trifoglio tuono uragano valle vela velluto vento vetro vulcano zaffiro zenzero').split(' ');
/** Frase segreta: parole a caso più un numero, facile da ricordare e da scrivere sul telefono. */
export function frase(n = 4) {
  const p = [];
  while (p.length < n) { const w = PAROLE[intero(PAROLE.length)]; if (!p.includes(w)) p.push(w); }
  const i = intero(n);
  p[i] = p[i].replace(/^./, c => c.toUpperCase());
  return `${p.join('-')}-${intero(90) + 10}`;
}

/** Forza approssimativa: { punti 0-4, testo, bit }. */
export function forza(pw) {
  if (!pw) return { punti: 0, testo: 'Vuota', bit: 0 };
  let alfabeto = 0;
  if (/[a-z]/.test(pw)) alfabeto += 26;
  if (/[A-Z]/.test(pw)) alfabeto += 26;
  if (/[0-9]/.test(pw)) alfabeto += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) alfabeto += 20;
  let bit = pw.length * Math.log2(Math.max(alfabeto, 2));
  if (/^(.)\1+$/.test(pw) || /^(?:123|abc|qwe|password|ciao|admin)/i.test(pw)) bit = Math.min(bit, 20);
  if (/^[a-z]+-[a-z]+/i.test(pw) && pw.split('-').length >= 4) bit = Math.max(bit, pw.split('-').length * 6.8 + 6);   // frase segreta
  const punti = bit < 35 ? 0 : bit < 50 ? 1 : bit < 65 ? 2 : bit < 85 ? 3 : 4;
  return { punti, testo: ['Debolissima', 'Debole', 'Discreta', 'Forte', 'Fortissima'][punti], bit: Math.round(bit) };
}
