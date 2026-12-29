// English / Italiano. Switching reloads the page, so with unsaved edits it asks first.

import { useState } from 'preact/hooks'
import { Button } from '@ambilight/ui'
import { type Lang, getLang, setLang, t } from '@ambilight/ui/lang'

// Each language by its own name, the same in both.
const LANGUAGES: { id: Lang; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'it', name: 'Italiano' }]

export function LanguageSwitcher({ dirty, disabled }: { dirty: boolean; disabled?: boolean }) {
  const [pending, setPending] = useState<Lang | null>(null)
  const choose = (lang: Lang) => {
    if (lang === getLang()) setPending(null)
    else if (dirty) setPending(lang)
    else setLang(lang)
  }
  return (
    <div class="lang">
      <div class="grid2" role="group" aria-label="Language / Lingua">
        {/* Disabled while the controller is away: the reload could not bring the page back. */}
        {LANGUAGES.map((l) => (
          <Button key={l.id} lang={l.id} variant={l.id === getLang() ? 'primary' : 'secondary'} aria-pressed={l.id === getLang()}
            disabled={disabled} onClick={() => choose(l.id)}>{l.name}</Button>
        ))}
      </div>
      {pending && dirty && (
        <div class="confirm" role="group" aria-label={t('Discard unsaved changes?', 'Scartare le modifiche non salvate?')}>
          <p class="ui-desc">{t('Changing the language reloads the page: your unsaved changes will be lost.', 'Per cambiare lingua la pagina si ricarica: le modifiche non salvate andranno perse.')}</p>
          <div class="grid2">
            <Button onClick={() => setPending(null)}>{t('Cancel', 'Annulla')}</Button>
            <Button variant="danger" disabled={disabled} onClick={() => setLang(pending)}>{t('Discard and switch', 'Scarta e cambia')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
