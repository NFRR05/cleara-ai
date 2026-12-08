import type { ConfigBanco, Modello } from '../tipi.js';
import { creaCloudflare } from './cloudflare.js';
import { ErroreFatale } from './errori.js';
import { creaMock } from './mock.js';
import { creaVertex } from './vertex.js';

/**
 * Elenco dei modelli: ogni voce di config/banco.config.json diventa un adattatore.
 * Per aggiungere un fornitore (fal, Replicate…) basta un nuovo adattatore con la stessa interfaccia.
 */
export function creaModello(id: string, config: ConfigBanco): Modello {
  const c = config.modelli[id];
  if (!c) {
    throw new ErroreFatale(
      `Modello "${id}" non trovato. Disponibili: ${Object.keys(config.modelli).join(', ')}.`,
    );
  }
  switch (c.fornitore) {
    case 'mock':
      return creaMock(id, c);
    case 'vertex':
      return creaVertex(id, c);
    case 'cloudflare':
      return creaCloudflare(id, c);
    default:
      throw new ErroreFatale(`Fornitore sconosciuto per il modello "${id}".`);
  }
}
