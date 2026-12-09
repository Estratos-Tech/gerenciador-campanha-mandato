import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Camera } from "lucide-react";
import { Button, Input, Hero, useOperation, OperationState } from "./ui";
import { Portrait, Tag, Unavailable } from "./layout";
import {
  offices,
  hasGrant,
  text,
  type ContractSource,
  type WorkbenchScope,
} from "../../lib/mandato-workbench";
export function NewLeaderPage({
  source,
  scope,
}: {
  source: ContractSource;
  scope: WorkbenchScope;
}) {
  const navigate = useNavigate(),
    [name, setName] = useState(""),
    [active, setActive] = useState(true),
    [office, setOffice] = useState(""),
    [party, setParty] = useState(""),
    [uf, setUf] = useState(""),
    [city, setCity] = useState(""),
    [code, setCode] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [review, setReview] = useState(false);
  const operation = useOperation(source, "political", (r) => {
    if (!text(r.resourceId, 200)) throw Error();
    navigate(`/political/perfil?leader=${encodeURIComponent(r.resourceId)}`);
  });
  const fields = {
    name: name.trim(),
    active,
    officeDeclared: office || null,
    partyDeclared: party || null,
    uf: uf || null,
    municipalityCodeDeclared: code || null,
    municipalityNameDeclared: city.trim() || null,
    ...(phone ? { phone } : {}),
    ...(email ? { email } : {}),
  };
  const locked = !hasGrant(scope, "politica.liderancas.write") || operation.locked || review;
  return (
    <>
      <Hero eyebrow="Atuação Política" title="Cadastro de Nova Liderança">
        Registre a identificação e a localidade declaradas para o acompanhamento do gabinete.
      </Hero>
      <form
        className="sp-leader-create sp-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (review) void operation.run({ action: "createLeader", fields });
          else setReview(true);
        }}
      >
        <fieldset className="sp-console-panel sp-stack" disabled={locked}>
          <h2>1. Identificação & Foto (Carômetro)</h2>
          <div className="sp-photo-placeholder">
            <Portrait name={name || "Nova Liderança"} />
            <div>
              <strong>Identificação no Carômetro</strong>
              <p>As iniciais identificam o cadastro. Foto ainda não disponível nesta etapa.</p>
            </div>
            <Button disabled>
              <Camera aria-hidden="true" />
              Enviar Foto
            </Button>
          </div>
          <div className="sp-work-form">
            <label>
              Nome da liderança
              <Input
                required
                maxLength={200}
                placeholder="Nome completo"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Cargo declarado
              <select
                aria-label="Cargo declarado"
                value={office}
                onChange={(e) => setOffice(e.target.value)}
              >
                <option value="">Não declarado</option>
                {Object.entries(offices).map(([id, label]) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Telefone declarado · opcional
              <Input
                type="tel"
                pattern={"\\+?[0-9]{10,15}"}
                maxLength={16}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            <label>
              E-mail declarado · opcional
              <Input
                type="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Partido declarado
              <Input
                maxLength={20}
                pattern="[A-Z0-9.\-]{1,20}"
                value={party}
                onChange={(e) => setParty(e.target.value.toUpperCase())}
              />
            </label>
          </div>
        </fieldset>
        <fieldset className="sp-console-panel sp-stack" disabled={locked}>
          <h2>2. Território, Organização & Pautas</h2>
          <div className="sp-work-form">
            <label>
              Município declarado
              <Input maxLength={120} value={city} onChange={(e) => setCity(e.target.value)} />
            </label>
            <label>
              UF declarada
              <select aria-label="UF declarada" value={uf} onChange={(e) => setUf(e.target.value)}>
                <option value="">Não declarada</option>
                {"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO"
                  .split(" ")
                  .map((v) => (
                    <option key={v}>{v}</option>
                  ))}
              </select>
            </label>
            <label>
              Código IBGE municipal
              <Input
                pattern="[0-9]{7}"
                maxLength={7}
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </label>
          </div>
          <Unavailable title="Organização e temas de atuação">
            Organização, pautas e detalhamento de “Outra atuação” aguardam campos próprios. A
            localidade é declarada.
          </Unavailable>
        </fieldset>
        <fieldset className="sp-console-panel sp-stack" disabled={locked}>
          <h2>3. Origem do Registro & Privacidade</h2>
          <div className="sp-work-form">
            <label>
              Origem
              <input className="stitch-input" readOnly value="Declaração do gabinete" />
            </label>
            <label className="sp-picker-option">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
              Relação ativa
            </label>
          </div>
          <p className="sp-field-hint">
            Tenant e origem de acesso são definidos pelo serviço. Este cadastro não cria conta de
            usuário nem autorização de mensagens.
          </p>
        </fieldset>
        {review && (
          <section className="sp-console-panel sp-stack" aria-label="Revisão do cadastro">
            <div className="sp-person">
              <Portrait name={name} />
              <div>
                <h2>{name}</h2>
                <p>
                  {office ? offices[office as keyof typeof offices] : "Cargo não declarado"} ·{" "}
                  {[city, uf].filter(Boolean).join(" / ") || "Localidade não declarada"}
                </p>
              </div>
              <Tag>Revise antes de confirmar</Tag>
            </div>
            <p className="sp-field-hint">
              Contatos opcionais ficam restritos à permissão de gestão. Confirme os dados declarados
              acima.
            </p>
          </section>
        )}
        <div className="sp-panel-actions">
          <Link className="stitch-button" to="/political/carometro">
            Cancelar
          </Link>
          {review && (
            <Button disabled={operation.locked} onClick={() => setReview(false)}>
              Voltar e corrigir
            </Button>
          )}
          <Button
            type="submit"
            className="sp-console-primary"
            disabled={
              !name.trim() || operation.locked || !hasGrant(scope, "politica.liderancas.write")
            }
          >
            {review ? "Confirmar cadastro" : "Revisar cadastro"}
          </Button>
        </div>
        <OperationState operation={operation} />
      </form>
    </>
  );
}
