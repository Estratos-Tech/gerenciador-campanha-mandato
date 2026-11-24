import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { AmendmentsView } from "../../app/amendments-view";
import { control } from "./amendment-report-dialog-mocks";
import "../../app/globals.css";
Object.assign(window, { __amendmentsReview: control });
function Fixture() {
  const [tenant, setTenant] = useState("tenant-fixture-a");
  const [visible, setVisible] = useState(true);
  Object.assign(window, { __setTenant: setTenant, __setAmendmentsVisible: setVisible });
  return (
    <div style={{ margin: "0 auto", maxWidth: 1368 }}>
      {visible && (
        <AmendmentsView
          key={tenant}
          tenantId={tenant}
          defaultName="Parlamentar fictício"
          cacheUserId="usuario-fixture"
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
