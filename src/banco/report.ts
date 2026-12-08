import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CARTELLA_ESPERIMENTI, caricaConfig, caricaPreset } from '../config.js';
import type { ConfigBanco, Risultato, Valutazione } from '../tipi.js';
import { leggiJsonl } from '../util/jsonl.js';

export interface Riga {
  gruppo: string;
  lavori: number;
  tentativiMedi: number;
  primoTentativo: number;
  superatiAuto: number;
  errori: number;
  valutati: number;
  ok: number;
  rifare: number;
  inventato: number;
  costoUsd: number;
  costoPerOkUsd: number | null;
  creditiSuggeriti: number | null;
  strutturaOk: number | null;
  strutturaScartati: number | null;
}

const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Ultima valutazione per ogni risultato (chi rivede può cambiare idea). */
export function ultimeValutazioni(valutazioni: Valutazione[]): Map<string, Valutazione> {
  const m = new Map<string, Valutazione>();
  for (const v of valutazioni) m.set(v.id, v);
  return m;
}

export function calcolaRiga(
  gruppo: string,
  risultati: Risultato[],
  valutazioni: Map<string, Valutazione>,
  config: ConfigBanco,
): Riga {
  const lavori = risultati.length;
  const valutati = risultati.filter((r) => valutazioni.has(r.id));
  const conta = (voto: string) => valutati.filter((r) => valutazioni.get(r.id)!.voto === voto).length;
  const ok = conta('ok');
  const costoUsd = risultati.reduce((s, r) => s + r.costoTotaleUsd, 0);

  // Senza valutazioni umane si usa il controllo automatico come stima.
  const accettati = valutati.length > 0 ? (ok / valutati.length) * lavori : risultati.filter((r) => r.superatoAuto).length;
  const costoPerOkUsd = accettati > 0 ? costoUsd / accettati : null;

  // Crediti necessari perché il piano più economico (valore del credito più basso) rispetti il margine obiettivo.
  const valoreMinimo = Math.min(...Object.values(config.valoreCreditoEur));
  const creditiSuggeriti =
    costoPerOkUsd === null
      ? null
      : // Il piccolo sconto evita che un errore di arrotondamento (5,0000001) diventi un credito in più.
        Math.max(1, Math.ceil((costoPerOkUsd * config.cambioUsdEur) / (valoreMinimo * (1 - config.margineObiettivo)) - 1e-9));

  // Contorni nuovi del risultato mostrato in revisione: servono a tarare la soglia del preset.
  const nuovi = (r: Risultato) => r.tentativi.find((t) => t.file === r.fileFinale)?.contorniNuovi;
  const strutturaOk = media(
    valutati.filter((r) => valutazioni.get(r.id)!.voto === 'ok').map(nuovi).filter((x): x is number => x !== undefined),
  );
  const strutturaScartati = media(
    valutati.filter((r) => valutazioni.get(r.id)!.voto === 'inventato').map(nuovi).filter((x): x is number => x !== undefined),
  );

  return {
    gruppo,
    lavori,
    tentativiMedi: media(risultati.map((r) => r.tentativi.filter((t) => t.numero > 0).length)) ?? 0,
    primoTentativo: risultati.filter((r) => r.tentativi[0]?.numero === 1 && r.tentativi[0].superato).length,
    superatiAuto: risultati.filter((r) => r.superatoAuto).length,
    errori: risultati.filter((r) => !r.fileFinale).length,
    valutati: valutati.length,
    ok,
    rifare: conta('rifare'),
    inventato: conta('inventato'),
    costoUsd,
    costoPerOkUsd,
    creditiSuggeriti,
    strutturaOk,
    strutturaScartati,
  };
}

const perc = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '–');
const usd = (n: number | null) => (n === null ? '–' : `${n.toFixed(3)} $`);
const dec = (n: number | null) => (n === null ? '–' : `${Math.round(n * 100)}%`);

