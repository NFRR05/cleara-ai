import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { controllaStruttura } from '../src/controlli/struttura.js';

const stanza = (extra = '') =>
  sharp(
    Buffer.from(`<svg width="1200" height="900" xmlns="http://www.w3.org/2000/svg">
      <rect width="1200" height="900" fill="#d8d2c6"/>
      <rect x="220" y="130" width="760" height="520" fill="#ece6da"/>
      <polygon points="0,900 220,650 980,650 1200,900" fill="#9a7350"/>
      <rect x="430" y="200" width="300" height="240" fill="#a8c6df" stroke="#fff" stroke-width="14"/>
      <rect x="360" y="560" width="460" height="160" rx="12" fill="#f4f1ec" stroke="#8a8378" stroke-width="5"/>
      ${extra}
    </svg>`),
  )
    .jpeg()
    .toBuffer();

test('stessa foto: punteggio quasi pieno', async () => {
  const a = await stanza();
  const esito = await controllaStruttura(a, a);
  assert.ok(esito.punteggio > 0.95, String(esito.punteggio));
  assert.equal(esito.rapportoAspetto, 1);
});

const MOBILE = '<rect x="860" y="420" width="260" height="300" rx="14" fill="#6b4f3a" stroke="#2b1d12" stroke-width="8"/>';

test('solo luce e colore: nessun contorno nuovo', async () => {
  const a = await stanza();
  for (const b of [
    await sharp(a).modulate({ brightness: 1.25, saturation: 1.1 }).jpeg().toBuffer(),
    await sharp(a).modulate({ brightness: 1.5 }).gamma(1.4).jpeg().toBuffer(),
  ]) {
    const esito = await controllaStruttura(a, b);
    assert.ok(esito.contorniNuovi < 0.05, String(esito.contorniNuovi));
    assert.ok(esito.punteggio > 0.8, String(esito.punteggio));
  }
});

test('oggetto inventato: tanti contorni nuovi, anche con la luce cambiata', async () => {
  const a = await stanza();
  const inventato = await controllaStruttura(a, await stanza(MOBILE));
  assert.ok(inventato.contorniNuovi > 0.2, String(inventato.contorniNuovi));
  const inventatoLuce = await controllaStruttura(a, await sharp(await stanza(MOBILE)).modulate({ brightness: 1.25 }).jpeg().toBuffer());
  assert.ok(inventatoLuce.contorniNuovi > 0.2, String(inventatoLuce.contorniNuovi));
});

test('oggetto tolto: contorni spariti', async () => {
  const conMobile = await stanza(MOBILE);
  const esito = await controllaStruttura(conMobile, await stanza());
  assert.ok(esito.contorniSpariti > 0.2, `spariti ${esito.contorniSpariti}`);
  // Togliendo un oggetto riappare quello che c'era dietro (qui la linea tra parete e pavimento): pochi contorni nuovi.
  assert.ok(esito.contorniNuovi < 0.1, `nuovi ${esito.contorniNuovi}`);
});

test('ritaglio: le proporzioni cambiano', async () => {
  const a = await stanza();
  const b = await sharp(a).extract({ left: 0, top: 0, width: 900, height: 900 }).jpeg().toBuffer();
  const esito = await controllaStruttura(a, b);
  assert.ok(Math.abs(esito.rapportoAspetto - 1) > 0.06);
});
