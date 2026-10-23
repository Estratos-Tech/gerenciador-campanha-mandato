import type { Workbook } from "exceljs";
import type { CampaignExpense, FuelEntry } from "./campaign-types";

// Uma linha de despesa e, quando necessário, linhas de pagamento sem repetir o gasto.
export function fillAccountantWorkbook(workbook: Workbook, expenses: CampaignExpense[], fuelEntries: FuelEntry[], year: number) {
 const sheet = workbook.addWorksheet("Lançamentos");
      const headers = [
        "Identificador", "Tipo lançamento", "Tipo de Fornecedor", "Pessoa CPF/CNPJ", "Pessoa",
        "Tipo de Documento", "Descrição", "Número Documento", "Data Emissão/Contratação",
        "Valor total do Documento", "Descrição do Gasto", "SPCA - Descrição do Gasto", "Valor do Gasto",
        "Descrição Resumida", "Data Pagamento", "Fonte Recurso", "Natureza Recurso", "Forma de Pagamento",
        "Tipo de Transfêrencia", "Conta Bancária", "Nº Doc. Do Extrato Bancário", "Nº Doc. Pagamento",
        "Valor do Documento de Pagamento", "Quantidade", "Valor do Item", "Nome do Beneficiário",
        "Cargo/Vinculo Partido", "Finalidade", "Recibo Doação", "CPF do Presidente",
        "Título de Eleitor do Presidente", "Senha do Presidente", "Prestador de Contas", "Ano Exercício",
        "Comprovante", "Banco", "Agencia", "DigitoAgencia", "ContaCorrente", "DigitoContaCorrente",
      ];
      sheet.addRow(headers);
      const baseRow = (values: Partial<Record<(typeof headers)[number], unknown>>) =>
        headers.map((header) => values[header] ?? "");
      expenses.filter(item => item.status !== "canceled" && item.status !== "planned" && !item.isBudgetEnvelope).forEach((item, index) => {
        const expenseValues = {
          Identificador: item.accountingIdentifier || `DESPESA-${String(index + 1).padStart(3, "0")}`,
          "Tipo lançamento": "Despesa",
          "Tipo de Fornecedor": item.partyType === "PJ" ? "Pessoa Jurídica" : "Pessoa Física",
          "Pessoa CPF/CNPJ": item.cpfCnpj || "",
          Pessoa: item.supplier || item.description,
          "Tipo de Documento": item.invoiceNumber ? "Nota Fiscal" : "Contrato",
          Descrição: item.description,
          "Número Documento": item.invoiceNumber || "",
          "Data Emissão/Contratação": "",
          "Valor total do Documento": Number(item.totalValue || 0),
          "Descrição do Gasto": item.category,
          "Valor do Gasto": Number(item.totalValue || 0),
          "Descrição Resumida": item.description,
          "Data Pagamento": item.paymentDate || "",
          "Fonte Recurso": "Outros Recursos",
          "Natureza Recurso": "Financeiro",
          "Forma de Pagamento": item.paymentMethod || "",
          "Nº Doc. Pagamento": item.bankDocument || "",
          "Valor do Documento de Pagamento": item.status === "paid" ? Number(item.totalValue || 0) : "",
          Quantidade: Number(item.quantity || 1),
          "Valor do Item": Number(item.unitValue || item.totalValue || 0),
          "Nome do Beneficiário": item.supplier || "",
          Finalidade: item.notes || "",
          "Ano Exercício": year,
          Comprovante: item.receiptUrl || "",
        };
        sheet.addRow(baseRow(expenseValues));
        [
          [1, item.phase1Paid, item.phase1Value],
          [2, item.phase2Paid, item.phase2Value],
        ].forEach(([phase, paid, value]) => {
          if (item.status === "paid" || !paid || !Number(value || 0)) return;
          sheet.addRow(baseRow({
            ...expenseValues,
            Identificador: `${expenseValues.Identificador}-P${phase}`,
            "Tipo lançamento": "Pagamento Parcela",
            "Valor total do Documento": "",
            "Valor do Gasto": "",
            Quantidade: "",
            "Valor do Item": "",
            "Descrição Resumida": `${phase}ª parcela — ${item.description}`,
            "Data Pagamento": item.paymentDate || "",
            "Valor do Documento de Pagamento": Number(value),
          }));
        });
      });
      fuelEntries.forEach((item, index) => {
        const identifier = item.accountingIdentifier || `COMBUSTIVEL-${String(index + 1).padStart(3, "0")}`;
        const fuelValues = {
          Identificador: identifier,
          "Tipo lançamento": "Despesa",
          "Tipo de Fornecedor": item.stationCnpj ? "Pessoa Jurídica" : "",
          "Pessoa CPF/CNPJ": item.stationCnpj || "",
          Pessoa: item.stationName || "Posto não identificado",
          "Tipo de Documento": "Cupom/nota fiscal",
          Descrição: "Abastecimento de combustível",
          "Número Documento": item.invoiceNumber || "",
          "Data Emissão/Contratação": item.date || "",
          "Valor total do Documento": Number(item.totalValue || 0),
          "Descrição do Gasto": "Combustível",
          "Valor do Gasto": Number(item.totalValue || 0),
          "Descrição Resumida": `Combustível — ${item.stationName || "Posto não identificado"}`,
          "Data Pagamento": item.date || "",
          "Fonte Recurso": "Outros Recursos",
          "Natureza Recurso": "Financeiro",
          "Forma de Pagamento": item.paymentMethod || "",
          "Nº Doc. Pagamento": item.bankDocument || "",
          Quantidade: 1,
          "Valor do Item": Number(item.totalValue || 0),
          "Nome do Beneficiário": item.stationName || "",
          Finalidade: item.notes || "",
          "Ano Exercício": year,
          Comprovante: item.receiptUrl || "",
        };
        sheet.addRow(baseRow(fuelValues));
        sheet.addRow(baseRow({
          ...fuelValues,
          Identificador: `${identifier}-P${item.phase || "1"}`,
          "Tipo lançamento": "Pagamento Parcela",
            "Valor total do Documento": "",
            "Valor do Gasto": "",
            Quantidade: "",
            "Valor do Item": "",
          "Descrição Resumida": `${item.phase || "1"}ª parcela — Combustível — ${item.stationName || "Posto não identificado"}`,
          "Valor do Documento de Pagamento": Number(item.totalValue || 0),
        }));
      });
      sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12377A" } };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
      sheet.columns.forEach((column, index) => {
        column.width = Math.min(38, Math.max(14, headers[index].length + 2));
        if ([9, 14].includes(index)) column.numFmt = "dd/mm/yyyy";
        if ([9, 12, 22, 24].includes(index)) column.numFmt = 'R$ #,##0.00';
      });

 return sheet;
}
