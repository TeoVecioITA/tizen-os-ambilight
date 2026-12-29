// Outputs: where the screen colors go. Two independent outputs with their own switch: the ESP32
// controllers the service discovers (UDP) and a HyperHDR server (TCP, host / port / priority).
// Switches, "Apply and test" and the setup wizard send set-outputs; the service applies it
// live and saves it on the TV. "Run setup again" opens the wizard over this screen.

import '@ambilight/ui/tokens.css';
import { useEffect, useState } from 'preact/hooks';
import { BlinkIcon, Button, CheckIcon, ChipIcon, KeyHint, RefreshIcon, StatusDot, StatusPill, Switch } from '@ambilight/ui';
import type { HyperHdrOutputStatus, OutputsStatus, ServiceOutputs } from '@ambilight/protocol';
import { t } from '@ambilight/ui/lang';
import { Footer } from '../components/Footer';
import { type Controller, unreachable } from '../controllers';
import type { ServiceLink } from '../data';
import { commandError, errText } from '../i18n';
import { EDGE_LEFT, type FocusGrid, step } from '../focus';
import { controllerRow, controllerTitle, fpsValue } from '../status';
import {
  type EditEnd, Field, type FieldId, type HyperHdrDraft, connectionLine, draftDirty, draftOf, fieldOf, outputsWith, settingsOf,
  useLastReply,
} from './hyperhdr';
import { Setup } from './Setup';
import type { ScreenProps } from './types';
import './outputs.css';

/** How long "Apply and test" waits for the connection before showing an error. */
const TEST_MS = 8000;
/** "Blinking…" / "Searching…" on the buttons. */
const FEEDBACK_MS = 3000;

/** Desktop preview only: ?screen=outputs&setup=1 opens the wizard over the screen. */
const devSetup = !window.tizen && new URLSearchParams(location.search).get('setup') === '1';

const FIELDS: { id: FieldId; label: string; hint: string; numeric?: boolean }[] = [
  { id: 'host', label: t('Host', 'Indirizzo'), hint: t('IP or name of the server', 'IP o nome del server') },
  { id: 'port', label: t('Port', 'Porta'), hint: t('Flatbuffers server · default 19400', 'Server Flatbuffers · di solito 19400'), numeric: true },
  { id: 'priority', label: t('Priority', 'Priorità'), hint: t('50–250 · default 150', 'Da 50 a 250 · di solito 150'), numeric: true },
];

type Where = 'esp' | 'hdr' | 'blink';

const OK_HINT: Record<string, string> = {
  'run-setup': t('Run setup', 'Configura'), 'esp-switch': t('On / off', 'Attiva / disattiva'), 'hdr-switch': t('On / off', 'Attiva / disattiva'), 'hdr-full': t('On / off', 'Attiva / disattiva'),
  'esp-blink': t('Blink', 'Lampeggia'), 'esp-search': t('Search', 'Cerca'), 'hdr-test': t('Test', 'Prova'),
};

