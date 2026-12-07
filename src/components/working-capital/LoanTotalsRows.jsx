import { fmtAmount } from "@/lib/loanSchedule";

const cell = "border border-ink px-1.5 py-1 text-right whitespace-nowrap tabular-nums";

export default function LoanTotalsRows({ label, rows, months, grand = false }) {
  const sum = (key) => rows.reduce((s, r) => s + r[key], 0);
  const monthSum = (month, key) => rows.reduce((s, r) => s + (r.schedule[month].closed ? 0 : r.schedule[month][key]), 0);
  const bg = grand ? "bg-yellow-300" : "bg-muted";
  const principal = sum("principalTotal");
  const interest = sum("interestTotal");

  return (
    <>
      <tr className={`font-bold ${bg}`}>
        <td className={`border border-ink px-1.5 py-1 uppercase whitespace-nowrap sticky left-0 ${bg}`}>{label}</td>
        <td className={cell}>{fmtAmount(sum("loanAmount"))}</td>
        <td className={cell} colSpan={3} />
        <td className={cell}>{fmtAmount(sum("outstanding"))}</td>
        <td className={cell}>{fmtAmount(sum("balanceEnd"))}</td>
        <td className={cell}>{fmtAmount(sum("interestPaid"))}</td>
        <td className={cell}>{fmtAmount(principal + interest)}</td>
        {months.map((m) => (
          <td key={m} className={cell}>{fmtAmount(monthSum(m, "principalComponent") + monthSum(m, "interestComponent"))}</td>
        ))}
      </tr>
      {[
        { label: "Total Principal", key: "principalComponent", total: principal },
        { label: "Total Interest", key: "interestComponent", total: interest },
      ].map((line) => (
        <tr key={line.key} className="font-bold bg-paper">
          <td className="border border-ink px-1.5 py-1 uppercase whitespace-nowrap sticky left-0 bg-paper">
            {grand ? `Grand ${line.label}` : line.label}
          </td>
          <td className={cell} colSpan={7} />
          <td className={cell}>{fmtAmount(line.total)}</td>
          {months.map((m) => (
            <td key={m} className={cell}>{fmtAmount(monthSum(m, line.key))}</td>
          ))}
        </tr>
      ))}
    </>
  );
}