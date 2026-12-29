# Tizen OS Ambilight, edizione italiana

**Ambilight per le TV Samsung, direttamente dal processore video.** Senza splitter HDMI e senza fotocamera.

Questa è la versione italiana di [tizen-os-ambilight](https://github.com/exzos28/tizen-os-ambilight) di [exzos28](https://github.com/exzos28), distribuita con licenza [MIT](LICENSE). Versione di partenza: 1.6.0. Il progetto, il codice originale e le fotografie sono del suo autore.

**[Guida illustrata](docs/guida/index.html)** e **[sito](docs/index.html)**: pagine statiche in `docs/`, pronte per GitHub Pages (in alternativa aprile nel browser dopo aver scaricato il codice).

> [!IMPORTANT]
> Questa edizione **non ha release pubblicate**. I file delle release del progetto originale e la voce nel catalogo di Apps2Samsung installano l'**interfaccia originale in inglese**. Per l'italiano, firmware e app TV vanno compilati da questo codice.

![Installazione reale della striscia LED](docs/assets/hardware/tv-led-strip-installation.webp)

*Esempio reale di installazione della striscia LED sul retro del televisore, lungo il perimetro dello schermo.*
*Foto: exzos28, progetto originale tizen-os-ambilight (licenza MIT)*

## Come funziona

```mermaid
flowchart LR
  subgraph TV["TV Samsung"]
    direction TB
    VP["Processore video<br/><small>misura i colori ai bordi</small>"]
    SVC["Servizio .NET<br/><small>14 campioni · circa 7 al secondo</small>"]
    APP["App TV<br/><small>comandi e stato</small>"]
    VP --> SVC
    APP <-. MessagePort .-> SVC
  end
  PHONE["Telefono<br/><small>web controller</small>"]
  ESP["ESP32<br/><small>interpola · corregge · ammorbidisce</small>"]
  STRIP["Striscia LED<br/><small>WS2811 · 12 V</small>"]
  HH["HyperHDR<br/><small>facoltativo</small>"]
  SVC -- "UDP" --> ESP
  APP -- "HTTP" --> ESP
  PHONE -- "HTTP" --> ESP
  ESP --> STRIP
  SVC -. "TCP 19400" .-> HH
```

La TV trova i controller da sola.

## TV supportate

L'app si installa da Tizen 5.5 in poi (TV dal 2020). La cattura richiede anche l'hardware di misura dell'immagine che Samsung ha aperto per Hue Sync, quindi non tutti i modelli lo hanno. I dati provengono dalle segnalazioni al progetto originale.

| Modello | Anno | Tizen | Stato |
|---|---|---|---|
| S95H · S90H · S85H | 2026 | 9.0 – 10.0 | ✅ Supporto confermato [#36](https://github.com/exzos28/tizen-os-ambilight/issues/36) [#35](https://github.com/exzos28/tizen-os-ambilight/issues/35) [#56](https://github.com/exzos28/tizen-os-ambilight/issues/56) |
| QN90D · QN92D · Q70D · Q60D · S85D | 2024 | 8.0 – 9.0 | ✅ Supporto confermato [#46](https://github.com/exzos28/tizen-os-ambilight/issues/46) [#78](https://github.com/exzos28/tizen-os-ambilight/issues/78) |
| S90C | 2023 | 7.0 | ✅ Supporto confermato [#15](https://github.com/exzos28/tizen-os-ambilight/issues/15) |
| S95B | 2022 | 6.5 | ✅ Supporto confermato [#14](https://github.com/exzos28/tizen-os-ambilight/issues/14) |
| Q8FA | — | — | ✅ Supporto confermato [#63](https://github.com/exzos28/tizen-os-ambilight/issues/63) |
| BU8000 | 2022 | 6.5 | ⏳ In attesa di verifica [#16](https://github.com/exzos28/tizen-os-ambilight/issues/16) |
| AU7002 · Q60A | 2021 | 6.0 | ✅ Supporto confermato¹ [#61](https://github.com/exzos28/tizen-os-ambilight/issues/61) [#57](https://github.com/exzos28/tizen-os-ambilight/issues/57) |
| AU9000 · AU7600 | 2021 | 6.0 | ⏳ In attesa di verifica [#54](https://github.com/exzos28/tizen-os-ambilight/issues/54) [#45](https://github.com/exzos28/tizen-os-ambilight/issues/45) |
| Q90T · Q80T · TU8079 | 2020 | 5.5 | ⏳ In attesa di verifica [#38](https://github.com/exzos28/tizen-os-ambilight/issues/38) [#62](https://github.com/exzos28/tizen-os-ambilight/issues/62) [#37](https://github.com/exzos28/tizen-os-ambilight/issues/37) |
| Q6F | — | — | ⏳ In attesa di verifica [#2](https://github.com/exzos28/tizen-os-ambilight/issues/2) |

¹ Dalla [v1.5.0](https://github.com/exzos28/tizen-os-ambilight/releases/tag/v1.5.0), installata con un certificato Partner. Su queste TV l'app legge il video da sé, quindi menu, l'app stessa e video protetti (Netflix, HDMI con HDCP) restano al buio.

## Per cominciare

1. [Controlla la TV](docs/guida/compatibilita.html) prima di comprare.
2. Procura i [componenti](docs/guida/componenti.html): ESP32 classico (ESP32-WROOM-32), striscia WS2811 a 12 V, alimentatore 12 V, convertitore 12→5 V, condensatori, resistenza da 330 Ω.
3. [Monta](docs/guida/montaggio.html) seguendo lo schema (GPIO 23 → 330 Ω → dati; misura 5 V prima di collegare l'ESP32).
4. [Compila e carica il firmware](docs/guida/firmware.html):

   ```sh
   cd esp32/web && npm install
   cd .. && pio run -t upload
   ```
5. [Collega il Wi-Fi](docs/guida/wifi.html) (rete `ambilight-setup`), poi [calibra](docs/guida/calibrazione.html).
6. [Compila e installa l'app sulla TV](docs/guida/app-tv.html):

   ```sh
   cd tv/app && npm ci && npm run build
   ```

   poi compila ed esegui il progetto `tv/ui` da VS Code con l'estensione Tizen.

Problemi? [Risoluzione dei problemi](docs/guida/problemi.html). HyperHDR: [capitolo facoltativo](docs/guida/hyperhdr.html).

## Documentazione tecnica (in inglese)

[Architettura](docs/ARCHITECTURE.md) · [Rete e protocollo](docs/NETWORKING.md) · [Hardware](docs/HARDWARE.md) · [Installazione](docs/INSTALL.md) · [Costruzione](docs/BUILDING.md) · [Aggiornamenti](docs/UPDATING.md) · [HyperHDR](docs/HYPERHDR.md) · [App TV](tv/README.md) · [Kit UI](packages/ui/README.md) · [Strumenti](tools/README.md) · [Contribuire](docs/CONTRIBUTING.md) · [Licenza MIT](LICENSE)

<sub>Creato a scopo didattico tramite reverse engineering. Non si assume alcuna responsabilità per l'uso di questo codice, incluse violazioni dei termini di servizio di terzi o danni alle apparecchiature. Usalo a tuo rischio.</sub>
