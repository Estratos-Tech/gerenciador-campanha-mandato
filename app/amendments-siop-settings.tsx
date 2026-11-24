import { useEffect, useState, type FormEvent } from "react";
import { requestAmendments } from "./amendments-client";
import type { Settings, State } from "./amendments-types";
import {
  cachedAmendmentsRead,
  clearAmendmentsCache,
  peekAmendmentsCache,
  writeAmendmentsCache,
} from "./amendments-dashboard-cache";

/** Configuration activation and the last collected source state are independent. */
export function siopActivationLabel(settings: Settings | null | undefined, status?: string) {
  if (settings === undefined) return status === "not_configured" ? "Retrato: não ativado" : null;
  if (!settings || settings.sourceMode !== "enriched") return "Complemento desativado";
  if (!settings.siopLoginStored && !settings.siopTokenStored) return "Acesso não cadastrado";
  if (!status || status === "not_configured") return "Acesso salvo · atualizar fontes";
  return null;
}

/** Only presence flags and revision return from the existing encrypted configuration. */
export function AmendmentsSiopSettings({
  tenantId,
  cacheUserId,
  year,
  onChanged,
  onSettings,
}: {
  tenantId: string;
  cacheUserId?: string;
  year: number | null;
  onChanged: () => void;
  onSettings?: (settings: Settings | null | undefined) => void;
}) {
  const cacheOwner = cacheUserId || "preview";
  const cacheScope = [cacheOwner, tenantId] as const;
  const cachedState = peekAmendmentsCache<State>("state", cacheScope);
  const [open, setOpen] = useState(false),
    [settings, setSettings] = useState<Settings | null>(cachedState?.settings || null);
  const [loaded, setLoaded] = useState(!!cachedState),
    [loading, setLoading] = useState(false),
    [retry, setRetry] = useState(0);
  const [mode, setMode] = useState<"public" | "enriched">("public"),
    [method, setMethod] = useState<"login" | "token">("login");
  const [cpf, setCpf] = useState(""),
    [password, setPassword] = useState(""),
    [token, setToken] = useState("");
  const [busy, setBusy] = useState<"save" | "sync" | "">(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const clear = () => {
    setCpf("");
    setPassword("");
    setToken("");
  };
  useEffect(() => {
    let active = true;
    const immediate = peekAmendmentsCache<State>("state", [cacheOwner, tenantId]);
    setLoading(!immediate);
    setLoaded(!!immediate);
    setError("");
    setMessage("");
    void cachedAmendmentsRead("state", [cacheOwner, tenantId], async () => {
      const { data } = await requestAmendments<State>(tenantId, "state");
      return data;
    })
      .then((data) => {
        if (!active) return;
        setSettings(data.settings);
        onSettings?.(data.settings);
        setMode(data.settings?.sourceMode || "public");
        setMethod(
          data.settings?.siopTokenStored && !data.settings.siopLoginStored ? "token" : "login",
        );
        setLoaded(true);
      })
      .catch(() => {
        if (active) {
          onSettings?.(undefined);
          setError("Não foi possível carregar a configuração. Tente novamente.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId, open, retry, onSettings]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!loaded || busy) return;
    setError("");
    setMessage("");
    const values: Record<string, unknown> = { sourceMode: mode };
    if (mode === "enriched") {
      if (method === "token") {
        if (!token.trim() && !settings?.siopTokenStored) {
          setError("Informe um token do SIOP.");
          return;
        }
        if (token.trim()) values.siopToken = token.trim();
        // The backend prioritizes login; selecting token must replace that method explicitly.
        values.clear_siopLogin = true;
      } else {
        if (
          (!settings?.siopLoginStored && (!cpf.trim() || !password)) ||
          (cpf.trim() && !password)
        ) {
          setError("Informe CPF e senha juntos para cadastrar ou substituir o acesso.");
          return;
        }
        if (cpf.trim()) values.siopCpf = cpf.trim();
        if (password) values.siopPassword = password;
      }
    }
    setBusy("save");
    try {
      const { data } = await requestAmendments<State>(tenantId, "save", {
        version: settings?.version || "",
        values,
      });
      writeAmendmentsCache("state", [cacheOwner, tenantId], data);
      setSettings(data.settings);
      onSettings?.(data.settings);
      clear();
      setMessage(
        mode === "public"
          ? "Configuração salva. A coleta permanece pública."
          : "Configuração salva. Atualize as fontes para consultar o SIOP.",
      );
      onChanged();
    } catch {
      setError(
        "Não foi possível salvar. Confira os dados e recarregue a configuração antes de tentar novamente.",
      );
    } finally {
      setBusy("");
    }
  }
  const unsaved =
    mode !== (settings?.sourceMode || "public") ||
    !!cpf ||
    !!password ||
    !!token ||
    (mode === "enriched" &&
      (method === "token" ? !!settings?.siopLoginStored : !settings?.siopLoginStored));
  async function sync() {
    if (!year || busy || unsaved) return;
    setBusy("sync");
    setError("");
    setMessage("");
    try {
      const { data } = await requestAmendments<State>(tenantId, "sync", { year });
      writeAmendmentsCache("state", [cacheOwner, tenantId], data);
      setSettings(data.settings);
      onSettings?.(data.settings);
      setMessage("Consulta concluída. Confira a cobertura e a posição publicadas pelas fontes.");
      onChanged();
    } catch {
      setError(
        "Não foi possível atualizar todas as fontes. O último retrato permanece disponível.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <details
      className="siop-settings"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) clear();
      }}
    >
      <summary>SIOP · configurar acesso</summary>
      <div className="siop-settings-body">
        <p>
          Complemente as fontes públicas com seu acesso ao SIOP. As credenciais são protegidas no
          backend deste tenant.
        </p>
        {loading && (
          <div className="siop-settings-skeleton" data-loading-skeleton="siop">
            <p className="sr-only" role="status">
              Carregando configuração…
            </p>
            <span className="loading-skeleton line siop-field-line" aria-hidden="true" />
            <span className="loading-skeleton line siop-field-line" aria-hidden="true" />
            <span className="loading-skeleton line siop-action-line" aria-hidden="true" />
          </div>
        )}
        {error && (
          <p className="error-state" role="alert">
            {error}{" "}
            <button
              type="button"
              className="ghost-button"
              disabled={!!busy || loading}
              onClick={() => {
                clearAmendmentsCache("state", [cacheOwner, tenantId]);
                setRetry((value) => value + 1);
              }}
            >
              Recarregar configuração
            </button>
          </p>
        )}
        {loaded && (
          <form onSubmit={(event) => void save(event)} autoComplete="off">
            <fieldset disabled={loading || !!busy}>
              <div className="siop-settings-fields">
                <label>
                  Coleta
                  <select
                    className="filter"
                    aria-label="Coleta"
                    value={mode}
                    onChange={(event) => {
                      setMode(event.target.value as "public" | "enriched");
                      clear();
                      setMessage("");
                    }}
                  >
                    <option value="public">Fontes públicas</option>
                    <option value="enriched">Fontes públicas + SIOP</option>
                  </select>
                </label>
                {mode === "enriched" && (
                  <label>
                    Forma de acesso
                    <select
                      className="filter"
                      aria-label="Forma de acesso"
                      value={method}
                      onChange={(event) => {
                        setMethod(event.target.value as "login" | "token");
                        clear();
                        setMessage("");
                      }}
                    >
                      <option value="login">CPF e senha</option>
                      <option value="token">Token SIOP</option>
                    </select>
                  </label>
                )}
              </div>
              {mode === "enriched" &&
                (method === "login" ? (
                  <div className="siop-settings-fields">
                    <label>
                      CPF SIOP
                      <input
                        className="filter"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={14}
                        value={cpf}
                        placeholder={settings?.siopLoginStored ? "•••••••••••" : "Informe o CPF"}
                        onChange={(event) => setCpf(event.target.value)}
                      />
                    </label>
                    <label>
                      Senha SIOP
                      <input
                        className="filter"
                        type="password"
                        autoComplete="new-password"
                        maxLength={256}
                        value={password}
                        placeholder={settings?.siopLoginStored ? "••••••••" : "Informe a senha"}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </label>
                  </div>
                ) : (
                  <label className="siop-token-label">
                    Token SIOP
                    <input
                      className="filter"
                      type="password"
                      autoComplete="new-password"
                      maxLength={12000}
                      value={token}
                      placeholder={settings?.siopTokenStored ? "••••••••" : "Informe o token"}
                      onChange={(event) => setToken(event.target.value)}
                    />
                  </label>
                ))}
              <p className="siop-settings-note">
                {mode === "public"
                  ? "O acesso salvo é preservado e fica desativado na coleta pública."
                  : method === "login"
                    ? settings?.siopLoginStored
                      ? "CPF e senha já cadastrados. Deixe os campos vazios para mantê-los."
                      : "Informe o acesso usado no SIOP."
                    : settings?.siopTokenStored
                      ? "Token já cadastrado. Deixe vazio para mantê-lo. Salvar este modo substitui o acesso por CPF e senha."
                      : "Salvar o token substitui o acesso por CPF e senha, se houver."}
              </p>
              <div className="filters">
                <button type="submit" className="ghost-button">
                  {busy === "save" ? "Salvando…" : "Salvar configuração SIOP"}
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={!year || unsaved}
                  onClick={() => void sync()}
                >
                  {busy === "sync" ? "Atualizando fontes…" : "Atualizar fontes"}
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
