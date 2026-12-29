// Diagnostics: whether this TV supports hardware capture and what its video processor reports,
// the capture delay (set-capture: OK, then ◀ ▶), a live preview of the captured colors with the test patterns, what the outputs (controllers,
// HyperHDR) report, the settings warnings, and a QR code that opens a pre-filled TV
// compatibility report on GitHub. ▲▼ move between the sections and
// scroll a section that is taller than the screen; ◀ goes to the rail.
//
// No event log here: the service only POSTs its events to tools/server.py (ARCHITECTURE.md,
// Event log), the TV keeps none.

import { Button, Card, CheckIcon, ErrorIcon, KeyHint, LivePreview, PulseIcon, StatusLine, StatusList, WarnIcon, type Tone } from '@ambilight/ui';
import type { CaptureSettingsStatus, CaptureStatus, HwCondition, ServiceStatus } from '@ambilight/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t } from '@ambilight/ui/lang';
import type { Controller } from '../controllers';
import type { ServiceLink } from '../data';
import { commandError, hyperHdrError, num, warningText } from '../i18n';
import { qrEncode } from '../qr';
import { allReadsFail, controllerRow, controllerTitle, fps, hyperHdrRow, live, noPicture, noPictureText, software, softwareName, stalled, videoPlane } from '../status';
import { Footer } from '../components/Footer';
import type { ScreenProps } from './types';
import './diagnostics.css';

const REPO = 'https://github.com/exzos28/tizen-os-ambilight';
/** The library Capture.cs loads (tv/service/Capture.cs LibraryName). */
const LIBRARY = 'libvideoenhance.so';
/** ▲▼ inside a section taller than the visible area. */
const SCROLL_STEP = 240;
/**
 * Capture delays ◀ ▶ step through (capture.schema.json range), plus this TV's default. Landing on
 * the default sends delayMs null: the TV follows its default again.
 */
const DELAYS = [20, 25, 30, 35, 40, 45, 50, 60, 80, 100];
/** set-capture is sent once the delay stops changing for this long. */
const SEND_AFTER_MS = 400;

interface Verdict { tone: Tone; title: string; text: string }

