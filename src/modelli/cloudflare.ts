import sharp from 'sharp';
import type { ConfigModello, Modello } from '../tipi.js';
import { ErroreFatale, ErroreHttp, conRiprova } from './errori.js';

/** Dimensioni di uscita per FLUX.2: lato lungo 1024, multipli di 16, tra 256 e 1920. */
export function dimensioniFlux(larghezza: number, altezza: number): { larghezza: number; altezza: number } {
  const scala = 1024 / Math.max(larghezza, altezza);
  const arrotonda = (v: number) => Math.min(1920, Math.max(256, Math.round((v * scala) / 16) * 16));
  return { larghezza: arrotonda(larghezza), altezza: arrotonda(altezza) };
}

/**
 * FLUX.2 klein su Cloudflare Workers AI.
 * Le immagini di riferimento devono essere più piccole di 512×512, quindi il dettaglio è limitato:
 * serve per collaudare il flusso con un modello vero, non per giudicare la qualità finale.
 */
export function creaCloudflare(id: string, config: ConfigModello): Modello {
  if (!config.idModello) throw new ErroreFatale(`Il modello "${id}" non ha idModello nella configurazione.`);
  const idModello = config.idModello;

  const credenziali = () => {
    const account = process.env.CLOUDFLARE_ACCOUNT_ID;
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!account || !token) {
      throw new ErroreFatale('Mancano CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN nel file .env (vedi README).');
    }
    return { account, token };
  };

  return {
    id,
    descrizione: config.descrizione,
    costoStimatoUsd: config.costoStimatoUsd,
    controllaConfigurazione() {
      credenziali();
    },
    async genera(input) {
      const { account, token } = credenziali();

      const riferimento = await sharp(input.immagine)
        .resize({ width: 511, height: 511, fit: 'inside' })
        .jpeg({ quality: 90 })
        .toBuffer();
      const uscita = dimensioniFlux(input.larghezza, input.altezza);

      const risposta = await conRiprova(async () => {
        // FLUX non ha un messaggio di sistema: gli strati vanno tutti nello stesso prompt.
        const form = new FormData();
        form.append('prompt', `${input.prompt.sistema}\n\n${input.prompt.utente}`);
        form.append('width', String(uscita.larghezza));
        form.append('height', String(uscita.altezza));
        form.append('seed', String(input.seme));
        form.append('input_image_0', new Blob([new Uint8Array(riferimento)], { type: 'image/jpeg' }), 'originale.jpg');

        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${idModello}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        if (!res.ok) throw new ErroreHttp(res.status, await res.text());
        return (await res.json()) as { result?: { image?: string } };
      });

      const base64 = risposta.result?.image;
      if (!base64) throw new Error('Cloudflare non ha restituito un\'immagine.');
      return { immagine: Buffer.from(base64, 'base64'), costoUsd: config.costoStimatoUsd };
    },
  };
}