export function Outputs(p: ScreenProps) {
  const { link, controllers } = p;
  const status = link.kind === 'up' ? link.status : null;
  const outputs: OutputsStatus | null = status?.outputs ?? null;

  const [setupOpen, setSetupOpen] = useState(devSetup);
  const [focus, setFocus] = useState('esp-switch');
  const [editing, setEditing] = useState<{ id: FieldId; before: string } | null>(null);
  const [draft, setDraft] = useState<HyperHdrDraft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ where: Where; text: string } | null>(null);
  const [testUntil, setTestUntil] = useState(0);
  const [feedback, setFeedback] = useState<{ id: string; text: string } | null>(null);
  const lastReplyAt = useLastReply(link);

  // The draft follows the settings in effect until the user changes a field.
  const saved = outputs?.hyperhdr ?? null;
  const shown: HyperHdrDraft | null = draft ?? (saved ? draftOf(saved) : null);
  const dirty = !!(shown && saved && draftDirty(shown, saved));
  useEffect(() => { if (draft && saved && !editing && !draftDirty(draft, saved)) setDraft(null); }, [draft, saved?.host, saved?.port, saved?.priority, editing]);
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), FEEDBACK_MS);
    return () => clearTimeout(t);
  }, [feedback]);

  const espOn = !!outputs?.esp32.enabled;
  const hdrOn = !!outputs?.hyperhdr.enabled;
  /** A service older than 1.6.0 has no full frame: the switch isn't shown. */
  const fullKnown = outputs?.hyperhdr.fullFrame !== undefined;
  const fullOn = !!outputs?.hyperhdr.fullFrame;
  const watching = Date.now() < testUntil;

  // ---------------------------------------------------------------- focus grid
  // Left column: the ESP32 card; right column: HyperHDR. ◀ from the left column → rail.
  const grid: FocusGrid = [
    [{ id: 'run-setup', col: 2 }],
    [{ id: 'esp-switch', col: 0 }, { id: 'hdr-switch', col: 2 }],
  ];
  if (espOn) {
    grid.push([
      { id: 'esp-blink', col: 0, nav: { down: 'esp-blink' } },
      { id: 'esp-search', col: 1, nav: { down: 'esp-search' } },
      { id: 'hdr-host', col: 2 },
    ]);
  } else {
    grid.push([{ id: 'hdr-host', col: 2, nav: { left: 'esp-switch' } }]);
  }
  const back = espOn ? 'esp-search' : 'esp-switch';
  grid.push([{ id: 'hdr-port', col: 2, nav: { left: back } }]);
  grid.push([{ id: 'hdr-priority', col: 2, nav: { left: back } }]);
  grid.push([{ id: 'hdr-test', col: 2, nav: { left: back } }]);
  if (fullKnown) grid.push([{ id: 'hdr-full', col: 2, nav: { left: back } }]);
  const ids = grid.flat().map((it) => it.id);
  const current = ids.includes(focus) ? focus : 'esp-switch';
  useEffect(() => { if (current !== focus) setFocus(current); }, [current]);

  // ---------------------------------------------------------------- actions
  const apply = async (where: Where, label: string, next: ServiceOutputs) => {
    if (busy) return false;
    setBusy(label);
    setError(null);
    const r = await p.backend.service.setOutputs(next);
    setBusy(null);
    if (!r.ok) setError({ where, text: r.error ? commandError(r.error) : t('The service did not take the settings', 'Il servizio non ha accettato le impostazioni') });
    return r.ok;
  };

  /** Without a status from the service there is nothing to change: say so. */
  const noService = (where: Where) => setError({ where, text: t('The Ambilight service is not running, so nothing can be changed yet.', 'Il servizio Ambilight non è in esecuzione: per ora non si può cambiare nulla.') });

  const toggleEsp = () => {
    if (!outputs) return noService('esp');
    apply('esp', 'esp-switch', outputsWith(outputs, { esp32: { enabled: !espOn } }));
  };

  // On: the form as shown (a host typed before switching on is used). Off: the settings in
  // effect, the address is kept.
  const toggleHdr = () => {
    if (!outputs || !shown) return noService('hdr');
    if (hdrOn) {
      apply('hdr', 'hdr-switch', outputsWith(outputs, { hyperhdr: { ...outputs.hyperhdr, enabled: false } }));
      return;
    }
    const s = settingsOf(shown, true);
    if (typeof s === 'string') { setError({ where: 'hdr', text: s }); return; }
    apply('hdr', 'hdr-switch', outputsWith(outputs, { hyperhdr: s })).then((ok) => { if (ok) setTestUntil(Date.now() + TEST_MS); });
  };

  const toggleFull = () => {
    if (!outputs || !fullKnown) return;
    apply('hdr', 'hdr-full', outputsWith(outputs, { hyperhdr: { ...outputs.hyperhdr, fullFrame: !fullOn } }));
  };

  const test = async () => {
    if (!outputs || !shown) return noService('hdr');
    if (hdrOn && !dirty) { setError(null); setTestUntil(Date.now() + TEST_MS); return; }
    const s = settingsOf(shown, true);
    if (typeof s === 'string') { setError({ where: 'hdr', text: s }); return; }
    if (await apply('hdr', 'hdr-test', outputsWith(outputs, { hyperhdr: s }))) setTestUntil(Date.now() + TEST_MS);
  };

  const blink = async () => {
    const targets = controllers.filter((c) => c.present && !unreachable(c));
    if (!targets.length) { setError({ where: 'blink', text: t('No controller answers right now.', 'Al momento nessun controller risponde.') }); return; }
    setError(null);
    setFeedback({ id: 'esp-blink', text: t('Blinking…', 'Lampeggia…') });
    const results = await Promise.allSettled(targets.map((c) => p.backend.esp32(c.host).identify()));
    const failed = results.map((r, i) => (r.status === 'rejected' ? `${targets[i].host}: ${errText(r.reason)}` : null)).filter(Boolean);
    if (failed.length) setError({ where: 'blink', text: failed.join(' · ') });
  };

  const search = async () => {
    setError(null);
    setFeedback({ id: 'esp-search', text: t('Searching…', 'Cerco…') });
    const r = await p.backend.service.command('rediscover');
    if (!r.ok) setError({ where: 'esp', text: r.error ? commandError(r.error) : t('The search did not start', 'La ricerca non è partita') });
  };

  const startEdit = (id: FieldId) => {
    if (!shown) return;
    if (!draft) setDraft(shown);
    if (error?.where === 'hdr') setError(null);
    setEditing({ id, before: shown[id] });
  };
  const endEdit = (how: EditEnd) => {
    if (!editing) return;
    if (how === 'cancel' && draft) setDraft({ ...draft, [editing.id]: editing.before });
    setEditing(null);
    if (how === 'up' || how === 'down') {
      const next = step(grid, `hdr-${editing.id}`, how);
      if (next && next !== EDGE_LEFT) setFocus(next);
    }
  };

  const ok = (id: string) => {
    if (id === 'run-setup') { setSetupOpen(true); return; }
    if (id === 'esp-switch') toggleEsp();
    else if (id === 'hdr-switch') toggleHdr();
    else if (id === 'esp-blink') blink();
    else if (id === 'esp-search') search();
    else if (id === 'hdr-test') test();
    else if (id === 'hdr-full') toggleFull();
    else if (id.startsWith('hdr-')) startEdit(id.slice(4) as FieldId);
  };

  if (setupOpen) {
    return <Setup {...p} inline onClose={() => { setSetupOpen(false); setFocus('run-setup'); }} />;
  }

  p.bindKeys((key) => {
    // While a field is edited its input gets the keys; this only sees what it lets through.
    if (editing) return true;
    if (key === 'ok') { ok(current); return true; }
    if (key === 'back') return false;
    const next = step(grid, current, key);
    if (next === EDGE_LEFT) return 'rail';
    if (next) setFocus(next);
    return true;
  });

  const f = (id: string) => p.active && current === id;

  // ---------------------------------------------------------------- view
  const esp = status?.esp32;
  const listed = !esp?.enabled ? [] : controllers.filter((c) => c.present === esp.hosts.length > 0);
  const compact = listed.length > 1;
  const espSub = !status ? t('The Ambilight service is not running', 'Il servizio Ambilight non è in esecuzione')
    : !espOn ? t('Off · nothing is sent to the controllers', 'Disattivati · non ricevono nulla')
      : !listed.length ? t('Found automatically · searching the network', 'Trovati in automatico · ricerca in corso')
        : t(`Found automatically · ${listed.filter((c) => c.present).length} on this network`, `Trovati in automatico · ${listed.filter((c) => c.present).length} in rete`);

  const conn = connectionLine(link, lastReplyAt, watching);
  const testLabel = busy === 'hdr-test' ? t('Applying…', 'Applico…') : !hdrOn ? t('Turn on and test', 'Attiva e prova') : dirty ? t('Apply and test', 'Applica e prova') : t('Test connection', 'Prova connessione');

  return (
    <main class="main outputs">
      <header class="header">
        <div class="header-titles">
          <h1>{t('Outputs', 'Uscite')}</h1>
          <p class="subtitle">{t('Where the screen colors go · both can run at the same time', 'Dove vanno i colori dello schermo · anche insieme')}</p>
        </div>
        <div class="out-header-aside">
          <span class="out-chip"><span class="out-chip-check"><CheckIcon size={20} /></span>{t('Changes apply at once, no reinstall', 'Le modifiche valgono subito')}</span>
          <Button focused={f('run-setup')} icon={<RefreshIcon size={22} />} tabIndex={-1}>{t('Run setup again', 'Ripeti configurazione')}</Button>
        </div>
      </header>

      <div class="out-cards">
        <section class="out-card" aria-labelledby="out-esp">
          <div class="out-card-head">
            <span class="out-icon"><ChipIcon size={34} /></span>
            <div class="out-card-titles">
              <h2 id="out-esp">{t('LED controllers (ESP32)', 'Controller LED (ESP32)')}</h2>
              <span class="out-card-sub">{espSub}</span>
            </div>
            <div class={`out-switch${f('esp-switch') ? ' focused' : ''}`} role="switch" aria-checked={espOn} aria-labelledby="out-esp">
              <Switch on={espOn} accent />
            </div>
          </div>
          {error?.where === 'esp' && <p class="out-error" role="alert">{error.text}</p>}

          {espOn ? (
            <>
              <ul class="out-controllers" aria-label={t('Found controllers', 'Controller trovati')}>
                {listed.length ? listed.slice(0, 4).map((c, i) => (
                  <ControllerItem key={c.host} c={c} title={controllerTitle(i, listed.length)} compact={compact} link={link} />
                )) : (
                  <li class="out-controller out-empty">
                    <span class="out-empty-title">{t('No controller found yet', 'Ancora nessun controller')}</span>
                    <span class="out-card-sub">{t('The TV keeps searching every 10 s.', 'La TV continua a cercare ogni 10 s.')}</span>
                  </li>
                )}
              </ul>
              <div class="out-buttons">
                <Button block focused={f('esp-blink')} icon={<BlinkIcon size={24} />} tabIndex={-1}>
                  {feedback?.id === 'esp-blink' ? feedback.text : t('Blink to identify', 'Fai lampeggiare')}
                </Button>
                <Button block focused={f('esp-search')} icon={<RefreshIcon size={24} />} tabIndex={-1}>
                  {feedback?.id === 'esp-search' ? feedback.text : t('Search again', 'Cerca ancora')}
                </Button>
              </div>
              {error?.where === 'blink' && <p class="out-error" role="alert">{error.text}</p>}
            </>
          ) : (
            <div class="out-off">
              <span class="out-empty-title">{t('Switched off', 'Uscita disattivata')}</span>
              <span class="out-card-sub">{t('The TV sends no colors to the controllers. Switch it on to use the strip behind the TV.', 'La TV non invia colori ai controller. Attivala per usare la striscia LED dietro la TV.')}</span>
            </div>
          )}

          <div class="out-help">
            <h3>{t('A controller is missing?', 'Manca un controller?')}</h3>
            <p>{t('It must be on the same Wi-Fi as the TV. A new one opens the hotspot “ambilight-setup” for a phone. New controllers appear within 30 s.', 'Dev’essere sulla stessa rete Wi-Fi della TV. Se è nuovo crea l’hotspot “ambilight-setup”, da aprire col telefono. Compare entro 30 s.')}</p>
          </div>
          <p class="out-note">{t('Switched off, nothing goes to the controllers and Home never reports a missing one.', 'Se la disattivi, i controller non ricevono nulla e la Home non segnala se ne manca uno.')}</p>
        </section>

        <section class="out-card" aria-labelledby="out-hdr">
          <div class="out-card-head">
            <span class="out-icon"><ServerIcon /></span>
            <div class="out-card-titles">
              <h2 id="out-hdr">HyperHDR</h2>
              <span class="out-card-sub">{t('WLED, Philips Hue and other lights through a server', 'WLED, Philips Hue e altre luci tramite un server')}</span>
            </div>
            <div class={`out-switch${f('hdr-switch') ? ' focused' : ''}`} role="switch" aria-checked={hdrOn} aria-labelledby="out-hdr">
              <Switch on={hdrOn} accent />
            </div>
          </div>

          <div class="out-fields">
            {FIELDS.map((it) => (
              <Field
                key={it.id}
                id={`hdr-${it.id}`}
                label={it.label}
                hint={it.hint}
                numeric={it.numeric}
                value={shown?.[it.id] ?? ''}
                pending={!!(shown && saved && fieldOf(shown, it.id) !== draftOf(saved)[it.id])}
                focused={f(`hdr-${it.id}`)}
                editing={editing?.id === it.id}
                onInput={(v) => setDraft({ ...(draft ?? shown!), [it.id]: v })}
                onEnd={endEdit}
              />
            ))}
          </div>

          <div class="out-conn" role="status">
            <StatusDot tone={conn.tone} />
            <span class="out-conn-text">
              <span class={`out-conn-title tone-${conn.tone}`}>{conn.title}</span>
              <span class="out-card-sub">{conn.detail}</span>
            </span>
            <Button focused={f('hdr-test')} icon={<ArrowIcon />} tabIndex={-1}>{testLabel}</Button>
          </div>
          {error?.where === 'hdr' && <p class="out-error" role="alert">{error.text}</p>}

          {fullKnown && (
            <div class={`out-full${f('hdr-full') ? ' focused' : ''}`}>
              <span class="out-conn-text">
                <span class="out-full-title" id="out-hdr-full">{t('Full picture', 'Immagine intera')} <span class="out-tag">{t('Experimental', 'Sperimentale')}</span></span>
                <span class="out-card-sub">{fullLine(status?.hyperhdr, fullOn)}</span>
              </span>
              <div class="out-switch" role="switch" aria-checked={fullOn} aria-labelledby="out-hdr-full">
                <Switch on={fullOn} accent />
              </div>
            </div>
          )}

          <p class="out-note bottom">{t('Switched off, the address is kept and nothing is sent to the server. A lower priority number wins over other HyperHDR sources.', 'Se disattivi HyperHDR l’indirizzo resta salvato. Un numero di priorità più basso vince sulle altre sorgenti.')}</p>
        </section>
      </div>

      <Footer>
        {editing ? (
          <>
            <KeyHint k="OK">{t('Done', 'Fine')}</KeyHint>
            <KeyHint k="↩">{t('Cancel', 'Annulla')}</KeyHint>
            <KeyHint k="▲▼">{t('Done, next field', 'Fine, campo successivo')}</KeyHint>
          </>
        ) : (
          <>
            <KeyHint k="OK">{OK_HINT[current] ?? t('Edit', 'Modifica')}</KeyHint>
            <KeyHint k="▲▼">{t('Move', 'Spostati')}</KeyHint>
            <KeyHint k="◀▶">{t('Other output', 'Altra uscita')}</KeyHint>
            <KeyHint k="↩">{t('Back', 'Indietro')}</KeyHint>
          </>
        )}
        <span class="footer-note">{t('Saved on the TV · used right away', 'Salvato sulla TV · subito attivo')}</span>
      </Footer>
    </main>
  );
}