/** Same reading of the status as Home's banner and pill (status.ts). */
function verdict(link: ServiceLink): Verdict {
  if (link.kind === 'checking') return { tone: 'off', title: t('Checking this TV…', 'Controllo della TV…'), text: t('Asking the Ambilight service', 'Chiedo al servizio Ambilight') };
  if (link.kind === 'down') {
    return { tone: 'off', title: t('Can’t check this TV', 'Impossibile controllare la TV'), text: link.reason === 'unavailable' ? t('This TV offers no message ports to reach the service', 'Questa TV non offre porte di messaggi per raggiungere il servizio') : t('The Ambilight service is not running. Start it on Home.', 'Il servizio Ambilight non è in esecuzione. Avvialo dalla Home.') };
  }
  const c = link.status.capture;
  if (c.state === 'failed') {
    if (c.failure === 'library' || c.failure === 'symbols') {
      return { tone: 'bad', title: t('This TV does not expose the capture API', 'La TV non permette la cattura'), text: t('The strip cannot follow the picture here. A static color still works.', 'Qui la striscia non può seguire l’immagine. Il colore fisso funziona comunque.') };
    }
    if (c.failure === 'hardware' && software(c)) {
      return { tone: 'bad', title: t(`${softwareName(c)} keeps failing`, `${softwareName(c)}: errori continui`), text: t(`This TV has no hardware capture, and its ${softwareName(c).toLowerCase()} returns errors.${retry(c)}`, `Questa TV non ha la cattura hardware e la ${softwareName(c).toLowerCase()} restituisce errori.${retry(c)}`) };
    }
    if (c.failure === 'hardware') {
      return { tone: 'bad', title: t('The capture hardware is not ready', 'L’hardware di cattura non è pronto'), text: t(`The API is there, but the video processor reported an unusable state.${retry(c)}`, `L’API c’è, ma il processore video segnala uno stato inutilizzabile.${retry(c)}`) };
    }
    return { tone: 'bad', title: t('Capture failed to start', 'La cattura non è partita'), text: t(`An unexpected error.${retry(c)}`, `Errore imprevisto.${retry(c)}`) };
  }
  if (stalled(c)) return { tone: 'bad', title: t('Capture stalled', 'La cattura si è bloccata'), text: t(`No new frames for ${Math.round((c.lastFrameAgoMs ?? 0) / 1000)} s`, `Nessun nuovo fotogramma da ${Math.round((c.lastFrameAgoMs ?? 0) / 1000)} s`) };
  if (noPicture(c)) return { tone: 'off', title: t('This TV is supported (experimental)', 'TV supportata (sperimentale)'), text: t(`Software capture: ${noPictureText(c)}. Play a video and watch the strip.`, `Cattura software: ${noPictureText(c)}. Avvia un video e guarda la striscia.`) };
  if (allReadsFail(c) && software(c)) return { tone: 'warn', title: t(`${softwareName(c)} returns errors`, `${softwareName(c)}: errori`), text: t(`Every capture of the picture fails right now (ret=${c.lastBadRet}). The service retries if it goes on.`, `Al momento ogni cattura dell’immagine fallisce (ret=${c.lastBadRet}). Se continua, il servizio riprova.`) };
  if (allReadsFail(c)) return { tone: 'bad', title: t('Capture does not work on this TV', 'La cattura non funziona su questa TV'), text: t(`Every read of the screen colors fails (ret=${c.lastBadRet})`, `Ogni lettura dei colori dello schermo fallisce (ret=${c.lastBadRet})`) };
  if (c.state === 'running' && software(c)) return { tone: 'ok', title: t('This TV is supported (experimental)', 'TV supportata (sperimentale)'), text: videoPlane(c) ? t('Software capture of the video plane works', 'La cattura software del video funziona') : t('Software capture of the screen works', 'La cattura software dello schermo funziona') };
  if (c.state === 'running') {
    return c.badReads
      ? { tone: 'warn', title: t('This TV is supported', 'TV supportata'), text: t(`Hardware capture works, but ${c.badReads} of ${c.reads} reads per frame fail`, `La cattura hardware funziona, ma falliscono ${c.badReads} letture su ${c.reads} per fotogramma`) }
      : { tone: 'ok', title: t('This TV is supported', 'TV supportata'), text: t('Hardware screen capture works', 'La cattura hardware dello schermo funziona') };
  }
  if (c.state === 'paused') {
    return c.frames > 0 && c.hw?.ret === 0
      ? { tone: 'ok', title: t('This TV is supported', 'TV supportata'), text: t('Capture worked; it is paused while the lighting is off', 'La cattura ha funzionato; è in pausa finché l’illuminazione è spenta') }
      : { tone: 'off', title: t('Capture is paused', 'Cattura in pausa'), text: t('The lighting is off', 'L’illuminazione è spenta') };
  }
  return { tone: 'off', title: t('Checking the hardware…', 'Controllo dell’hardware…'), text: t('Capture is starting', 'La cattura si sta avviando') };
}

const retry = (c: CaptureStatus) => (c.retryInMs != null ? t(` Trying again in ${Math.ceil(c.retryInMs / 1000)} s.`, ` Nuovo tentativo tra ${Math.ceil(c.retryInMs / 1000)} s.`) : '');

/** The issue form's `result` option, when the status tells; otherwise the reporter picks it. */
function result(link: ServiceLink): 'Works' | 'Partially works' | "Doesn't work" | null {
  if (link.kind !== 'up') return null;
  const c = link.status.capture;
  if (c.state === 'failed' || stalled(c) || (allReadsFail(c) && !software(c))) return "Doesn't work";
  if (allReadsFail(c)) return null;
  if (noPicture(c)) return null;
  if (c.state === 'running' || (c.state === 'paused' && c.frames > 0 && c.reads != null)) return c.badReads ? 'Partially works' : 'Works';
  return null;
}

