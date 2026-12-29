// The language switch (rail, and step 1 of the setup wizard): both names, each in its own
// language, the one in use bright. OK switches to the other one.

import { getLang, setLang, t } from '@ambilight/ui/lang';
import { stashLayoutDraft } from '../screens/Layout';

/** What OK does, for screen readers. */
export const languageAction = t('Switch to Italian', 'Passa all’inglese');

export function switchLanguage() {
  stashLayoutDraft();
  setLang(getLang() === 'en' ? 'it' : 'en');
}

export function LanguageNames() {
  return (
    <span class="lang-names">
      <span class={getLang() === 'en' ? 'on' : ''} lang="en">English</span>
      {' / '}
      <span class={getLang() === 'it' ? 'on' : ''} lang="it">Italiano</span>
    </span>
  );
}
