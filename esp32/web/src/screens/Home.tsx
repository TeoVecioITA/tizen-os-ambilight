// Home: what people change most — lighting on/off, brightness, mode and static color — then a
// compact live status. A problem banner comes first when something is wrong.

import { type Esp32Metrics, LedMode, limits } from '@ambilight/protocol'
import {
  Button, Card, CircleIcon, ColorSwatches, Option, ProblemBanner, SWATCHES, ScreenIcon, SliderBar, StatusLine, StatusList, Switch, type Tone,
} from '@ambilight/ui'
import { t } from '@ambilight/ui/lang'
import { RangeInput } from '../components/controls'
import type { Ctl } from '../ctl'
import { tvState } from '../connection'
import { ago, byteOf, duration, kb, pctOf, signal, watts } from '../format'
import { type Problem, receiving } from '../problems'

export function Home({ ctl }: { ctl: Ctl }) {
  const { cfg, metrics: m, offline } = ctl
  const problem = ctl.problems[0] as Problem | undefined
  const ready = !!cfg && !offline
  const on = !!cfg?.power
  const follow = cfg?.led_mode === LedMode.dynamic
  const live = ctl.link === 'online' && receiving(m)
  const pct = cfg ? pctOf(cfg.brightness) : 0

  const lightingText = !cfg ? t('Waiting for the controller', 'In attesa del controller')
    : offline ? t('Last known state: the controller does not answer', 'Ultimo stato noto: il controller non risponde')
    : !on ? t('The strip is dark', 'La striscia è spenta')
      : !follow ? t('Showing a static color', 'Colore fisso')
        : live ? t('Following the picture', 'Segue l’immagine') : t('Waiting for the picture', 'In attesa dell’immagine')

  const custom = !!cfg && !SWATCHES.some((s) => s.color === cfg.color.toLowerCase())

  return (
    <>
      {problem && (
        <ProblemBanner tone={problem.tone} title={problem.title} text={problem.text} hints={problem.hints}
          actions={
            problem.action === 'retry' ? <Button variant="primary" block onClick={() => location.reload()}>{t('Try again', 'Riprova')}</Button>
              : problem.action === 'static' ? <Button block onClick={() => cfg && ctl.setColor(cfg.color)}>{t('Use a static color', 'Usa un colore fisso')}</Button>
                : problem.action === 'power' ? <Button block onClick={() => ctl.go('picture')}>{t('Power settings', 'Impostazioni di potenza')}</Button>
                  : undefined
          } />
      )}

      <Card class="lighting">
        <button type="button" role="switch" aria-checked={on} class="lighting-btn" disabled={!ready} onClick={() => ctl.setPower(!on)}>
          <span class="lighting-text">
            <span class="ui-label">{t('Lighting', 'Illuminazione')}</span>
            <span class="ui-value-xl">{cfg ? (on ? t('On', 'Accesa') : t('Off', 'Spenta')) : '—'}</span>
            <span class="ui-desc">{lightingText}</span>
          </span>
          <Switch on={on} accent />
        </button>
      </Card>

      <Card class="brightness">
        <div class="row-head">
          <label class="ui-label" for="brightness">{t('Brightness', 'Luminosità')}</label>
          <span class="ui-value-xl ui-num" aria-hidden="true">{cfg ? <>{pct}<span class="ui-unit">%</span></> : '—'}</span>
        </div>
        <RangeInput id="brightness" min={0} max={100} value={pct} valueText={`${pct}%`} disabled={!ready}
          onInput={(v) => ctl.saveLeds({ brightness: Math.max(limits.brightness.min, Math.min(limits.brightness.max, byteOf(v))) })} />
      </Card>

      <Card title={t('Mode', 'Modalità')}>
        <div class="options" role="radiogroup" aria-label={t('Lighting mode', 'Modalità di illuminazione')}>
          <label class="option">
            <input class="ui-sr" type="radio" name="mode" checked={follow} disabled={!ready} onChange={() => ctl.setMode(LedMode.dynamic)} />
            <Option checked={follow} icon={<ScreenIcon />}>{t('Follow the picture', 'Segui l’immagine')}</Option>
          </label>
          <label class="option">
            <input class="ui-sr" type="radio" name="mode" checked={!!cfg && !follow} disabled={!ready} onChange={() => ctl.setMode(LedMode.plain)} />
            <Option checked={!!cfg && !follow} icon={<CircleIcon />}>{t('Static color', 'Colore fisso')}</Option>
          </label>
        </div>
        <ColorSwatches selected={cfg && !follow ? cfg.color : null} onSelect={(c) => ctl.setColor(c)} disabled={!ready}>
          <label class={`ui-swatch custom${cfg && !follow && custom ? ' selected' : ''}`} title={t('Custom color', 'Colore personalizzato')}>
            <input type="color" class="color-input" aria-label={t('Custom color', 'Colore personalizzato')} value={cfg?.color ?? '#ffffff'} disabled={!ready}
              onInput={(e) => ctl.setColor(e.currentTarget.value.toLowerCase(), 300)} />
            <span class="ui-swatch-dot" style={custom ? `background:${cfg!.color}` : undefined} />
          </label>
        </ColorSwatches>
        <p class="ui-muted">{!cfg ? '' : follow ? t('A color stays on the strip without the TV.', 'Un colore fisso resta acceso anche senza TV.')
          : t(`Static color ${cfg.color}${custom ? ' (custom)' : ''}.`, `Colore fisso ${cfg.color}${custom ? ' (personalizzato)' : ''}.`)}</p>
      </Card>

      <StatusCard ctl={ctl} />
    </>
  )
}

