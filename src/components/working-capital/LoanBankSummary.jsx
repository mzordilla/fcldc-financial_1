import { fmtAmount } from "@/lib/loanSchedule";

const cell = "border border-ink px-2 py-0.5 text-right whitespace-nowrap tabular-nums";

// Outstanding and granted amounts per bank, like the summary block at the foot of the loan summary.
export default function LoanBankSummary({ rows }) {
  const banks = {};
  rows.forEach((r) => {
    const bank = (r.loan.creditor || "").split("-")[0].trim().toUpperCase();
    banks[bank] = banks[bank] || { outstanding: 0, granted: 0 };
    banks[bank].outstanding += r.outstanding;
    banks[bank].granted += r.loanAmount;
  });
  const list = Object.entries(banks);
  const totalOutstanding = list.reduce((s, [, b]) => s + b.outstanding, 0);
  const totalGranted = list.reduce((s, [, b]) => s + b.granted, 0);

  return (
    <table className="border-collapse text-[11px]">
      <thead>
        <tr className="font-bold uppercase">
          <th className="border border-ink px-2 py-1 text-left">Banks</th>
          <th className="border border-ink px-2 py-1">Loan Amount</th>
          <th className="border border-ink px-2 py-1">Percentage</th>
          <th className="border border-ink px-2 py-1">Granted Loan</th>
        </tr>
      </thead>
      <tbody>
        {list.map(([bank, b]) => (
          <tr key={bank}>
            <td className="border border-ink px-2 py-0.5 font-bold bg-yellow-300">{bank}</td>
            <td className={cell}>{fmtAmount(b.outstanding)}</td>
            <td className={cell}>{totalOutstanding ? ((b.outstanding / totalOutstanding) * 100).toFixed(2) : "0.00"}%</td>
            <td className={cell}>{fmtAmount(b.granted)}</td>
          </tr>
        ))}
        <tr className="font-bold">
          <td className="border border-ink px-2 py-1 uppercase">Total Amount</td>
          <td className={cell}>{fmtAmount(totalOutstanding)}</td>
          <td className={cell}>100.00%</td>
          <td className={cell}>{fmtAmount(totalGranted)}</td>
        </tr>
      </tbody>
    </table>
  );
}