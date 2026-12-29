// Display formatting for the chosen language, and Italian text for the English messages of the TV
// service and of the controller client (in English they are shown as they come). Display only: the values sent, stored or put in the compatibility report
// keep their original form. A message that isn't recognized is shown as it came (technical detail:
// .NET exceptions, dlopen errors, firmware replies).

import { Esp32Error } from '@ambilight/protocol';
import { getLang, t } from '@ambilight/ui/lang';

const italian = getLang() === 'it';

/** A number with `decimals` decimals, with a decimal comma in Italian (no ICU needed on the TV). */
export const num = (v: number, decimals: number) => v.toFixed(decimals).replace('.', t('.', ','));

type Rule = [RegExp, (...m: string[]) => string];

const first = (rules: Rule[], text: string): string | null => {
  for (const [re, say] of rules) {
    const m = re.exec(text);
    if (m) return say(...m.slice(1));
  }
  return null;
};

const FIELD: Record<string, string> = {
  'hyperhdr.host': 'l’indirizzo HyperHDR',
  'hyperhdr.port': 'la porta HyperHDR',
  'hyperhdr.priority': 'la priorità HyperHDR',
};
const field = (name: string) => FIELD[name] ?? `“${name}”`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// One problem with the settings (tv/service/OutputConfig.cs, CaptureSettings.cs).
const SETTING_RULES: Rule[] = [
  [/^(\S+) must be an integer (\d+)(?:\.\.| to )(\d+)$/, (n, a, b) => `${cap(field(n))} deve essere un numero intero da ${a} a ${b}`],
  [/^delayMs must be null or an integer (\d+)\.\.(\d+)$/, (a, b) => `Il ritardo deve essere un numero intero da ${a} a ${b} ms`],
  [/^(\S+) must be true or false$/, (n) => `${cap(field(n))} deve essere true o false`],
  [/^(\S+) must be a string$/, (n) => `${cap(field(n))} deve essere un testo`],
  [/^(\S+) must be an object$/, (n) => `${cap(field(n))} deve essere un oggetto`],
  [/^(\S+) is missing$/, (n) => `Manca ${field(n)}`],
  [/^unknown key (.+)$/, (k) => `Voce sconosciuta: ${k}`],
  [/^hyperhdr\.host is required when hyperhdr\.enabled is true$/, () => 'Per attivare HyperHDR serve il suo indirizzo'],
  [/^hyperhdr\.host has "(.*)" \((U\+[0-9A-F]+)\), which can't be in an IP address or host name$/,
    (c, u) => `L’indirizzo HyperHDR contiene “${c}” (${u}), che non può stare in un indirizzo IP o in un nome host`],
  [/^not valid JSON: (.*)$/, (m) => `JSON non valido: ${m}`],
  [/^must be a JSON object with (.*)$/, (k) => `Serve un oggetto JSON con ${k.replace(' and ', ' e ')}`],
];
const setting = (text: string) => first(SETTING_RULES, text) ?? text;
const settings = (list: string) => list.split('; ').map(setting).join('; ');

