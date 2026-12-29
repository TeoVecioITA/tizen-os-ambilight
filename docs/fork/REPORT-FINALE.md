# Report finale: edizione italiana

Branch `feat/edizione-italiana`, partendo da `f445357` (versione 1.6.0). Nulla è stato pubblicato. Analisi iniziale: [ANALISI-E-PIANO.md](ANALISI-E-PIANO.md).

## 1. Cosa è stato fatto

Il progetto originale era già solido: ho evitato riscritture e ho aggiunto lingua italiana, stati di connessione più chiari, sito e guida.

## 2. Sito

`docs/index.html`: navigazione, hero, funzionamento, funzionalità, hardware, compatibilità, installazione, pro e contro, FAQ. HTML statico senza framework, pronto per GitHub Pages (cartella `docs/`).

## 3. Guida

Dieci capitoli in `docs/guida/` (introduzione, compatibilità, componenti, montaggio, firmware, Wi-Fi, calibrazione, app TV, HyperHDR, problemi con 15 voci), con schemi SVG di cablaggio, pixel e numerazione.

## 4. Foto

Entrambe importate byte per byte in `docs/assets/hardware/` (`esp32-controller-enclosure.webp`, `tv-led-strip-installation.webp`), con credito a exzos28 (MIT): sono le stesse inquadrature già presenti nel repository originale. Aggiunti due disegni SVG ingrandibili e una versione annotata in `docs/assets/img/`. Sono disegni ricavati dalle foto, non vettorizzazioni né schemi elettrici.

**Attenzione:** nella foto del controller il filo rosso non arriva al pin `VIN`. Non copiare quel collegamento: segui lo schema di cablaggio.

## 5. Web controller

Italiano; scheda Stato con server web, Wi-Fi, TV, fotogrammi, uscita LED (stimata) e salute; notifiche solo sui cambiamenti; stato "sconosciuto" quando il controller non risponde; interrogazioni ogni 5 s invece di 2 s quando è irraggiungibile; conferma prima di cambiare rete o pin dati; due colonne su schermi larghi.

Corretto un difetto: con il controller irraggiungibile la Home continuava a mostrare gli ultimi dati come attuali.

## 6. App TV

Italiano, messaggi noti del servizio tradotti, errori mostrati quando il servizio è spento (prima i comandi non facevano nulla), layout adattato ai testi più lunghi.

## 7. Rete

Nuovo campo facoltativo `last_discovery_ms` in `GET /metrics` (compatibile con client e firmware precedenti). Riconnessione, access point di riserva e scoperta esistevano già e non sono stati modificati. Risposte HTTP del firmware in italiano.

## 8. File principali

`esp32/web/src/connection.ts` (nuovo), `esp32/web/src/screens/`, `esp32/src/WebPortal.cpp`, `esp32/src/DiscoveryResponder.*`, `packages/ui`, `tv/app/src/` (nuovo `i18n.ts`), `docs/`, `README.md`.

## 9. Verifiche

| Verifica | Esito |
|---|---|
| Test protocollo / kit UI / stati di connessione | 70/70, 9/9, 6/6 |
| Test firmware su PC (con `zig c++`, non con `pio test`) | 70/70, rieseguiti dopo le modifiche |
| Build firmware | riuscita: flash 932 041 → 934 201 byte, RAM invariata |
| Web controller | build e tipi ok; 23,86 → 25,62 kB compressi |
| App TV | build ok; JS 136,67 → 143,66 kB |
| Sito | 461 riferimenti locali senza errori; provato a 390 e 1440 px |
| Script Python | compilano |

Le interfacce sono state provate nel browser con dati simulati.

## 10. Cosa non è verificato

