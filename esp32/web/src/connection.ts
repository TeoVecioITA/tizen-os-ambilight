// Connection states and the notifications that come from them. Pure (no DOM, no components), so
// test/connection.test.ts runs it in Node. The controller has no push channel: its WebServer is
// synchronous and shares the loop that drives the LEDs, so events are differences between polls.

import type { Esp32Metrics, Esp32Status } from '@ambilight/protocol'
import { t } from '../../../packages/ui/src/lang.ts'

/** Failed polls in a row before the controller counts as not answering. */
export const OFFLINE_AFTER = 2
/** The TV probes every 2–30 s (tv/service discovery): three missed slow probes = not seen. */
export const TV_SEEN_MS = 95_000
/** Frames count as stopped after this long, as long as the firmware holds the last picture. */
export const FRAMES_STOPPED_MS = 5_000

export type Link = 'connecting' | 'online' | 'reconnecting' | 'unreachable'

export function linkState(failures: number, everAnswered: boolean): Link {
  if (failures >= OFFLINE_AFTER) return 'unreachable'
  if (failures > 0) return 'reconnecting'
  return everAnswered ? 'online' : 'connecting'
}

/** 'unknown': firmware without last_discovery_ms and no frames to prove the TV is there. */
export type TvState = 'seen' | 'missing' | 'unknown'

export function tvState(m: Esp32Metrics): TvState {
  if (m.last_frame_ms >= 0 && m.last_frame_ms < TV_SEEN_MS) return 'seen'
  if (typeof m.last_discovery_ms !== 'number') return 'unknown'
  return m.last_discovery_ms >= 0 && m.last_discovery_ms < TV_SEEN_MS ? 'seen' : 'missing'
}

export interface Snapshot {
  link: Link
  /** The last answers; kept while the controller does not answer. */
  metrics: Esp32Metrics | null
  status: Esp32Status | null
  /** Frames were arriving at the last notification, so "stopped" is said once. */
  streaming: boolean
}

export interface Notice {
  text: string
  tone: 'ok' | 'bad'
}

const CRASHES = ['panic', 'int_wdt', 'task_wdt', 'wdt']

function restartText(m: Esp32Metrics): Notice {
  if (m.reset_reason === 'brownout') return { tone: 'bad', text: t('The controller restarted after a brownout: check the power supply', 'Il controller si è riavviato per un calo di tensione: controlla l’alimentazione') }
  if (m.reset_reason && CRASHES.includes(m.reset_reason)) return { tone: 'bad', text: t('The controller restarted after an internal error', 'Il controller si è riavviato dopo un errore interno') }
  return { tone: 'ok', text: t('The controller restarted', 'Il controller si è riavviato') }
}

export const initialSnapshot: Snapshot = { link: 'connecting', metrics: null, status: null, streaming: false }

/**
 * What changed between two polls, most important first. Nothing on the first answer: it shows
 * the state as it is, it isn't a change.
 */
export function step(prev: Snapshot, link: Link, metrics: Esp32Metrics | null, status: Esp32Status | null): [Snapshot, Notice[]] {
  const fresh = link === 'online' && metrics
  const next: Snapshot = {
    link,
    metrics: metrics ?? prev.metrics,
    status: status ?? prev.status,
    streaming: prev.streaming,
  }
  const out: Notice[] = []

  if (link === 'unreachable' && prev.link !== 'unreachable') {
    next.streaming = false
    out.push({ tone: 'bad', text: t('The controller does not answer', 'Controller non raggiungibile') })
  }
  if (!fresh) return [next, out]

  const arriving = metrics.last_frame_ms >= 0 && metrics.last_frame_ms < 2000
  if (!prev.metrics) {
    next.streaming = arriving
    return [next, out]
  }

  const restarted = metrics.uptime_s < prev.metrics.uptime_s
  const version = status?.version
  if (version && prev.status?.version && version !== prev.status.version) {
    out.push({ tone: 'ok', text: t(`Firmware updated to version ${version}`, `Firmware aggiornato alla versione ${version}`) })
  } else if (restarted) {
    out.push(restartText(metrics))
  } else if (prev.link === 'unreachable') {
    out.push({ tone: 'ok', text: t('The controller answers again', 'Controller di nuovo raggiungibile') })
  }

  if (arriving) {
    if (!prev.streaming) out.push({ tone: 'ok', text: t('The TV is sending the picture', 'La TV sta inviando l’immagine') })
    next.streaming = true
  } else if (prev.streaming && (metrics.last_frame_ms < 0 || metrics.last_frame_ms >= FRAMES_STOPPED_MS)) {
    out.push({ tone: 'bad', text: t('The TV stopped sending the picture', 'La TV ha smesso di inviare l’immagine') })
    next.streaming = false
  }

  if (!restarted) {
    const was = tvState(prev.metrics), is = tvState(metrics)
    if (was === 'missing' && is === 'seen' && !arriving) out.push({ tone: 'ok', text: t('TV detected', 'TV rilevata') })
    if (was === 'seen' && is === 'missing') out.push({ tone: 'bad', text: t('The TV is no longer heard from', 'La TV non si fa più sentire') })
  }
  return [next, out]
}
