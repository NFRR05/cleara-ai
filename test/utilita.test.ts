import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dimensioniFlux } from '../src/modelli/cloudflare.js';
import { erroreFatale, erroreTemporaneo, ErroreFatale, ErroreHttp } from '../src/modelli/errori.js';
import { idDaPercorso, percorsoSicuro } from '../src/util/file.js';
import { rapportoAspettoSupportato } from '../src/util/immagini.js';

test('percorsoSicuro non esce dalla cartella', () => {
  assert.equal(percorsoSicuro('/base', '../segreto'), null);
  assert.equal(percorsoSicuro('/base', '/etc/passwd'), null);
  assert.equal(percorsoSicuro('/base', 'camera/01.jpg'), '/base/camera/01.jpg');
});

test('id leggibili dai percorsi', () => {
  assert.equal(idDaPercorso('Camera Lago/Foto 01.JPG'), 'camera-lago-foto-01');
  assert.equal(idDaPercorso('soggiorno/perché.jpg'), 'soggiorno-perche');
});

test('rapporto d\'aspetto più vicino', () => {
  assert.equal(rapportoAspettoSupportato(4032, 3024), '4:3');
  assert.equal(rapportoAspettoSupportato(3024, 4032), '3:4');
  assert.equal(rapportoAspettoSupportato(1920, 1080), '16:9');
});

test('dimensioni per FLUX: multipli di 16, lato lungo 1024', () => {
  const d = dimensioniFlux(4032, 3024);
  assert.equal(d.larghezza, 1024);
  assert.equal(d.altezza % 16, 0);
});

test('classificazione degli errori', () => {
  assert.ok(erroreTemporaneo(new ErroreHttp(429, 'troppe richieste')));
  assert.ok(!erroreTemporaneo(new ErroreHttp(400, 'immagine non valida')));
  assert.ok(erroreFatale(new ErroreHttp(403, 'vietato')));
  assert.ok(erroreFatale(new ErroreFatale('manca il progetto')));
  assert.ok(!erroreFatale(new Error('Il modello non ha restituito un\'immagine')));
});
