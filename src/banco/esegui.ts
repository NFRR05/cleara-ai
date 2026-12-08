import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CARTELLA_ESPERIMENTI, RADICE, caricaConfig, caricaEnv, caricaPreset } from '../config.js';
import { controllaStruttura } from '../controlli/struttura.js';
import { giudica } from '../controlli/giudice.js';
import { creaModello } from '../modelli/index.js';
import { erroreFatale } from '../modelli/errori.js';
import { vertexConfigurato } from '../modelli/vertex.js';
import { compilaPrompt } from '../prompt/compila.js';
import { CANALI, SOGLIE_PREDEFINITE } from '../tipi.js';
import type { Canale, Esperimento, Preset, Risultato, Tentativo } from '../tipi.js';
import { elencaFoto, idDaPercorso, type FotoTrovata } from '../util/file.js';
import { estensioneImmagine, preparaOriginale, type FotoPreparata } from '../util/immagini.js';
import { aggiungiJsonl, leggiJsonl } from '../util/jsonl.js';
import { Spesa } from './spesa.js';

const AIUTO = `
Banco di prova Cleara: passa le foto attraverso i preset e salva i risultati da valutare.

Uso:  npm run banco -- [opzioni]

  --foto <cartella>        Cartella delle foto (default: foto). Sottocartelle = stanze (camera, bagno…)
  --preset <a,b,c>         Preset da usare, separati da virgola, oppure "tutti"
                           (default: luce-naturale,hdr-interni,verticali-dritte)
  --modello <id>           mock | flux-klein | nb2 | nb-pro (default: mock)
  --canale <canale>        airbnb | booking | idealista | generico (default: airbnb)
  --tentativi <n>          Tentativi massimi per foto e preset (default: 2)
  --limite <n>             Usa solo le prime n foto
  --parallelo <n>          Generazioni in contemporanea (default: 2)
  --esperimento <nome>     Nome dell'esperimento; se esiste già, riprende da dove si era fermato
  --nota <testo>           Nota del cliente (strato 6 del prompt), per provarne l'effetto
  --senza-giudice          Non usare il giudice AI (si usa solo il controllo dei contorni)
  --prova                  Mostra solo la stima dei costi, senza generare nulla
  --forza                  Parte anche se la stima supera il budget residuo
`;

interface Lavoro {
  foto: FotoTrovata;
  preset: Preset;
  id: string;
}

