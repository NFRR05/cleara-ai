import { appendFileSync, existsSync, readFileSync } from 'node:fs';

/** Legge un file JSON Lines; le righe rovinate vengono saltate con un avviso. */
export function leggiJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  const righe: T[] = [];
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((riga, i) => {
      if (!riga.trim()) return;
      try {
        righe.push(JSON.parse(riga) as T);
      } catch {
        console.warn(`Riga ${i + 1} di ${file} non leggibile: la salto.`);
      }
    });
  return righe;
}

export function aggiungiJsonl(file: string, oggetto: unknown): void {
  appendFileSync(file, JSON.stringify(oggetto) + '\n');
}
