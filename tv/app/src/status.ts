// Turns the service status and the controllers into what Home shows: status rows, the
// problem banner and the header pill. Same verdicts as the old launcher's status panel.

import { type Controller, unreachable } from './controllers';
import { type CaptureStatus, type Esp32OutputStatus, type HyperHdrOutputStatus, LedMode, type ServiceStatus } from '@ambilight/protocol';
import type { ServiceLink } from './data';
import { hyperHdrError, num, warningText } from './i18n';

export type Tone = 'ok' | 'warn' | 'bad' | 'off';

export interface Row {
  title: string;
  detail: string;
  value: string;
  tone: Tone;
  /** The controller reports that frames are arriving. */
  streaming?: boolean;
}

export interface Problem {
  tone: 'warn' | 'bad';
  title: string;
  text: string;
  /** Technical detail (the service's error message), shown smaller. */
  detail?: string;
  hints?: string[];
  action?: 'start' | 'search';
  /** The problem concerns a controller: offer "Dettagli controller". */
  controller?: boolean;
}

/** Capture "running" but no frame for this long. */
const STALL_MS = 2000;
/** A controller that got a UDP frame within this window is receiving. */
const RECEIVING_MS = 2000;

export const fpsValue = (c: CaptureStatus) => (c.frameMs && c.frameMs > 0 ? 1000 / c.frameMs : 0);
export const fps = (c: CaptureStatus) => (fpsValue(c) ? num(fpsValue(c), 1) : '0');

const ago = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s fa`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min fa` : `${Math.round(m / 60)} h fa`;
};

const retry = (c: CaptureStatus) => (c.retryInMs != null ? `nuovo tentativo tra ${Math.ceil(c.retryInMs / 1000)} s` : '');

export const stalled = (c: CaptureStatus) => c.state === 'running' && (c.lastFrameAgoMs ?? 0) > STALL_MS;

/** The software capture of the video plane is the primary capture: the hardware one has no picture (or the TV lacks it). */
export const videoPlane = (c: CaptureStatus) => c.backend === 'videoPlane';
/** A software capture is the primary one: the video plane, or the screen capture on a TV with neither of the others. */
export const software = (c: CaptureStatus) => c.backend === 'videoPlane' || c.backend === 'screen';
/** "Cattura video" / "Cattura dello schermo" (both feminine), for texts about the software capture in use. */
export const softwareName = (c: CaptureStatus) => (c.backend === 'screen' ? 'Cattura dello schermo' : 'Cattura video');
/** Software-capture codes in the status that mean "no picture right now", not an error (tv/service/VideoPlaneCapture.cs). */
const NO_PICTURE = -1;
const PROTECTED = -4;
/**
 * The video plane has no picture: the TV shows a menu or an app (this one, too), or protected
 * video. The strip is dark until a picture comes back; it isn't a failure.
 */
export const noPicture = (c: CaptureStatus) =>
  software(c) && c.state === 'running' && c.reads != null && c.reads > 0 && (c.badReads ?? 0) >= c.reads
  && (c.lastBadRet === NO_PICTURE || c.lastBadRet === PROTECTED);
export const noPictureText = (c: CaptureStatus) =>
  c.lastBadRet === PROTECTED ? 'Video protetto: la TV non lo mostra alle app'
    : c.backend === 'screen' ? 'Nessun segnale al momento'
      : 'Nessun video al momento (sullo schermo c’è un menu o un’app)';

export const allReadsFail = (c: CaptureStatus) =>
  c.state === 'running' && c.reads != null && c.reads > 0 && (c.badReads ?? 0) >= c.reads && !noPicture(c);

/** Capture is producing colors right now (a video plane without a picture sends nothing). */
export const live = (c: CaptureStatus) => c.state === 'running' && !stalled(c) && !allReadsFail(c) && !noPicture(c);

export function captureRow(link: ServiceLink, compact: boolean): Row {
  const title = 'Cattura schermo';
  if (link.kind === 'checking') return { title, detail: 'Chiedo al servizio…', value: '—', tone: 'off' };
  if (link.kind === 'down') return { title, detail: 'Il servizio non è in esecuzione', value: '—', tone: 'off' };
  const c = link.status.capture;
  const hw = c.hw ? `${c.hw.fullW}×${c.hw.fullH}` : '';
  switch (c.state) {
    case 'waiting':
      return { title, detail: 'In attesa del servizio', value: 'Avvio', tone: 'off' };
    case 'starting':
      return {
        title, value: 'Avvio', tone: 'warn',
        detail: c.hw ? `Hardware trovato (${hw}, ${c.hw.blocks} punti alla volta), in attesa del primo fotogramma` : 'Inizializzazione…',
      };
    case 'paused':
      return { title, detail: 'Illuminazione spenta', value: 'In pausa', tone: 'off' };
    case 'failed':
      return {
        title, value: c.failure === 'hardware' ? 'Non pronta' : 'Non disponibile', tone: 'bad',
        detail: [c.failure === 'hardware' ? 'Hardware non pronto' : 'Non disponibile su questa TV', retry(c)].filter(Boolean).join(' · '),
      };
    case 'running': {
      if (stalled(c)) return { title, detail: `Nessun nuovo fotogramma da ${Math.round((c.lastFrameAgoMs ?? 0) / 1000)} s`, value: 'Bloccata', tone: 'bad' };
      if (noPicture(c)) return { title, detail: `Cattura software · ${noPictureText(c)}`, value: 'Senza immagine', tone: 'off' };
      if (allReadsFail(c)) return { title, detail: `${software(c) ? softwareName(c) : 'L’hardware'} restituisce errori (ret=${c.lastBadRet})`, value: 'Errori', tone: 'bad' };
      if (software(c)) return { title, detail: `Cattura software (sperimentale) · ${fps(c)} fps`, value: 'Attiva', tone: 'ok' };
      const reads = c.badReads ? `letture fallite: ${c.badReads} su ${c.reads} (ret=${c.lastBadRet})` : 'nessuna lettura fallita';
      return {
        title, value: 'Attiva', tone: c.badReads ? 'warn' : 'ok',
        detail: [compact ? `${fps(c)} fps` : hw, reads].filter(Boolean).join(' · '),
      };
    }
  }
  return { title, detail: `Stato sconosciuto: ${String(c.state)}`, value: '—', tone: 'off' };
}

