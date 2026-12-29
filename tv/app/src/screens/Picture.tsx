// Picture: how the strip turns screen colors into light. Brightness, gamma, saturation and white
// balance, the power limit, presets, a before / after strip from the current frame and a reset.
// ▲▼ move between rows, ◀▶ change the focused value at once; the change is sent to every
// controller 300 ms after the last key. Several controllers: the first answering one's values,
// "Mixed" where they differ.

import { useEffect, useRef, useState } from 'preact/hooks';
import '@ambilight/ui/tokens.css';
import { t } from '@ambilight/ui/lang';
import { Button, Card, CheckIcon, KeyHint, SliderBar, cssRgb, parseEdgeColors, type Rgb } from '@ambilight/ui';
import { type CaptureStatus, type Esp32Config, limits } from '@ambilight/protocol';
import { Footer } from '../components/Footer';
import { num } from '../i18n';
import { type Controller, unreachable } from '../controllers';
import { EDGE_LEFT, type FocusGrid, step } from '../focus';
import { live } from '../status';
import type { ScreenProps } from './types';
import './picture.css';

type Field = 'brightness' | 'gamma' | 'saturation' | 'wb_r' | 'wb_g' | 'wb_b' | 'power_limit_w' | 'pixel_watts';
type Values = Pick<Esp32Config, Field>;
type Correction = Pick<Esp32Config, 'gamma' | 'saturation' | 'wb_r' | 'wb_g' | 'wb_b'>;

const FIELDS: Field[] = ['brightness', 'gamma', 'saturation', 'wb_r', 'wb_g', 'wb_b', 'power_limit_w', 'pixel_watts'];
const CORRECTION: (keyof Correction)[] = ['gamma', 'saturation', 'wb_r', 'wb_g', 'wb_b'];

/** One ◀▶ press, in the field's unit (brightness: percent). */
const STEP: Record<Field, number> = {
  brightness: 5, gamma: 0.1, saturation: 0.1, wb_r: 5, wb_g: 5, wb_b: 5, power_limit_w: 5, pixel_watts: 0.01,
};
const DECIMALS: Record<Field, number> = {
  brightness: 0, gamma: 1, saturation: 1, wb_r: 0, wb_g: 0, wb_b: 0, power_limit_w: 0, pixel_watts: 2,
};
/** Long ranges move ten steps at a time while the key repeats. */
const FAST = new Set<Field>(['power_limit_w', 'pixel_watts']);
const FAST_AFTER = 6;
const REPEAT_MS = 300;

const SEND_DEBOUNCE_MS = 300;
const RESET_CONFIRM_MS = 3000;
const PRESET_KEY = 'ambilight.picture.preset';

const NAMES: Record<Field, string> = {
  brightness: t('brightness', 'la luminosità'), gamma: t('gamma', 'la gamma'), saturation: t('saturation', 'la saturazione'), wb_r: t('red', 'il rosso'), wb_g: t('green', 'il verde'), wb_b: t('blue', 'il blu'),
  power_limit_w: t('the power limit', 'il limite di potenza'), pixel_watts: t('LED power', 'i watt per LED'),
};

const DEFAULTS: Correction = {
  gamma: limits.gamma.default, saturation: limits.saturation.default,
  wb_r: limits.wb_r.default, wb_g: limits.wb_g.default, wb_b: limits.wb_b.default,
};

interface Preset { id: string; name: string; desc: string; values: Correction }

const PRESETS: Preset[] = [
  { id: 'preset-natural', name: t('Natural', 'Naturale'), desc: t('Gamma 2.2 · saturation 1.0×', 'Gamma 2,2 · saturazione 1,0×'), values: DEFAULTS },
  { id: 'preset-cinema', name: 'Cinema', desc: t('Warm white · saturation 1.2×', 'Toni caldi · saturazione 1,2×'), values: { gamma: 2.4, saturation: 1.2, wb_r: 255, wb_g: 236, wb_b: 214 } },
  { id: 'preset-vivid', name: t('Vivid', 'Vivace'), desc: t('Games and animation · 1.6×', 'Giochi e animazione · 1,6×'), values: { gamma: 2.2, saturation: 1.6, wb_r: 255, wb_g: 255, wb_b: 255 } },
];

