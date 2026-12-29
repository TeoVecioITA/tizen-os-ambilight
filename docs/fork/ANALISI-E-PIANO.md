# Edizione italiana: analisi e piano

Fork di [exzos28/tizen-os-ambilight](https://github.com/exzos28/tizen-os-ambilight) (MIT), versione di partenza 1.6.0 (commit `f445357`).

## Architettura

| Componente | Cartella | Ruolo |
|---|---|---|
| Firmware ESP32 | `esp32/src` | Arduino/PlatformIO. `WebServer` sincrono, UDP 9001 (fotogrammi), UDP 9003 (scoperta), ArduinoOTA, FastLED, impostazioni in NVS |
| Web controller | `esp32/web` | Preact, un solo file HTML compresso nel firmware, interroga `/metrics` ogni 2 s |
| Servizio TV | `tv/service` | .NET: cattura i colori ai bordi e li invia via UDP; uscita facoltativa verso HyperHDR (TCP 19400) |
| App TV | `tv/app` → `tv/ui` | Preact, comunicazione col servizio via MessagePort, col controller via HTTP |
| Kit UI condiviso | `packages/ui` | Componenti e token per web e TV (la TV compila per Chromium 69) |
| Protocollo | `protocol/`, `packages/protocol` | Schemi JSON e costanti; i file TypeScript e C++ sono generati |

## Cosa è già buono e non va riscritto

Riconnessione Wi-Fi, ritorno in modalità access point, scoperta automatica, validazione degli input nel firmware, test del protocollo, del firmware e del servizio TV, procedura guidata sulla TV.

## Problemi trovati

- Interfacce e documentazione solo in inglese; nessun sito.
- Il controller non sa dire se la TV lo ha mai cercato: distingue solo "fotogrammi sì/no".
- L'API HTTP non ha autenticazione e accetta richieste da qualsiasi origine.
- `HARDWARE.md` dice "ESP32 (any variant)", ma la build è solo per l'ESP32 classico (`esp32dev`).
- Nella foto del controller il filo rosso non arriva al pin `VIN` descritto nella guida: la foto non va usata come schema elettrico.

## Piano

- [x] Analisi e misura di partenza
- [ ] Kit UI e preset in italiano
- [ ] Web controller: stati di connessione, notifiche, diagnostica
- [ ] App TV in italiano
- [ ] Affidabilità: metrica di scoperta, messaggi di errore
- [ ] Sito e guida illustrata (`docs/`)
- [ ] Verifiche e audit finale

## Misure di partenza (codice originale)

| Verifica | Esito |
|---|---|
| Test protocollo | 70/70 |
| Test kit UI | 9/9 |
| Test firmware su PC (compilati con `zig c++`) | 70/70 |
| Firmware | RAM 84 852 byte (25,9 %), flash 932 041 byte (47,4 %) |
| Web controller | 75,68 kB, 23,86 kB compresso |
| App TV | JS 136,67 kB, CSS 44,80 kB |
