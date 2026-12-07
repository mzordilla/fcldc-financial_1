import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { format, endOfMonth } from "date-fns";
import { Button } from "@/components/ui/button";
import { Maximize2, Minimize2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildLoanRow, loanGroups } from "@/lib/loanSchedule";
import LoanScheduleRows from "./LoanScheduleRows";
import LoanTotalsRows from "./LoanTotalsRows";
import LoanBankSummary from "./LoanBankSummary";

const th = "border border-ink px-1.5 py-1.5 text-[10px] font-bold uppercase text-center bg-paper";
const monthDate = (m) => new Date(`${m}-01T00:00:00`);

export default function LoanComparativeReport({ items }) {
  const queryClient = useQueryClient();
  const activeLoans = items.filter((l) => l.status === "active");
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(String(currentYear));
  const [startBalances, setStartBalances] = useState({});
  const [isFullPage, setIsFullPage] = useState(false);
  const yearOptions = [currentYear - 1, currentYear, currentYear + 1].map(String);

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`), [year]);
  const thisMonth = format(new Date(), "yyyy-MM");
  const paidMonths = months.filter((m) => m <= thisMonth);
  const asOfMonth = paidMonths[paidMonths.length - 1];

  const { data: payments = [] } = useQuery({
    queryKey: ["loan_payments"],
    queryFn: () => base44.entities.LoanPayment.list("-created_date", 5000),
  });

  const upsertMutation = useMutation({
    mutationFn: ({ existing, data }) =>
      existing ? base44.entities.LoanPayment.update(existing.id, data) : base44.entities.LoanPayment.create(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["loan_payments"] }),
  });

  const saveCell = (row, month, key, value) => {
    const c = row.schedule[month];
    const interest = key === "interestComponent" ? value : c.interestComponent;
    const principal = key === "principalComponent" ? value : Math.max(0, (c.existing?.actual_amount ?? c.expected) - interest);
    upsertMutation.mutate({
      existing: c.existing,
      data: {
        loan_id: row.loan.id,
        loan_creditor: row.loan.creditor,
        month,
        expected_amount: c.expected,
        actual_amount: interest + principal,
        interest_component: interest,
        principal_component: principal,
      },
    });
  };

  if (activeLoans.length === 0) return null;

  const rows = activeLoans.map((loan) => buildLoanRow(loan, months, payments, startBalances[loan.id], paidMonths));
  const groups = loanGroups
    .map((g) => ({ ...g, rows: rows.filter((r) => r.loan.type === g.type) }))
    .filter((g) => g.rows.length > 0);

  return (
    <div className={isFullPage ? "fixed inset-0 z-50 bg-card overflow-auto" : "bg-card rounded-2xl border border-border overflow-hidden"}>
      <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-4 sticky top-0 bg-card z-20">
        <div>
          <h2 className="text-lg font-bold text-foreground">Comparative Monthly Payments</h2>
          <p className="text-sm text-muted-foreground">Click any monthly principal or interest amount to correct it to the bank statement</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={() => setIsFullPage(!isFullPage)} title={isFullPage ? "Exit Full Page" : "Full Page View"}>
            {isFullPage ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      <div className="bg-paper text-ink p-4 space-y-4">
        <div className="text-center">
          <p className="text-sm font-bold uppercase">FCLARANANG GROUP OF COMPANIES PROJECTED LOAN PAYMENTS - CORRECTED TO BANK STATEMENTS</p>
          <p className="text-xs font-bold">For the month of {format(endOfMonth(monthDate(asOfMonth || months[11])), "MMMM d, yyyy")}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                <th className={`${th} text-left sticky left-0`}>Loan</th>
                <th className={th}>Loan Amount</th>
                <th className={th}>Interest Rate</th>
                <th className={th}>Loan Term</th>
                <th className={th}>Maturity Date</th>
                <th className={th}>Outstanding Amount</th>
                <th className={th}>Loan Balance Dec 31, {year}<br />After Payment of December</th>
                <th className={th}>Interest Paid{asOfMonth ? ` as of ${format(monthDate(asOfMonth), "MMM")}` : ""}</th>
                <th className={th}>Total Principal / Interest {year}</th>
                {months.map((m) => <th key={m} className={th}>{format(monthDate(m), "MMMM")}</th>)}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <React.Fragment key={group.type}>
                  <tr>
                    <td colSpan={months.length + 9} className="px-1.5 pt-3 pb-0.5 text-[10px] font-bold uppercase sticky left-0">{group.label}</td>
                  </tr>
                  {group.rows.map((row) => (
                    <LoanScheduleRows
                      key={row.loan.id}
                      row={row}
                      months={months}
                      onSaveCell={saveCell}
                      onStartBalance={(id, v) => setStartBalances((prev) => ({ ...prev, [id]: v }))}
                    />
                  ))}
                  <LoanTotalsRows label="Total" rows={group.rows} months={months} />
                </React.Fragment>
              ))}
              <tr><td colSpan={months.length + 9} className="h-3" /></tr>
              <LoanTotalsRows label="Monthly Loan & Related Payments" rows={rows} months={months} grand />
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-start gap-8">
          <table className="border-collapse text-[10px] font-bold uppercase">
            <tbody>
              <tr><td className="border border-ink px-2 py-0.5 italic text-blue-700">Blue text</td><td className="border border-ink px-2 py-0.5">Renewable</td></tr>
              <tr><td className="border border-ink px-2 py-0.5 italic text-orange-600">Orange text</td><td className="border border-ink px-2 py-0.5">Amortization</td></tr>
              <tr><td className="border border-ink px-2 py-0.5 italic text-purple-700">Purple text</td><td className="border border-ink px-2 py-0.5">Paid (recorded)</td></tr>
              <tr><td className="border border-ink px-2 py-0.5 bg-yellow-300">Yellow</td><td className="border border-ink px-2 py-0.5">Fully paid within the year</td></tr>
            </tbody>
          </table>
          <LoanBankSummary rows={rows} />
        </div>
      </div>
    </div>
  );
}