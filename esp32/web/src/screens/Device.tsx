// Device: the controller itself (firmware, uptime, memory, Wi-Fi signal), Blink to identify,
// Restart, and the network / OTA settings and the strip's data pin (saving them restarts the
// controller).

import { useEffect, useState } from 'preact/hooks'
import { type DataPin, limits } from '@ambilight/protocol'
import { BlinkIcon, Button, Card, RefreshIcon, StatusLine, StatusList } from '@ambilight/ui'
import { t } from '@ambilight/ui/lang'
import { errorText, esp } from '../api'
import { Field } from '../components/controls'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import type { Ctl } from '../ctl'
import { duration, kb, signal, subnetPrefix } from '../format'
import { firmwareText } from '../messages'
import { DATA_PINS, OCTET, networkRequest, parseOctet } from '../network'

export function Device({ ctl }: { ctl: Ctl }) {
  const { status, metrics: m } = ctl
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)

  const run = async (action: () => Promise<{ message: string }>) => {
    setBusy(true)
    try {
      ctl.notify(firmwareText((await action()).message))
    } catch (e) {
      ctl.notify(errorText(e), 'bad')
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }

  const wifi = status ? signal(status.rssi) : null

  return (
    <>
      <Card title={t('Language', 'Lingua')}>
        <LanguageSwitcher dirty={dirty} disabled={ctl.offline} />
      </Card>

      <Card title="Controller" aside={<span class="ui-muted">ESP32</span>}>
        <StatusList>
          <StatusLine tone="off" title="Firmware" detail={t('Update over Wi-Fi or USB (see the guide)', 'Si aggiorna via Wi-Fi o USB (vedi guida)')} value={status?.version ? `v${status.version}` : '—'} />
          <StatusLine tone="off" title={t('Running for', 'Acceso da')} detail={t('Since the last start', 'Dall’ultimo avvio')} value={m ? duration(m.uptime_s) : '—'} />
          <StatusLine tone="off" title={t('Free memory', 'Memoria libera')} detail={m ? t(`Lowest ${kb(m.heap_min)} of ${kb(m.heap_total)}`, `Minimo ${kb(m.heap_min)} su ${kb(m.heap_total)}`) : '—'} value={m ? kb(m.heap_free) : '—'} />
          <StatusLine tone={status?.mode === 'AP' ? 'warn' : wifi?.tone ?? 'off'} title="Wi-Fi"
            detail={!status ? '—' : status.mode === 'AP' ? t('Setup hotspot · 192.168.4.1', 'Hotspot di configurazione · 192.168.4.1') : `${status.ssid} · ${status.ip}`}
            value={status?.mode === 'AP' ? t('Not set up', 'Da configurare') : wifi?.text ?? '—'} />
        </StatusList>
        <Button block icon={<BlinkIcon />} disabled={busy || ctl.offline} onClick={() => run(esp.identify)}>{t('Blink to identify', 'Fai lampeggiare')}</Button>
        <Button block icon={<RefreshIcon />} disabled={busy || ctl.offline} aria-expanded={confirm} onClick={() => setConfirm(true)}>{t('Restart…', 'Riavvia…')}</Button>
        {confirm && (
          <div class="confirm" role="group" aria-label={t('Restart the controller?', 'Riavviare il controller?')}>
            <p class="ui-desc">{t('Restart the controller? The strip goes dark for a few seconds and this page reconnects.', 'Riavviare il controller? La striscia si spegne per qualche secondo e la pagina si ricollega.')}</p>
            <div class="grid2">
              <Button onClick={() => setConfirm(false)}>{t('Cancel', 'Annulla')}</Button>
              <Button variant="danger" disabled={busy} onClick={() => run(esp.restart)}>{t('Restart now', 'Riavvia ora')}</Button>
            </div>
          </div>
        )}
      </Card>

      {ctl.cfg ? <NetworkForm ctl={ctl} onDirty={setDirty} /> : null}
    </>
  )
}

