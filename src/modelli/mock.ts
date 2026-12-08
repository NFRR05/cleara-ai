import sharp from 'sharp';
import type { ConfigModello, Modello } from '../tipi.js';
import { attesa } from './errori.js';

/** Numero pseudo-casuale riproducibile a partire da un testo. */
function casuale(seme: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seme.length; i++) {
    h ^= seme.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
}

/**
 * Modello finto per provare tutto il flusso a costo zero.
 * Schiarisce la foto come farebbe un preset "luce naturale"; con probabilità `probabilitaErrore`
 * "inventa" un mobile che non c'era, così si vede se i controlli automatici lo scartano.
 */
export function creaMock(id: string, config: ConfigModello): Modello {
  const probabilita = config.probabilitaErrore ?? 0.25;
  return {
    id,
    descrizione: config.descrizione,
    costoStimatoUsd: 0,
    async genera(input) {
      const rnd = casuale(`${input.prompt.utente}|${input.immagine.length}|${input.seme}`);
      let immagine = sharp(input.immagine).modulate({ brightness: 1.12, saturation: 1.05 }).sharpen();

      if (rnd() < probabilita) {
        const w = Math.round(input.larghezza * 0.22);
        const h = Math.round(input.altezza * 0.28);
        const x = Math.round(rnd() * (input.larghezza - w));
        const y = Math.round(input.altezza * 0.5);
        const mobile = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
          <rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="14" fill="#6b4f3a" stroke="#2b1d12" stroke-width="8"/>
          <rect x="${w * 0.12}" y="${h * 0.15}" width="${w * 0.76}" height="${h * 0.3}" fill="#c9a77c"/>
          <rect x="${w * 0.12}" y="${h * 0.55}" width="${w * 0.76}" height="${h * 0.3}" fill="#c9a77c"/>
        </svg>`;
        immagine = sharp(await immagine.toBuffer()).composite([{ input: Buffer.from(mobile), left: x, top: y }]);
      }

      await attesa(40 + rnd() * 80);
      return { immagine: await immagine.jpeg({ quality: 88 }).toBuffer(), costoUsd: 0 };
    },
  };
}
