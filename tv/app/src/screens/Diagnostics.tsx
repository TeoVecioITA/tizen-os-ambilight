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
  if (link.kind === 'checking') return { tone: 'off', title: 'Controllo della TV…', text: 'Chiedo al servizio Ambilight' };
  if (link.kind === 'down') {
    return { tone: 'off', title: 'Impossibile controllare la TV', text: link.reason === 'unavailable' ? 'Questa TV non offre porte di messaggi per raggiungere il servizio' : 'Il servizio Ambilight non è in esecuzione. Avvialo dalla Home.' };
  }
  const c = link.status.capture;
  if (c.state === 'failed') {
    if (c.failure === 'library' || c.failure === 'symbols') {
      return { tone: 'bad', title: 'La TV non permette la cattura', text: 'Qui la striscia non può seguire l’immagine. Il colore fisso funziona comunque.' };
    }
    if (c.failure === 'hardware' && software(c)) {
      return { tone: 'bad', title: `${softwareName(c)}: errori continui`, text: `Questa TV non ha la cattura hardware e la ${softwareName(c).toLowerCase()} restituisce errori.${retry(c)}` };
    }
    if (c.failure === 'hardware') {
      return { tone: 'bad', title: 'L’hardware di cattura non è pronto', text: `L’API c’è, ma il processore video segnala uno stato inutilizzabile.${retry(c)}` };
    }
    return { tone: 'bad', title: 'La cattura non è partita', text: `Errore imprevisto.${retry(c)}` };
  }
  if (stalled(c)) return { tone: 'bad', title: 'La cattura si è bloccata', text: `Nessun nuovo fotogramma da ${Math.round((c.lastFrameAgoMs ?? 0) / 1000)} s` };
  if (noPicture(c)) return { tone: 'off', title: 'TV supportata (sperimentale)', text: `Cattura software: ${noPictureText(c)}. Avvia un video e guarda la striscia.` };
  if (allReadsFail(c) && software(c)) return { tone: 'warn', title: `${softwareName(c)}: errori`, text: `Al momento ogni cattura dell’immagine fallisce (ret=${c.lastBadRet}). Se continua, il servizio riprova.` };
  if (allReadsFail(c)) return { tone: 'bad', title: 'La cattura non funziona su questa TV', text: `Ogni lettura dei colori dello schermo fallisce (ret=${c.lastBadRet})` };
  if (c.state === 'running' && software(c)) return { tone: 'ok', title: 'TV supportata (sperimentale)', text: videoPlane(c) ? 'La cattura software del video funziona' : 'La cattura software dello schermo funziona' };
  if (c.state === 'running') {
    return c.badReads
      ? { tone: 'warn', title: 'TV supportata', text: `La cattura hardware funziona, ma falliscono ${c.badReads} letture su ${c.reads} per fotogramma` }
      : { tone: 'ok', title: 'TV supportata', text: 'La cattura hardware dello schermo funziona' };
  }
  if (c.state === 'paused') {
    return c.frames > 0 && c.hw?.ret === 0
      ? { tone: 'ok', title: 'TV supportata', text: 'La cattura ha funzionato; è in pausa finché l’illuminazione è spenta' }
      : { tone: 'off', title: 'Cattura in pausa', text: 'L’illuminazione è spenta' };
  }
  return { tone: 'off', title: 'Controllo dell’hardware…', text: 'La cattura si sta avviando' };
}

const retry = (c: CaptureStatus) => (c.retryInMs != null ? ` Nuovo tentativo tra ${Math.ceil(c.retryInMs / 1000)} s.` : '');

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
  return d ? `${d} g ${h} h` : h ? `${h} h ${m} min` : `${m} min ${s % 60} s`;
}

