// What needs the user's attention (most important first) and the header pill, from what the
// controller reports. Same verdicts as the TV launcher where they overlap.

import { type Esp32Config, type Esp32Metrics, LedMode } from '@ambilight/protocol'
import type { Tone } from '@ambilight/ui'
import { ago, duration } from './format'

/** A frame within this window: the controller is receiving from the TV (as on the TV). */
export const RECEIVING_MS = 2000
/** Following the picture with no frame for this long is a problem, not a pause. */
const NO_FRAMES_MS = 30_000

export interface Problem {
  tone: 'warn' | 'bad'
  title: string
  text: string
  hints?: string[]
  action?: 'retry' | 'static' | 'power'
}

export const receiving = (m: Esp32Metrics | null) => !!m && m.last_frame_ms >= 0 && m.last_frame_ms < RECEIVING_MS

export function findProblems(cfg: Esp32Config | null, m: Esp32Metrics | null, offline: boolean): Problem[] {
  if (offline) {
    return [{
      tone: 'bad', action: 'retry',
      title: 'Controller non raggiungibile',
      text: 'Potrebbe essere in riavvio, spento, oppure su una rete diversa da quella di questo dispositivo.',
      hints: ['Controlla che l’alimentatore sia collegato', 'Il telefono è sullo stesso Wi-Fi del controller?', 'La pagina riprova da sola ogni pochi secondi'],
    }]
  }
  if (!cfg || !m) return []
  const out: Problem[] = []
  const following = cfg.power && cfg.led_mode === LedMode.dynamic
  const never = m.last_frame_ms < 0
  if (following && (never ? m.uptime_s * 1000 > NO_FRAMES_MS : m.last_frame_ms > NO_FRAMES_MS)) {
    out.push({
      tone: 'warn', action: 'static',
      title: 'Nessun fotogramma dalla TV',
      text: never
        ? `Non è arrivato nulla da quando il controller è acceso (${duration(m.uptime_s)}), quindi la striscia resta spenta.`
        : `L’ultimo fotogramma è arrivato ${ago(m.last_frame_ms)}. La striscia si spegne 5 secondi dopo che l’immagine si ferma.`,
      hints: ['La TV è accesa e ha l’app Ambilight installata?', 'La TV è sulla stessa rete Wi-Fi?', 'Il colore fisso funziona anche senza TV'],
    })
  }
  if (cfg.power && m.power_limited) {
    out.push({
      tone: 'warn', action: 'power',
      title: 'Il limite di potenza riduce la luminosità',
      text: `La striscia consumerebbe più di ${cfg.power_limit_w} W, quindi il controller abbassa la luminosità. Alza il limite solo se l’alimentatore lo permette.`,
    })
  }
  return out
}

export function summary(cfg: Esp32Config | null, m: Esp32Metrics | null, list: Problem[], offline: boolean): { tone: Tone; text: string } {
  if (offline) return { tone: 'bad', text: 'Offline' }
  if (!cfg) return { tone: 'off', text: 'Connessione…' }
  if (list.length) return { tone: 'warn', text: 'Da controllare' }
  if (!cfg.power) return { tone: 'off', text: 'Luci spente' }
  if (cfg.led_mode === LedMode.dynamic && !receiving(m)) return { tone: 'off', text: 'In attesa della TV' }
  return { tone: 'ok', text: 'Tutto funziona' }
}