function ControllerItem({ c, title, compact, link }: { c: Controller; title: string; compact: boolean; link: ServiceLink }) {
  const status = link.kind === 'up' ? link.status : null;
  const row = controllerRow(c, title, status, null);
  const value = row.streaming && status ? `${row.value} · ${Math.round(fpsValue(status.capture))} fps` : row.value;
  const kind = c.config ? `ESP32 · ${c.config.num_leds} ${t('LEDs', 'LED')}` : 'ESP32';
  const rssi = c.status?.connected ? c.status.rssi : null;
  return (
    <li class={`out-controller${compact ? ' compact' : ''}`}>
      <div class="out-controller-head">
        <div class="out-card-titles">
          <span class="out-controller-name">{title}</span>
          <span class="out-card-sub">{compact ? `${kind} · ${c.host}` : kind}</span>
        </div>
        <StatusPill tone={row.tone}>{value}</StatusPill>
      </div>
      {!compact && (
        <dl class="out-facts">
          <div><dt>{t('Address', 'Indirizzo')}</dt><dd class="ui-num">{c.host}</dd></div>
          <div><dt>Wi-Fi</dt><dd class="ui-num">{rssi == null ? '—' : <>{`${rssi} dBm`.replace('-', '−')}<Bars rssi={rssi} /></>}</dd></div>
          <div><dt>Firmware</dt><dd class="ui-num">{c.status?.version ? `v${c.status.version}` : '—'}</dd></div>
        </dl>
      )}
    </li>
  );
}