function since(ms: number): string {
  if (ms < 0) return 'mai';
  return ms < 1000 ? `${ms} ms fa` : `${Math.round(ms / 1000)} s fa`;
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
          setDelayError(r.error ? commandError(r.error) : 'Il servizio ha rifiutato il ritardo');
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
    : c.failure === 'library' ? `${LIBRARY} · non caricata`
      : c.failure === 'symbols' ? `${LIBRARY} · funzioni mancanti`
        : hw ? `${LIBRARY} · caricata` : LIBRARY;
  const reads = c?.reads != null
    ? `${c.badReads ?? 0} su ${c.reads} per fotogramma${c.badReads ? ` · ultimo ret ${c.lastBadRet}` : ''}`
    : '—';

  return (
    <main class="main diag">
      <header class="header">
        <div class="header-titles">
          <h1>Diagnostica</h1>
          <p class="subtitle">Cosa segnala l’hardware della TV e cosa rispondono le uscite</p>
        </div>
      </header>

      <div class="diag-body" ref={body}>
        <div class="diag-col">
          <div data-section="tv">
            <Card label="Questa TV" focused={f('tv')}>
              <div class={`diag-verdict ui-tone-${v.tone}`}>
                <span class="diag-verdict-icon">{v.tone === 'ok' ? <CheckIcon size={26} /> : v.tone === 'off' ? <PulseIcon size={26} /> : v.tone === 'warn' ? <WarnIcon size={26} /> : <ErrorIcon size={26} />}</span>
                <span class="diag-verdict-text"><h2>{v.title}</h2><span>{v.text}</span></span>
              </div>
              <Facts rows={[
                ['Modello', model ?? '—'],
                ['App TV', app ?? '—'],
                ['Servizio', status ? status.version ?? 'sconosciuta' : '—'],
                ['API di cattura', api],
                ['Risposta hardware', hw ? <span class={hw.ret ? 'diag-bad' : ''}>ret {hw.ret}</span> : '—'],
                ['Schermo', hw ? `${hw.fullW}×${hw.fullH}` : '—'],
                ['Misura', hw ? `${hw.blocks} punti · ${hw.blockW}×${hw.blockH} px · ${hw.delayMs} ms${hw.delayMs !== hw.hwDelayMs ? ` (HW: ${hw.hwDelayMs} ms)` : ''}` : '—'],
                ['Tempo fotogramma', c?.frameMs != null ? `${c.frameMs} ms · ${fps(c)} fps · totale ${c.frames}` : '—'],
                ['Letture fallite', <span class={c?.badReads ? 'diag-warn' : ''}>{reads}</span>],
                ...(c?.state === 'failed' ? [['Tentativi', `${c.failedAttempts}${c.retryInMs != null ? ` · prossimo tra ${Math.ceil(c.retryInMs / 1000)} s` : ''}`] as Fact] : []),
                ...(c?.error ? [['Errore', <span class="diag-bad diag-wrap">{c.error}</span>] as Fact] : []),
              ]} />
            </Card>
          </div>

          <div data-section="timing">
            <Card title="Tempi di cattura" focused={f('timing')} adjusting={f('timing') && editing}>
              <Timing settings={cs} status={status} chosen={chosen} editing={f('timing') && editing} error={delayError} />
            </Card>
          </div>

          <div data-section="settings">
            <Card title="Impostazioni uscite" focused={f('settings')}
              aside={status && <span class="diag-muted">{status.outputs.source === 'saved' ? 'Salvate sulla TV' : 'res/ambilight.json'}</span>}>
              {!status ? <p class="diag-muted">—</p>
                : status.configWarnings.length
                  ? <ul class="diag-warnings">{status.configWarnings.map((w) => <li key={w}>{warningText(w)}</li>)}</ul>
                  : <p class="diag-note">Nessun problema nelle impostazioni in uso.</p>}
            </Card>
          </div>
        </div>

        <div class="diag-col">
          <div data-section="preview">
            <Card label="Anteprima dal vivo" focused={f('preview')} class="diag-preview">
              <LivePreview rgb={c?.rgb} h={c?.h} v={c?.v} live={!!c && live(c)} config={lead} width={400} />
              <div class="diag-preview-text">
                <h2>Anteprima dal vivo</h2>
                <p class="diag-muted">Fasce interne: ciò che la TV legge. Punti: ciò che mostrano i {lead ? `${lead.num_leds} ` : ''}LED.</p>
                {c && videoPlane(c) && <p class="diag-muted">La cattura software vede solo il video: questa schermata e le immagini di prova restano scure.</p>}
                <span class="ui-num diag-fps">{c && live(c) ? `${fps(c)} fps` : '—'}</span>
                <Button tabIndex={-1} focused={f('preview')}>Immagini di prova</Button>
              </div>
            </Card>
          </div>

          <div data-section="outputs">
            <Card title="Uscite" focused={f('outputs')}>
              <Outputs link={link} controllers={controllers} prev={hist.current.prev} />
            </Card>
          </div>

          <div data-section="report">
            <Card label="Segnala questa TV" focused={f('report')} class="diag-report">
              {qr ? <QrCode modules={qr} /> : null}
              <div class="diag-report-text">
                <h2>Segnala questa TV</h2>
                {qr
                  ? <p>Inquadra col telefono: si apre una segnalazione GitHub (in inglese) con modello{res ? ', risultato' : ''} e valori di questa schermata già compilati. Aiuta chi ha il tuo stesso modello.</p>
                  : <p>Apri github.com/exzos28/tizen-os-ambilight/issues, scegli “TV compatibility report” e copia i valori di questa schermata.</p>}
                <span class="diag-url">github.com/exzos28/tizen-os-ambilight</span>
              </div>
            </Card>
          </div>
        </div>
      </div>

      <Footer>
        <KeyHint k="▲▼">Sezioni, scorri</KeyHint>
        {focus === 'preview' && <KeyHint k="OK">Immagini di prova</KeyHint>}
        {focus === 'timing' && cs && (editing
          ? <><KeyHint k="◀▶">Ritardo</KeyHint><KeyHint k="OK">Fine</KeyHint></>
          : <KeyHint k="OK">Cambia il ritardo</KeyHint>)}
        {!editing && <KeyHint k="◀">Menu</KeyHint>}
        {!editing && <KeyHint k="↩">Menu</KeyHint>}
        <span class="footer-note">Si aggiorna ogni secondo · il registro eventi è in tools/server.py</span>
      </Footer>
    </main>
  );
}

