import { base44 } from "@/api/base44Client";

export function receivableBalance(receivable) {
  return (receivable?.amount || 0) - (receivable?.amount_paid || 0);
}

// Applies excess collection amounts onto other open billings of the same client.
// Each allocation becomes a payment entry on the target receivable.
export async function applyExcessToReceivables(allocations, { date, reference = "", note = "" }) {
  for (const { receivable, amount } of allocations) {
    const balance = receivableBalance(receivable);
    const applied = Math.min(amount || 0, balance);
    if (applied <= 0) continue;

    const newPaid = (receivable.amount_paid || 0) + applied;
    await base44.entities.Receivable.update(receivable.id, {
      amount_paid: newPaid,
      status: newPaid >= (receivable.amount || 0) ? "paid" : "partially_paid",
      payment_history: [
        ...(receivable.payment_history || []),
        {
          collection_date: date,
          amount: applied,
          reference,
          notes: note,
          is_excess_credit: true,
        },
      ],
    });
  }
}

// Clamps one allocation input so the total never exceeds the excess received
// and never exceeds the target billing's remaining balance.
export function clampAllocation(targets, allocations, excess, id, value) {
  const target = targets.find((t) => t.id === id);
  const others = targets.reduce(
    (sum, t) => (t.id === id ? sum : sum + (parseFloat(allocations[t.id]) || 0)),
    0
  );
  const max = Math.max(0, Math.min(receivableBalance(target), excess - others));
  const amount = Math.min(parseFloat(value) || 0, max);
  return { ...allocations, [id]: amount > 0 ? String(amount) : "" };
}

// Distributes the excess oldest billing first.
export function distributeExcess(targets, excess) {
  const next = {};
  let left = excess;
  targets.forEach((t) => {
    if (left <= 0) return;
    const amount = Math.min(left, receivableBalance(t));
    if (amount > 0) {
      next[t.id] = amount.toFixed(2);
      left -= amount;
    }
  });
  return next;
}