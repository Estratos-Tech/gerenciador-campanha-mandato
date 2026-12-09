import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import html from './index.html?raw';
import css from './mandato-prime.css?raw';
import { initializeMandatoLanding } from './mandato-prime';

/** Reuse the existing public landing; isolate its CSS from the private shell. */
export function StitchLanding() {
  const host = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' });
    const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? '';
    root.innerHTML = `<style>:host{display:block;min-height:100vh}${css.replaceAll(':root', ':host').replace(/\bhtml\s*\{/g, ':host {').replace(/\bbody\s*\{/g, '.landing-document {')}</style><div class="landing-document">${body}</div>`;
    const dispose = initializeMandatoLanding(root);
    const onClick = (event: Event) => {
      const link = (event.target as Element).closest('a');
      if (!link || (event as MouseEvent).ctrlKey || (event as MouseEvent).metaKey ||
          (event as MouseEvent).shiftKey || (event as MouseEvent).altKey) return;
      const href = link.getAttribute('href');
      if (href === '/entrar' || href === '/') { event.preventDefault(); navigate(href); }
      else if (href?.startsWith('#')) {
        const target = root.getElementById(href.slice(1));
        if (target) { event.preventDefault(); target.scrollIntoView({ behavior: 'smooth' }); }
      }
    };
    root.addEventListener('click', onClick);
    return () => { dispose(); root.removeEventListener('click', onClick); };
  }, [navigate]);
  return <div ref={host} data-stitch-public-landing />;
}
