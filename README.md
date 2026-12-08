# Cleara · banco di prova

Il primo pezzo di Cleara: un banco di prova che fa passare foto vere, scattate con lo smartphone, attraverso i preset, poi le controlla e le fa valutare a mano.
Serve a rispondere, prima di costruire l'app, alle domande che decidono il prodotto:

- la qualità "da fotografo" regge su foto fatte col telefono?
- quante volte il modello inventa o toglie qualcosa?
- quanti tentativi servono in media, e quanto costa davvero una foto riuscita?
- quanti crediti far pagare per ogni preset?

```
foto ──► preset ──► prompt a strati ──► modello AI ──► controlli automatici ──► revisione a mano ──► report
                                                        (contorni + giudice AI)     (OK / da rifare / inventato)
```

Il codice di `src/prompt`, `src/modelli` e `src/controlli` è pensato per essere riusato così com'è nella web app.

## Requisiti

- [Node.js](https://nodejs.org) 20 o più recente
- per la fase 3: un account Google Cloud e la [gcloud CLI](https://cloud.google.com/sdk/docs/install)

## Avvio rapido (5 minuti, costo zero)

```bash
npm install
npm run foto-esempio                                   # crea 15 foto finte in foto-esempio/
npm run banco -- --foto foto-esempio --modello mock --preset tutti
npm run revisione                                      # apri http://localhost:4173
npm run report                                         # tabella con i numeri
```

Il modello `mock` è finto: schiarisce la foto e ogni tanto "inventa" un mobile, così si vede che i controlli lo scartano e riprovano.

## Le tre fasi

### Fase 1 · Sviluppo: modello finto

Costo zero. Serve a provare coda, controlli, pagina di revisione e report. Vedi l'avvio rapido.

### Fase 2 · Primo collaudo: Cloudflare Workers AI (gratis ogni giorno)

FLUX.2 klein su Cloudflare. La quota gratuita basta per circa 6 modifiche al giorno, e la foto di riferimento viene ridotta sotto i 512 pixel: serve a collaudare il flusso con un modello vero, non a giudicare la qualità.

1. Crea un account gratuito su [Cloudflare](https://dash.cloudflare.com).
2. Copia l'**Account ID** (lo trovi nella home della dashboard).
3. Crea un **API token** con il permesso "Workers AI" (Profilo › API Tokens).
4. Copia `.env.example` in `.env` e compila `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_API_TOKEN`.
5. Prova: `npm run banco -- --modello flux-klein --limite 3 --preset luce-naturale`

### Fase 3 · Test su 500 foto: Google Cloud (credito gratuito da 300 $)

I nuovi account Google Cloud ricevono 300 $ di credito validi 90 giorni, usabili su Vertex AI, dove girano Nano Banana 2 e Nano Banana Pro: gli stessi modelli che useremmo in produzione.
Attenzione: il credito vale su **Vertex AI**, non sulla Gemini API di AI Studio. Questo banco usa Vertex AI.

1. Attiva la prova gratuita su [cloud.google.com/free](https://cloud.google.com/free) e crea un progetto. Copia l'**ID progetto**.
2. Nella console apri **API e servizi › Libreria**, cerca **Vertex AI API** e premi **Abilita**.
3. Imposta un avviso di spesa: **Fatturazione › Budget e avvisi**, con soglie al 50%, 90% e 100%.
4. Installa la gcloud CLI ed entra con il tuo account:
   ```bash
   gcloud auth application-default login
   gcloud config set project ID-DEL-PROGETTO
   ```
5. Nel file `.env` metti `GOOGLE_CLOUD_PROJECT=ID-DEL-PROGETTO` (e lascia `GOOGLE_CLOUD_LOCATION=global`).
6. Prima un giro minimo, per controllare che tutto funzioni:
   ```bash
   npm run banco -- --modello nb2 --limite 2 --preset luce-naturale
   ```
7. Poi il test vero. Con 500 foto e 3 preset sono 1.500 lavori:
   ```bash
   npm run banco -- --modello nb2 --preset luce-naturale,hdr-interni,decluttering-leggero --prova   # solo la stima
   npm run banco -- --modello nb2 --preset luce-naturale,hdr-interni,decluttering-leggero --esperimento test-500
   ```
   La stima è di circa 160 $ (1.500 lavori × 0,082 $ × 1,3 per i tentativi ripetuti), dentro il credito.
   Se il giro si interrompe, rilancia lo stesso comando con lo stesso `--esperimento`: riprende da dove si era fermato.

Con Google configurato si attiva da solo anche il **giudice AI** (Gemini 2.5 Flash), che confronta originale e risultato e scarta le modifiche fuori regola.

> I costi in `config/banco.config.json` sono stime: aggiornali con il listino Vertex AI. Il dato vero della spesa è nella console di fatturazione Google.

## Preparare le foto

Metti le foto in `foto/`, una sottocartella per tipo di stanza:

```
foto/
  camera/      bagno/      cucina/      soggiorno/
  esterno/     vista/      ingresso/    terrazzo/ …
```

Il nome della cartella diventa la stanza nel prompt (`camera` → bedroom, `esterno` → exterior…). Foto fuori da una sottocartella: la stanza la riconosce il modello. Il preset "tramonto" si applica solo a `esterno` e `vista`.

- **Formati**: JPEG, PNG o WebP. Le foto HEIC degli iPhone non si leggono: su iPhone imposta *Impostazioni › Fotocamera › Formati › Più compatibile*, oppure esportale in JPEG.
- **Privacy**: chiedi il consenso scritto ai proprietari e sfoca volti e targhe. Il banco toglie tutti i metadati (compresa la posizione GPS) prima di mandare la foto al modello. Le cartelle `foto/` e `data/` sono escluse da Git: le foto dei clienti non finiscono mai su GitHub.
- **Il campione da 500**: mescola tipi di stanza, luce buona e cattiva, telefoni diversi, case e strutture diverse.

## Comandi

| Comando | A cosa serve |
| --- | --- |
| `npm run banco -- [opzioni]` | Genera e controlla i risultati |
| `npm run revisione` | Pagina per valutare a mano (http://localhost:4173) |
| `npm run report [-- --esperimento nome]` | Tabella con i numeri, salvata anche in `report.md` |
| `npm run foto-esempio` | Crea foto finte per le prove |
| `npm test` | Test automatici |

Opzioni di `npm run banco` (le vedi anche con `npm run banco -- --aiuto`):

| Opzione | Default | |
| --- | --- | --- |
| `--foto <cartella>` | `foto` | Cartella delle foto |
| `--preset <a,b>` | `luce-naturale,hdr-interni,verticali-dritte` | Preset separati da virgola, oppure `tutti` |
| `--modello <id>` | `mock` | `mock`, `flux-klein`, `nb2`, `nb-pro` |
| `--canale <canale>` | `airbnb` | `airbnb`, `booking`, `idealista`, `generico` |
| `--tentativi <n>` | `2` | Tentativi massimi per foto e preset |
| `--limite <n>` | | Usa solo le prime n foto |
| `--parallelo <n>` | `2` | Generazioni in contemporanea |
| `--esperimento <nome>` | data e modello | Se esiste già, riprende |
| `--nota <testo>` | | Nota del cliente (strato 6), per provarne l'effetto |
| `--senza-giudice` | | Solo controllo dei contorni |
| `--prova` | | Solo stima dei costi |
| `--forza` | | Parte anche oltre il budget |

## Come decide se un risultato è buono

Per ogni tentativo, in quest'ordine:

1. **Proporzioni**: se cambiano più del 6%, la foto è stata ritagliata o deformata.
2. **Contorni nuovi**: muri, porte, finestre e mobili hanno contorni netti. Un cambio di luce non crea contorni nuovi, un oggetto inventato sì. Se superano `maxContorniNuovi` del preset, il risultato è scartato.
3. **Contorni spariti**: se superano `maxContorniSpariti`, probabilmente qualcosa è stato tolto o spostato.
4. **Giudice AI** (solo con Google configurato): un modello confronta le due foto e dice se la modifica è andata oltre il preset.

Se un controllo fallisce si riprova, fino a `--tentativi`. Le soglie sono una prima versione: il report mostra i contorni nuovi medi delle foto giudicate OK e di quelle "inventate", e la soglia giusta sta in mezzo.

## Revisione a mano

`npm run revisione` apre una pagina con originale e risultato affiancati.

- **1** OK, pubblicabile · **2** Da rifare · **3** Ha inventato o tolto qualcosa · **← →** foto precedente e successiva
- filtri per "da valutare", per voto e per preset; si vedono anche i tentativi scartati
- puoi cambiare idea: vale l'ultimo voto

Con 1.500 risultati conviene dividersi il lavoro tra più persone, per preset.

La pagina segue il design system Orbita (brand manual 1.2): Inter Tight in due pesi ospitato in locale, palette abisso, nero, bianchi, cobalto e lime, bottoni da 48 px con raggio 12 e testo che scorre in su in hover, schede con raggio 20. Le animazioni si spengono se il sistema chiede di ridurre il movimento.

## Il report

`npm run report` dà, per ogni preset:

- quanti risultati passano i controlli al primo tentativo e quanti tentativi servono in media;
- le percentuali di OK, da rifare e inventati sulle valutazioni a mano;
- il **costo per foto OK**: tutta la spesa, tentativi scartati compresi, divisa per le foto davvero buone;
- i **crediti suggeriti** per il preset, perché il piano più economico tenga il margine obiettivo (in `config/banco.config.json`: valore del credito, margine e cambio dollaro-euro, da aggiornare).

## Preset

Ogni preset è un file in `presets/`:

```json
{
  "id": "luce-naturale",
  "nome": "Luce naturale",
  "modalita": "fedele",
  "crediti": 1,
  "descrizione": "…",
  "istruzioni": "Istruzioni per il modello, in inglese",
  "maxContorniNuovi": 0.2,
  "maxContorniSpariti": 0.45
}
```

- `modalita`: `fedele` (ritocco: non si aggiunge niente) oppure `virtuale` (visualizzazione, da etichettare sempre).
- `stanze` (facoltativo): limita il preset ad alcune stanze, per esempio `["esterno", "vista"]`.

Il prompt viene composto a strati in `src/prompt/compila.ts`: regole base, stanza, preset, canale, brand, nota del cliente. Le regole base e quelle del canale vanno nel messaggio di sistema, e la nota del cliente non può scavalcarle.

## Struttura

```
config/banco.config.json   modelli, costi stimati, budget, valore del credito
presets/                   un file per preset
src/
  prompt/compila.ts        prompt a strati
  modelli/                 adattatori: mock, vertex (Nano Banana), cloudflare (FLUX)
  controlli/               contorni (struttura.ts) e giudice AI (giudice.ts)
  banco/                   esecuzione, registro della spesa, report
  revisione/               server e pagina di revisione
scripts/                   foto di esempio
test/                      test automatici
data/                      esperimenti, risultati e spesa (non va su Git)
```

Per aggiungere un fornitore (fal, Replicate…) basta un nuovo adattatore in `src/modelli/` con la stessa interfaccia, e una voce in `config/banco.config.json`.

## Costi e budget

- `budgetUsd` (default 250 $) ferma il banco prima di sforare il credito. Il registro sta in `data/spesa.json` e somma tutti gli esperimenti.
- Prima di partire il banco mostra la stima; con `--prova` mostra solo quella.
- Le chiamate che falliscono per errori temporanei (troppe richieste, servizio non disponibile) vengono ripetute con attese crescenti; quelle per credenziali mancanti fermano subito tutto.

## Prossimi passi verso l'MVP

- adattatore fal.ai per confrontare altri modelli sulle stesse foto;
- AI che riscrive la nota del cliente prima dello strato 6;
- etichetta UE e metadati C2PA all'export per la modalità virtuale;
- web app (account, crediti, Stripe, upload guidato con tutorial) che riusa `src/prompt`, `src/modelli` e `src/controlli`.