const clamp = (f: Field, v: number) => Math.min(limits[f].max, Math.max(limits[f].min, v));
const round = (v: number, d: number) => Number(v.toFixed(d));
const pctOf = (b: number) => Math.round((b * 100) / limits.brightness.max);
const byteOf = (pct: number) => Math.round((pct * limits.brightness.max) / 100);
/** Position of a value on its slider, 0…1. */
const pos = (f: Field, v: number) => (v - limits[f].min) / (limits[f].max - limits[f].min);
const same = (a: Correction, b: Correction) =>
  Math.abs(a.gamma - b.gamma) < 0.05 && Math.abs(a.saturation - b.saturation) < 0.05
  && a.wb_r === b.wb_r && a.wb_g === b.wb_g && a.wb_b === b.wb_b;
const pick = (v: Values): Correction => ({ gamma: v.gamma, saturation: v.saturation, wb_r: v.wb_r, wb_g: v.wb_g, wb_b: v.wb_b });

/** Shown with one decimal where the value sits on the 0.1 grid, else two (set elsewhere). */
const dec = (v: number, d: number) => num(v, round(v, d) === round(v, 2) ? d : 2);

function nudge(f: Field, cur: number, dir: 1 | -1, fast: boolean): number {
  if (f === 'brightness') {
    const pct = Math.max(0, Math.min(100, Math.round(pctOf(cur) / 5) * 5 + dir * 5));
    return byteOf(pct);
  }
  const base = STEP[f];
  const n = Math.round(cur / base) + dir * (fast ? 10 : 1);
  return round(clamp(f, n * base), DECIMALS[f]);
}

// ---------------------------------------------------------------- saved preset (this TV only)

