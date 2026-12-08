import { GoogleGenAI } from '@google/genai';
import type { ConfigModello, Modello } from '../tipi.js';
import { rapportoAspettoSupportato } from '../util/immagini.js';
import { ErroreFatale, conRiprova } from './errori.js';

let client: GoogleGenAI | null = null;

/** Client Vertex AI: usa le credenziali predefinite di Google Cloud (vedi README). */
export function clientVertex(): GoogleGenAI {
  if (!client) {
    const project = process.env.GOOGLE_CLOUD_PROJECT;
    if (!project) {
      throw new ErroreFatale(
        'Manca GOOGLE_CLOUD_PROJECT nel file .env. Vedi il README, sezione "Fase 3 · Google Cloud".',
      );
    }
    client = new GoogleGenAI({
      vertexai: true,
      project,
      location: process.env.GOOGLE_CLOUD_LOCATION || 'global',
    });
  }
  return client;
}

/** Rende comprensibili gli errori di accesso più comuni. */
export function spiegaErroreVertex(e: unknown): unknown {
  const msg = String((e as Error)?.message ?? e);
  if (/Could not load the default credentials/i.test(msg)) {
    return new ErroreFatale(
      'Credenziali Google non trovate. Esegui "gcloud auth application-default login" (vedi README, "Fase 3 · Google Cloud").',
    );
  }
  if (/PERMISSION_DENIED|SERVICE_DISABLED|has not been used in project/i.test(msg)) {
    return new ErroreFatale(
      `Accesso negato da Google Cloud: controlla che l'API Vertex AI sia attiva nel progetto e che l'account abbia i permessi. Dettaglio: ${msg.slice(0, 200)}`,
    );
  }
  return e;
}

export function vertexConfigurato(): boolean {
  return Boolean(process.env.GOOGLE_CLOUD_PROJECT);
}

/** Modelli d'immagine Gemini (Nano Banana) su Vertex AI. */
export function creaVertex(id: string, config: ConfigModello): Modello {
  if (!config.idModello) throw new ErroreFatale(`Il modello "${id}" non ha idModello nella configurazione.`);
  const idModello = config.idModello;

  return {
    id,
    descrizione: config.descrizione,
    costoStimatoUsd: config.costoStimatoUsd,
    controllaConfigurazione() {
      clientVertex();
    },
    async genera(input) {
      const risposta = await conRiprova(() =>
        clientVertex().models.generateContent({
          model: idModello,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: 'image/jpeg', data: input.immagine.toString('base64') } },
                { text: input.prompt.utente },
              ],
            },
          ],
          config: {
            systemInstruction: input.prompt.sistema,
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: {
              aspectRatio: rapportoAspettoSupportato(input.larghezza, input.altezza),
              ...(config.dimensioneImmagine ? { imageSize: config.dimensioneImmagine } : {}),
            },
          },
        }),
      ).catch((e) => {
        throw spiegaErroreVertex(e);
      });

      const candidato = risposta.candidates?.[0];
      const parti = candidato?.content?.parts ?? [];
      const immagine = parti.find((p) => p.inlineData?.data)?.inlineData?.data;
      if (!immagine) {
        const motivo = candidato?.finishReason ?? risposta.promptFeedback?.blockReason ?? 'nessun motivo indicato';
        const testo = parti
          .map((p) => p.text)
          .filter(Boolean)
          .join(' ')
          .slice(0, 200);
        throw new Error(`Il modello non ha restituito un'immagine (${motivo})${testo ? `: ${testo}` : ''}`);
      }

      return {
        immagine: Buffer.from(immagine, 'base64'),
        costoUsd: config.costoStimatoUsd,
        utilizzo: risposta.usageMetadata,
      };
    },
  };
}
