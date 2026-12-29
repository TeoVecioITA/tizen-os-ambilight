<h1 align="center">🌈 Tizen OS Ambilight Reimagined</h1>

<p align="center">
  <b>Ambilight per le TV Samsung, direttamente dal processore video.</b><br>
  Una striscia LED dietro la TV segue i colori dell'immagine: senza fotocamera e senza splitter HDMI.
</p>

<p align="center">🇬🇧 <a href="README.md">English</a> · 🇮🇹 <b>Italiano</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT">
  <img src="https://img.shields.io/badge/Samsung_Tizen-5.5%2B-1428a0" alt="Samsung Tizen 5.5+">
  <img src="https://img.shields.io/badge/controller-ESP32-e7352c" alt="ESP32">
  <img src="https://img.shields.io/badge/lingue-EN_%7C_IT-3dd68c" alt="EN / IT">
</p>

<p align="center">
  <a href="#-cosa-aggiunge-reimagined">✨ Novità</a> · <a href="#-schermate">📸 Schermate</a> · <a href="#-hardware">🔧 Hardware</a> · <a href="#-per-cominciare">🚀 Avvio rapido</a> · <a href="#-guida">📖 Guida</a> · <a href="#-tv-supportate">📺 TV</a> · <a href="#-stato">📌 Stato</a>
</p>

---

<p align="center">
  <img src="docs/assets/hardware/tv-led-strip-installation.webp" width="420" alt="Retro di un televisore con la striscia LED lungo il perimetro">
  <br>
  <sub>Un'installazione reale della striscia. Foto: exzos28, progetto originale (licenza MIT).</sub>
</p>

