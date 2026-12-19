import { base44 } from "@/api/base44Client";

export function receivableBalance(receivable) {
  return (receivable?.amount || 0) - (receivable?.amount_paid || 0);
}

// Applies excess collection amounts onto other open billings of the same client.
// Each allocation becomes a payment entry on the target receivable.
// Bank account the billing's latest real collection was deposited to ("" when still undeposited).
export function sourceBank(receivable) {
  const last = [...(receivable?.payment_history || [])].reverse().find((h) => !h.is_advance_payment && !h.is_excess_credit);
  return last?.bank_account_id || "";
}

// bankAccountId is where the excess money was already deposited, so it is not counted again as undeposited.
export async function applyExcessToReceivables(allocations, { date, reference = "", note = "", bankAccountId = "" }) {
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
          bank_account_id: bankAccountId,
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

// Amount collected beyond the billing amount itself.
export function overpaidAmount(receivable) {
  return Math.max(0, (receivable?.amount_paid || 0) - (receivable?.amount || 0));
}

// Total credit the client still holds on this billing (over-collection + stored credit).
export function availableCredit(receivable) {
  return (receivable?.unapplied_credit || 0) + overpaidAmount(receivable);
}

// Applies a client's existing credit onto chosen open billings.
// The credit is drawn from the billings that hold it, oldest-holding first.
export async function applyClientCredit({ sources, allocations, date, reference = "", note = "Excess credit" }) {
  const pool = sources
    .map((s) => ({ receivable: s, remaining: availableCredit(s), taken: 0 }))
    .filter((s) => s.remaining > 0);

  for (const { receivable, amount } of allocations) {
    const balance = receivableBalance(receivable);
    const applied = Math.min(amount || 0, balance);
    if (applied <= 0) continue;

    const from = [];
    let bankAccountId = "";
    let left = applied;
    for (const src of pool) {
      if (left <= 0) break;
      if (src.remaining <= 0) continue;
      const take = Math.min(src.remaining, left);
      src.remaining -= take;
      src.taken += take;
      left -= take;
      if (from.length === 0) bankAccountId = sourceBank(src.receivable);
      from.push(src.receivable.invoice_number || src.receivable.project_name || "credit");
    }
    if (left > 0) continue;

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
          notes: `${note} from ${[...new Set(from)].join(", ")}`,
          bank_account_id: bankAccountId,
          is_excess_credit: true,
        },
      ],
    });
  }

  for (const src of pool) {
    if (src.taken <= 0) continue;
    const r = src.receivable;
    let left = src.taken;
    const storedCredit = r.unapplied_credit || 0;
    const fromStored = Math.min(storedCredit, left);
    left -= fromStored;
    const updates = { unapplied_credit: storedCredit - fromStored };
    if (left > 0) {
      const cut = Math.min(overpaidAmount(r), left);
      const newPaid = (r.amount_paid || 0) - cut;
      updates.amount_paid = newPaid;
      updates.status = newPaid >= (r.amount || 0) ? "paid" : newPaid > 0 ? "partially_paid" : "outstanding";
    }
    await base44.entities.Receivable.update(r.id, updates);
  }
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