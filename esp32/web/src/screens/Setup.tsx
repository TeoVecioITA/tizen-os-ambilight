// First-time setup, shown before anything else while the controller runs its setup hotspot
// (GET /status mode "AP", captive portal on ambilight-setup): the Wi-Fi network to join, then
// what happens next and how to find the controller again.

import { useEffect, useState } from 'preact/hooks'
import { constants, limits } from '@ambilight/protocol'
import { Button, Card, CheckIcon, Logo, ProblemBanner } from '@ambilight/ui'
import { t } from '@ambilight/ui/lang'
import { errorText, esp } from '../api'
import { Field } from '../components/controls'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import type { Ctl } from '../ctl'
import { networkRequest } from '../network'

export function Setup({ ctl, onSkip }: { ctl: Ctl; onSkip: () => void }) {
  const saved = ctl.cfg?.wifi_ssid ?? ''
  const [ssid, setSsid] = useState(saved)
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  // /config may answer after /status: fill in the saved network once it is known.
  useEffect(() => { if (saved) setSsid((v) => v || saved) }, [saved])

  const submit = async (e: Event) => {
    e.preventDefault()
    if (!ssid.trim()) return
    setBusy(true)
    setError(null)
    try {
      await esp.saveNetwork(networkRequest({ ssid, pass }))
      setDone(ssid.trim())
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    const host = ctl.cfg?.ota_host || limits.ota_host.default
    const octet = ctl.cfg?.ip_octet ?? limits.ip_octet.default
    return (
      <main class="setup">
        <div class="setup-head">
          <span class="done-icon"><CheckIcon size={32} /></span>
          <h1>{t('Saved. The controller is restarting', 'Salvato. Il controller si sta riavviando')}</h1>
          <p class="ui-desc">{t(<>It joins <strong class="em">{done}</strong> in a few seconds.</>, <>Tra pochi secondi si collega a <strong class="em">{done}</strong>.</>)}</p>
        </div>
        <Card title={t('What next', 'E adesso')}>
          <ol class="steps">
            <li><span>{t(<>The <strong class="em">{constants.esp32.apSsid}</strong> hotspot goes away. Connect this phone back to <strong class="em">{done}</strong>.</>,
              <>L’hotspot <strong class="em">{constants.esp32.apSsid}</strong> scompare. Ricollega questo telefono a <strong class="em">{done}</strong>.</>)}</span></li>
            <li>
              <span>
                {t('Open', 'Apri')} <strong class="em">http://{host}.local</strong>
                {octet > 0
                  ? t(<> or the controller's address: it ends in <strong class="em">.{octet}</strong> on your network, e.g. http://192.168.1.{octet}.</>,
                    <> oppure l’indirizzo del controller: finisce con <strong class="em">.{octet}</strong>, per esempio http://192.168.1.{octet}.</>)
                  : t(<> or the address your router gave it (see the router's list of devices).</>,
                    <> oppure l’indirizzo assegnato dal router (lo trovi nell’elenco dei dispositivi del router).</>)}
              </span>
            </li>
            <li><span>{t('On the TV, open Ambilight. It finds the controller on its own — no address to type.', 'Sulla TV apri Ambilight: trova il controller da sola, senza digitare indirizzi.')}</span></li>
          </ol>
        </Card>
        <p class="ui-muted">
          {t(`If the controller can't join ${done} (wrong password, 5 GHz-only network), the ${constants.esp32.apSsid} hotspot comes back within a minute: connect to it and try again.`,
            `Se il controller non riesce a collegarsi a ${done} (password errata, rete solo 5 GHz), l’hotspot ${constants.esp32.apSsid} ricompare entro un minuto: collegati e riprova.`)}
        </p>
      </main>
    )
  }

  return (
    <main class="setup">
      <LanguageSwitcher dirty={ssid !== saved || pass !== ''} disabled={ctl.offline} />
      <div class="setup-head">
        <Logo size={56} />
        <p class="brand">Tizen OS Ambilight Reimagined</p>
        <h1>{t('Connect the controller to your Wi-Fi', 'Collega il controller al tuo Wi-Fi')}</h1>
        <p class="ui-desc">{t('It needs the same network as the TV. You only do this once.', 'Deve stare sulla stessa rete della TV. Si fa una volta sola.')}</p>
      </div>

      {saved && (
        <ProblemBanner tone="warn" title={t(`Can't reach ${saved}`, `Impossibile raggiungere ${saved}`)}
          text={t('The controller keeps trying every minute while no one is connected to this hotspot. Check the router, or enter the network again.', 'Il controller riprova ogni minuto quando nessuno è collegato a questo hotspot. Controlla il router o inserisci di nuovo la rete.')} />
      )}

      <form class="stack-gap" onSubmit={submit}>
        <Card>
          <Field label={t('Network name', 'Nome della rete')} hint={t('2.4 GHz networks only, as the name appears on your phone', 'Solo reti a 2,4 GHz; scrivilo esattamente come appare sul telefono')}>
            <input class="input" type="text" required value={ssid} autoComplete="off" autoCapitalize="off" spellcheck={false}
              placeholder={t('Your Wi-Fi', 'Il tuo Wi-Fi')} onInput={(e) => setSsid(e.currentTarget.value)} />
          </Field>
          <Field label="Password" hint={saved ? t('Leave empty to keep the saved one', 'Lascia vuoto per tenere quella salvata') : t('Leave empty for an open network', 'Lascia vuoto per una rete aperta')}>
            {show
              ? <input class="input" type="text" value={pass} autoComplete="off" autoCapitalize="off" spellcheck={false} onInput={(e) => setPass(e.currentTarget.value)} />
              : <input class="input" type="password" value={pass} autoComplete="off" onInput={(e) => setPass(e.currentTarget.value)} />}
          </Field>
          <label class="check">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.currentTarget.checked)} />
            {t('Show password', 'Mostra la password')}
          </label>
          {error && <p class="error-text" role="alert">{t('Not saved', 'Non salvato')}: {error}</p>}
        </Card>
        <Button type="submit" variant="primary" block disabled={busy || !ssid.trim()}>{busy ? t('Saving…', 'Salvataggio…') : t('Connect', 'Collega')}</Button>
      </form>

      <Button block onClick={onSkip}>{t('Skip, open the settings', 'Salta, apri le impostazioni')}</Button>
    </main>
  )
}
