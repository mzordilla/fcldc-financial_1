import { differenceInMonths } from "date-fns";
import { getLoanBalance } from "@/lib/loanBalance";

export const fmtAmount = (n) =>
  (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const loanGroups = [
  { type: "equipment_financing", label: "Equipment" },
  { type: "mortgage", label: "Loan Investment" },
  { type: "credit_line", label: "PN Principal and Interest Payment" },
  { type: "loan", label: "Loan" },
  { type: "vendor_credit", label: "Vendor Credit" },
  { type: "other", label: "Other" },
];

export function loanTermLabel(loan) {
  const start = loan.loan_availed || loan.loan_granted;
  if (start && loan.due_date) return `${differenceInMonths(new Date(loan.due_date), new Date(start))} mos`;
  return loan.type === "credit_line" ? "Renewable" : "-";
}

// Builds one report row: the monthly principal/interest schedule plus the summary columns.
// The outstanding amount is the balance today, so only months after the current one reduce it.
export function buildLoanRow(loan, months, payments, startOverride, thisMonth) {
  const monthlyRate = (loan.interest_rate || 0) / 100 / 12;
  const outstanding = startOverride !== undefined ? Number(startOverride) || 0 : getLoanBalance(loan);
  const maturityMonth = loan.type === "credit_line" ? "" : (loan.due_date || "").slice(0, 7);
  const paidMonths = months.filter((m) => m <= thisMonth);
  let running = outstanding;
  const schedule = {};

  months.forEach((month) => {
    const existing = payments.find((p) => p.loan_id === loan.id && p.month === month);
    const expected = loan.monthly_payment || 0;
    const beginningBalance = running;
    const interestComponent = existing?.interest_component ?? Math.round(beginningBalance * monthlyRate);
    const principalComponent = Math.max(0, (existing?.actual_amount ?? expected) - interestComponent);
    const hasAmount = existing && (interestComponent || principalComponent);
    const closed = !hasAmount && (beginningBalance <= 0 || (maturityMonth && month > maturityMonth));
    if (month > thisMonth && !closed) running = Math.max(0, beginningBalance - principalComponent);
    schedule[month] = { existing, expected, interestComponent, principalComponent, endingBalance: running, closed };
  });

  const sum = (list, key) => list.reduce((s, m) => s + (schedule[m].closed ? 0 : schedule[m][key]), 0);

  return {
    loan,
    schedule,
    loanAmount: Number(loan.amount_granted || loan.total_amount) || 0,
    outstanding,
    balanceEnd: running,
    principalTotal: sum(months, "principalComponent"),
    interestTotal: sum(months, "interestComponent"),
    interestPaid: sum(paidMonths, "interestComponent"),
    paidOff: running <= 0,
  };
}