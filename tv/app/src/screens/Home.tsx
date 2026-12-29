// Home: lighting on/off, brightness, mode and the style (response preset), with the status of
// capture and the outputs in the header. When something is wrong a problem banner with the
// fix (if there is one) comes first. The live preview and the test pattern are on Diagnostics.

import { useEffect, useState } from 'preact/hooks';
import { t } from '@ambilight/ui/lang';
import {
  Button, Card, CircleIcon, ColorSwatches, Kbd, KeyHint, Option, ProblemBanner, SWATCHES, ScreenIcon,
  SliderBar, StatusPill, Switch,
} from '@ambilight/ui';
import { Footer } from '../components/Footer';
import { type Controller, type ControllerActions, unreachable } from '../controllers';
import { LedMode, type ServiceStatus, limits, presetOf, responsePresets } from '@ambilight/protocol';
import type { Backend, ServiceLink } from '../data';
import { EDGE_LEFT, type FocusGrid, type Key, step } from '../focus';
import {
  type Problem, type Row, captureRow, controllerRow, controllerTitle, hyperHdrRow, live,
} from '../status';

/** The screen handles a key: true = consumed, 'rail' = move the focus to the rail. */
export type KeyHandler = (key: Key) => boolean | 'rail';

interface Props {
  backend: Backend;
  link: ServiceLink;
  prev: ServiceStatus | null;
  controllers: Controller[];
  actions: ControllerActions;
  problems: Problem[];
  model: string | null;
  /** The focus is on the screen (not on the rail). */
  active: boolean;
  bindKeys: (h: KeyHandler) => void;
  onControllers: () => void;
}

/** Name and description of the response presets, by id. */
const STYLE_TEXT: Record<string, [string, string]> = {
  movies: [t('Movies', 'Film'), t('Calm and slow', 'Calmo e lento')],
  everyday: [t('Everyday', 'Quotidiano'), t('Balanced', 'Equilibrato')],
  music: [t('Music', 'Musica'), t('Lively, more color', 'Vivace, più colore')],
  games: [t('Games', 'Giochi'), t('Fast', 'Reattivo')],
};

const BRIGHTNESS_MAX = limits.brightness.max;
const pctOf = (b: number) => Math.round((b * 100) / BRIGHTNESS_MAX);
const byteOf = (pct: number) => Math.round((pct * BRIGHTNESS_MAX) / 100);

/** One focus row of style tiles; cols line up with the tiles above (lighting, brightness, mode). */
const styleRow = (): FocusGrid[number] => responsePresets.map((_, i) => ({
  id: `style-${i}`,
  col: [0, 1, 2, 2.05][i] ?? 2,
  nav: i === 0 ? { up: 'lighting' } : i === 1 ? { up: 'brightness' } : {},
}));