function readMine(): Correction | null {
  try {
    const raw = localStorage.getItem(PRESET_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out = {} as Correction;
    for (const k of CORRECTION) {
      const v = o[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) return null;
      out[k] = clamp(k, v);
    }
    return out;
  } catch {
    return null;
  }
}

function writeMine(v: Correction): boolean {
  try {
    localStorage.setItem(PRESET_KEY, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- before / after

/**
 * Roughly what the controller does to a frame before gamma: saturation scaled in HSV (hue and
 * value kept), then white balance. Gamma is left out: it shapes the LEDs' response, and the
 * screen already has its own.
 */
function correct(c: Rgb, v: Correction): Rgb {
  const max = Math.max(c[0], c[1], c[2]);
  const min = Math.min(c[0], c[1], c[2]);
  let out: Rgb = c;
  if (max > 0 && max > min && v.saturation !== 1) {
    const s = (max - min) / max;
    const f = Math.min(1, s * v.saturation) / s;
    out = [max - (max - c[0]) * f, max - (max - c[1]) * f, max - (max - c[2]) * f];
  }
  return [out[0] * v.wb_r / 255, out[1] * v.wb_g / 255, out[2] * v.wb_b / 255];
}

// ---------------------------------------------------------------- screen

export function Picture(p: ScreenProps) {
  const { controllers, link } = p;
  const usable = controllers.filter((c) => c.present && c.config && !unreachable(c));
  const reading = !usable.length && controllers.some((c) => c.present && !c.config && c.failures === 0);
  if (!usable.length) return <Empty {...p} reading={reading} />;
  return <Settings {...p} usable={usable} capture={link.kind === 'up' ? link.status.capture : null} />;
}

function Empty(p: ScreenProps & { reading: boolean }) {
  const down = p.link.kind !== 'up';
  const title = p.reading ? t('Reading the controller…', 'Lettura del controller…') : t('No LED controller', 'Nessun controller LED');
  const text = p.reading
    ? t('The settings come from the controller and show here in a moment.', 'Le impostazioni arrivano dal controller e compaiono qui tra un attimo.')
    : down
      ? t('The service is not running, so the launcher does not know of any controller. Picture settings live on the controller.', 'Il servizio non è in esecuzione, quindi l’app non conosce nessun controller. Le impostazioni dell’immagine stanno sul controller.')
      : t('Picture settings live on the controller. Outputs shows the controllers on the network and why one is missing.', 'Le impostazioni dell’immagine stanno sul controller. In Uscite vedi i controller in rete e perché ne manca uno.');
  p.bindKeys((key) => {
    if (key === 'ok') { p.open('outputs'); return true; }
    if (key === 'left') return 'rail';
    return key !== 'back';
  });
  return (
    <main class="main pic" data-density="tv">
      <Header saving={false} count={0} />
      <Card class="pic-empty" title={title}>
        <p class="pic-empty-text">{text}</p>
        <div><Button variant="primary" focused={p.active}>{t('Open Outputs', 'Apri Uscite')}</Button></div>
      </Card>
      <Footer>
        <KeyHint k="OK">{t('Open Outputs', 'Apri Uscite')}</KeyHint>
        <KeyHint k="◀">Menu</KeyHint>
        <KeyHint k="↩">Menu</KeyHint>
      </Footer>
    </main>
  );
}

function Header({ saving, count }: { saving: boolean; count: number }) {
  return (
    <header class="header">
      <div class="header-titles">
        <h1>{t('Picture', 'Immagine')}</h1>
        <p class="subtitle">{t('How the strip turns screen colors into light · changes show on the strip at once', 'Come la striscia trasforma i colori in luce · le modifiche si vedono subito')}</p>
      </div>
      {count > 0 && (
        <span class="pic-saved" role="status">
          {saving ? <span class="pic-saving-dot" /> : <span class="pic-check"><CheckIcon size={20} /></span>}
          {saving ? t('Saving…', 'Salvataggio…') : count === 1 ? t('Saved on the controller', 'Salvato sul controller') : t(`Saved on ${count} controllers`, `Salvato su ${count} controller`)}
        </span>
      )}
    </header>
  );
}

interface SettingsProps extends ScreenProps {
  usable: Controller[];
  capture: CaptureStatus | null;
}

function Settings(p: SettingsProps) {
  const { usable, capture } = p;
  const cfgs = usable.map((c) => c.config!);
  const lead = cfgs[0];

  // ---------------------------------------------------------------- local edits, sent debounced
  const [draft, setDraft] = useState<Partial<Values>>({});
  const pending = useRef<Partial<Values>>({});
  const timer = useRef(0);
  const actions = useRef(p.actions);
  actions.current = p.actions;
  const esp32 = p.backend.esp32;
  const alive = useRef(true);

  const flush = () => {
    clearTimeout(timer.current);
    timer.current = 0;
    const body = pending.current;
    pending.current = {};
    if (!Object.keys(body).length) return;
    actions.current.update(() => body, (h) => esp32(h).saveLeds(body));
    if (alive.current) setDraft({});
  };
  const change = (patch: Partial<Values>, now = false) => {
    pending.current = { ...pending.current, ...patch };
    setDraft(pending.current);
    clearTimeout(timer.current);
    if (now) flush();
    else timer.current = window.setTimeout(flush, SEND_DEBOUNCE_MS);
  };
  // Leaving the screen sends what is still waiting.
  useEffect(() => () => { alive.current = false; flush(); }, []);

  const v = {} as Values;
  for (const f of FIELDS) v[f] = draft[f] ?? lead[f];
  const mixed = (f: Field) => draft[f] == null && cfgs.some((c) => c[f] !== lead[f]);
  const saving = Object.keys(draft).length > 0;

  // ---------------------------------------------------------------- presets
  const [mine, setMine] = useState<Correction | null>(readMine);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimer = useRef(0);
  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const current = pick(v);
  const presets: Preset[] = mine
    ? [...PRESETS, { id: 'preset-mine', name: t('My preset', 'Il mio preset'), desc: t('Saved on this TV', 'Salvato su questa TV'), values: mine }]
    : PRESETS;
  const anyMixed = CORRECTION.some(mixed);

  // ---------------------------------------------------------------- focus grid
  const tiles = [...presets.map((it) => it.id), 'preset-save'];
  const leftOf = ['brightness', 'gamma', 'saturation'];
  const grid: FocusGrid = FIELDS.map((f) => [{ id: f, col: 0 }]);
  for (let i = 0; i < tiles.length; i += 2) {
    grid.push(tiles.slice(i, i + 2).map((id, j) => ({ id, col: 1 + j, nav: j === 0 ? { left: leftOf[i / 2] ?? 'wb_r' } : {} })));
  }
  grid.push([{ id: 'reset', col: 1, nav: { left: 'pixel_watts' } }, { id: 'static', col: 2 }]);

  const [focus, setFocus] = useState<string>('brightness');
  const ids = grid.flat().map((it) => it.id);
  const cur = ids.includes(focus) ? focus : 'brightness';
  useEffect(() => { if (cur !== 'reset') setConfirmReset(false); }, [cur]);
  /** OK on a value starts editing it (◀ ▶ change it); OK or Back again ends, ◀ ▶ move once more. */
  const [editing, setEditing] = useState(false);
  useEffect(() => { setEditing(false); }, [cur, p.active]);
  const isField = (id: string) => (FIELDS as string[]).includes(id);

  const repeat = useRef({ key: '', at: 0, n: 0 });
  const adjust = (f: Field, dir: 1 | -1) => {
    const now = Date.now();
    const r = repeat.current;
    const k = `${f}${dir}`;
    r.n = r.key === k && now - r.at < REPEAT_MS ? r.n + 1 : 0;
    r.key = k;
    r.at = now;
    const next = nudge(f, v[f], dir, FAST.has(f) && r.n >= FAST_AFTER);
    if (next !== v[f] || mixed(f)) change({ [f]: next });
  };

  const ok = (id: string) => {
    const preset = presets.find((it) => it.id === id);
    if (preset) change(preset.values, true);
    else if (id === 'preset-save') {
      const saved = writeMine(current);
      setMine(saved ? current : mine);
      setSaveNote(saved ? t('Saved on this TV as My preset', 'Salvato come Il mio preset') : t('This TV could not keep the preset', 'La TV non è riuscita a salvarlo'));
    } else if (id === 'reset') {
      if (!confirmReset) {
        setConfirmReset(true);
        clearTimeout(resetTimer.current);
        resetTimer.current = window.setTimeout(() => setConfirmReset(false), RESET_CONFIRM_MS);
      } else {
        clearTimeout(resetTimer.current);
        setConfirmReset(false);
        change({ ...DEFAULTS, brightness: limits.brightness.default }, true);
      }
    } else if (id === 'static') p.open('home');
  };

  p.bindKeys((key) => {
    if (editing) {
      if (key === 'left' || key === 'right') { adjust(cur as Field, key === 'left' ? -1 : 1); return true; }
      setEditing(false);
      if (key === 'ok' || key === 'back') return true;
      // ▲ ▼ end editing and move on
    }
    if (key === 'back') return false;
    if (key === 'ok') { if (isField(cur)) setEditing(true); else ok(cur); return true; }
    const next = step(grid, cur, key);
    if (next === EDGE_LEFT) return 'rail';
    if (next) { setFocus(next); setSaveNote(null); }
    return true;
  });

  const isF = (id: string) => p.active && cur === id;
  const isE = (id: string) => isF(id) && editing;

  // ---------------------------------------------------------------- view
  const lc = usable[0];
  const m = lc.metrics;
  const fullW = lead.num_leds * v.pixel_watts * v.brightness / limits.brightness.max;
  const used = m ? m.power_w : null;
  const share = used == null ? 0 : v.power_limit_w > 0 ? used / v.power_limit_w : fullW > 0 ? used / fullW : 0;
  const meterText = used == null ? t('Waiting for the controller', 'In attesa del controller')
    : v.power_limit_w > 0
      ? t(`${Math.round(share * 100)}% of the limit · ${m!.power_limited ? 'brightness reduced' : 'not reduced'}`, `${Math.round(share * 100)}% del limite · ${m!.power_limited ? 'luminosità ridotta' : 'non ridotta'}`)
      : t(`No limit · full white would draw ${fullW.toFixed(0)} W`, `Nessun limite · tutto bianco consumerebbe ${fullW.toFixed(0)} W`);

  const h = capture?.h ?? 0;
  const vv = capture?.v ?? 0;
  const raw = capture && live(capture) ? parseEdgeColors(capture.rgb, h, vv) : null;
  const corrected = raw?.map((c) => correct(c, current)) ?? null;

  const row = (f: Field, name: string, desc: string, value: string) => (
    <div class={`pic-row${isF(f) ? ' focused' : ''}${isE(f) ? ' editing' : ''}`}>
      <div class="pic-label"><span class="pic-name">{name}</span><Desc mixed={mixed(f)}>{desc}</Desc></div>
      <Track f={f} value={v[f]} focused={isF(f)} editing={isE(f)} />
      <span class="pic-val num">{value}</span>
    </div>
  );
  const wbFocused = isF('wb_r') || isF('wb_g') || isF('wb_b');
  const wbMixed = mixed('wb_r') || mixed('wb_g') || mixed('wb_b');

  const focusedField = (FIELDS as string[]).includes(cur) ? (cur as Field) : null;

  return (
    <main class="main pic" data-density="tv">
      <Header saving={saving} count={usable.length} />

      <div class="pic-grid">
        <div class="pic-col">
          <Card class="pic-color" title={t('Color', 'Colore')} aside={usable.length > 1 ? <span class="pic-aside">{t('Values of', 'Valori di')} {lc.host}</span> : undefined}>
            {row('brightness', t('Brightness', 'Luminosità'), t('Overall strip level', 'Intensità della striscia'), `${pctOf(v.brightness)}%`)}
            {row('gamma', 'Gamma', t('Darker shadows, richer color', 'Ombre più scure e colori pieni'), dec(v.gamma, 1))}
            {row('saturation', t('Saturation', 'Saturazione'), t('1.0× = as on screen', '1,0× = come sullo schermo'), `${dec(v.saturation, 1)}×`)}
            <div class={`pic-row pic-wb${wbFocused ? ' focused' : ''}${wbFocused && editing ? ' editing' : ''}`}>
              <div class="pic-label"><span class="pic-name">{t('White balance', 'Bilanc. del bianco')}</span><Desc mixed={wbMixed}>{t("Match the wall's white to the screen", 'Il bianco sul muro come sullo schermo')}</Desc></div>
              <div class="pic-wb-lines">
                {(['wb_r', 'wb_g', 'wb_b'] as const).map((f) => (
                  <div key={f} class={`pic-wb-line pic-${f}`}>
                    <span class="pic-ch">{f.slice(3).toUpperCase()}</span>
                    <Track f={f} value={v[f]} focused={isF(f)} editing={isE(f)} />
                    <span class={`pic-wb-val num${isF(f) ? ' on' : ''}`}>{v[f]}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card class="pic-power" title={t('Power', 'Consumo')} aside={<span class="pic-aside">{t('Keeps the strip within your power supply', 'Tiene la striscia nei limiti del tuo alimentatore')}</span>}>
            <div class="pic-tiles">
              <Tile label={t('Limit', 'Limite')} focused={isF('power_limit_w')} editing={isE('power_limit_w')} mixed={mixed('power_limit_w')}
                value={v.power_limit_w > 0 ? `${v.power_limit_w} W` : t('Off', 'Nessuno')} />
              <Tile label={t('One LED at full white', 'Un LED bianco pieno')} focused={isF('pixel_watts')} editing={isE('pixel_watts')} mixed={mixed('pixel_watts')}
                value={`${num(v.pixel_watts, 2)} W`} />
              <Tile label={usable.length > 1 ? t('Using now (first)', 'Consumo ora (primo)') : t('Using now', 'Consumo ora')} value={used == null ? '—' : `${num(used, 1)} W`} />
            </div>
            <div class="pic-meter">
              <SliderBar value={share} color={m?.power_limited ? 'var(--ui-warn)' : 'var(--ui-ok)'} />
              <span class={`pic-meter-text${m?.power_limited ? ' warn' : ''}`}>{meterText}</span>
            </div>
          </Card>
        </div>

        <div class="pic-col">
          <Card class="pic-presets-card" title={t('Presets', 'Preset')} aside={anyMixed ? <span class="pic-aside warn">{t('Controllers differ', 'Controller diversi')}</span> : undefined}>
            <div class="pic-presets" role="radiogroup" aria-label="Preset">
              {presets.map((it) => {
                const checked = !anyMixed && same(it.values, current);
                return (
                  <div key={it.id} role="radio" aria-checked={checked} class={`pic-preset${checked ? ' checked' : ''}${isF(it.id) ? ' focused' : ''}`}>
                    <span class="pic-preset-name">{it.name}</span>
                    <span class="pic-preset-desc">{it.desc}</span>
                  </div>
                );
              })}
              <div class={`pic-preset pic-preset-save${isF('preset-save') ? ' focused' : ''}`}>
                <span class="pic-preset-name">{mine ? t('Replace My preset', 'Sostituisci il mio') : t('Save as preset', 'Salva come preset')}</span>
                <span class="pic-preset-desc">{saveNote ?? t('Keep the values on the left', 'Conserva i valori a sinistra')}</span>
              </div>
            </div>
          </Card>

          <Card class="pic-compare" title={t('Before and after', 'Prima e dopo')}>
            <div class="pic-strip-block">
              <span class="pic-strip-label">{t('From the screen', 'Dallo schermo')}</span>
              <Strip colors={raw} />
            </div>
            <div class="pic-strip-block">
              <span class="pic-strip-label">{t('On the strip, roughly: saturation and white balance, without gamma', 'Sulla striscia, circa: saturazione e bianco, senza gamma')}</span>
              <Strip colors={corrected} />
            </div>
            <p class="pic-note">
              {raw
                ? t('Live from the current frame, clockwise from the top-left corner.', 'Dal fotogramma attuale, in senso orario dall’angolo in alto a sinistra.')
                : t('No picture right now: the strips fill in while the TV captures a frame.', 'Nessuna immagine al momento: le barre si riempiono quando la TV cattura un fotogramma.')}
            </p>
            <div class="pic-buttons">
              <Button class="pic-btn" focused={isF('reset')}>{confirmReset ? t('OK again to reset', 'OK per confermare') : t('Reset to defaults', 'Valori predefiniti')}</Button>
              <Button class="pic-btn" focused={isF('static')}>{t('Static color…', 'Colore fisso…')}</Button>
            </div>
          </Card>
        </div>
      </div>

      <Footer>
        {focusedField ? (
          <>
            {editing ? (
              <>
                <KeyHint k="◀▶">{t('Adjust', 'Regola')} {NAMES[focusedField]}</KeyHint>
                <KeyHint k="OK">{t('Done', 'Fine')}</KeyHint>
              </>
            ) : (
              <>
                <KeyHint k="OK">{t('Adjust', 'Regola')} {NAMES[focusedField]}</KeyHint>
                <KeyHint k="◀▶▲▼">{t('Move', 'Spostati')}</KeyHint>
                <KeyHint k="↩">Menu</KeyHint>
              </>
            )}
            <span class="footer-note">{rangeNote(focusedField)}</span>
          </>
        ) : (
          <>
            <KeyHint k="OK">{cur === 'reset' ? t('Reset', 'Ripristina') : cur === 'static' ? t('Open Home', 'Apri Home') : cur === 'preset-save' ? t('Save', 'Salva') : t('Apply', 'Applica')}</KeyHint>
            <KeyHint k="◀▶▲▼">{t('Move', 'Spostati')}</KeyHint>
            <KeyHint k="↩">Menu</KeyHint>
            <span class="footer-note">
              {cur === 'reset' ? t('Brightness, gamma, saturation and white balance; the power settings stay', 'Ripristina luminosità, gamma, saturazione e bianco; il consumo resta')
                : cur === 'static' ? t('Static colors are on Home', 'I colori fissi sono in Home')
                  : t('Presets set gamma, saturation and white balance', 'I preset impostano gamma, saturazione e bianco')}
            </span>
          </>
        )}
      </Footer>
    </main>
  );
}

function rangeNote(f: Field): string {
  const L = limits[f];
  if (f === 'brightness') return t(`Default ${pctOf(L.default)}% · 5% steps`, `Predefinita ${pctOf(L.default)}% · passi del 5%`);
  if (f === 'power_limit_w') return t(`0 = no limit · range ${L.min}–${L.max} W · hold to move faster`, `0 = nessun limite · da ${L.min} a ${L.max} W · tieni premuto per accelerare`);
  const d = DECIMALS[f];
  const unit = f === 'pixel_watts' ? ' W' : '';
  return t(`Default ${num(L.default, d)}${unit} · range ${num(L.min, d)}–${num(L.max, d)}${unit}`, `Valore predefinito ${num(L.default, d)}${unit} · intervallo ${num(L.min, d)}–${num(L.max, d)}${unit}`);
}

function Desc({ mixed, children }: { mixed: boolean; children: string }) {
  return mixed
    ? <span class="pic-desc warn">{t('Mixed · ◀▶ sets all controllers', 'Valori diversi · ◀▶ li allinea')}</span>
    : <span class="pic-desc">{children}</span>;
}

function Track({ f, value, focused, editing }: { f: Field; value: number; focused: boolean; editing: boolean }) {
  const fill = f === 'wb_r' ? 'var(--ui-side-top)' : f === 'wb_g' ? '#30a46c' : f === 'wb_b' ? '#3e7fd9' : focused ? 'var(--ui-accent)' : undefined;
  const wb = f.startsWith('wb_');
  return (
    <div class="pic-track">
      <span class={`pic-arrow${editing ? ' on' : ''}`} aria-hidden="true">◀</span>
      <div class="pic-bar">
        <SliderBar value={pos(f, value)} knob={!wb || focused} muted={!editing && !wb} color={fill} />
        {editing && !wb && <span class="pic-default" style={`left:${(pos(f, limits[f].default) * 100).toFixed(2)}%`}>{t('default', 'predefinito')}</span>}
      </div>
      <span class={`pic-arrow${editing ? ' on' : ''}`} aria-hidden="true">▶</span>
    </div>
  );
}

function Tile({ label, value, focused, editing, mixed }: { label: string; value: string; focused?: boolean; editing?: boolean; mixed?: boolean }) {
  const adjustable = focused !== undefined;
  return (
    <div class={`pic-tile${focused ? ' focused' : ''}${editing ? ' editing' : ''}`}>
      <span class="pic-tile-label">{mixed ? <span class="warn">{label} · {t('Mixed', 'diversi')}</span> : label}</span>
      <span class="pic-tile-value num">
        {adjustable && <span class={`pic-arrow${editing ? ' on' : ''}`} aria-hidden="true">◀</span>}
        {value}
        {adjustable && <span class={`pic-arrow${editing ? ' on' : ''}`} aria-hidden="true">▶</span>}
      </span>
    </div>
  );
}

function Strip({ colors }: { colors: Rgb[] | null }) {
  return (
    <div class="pic-strip" aria-hidden="true">
      {colors?.map((c, i) => <span key={i} style={`background:${cssRgb(c)}`} />)}
    </div>
  );
}
