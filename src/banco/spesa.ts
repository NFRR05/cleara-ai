import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CARTELLA_DATI } from '../config.js';

/**
 * Registro della spesa stimata, cumulata su tutti gli esperimenti.
 * Serve a non sforare il credito Google: il dato ufficiale resta quello della console di fatturazione.
 */
interface Registro {
  totaleUsd: number;
  perEsperimento: Record<string, number>;
}

export class Spesa {
  private registro: Registro;

  constructor(private readonly file = path.join(CARTELLA_DATI, 'spesa.json')) {
    this.registro = existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as Registro)
      : { totaleUsd: 0, perEsperimento: {} };
  }

  get totaleUsd(): number {
    return this.registro.totaleUsd;
  }

  esperimentoUsd(nome: string): number {
    return this.registro.perEsperimento[nome] ?? 0;
  }

  aggiungi(esperimento: string, usd: number): void {
    if (!usd) return;
    this.registro.totaleUsd = Math.round((this.registro.totaleUsd + usd) * 10000) / 10000;
    this.registro.perEsperimento[esperimento] =
      Math.round(((this.registro.perEsperimento[esperimento] ?? 0) + usd) * 10000) / 10000;
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.registro, null, 2));
  }
}
