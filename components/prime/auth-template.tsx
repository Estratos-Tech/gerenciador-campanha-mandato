import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowUpRight, Moon, Sun } from "lucide-react";
import { usePrimeTheme } from "./use-prime-theme";
import "./tokens.css";
import "./auth.css";
import "./focus.css";
import "./motion.css";
import { releaseControlSpring, releaseKeyboardSpring } from "./motion";

export function PrimeBrand({ href }: { href: string }) {
  return (
    <a className="mp-brand" href={href} aria-label="Mandato Prime, página inicial">
      <img src="/mandato-prime/simbolo-v2.png" alt="" width="44" height="44" />
      <span>
        mandato
        <span className="mp-brand-prime">
          prime<span className="mp-brand-dot">.</span>
        </span>
      </span>
    </a>
  );
}

export function ThemeSwitch({
  theme,
  onChange,
}: {
  theme: string;
  onChange: (theme: "light" | "dark") => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    const update = () => {
      const active = container.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if (!active) return;
      container.style.setProperty("--mp-switch-x", `${active.offsetLeft}px`);
      container.style.setProperty("--mp-switch-y", `${active.offsetTop}px`);
      container.style.setProperty("--mp-switch-width", `${active.offsetWidth}px`);
      container.style.setProperty("--mp-switch-height", `${active.offsetHeight}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    container.querySelectorAll("button").forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [theme]);
  return (
    <div ref={root} className="mp-theme-switch" role="group" aria-label="Tema de cores">
      <span className="mp-theme-indicator" aria-hidden="true" />
      <button type="button" aria-pressed={theme === "light"} onClick={() => onChange("light")}>
        <Sun aria-hidden="true" />
        Claro
      </button>
      <button type="button" aria-pressed={theme === "dark"} onClick={() => onChange("dark")}>
        <Moon aria-hidden="true" />
        Azul escuro
      </button>
    </div>
  );
}

/** Theme stays scoped to this template; existing screens keep their approved presentation. */
export function AuthTemplate({ children, homeUrl }: { children: ReactNode; homeUrl: string }) {
  const { theme, changeTheme } = usePrimeTheme();
  return (
    <main className="mp-theme mp-auth" data-mp-theme={theme}
      onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
      <header className="mp-auth-top">
        <PrimeBrand href={homeUrl} />
        <ThemeSwitch theme={theme} onChange={changeTheme} />
      </header>
      <div className="mp-auth-layout">
        <section className="mp-auth-story" aria-labelledby="mp-story-title">
          <p className="mp-eyebrow">
            <span /> Conexões que transformam
          </p>
          <h2 id="mp-story-title">
            Mais perto das pessoas.
            <br />
            <em>Mais longe com seu mandato.</em>
          </h2>
          <p className="mp-story-description">
            Um espaço para conectar sua equipe, organizar a atuação do gabinete e acompanhar o que
            importa.
          </p>
          <div className="mp-orbit" aria-hidden="true">
            <div className="mp-orbit-ring" />
            <div className="mp-orbit-ring mp-orbit-ring-two" />
            <div className="mp-orbit-ring mp-orbit-ring-three" />
            <div className="mp-orbit-sphere" />
            <span className="mp-orbit-point" />
            <span className="mp-orbit-point mp-orbit-point-two" />
          </div>
          <p className="mp-story-note">
            Pessoas, propósito e gestão.
            <br />
            <strong>No mesmo lugar.</strong>
          </p>
        </section>
        {children}
      </div>
      <footer className="mp-auth-footer">
        <span>Mandato Prime · Gestão com propósito.</span>
        <a href={homeUrl}>
          Conheça a plataforma <ArrowUpRight aria-hidden="true" />
        </a>
      </footer>
    </main>
  );
}
