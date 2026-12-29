import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import type { Esp32Metrics, Esp32Status } from '../../../packages/protocol/src/generated/types.ts'
import { type Snapshot, initialSnapshot, linkState, step, tvState } from '../src/connection.ts'

const m = (p: Partial<Esp32Metrics> = {}): Esp32Metrics => ({
  heap_free: 1, heap_total: 2, heap_min: 1, uptime_s: 100, cpu_mhz: 240, power_w: 0, power_limited: false,
  frames_rx: 0, last_frame_ms: -1, last_discovery_ms: -1, config_rev: 1, ...p,
})
const s = (version = '1.6.0') => ({ version }) as Esp32Status
const texts = (r: [Snapshot, { text: string }[]]) => r[1].map((n) => n.text)

describe('linkState', () => {
  it('only reports online after an answer', () => {
    assert.equal(linkState(0, false), 'connecting')
    assert.equal(linkState(0, true), 'online')
    assert.equal(linkState(1, true), 'reconnecting')
    assert.equal(linkState(2, true), 'unreachable')
  })
})

describe('tvState', () => {
  it('needs a recent probe or frame', () => {
    assert.equal(tvState(m()), 'missing')
    assert.equal(tvState(m({ last_discovery_ms: 1000 })), 'seen')
    assert.equal(tvState(m({ last_frame_ms: 50 })), 'seen')
    assert.equal(tvState(m({ last_discovery_ms: 200_000 })), 'missing')
    assert.equal(tvState(m({ last_discovery_ms: undefined })), 'unknown')
  })
})

describe('step', () => {
  const first = step(initialSnapshot, 'online', m({ last_frame_ms: 50 }), s())[0]

  it('says nothing on the first answer', () => {
    assert.deepEqual(step(initialSnapshot, 'online', m({ last_frame_ms: 50 }), s())[1], [])
  })
  it('says once that the controller is gone, then that it is back', () => {
    const gone = step(first, 'unreachable', null, null)
    assert.deepEqual(texts(gone), ['Controller non raggiungibile'])
    assert.deepEqual(texts(step(gone[0], 'unreachable', null, null)), [])
    assert.ok(texts(step(gone[0], 'online', m({ uptime_s: 130 }), null)).includes('Controller di nuovo raggiungibile'))
  })
  it('announces stopped frames once, after the firmware hold time', () => {
    const short = step(first, 'online', m({ last_frame_ms: 3000 }), null)
    assert.deepEqual(texts(short), [])
    const stopped = step(short[0], 'online', m({ last_frame_ms: 6000 }), null)
    assert.deepEqual(texts(stopped), ['La TV ha smesso di inviare l’immagine'])
    assert.deepEqual(texts(step(stopped[0], 'online', m({ last_frame_ms: 8000 }), null)), [])
  })
  it('recognises an update and a brownout after an outage', () => {
    const gone = step(first, 'unreachable', null, null)[0]
    assert.ok(texts(step(gone, 'online', m({ uptime_s: 5 }), s('1.7.0'))).includes('Firmware aggiornato alla versione 1.7.0'))
    assert.match(texts(step(gone, 'online', m({ uptime_s: 5, reset_reason: 'brownout' }), s()))[0], /calo di tensione/)
  })
})