function NetworkForm({ ctl, onDirty }: { ctl: Ctl; onDirty: (dirty: boolean) => void }) {
  const cfg = ctl.cfg!
  const [ssid, setSsid] = useState(cfg.wifi_ssid)
  const [pass, setPass] = useState('')
  const [octet, setOctet] = useState(String(cfg.ip_octet))
  const [host, setHost] = useState(cfg.ota_host)
  const [otaPass, setOtaPass] = useState('')
  const [pin, setPin] = useState<DataPin>(cfg.data_pin ?? limits.data_pin.default)
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState(false)
  const n = parseOctet(octet)
  // Changing the network or the data pin can lock the user out: ask once more.
  const risky = ssid.trim() !== cfg.wifi_ssid || pin !== (cfg.data_pin ?? limits.data_pin.default)
  const prefix = subnetPrefix(ctl.status?.gateway) ?? 'x.x.x.'
  // Typed but not saved: switching the language reloads the page, so it asks first.
  const dirty = risky || pass !== '' || otaPass !== '' || octet !== String(cfg.ip_octet) || host !== cfg.ota_host
  useEffect(() => onDirty(dirty), [dirty])

  const submit = async (e: Event) => {
    e.preventDefault()
    if (n === null) return
    if (risky && !confirmSave) { setConfirmSave(true); return }
    setConfirmSave(false)
    setSaving(true)
    try {
      const res = await esp.saveNetwork(networkRequest({ ssid, pass, host, otaPass, octet: n, dataPin: pin }))
      ctl.notify(firmwareText(res.message))
    } catch (err) {
      ctl.notify(`${t('Not saved', 'Non salvato')}: ${errorText(err)}`, 'bad')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form class="stack-gap" onSubmit={submit}>
      <Card title="Wi-Fi">
        <Field label={t('Network name', 'Nome della rete')}>
          <input class="input" type="text" value={ssid} autoComplete="off" autoCapitalize="off" spellcheck={false}
            placeholder={t('Your Wi-Fi', 'Il tuo Wi-Fi')} onInput={(e) => setSsid(e.currentTarget.value)} />
        </Field>
        <Field label="Password" hint={t('Leave empty to keep the saved one', 'Lascia vuoto per tenere quella salvata')}>
          <input class="input" type="password" value={pass} autoComplete="new-password" onInput={(e) => setPass(e.currentTarget.value)} />
        </Field>
        <Field label={t('Fixed address, last number', 'Indirizzo fisso, ultimo numero')} error={n === null}
          hint={n === null ? t(`0 (address from the router) or 1–${OCTET.max}`, `0 (indirizzo scelto dal router) oppure 1–${OCTET.max}`)
            : n === 0 ? t('The controller keeps the address the router gives it.', 'Il controller usa l’indirizzo assegnato dal router.')
              : t(<>The controller moves to <strong class="em">{prefix}{n}</strong> if that fits the router's network. Give each controller its own number.</>,
                <>Il controller passa a <strong class="em">{prefix}{n}</strong> se è compatibile con la rete. Ogni controller deve avere un numero diverso.</>)}>
          <input class="input ui-num" type="number" inputMode="numeric" min={OCTET.min} max={OCTET.max} value={octet}
            onInput={(e) => setOctet(e.currentTarget.value)} />
        </Field>
      </Card>

      <Card title={t('Updates over Wi-Fi', 'Aggiornamenti via Wi-Fi')} aside={<span class="ui-muted">Arduino OTA</span>}>
        <Field label={t('Name on the network', 'Nome sulla rete')} hint={t(`Also the address http://${host.trim() || limits.ota_host.default}.local`, `È anche l’indirizzo http://${host.trim() || limits.ota_host.default}.local`)}>
          <input class="input" type="text" value={host} autoComplete="off" autoCapitalize="off" spellcheck={false}
            placeholder={limits.ota_host.default} onInput={(e) => setHost(e.currentTarget.value)} />
        </Field>
        <Field label={t('Update password', 'Password di aggiornamento')} hint={t('Leave empty to keep the saved one. The factory password is public: change it', 'Vuoto = resta invariata. Quella di fabbrica è nota: cambiala')}>
          <input class="input" type="password" value={otaPass} autoComplete="new-password" onInput={(e) => setOtaPass(e.currentTarget.value)} />
        </Field>
      </Card>

      <Card title={t('LED strip', 'Striscia LED')} aside={<span class="ui-muted">{t('Wiring', 'Cablaggio')}</span>}>
        <Field label={t('Data pin', 'Pin dati')} hint={pin === limits.data_pin.default
          ? t(`GPIO ${limits.data_pin.default}, as in the build guide.`, `GPIO ${limits.data_pin.default}, come nella guida di montaggio.`)
          : t('For a ready-made board, use the pin its strip output is wired to.', 'Per una scheda già pronta, usa il pin collegato alla sua uscita striscia.')}>
          <select class="input" value={pin} onChange={(e) => setPin(Number(e.currentTarget.value) as DataPin)}>
            {DATA_PINS.map((p) => <option key={p} value={p}>GPIO {p}{p === limits.data_pin.default ? t(' (default)', ' (predefinito)') : ''}</option>)}
          </select>
        </Field>
      </Card>

      <Button type="submit" variant="primary" block disabled={saving || ctl.offline || n === null}>{saving ? t('Saving…', 'Salvataggio…') : confirmSave ? t('Confirm: save and restart', 'Conferma: salva e riavvia') : t('Save and restart', 'Salva e riavvia')}</Button>
      <p class="ui-muted center">{confirmSave ? t('A wrong network name or pin can leave you without control: press again to confirm.', 'Se il nome della rete o il pin sono sbagliati potresti perdere il controllo: premi di nuovo per confermare.')
        : t('The controller restarts to apply these settings.', 'Il controller si riavvia per applicare le impostazioni.')}</p>
    </form>
  )
}