/** The service's HwCondition event line (same format, tv/service/Capture.cs). */
const hwLine = (h: HwCondition) =>
  `HwCondition ret=${h.ret} blocks=${h.blocks} blockSize=${h.blockW}x${h.blockH} full=${h.fullW}x${h.fullH} delay=${h.hwDelayMs}ms${h.delayMs !== h.hwDelayMs ? ` used=${h.delayMs}ms` : ''}`;

/**
 * The `log` field: the HwCondition line and the capture counters of the moment. No frame or
 * attempt count: they change every second, and the QR code would change with them.
 */
function reportLog(app: string | null, status: ServiceStatus | null): string {
  const lines = [`TV app ${app ?? '?'}, service ${status?.version ?? '?'} (Diagnostics screen)`];
  const c = status?.capture;
  if (c?.hw) lines.push(hwLine(c.hw));
  if (c?.state === 'failed') {
    lines.push(`CaptureError failure=${c.failure ?? 'exception'}${c.backend ? ` backend=${c.backend}` : ''} ${(c.error ?? '').slice(0, software(c) ? 400 : 160)}`);
  } else if (c) {
    lines.push(`Capture ${c.state}${c.backend ? ` backend=${c.backend}` : ''}${c.frameMs != null ? ` frameMs=${c.frameMs} reads=${c.reads} badReads=${c.badReads} lastBadRet=${c.lastBadRet}` : ''}`);
  }
  // One line per capture running side by side (services 1.5.0+); no counters, so the QR code stays put.
  for (const s of c?.sources ?? []) {
    lines.push(`Source ${s.name} ${s.state}${s.chosen ? ' chosen' : ''}${s.failure ? ` failure=${s.failure}` : ''}${s.picture === false ? ` noPicture ret=${s.lastBadRet}` : ''}`);
  }
  return lines.join('\n');
}

function reportUrl(model: string | null, res: string | null, log: string): string {
  // GitHub fills issue form fields from query parameters named after their ids.
  const q = new URLSearchParams({ template: 'tv-compatibility.yml' });
  if (model) {
    q.set('title', `TV report: ${model}`);
    q.set('model', model);
  }
  if (res) q.set('result', res);
  q.set('log', log);
  return `${REPO}/issues/new?${q}`;
}

// ---------------------------------------------------------------- formatting

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

