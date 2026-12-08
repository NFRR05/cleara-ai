import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ConfigBanco, Preset } from './tipi.js';

/** Cartella principale del progetto. */
export const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CARTELLA_DATI = path.join(RADICE, 'data');
export const CARTELLA_ESPERIMENTI = path.join(CARTELLA_DATI, 'esperimenti');

/** Carica le variabili dal file .env senza sovrascrivere quelle già impostate. */
export function caricaEnv(file = path.join(RADICE, '.env')): void {
  if (!existsSync(file)) return;
  for (const riga of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const pulita = riga.trim();
    if (!pulita || pulita.startsWith('#')) continue;
    const uguale = pulita.indexOf('=');
    if (uguale === -1) continue;
    const chiave = pulita.slice(0, uguale).trim();
    let valore = pulita.slice(uguale + 1).trim();
    if ((valore.startsWith('"') && valore.endsWith('"')) || (valore.startsWith("'") && valore.endsWith("'"))) {
      valore = valore.slice(1, -1);
    }
    if (valore && process.env[chiave] === undefined) process.env[chiave] = valore;
  }
}

export function caricaConfig(file = path.join(RADICE, 'config', 'banco.config.json')): ConfigBanco {
  const config = JSON.parse(readFileSync(file, 'utf8')) as ConfigBanco;
  if (!config.modelli || Object.keys(config.modelli).length === 0) {
    throw new Error('config/banco.config.json non contiene modelli.');
  }
  return config;
}

export function caricaPreset(cartella = path.join(RADICE, 'presets')): Map<string, Preset> {
  const preset = new Map<string, Preset>();
  for (const nomeFile of readdirSync(cartella).filter((f) => f.endsWith('.json')).sort()) {
    const p = JSON.parse(readFileSync(path.join(cartella, nomeFile), 'utf8')) as Preset;
    const atteso = nomeFile.replace(/\.json$/, '');
    if (p.id !== atteso) throw new Error(`presets/${nomeFile}: l'id deve essere "${atteso}".`);
    if (p.modalita !== 'fedele' && p.modalita !== 'virtuale') {
      throw new Error(`presets/${nomeFile}: modalita deve essere "fedele" o "virtuale".`);
    }
    if (!p.istruzioni?.trim()) throw new Error(`presets/${nomeFile}: mancano le istruzioni.`);
    preset.set(p.id, p);
  }
  return preset;
}
