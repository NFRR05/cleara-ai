import sharp from 'sharp';

/** Larghezza a cui si confrontano le immagini: basta per i contorni principali, ed è veloce. */
const LARGHEZZA = 256;
/** Tolleranza in pixel: piccoli spostamenti dei contorni non contano. */
const TOLLERANZA = 2;

async function gradienti(immagine: Buffer, larghezza: number, altezza: number): Promise<Float32Array> {
  const { data } = await sharp(immagine)
    .greyscale()
    .resize(larghezza, altezza, { fit: 'fill' })
    .blur(0.8)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const g = new Float32Array(larghezza * altezza);
  for (let y = 1; y < altezza - 1; y++) {
    for (let x = 1; x < larghezza - 1; x++) {
      const i = y * larghezza + x;
      const p = (dx: number, dy: number) => data[i + dy * larghezza + dx];
      // Operatore di Sobel
      const gx = -p(-1, -1) - 2 * p(-1, 0) - p(-1, 1) + p(1, -1) + 2 * p(1, 0) + p(1, 1);
      const gy = -p(-1, -1) - 2 * p(0, -1) - p(1, -1) + p(-1, 1) + 2 * p(0, 1) + p(1, 1);
      g[i] = Math.hypot(gx, gy);
    }
  }
  return g;
}

/**
 * Tiene come contorni solo i bordi netti: almeno il 10% di pixel più forti, e comunque sopra
 * il 30% dei bordi più marcati dell'immagine. Così rumore e piccole texture non contano,
 * e un cambio di luce (che scala tutti i gradienti) sposta poco la soglia.
 */
function contorni(g: Float32Array): Uint8Array {
  const ordinati = Float32Array.from(g).sort();
  const quantile = (f: number) => ordinati[Math.min(ordinati.length - 1, Math.floor(ordinati.length * f))];
  const soglia = Math.max(quantile(0.9), 0.3 * quantile(0.995), 20);
  const b = new Uint8Array(g.length);
  for (let i = 0; i < g.length; i++) b[i] = g[i] >= soglia ? 1 : 0;
  return b;
}

function dilata(b: Uint8Array, larghezza: number, altezza: number, r: number): Uint8Array {
  const out = new Uint8Array(b.length);
  for (let y = 0; y < altezza; y++) {
    for (let x = 0; x < larghezza; x++) {
      if (!b[y * larghezza + x]) continue;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= altezza) continue;
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < larghezza) out[yy * larghezza + xx] = 1;
        }
      }
    }
  }
  return out;
}

function coincidenti(a: Uint8Array, zona: Uint8Array): { dentro: number; totale: number } {
  let dentro = 0;
  let totale = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i]) {
      totale++;
      if (zona[i]) dentro++;
    }
  }
  return { dentro, totale };
}

export interface EsitoStruttura {
  /** Da 0 a 1: quanto i contorni del risultato coincidono con quelli dell'originale. */
  punteggio: number;
  /** Quota di contorni nuovi, che nell'originale non c'erano (oggetti aggiunti). */
  contorniNuovi: number;
  /** Quota di contorni spariti (oggetti tolti o spostati). */
  contorniSpariti: number;
  /** Proporzioni del risultato divise per quelle dell'originale (1 = identiche). */
  rapportoAspetto: number;
}

/**
 * Controllo di fedeltà strutturale, versione 0.
 * Confronta i contorni di originale e risultato: muri, porte, finestre e mobili producono contorni netti.
 * - Un cambio di luce non crea contorni nuovi; al massimo ne fa sparire qualcuno (zone che si "bruciano").
 * - Un oggetto inventato crea contorni nuovi: è il segnale principale.
 * - Un oggetto tolto o spostato fa sparire contorni.
 * Il punteggio complessivo è la media armonica delle due coincidenze (F1).
 * Le soglie stanno nei preset e si tarano con le valutazioni umane (vedi il report).
 */
export async function controllaStruttura(originale: Buffer, risultato: Buffer): Promise<EsitoStruttura> {
  const [mo, mr] = await Promise.all([sharp(originale).metadata(), sharp(risultato).metadata()]);
  if (!mo.width || !mo.height || !mr.width || !mr.height) throw new Error('Dimensioni immagine non leggibili.');

  const larghezza = LARGHEZZA;
  const altezza = Math.max(16, Math.round((LARGHEZZA * mo.height) / mo.width));
  const [go, gr] = await Promise.all([
    gradienti(originale, larghezza, altezza),
    gradienti(risultato, larghezza, altezza),
  ]);
  const co = contorni(go);
  const cr = contorni(gr);

  const precisione = coincidenti(cr, dilata(co, larghezza, altezza, TOLLERANZA));
  const richiamo = coincidenti(co, dilata(cr, larghezza, altezza, TOLLERANZA));
  const p = precisione.totale ? precisione.dentro / precisione.totale : 1;
  const r = richiamo.totale ? richiamo.dentro / richiamo.totale : 1;
  const punteggio = p + r > 0 ? (2 * p * r) / (p + r) : 0;

  return {
    punteggio: Math.round(punteggio * 1000) / 1000,
    contorniNuovi: Math.round((1 - p) * 1000) / 1000,
    contorniSpariti: Math.round((1 - r) * 1000) / 1000,
    rapportoAspetto: Math.round((mr.width / mr.height / (mo.width / mo.height)) * 1000) / 1000,
  };
}
