import { useMemo, useRef, useState, useEffect } from "react";
import { Landmark, UserRound, CheckCircle } from "lucide-react";
import { createTestPublicIntakeSource } from "../../app/stitch-test/office-source";
import { Button, Input, stitchColorVariables } from "./ui";
import { Tag } from "./layout";
import { StitchPageLoading } from "../../components/stitch/components";
import { failure } from "../../lib/mandato-workbench";
export function PublicIntakePage({ token }: { token: string }) {
  const source = useMemo(() => createTestPublicIntakeSource(), []),
    [form, setForm] = useState<Awaited<ReturnType<typeof source.getPublicForm>> | null>(null),
    [error, setError] = useState(""),
    [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [service, setService] = useState(false),
    [whatsapp, setWhatsapp] = useState(false),
    [mail, setMail] = useState(false),
    [busy, setBusy] = useState(false),
    [management, setManagement] = useState(""),
    [withdrawn, setWithdrawn] = useState(false),
    [message, setMessage] = useState(""),
    [uncertain, setUncertain] = useState(false);
  const pending = useRef<Parameters<typeof source.submit>[0] | null>(null);
  useEffect(() => {
    let live = true;
    source
      .getPublicForm(token)
      .then((v) => {
        if (live) setForm(v);
      })
      .catch(() => {
        if (live) setError("Este link de atendimento está indisponível ou expirou.");
      });
    return () => {
      live = false;
    };
  }, [source, token]);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    const work = pending.current ?? {
      token,
      submissionId: crypto.randomUUID(),
      name: name.trim(),
      ...(phone ? { phone: phone.trim() } : {}),
      ...(email ? { email: email.trim() } : {}),
      consentVersion: "intake_v1" as const,
      consents: { service, whatsapp, email: mail },
    };
    pending.current = work;
    try {
      const v = await source.submit(work);
      if (!["received", "withdrawn"].includes(v.status) || typeof v.managementToken !== "string")
        throw Error();
      setManagement(v.managementToken);
      setWithdrawn(v.status === "withdrawn");
      setUncertain(false);
      setMessage("Pedido recebido na prévia TEST. Nenhuma mensagem foi enviada.");
    } catch (e) {
      const f = failure(e);
      setError(f.message);
      setUncertain(f.ambiguous);
      if (!f.ambiguous) pending.current = null;
    } finally {
      setBusy(false);
    }
  }
  async function negative(withdraw: boolean) {
    setBusy(true);
    try {
      if (withdraw) {
        await source.withdraw(management);
        setWithdrawn(true);
        setName("");
        setPhone("");
        setEmail("");
        setMessage("Pedido retirado nesta simulação.");
      } else {
        await source.revokeConsent(management, ["whatsapp", "email"]);
        setWhatsapp(false);
        setMail(false);
        setMessage("Autorizações opcionais revogadas nesta simulação.");
      }
    } catch (e) {
      setError(failure(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sp-suite sp-public-page" style={stitchColorVariables}>
      <main className="sp-public-registration sp-public-intake">
        <header className="sp-public-registration-brand">
          <span className="sp-public-registration-mark">
            <Landmark aria-hidden="true" />
          </span>
          <div>
            <strong>Mandato Prime</strong>
            <small>Canal de atendimento do gabinete</small>
          </div>
        </header>
        <section className="sp-console-panel sp-intake-identity">
          <span className="sp-portrait">
            <UserRound aria-hidden="true" />
          </span>
          <h1>Fale com o Gabinete</h1>
          <p>Atendimento pela credencial do assessor</p>
          <Tag>Origem resolvida pelo serviço</Tag>
        </section>
        {error && <p role="alert">{error}</p>}
        {!form && !error && <StitchPageLoading size="compact" label="Verificando credencial…" />}
        {form && !management && (
          <form
            className="sp-console-panel sp-public-registration-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div>
              <h2>Seus dados para atendimento</h2>
              <p className="sp-field-hint">
                Informe seu nome e ao menos um contato. Prévia TEST com dados sintéticos.
              </p>
            </div>
            <fieldset disabled={busy || uncertain}>
              <label>
                Nome
                <Input
                  required
                  maxLength={200}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Telefone
                <Input
                  type="tel"
                  pattern={"\\+?[0-9]{10,15}"}
                  maxLength={16}
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => {
                    const value = e.target.value.replace(/[^+\d]/g, "");
                    setPhone(value);
                    if (!value) setWhatsapp(false);
                  }}
                />
              </label>
              <label>
                E-mail
                <Input
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (!e.target.value) setMail(false);
                  }}
                />
              </label>
            </fieldset>
            <fieldset className="sp-public-registration-consents" disabled={busy || uncertain}>
              <legend>Autorizações</legend>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={service}
                  onChange={(e) => setService(e.target.checked)}
                />
                <span>{form.consentPolicy.service}</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={!phone}
                  checked={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.checked)}
                />
                <span>{form.consentPolicy.whatsapp}</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={!email}
                  checked={mail}
                  onChange={(e) => setMail(e.target.checked)}
                />
                <span>{form.consentPolicy.email}</span>
              </label>
            </fieldset>
            <Button
              className="sp-console-primary"
              type="submit"
              disabled={busy || !name.trim() || !service || !(phone || email)}
            >
              {uncertain ? "Repetir mesmo pedido" : "Enviar pedido"}
            </Button>
            <small>
              Pedido não verifica identidade nem inicia conversa automática por WhatsApp.
            </small>
          </form>
        )}
        {management && (
          <section className="sp-console-panel sp-stack">
            <CheckCircle aria-hidden="true" />
            <h2>{withdrawn ? "Pedido retirado" : "Pedido recebido em TEST"}</h2>
            <p>{message}</p>
            {!withdrawn && (
              <>
                <Button disabled={busy} onClick={() => void negative(false)}>
                  Revogar autorizações opcionais
                </Button>
                <Button disabled={busy} onClick={() => void negative(true)}>
                  Retirar pedido
                </Button>
              </>
            )}
          </section>
        )}
        <footer className="sp-public-registration-footer">
          Prévia sintética · consentimentos independentes · nenhum envio real
        </footer>
      </main>
    </div>
  );
}
