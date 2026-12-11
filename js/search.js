/* Global, client-side search. Index: python3 scripts/build-search-index.py */
(() => {
  'use strict';
  const root = new URL('../', document.currentScript.src);
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('css/search.css', root).href;
  document.head.append(css);

  const greek = {
    α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon',
    ζ: 'zeta', η: 'eta', θ: 'theta', κ: 'kappa', λ: 'lambda',
    μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma',
    τ: 'tau', υ: 'upsilon', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega'
  };
  function normalize(value) {
    return value.normalize('NFKC').toLowerCase().replace(/ё/g, 'е')
      .replace(/[α-ω]/g, c => ` ${greek[c] || c} `)
      .replace(/\\(?:dfrac|tfrac|frac|text|mathrm|mathbf|operatorname|left|right|cdot|times|quad|qquad|displaystyle)\b/g, ' ')
      .replace(/\\(?:leq?|geq?)/g, ' ')
      .replace(/\\(?:var)(phi|epsilon|theta|sigma|rho|pi)/g, '$1')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  }

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,.step-title')]
    .filter(el => !el.closest('header,footer,nav'));
  headings.forEach((el, i) => {
    if (!el.id) el.id = `site-search-section-${i}`;
    el.classList.add('site-search-target');
  });
  function revealTarget() {
    let id;
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const target = document.getElementById(id);
    document.querySelectorAll('.site-search-target--active')
      .forEach(el => el.classList.remove('site-search-target--active'));
    if (!target || !target.classList.contains('site-search-target')) return;
    target.classList.add('site-search-target--active');
    const section = target.closest('.tab-section');
    if (section) {
      const tab = [...document.querySelectorAll('.tab-btn')]
        .find(button => button.dataset.tab === section.dataset.section);
      if (tab) tab.click();
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  }
  window.addEventListener('hashchange', revealTarget);
  window.addEventListener('load', revealTarget, { once: true });
  revealTarget();

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'site-search-trigger';
  trigger.textContent = 'Поиск по сайту';
  trigger.setAttribute('aria-haspopup', 'dialog');
  const header = document.querySelector('.header-inner');
  (header || document.body).append(trigger);
  if (!header) trigger.classList.add('site-search-trigger--floating');

  const dialog = document.createElement('dialog');
  dialog.className = 'site-search-dialog';
  dialog.setAttribute('aria-labelledby', 'site-search-title');
  dialog.innerHTML = `
    <div class="site-search-top">
      <h2 id="site-search-title">Поиск по сайту</h2>
      <button type="button" class="site-search-close" aria-label="Закрыть поиск">✕</button>
    </div>
    <label for="site-search-input">Текст, название или формула</label>
    <input id="site-search-input" type="search" placeholder="Например: прогиб, σ, W_x, \\\\sigma" autocomplete="off" maxlength="200">
    <p class="site-search-hint">Поиск по методичке, расчётам и нормативам. Формулы можно вводить символами или в LaTeX. Ctrl / ⌘ + K — открыть, Esc — закрыть.</p>
    <p class="site-search-status" role="status" aria-live="polite"></p>
    <ol class="site-search-results"></ol>`;
  document.body.append(dialog);
  const input = dialog.querySelector('input');
  const status = dialog.querySelector('.site-search-status');
  const results = dialog.querySelector('ol');
  let index;
  let pending;
  let timer;
  let searchVersion = 0;

  function contains(text, term) {
    // A one-letter variable must not match an unrelated word or LaTeX command.
    return term.length === 1 ? text.split(' ').includes(term) : text.includes(term);
  }

  async function loadIndex() {
    if (!pending) {
      pending = new Promise((resolve, reject) => {
        if (Array.isArray(window.siteSearchIndex)) {
          resolve(window.siteSearchIndex);
          return;
        }
        const script = document.createElement('script');
        script.src = new URL('js/search-index.js', root).href;
        script.onload = () => {
          script.remove();
          if (Array.isArray(window.siteSearchIndex)) resolve(window.siteSearchIndex);
          else reject(new Error('Invalid search index'));
        };
        script.onerror = () => {
          script.remove();
          reject(new Error('Search index unavailable'));
        };
        document.head.append(script);
      }).then(entries => {
        index = entries.map(entry => ({
          ...entry,
          titleKey: normalize(entry.title),
          headingKey: normalize(entry.heading),
          textKey: normalize(entry.text)
        }));
      }).catch(error => {
        pending = null;
        throw error;
      });
    }
    return pending;
  }

  function excerpt(text, terms) {
    // Keep original notation in previews rather than displaying normalized formulas.
    const words = text.split(/\s+/);
    const hit = words.findIndex(word => terms.some(term => normalize(word).includes(term)));
    const start = Math.max(0, hit - 12);
    return (start ? '… ' : '') + words.slice(start, start + 65).join(' ')
      + (words.length > start + 65 ? ' …' : '');
  }

  async function search() {
    const version = ++searchVersion;
    const query = normalize(input.value);
    results.replaceChildren();
    if (!query) {
      status.textContent = 'Введите текст или обозначение из формулы.';
      return;
    }
    status.textContent = 'Поиск…';
    try {
      await loadIndex();
    } catch (error) {
      if (version === searchVersion && normalize(input.value) === query) {
        status.textContent = 'Не удалось загрузить индекс поиска. Обновите страницу и убедитесь, что файл js/search-index.js опубликован вместе с сайтом.';
        console.error('Не удалось загрузить индекс поиска:', error);
      }
      return;
    }
    if (version !== searchVersion || normalize(input.value) !== query) return;
    const terms = [...new Set(query.split(' '))];
    const matches = index.map(entry => {
      const combined = `${entry.titleKey} ${entry.headingKey} ${entry.textKey}`;
      if (!terms.every(term => contains(combined, term))) return null;
      const score = terms.reduce((sum, term) => sum
        + (contains(entry.headingKey, term) ? 8 : 0)
        + (contains(entry.titleKey, term) ? 4 : 0), 0)
        + (entry.textKey.includes(query) ? 3 : 0);
      return { entry, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    status.textContent = matches.length
      ? `Найдено разделов: ${matches.length}${matches.length > 50 ? '. Показаны первые 50 — уточните запрос.' : ''}`
      : 'Ничего не найдено. Попробуйте другое название или обозначение.';
    for (const { entry } of matches.slice(0, 50)) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = new URL(entry.url, root).href;
      link.textContent = entry.heading || entry.title;
      link.addEventListener('click', () => dialog.close());
      const title = document.createElement('small');
      title.textContent = entry.title;
      const preview = document.createElement('p');
      preview.textContent = excerpt(entry.text, terms);
      item.append(link, title, preview);
      results.append(item);
    }
  }

  trigger.addEventListener('click', () => {
    dialog.showModal();
    input.focus();
    search();
  });
  dialog.querySelector('.site-search-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right
        || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => trigger.focus());
  input.addEventListener('input', () => {
    clearTimeout(timer);
    ++searchVersion;
    results.replaceChildren();
    timer = setTimeout(search, 150);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      results.querySelector('a')?.focus();
    }
    if (event.key === 'Enter') results.querySelector('a')?.click();
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else trigger.click();
    }
  });
})();