export function controllerTitle(i: number, count: number) {
  return count > 1 ? `Controller LED ${i + 1}` : 'Controller LED';
}

/**
 * prev: the status before `status` — UDP has no replies, so without the controller's own
 * /metrics "sending" means the service handed frames to the network.
 */
export function controllerRow(c: Controller, title: string, status: ServiceStatus | null, prev: ServiceStatus | null): Row {
  const detail = `ESP32 · ${c.host}`;
  if (!c.present) return { title, detail: `Ricerca in corso · visto ${ago(Date.now() - c.lastSeenAt)}`, value: 'Non trovato', tone: 'warn' };
  if (unreachable(c)) return { title, detail, value: 'Non risponde', tone: 'warn' };
  if (!c.config) return { title, detail, value: 'Connessione…', tone: 'off' };
  if (!c.config.power) return { title, detail, value: 'Spento', tone: 'off' };
  if (c.config.led_mode === LedMode.plain) return { title, detail, value: 'Colore fisso', tone: 'ok' };

  const capturing = status != null && live(status.capture);
  const m = c.metrics;
  if (m && typeof m.last_frame_ms === 'number') {
    if (m.last_frame_ms >= 0 && m.last_frame_ms < RECEIVING_MS) return { title, detail, value: 'In ricezione', tone: 'ok', streaming: true };
    return capturing ? { title, detail, value: 'Nessun dato', tone: 'warn' } : { title, detail, value: 'In attesa', tone: 'off' };
  }
  const e: Esp32OutputStatus | undefined = status?.esp32;
  const p: Esp32OutputStatus | undefined = prev?.esp32;
  if (e?.enabled) {
    const before = p?.enabled ? p : { framesSent: 0, sendErrors: 0 };
    if (e.sendErrors > before.sendErrors) return { title, detail: `Invio non riuscito: ${e.lastError ?? ''}`, value: 'Errori', tone: 'bad' };
    if (e.framesSent > before.framesSent) return { title, detail, value: 'In invio', tone: 'ok' };
  }
  return capturing ? { title, detail, value: 'Nessun invio', tone: 'warn' } : { title, detail, value: 'In attesa', tone: 'off' };
}

export function hyperHdrRow(link: ServiceLink): Row {
  const title = 'HyperHDR';
  if (link.kind !== 'up') return { title, detail: '—', value: '—', tone: 'off' };
  const h: HyperHdrOutputStatus = link.status.hyperhdr;
  if (!h.enabled) return { title, detail: 'Non configurato', value: 'Disattivato', tone: 'off' };
  if (h.connected && h.replies > 0) return { title, detail: h.endpoint, value: 'Connesso', tone: 'ok' };
  if (h.connected) return { title, detail: h.endpoint, value: 'Connessione…', tone: 'warn' };
  return { title, detail: h.lastError ? `${h.endpoint} · ${hyperHdrError(h.lastError)}` : h.endpoint, value: 'Non connesso', tone: 'bad' };
}

const CONTROLLER_HINTS = ['Il controller è alimentato?', 'È sulla stessa rete Wi-Fi della TV?', 'Dal telefono vedi l’hotspot “ambilight-setup”?'];

