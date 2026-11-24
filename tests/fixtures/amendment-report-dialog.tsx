import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { AmendmentsView } from "../../app/amendments-view";
import { control } from "./amendment-report-dialog-mocks";
import "../../app/globals.css";
Object.assign(window, { __dialogReview: control });
function Fixture() {
  const [tenant, setTenant] = useState("tenant-fixture-a");
  Object.assign(window, { __dialogTenant: setTenant });
  return (
    <main style={{ maxWidth: 1360, margin: "auto", padding: 16 }}>
      <p>Ensaio de regressão · dados fictícios · nenhuma consulta ou escrita remota.</p>
      <AmendmentsView
        tenantId={tenant}
        defaultName="Parlamentar fictício"
        defaultAuthorCode="9999"
        cacheUserId="usuario-fixture"
      />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
