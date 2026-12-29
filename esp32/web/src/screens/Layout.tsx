// Strip layout: start corner, direction and LEDs per side. Every change lights the 10 s
// calibration preview on the strip (POST /preview/calibration, not saved); Save layout stores it
// (POST /save/calibration, which also sets num_leds to the sum of the sides).

import { useEffect, useRef, useState } from 'preact/hooks'
import { type CalibrationRequest, type StartCorner, constants, limits } from '@ambilight/protocol'
import { Button, CORNER_NAMES, Card, type Corner, SIDES, type Side, StatusPill, StripLayoutDiagram } from '@ambilight/ui'
import { errorText, esp } from '../api'
import { Stepper } from '../components/controls'
import type { Ctl } from '../ctl'

interface Draft {
  top: number
  right: number
  bottom: number
  left: number
  corner: StartCorner
  clockwise: boolean
}

const PREVIEW_DELAY_MS = 400
const SIDE_NAME: Record<Side, string> = { top: 'Alto', right: 'Destra', bottom: 'Basso', left: 'Sinistra' }

const body = (d: Draft): CalibrationRequest => ({
  led_top: d.top, led_right: d.right, led_bottom: d.bottom, led_left: d.left, start_corner: d.corner, clockwise: d.clockwise ? 1 : 0,
})

export function Layout({ ctl }: { ctl: Ctl }) {
  const { cfg } = ctl
  if (!cfg) return <Card><p class="ui-desc">{ctl.offline ? 'Controller non raggiungibile.' : 'Caricamento delle impostazioni…'}</p></Card>
  return <Editor ctl={ctl} />
}

function Editor({ ctl }: { ctl: Ctl }) {
  const cfg = ctl.cfg!
  const saved: Draft = {
    top: cfg.led_top, right: cfg.led_right, bottom: cfg.led_bottom, left: cfg.led_left, corner: cfg.start_corner, clockwise: cfg.clockwise,
  }
  const [d, setD] = useState<Draft>(saved)
  const [busy, setBusy] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const total = d.top + d.right + d.bottom + d.left
  const dirty = (Object.keys(saved) as (keyof Draft)[]).some((k) => saved[k] !== d[k])

  const preview = (next: Draft) => esp.previewCalibration(body(next)).catch((e) => ctl.notify(`Anteprima non riuscita: ${errorText(e)}`, 'bad'))
  const change = (p: Partial<Draft>) => {
    const next = { ...d, ...p }
    setD(next)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => preview(next), PREVIEW_DELAY_MS)
  }
  const save = async () => {
    clearTimeout(timer.current)
    setBusy(true)
    try {
      await esp.saveCalibration(body(d))
      ctl.patch({
        led_top: d.top, led_right: d.right, led_bottom: d.bottom, led_left: d.left, start_corner: d.corner, clockwise: d.clockwise, num_leds: total,
      })
      ctl.notify('Disposizione salvata')
    } catch (e) {
      ctl.notify(`Non salvato: ${errorText(e)}`, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const off = ctl.offline || busy
  const previewSeconds = constants.esp32.calibrationPreviewMs / 1000

  return (
    <>
      <Card title="Vista di fronte" aside={<span class="ui-muted">{d.clockwise ? 'Senso orario' : 'Senso antiorario'}</span>}>
        <StripLayoutDiagram top={d.top} right={d.right} bottom={d.bottom} left={d.left} startCorner={d.corner} clockwise={d.clockwise}
          disabled={off}
          onCorner={(c: Corner) => change({ corner: c })}
          onSide={() => change({ clockwise: !d.clockwise })} />
        <p class="ui-muted">
          Il LED 1 (dove entra il cavo) è nell’angolo <strong class="em">{CORNER_NAMES[d.corner]}</strong>.
          Tocca un angolo per partire da lì, tocca un lato per invertire la direzione.
        </p>
      </Card>

      <Card title="LED per lato" aside={<span class="ui-muted">Fino a {limits.led_top.max} ciascuno</span>}>
        <div class="sides">
          {SIDES.map((s) => (
            <div key={s} class="side-row">
              <span class={`side-chip ${s}`} aria-hidden="true" />
              <span class="side-name">{SIDE_NAME[s]}</span>
              <Stepper label={SIDE_NAME[s]} value={d[s]} min={limits[`led_${s}`].min} max={limits[`led_${s}`].max} disabled={off}
                onChange={(v) => change({ [s]: v } as Partial<Draft>)} />
            </div>
          ))}
          <div class="side-row total">
            <span class="side-name">Totale</span>
            <span class="ui-value ui-num">{total} <span class="ui-muted">LED</span></span>
          </div>
        </div>
        {!dirty && cfg.num_leds !== total && (
          <p class="ui-muted">Ora il controller pilota {cfg.num_leds} LED; salvando la disposizione diventeranno {total}.</p>
        )}
      </Card>

      <Card title="Prova sulla striscia" aside={dirty ? <StatusPill tone="warn">Non salvata</StatusPill> : <StatusPill tone="ok">Salvata</StatusPill>}>
        <p class="ui-desc">
          Per {previewSeconds} s ogni lato si accende nel colore del disegno e il LED 1 diventa bianco. Se un lato ha il
          colore sbagliato, cambia l’angolo di partenza o la direzione.
        </p>
        <Button block disabled={off} onClick={() => preview(d)}>Accendi la striscia</Button>
        <Button variant="primary" block disabled={off || !dirty} onClick={save}>{busy ? 'Salvataggio…' : 'Salva disposizione'}</Button>
      </Card>
    </>
  )
}