/** The dashboard: one line per thing that can fail on its own. Nothing is green without a fresh answer. */
function StatusCard({ ctl }: { ctl: Ctl }) {
  const { cfg, metrics: m, status, link } = ctl
  const fresh = link === 'online'
  const on = !!cfg?.power
  const follow = cfg?.led_mode === LedMode.dynamic
  const live = fresh && receiving(m)
  const server = {
    connecting: { tone: 'off', value: t('Connecting…', 'Connessione…') },
    online: { tone: 'ok', value: t('Reachable', 'Raggiungibile') },
    reconnecting: { tone: 'warn', value: t('Reconnecting…', 'Riconnessione…') },
    unreachable: { tone: 'bad', value: t('Not answering', 'Non raggiungibile') },
  } as const
  const tv = fresh && m ? tvState(m) : null
  const health = fresh && m ? healthOf(m) : null
  const unknown = t('Unknown state', 'Stato sconosciuto')

  return (
    <Card title={t('Status', 'Stato')}>
      <StatusList>
        <StatusLine tone={server[link].tone} title={t('Web server', 'Server web')} detail={status?.version ? `Firmware v${status.version}` : 'ESP32'} value={server[link].value} />
        <StatusLine tone={!fresh || !status ? 'off' : status.mode === 'AP' ? 'warn' : signal(status.rssi).tone} title="Wi-Fi"
          detail={!fresh || !status ? unknown : status.mode === 'AP' ? t('Setup hotspot ambilight-setup', 'Hotspot di configurazione ambilight-setup') : `${status.ssid} · ${status.ip}`}
          value={!fresh || !status ? '—' : status.mode === 'AP' ? t('Not set up', 'Da configurare') : signal(status.rssi).text} />
        <StatusLine tone={tv === 'seen' ? 'ok' : tv === 'missing' && on && follow ? 'warn' : 'off'} title="TV"
          detail={tv === null ? unknown : tv === 'seen' ? t('Heard from recently', 'Si è fatta sentire di recente') : tv === 'missing' ? t('No search or frame in the last 95 s', 'Nessuna ricerca né fotogramma negli ultimi 95 s') : t('This firmware does not record it', 'Questo firmware non lo registra')}
          value={tv === null ? '—' : tv === 'seen' ? t('Detected', 'Rilevata') : tv === 'missing' ? t('Not detected', 'Non rilevata') : t('Unknown', 'Sconosciuto')} />
        <StatusLine tone={live ? 'ok' : fresh && m && on && follow ? 'warn' : 'off'} title={t('Frames from the TV', 'Fotogrammi dalla TV')}
          detail={!fresh || !m ? unknown : m.last_frame_ms < 0 ? t('None since the controller started', 'Nessuno da quando il controller è acceso') : t(`${m.frames_rx.toLocaleString('en')} frames · last ${ago(m.last_frame_ms)}`, `${m.frames_rx.toLocaleString('it-IT')} ricevuti · ultimo ${ago(m.last_frame_ms)}`)}
          value={!fresh || !m ? '—' : live ? t('Live', 'In arrivo') : on && follow ? t('Missing', 'Assenti') : t('Not needed', 'Non servono')} />
        {fresh && m && cfg && <PowerLine ctl={ctl} />}
        <StatusLine tone={health?.tone ?? 'off'} title={t('Health', 'Salute')} detail={health?.detail ?? unknown} value={health?.value ?? '—'} />
      </StatusList>
    </Card>
  )
}

/** From what the firmware reports: why it last started, and the memory left. */
function healthOf(m: Esp32Metrics): { tone: Tone; value: string; detail: string } {
  const up = t(`Running for ${duration(m.uptime_s)}`, `Acceso da ${duration(m.uptime_s)}`)
  if (m.reset_reason === 'brownout') return { tone: 'warn', value: t('Check', 'Controlla'), detail: t(`${up} · last restart after a brownout`, `${up} · ultimo riavvio per calo di tensione`) }
  if (m.reset_reason === 'panic' || m.reset_reason?.endsWith('wdt')) return { tone: 'warn', value: t('Check', 'Controlla'), detail: t(`${up} · last restart after an error`, `${up} · ultimo riavvio dopo un errore`) }
  if (m.heap_min < 30 * 1024) return { tone: 'warn', value: t('Low memory', 'Poca memoria'), detail: t(`${up} · lowest free ${kb(m.heap_min)}`, `${up} · minimo libero ${kb(m.heap_min)}`) }
  return { tone: 'ok', value: t('Good', 'Buona'), detail: t(`${up} · free memory ${kb(m.heap_free)}`, `${up} · memoria libera ${kb(m.heap_free)}`) }
}

function PowerLine({ ctl }: { ctl: Ctl }) {
  const m = ctl.metrics!, cfg = ctl.cfg!
  const limit = cfg.power_limit_w
  return (
    <div class="power-line">
      {/* The strip gives no feedback: this is what the controller sends to it. */}
      <StatusLine tone={!cfg.power || m.power_w <= 0 ? 'off' : m.power_limited ? 'warn' : 'ok'} title={t('Strip power', 'Uscita LED (stimata)')}
        detail={limit ? t(`Estimated · limit ${limit} W${m.power_limited ? ', dimming' : ''}`, `Potenza calcolata · limite ${limit} W${m.power_limited ? ', luminosità ridotta' : ''}`)
          : t('Estimated · no limit set', 'Potenza calcolata · nessun limite')}
        value={watts(m.power_w)} />
      {limit > 0 && <SliderBar value={m.power_w / limit} color={m.power_limited ? 'var(--ui-warn)' : 'var(--ui-ok)'} />}
    </div>
  )
}