/** Everything that needs the user's attention, most important first. */
export function problems(link: ServiceLink, controllers: Controller[]): Problem[] {
  if (link.kind === 'checking') return [];
  if (link.kind === 'down') {
    if (link.reason === 'unavailable') {
      return [{ tone: 'bad', title: 'L’app non raggiunge il servizio Ambilight', text: 'Questa TV non offre le porte di messaggi che l’app usa per parlare con il servizio.', detail: link.detail }];
    }
    return [{
      tone: 'bad', action: 'start',
      title: link.reason === 'not-running' ? 'Il servizio Ambilight non è in esecuzione' : 'Il servizio Ambilight non risponde',
      text: 'Il servizio cattura lo schermo e invia i colori alla striscia LED. Di solito si avvia insieme alla TV.',
      detail: link.detail,
    }];
  }

  const out: Problem[] = [];
  const s = link.status;
  const c = s.capture;
  if (c.state === 'failed' && (c.failure === 'library' || c.failure === 'symbols')) {
    out.push({
      tone: 'bad', title: 'Questa TV non permette di catturare lo schermo',
      text: software(c)
        ? `Questa TV non ha la cattura hardware e la ${softwareName(c).toLowerCase()} non è disponibile per l’app. Il colore fisso funziona comunque.`
        : 'Su questa TV la striscia LED non può seguire l’immagine. Il colore fisso funziona comunque.',
      detail: c.error ?? undefined,
    });
  } else if (c.state === 'failed' && software(c)) {
    out.push({
      tone: 'bad', title: `${softwareName(c)}: al momento non funziona`,
      text: `La ${softwareName(c).toLowerCase()} di questa TV continua a dare errori. Il servizio riprova${c.retryInMs != null ? ` tra ${Math.ceil(c.retryInMs / 1000)} s` : ''}.`,
      detail: c.error ?? undefined,
    });
  } else if (c.state === 'failed') {
    out.push({
      tone: 'bad', title: 'Al momento la cattura non funziona',
      text: `Il processore video della TV segnala uno stato inutilizzabile. Il servizio riprova${c.retryInMs != null ? ` tra ${Math.ceil(c.retryInMs / 1000)} s` : ''}.`,
      detail: c.error ?? undefined,
    });
  } else if (stalled(c)) {
    out.push({ tone: 'bad', title: 'La cattura si è bloccata', text: `Nessun nuovo fotogramma da ${Math.round((c.lastFrameAgoMs ?? 0) / 1000)} s.` });
  } else if (allReadsFail(c)) {
    out.push(software(c)
      ? { tone: 'bad', title: `${softwareName(c)}: errori`, text: `Ogni cattura dell’immagine fallisce (ret=${c.lastBadRet}). Se continua, il servizio si ferma e riprova.` }
      : { tone: 'bad', title: 'La cattura non funziona su questa TV', text: `Ogni lettura dei colori dello schermo fallisce (ret=${c.lastBadRet}).` });
  }

  // The ESP32 output switched off (Outputs, or res/ambilight.json): a HyperHDR-only setup must
  // never hear about a missing controller.
  if (s.esp32.enabled && s.outputs.esp32.enabled) {
    const present = controllers.filter((x) => x.present);
    if (!s.esp32.hosts.length) {
      const lost = controllers.filter((x) => !x.present).sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0];
      out.push(lost
        ? {
          tone: 'warn', action: 'search', controller: true, hints: CONTROLLER_HINTS,
          title: 'Il controller LED non risponde più',
          text: `Visto ${ago(Date.now() - lost.lastSeenAt)} all’indirizzo ${lost.host}. ${live(c) ? 'Lo schermo viene ancora catturato, ma i colori non arrivano a destinazione. ' : ''}La TV continua a cercarlo ogni 10 s.`,
        }
        : {
          tone: 'warn', action: 'search', hints: CONTROLLER_HINTS,
          title: 'Nessun controller LED trovato',
          text: 'La TV cerca i controller sulla rete locale e riprova ogni 10 s.',
        });
    } else {
      for (const x of present) {
        if (!unreachable(x)) continue;
        out.push({
          tone: 'warn', action: 'search', controller: true,
          title: `Il controller LED ${x.host} non risponde`,
          text: x.lastOkAt
            ? `Ha smesso di rispondere ${ago(Date.now() - x.lastOkAt)}. La TV continua a inviargli i colori, ma non puoi cambiare luminosità e modalità.`
            : 'La TV lo vede in rete, ma non risponde all’app. Se il suo firmware è più vecchio dell’app, aggiornalo.',
          detail: x.error,
        });
      }
    }
  }

  if (s.configWarnings.length) {
    out.push({
      tone: 'warn', title: 'Le impostazioni del servizio hanno dei problemi',
      text: 'Dove non riesce a leggere un’impostazione, il servizio usa quella predefinita. I dettagli sono in Diagnostica.',
      detail: s.configWarnings.map(warningText).join(' · '),
    });
  }
  return out;
}

export function summary(link: ServiceLink, list: Problem[]): { tone: Tone; text: string } {
  if (link.kind === 'checking') return { tone: 'off', text: 'Controllo…' };
  if (link.kind === 'down') return { tone: 'bad', text: 'Non in esecuzione' };
  const c = link.status.capture;
  if (c.state === 'failed' && (c.failure === 'library' || c.failure === 'symbols')) return { tone: 'bad', text: 'Non supportata' };
  if (!list.length) return c.state === 'paused' ? { tone: 'off', text: 'Illuminazione spenta' } : { tone: 'ok', text: 'Tutto funziona' };
  return list.some((p) => p.tone === 'bad') ? { tone: 'bad', text: 'Non funziona' } : { tone: 'warn', text: 'Da controllare' };
}