export function Home(p: Props) {
  const { link, controllers, actions, problems } = p;
  const status = link.kind === 'up' ? link.status : null;
  const problem = problems[0] as Problem | undefined;

  // The controllers the controls apply to: listed by the service and answering.
  const usable = controllers.filter((c) => c.present && c.config && !unreachable(c));
  const canControl = usable.length > 0;
  // Shown values: the answering controllers'; while none answers, the last ones read.
  const cfgs = (canControl ? usable : controllers.filter((c) => c.config)).map((c) => c.config!);
  const lead = cfgs[0];
  const on = cfgs.some((c) => c.power);
  const mixed = (f: (c: (typeof cfgs)[number]) => unknown) => cfgs.some((c) => f(c) !== f(lead));
  const following = lead?.led_mode === LedMode.dynamic;

  // Style: firmware older than the presets has no smoothing_ms and can't take one.
  const stylesWork = cfgs.length > 0 && cfgs.every((c) => typeof c.smoothing_ms === 'number');
  const styleOf = cfgs.map(presetOf);
  const style = stylesWork && styleOf.every((s) => s === styleOf[0]) ? styleOf[0] : null;

  const [focus, setFocus] = useState<string>(problem?.action ? 'banner-primary' : 'lighting');
  const [adjusting, setAdjusting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); // label of a running banner action

  // ---------------------------------------------------------------- focus grid
  const compact = !!problem;
  const grid: FocusGrid = [];
  if (problem?.action) grid.push([{ id: 'banner-primary', col: 2, nav: problem.controller ? {} : { down: 'lighting' } }]);
  if (problem?.controller) grid.push([{ id: 'banner-secondary', col: 2, nav: { down: 'lighting' } }]);
  if (compact) {
    grid.push([
      { id: 'lighting', col: 0, nav: { down: 'style-0' } },
      { id: 'brightness', col: 1, nav: { down: 'style-1' } },
      { id: 'mode', col: 2 },
    ]);
  } else {
    grid.push([
      { id: 'lighting', col: 0, nav: { down: 'style-0' } },
      { id: 'brightness', col: 1, nav: { down: 'style-1' } },
      { id: 'mode-follow', col: 2 },
    ]);
    grid.push([{ id: 'mode-static', col: 2, nav: { left: 'brightness' } }]);
  }
  grid.push(SWATCHES.map((_, i) => ({ id: `swatch-${i}`, col: 2 + i / 100, nav: i === 0 ? { left: 'brightness' } : {} })));
  grid.push(styleRow());
  const ids = grid.flat().map((it) => it.id);
  const current = ids.includes(focus) ? focus : problem?.action ? 'banner-primary' : 'lighting';
  useEffect(() => { if (current !== focus) setFocus(current); }, [current]);
  useEffect(() => { if (current !== 'brightness') setAdjusting(false); }, [current]);
  // A new problem with a fix takes the focus (not while the user adjusts the brightness).
  const fixable = problem?.action ? problem.title : null;
  useEffect(() => { if (fixable && !adjusting) setFocus('banner-primary'); }, [fixable]);

  // ---------------------------------------------------------------- actions
  const toggleLighting = () => {
    if (!canControl) return;
    // Only the strips go dark (their `power` flag). Capture keeps running: other outputs
    // (HyperHDR) still need it, and a strip switched back on elsewhere (its web app) must
    // get frames right away.
    actions.setPower(!on);
  };
  const setMode = (mode: LedMode) => { if (canControl) actions.setMode(mode); };
  const nudgeBrightness = (d: number) => {
    if (!canControl) return;
    const pct = Math.max(0, Math.min(100, Math.round(pctOf(lead.brightness) / 5) * 5 + d));
    actions.setBrightness(byteOf(pct));
  };
  const runBanner = async () => {
    if (!problem?.action || busy) return;
    if (problem.action === 'start') {
      setBusy(t('Starting…', 'Avvio…'));
      try { await p.backend.service.start(); } catch (e) { console.warn('Start failed', e); }
      setTimeout(() => setBusy(null), 3000);
    } else {
      setBusy(t('Searching…', 'Cerco…'));
      const r = await p.backend.service.command('rediscover');
      if (!r.ok) console.warn('rediscover:', r.error);
      setTimeout(() => setBusy(null), 3000);
    }
  };

  const ok = (id: string) => {
    if (id === 'lighting') toggleLighting();
    else if (id === 'brightness') setAdjusting((a) => !a);
    else if (id === 'mode') setMode(following ? LedMode.plain : LedMode.dynamic);
    else if (id === 'mode-follow') setMode(LedMode.dynamic);
    else if (id === 'mode-static') setMode(LedMode.plain);
    else if (id.startsWith('swatch-')) {
      if (!canControl) return;
      actions.setColor(SWATCHES[+id.slice(7)].color);
      if (lead?.led_mode !== LedMode.plain) setMode(LedMode.plain);
    } else if (id.startsWith('style-')) {
      // A style is about following the picture: picking one also switches to it.
      if (!canControl || !stylesWork) return;
      actions.setResponse(responsePresets[+id.slice(6)].values);
      if (!following) setMode(LedMode.dynamic);
    } else if (id === 'banner-primary') runBanner();
    else if (id === 'banner-secondary') p.onControllers();
  };

  p.bindKeys((key) => {
    if (adjusting) {
      if (key === 'left' || key === 'right') { nudgeBrightness(key === 'left' ? -5 : 5); return true; }
      if (key === 'ok' || key === 'back') { setAdjusting(false); return true; }
      setAdjusting(false);
    }
    if (key === 'ok') { ok(current); return true; }
    if (key === 'back') return false;
    const next = step(grid, current, key);
    if (next === EDGE_LEFT) return 'rail';
    if (next) setFocus(next);
    return true;
  });

  const f = (id: string) => p.active && current === id;

  // ---------------------------------------------------------------- view
  const rows: Row[] = [captureRow(link, true)];
  // While the service lists hosts: those. When it lists none: the ones it lost in this session.
  const esp = status?.esp32;
  const listed = !esp?.enabled ? [] : controllers.filter((c) => c.present === esp.hosts.length > 0);
  listed.forEach((c, i) => rows.push(controllerRow(c, controllerTitle(i, listed.length), status, p.prev)));
  if (!esp) rows.push({ title: t('LED controller', 'Controller LED'), detail: '—', value: '—', tone: 'off' });
  else if (!esp.enabled) rows.push({ title: t('LED controllers', 'Controller LED'), detail: t('Turned off', 'Disattivati'), value: t('Off', 'Disattivati'), tone: 'off' });
  else if (!listed.length) rows.push({ title: t('LED controller', 'Controller LED'), detail: t('Searching the network', 'Ricerca in rete'), value: t('Not found', 'Non trovato'), tone: 'warn' });
  rows.push(hyperHdrRow(link));

  const capture = status?.capture;
  const capturing = !!capture && live(capture);
  const pct = lead ? pctOf(lead.brightness) : null;

  const lightingText = !cfgs.length ? t('No controller found', 'Nessun controller trovato')
    : !canControl ? t('Waiting for the strip', 'In attesa della striscia')
      : !on ? t('The strip is dark', 'La striscia è spenta')
        : lead.led_mode === LedMode.plain ? t('Showing a static color', 'Mostra un colore fisso')
          : capture && !capturing ? t('No picture to follow', 'Nessuna immagine da seguire') : t('Following the picture', 'Segue l’immagine');
  const modeText = !lead ? '—' : mixed((c) => c.led_mode) ? t('Mixed', 'Diverse') : following ? t('Follow the picture', 'Segui l’immagine') : t('Static color', 'Colore fisso');
  const styleNote = !cfgs.length ? '—'
    : !stylesWork ? t('Update the controller firmware to pick a style', 'Per scegliere uno stile aggiorna il firmware del controller')
      : style == null ? t('Controllers differ · OK sets all', 'Controller diversi · OK li allinea')
        : style === 'custom' ? t('Custom: set on Picture', 'Personalizzato: impostato in Immagine')
          : !following ? t('Picking one switches to Follow the picture', 'Scegliendone uno passi a Segui l’immagine')
            : t('How the strip follows the picture', 'Come la striscia segue l’immagine');
  const swatches = (
    <ColorSwatches selected={lead?.led_mode === LedMode.plain ? lead.color : null}
      focusedIndex={SWATCHES.findIndex((_, i) => f(`swatch-${i}`))} small={compact} />
  );

  return (
    <main class="main">
      <header class="header">
        <div class="header-titles">
          <h1>Home</h1>
          <p class="subtitle">{p.model ? `Samsung ${p.model}` : t('Samsung TV', 'TV Samsung')}{capture?.hw ? ` · ${capture.hw.fullW}×${capture.hw.fullH}` : ''}</p>
        </div>
        <div class="home-status" aria-label={t('Status', 'Stato')}>
          {rows.map((r) => <StatusPill key={r.title} tone={r.tone}>{r.title}<span class="home-status-value">{r.value}</span></StatusPill>)}
        </div>
      </header>

      {problem && (
        <ProblemBanner tone={problem.tone} title={problem.title} text={problem.text} detail={problem.detail} hints={problem.hints}
          actions={(problem.action || problem.controller) && (
            <>
              {/* Real buttons, never focused natively: the focus manager drives `focused`. */}
              {problem.action && (
                <Button variant="primary" tabIndex={-1} focused={f('banner-primary')}>
                  {busy ?? (problem.action === 'start' ? t('Start', 'Avvia') : t('Search now', 'Cerca ora'))}
                </Button>
              )}
              {problem.controller && <Button tabIndex={-1} focused={f('banner-secondary')}>{t('Controller details', 'Dettagli controller')}</Button>}
            </>
          )} />
      )}

      {compact ? (
        <section class="tiles tiles-compact" aria-label={t('Main controls', 'Comandi principali')}>
          <Card class="tile-row" focused={f('lighting')}>
            <Switch on={on} />
            <span class="stack"><span class="ui-value">{cfgs.length ? (on ? t('On', 'Accesa') : t('Off', 'Spenta')) : '—'}</span><span class="ui-muted">{lightingText}</span></span>
          </Card>
          <Card class="tile-center" focused={f('brightness')} adjusting={adjusting}>
            <div class="spread"><span class="ui-label">{t('Brightness', 'Luminosità')}</span><span class="ui-value ui-num">{pct == null ? '—' : `${pct}%`}</span></div>
            <SliderBar value={(pct ?? 0) / 100} muted={!adjusting} />
          </Card>
          <Card class="tile-center" focused={f('mode')}>
            <div class="spread"><span class="ui-label">{t('Mode', 'Modalità')}</span><span class="ui-muted">{t('OK switches', 'OK cambia')}</span></div>
            <span class="ui-value-s">{modeText}</span>
            {swatches}
          </Card>
        </section>
      ) : (
        <section class="tiles" aria-label={t('Main controls', 'Comandi principali')}>
          <Card class="tile-big" focused={f('lighting')}>
            <div class="spread"><span class="ui-label">{t('Lighting', 'Illuminazione')}</span><Switch on={on} accent /></div>
            <span class="ui-value-xl">{cfgs.length ? (on ? t('On', 'Accesa') : t('Off', 'Spenta')) : '—'}</span>
            <span class="ui-desc">{lightingText}</span>
            <span class="tile-hint"><Kbd>OK</Kbd>{on ? t('Turn off', 'Spegni') : t('Turn on', 'Accendi')}</span>
          </Card>
          <Card class="tile-big" focused={f('brightness')} adjusting={adjusting}>
            <span class="ui-label">{t('Brightness', 'Luminosità')}</span>
            <span class="ui-value-xl ui-num">{pct == null ? '—' : pct}<span class="ui-unit">%</span></span>
            <SliderBar value={(pct ?? 0) / 100} knob />
            {mixed((c) => c.brightness) && <span class="ui-muted">{t('Controllers differ · ◀▶ sets all', 'Controller diversi · ◀▶ li allinea')}</span>}
            <span class="tile-hint">{adjusting ? <><Kbd>◀▶</Kbd>{t('5% steps · OK done', 'Passi del 5% · OK fine')}</> : <><Kbd>OK</Kbd>{t('Adjust in 5% steps', 'Regola a passi del 5%')}</>}</span>
          </Card>
          <Card class="tile-big tile-mode">
            <span class="ui-label">{t('Mode', 'Modalità')}</span>
            <div class="modes" role="radiogroup" aria-label={t('Lighting mode', 'Modalità di illuminazione')}>
              <div role="radio" aria-checked={following}>
                <Option checked={following} focused={f('mode-follow')} icon={<ScreenIcon size={26} />}>{t('Follow the picture', 'Segui l’immagine')}</Option>
              </div>
              <div role="radio" aria-checked={lead?.led_mode === LedMode.plain}>
                <Option checked={lead?.led_mode === LedMode.plain} focused={f('mode-static')} icon={<CircleIcon size={26} />}>{t('Static color', 'Colore fisso')}</Option>
              </div>
            </div>
            {swatches}
          </Card>
        </section>
      )}

      <Card class={`style-card${compact ? ' compact' : ''}${following && stylesWork ? '' : ' idle'}`} label={t('Style', 'Stile')}>
        <div class="spread"><span class="ui-label">{t('Style', 'Stile')}</span><span class="ui-muted">{styleNote}</span></div>
        <div class="styles" role="radiogroup" aria-label={t('Style', 'Stile')}>
          {responsePresets.map((s, i) => (
            <div key={s.id} role="radio" aria-checked={style === s.id}
              class={`ui-option style${style === s.id ? ' checked' : ''}${f(`style-${i}`) ? ' focused' : ''}`}>
              <span class="style-name">{STYLE_TEXT[s.id]?.[0] ?? s.label}</span>
              {!compact && <span class="style-desc">{STYLE_TEXT[s.id]?.[1] ?? s.description}</span>}
            </div>
          ))}
        </div>
      </Card>

      <Footer>
        {problem?.action ? (
          <>
            <KeyHint k="OK">{problem.action === 'start' ? t('Start the service', 'Avvia il servizio') : t('Search now', 'Cerca ora')}</KeyHint>
            <KeyHint k="▼">{t('Lighting controls', 'Comandi luci')}</KeyHint>
            <KeyHint k="↩">{t('Back to TV', 'Torna alla TV')}</KeyHint>
            <span class="footer-note">{t('The banner leaves by itself once the problem is gone', 'L’avviso sparisce quando il problema è risolto')}</span>
          </>
        ) : (
          <>
            <KeyHint k="OK">{t('Lighting on / off', 'Accendi / spegni le luci')}</KeyHint>
            <KeyHint k="▶">{t('Brightness, mode', 'Luminosità, modalità')}</KeyHint>
            <KeyHint k="▼">{t('Style', 'Stile')}</KeyHint>
            <KeyHint k="◀">Menu</KeyHint>
            <KeyHint k="↩">{t('Back to TV', 'Torna alla TV')}</KeyHint>
          </>
        )}
      </Footer>
    </main>
  );
}