Questo è un fork di [tizen-os-ambilight](https://github.com/exzos28/tizen-os-ambilight) di [exzos28](https://github.com/exzos28), a partire dalla versione 1.6.0. Il progetto, il codice originale e le fotografie sono del suo autore.

> [!IMPORTANT]
> Reimagined **non ha release pubblicate**: si compila da questo repository. I file delle release del progetto originale e la voce nel catalogo di Apps2Samsung installano il software originale, senza le novità qui sotto. **Nulla di ciò che è stato aggiunto è stato provato su hardware vero** (vedi [stato](#-stato)).

## ✨ Cosa aggiunge Reimagined

| Funzione | Cosa fa |
|---|---|
| 🌍 **Inglese e italiano** | Web controller e app TV, nella stessa compilazione. Di partenza l'inglese, si cambia dall'interfaccia: scheda *Dispositivo* o prima configurazione; sulla TV ultima voce del menu o primo passo della procedura guidata. |
| 📡 **Stato della connessione** | Riquadro *Stato* nel web controller: server web, Wi-Fi, TV, fotogrammi, uscita LED stimata, salute. Avvisi solo quando qualcosa cambia. |
| 🧹 **Niente dati vecchi** | Se il controller non risponde, il web controller dice che lo stato è sconosciuto. |
| 🔎 **Rilevamento della TV** | `GET /metrics` riporta `last_discovery_ms`: quando la TV ha cercato il controller l'ultima volta. |
| 🔒 **Più chiaro e prudente** | Conferma prima di cambiare rete o pin dati; l'app TV mostra gli errori anche a servizio spento. |
| 🎬 **Animazioni** | Una breve intro e transizioni fluide nel web controller, spente con il movimento ridotto. |
| 📚 **Guida e sito** | Dieci capitoli illustrati con schema di cablaggio, in due lingue. |

## 📸 Schermate

Con dati simulati.

<p align="center">
  <img src="docs/assets/screens/web-home.png" width="32%" alt="Web controller, scheda Home">
  &nbsp;
  <img src="docs/assets/screens/web-layout.png" width="32%" alt="Web controller, scheda Disposizione">
</p>
<p align="center">
  <img src="docs/assets/screens/tv-home.png" width="100%" alt="App per la TV, schermata Home">
</p>
<p align="center">
  <img src="docs/assets/screens/tv-outputs.png" width="49%" alt="App per la TV, schermata Uscite">
  <img src="docs/assets/screens/tv-diagnostics.png" width="49%" alt="App per la TV, schermata Diagnostica">
</p>

## 🧠 Come funziona

```mermaid
flowchart LR
  subgraph TV["TV Samsung"]
    direction TB
    VP["Processore video<br/><small>misura i colori ai bordi</small>"]
    SVC["Servizio<br/><small>14 campioni · circa 7 al secondo</small>"]
    APP["App TV<br/><small>comandi e stato</small>"]
    VP --> SVC
    APP <-. MessagePort .-> SVC
  end
  PHONE["Telefono<br/><small>web controller</small>"]
  ESP["ESP32<br/><small>interpola · corregge · ammorbidisce</small>"]
  STRIP["Striscia LED<br/><small>WS2811 · 12 V</small>"]
  HH["HyperHDR<br/><small>facoltativo</small>"]
  SVC -- "UDP 9001" --> ESP
  APP -- "HTTP" --> ESP
  PHONE -- "HTTP" --> ESP
  ESP --> STRIP
  SVC -. "TCP 19400" .-> HH
```

La TV trova i controller da sola.

## 🔧 Hardware

| Componente | Cosa prendere |
|---|---|
| Controller | Scheda **ESP32** classica (ESP32-WROOM-32). S2, S3 e C3 non sono previste dalla compilazione. |
| Striscia | **WS2811 a 12 V**, lunga quanto il perimetro della TV |
| Alimentatore | **12 V**, dimensionato sulla striscia con circa il 20% di margine |
| Convertitore | DC-DC **12 V → 5 V**, almeno 1 A |
| Minuteria | Condensatori 1000 µF e 100 µF, resistenza da 330 Ω, jack 5,5 × 2,1 mm, coppia JST-SM a 3 poli |

I dati escono da **GPIO 23**, passano dalla resistenza da 330 Ω e vanno alla striscia. Misura i 5 V del convertitore prima di collegare l'ESP32.

<p align="center">
  <img src="docs/assets/img/cablaggio.svg" width="520" alt="Schema di cablaggio">
</p>

## 🚀 Per cominciare

Servono una TV compatibile ([sotto](#-tv-supportate)), i componenti, un saldatore, un multimetro, [PlatformIO](https://platformio.org/install), [Node.js](https://nodejs.org/) (18 o successivo; 24 per l'app TV) e Tizen Studio o VS Code con l'estensione Tizen.

Su Windows clona in una cartella dal percorso breve, per esempio `C:\ambilight`: con percorsi lunghi la compilazione del firmware fallisce con un fuorviante «No such file or directory».

```sh
git clone https://github.com/TeoVecioITA/tizen-os-ambilight
cd tizen-os-ambilight
```

1. **Firmware**: collega l'ESP32 via USB.

   ```sh
   cd esp32/web && npm install
   cd .. && pio run -t upload
   ```

2. **Wi-Fi**: dal telefono entra nella rete `ambilight-setup` e inserisci la tua rete di casa.
3. **Calibrazione**: apri `http://ambilight.local`, scheda *Disposizione*: LED per lato, angolo di partenza, verso, *Salva disposizione*.
4. **App TV**: costruisci l'interfaccia (dalla cartella del repository), poi compila ed esegui il progetto `tv/ui` da VS Code con l'estensione Tizen e il tuo certificato Samsung, con la modalità sviluppatore attiva.

   ```sh
   cd tv/app && npm ci && npm run build
   ```

   Se sulla TV c'è già l'app originale, cancellala prima.

## 📖 Guida

La guida illustrata è fatta di pagine statiche in [`docs/`](docs/). GitHub mostra i file HTML come sorgente, quindi **scarica il repository e apri `docs/it/index.html` nel browser**.

| Capitolo | |
|---|---|
| [1. Introduzione](docs/guida/introduzione.html) | [6. Wi-Fi](docs/guida/wifi.html) |
| [2. Compatibilità TV](docs/guida/compatibilita.html) | [7. LED e calibrazione](docs/guida/calibrazione.html) |
| [3. Componenti](docs/guida/componenti.html) | [8. App per la TV](docs/guida/app-tv.html) |
| [4. Montaggio](docs/guida/montaggio.html) | [9. HyperHDR (facoltativo)](docs/guida/hyperhdr.html) |
| [5. Firmware ESP32](docs/guida/firmware.html) | [10. Risoluzione dei problemi](docs/guida/problemi.html) |

Documentazione tecnica del progetto originale, in inglese: [Architettura](docs/ARCHITECTURE.md) · [Rete e protocollo](docs/NETWORKING.md) · [Hardware](docs/HARDWARE.md) · [Installazione](docs/INSTALL.md) · [Costruzione](docs/BUILDING.md) · [Aggiornamenti](docs/UPDATING.md) · [HyperHDR](docs/HYPERHDR.md) · [Contribuire](docs/CONTRIBUTING.md) · [App TV](tv/README.md) · [Kit UI](packages/ui/README.md) · [Strumenti](tools/README.md)

## 📺 TV supportate

L'app si installa da Tizen 5.5 in poi (TV dal 2020). La cattura richiede anche l'hardware di misura dell'immagine che Samsung ha aperto per Hue Sync, quindi non tutti i modelli lo hanno. I dati vengono dalle segnalazioni al progetto originale.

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

¹ Dalla [v1.5.0](https://github.com/exzos28/tizen-os-ambilight/releases/tag/v1.5.0), installata con un certificato Partner. Su queste TV l’app legge il video da sé, quindi menu, l’app stessa e video protetti (Netflix, HDMI con HDCP) restano al buio.

## 📌 Stato

- Le novità di Reimagined sono state compilate e provate nel browser con dati simulati. **Nessuna prova su un ESP32, una striscia LED o una TV veri.**
- La [compilazione automatica](../../actions/workflows/build.yml) compila il firmware e il servizio .NET e produce il pacchetto TV (`.wgt`) come file scaricabile. Quel pacchetto **non è mai stato installato su una TV**.
- Nessuna release pubblicata: si compila dal codice.
- I documenti tecnici e alcuni messaggi del servizio TV sono solo in inglese.
- I comandi del controller non richiedono password: tienilo sulla rete di casa, mai esposto a Internet, e cambia la password di aggiornamento predefinita.

## 🙏 Crediti e licenza

Progetto originale, codice e fotografie: [exzos28/tizen-os-ambilight](https://github.com/exzos28/tizen-os-ambilight). Distribuito con [licenza MIT](LICENSE), come questo fork.

<sub>Creato a scopo didattico tramite reverse engineering. Non si assume alcuna responsabilità per l'uso di questo codice, incluse violazioni dei termini di servizio di terzi o danni alle apparecchiature. Usalo a tuo rischio. Non è affiliato a Samsung.</sub>