function numero(valore: string | undefined, predefinito: number, nome: string): number {
  if (valore === undefined) return predefinito;
  const n = Number(valore);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${nome} deve essere un numero intero positivo.`);
  return n;
}

function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      foto: { type: 'string', default: 'foto' },
      preset: { type: 'string', default: 'luce-naturale,hdr-interni,verticali-dritte' },
      modello: { type: 'string', default: 'mock' },
      canale: { type: 'string', default: 'airbnb' },
      tentativi: { type: 'string' },
      limite: { type: 'string' },
      parallelo: { type: 'string' },
      esperimento: { type: 'string' },
      nota: { type: 'string' },
      'senza-giudice': { type: 'boolean', default: false },
      prova: { type: 'boolean', default: false },
      forza: { type: 'boolean', default: false },
      aiuto: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.aiuto) {
    console.log(AIUTO);
    return;
  }

  caricaEnv();
  const config = caricaConfig();
  const tuttiPreset = caricaPreset();

  // Argomenti
  const canale = values.canale as Canale;
  if (!CANALI.includes(canale)) throw new Error(`--canale deve essere uno tra: ${CANALI.join(', ')}.`);
  const idPreset =
    values.preset === 'tutti' ? [...tuttiPreset.keys()] : values.preset!.split(',').map((s) => s.trim()).filter(Boolean);
  const preset = idPreset.map((id) => {
    const p = tuttiPreset.get(id);
    if (!p) throw new Error(`Preset "${id}" non trovato. Disponibili: ${[...tuttiPreset.keys()].join(', ')}.`);
    return p;
  });
  const tentativiMassimi = numero(values.tentativi, 2, 'tentativi');
  const parallelo = numero(values.parallelo, 2, 'parallelo');
  const modello = creaModello(values.modello!, config);
  try {
    modello.controllaConfigurazione?.();
  } catch (e) {
    if (!values.prova) throw e;
    console.log(`⚠ ${(e as Error).message}`);
  }

  const cartellaFoto = path.resolve(RADICE, values.foto!);
  if (!existsSync(cartellaFoto)) {
    throw new Error(`La cartella ${cartellaFoto} non esiste. Mettici le foto (vedi README) oppure usa --foto.`);
  }
  let foto = elencaFoto(cartellaFoto);
  if (values.limite) foto = foto.slice(0, numero(values.limite, 0, 'limite'));
  if (foto.length === 0) throw new Error(`Nessuna foto trovata in ${cartellaFoto}.`);

  const giudiceAttivo = !values['senza-giudice'] && vertexConfigurato();
  if (!values['senza-giudice'] && !giudiceAttivo) {
    console.log('ℹ Giudice AI disattivato: manca GOOGLE_CLOUD_PROJECT. Si usa solo il controllo dei contorni.');
  }

  // Esperimento: nuovo oppure ripreso
  const nome = values.esperimento ?? `${timestamp()}-${modello.id}`;
  const cartella = path.join(CARTELLA_ESPERIMENTI, nome);
  const fileMeta = path.join(cartella, 'esperimento.json');
  const fileRisultati = path.join(cartella, 'risultati.jsonl');
  if (existsSync(fileMeta)) {
    const meta = JSON.parse(readFileSync(fileMeta, 'utf8')) as Esperimento;
    if (meta.modello !== modello.id || meta.cartellaFoto !== cartellaFoto) {
      throw new Error(`L'esperimento "${nome}" esiste già con un altro modello o un'altra cartella di foto.`);
    }
  }
  const fatti = new Set(leggiJsonl<Risultato>(fileRisultati).map((r) => r.id));

  // Lavori da fare
  const lavori: Lavoro[] = [];
  for (const f of foto) {
    for (const p of preset) {
      if (p.stanze && f.stanza !== 'auto' && !p.stanze.includes(f.stanza)) continue;
      const id = `${idDaPercorso(f.relativo)}__${p.id}`;
      if (!fatti.has(id)) lavori.push({ foto: f, preset: p, id });
    }
  }

  // Stima dei costi, con il 30% in più per i tentativi ripetuti
  const spesa = new Spesa();
  const costoGiudice = giudiceAttivo ? config.giudice.costoStimatoUsd : 0;
  const stima = lavori.length * (modello.costoStimatoUsd + costoGiudice) * 1.3;
  const residuo = config.budgetUsd - spesa.totaleUsd;
  console.log(`
Esperimento   ${nome}
Modello       ${modello.id} · ${modello.descrizione}
Canale        ${canale}
Foto          ${foto.length}   Preset ${preset.map((p) => p.id).join(', ')}
Lavori        ${lavori.length} da fare${fatti.size ? ` (${fatti.size} già fatti)` : ''}
Stima         ${stima.toFixed(2)} $   Spesa finora ${spesa.totaleUsd.toFixed(2)} $   Budget residuo ${residuo.toFixed(2)} $
`);
  if (values.prova) return;
  if (lavori.length === 0) {
    console.log('Niente da fare. Apri la revisione con: npm run revisione');
    return;
  }
  if (stima > residuo && !values.forza) {
    throw new Error('La stima supera il budget residuo. Riduci foto o preset, alza budgetUsd, oppure usa --forza.');
  }

  mkdirSync(path.join(cartella, 'output'), { recursive: true });
  if (!existsSync(fileMeta)) {
    const meta: Esperimento = {
      nome,
      data: new Date().toISOString(),
      modello: modello.id,
      canale,
      cartellaFoto,
      preset: idPreset,
      tentativiMassimi,
      giudice: giudiceAttivo,
    };
    writeFileSync(fileMeta, JSON.stringify(meta, null, 2));
  }

  // Esecuzione
  const cacheFoto = new Map<string, Promise<FotoPreparata>>();
  const preparata = (f: FotoTrovata) => {
    if (!cacheFoto.has(f.assoluto)) cacheFoto.set(f.assoluto, preparaOriginale(f.assoluto));
    return cacheFoto.get(f.assoluto)!;
  };
  const budgetFinito = () => spesa.totaleUsd >= config.budgetUsd && !values.forza;
  let completati = 0;
  let superati = 0;
  let fermato: unknown = null;

  async function esegui(lavoro: Lavoro): Promise<void> {
    const { foto: f, preset: p } = lavoro;
    const prompt = compilaPrompt({ preset: p, stanza: f.stanza, canale, brand: config.brand, notaCliente: values.nota });
    const tentativi: Tentativo[] = [];
    let originale: FotoPreparata | null = null;
    try {
      originale = await preparata(f);
    } catch (e) {
      tentativi.push({ numero: 0, costoUsd: 0, durataMs: 0, superato: false, errore: (e as Error).message });
    }

    for (let n = 1; originale && n <= tentativiMassimi; n++) {
      if (budgetFinito() || fermato) break;
      const inizio = Date.now();
      const t: Tentativo = { numero: n, costoUsd: 0, durataMs: 0, superato: false };
      try {
        const out = await modello.genera({
          immagine: originale.jpeg,
          larghezza: originale.larghezza,
          altezza: originale.altezza,
          prompt,
          seme: n,
        });
        t.costoUsd = out.costoUsd;
        spesa.aggiungi(nome, out.costoUsd);

        const estensione = await estensioneImmagine(out.immagine);
        t.file = `output/${lavoro.id}__t${n}.${estensione}`;
        writeFileSync(path.join(cartella, t.file), out.immagine);

        const struttura = await controllaStruttura(originale.jpeg, out.immagine);
        t.punteggioStruttura = struttura.punteggio;
        t.contorniNuovi = struttura.contorniNuovi;
        t.contorniSpariti = struttura.contorniSpariti;
        t.rapportoAspetto = struttura.rapportoAspetto;
        const maxNuovi = p.maxContorniNuovi ?? SOGLIE_PREDEFINITE[p.modalita].nuovi;
        const maxSpariti = p.maxContorniSpariti ?? SOGLIE_PREDEFINITE[p.modalita].spariti;
        const perc = (x: number) => `${Math.round(x * 100)}%`;
        if (Math.abs(struttura.rapportoAspetto - 1) > 0.06) {
          t.motivoScarto = 'Proporzioni cambiate: la foto è stata ritagliata o deformata.';
        } else if (struttura.contorniNuovi > maxNuovi) {
          t.motivoScarto = `Probabile oggetto aggiunto: ${perc(struttura.contorniNuovi)} di contorni nuovi (massimo ${perc(maxNuovi)}).`;
        } else if (struttura.contorniSpariti > maxSpariti) {
          t.motivoScarto = `Probabile oggetto tolto o spostato: ${perc(struttura.contorniSpariti)} di contorni spariti (massimo ${perc(maxSpariti)}).`;
        } else if (giudiceAttivo) {
          try {
            t.giudizio = await giudica({
              originale: originale.jpeg,
              risultato: out.immagine,
              preset: p,
              idModello: config.giudice.idModello,
              costoStimatoUsd: config.giudice.costoStimatoUsd,
            });
            t.costoUsd += t.giudizio.costoUsd;
            spesa.aggiungi(nome, t.giudizio.costoUsd);
            if (t.giudizio.fuoriRegole) t.motivoScarto = `Giudice: ${t.giudizio.motivo}`;
          } catch (e) {
            if (erroreFatale(e)) throw e;
            console.warn(`  ⚠ giudice non disponibile per ${lavoro.id}: ${(e as Error).message}`);
          }
        }
        t.superato = !t.motivoScarto;
      } catch (e) {
        if (erroreFatale(e)) {
          fermato = e;
          t.errore = (e as Error).message;
        } else {
          t.errore = (e as Error).message;
        }
      }
      t.durataMs = Date.now() - inizio;
      tentativi.push(t);
      if (t.superato || fermato) break;
    }

    if (fermato && tentativi.every((t) => !t.file)) return; // non salvare lavori interrotti da un errore fatale

    const vincente = tentativi.find((t) => t.superato);
    const conFile = [...tentativi].reverse().find((t) => t.file);
    const risultato: Risultato = {
      id: lavoro.id,
      foto: f.relativo,
      stanza: f.stanza,
      preset: p.id,
      modalita: p.modalita,
      modello: modello.id,
      canale,
      prompt,
      tentativi,
      costoTotaleUsd: Math.round(tentativi.reduce((s, t) => s + t.costoUsd, 0) * 10000) / 10000,
      superatoAuto: Boolean(vincente),
      fileFinale: (vincente ?? conFile)?.file,
      data: new Date().toISOString(),
    };
    if (tentativi.length === 0) return; // budget finito prima di iniziare
    aggiungiJsonl(fileRisultati, risultato);

    completati++;
    if (vincente) superati++;
    const ultimo = tentativi[tentativi.length - 1];
    const esito = vincente
      ? `✓ superato al tentativo ${vincente.numero} (contorni nuovi ${Math.round((vincente.contorniNuovi ?? 0) * 100)}%)`
      : `✗ ${ultimo.errore ?? ultimo.motivoScarto ?? 'non superato'}`;
    console.log(`[${completati}/${lavori.length}] ${f.relativo} · ${p.id} · ${esito}`);
  }

  // Coda con un numero limitato di generazioni in contemporanea
  let prossimo = 0;
  const lavoratori = Array.from({ length: Math.min(parallelo, lavori.length) }, async () => {
    while (prossimo < lavori.length && !fermato && !budgetFinito()) {
      await esegui(lavori[prossimo++]);
    }
  });
  await Promise.all(lavoratori);

  console.log(`
Completati ${completati} lavori su ${lavori.length} · superati in automatico ${superati}
Spesa di questo esperimento ${spesa.esperimentoUsd(nome).toFixed(2)} $ · totale ${spesa.totaleUsd.toFixed(2)} $ su ${config.budgetUsd} $
`);
  if (budgetFinito()) console.log('⚠ Budget esaurito: alza budgetUsd in config/banco.config.json per continuare.');
  if (fermato) throw fermato;
  console.log(`Ora valuta i risultati:  npm run revisione
Poi guarda i numeri:      npm run report -- --esperimento ${nome}`);
}

main().catch((e) => {
  console.error(`\n✗ ${(e as Error).message}`);
  process.exitCode = 1;
});
