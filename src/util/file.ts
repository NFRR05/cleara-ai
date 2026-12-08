import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ESTENSIONI_FOTO = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);

export interface FotoTrovata {
  /** Percorso relativo alla cartella delle foto, con / come separatore. */
  relativo: string;
  assoluto: string;
  /** Nome della prima sottocartella (es. "camera"), oppure "auto". */
  stanza: string;
}

/** Elenca le foto di una cartella, sottocartelle comprese, in ordine alfabetico. */
export function elencaFoto(cartella: string): FotoTrovata[] {
  const base = path.resolve(cartella);
  const trovate: FotoTrovata[] = [];
  const visita = (dir: string) => {
    for (const voce of readdirSync(dir).sort()) {
      if (voce.startsWith('.')) continue;
      const completo = path.join(dir, voce);
      if (statSync(completo).isDirectory()) {
        visita(completo);
      } else if (ESTENSIONI_FOTO.has(path.extname(voce).toLowerCase())) {
        const relativo = path.relative(base, completo).split(path.sep).join('/');
        const parti = relativo.split('/');
        const stanza = parti.length > 1 ? normalizzaStanza(parti[0]) : 'auto';
        trovate.push({ relativo, assoluto: completo, stanza });
      }
    }
  };
  visita(base);
  return trovate;
}

export function normalizzaStanza(nome: string): string {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Un identificativo leggibile e sicuro come nome di file, ricavato dal percorso della foto. */
export function idDaPercorso(relativo: string): string {
  return relativo
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

/** Unisce base e relativo solo se il risultato resta dentro base; altrimenti null. */
export function percorsoSicuro(base: string, relativo: string): string | null {
  if (!relativo || relativo.includes('\0')) return null;
  const radice = path.resolve(base);
  const completo = path.resolve(radice, relativo);
  if (completo !== radice && !completo.startsWith(radice + path.sep)) return null;
  return completo;
}
