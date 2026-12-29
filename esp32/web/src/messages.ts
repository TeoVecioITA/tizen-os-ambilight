// The firmware answers in English. Italian wording for the messages we know (src/WebPortal.cpp);
// anything else is shown as it came.

import { t } from '@ambilight/ui/lang'

const ITALIAN: Record<string, string> = {
  'Network settings saved. Restarting in 1 s...': 'Impostazioni di rete salvate. Riavvio tra 1 secondo...',
  'Applied.': 'Modifica applicata.',
  'Calibration saved.': 'Disposizione salvata.',
  'Preview applied.': 'Anteprima accesa sulla striscia.',
  'Mode saved.': 'Modalità salvata.',
  'Lighting on.': 'Illuminazione accesa.',
  'Lighting off.': 'Illuminazione spenta.',
  'Blinking the strip.': 'La striscia sta lampeggiando.',
  'Restarting...': 'Riavvio in corso...',
  'data_pin must be one of the ESP32 output GPIOs (e.g. 16 or 23). Nothing was saved.':
    'Il pin dati deve essere un GPIO di uscita dell’ESP32 (per esempio 16 o 23). Non è stato salvato nulla.',
  'led_mode must be 0 or 1': 'led_mode deve essere 0 o 1',
  'power must be 0 or 1': 'power deve essere 0 o 1',
}

/** Built by the firmware from its limits, so the numbers are not fixed here. */
const OCTET_ERROR = /^ip_octet must be (\d+) \(DHCP\) or 1-(\d+)\. Nothing was saved\.$/

function italian(message: string): string {
  const octet = OCTET_ERROR.exec(message)
  if (octet) return `L’ultimo numero dell’indirizzo deve essere ${octet[1]} (automatico) o 1-${octet[2]}. Non è stato salvato nulla.`
  return ITALIAN[message] ?? message
}

export const firmwareText = (message: string): string => t(message, italian(message))