// The configWarnings of the status.
const WARNING_RULES: Rule[] = [
  [/^saved outputs (.+) are invalid \((.*)\) — using (.+) from the package$/,
    (p, e, f) => `Le uscite salvate in ${p} non sono valide (${settings(e)}): uso ${f} del pacchetto`],
  [/^saved outputs (.+) could not be read \((.*)\) — using (.+) from the package$/,
    (p, e, f) => `Impossibile leggere le uscite salvate in ${p} (${e}): uso ${f} del pacchetto`],
  [/^saved capture settings (.+) are invalid \((.*)\) — using this TV's default delay of (\d+) ms$/,
    (p, e, ms) => `Le impostazioni di cattura salvate in ${p} non sono valide (${settings(e)}): uso il ritardo predefinito di questa TV, ${ms} ms`],
  [/^saved capture settings (.+) could not be read \((.*)\) — using this TV's default delay of (\d+) ms$/,
    (p, e, ms) => `Impossibile leggere le impostazioni di cattura salvate in ${p} (${e}): uso il ritardo predefinito di questa TV, ${ms} ms`],
  [/^(.+) not found — using defaults \(ESP32 only\)$/, (p) => `${p} non trovato: uso i valori predefiniti (solo ESP32)`],
  [/^config is not valid JSON \((.*)\) — using defaults \(ESP32 only\)$/, (m) => `La configurazione non è un JSON valido (${m}): uso i valori predefiniti (solo ESP32)`],
  [/^config root must be an object — using defaults \(ESP32 only\)$/, () => 'La configurazione deve essere un oggetto: uso i valori predefiniti (solo ESP32)'],
  [/^esp32 must be an object, e\.g\. (.*) — ESP32 output left enabled$/, (e) => `“esp32” deve essere un oggetto, per esempio ${e}: l’uscita ESP32 resta attiva`],
  [/^hyperhdr must be an object — HyperHDR output disabled$/, () => '“hyperhdr” deve essere un oggetto: uscita HyperHDR disattivata'],
  [/^hyperhdr\.enabled is true but hyperhdr\.host is empty$/, () => 'HyperHDR è attivo ma manca il suo indirizzo'],
  [/^HyperHDR output disabled because of the errors above$/, () => 'Uscita HyperHDR disattivata per gli errori qui sopra'],
  // Problems that only concern the HyperHDR image size (kept after the outputs are saved).
  [/^(.+) not found — using the default HyperHDR image size$/, (p) => `${p} non trovato: uso la dimensione d’immagine predefinita per HyperHDR`],
  [/^config is not valid JSON \((.*)\) — using the default HyperHDR image size$/, (m) => `La configurazione non è un JSON valido (${m}): uso la dimensione d’immagine predefinita per HyperHDR`],
  [/^config root must be an object — using the default HyperHDR image size$/, () => 'La configurazione deve essere un oggetto: uso la dimensione d’immagine predefinita per HyperHDR'],
  [/^hyperhdr must be an object — using the default HyperHDR image size$/, () => '“hyperhdr” deve essere un oggetto: uso la dimensione d’immagine predefinita per HyperHDR'],
  [/^(.*) — using the default$/, (e) => `${setting(e)}: uso il valore predefinito`],
];
export const warningText = (w: string) => (italian ? first(WARNING_RULES, w) ?? setting(w) : w);

// The "error" of a command reply (tv/service/ServiceCommands.cs).
const COMMAND_RULES: Rule[] = [
  [/^invalid outputs: (.*)$/, (e) => settings(e)],
  [/^invalid capture settings: (.*)$/, (e) => `Impostazioni di cattura non valide. ${settings(e)}`],
  [/^unknown command "(.+)" \(expected .*\)$/, (c) => `Il servizio è più vecchio dell’app e non conosce il comando “${c}”. Riavvia la TV per aggiornarlo.`],
  [/^(\S+) failed: (.*)$/, (c, m) => `Il comando “${c}” non è riuscito: ${m}`],
];
export const commandError = (error: string) => (italian ? first(COMMAND_RULES, error) ?? settings(error) : error);

// HyperHDR's lastError (tv/service/HyperHdrOutput.cs).
const HYPERHDR_RULES: Rule[] = [
  [/^no reply for (\d+) ms$/, (ms) => `nessuna risposta da ${ms} ms`],
  // The screens show the endpoint next to the error, so it isn't repeated.
  [/^connect to .+ failed: connect timed out after (\d+) ms$/, (ms) => `nessuna risposta entro ${ms} ms`],
  [/^connect to .+ failed: (.*)$/, (m) => `connessione non riuscita: ${m}`],
  [/^connection lost: (.*)$/, (m) => `connessione persa: ${m}`],
  [/^closed by the server right after connecting/, () => 'chiusa dal server: se la TV è in un’altra sottorete, consenti il suo IP in HyperHDR'],
  [/^bad reply length (.+)$/, (n) => `risposta non valida (lunghezza ${n})`],
  [/^Connection refused \((.+)\)$/, (e) => `connessione rifiutata (${e})`],
];
export const hyperHdrError = (error: string) => (italian ? first(HYPERHDR_RULES, error) ?? error : error);

// The firmware's refusals (esp32/src/WebPortal.cpp) of the requests this app sends.
const FIRMWARE_RULES: Rule[] = [
  [/^(led_mode|power) must be 0 or 1$/, (n) => `${n} deve essere 0 o 1`],
];

/** A failed request to a controller, by the client's reason; other firmware messages as sent. */
export function errText(e: unknown): string {
  if (italian && e instanceof Esp32Error) {
    if (e.reason === 'timeout') return 'Il controller non ha risposto in tempo';
    if (e.reason === 'network') return 'Impossibile raggiungere il controller';
    if (e.reason === 'invalid-response') return 'Il controller ha dato una risposta non valida';
  }
  const message = e instanceof Error ? e.message : String(e);
  return italian ? first(FIRMWARE_RULES, message) ?? message : message;
}