- Nessuna prova su ESP32, striscia LED o TV veri.
- Servizio TV (.NET) non compilato (manca l'SDK) e non modificato: alcuni suoi errori restano in inglese.
- Pacchetto `.wgt` non creato. Apps2Samsung e le release originali installano l'interfaccia in inglese.
- Chromium 69, Safari, Firefox e telefoni veri non provati. CI mai eseguita.
- Restano in inglese `INSTALL`, `BUILDING`, `HARDWARE`, `HYPERHDR`, `UPDATING`, `NETWORKING`, `CONTRIBUTING`, `ARCHITECTURE`, `RESEARCH` e `protocol/`; alcuni citano etichette non più uguali. I primi sette rimandano in testa alla guida italiana.
- Notifiche non realizzate: Wi-Fi collegato/scollegato (perdendo il Wi-Fi anche la pagina resta scollegata: viene mostrato "non raggiungibile") e aggiornamento avviato/fallito (non esiste un canale dal controller alla pagina). Si riconosce solo il cambio di versione a fine aggiornamento.
- I link del README a `docs/guida/*.html` su github.com mostrano il sorgente finché non si attiva GitHub Pages.
- I link "GitHub" puntano al progetto originale: il fork non ha ancora un indirizzo.

## File del firmware italiano

`ambilight-esp32-factory.bin` (indirizzo `0x0`, **cancella le impostazioni salvate**), `ambilight-esp32-app.bin` (aggiornamento, le conserva) e `SHA256SUMS.txt` sono nella cartella `deliverables/`, accanto al repository. Non sono stati provati su hardware.

## 11. Miglioramenti futuri

| # | Nome e file | Oggi → problema | Perché conta | Proposta | Priorità / impegno |
|---|---|---|---|---|---|
| 1 | Autenticazione API (`esp32/src/WebPortal.cpp`) | Nessun accesso protetto, CORS `*` | Un dispositivo in rete, o una pagina web aperta, può cambiare il Wi-Fi | Password o token per le richieste POST, controllo dell'origine | Alta / media |
| 2 | Password OTA predefinita (`protocol/constants.json`) | `123456` | Chiunque in rete può caricare firmware | Password casuale o obbligo di cambiarla | Alta / bassa |
| 3 | Hotspot aperto (`esp32/src/NetworkManager.cpp`) | `softAP` senza password | La password del Wi-Fi viaggia su rete non cifrata | WPA2 con password per dispositivo | Media / media |
| 4 | Risposta alla scoperta in AP (`esp32/src/DiscoveryResponder.cpp`) | Risponde con `WiFi.localIP()` | In modalità access point l'indirizzo è 0.0.0.0 | Usare `NetworkManager::ipAddress()` | Bassa / bassa |
| 5 | Stato errore permanente (`tv/app/src/screens/Outputs.tsx:362`) | `controllerRow` senza stato precedente | Con firmware vecchi un errore passato può restare visibile (dedotto dal codice) | Passare lo stato precedente | Bassa / bassa |
| 6 | Procedura guidata (`tv/app/src/screens/Setup.tsx`) | "Fine" appena le impostazioni sono accettate | HyperHDR può non essere ancora collegato | Attendere la connessione o "Fine comunque" | Media / bassa |
| 7 | Errori del servizio (`tv/service`) | Testo libero in inglese | L'utente non li capisce | Codici di errore tradotti dall'app | Media / media |
| 8 | Aggiornamento dal browser (`esp32`) | Solo ArduinoOTA e USB | Serve un computer con gli strumenti | Caricamento da pagina, solo dopo il punto 1 | Media / media |
| 9 | Release italiana (`.github/workflows`) | Il fork non pubblica file | Chi inizia deve compilare | Release con firmware e `.wgt` | Alta / media |
| 10 | Test delle interfacce (`esp32/web`, `tv/app`) | Nessun test automatico delle schermate | Regressioni di testo e telecomando passano inosservate | Test nel browser sui mock | Media / media |

## 12. Git

Commit locali sul branch `feat/edizione-italiana`; il remoto originale è rinominato `upstream`; nessun push. Autore dei commit: segnaposto `Edizione italiana <noreply@example.invalid>` (configurazione solo locale).

## Aggiornamento: Tizen OS Ambilight Reimagined

Dopo questo report il progetto ha preso il nome **Tizen OS Ambilight Reimagined**: inglese predefinito e italiano selezionabile in web controller, app TV, sito e guida; introduzione animata nel web controller; `README.md` (inglese) e `README.it.md`; pubblicato sul fork `TeoVecioITA/tizen-os-ambilight`. Dove il testo sopra dice che l'interfaccia è solo in italiano o che il fork non ha un indirizzo, è superato. Restano validi i limiti: nessuna prova su hardware reale, pacchetto TV (`.wgt`) e servizio .NET non compilati. Misure attuali: pagina web 94,4 kB (30,3 compressi), flash firmware 938 489 byte.
