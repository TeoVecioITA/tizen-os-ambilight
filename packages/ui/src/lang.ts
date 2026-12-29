// Interface language: English by default, Italian on request. The choice stays on this browser or
// TV (never on the controller). Plain .ts with no imports, so Node tests can load it.
export type Lang = 'en' | 'it';

const KEY = 'ambilight-lang';

function stored(): Lang {
  try {
    return localStorage.getItem(KEY) === 'it' ? 'it' : 'en';
  } catch {
    return 'en';
  }
}

const lang: Lang = stored();
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export const getLang = (): Lang => lang;

/** Both wordings side by side, so a missing translation is a type error. */
export const t = <T = string>(en: T, it: T): T => (lang === 'it' ? it : en);

/** Stores the choice and reloads: module-level labels are read once, at load. */
export function setLang(next: Lang): void {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    return;
  }
  location.reload();
}