function duration(s: number): string {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} ${t('d', 'g')} ${h} h` : h ? `${h} h ${m} min` : `${m} min ${s % 60} s`;
}

function since(ms: number): string {
  if (ms < 0) return t('none yet', 'mai');
  return ms < 1000 ? t(`${ms} ms ago`, `${ms} ms fa`) : t(`${Math.round(ms / 1000)} s ago`, `${Math.round(ms / 1000)} s fa`);
}

// ---------------------------------------------------------------- view

export type Section = 'tv' | 'timing' | 'settings' | 'preview' | 'outputs' | 'report';
/** ▲▼ order: the left column top to bottom, then the right one. */
const SECTIONS: Section[] = ['tv', 'timing', 'settings', 'preview', 'outputs', 'report'];

interface Props extends ScreenProps {
  /** Focus this section on mount (back from the test pattern). */
  initialSection: Section | null;
  onTestPattern: () => void;
}

export function Diagnostics(p: Props) {
  const { link, controllers, backend } = p;
  const status = link.kind === 'up' ? link.status : null;
  const c = status?.capture;
  const hw = c?.hw;
  const model = backend.platform.modelName();
  const app = backend.platform.appVersion();
  const lead = controllers.find((x) => x.config)?.config;

  // The status before this one: controllerRow tells "sending" from a growing framesSent.
  const hist = useRef<{ cur: ServiceStatus | null; prev: ServiceStatus | null }>({ cur: null, prev: null });
  if (hist.current.cur !== status) hist.current = { cur: status, prev: hist.current.cur };

  // ---------------------------------------------------------------- capture delay
  const cs = status?.captureSettings;
  /** The saved delay (null: the default), as the service reports it; undefined while unknown. */
  const savedDelay = cs ? (cs.source === 'saved' ? cs.delayMs : null) : undefined;
  /** The delay chosen with ◀ ▶ until the status shows it; undefined: none. */
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  const [delayError, setDelayError] = useState<string | null>(null);
  const sendTimer = useRef(0);
  const sending = useRef(false);
  useEffect(() => () => clearTimeout(sendTimer.current), []);
  useEffect(() => {
    if (draft !== undefined && !sending.current && !sendTimer.current && draft === savedDelay) setDraft(undefined);
  }, [draft, savedDelay]);
  const chosen = draft !== undefined ? draft : savedDelay;

  const chooseDelay = (dir: 1 | -1) => {
    if (chosen === undefined || !cs) return;
    const steps = [...new Set([...DELAYS, cs.defaultDelayMs])].sort((a, b) => a - b);
    const ms = chosen ?? cs.defaultDelayMs;
    const i = Math.max(0, Math.min(steps.length - 1, steps.indexOf(ms) + dir));
    const next = steps[i] === cs.defaultDelayMs ? null : steps[i];
    if (next === chosen) return;
    setDraft(next);
    setDelayError(null);
    clearTimeout(sendTimer.current);
    sendTimer.current = window.setTimeout(() => {
      sendTimer.current = 0;
      sending.current = true;
      backend.service.setCapture({ delayMs: next }).then((r) => {
        sending.current = false;
        if (!r.ok) {
          setDelayError(r.error ? commandError(r.error) : t('The service refused the delay', 'Il servizio ha rifiutato il ritardo'));
          setDraft(undefined);
        }
      });
    }, SEND_AFTER_MS);
  };

  // ---------------------------------------------------------------- remote
  const [focus, setFocus] = useState<Section>(p.initialSection ?? 'tv');
  /** OK on the capture delay starts changing it (◀ ▶); OK or Back ends, ▲ ▼ end and move on. */
  const [editing, setEditing] = useState(false);
  useEffect(() => { setEditing(false); }, [focus, p.active]);
  const body = useRef<HTMLDivElement>(null);
  const el = (s: Section) => body.current?.querySelector<HTMLElement>(`[data-section="${s}"]`) ?? null;

  useEffect(() => {
    const b = body.current, e = el(focus);
    if (!b || !e) return;
    const top = e.offsetTop, bottom = top + e.offsetHeight;
    if (top < b.scrollTop) b.scrollTop = top;
    else if (bottom > b.scrollTop + b.clientHeight) b.scrollTop = Math.min(top, bottom - b.clientHeight);
  }, [focus]);

  p.bindKeys((key) => {
    if (editing) {
      if (key === 'left' || key === 'right') { chooseDelay(key === 'left' ? -1 : 1); return true; }
      setEditing(false);
      if (key === 'ok' || key === 'back') return true;
      // ▲ ▼ end editing and move on
    }
    if (key === 'left') return 'rail';
    if (key === 'ok') {
      if (focus === 'preview') p.onTestPattern();
      else if (focus === 'timing' && cs) setEditing(true);
      return true;
    }
    if (key !== 'up' && key !== 'down') return key === 'back' ? false : true;
    const b = body.current, e = el(focus);
    // A section taller than the visible area scrolls first.
    if (b && e) {
      if (key === 'down' && e.offsetTop + e.offsetHeight > b.scrollTop + b.clientHeight + 1) { b.scrollTop += SCROLL_STEP; return true; }
      if (key === 'up' && e.offsetTop < b.scrollTop - 1) { b.scrollTop -= SCROLL_STEP; return true; }
    }
    const i = SECTIONS.indexOf(focus) + (key === 'down' ? 1 : -1);
    if (i >= 0 && i < SECTIONS.length) setFocus(SECTIONS[i]);
    return true;
  });
  const f = (s: Section) => p.active && focus === s;

  // ---------------------------------------------------------------- content
  const v = verdict(link);
  const res = result(link);
  // A new report (and QR code) only when the verdict or the hardware changes, not with every
  // frame time: the code has to hold still while a phone reads it.
  const stable = [model, app, status?.version, c?.state, c?.failure, c?.error, hw && hwLine(hw), res].join('|');
  const qr = useMemo(() => qrEncode(reportUrl(model, res, reportLog(app, status))), [stable]);

  const api = !c ? '—'
    : c.failure === 'library' ? `${LIBRARY} · ${t('not loaded', 'non caricata')}`
      : c.failure === 'symbols' ? `${LIBRARY} · ${t('functions missing', 'funzioni mancanti')}`
        : hw ? `${LIBRARY} · ${t('loaded', 'caricata')}` : LIBRARY;
  const reads = c?.reads != null
    ? t(`${c.badReads ?? 0} of ${c.reads} per frame${c.badReads ? ` · last ret ${c.lastBadRet}` : ''}`, `${c.badReads ?? 0} su ${c.reads} per fotogramma${c.badReads ? ` · ultimo ret ${c.lastBadRet}` : ''}`)
    : '—';

  return (
    <main class="main diag">
      <header class="header">
        <div class="header-titles">
          <h1>{t('Diagnostics', 'Diagnostica')}</h1>
          <p class="subtitle">{t('What this TV’s hardware reports, and what the outputs report back', 'Cosa segnala l’hardware della TV e cosa rispondono le uscite')}</p>
        </div>
      </header>

      <div class="diag-body" ref={body}>
        <div class="diag-col">
          <div data-section="tv">
            <Card label={t('This TV', 'Questa TV')} focused={f('tv')}>
              <div class={`diag-verdict ui-tone-${v.tone}`}>
                <span class="diag-verdict-icon">{v.tone === 'ok' ? <CheckIcon size={26} /> : v.tone === 'off' ? <PulseIcon size={26} /> : v.tone === 'warn' ? <WarnIcon size={26} /> : <ErrorIcon size={26} />}</span>
                <span class="diag-verdict-text"><h2>{v.title}</h2><span>{v.text}</span></span>
              </div>
              <Facts rows={[
                [t('Model', 'Modello'), model ?? '—'],
                [t('TV app', 'App TV'), app ?? '—'],
                [t('Service', 'Servizio'), status ? status.version ?? t('unknown', 'sconosciuta') : '—'],
                [t('Capture API', 'API di cattura'), api],
                [t('Hardware reply', 'Risposta hardware'), hw ? <span class={hw.ret ? 'diag-bad' : ''}>ret {hw.ret}</span> : '—'],
                [t('Screen', 'Schermo'), hw ? `${hw.fullW}×${hw.fullH}` : '—'],
                [t('Measuring', 'Misura'), hw ? `${hw.blocks} ${t('slots', 'punti')} · ${hw.blockW}×${hw.blockH} px · ${hw.delayMs} ms${hw.delayMs !== hw.hwDelayMs ? t(` (asks ${hw.hwDelayMs} ms)`, ` (HW: ${hw.hwDelayMs} ms)`) : ''}` : '—'],
                [t('Frame time', 'Tempo fotogramma'), c?.frameMs != null ? t(`${c.frameMs} ms · ${fps(c)} fps · ${c.frames} frames`, `${c.frameMs} ms · ${fps(c)} fps · totale ${c.frames}`) : '—'],
                [t('Failed reads', 'Letture fallite'), <span class={c?.badReads ? 'diag-warn' : ''}>{reads}</span>],
                ...(c?.state === 'failed' ? [[t('Attempts', 'Tentativi'), `${c.failedAttempts}${c.retryInMs != null ? t(` · next in ${Math.ceil(c.retryInMs / 1000)} s`, ` · prossimo tra ${Math.ceil(c.retryInMs / 1000)} s`) : ''}`] as Fact] : []),
                ...(c?.error ? [[t('Error', 'Errore'), <span class="diag-bad diag-wrap">{c.error}</span>] as Fact] : []),
              ]} />
            </Card>
          </div>

          <div data-section="timing">
            <Card title={t('Capture timing', 'Tempi di cattura')} focused={f('timing')} adjusting={f('timing') && editing}>
              <Timing settings={cs} status={status} chosen={chosen} editing={f('timing') && editing} error={delayError} />
            </Card>
          </div>

          <div data-section="settings">
            <Card title={t('Output settings', 'Impostazioni uscite')} focused={f('settings')}
              aside={status && <span class="diag-muted">{status.outputs.source === 'saved' ? t('Saved on the TV', 'Salvate sulla TV') : 'res/ambilight.json'}</span>}>
              {!status ? <p class="diag-muted">—</p>
                : status.configWarnings.length
                  ? <ul class="diag-warnings">{status.configWarnings.map((w) => <li key={w}>{warningText(w)}</li>)}</ul>
                  : <p class="diag-note">{t('No problems in the settings in effect.', 'Nessun problema nelle impostazioni in uso.')}</p>}
            </Card>
          </div>
        </div>

        <div class="diag-col">
          <div data-section="preview">
            <Card label={t('Live preview', 'Anteprima dal vivo')} focused={f('preview')} class="diag-preview">
              <LivePreview rgb={c?.rgb} h={c?.h} v={c?.v} live={!!c && live(c)} config={lead} width={400} />
              <div class="diag-preview-text">
                <h2>{t('Live preview', 'Anteprima dal vivo')}</h2>
                <p class="diag-muted">{t(`Inner bands: what the TV samples. Dots: what the ${lead ? `${lead.num_leds} ` : ''}LEDs show.`, `Fasce interne: ciò che la TV legge. Punti: ciò che mostrano i ${lead ? `${lead.num_leds} ` : ''}LED.`)}</p>
                {c && videoPlane(c) && <p class="diag-muted">{t('Software capture sees only video: this screen and the test patterns stay dark.', 'La cattura software vede solo il video: questa schermata e le immagini di prova restano scure.')}</p>}
                <span class="ui-num diag-fps">{c && live(c) ? `${fps(c)} fps` : '—'}</span>
                <Button tabIndex={-1} focused={f('preview')}>{t('Test pattern', 'Immagini di prova')}</Button>
              </div>
            </Card>
          </div>

          <div data-section="outputs">
            <Card title={t('Outputs', 'Uscite')} focused={f('outputs')}>
              <Outputs link={link} controllers={controllers} prev={hist.current.prev} />
            </Card>
          </div>

          <div data-section="report">
            <Card label={t('Report this TV', 'Segnala questa TV')} focused={f('report')} class="diag-report">
              {qr ? <QrCode modules={qr} /> : null}
              <div class="diag-report-text">
                <h2>{t('Report this TV', 'Segnala questa TV')}</h2>
                {qr
                  ? <p>{t(`Scan with a phone: a GitHub report opens with the model${res ? ', the result' : ''} and the values on this screen filled in. It helps other owners of this model.`, `Inquadra col telefono: si apre una segnalazione GitHub (in inglese) con modello${res ? ', risultato' : ''} e valori di questa schermata già compilati. Aiuta chi ha il tuo stesso modello.`)}</p>
                  : <p>{t('Open github.com/exzos28/tizen-os-ambilight/issues, choose “TV compatibility report” and paste the values on this screen.', 'Apri github.com/exzos28/tizen-os-ambilight/issues, scegli “TV compatibility report” e copia i valori di questa schermata.')}</p>}
                <span class="diag-url">github.com/exzos28/tizen-os-ambilight</span>
              </div>
            </Card>
          </div>
        </div>
      </div>

      <Footer>
        <KeyHint k="▲▼">{t('Sections, scroll', 'Sezioni, scorri')}</KeyHint>
        {focus === 'preview' && <KeyHint k="OK">{t('Test pattern', 'Immagini di prova')}</KeyHint>}
        {focus === 'timing' && cs && (editing
          ? <><KeyHint k="◀▶">{t('Delay', 'Ritardo')}</KeyHint><KeyHint k="OK">{t('Done', 'Fine')}</KeyHint></>
          : <KeyHint k="OK">{t('Change the delay', 'Cambia il ritardo')}</KeyHint>)}
        {!editing && <KeyHint k="◀">Menu</KeyHint>}
        {!editing && <KeyHint k="↩">Menu</KeyHint>}
        <span class="footer-note">{t('Updates every second · the event log is in tools/server.py', 'Si aggiorna ogni secondo · il registro eventi è in tools/server.py')}</span>
      </Footer>
    </main>
  );
}

/** "Default · 35 ms" or "35 ms". */
const delayName = (d: number | null, settings: CaptureSettingsStatus) =>
  d === null ? t(`Default · ${settings.defaultDelayMs} ms`, `Predefinito · ${settings.defaultDelayMs} ms`) : `${d} ms`;

/**
 * The frame rate a delay gives: delay × batches per frame (points / slots), from the hardware
 * and the last frame; null while either is unknown.
 */
function fpsAt(delayMs: number, c: CaptureStatus | undefined): string | null {
  if (!c?.hw || !c.reads || c.hw.blocks < 1) return null;
  return num(1000 / (delayMs * Math.ceil(c.reads / c.hw.blocks)), 1);
}

function Timing({ settings, status, chosen, editing, error }: {
  settings: CaptureSettingsStatus | undefined;
  status: ServiceStatus | null;
  chosen: number | null | undefined;
  editing: boolean;
  error: string | null;
}) {
  if (!status) return <p class="diag-muted">—</p>;
  if (!settings || chosen === undefined) {
    return <p class="diag-note">{t('The running service is older than this app and can’t change the delay. Restart the TV to update it.', 'Il servizio in esecuzione è più vecchio dell’app e non può cambiare il ritardo. Riavvia la TV per aggiornarlo.')}</p>;
  }
  const ms = chosen ?? settings.defaultDelayMs;
  const rate = fpsAt(ms, status.capture);
  return (
    <div class="diag-timing">
      <p class="diag-note">{t('How long the video processor measures each spot. Raise it if single LEDs jump or pulse on a still picture; a longer delay lowers the frame rate.', 'Per quanto tempo il processore video misura ogni punto. Aumentalo se singoli LED sfarfallano con un’immagine ferma; un ritardo più lungo riduce gli fps.')}</p>
      <div class={`diag-timing-value${editing ? ' editing' : ''}`} data-testid="capture-delay">
        <span class={`diag-arrow${editing ? ' on' : ''}`} aria-hidden="true">◀</span>
        <span class="ui-num">{delayName(chosen, settings)}</span>
        <span class={`diag-arrow${editing ? ' on' : ''}`} aria-hidden="true">▶</span>
        {rate && <span class="diag-muted ui-num">≈ {rate} fps</span>}
      </div>
      <Facts rows={[
        [t('In use', 'In uso'), `${settings.delayMs} ms · ${settings.source === 'saved' ? t('saved on the TV', 'salvato sulla TV') : settings.source === 'model' ? t('default for this model', 'predefinito del modello') : t('default', 'predefinito')}`],
        [t('This TV’s default', 'Predefinito TV'), `${settings.defaultDelayMs} ms${settings.model ? ` · ${settings.model}` : ''}`],
        ...(error ? [[t('Error', 'Errore'), <span class="diag-bad diag-wrap">{error}</span>] as Fact] : []),
      ]} />
    </div>
  );
}

type Fact = [string, ComponentChildren];

function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl class="diag-facts">
      {rows.map(([k, val]) => [<dt key={`${k}-t`}>{k}</dt>, <dd key={`${k}-d`}>{val}</dd>])}
    </dl>
  );
}

function Outputs({ link, controllers, prev }: { link: ServiceLink; controllers: Controller[]; prev: ServiceStatus | null }) {
  const status = link.kind === 'up' ? link.status : null;
  const esp = status?.esp32;
  // As on Home: the listed hosts; while none is listed, the ones lost in this session.
  const listed = !esp?.enabled ? [] : controllers.filter((x) => x.present === esp.hosts.length > 0);
  const hh = status?.hyperhdr;
  const hrow = hyperHdrRow(link);

  return (
    <StatusList label={t('Outputs', 'Uscite')}>
      {!esp ? <StatusLine tone="off" title={t('LED controller', 'Controller LED')} detail="—" value="—" />
        : !esp.enabled ? <StatusLine tone="off" title={t('LED controllers', 'Controller LED')} detail={t('Turned off in the output settings', 'Disattivati nelle impostazioni uscite')} value={t('Off', 'Disattivati')} />
          : !listed.length ? <StatusLine tone="warn" title={t('LED controller', 'Controller LED')} detail={t('Searching the network', 'Ricerca in rete')} value={t('Not found', 'Non trovato')} /> : null}
      {listed.map((x, i) => {
        const row = controllerRow(x, controllerTitle(i, listed.length), status, prev);
        const m = x.metrics;
        return (
          <div key={x.host} class="diag-output">
            <StatusLine tone={row.tone} title={row.title} detail={row.detail} value={row.value} />
            <Facts rows={[
              ['Firmware', x.status ? `${x.status.version} · ${x.status.mode === 'AP' ? t('setup hotspot', 'hotspot di configurazione') : `Wi-Fi ${x.status.ssid} ${x.status.rssi} dBm`}` : '—'],
              [t('Uptime', 'Acceso da'), m ? duration(m.uptime_s) : '—'],
              [t('Heap', 'Memoria'), m ? t(`${kb(m.heap_free)} free · lowest ${kb(m.heap_min)} · of ${kb(m.heap_total)}`, `${kb(m.heap_free)} liberi · minimo ${kb(m.heap_min)} · su ${kb(m.heap_total)}`) : '—'],
              [t('Frames received', 'Dati ricevuti'), m ? t(`${m.frames_rx} · last ${since(m.last_frame_ms)}`, `${m.frames_rx} · ultimo: ${since(m.last_frame_ms)}`) : '—'],
              ...(x.error ? [[t('Last error', 'Ultimo errore'), <span class="diag-bad diag-wrap">{x.error}</span>] as Fact] : []),
            ]} />
          </div>
        );
      })}
      {esp?.enabled && (
        <div class="diag-output">
          <Facts rows={[
            [t('TV sent', 'Inviati dalla TV'), t(`${esp.framesSent} frames · ${esp.sendErrors} failed`, `${esp.framesSent} · falliti ${esp.sendErrors}`)],
            ...(esp.lastError ? [[t('Send error', 'Errore di invio'), <span class="diag-bad diag-wrap">{esp.lastError}</span>] as Fact] : []),
          ]} />
        </div>
      )}
      <div class="diag-output">
        <StatusLine tone={hrow.tone} title={hrow.title} detail={hrow.detail} value={hrow.value} />
        {hh?.enabled && (
          <Facts rows={[
            [t('Connection', 'Connessione'), hh.connected ? t('open', 'aperta') : t('closed', 'chiusa')],
            [t('Replies', 'Risposte'), String(hh.replies)],
            ...(hh.lastError ? [[t('Last error', 'Ultimo errore'), <span class="diag-bad diag-wrap">{hyperHdrError(hh.lastError)}</span>] as Fact] : []),
          ]} />
        )}
      </div>
    </StatusList>
  );
}

/** Dark modules as one SVG path (horizontal runs), 4 modules of quiet zone. */
function QrCode({ modules }: { modules: boolean[][] }) {
  const n = modules.length + 8;
  let d = '';
  modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let w = 1;
      while (row[x + w]) w++;
      d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`;
      x += w - 1;
    }
  });
  return (
    <svg class="diag-qr" viewBox={`0 0 ${n} ${n}`} shape-rendering="crispEdges" role="img" aria-label={t('QR code of the report link', 'Codice QR del link per la segnalazione')}>
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
