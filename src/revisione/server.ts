import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { CARTELLA_ESPERIMENTI, RADICE, caricaConfig, caricaPreset } from '../config.js';
import { VOTI } from '../tipi.js';
import type { Esperimento, Risultato, Valutazione, Voto } from '../tipi.js';
import { percorsoSicuro } from '../util/file.js';
import { aggiungiJsonl, leggiJsonl } from '../util/jsonl.js';

const PAGINA = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'pagina.html'), 'utf8');
const NOME_VALIDO = /^[A-Za-z0-9._-]+$/;

function json(res: ServerResponse, stato: number, dati: unknown): void {
  res.writeHead(stato, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dati));
}

function cartellaEsperimento(nome: string | null): string | null {
  if (!nome || !NOME_VALIDO.test(nome)) return null;
  const cartella = path.join(CARTELLA_ESPERIMENTI, nome);
  return existsSync(path.join(cartella, 'esperimento.json')) ? cartella : null;
}

function leggiCorpo(req: IncomingMessage): Promise<string> {
  return new Promise((risolvi, rifiuta) => {
    let corpo = '';
    req.on('data', (pezzo) => {
      corpo += pezzo;
      if (corpo.length > 10_000) {
        rifiuta(new Error('Richiesta troppo grande.'));
        req.destroy();
      }
    });
    req.on('end', () => risolvi(corpo));
    req.on('error', rifiuta);
  });
}

const preset = caricaPreset();

async function gestisci(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGINA);
    return;
  }

  if (url.pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Inter Tight, il carattere del design system Orbita, ospitato in locale (due pesi).
  const font = url.pathname.match(/^\/font\/inter-tight-(400|600)\.woff2$/);
  if (req.method === 'GET' && font) {
    const file = path.join(RADICE, 'node_modules/@fontsource/inter-tight/files', `inter-tight-latin-${font[1]}-normal.woff2`);
    if (!existsSync(file)) return json(res, 404, { errore: 'Font non trovato: esegui npm install.' });
    res.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'max-age=86400' });
    createReadStream(file).pipe(res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/esperimenti') {
    const nomi = existsSync(CARTELLA_ESPERIMENTI)
      ? readdirSync(CARTELLA_ESPERIMENTI)
          .filter((n) => cartellaEsperimento(n))
          .sort()
          .reverse()
      : [];
    json(res, 200, nomi);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/risultati') {
    const cartella = cartellaEsperimento(url.searchParams.get('esperimento'));
    if (!cartella) return json(res, 404, { errore: 'Esperimento non trovato.' });
    const meta = JSON.parse(readFileSync(path.join(cartella, 'esperimento.json'), 'utf8')) as Esperimento;
    const risultati = leggiJsonl<Risultato>(path.join(cartella, 'risultati.jsonl'));
    const valutazioni: Record<string, Valutazione> = {};
    for (const v of leggiJsonl<Valutazione>(path.join(cartella, 'valutazioni.jsonl'))) valutazioni[v.id] = v;
    const nomiPreset = Object.fromEntries([...preset.values()].map((p) => [p.id, p.nome]));
    json(res, 200, { meta, risultati, valutazioni, nomiPreset });
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/output' || url.pathname === '/originale')) {
    const cartella = cartellaEsperimento(url.searchParams.get('esperimento'));
    const file = url.searchParams.get('file') ?? '';
    if (!cartella) return json(res, 404, { errore: 'Esperimento non trovato.' });

    let percorso: string | null;
    if (url.pathname === '/output') {
      percorso = file.startsWith('output/') ? percorsoSicuro(cartella, file) : null;
    } else {
      const meta = JSON.parse(readFileSync(path.join(cartella, 'esperimento.json'), 'utf8')) as Esperimento;
      percorso = percorsoSicuro(meta.cartellaFoto, file);
    }
    if (!percorso || !existsSync(percorso) || !statSync(percorso).isFile()) {
      return json(res, 404, { errore: 'Immagine non trovata.' });
    }

    if (url.pathname === '/output') {
      const tipo = percorso.endsWith('.png') ? 'image/png' : percorso.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'max-age=3600' });
      createReadStream(percorso).pipe(res);
    } else {
      // L'originale passa da sharp: orientamento corretto e formato leggibile dal browser.
      try {
        const jpeg = await sharp(percorso)
          .rotate()
          .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 85 })
          .toBuffer();
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=3600' });
        res.end(jpeg);
      } catch {
        json(res, 415, { errore: 'Formato della foto non leggibile.' });
      }
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/valutazione') {
    let dati: { esperimento?: string; id?: string; voto?: string; nota?: string };
    try {
      dati = JSON.parse(await leggiCorpo(req));
    } catch {
      return json(res, 400, { errore: 'Richiesta non valida.' });
    }
    const cartella = cartellaEsperimento(dati.esperimento ?? null);
    if (!cartella) return json(res, 404, { errore: 'Esperimento non trovato.' });
    if (!dati.id || !VOTI.includes(dati.voto as Voto)) return json(res, 400, { errore: 'Voto non valido.' });
    const esiste = leggiJsonl<Risultato>(path.join(cartella, 'risultati.jsonl')).some((r) => r.id === dati.id);
    if (!esiste) return json(res, 404, { errore: 'Risultato non trovato.' });

    const valutazione: Valutazione = {
      id: dati.id,
      voto: dati.voto as Voto,
      ...(dati.nota?.trim() ? { nota: dati.nota.trim().slice(0, 500) } : {}),
      data: new Date().toISOString(),
    };
    aggiungiJsonl(path.join(cartella, 'valutazioni.jsonl'), valutazione);
    json(res, 200, valutazione);
    return;
  }

  json(res, 404, { errore: 'Pagina non trovata.' });
}

const porta = Number(process.env.PORTA) || caricaConfig().porta || 4173;
createServer((req, res) => {
  gestisci(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) json(res, 500, { errore: 'Errore interno.' });
  });
}).listen(porta, '127.0.0.1', () => {
  console.log(`Revisione aperta su http://localhost:${porta}  (Ctrl+C per chiudere)`);
});
