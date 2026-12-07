import { format } from "date-fns";
import EditableAmount from "./EditableAmount";
import { fmtAmount, loanTermLabel } from "@/lib/loanSchedule";

const cell = "border border-ink px-1.5 py-0.5 text-right whitespace-nowrap tabular-nums";
const lines = [
  { key: "principalComponent", label: "Principal", total: "principalTotal" },
  { key: "interestComponent", label: "Interest", total: "interestTotal" },
];

export default function LoanScheduleRows({ row, months, onSaveCell, onStartBalance }) {
  const { loan, schedule } = row;
  const tone = row.paidOff ? "bg-yellow-300 text-ink" : loan.type === "credit_line" ? "bg-paper text-blue-700" : "bg-paper text-orange-600";
  const name = `${loan.creditor}${loan.description ? ` (${loan.description})` : ""}`;

  return lines.map((line, idx) => (
    <tr key={line.key}>
      <td className={`border border-ink px-1.5 py-0.5 whitespace-nowrap font-bold italic uppercase sticky left-0 ${tone}`}>
        {name} {line.label}
      </td>
      {idx === 0 && (
        <>
          <td rowSpan={2} className={cell}>{fmtAmount(row.loanAmount)}</td>
          <td rowSpan={2} className={`${cell} text-center`}>{loan.interest_rate ? `${loan.interest_rate}%` : "-"}</td>
          <td rowSpan={2} className={`${cell} text-center`}>{loanTermLabel(loan)}</td>
          <td rowSpan={2} className={`${cell} text-center`}>{loan.due_date ? format(new Date(loan.due_date), "M/d/yyyy") : "-"}</td>
          <td rowSpan={2} className={`${cell} font-bold`}>
            <EditableAmount value={row.outstanding} onCommit={(v) => onStartBalance(loan.id, v)} />
          </td>
          <td rowSpan={2} className={`${cell} font-bold`}>{fmtAmount(row.balanceEnd)}</td>
          <td rowSpan={2} className={cell}>{fmtAmount(row.interestPaid)}</td>
        </>
      )}
      <td className={`${cell} font-bold ${row.paidOff ? "bg-yellow-300" : ""}`}>{fmtAmount(row[line.total])}</td>
      {months.map((month) => {
        const c = schedule[month];
        if (c.closed) return <td key={month} className="border border-ink bg-ink" />;
        return (
          <td key={month} className={`${cell} ${row.paidOff ? "bg-yellow-300" : ""}`}>
            <EditableAmount
              value={c[line.key]}
              onCommit={(v) => onSaveCell(row, month, line.key, v)}
              className={c.existing ? "text-purple-700" : ""}
            />
          </td>
        );
      })}
    </tr>
  ));
}