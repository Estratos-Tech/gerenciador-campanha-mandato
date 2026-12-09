export function initializeMandatoLanding(root: Document | ShadowRoot = document) {
const abort = new AbortController();
if (['mandato-prime-public.web.app', 'mandato-prime-public.firebaseapp.com'].includes(location.hostname)) {
  root.querySelectorAll<HTMLAnchorElement>('a[href="https://login.mandatoprime.com.br/"]').forEach((link) => {
    link.href = 'https://mandato-prime-login.web.app/';
  });
}

const tablist = root.querySelector<HTMLElement>('.dash-modules');

if (tablist) {
  const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map((tab) => root.getElementById(tab.getAttribute('aria-controls') ?? ''));

  function selectTab(index: number, focus = false) {
    tabs.forEach((tab, position) => {
      const selected = position === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = panels[position];
      if (panel) panel.hidden = !selected;
    });
    if (focus) tabs[index].focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index), { signal: abort.signal });
    tab.addEventListener('keydown', (event) => {
      let next: number;
      switch (event.key) {
        case 'ArrowLeft':
          next = (index + tabs.length - 1) % tabs.length;
          break;
        case 'ArrowRight':
          next = (index + 1) % tabs.length;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = tabs.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      selectTab(next, true);
    }, { signal: abort.signal });
  });
  tablist.hidden = false;
}

let reveal: IntersectionObserver | undefined;
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  reveal = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('reveal-active');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.12 });

  root.querySelectorAll('[data-reveal]').forEach((element) => reveal!.observe(element));
}

return () => { abort.abort(); reveal?.disconnect(); };
}

initializeMandatoLanding();