/** The full-picture switch's line: what it does, or what HyperHDR gets now. */
function fullLine(h: HyperHdrOutputStatus | undefined, on: boolean): string {
  if (!on) return t('Sends HyperHDR the whole video picture instead of the screen edges. Uses more CPU; menus and protected video use the edges.', 'Invia a HyperHDR tutto il video, non solo i bordi. Usa più CPU; con menu e video protetti usa i bordi.');
  if (!h?.enabled) return t('On · used while HyperHDR is on', 'Attiva · usata quando HyperHDR è attivo');
  if (h.image === 'picture') return t(`On · HyperHDR gets the video picture · ${h.pictures ?? 0} sent`, `Attiva · HyperHDR riceve il video · immagini inviate: ${h.pictures ?? 0}`);
  const why: Record<string, string> = {
    disconnected: t('waits for HyperHDR to connect', 'in attesa della connessione a HyperHDR'),
    noPicture: t('no video right now (a menu, this app, protected video, or no video capture on this TV)', 'nessun video al momento (un menu, quest’app, un video protetto o cattura video assente)'),
    dark: t('the video capture shows black while the TV shows a picture (protected video)', 'la cattura video vede nero mentre la TV mostra un’immagine (video protetto)'),
    starting: t('switching to the video picture', 'sto passando al video'),
  };
  return t(`On · edges for now: ${why[h.edgesWhy ?? 'noPicture']}`, `Attiva · per ora solo i bordi: ${why[h.edgesWhy ?? 'noPicture']}`);
}

const SIGNAL = [t('Weak signal', 'Segnale debole'), t('Fair signal', 'Segnale discreto'), t('Good signal', 'Segnale buono'), t('Excellent signal', 'Segnale ottimo')];

function Bars({ rssi }: { rssi: number }) {
  const n = rssi >= -50 ? 4 : rssi >= -60 ? 3 : rssi >= -70 ? 2 : 1;
  return (
    <span class="out-bars" role="img" aria-label={SIGNAL[n - 1]}>
      {[5, 9, 13, 18].map((h, i) => <span key={h} class={i < n ? 'on' : ''} style={`height:${h}px`} />)}
    </span>
  );
}

const ServerIcon = () => (
  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="6" rx="1.5" /><rect x="3" y="12" width="18" height="6" rx="1.5" /><path d="M7 6h.01M7 15h.01M12 18v3M8 21h8" />
  </svg>
);

const ArrowIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 12h14" /><polyline points="13 6 19 12 13 18" />
  </svg>
);
