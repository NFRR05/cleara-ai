/** Errore che deve fermare tutta l'esecuzione (credenziali mancanti, modello inesistente…). */
export class ErroreFatale extends Error {}

export class ErroreHttp extends Error {
  constructor(
    readonly status: number,
    messaggio: string,
  ) {
    super(`HTTP ${status}: ${messaggio.slice(0, 300)}`);
  }
}

function statoErrore(e: unknown): number | undefined {
  const s = (e as { status?: unknown; code?: unknown })?.status ?? (e as { code?: unknown })?.code;
  return typeof s === 'number' ? s : undefined;
}

/** Errori temporanei per cui vale la pena riprovare: troppe richieste o servizio non disponibile. */
export function erroreTemporaneo(e: unknown): boolean {
  const stato = statoErrore(e);
  if (stato !== undefined) return stato === 429 || stato >= 500;
  const msg = String((e as Error)?.message ?? e);
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed|\b429\b|\b503\b/i.test(msg);
}

/** Errori di configurazione: inutile continuare con le altre foto. */
export function erroreFatale(e: unknown): boolean {
  if (e instanceof ErroreFatale) return true;
  const stato = statoErrore(e);
  if (stato === 401 || stato === 403 || stato === 404) return true;
  const msg = String((e as Error)?.message ?? e);
  return /PERMISSION_DENIED|UNAUTHENTICATED|Could not load the default credentials|NOT_FOUND/i.test(msg);
}

export const attesa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Riprova una chiamata in caso di errori temporanei, con attese crescenti (2 s, 6 s, 18 s). */
export async function conRiprova<T>(fn: () => Promise<T>, tentativi = 3): Promise<T> {
  let ultimo: unknown;
  for (let i = 0; i <= tentativi; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      if (!erroreTemporaneo(e) || i === tentativi) throw e;
      await attesa(2000 * 3 ** i);
    }
  }
  throw ultimo;
}
