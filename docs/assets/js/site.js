// Menu per telefono, indice della guida, schermate mancanti, ricerca dei problemi e
// visualizzatore di immagini con zoom (foto e SVG). Nessuna dipendenza.
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  // Testi nella lingua della pagina (<html lang>): inglese di base, italiano dove lang="it".
  const italian = document.documentElement.lang === 'it';
  const L = (en, it) => (italian ? it : en);

  /* ---------------------------------------------------------------- cambio lingua: tiene l'ancora */
  $$('.lang-switch a').forEach((a) => {
    const base = a.getAttribute('href');
    const sync = () => { a.setAttribute('href', base + location.hash); };
    sync();
    window.addEventListener('hashchange', sync);
  });

  /* ---------------------------------------------------------------- menu */
  const btn = $('.menu-btn');
  const menu = $('#menu');
  if (btn && menu) {
    const set = (open) => {
      menu.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    };
    btn.addEventListener('click', () => set(!menu.classList.contains('open')));
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.classList.contains('open')) { set(false); btn.focus(); }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.nav')) set(false); });
  }

  /* ---------------------------------------------------------------- indice guida: chiuso sul telefono */
  const toc = $('.toc details');
  if (toc) {
    const mq = window.matchMedia('(max-width: 920px)');
    const sync = () => { toc.open = !mq.matches; };
    sync();
    mq.addEventListener('change', sync);
  }

  /* ---------------------------------------------------------------- schermate non ancora presenti */
  $$('.screenshot img').forEach((img) => {
    const miss = () => {
      const fig = img.closest('figure');
      fig.classList.add('missing');
      const zoom = img.closest('.zoom');
      zoom.disabled = true;
      zoom.setAttribute('aria-label', L('Screenshot not available yet: ', 'Schermata non ancora disponibile: ') + img.alt);
    };
    if (img.complete && img.naturalWidth === 0) miss();
    else img.addEventListener('error', miss);
  });

  /* ---------------------------------------------------------------- ricerca problemi */
  const search = $('#cerca');
  if (search) {
    const items = $$('.issue');
    const count = $('#esito');
    search.addEventListener('input', () => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      items.forEach((it) => {
        const text = it.textContent.toLowerCase();
        it.hidden = !words.every((w) => text.includes(w));
        if (!it.hidden) n++;
      });
      const found = n === 1 ? L('1 problem found', '1 problema trovato') : n + L(' problems found', ' problemi trovati');
      count.textContent = words.length ? found : '';
    });
  }

  /* ---------------------------------------------------------------- lightbox */
  const triggers = $$('.zoom[data-full]');
  if (!triggers.length || typeof HTMLDialogElement !== 'function') return;

  const box = document.createElement('dialog');
  box.className = 'lightbox';
  box.setAttribute('aria-label', L('Enlarged image', 'Immagine ingrandita'));
  box.innerHTML =
    '<div class="lb-bar">' +
    '<p class="lb-title"></p>' +
    '<button type="button" class="btn" data-act="out" aria-label="' + L('Zoom out', 'Riduci') + '">−</button>' +
    '<span class="lb-scale" aria-live="polite">100%</span>' +
    '<button type="button" class="btn" data-act="in" aria-label="' + L('Zoom in', 'Ingrandisci') + '">+</button>' +
    '<button type="button" class="btn" data-act="fit">' + L('Fit', 'Adatta') + '</button>' +
    '<button type="button" class="btn primary" data-act="close">' + L('Close', 'Chiudi') + '</button>' +
    '</div>' +
    '<div class="lb-view" tabindex="0" aria-label="' + L('Image. Arrows to move, plus and minus to zoom, zero to fit, Esc to close.', 'Immagine. Frecce per spostarti, più e meno per lo zoom, zero per adattare, Esc per chiudere.') + '"><div class="lb-stage"></div></div>';
  document.body.append(box);

  const view = $('.lb-view', box);
  const stage = $('.lb-stage', box);
  const scaleOut = $('.lb-scale', box);
  const MIN = 1;
  const MAX = 8;
  let base = { w: 0, h: 0 };
  let natural = { w: 1, h: 1 };
  let scale = 1;
  let opener = null;

  const fit = () => {
    const k = Math.min((view.clientWidth - 16) / natural.w, (view.clientHeight - 16) / natural.h);
    base = { w: natural.w * k, h: natural.h * k };
  };
  // Lo zoom cambia le dimensioni reali: gli SVG restano nitidi e la barra di scorrimento segue.
  const zoomTo = (next, cx, cy) => {
    next = Math.min(MAX, Math.max(MIN, next));
    const r = view.getBoundingClientRect();
    const px = cx === undefined ? r.width / 2 : cx - r.left;
    const py = cy === undefined ? r.height / 2 : cy - r.top;
    const s = stage.getBoundingClientRect();
    const fx = s.width ? (r.left + px - s.left) / s.width : 0.5;
    const fy = s.height ? (r.top + py - s.top) / s.height : 0.5;
    scale = next;
    stage.style.width = base.w * scale + 'px';
    stage.style.height = base.h * scale + 'px';
    const s2 = stage.getBoundingClientRect();
    view.scrollLeft += s2.left + fx * s2.width - (r.left + px);
    view.scrollTop += s2.top + fy * s2.height - (r.top + py);
    scaleOut.textContent = Math.round(scale * 100) + '%';
  };

  const open = (trigger) => {
    opener = trigger;
    const src = trigger.dataset.full;
    const thumb = $('img, object', trigger);
    const label = thumb.getAttribute('alt') || thumb.getAttribute('aria-label') || '';
    natural = { w: Number(trigger.dataset.w) || thumb.naturalWidth || 1600, h: Number(trigger.dataset.h) || thumb.naturalHeight || 900 };
    // Un SVG che richiama una foto va mostrato con <object>: dentro <img> la foto non si carica.
    let el;
    if (trigger.dataset.kind === 'object') {
      el = document.createElement('object');
      el.type = 'image/svg+xml';
      el.data = src;
      el.setAttribute('aria-label', label);
      el.tabIndex = -1;
    } else {
      el = document.createElement('img');
      el.src = src;
      el.alt = label;
      el.draggable = false;
    }
    stage.replaceChildren(el);
    const credit = $('.credit', trigger.closest('figure'));
    $('.lb-title', box).textContent = credit ? label + ' · ' + credit.textContent : label;
    document.documentElement.classList.add('lb-open');
    box.showModal();
    scale = 1;
    fit();
    zoomTo(1);
    view.focus();
  };

  triggers.forEach((t) => t.addEventListener('click', () => { if (!t.disabled) open(t); }));

  box.addEventListener('close', () => {
    document.documentElement.classList.remove('lb-open');
    stage.replaceChildren();
    pointers.clear();
    opener?.focus();
  });
  box.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') box.close();
    if (act === 'in') zoomTo(scale * 1.4);
    if (act === 'out') zoomTo(scale / 1.4);
    if (act === 'fit') { fit(); zoomTo(1); }
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(scale * 1.4); }
    else if (e.key === '-') { e.preventDefault(); zoomTo(scale / 1.4); }
    else if (e.key === '0') { e.preventDefault(); fit(); zoomTo(1); }
  });
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomTo(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }, { passive: false });
  view.addEventListener('dblclick', (e) => zoomTo(scale > 1 ? 1 : 2.5, e.clientX, e.clientY));

  // Trascinamento con un dito o il mouse, pizzico con due dita.
  const pointers = new Map();
  let pinch = 0;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  view.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    view.setPointerCapture(e.pointerId);
    if (pointers.size === 2) pinch = spread().d;
  });
  view.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      view.scrollLeft -= e.clientX - prev.x;
      view.scrollTop -= e.clientY - prev.y;
    } else if (pointers.size === 2) {
      const now = spread();
      if (pinch) zoomTo(scale * (now.d / pinch), now.x, now.y);
      pinch = now.d;
    }
  });
  const drop = (e) => { pointers.delete(e.pointerId); pinch = 0; };
  view.addEventListener('pointerup', drop);
  view.addEventListener('pointercancel', drop);
  window.addEventListener('resize', () => { if (box.open) { fit(); zoomTo(scale); } });
})();
