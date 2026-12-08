export type Modalita = 'fedele' | 'virtuale';
export type Canale = 'airbnb' | 'booking' | 'idealista' | 'generico';
export const CANALI: Canale[] = ['airbnb', 'booking', 'idealista', 'generico'];

/** Un preset: le istruzioni (strato 3 del prompt) più le regole per giudicare il risultato. */
export interface Preset {
  id: string;
  nome: string;
  modalita: Modalita;
  crediti: number;
  descrizione: string;
  /** Istruzioni per il modello, in inglese. */
  istruzioni: string;
  /** Se presente, il preset si applica solo a queste stanze (nome della cartella). */
  stanze?: string[];
  /** Quota massima di contorni nuovi (0-1): oltre, il modello ha probabilmente aggiunto qualcosa. */
  maxContorniNuovi?: number;
  /** Quota massima di contorni spariti (0-1): oltre, il modello ha probabilmente tolto o spostato qualcosa. */
  maxContorniSpariti?: number;
}

/** Soglie predefinite del controllo strutturale, se il preset non ne indica. */
export const SOGLIE_PREDEFINITE: Record<Modalita, { nuovi: number; spariti: number }> = {
  fedele: { nuovi: 0.2, spariti: 0.45 },
  virtuale: { nuovi: 0.35, spariti: 0.6 },
};

export interface Brand {
  nome?: string;
  /** Atmosfera della struttura, in inglese: entra nel prompt solo come luce e colore. */
  atmosfera: string;
}

export interface PromptCompilato {
  /** Strati 1 e 4: regole che nulla può scavalcare. */
  sistema: string;
  /** Strati 2, 3, 5 e 6: stanza, preset, brand, nota del cliente. */
  utente: string;
}

export interface InputGenerazione {
  /** Foto originale già preparata (JPEG, orientamento corretto, senza metadati). */
  immagine: Buffer;
  larghezza: number;
  altezza: number;
  prompt: PromptCompilato;
  /** Numero del tentativo: i modelli che lo supportano lo usano come seme. */
  seme: number;
}

export interface OutputGenerazione {
  immagine: Buffer;
  costoUsd: number;
  /** Dati d'uso restituiti dal fornitore (token ecc.), salvati per ricalcolare i costi. */
  utilizzo?: unknown;
}

export interface Modello {
  id: string;
  descrizione: string;
  costoStimatoUsd: number;
  /** Controlla credenziali e configurazione prima di partire; lancia un errore se manca qualcosa. */
  controllaConfigurazione?(): void;
  genera(input: InputGenerazione): Promise<OutputGenerazione>;
}

export interface Giudizio {
  fuoriRegole: boolean;
  motivo: string;
  costoUsd: number;
}

export interface Tentativo {
  numero: number;
  file?: string;
  costoUsd: number;
  durataMs: number;
  punteggioStruttura?: number;
  contorniNuovi?: number;
  contorniSpariti?: number;
  /** Rapporto tra le proporzioni del risultato e dell'originale (1 = identiche). */
  rapportoAspetto?: number;
  giudizio?: Giudizio;
  superato: boolean;
  motivoScarto?: string;
  errore?: string;
}

export interface Risultato {
  id: string;
  /** Percorso della foto, relativo alla cartella delle foto. */
  foto: string;
  stanza: string;
  preset: string;
  modalita: Modalita;
  modello: string;
  canale: Canale;
  prompt: PromptCompilato;
  tentativi: Tentativo[];
  costoTotaleUsd: number;
  superatoAuto: boolean;
  fileFinale?: string;
  data: string;
}

export type Voto = 'ok' | 'rifare' | 'inventato';
export const VOTI: Voto[] = ['ok', 'rifare', 'inventato'];

export interface Valutazione {
  id: string;
  voto: Voto;
  nota?: string;
  data: string;
}

export interface ConfigModello {
  fornitore: 'mock' | 'vertex' | 'cloudflare';
  descrizione: string;
  idModello?: string;
  costoStimatoUsd: number;
  dimensioneImmagine?: string;
  probabilitaErrore?: number;
}

export interface ConfigBanco {
  budgetUsd: number;
  cambioUsdEur: number;
  margineObiettivo: number;
  valoreCreditoEur: Record<string, number>;
  porta: number;
  brand: Brand | null;
  modelli: Record<string, ConfigModello>;
  giudice: { idModello: string; costoStimatoUsd: number };
}

export interface Esperimento {
  nome: string;
  data: string;
  modello: string;
  canale: Canale;
  cartellaFoto: string;
  preset: string[];
  tentativiMassimi: number;
  giudice: boolean;
}
