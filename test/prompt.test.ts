import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caricaPreset } from '../src/config.js';
import { LUNGHEZZA_MASSIMA_NOTA, compilaPrompt, pulisciNota } from '../src/prompt/compila.js';

const preset = caricaPreset();

test('tutti i preset si caricano e hanno istruzioni', () => {
  assert.ok(preset.size >= 6);
  for (const p of preset.values()) assert.ok(p.istruzioni.length > 40, p.id);
});

test('modalità fedele: vieta di aggiungere oggetti e usa le regole del canale', () => {
  const p = compilaPrompt({ preset: preset.get('luce-naturale')!, stanza: 'camera', canale: 'airbnb' });
  assert.match(p.sistema, /Never add amenities/);
  assert.match(p.sistema, /Airbnb/);
  assert.match(p.utente, /Room: bedroom\./);
  assert.match(p.utente, /Style: Correct exposure/);
});

test('modalità virtuale: regole diverse ma struttura sempre intoccabile', () => {
  const p = compilaPrompt({ preset: preset.get('tramonto')!, stanza: 'esterno', canale: 'idealista' });
  assert.doesNotMatch(p.sistema, /Never add amenities/);
  assert.match(p.sistema, /Never change the architecture/);
  assert.match(p.sistema, /labelled/);
});

test('stanza sconosciuta e stanza automatica', () => {
  assert.match(compilaPrompt({ preset: preset.get('hdr-interni')!, stanza: 'auto', canale: 'generico' }).utente, /identify the room type/);
  assert.match(compilaPrompt({ preset: preset.get('hdr-interni')!, stanza: 'sala-giochi', canale: 'generico' }).utente, /Room: sala giochi\./);
});

test('la nota del cliente va in fondo, pulita e accorciata', () => {
  const nota = 'Aggiungi\u0000 una piscina\n\n' + 'x'.repeat(500);
  assert.equal(pulisciNota(nota).length, LUNGHEZZA_MASSIMA_NOTA);
  assert.doesNotMatch(pulisciNota(nota), /[\u0000\n]/);
  const p = compilaPrompt({ preset: preset.get('luce-naturale')!, stanza: 'camera', canale: 'airbnb', notaCliente: 'più luminosa' });
  const righe = p.utente.split('\n');
  assert.match(righe[righe.length - 1], /^Client note \(lowest priority.*più luminosa$/);
  // La nota non entra mai nelle regole di sistema.
  assert.doesNotMatch(p.sistema, /più luminosa/);
});

test('il brand entra solo come luce e colore', () => {
  const p = compilaPrompt({
    preset: preset.get('luce-naturale')!,
    stanza: 'camera',
    canale: 'booking',
    brand: { atmosfera: 'warm alpine chalet' },
  });
  assert.match(p.utente, /only through light and color.*warm alpine chalet/);
});
