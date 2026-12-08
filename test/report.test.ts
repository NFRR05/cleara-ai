import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { calcolaRiga, ultimeValutazioni } from '../src/banco/report.js';
import { Spesa } from '../src/banco/spesa.js';
import { caricaConfig } from '../src/config.js';
import type { Risultato, Valutazione } from '../src/tipi.js';

const config = { ...caricaConfig(), cambioUsdEur: 0.9, margineObiettivo: 0.5, valoreCreditoEur: { studio: 0.072, host: 0.095 } };

function risultato(id: string, costo: number, superato: boolean, nuovi = 0): Risultato {
  return {
    id,
    foto: `${id}.jpg`,
    stanza: 'camera',
    preset: 'luce-naturale',
    modalita: 'fedele',
    modello: 'nb2',
    canale: 'airbnb',
    prompt: { sistema: '', utente: '' },
    tentativi: [{ numero: 1, file: `output/${id}.jpg`, costoUsd: costo, durataMs: 1, superato, contorniNuovi: nuovi }],
    costoTotaleUsd: costo,
    superatoAuto: superato,
    fileFinale: `output/${id}.jpg`,
    data: '',
  };
}

test('costo per foto OK e crediti suggeriti dalle valutazioni umane', () => {
  // 4 lavori da 0,10 $ = 0,40 $; 2 su 4 valutati OK → stima 2 foto buone → 0,20 $ a foto buona.
  const risultati = ['a', 'b', 'c', 'd'].map((id) => risultato(id, 0.1, true));
  const voti = ultimeValutazioni([
    { id: 'a', voto: 'ok', data: '' },
    { id: 'b', voto: 'inventato', data: '' },
    { id: 'c', voto: 'ok', data: '' },
    { id: 'd', voto: 'rifare', data: '' },
  ] as Valutazione[]);
  const riga = calcolaRiga('test', risultati, voti, config);
  assert.equal(riga.ok, 2);
  assert.ok(Math.abs(riga.costoPerOkUsd! - 0.2) < 1e-9);
  // 0,20 $ × 0,9 = 0,18 €; diviso (0,072 × 0,5) = 5 crediti.
  assert.equal(riga.creditiSuggeriti, 5);
});

test('senza valutazioni si usa il controllo automatico', () => {
  const risultati = [risultato('a', 0.08, true), risultato('b', 0.16, false)];
  const riga = calcolaRiga('test', risultati, new Map(), config);
  assert.equal(riga.valutati, 0);
  assert.ok(Math.abs(riga.costoPerOkUsd! - 0.24) < 1e-9);
});

test("l'ultima valutazione vince", () => {
  const m = ultimeValutazioni([
    { id: 'a', voto: 'ok', data: '1' },
    { id: 'a', voto: 'inventato', data: '2' },
  ]);
  assert.equal(m.get('a')!.voto, 'inventato');
});

test('il registro della spesa si somma e resta salvato', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'spesa-')), 'spesa.json');
  const s = new Spesa(file);
  s.aggiungi('uno', 0.08);
  s.aggiungi('uno', 0.08);
  s.aggiungi('due', 0.134);
  const riletta = new Spesa(file);
  assert.equal(riletta.totaleUsd, 0.294);
  assert.equal(riletta.esperimentoUsd('uno'), 0.16);
});
