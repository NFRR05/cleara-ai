import sharp from 'sharp';

export interface FotoPreparata {
  jpeg: Buffer;
  larghezza: number;
  altezza: number;
}

/**
 * Prepara la foto originale prima di mandarla a un modello:
 * - applica l'orientamento EXIF (foto scattate in verticale);
 * - riduce il lato lungo a `latoMax` pixel;
 * - converte in JPEG e toglie tutti i metadati, posizione GPS compresa.
 */
export async function preparaOriginale(file: string | Buffer, latoMax = 2048): Promise<FotoPreparata> {
  try {
    const { data, info } = await sharp(file)
      .rotate()
      .resize({ width: latoMax, height: latoMax, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
    return { jpeg: data, larghezza: info.width, altezza: info.height };
  } catch (e) {
    const nome = typeof file === 'string' ? file : 'immagine';
    if (typeof file === 'string' && /\.(heic|heif)$/i.test(file)) {
      throw new Error(
        `${nome}: formato HEIC non leggibile. Esporta la foto in JPEG (su iPhone: Impostazioni › Fotocamera › Formati › "Più compatibile").`,
      );
    }
    throw new Error(`${nome}: impossibile leggere la foto (${(e as Error).message}).`);
  }
}

const RAPPORTI = ['1:1', '3:2', '2:3', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];

/** Il rapporto d'aspetto supportato dai modelli Gemini più vicino a quello della foto. */
export function rapportoAspettoSupportato(larghezza: number, altezza: number): string {
  const obiettivo = Math.log(larghezza / altezza);
  let migliore = RAPPORTI[0];
  let distanza = Infinity;
  for (const r of RAPPORTI) {
    const [l, a] = r.split(':').map(Number);
    const d = Math.abs(Math.log(l / a) - obiettivo);
    if (d < distanza) {
      distanza = d;
      migliore = r;
    }
  }
  return migliore;
}

/** Estensione di file adatta al contenuto dell'immagine. */
export async function estensioneImmagine(immagine: Buffer): Promise<'jpg' | 'png' | 'webp'> {
  const { format } = await sharp(immagine).metadata();
  if (format === 'png') return 'png';
  if (format === 'webp') return 'webp';
  if (format === 'jpeg') return 'jpg';
  throw new Error(`Il modello ha restituito un formato non previsto (${format ?? 'sconosciuto'}).`);
}
