import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthTemplate } from '@/components/prime/auth-template';
import type { MandatoSessionState } from '@/lib/mandato-session';

export function PasswordField({ disabled }: { disabled: boolean }) {
  const [show, setShow] = useState(false);
  return <div className="mp-field"><Label htmlFor="mp-password">Senha</Label>
    <div className="mp-password"><Input id="mp-password" name="password" required type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Sua senha" disabled={disabled} />
      <button type="button" className="mp-password-toggle" aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={show} onClick={() => setShow(!show)} disabled={disabled}>{show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>
    </div>
  </div>;
}

export function LoginForm({ busy, message, onSignIn }: { busy: boolean; message: string; onSignIn: (email: string, password: string) => void }) {
  return <form className="mp-login-form" aria-label="Acesso ao gabinete" aria-busy={busy} onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    onSignIn(String(data.get('email') || ''), String(data.get('password') || ''));
  }}>
    <div className="mp-field"><Label htmlFor="mp-email">E-mail</Label><Input id="mp-email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required placeholder="Seu e-mail de acesso" disabled={busy} /></div>
    <PasswordField disabled={busy} />
    {message && <p className="mp-feedback" role="alert">{message}</p>}
    <Button type="submit" className="mp-submit" disabled={busy}>{busy ? <><LoaderCircle className="mp-spinner" aria-hidden="true" />Entrando…</> : <>Entrar no gabinete<ArrowRight aria-hidden="true" /></>}</Button>
    <p className="mp-login-help">Precisa de ajuda com o acesso?<br />Fale com a administração do seu gabinete.</p>
  </form>;
}

export function LoginPage({ state, onSignIn, onRetry, onSignOut, homeUrl = '/' }: {
  state: MandatoSessionState;
  onSignIn: (email: string, password: string) => void;
  onRetry: () => void;
  onSignOut: () => void;
  homeUrl?: string;
}) {
  const feedback = useRef<HTMLDivElement>(null);
  const form = state.phase === 'signed-out' || state.phase === 'signing-in';
  const failure = state.phase === 'blocked' || state.phase === 'unavailable';
  useEffect(() => { if (failure) feedback.current?.focus(); }, [failure, state.message]);
  return <AuthTemplate homeUrl={homeUrl}>
    <section className="mp-auth-card" aria-labelledby="mp-login-title">
      <div className="mp-card-symbol" aria-hidden="true"><LockKeyhole /></div>
      <p className="mp-eyebrow">Área do gabinete</p>
      <h1 id="mp-login-title">Bom ter você aqui.</h1>
      <p className="mp-card-description">Entre para continuar a fazer a diferença.</p>
      {form ? <LoginForm busy={state.phase === 'signing-in'} message={state.message} onSignIn={onSignIn} /> :
        <div className="mp-session-feedback" ref={feedback} tabIndex={-1}>
          {failure ? <>
            <p className="mp-feedback" role="alert">{state.message}</p>
            <div className="mp-session-actions">{state.phase === 'unavailable' && state.uid && <Button className="mp-submit" onClick={onRetry}>Tentar novamente<ArrowRight aria-hidden="true" /></Button>}<Button variant="outline" className="mp-secondary" onClick={onSignOut}>Sair</Button></div>
          </> : <p role="status" className="mp-session-progress"><LoaderCircle className="mp-spinner" aria-hidden="true" />{state.message || (state.phase === 'restoring-session' ? 'Restaurando sua sessão…' : 'Verificando seu acesso…')}</p>}
        </div>}
      <div className="mp-card-security"><ShieldCheck aria-hidden="true" /><span>Acesso seguro e exclusivo da sua equipe.</span></div>
    </section>
  </AuthTemplate>;
}
