import sharp from 'sharp';
import type { Giudizio, Preset } from '../tipi.js';
import { conRiprova } from '../modelli/errori.js';
import { clientVertex, spiegaErroreVertex } from '../modelli/vertex.js';

/** Riduce l'immagine a 1024 px per spendere meno token. */
async function ridotta(immagine: Buffer): Promise<string> {
  const jpeg = await sharp(immagine)
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return jpeg.toString('base64');
}

const SCHEMA = {
  type: 'object',
  properties: {
    fuori_regole: { type: 'boolean' },
    motivo: { type: 'string' },
  },
  required: ['fuori_regole', 'motivo'],
};

/** Testo della domanda al giudice (esportato per i test). */
export function domandaGiudice(preset: Preset): string {
  const contesto =
    preset.modalita === 'virtuale'
      ? 'This is a labelled virtual visualization, so the change described in the allowed edit is expected.'
      : 'This must be a faithful edit of a real property photo.';
  return [
    `Allowed edit: "${preset.istruzioni}"`,
    contesto,
    'Compare the two images. Set fuori_regole to true if, beyond the allowed edit, the edited photo adds objects, amenities or views that are not in the original, removes or moves permanent elements (furniture, fixtures, doors, windows), changes the architecture, or hides defects of the property.',
    'Changes in light, color, sharpness and a perspective correction are allowed.',
    'Write "motivo" in Italian, at most 20 words.',
  ].join('\n');
}

/**
 * Il "giudice": un modello di testo che guarda originale e risultato e risponde a una sola domanda,
 * cioè se la modifica è andata oltre quello che il preset consentiva.
 */
export async function giudica(opzioni: {
  originale: Buffer;
  risultato: Buffer;
  preset: Preset;
  idModello: string;
  costoStimatoUsd: number;
}): Promise<Giudizio> {
  const { preset, idModello, costoStimatoUsd } = opzioni;
  const [originale, risultato] = await Promise.all([ridotta(opzioni.originale), ridotta(opzioni.risultato)]);

  const risposta = await conRiprova(() =>
    clientVertex().models.generateContent({
      model: idModello,
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Image 1: the original photo.' },
            { inlineData: { mimeType: 'image/jpeg', data: originale } },
            { text: 'Image 2: the edited photo.' },
            { inlineData: { mimeType: 'image/jpeg', data: risultato } },
            { text: domandaGiudice(preset) },
          ],
        },
      ],
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseJsonSchema: SCHEMA,
      },
    }),
  ).catch((e) => {
    throw spiegaErroreVertex(e);
  });

  const testo = risposta.text ?? '';
  let dati: { fuori_regole?: unknown; motivo?: unknown };
  try {
    dati = JSON.parse(testo);
  } catch {
    throw new Error(`Risposta del giudice non leggibile: ${testo.slice(0, 120)}`);
  }
  return {
    fuoriRegole: dati.fuori_regole === true,
    motivo: typeof dati.motivo === 'string' ? dati.motivo : '',
    costoUsd: costoStimatoUsd,
  };
}