/** "Predefinito · 35 ms" or "35 ms". */
const delayName = (d: number | null, settings: CaptureSettingsStatus) =>
  d === null ? `Predefinito · ${settings.defaultDelayMs} ms` : `${d} ms`;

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
    return <p class="diag-note">Il servizio in esecuzione è più vecchio dell’app e non può cambiare il ritardo. Riavvia la TV per aggiornarlo.</p>;
  }
  const ms = chosen ?? settings.defaultDelayMs;
  const rate = fpsAt(ms, status.capture);
  return (
    <div class="diag-timing">
      <p class="diag-note">Per quanto tempo il processore video misura ogni punto. Aumentalo se singoli LED sfarfallano con un’immagine ferma; un ritardo più lungo riduce gli fps.</p>
      <div class={`diag-timing-value${editing ? ' editing' : ''}`} data-testid="capture-delay">
        <span class={`diag-arrow${editing ? ' on' : ''}`} aria-hidden="true">◀</span>
        <span class="ui-num">{delayName(chosen, settings)}</span>
        <span class={`diag-arrow${editing ? ' on' : ''}`} aria-hidden="true">▶</span>
        {rate && <span class="diag-muted ui-num">≈ {rate} fps</span>}
      </div>
      <Facts rows={[
        ['In uso', `${settings.delayMs} ms · ${settings.source === 'saved' ? 'salvato sulla TV' : settings.source === 'model' ? 'predefinito del modello' : 'predefinito'}`],
        ['Predefinito TV', `${settings.defaultDelayMs} ms${settings.model ? ` · ${settings.model}` : ''}`],
        ...(error ? [['Errore', <span class="diag-bad diag-wrap">{error}</span>] as Fact] : []),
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
    <StatusList label="Uscite">
      {!esp ? <StatusLine tone="off" title="Controller LED" detail="—" value="—" />
        : !esp.enabled ? <StatusLine tone="off" title="Controller LED" detail="Disattivati nelle impostazioni uscite" value="Disattivati" />
          : !listed.length ? <StatusLine tone="warn" title="Controller LED" detail="Ricerca in rete" value="Non trovato" /> : null}
      {listed.map((x, i) => {
        const row = controllerRow(x, controllerTitle(i, listed.length), status, prev);
        const m = x.metrics;
        return (
          <div key={x.host} class="diag-output">
            <StatusLine tone={row.tone} title={row.title} detail={row.detail} value={row.value} />
            <Facts rows={[
              ['Firmware', x.status ? `${x.status.version} · ${x.status.mode === 'AP' ? 'hotspot di configurazione' : `Wi-Fi ${x.status.ssid} ${x.status.rssi} dBm`}` : '—'],
              ['Acceso da', m ? duration(m.uptime_s) : '—'],
              ['Memoria', m ? `${kb(m.heap_free)} liberi · minimo ${kb(m.heap_min)} · su ${kb(m.heap_total)}` : '—'],
              ['Dati ricevuti', m ? `${m.frames_rx} · ultimo: ${since(m.last_frame_ms)}` : '—'],
              ...(x.error ? [['Ultimo errore', <span class="diag-bad diag-wrap">{x.error}</span>] as Fact] : []),
            ]} />
          </div>
        );
      })}
      {esp?.enabled && (
        <div class="diag-output">
          <Facts rows={[
            ['Inviati dalla TV', `${esp.framesSent} · falliti ${esp.sendErrors}`],
            ...(esp.lastError ? [['Errore di invio', <span class="diag-bad diag-wrap">{esp.lastError}</span>] as Fact] : []),
          ]} />
        </div>
      )}
      <div class="diag-output">
        <StatusLine tone={hrow.tone} title={hrow.title} detail={hrow.detail} value={hrow.value} />
        {hh?.enabled && (
          <Facts rows={[
            ['Connessione', hh.connected ? 'aperta' : 'chiusa'],
            ['Risposte', String(hh.replies)],
            ...(hh.lastError ? [['Ultimo errore', <span class="diag-bad diag-wrap">{hyperHdrError(hh.lastError)}</span>] as Fact] : []),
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
    <svg class="diag-qr" viewBox={`0 0 ${n} ${n}`} shape-rendering="crispEdges" role="img" aria-label="Codice QR del link per la segnalazione">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