export function tabella(righe: Riga[]): string {
  const intestazione = [
    'Preset',
    'Lavori',
    'Tent. medi',
    'Ok al 1°',
    'Superati auto',
    'Errori',
    'Valutati',
    'OK',
    'Da rifare',
    'Inventato',
    'Costo',
    'Costo per foto OK',
    'Crediti suggeriti',
    'Contorni nuovi OK / inventati',
  ];
  const corpo = righe.map((r) => [
    r.gruppo,
    String(r.lavori),
    r.tentativiMedi.toFixed(2),
    perc(r.primoTentativo, r.lavori),
    perc(r.superatiAuto, r.lavori),
    String(r.errori),
    String(r.valutati),
    perc(r.ok, r.valutati),
    perc(r.rifare, r.valutati),
    perc(r.inventato, r.valutati),
    `${r.costoUsd.toFixed(2)} $`,
    usd(r.costoPerOkUsd),
    r.creditiSuggeriti === null ? '–' : String(r.creditiSuggeriti),
    `${dec(r.strutturaOk)} / ${dec(r.strutturaScartati)}`,
  ]);
  return [intestazione, intestazione.map(() => '---'), ...corpo].map((c) => `| ${c.join(' | ')} |`).join('\n');
}

function ultimoEsperimento(): string | null {
  if (!existsSync(CARTELLA_ESPERIMENTI)) return null;
  const nomi = readdirSync(CARTELLA_ESPERIMENTI).sort();
  return nomi.length ? nomi[nomi.length - 1] : null;
}

function main(): void {
  const { values } = parseArgs({ options: { esperimento: { type: 'string' } } });
  const nome = values.esperimento ?? ultimoEsperimento();
  if (!nome) throw new Error('Nessun esperimento trovato. Prima lancia: npm run banco');
  const cartella = path.join(CARTELLA_ESPERIMENTI, nome);
  if (!existsSync(cartella)) throw new Error(`Esperimento "${nome}" non trovato.`);

  const config = caricaConfig();
  const preset = caricaPreset();
  const risultati = leggiJsonl<Risultato>(path.join(cartella, 'risultati.jsonl'));
  const valutazioni = ultimeValutazioni(leggiJsonl<Valutazione>(path.join(cartella, 'valutazioni.jsonl')));
  if (risultati.length === 0) throw new Error(`L'esperimento "${nome}" non ha ancora risultati.`);

  const gruppi = [...new Set(risultati.map((r) => r.preset))];
  const righe = gruppi.map((g) =>
    calcolaRiga(
      `${preset.get(g)?.nome ?? g} (${preset.get(g)?.crediti ?? '?'} cr.)`,
      risultati.filter((r) => r.preset === g),
      valutazioni,
      config,
    ),
  );
  righe.push(calcolaRiga('**Totale**', risultati, valutazioni, config));

  const testo = `# Report · ${nome}

Modello: ${risultati[0].modello} · Canale: ${risultati[0].canale} · Generato il ${new Date().toLocaleString('it-IT')}

${tabella(righe)}

**Come leggerlo**

- **Ok al 1°**: risultati che hanno passato i controlli automatici al primo tentativo.
- **OK / Da rifare / Inventato**: le valutazioni fatte a mano nella pagina di revisione.
- **Costo per foto OK**: tutto quello che si è speso (tentativi scartati compresi) diviso per le foto davvero buone.
  Senza valutazioni a mano si usa il controllo automatico come stima.
- **Crediti suggeriti**: crediti da far pagare per questo preset perché il piano più economico
  (${Math.min(...Object.values(config.valoreCreditoEur))} € a credito) tenga un margine del ${Math.round(config.margineObiettivo * 100)}%,
  con un cambio di ${config.cambioUsdEur} € per dollaro (da aggiornare in config/banco.config.json).
- **Contorni nuovi OK / inventati**: quota media di contorni nuovi nelle foto giudicate OK e in quelle
  in cui il modello ha inventato qualcosa. Se i due numeri sono ben separati, la soglia \`maxContorniNuovi\`
  del preset va messa in mezzo.
`;
  writeFileSync(path.join(cartella, 'report.md'), testo);
  console.log(testo);
  console.log(`Salvato anche in ${path.join(cartella, 'report.md')}`);
}

const avviatoDirettamente = process.argv[1]?.endsWith('report.ts');
if (avviatoDirettamente) {
  try {
    main();
  } catch (e) {
    console.error(`\n✗ ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
