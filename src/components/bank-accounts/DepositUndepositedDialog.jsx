import { useState, useMemo } from "react";
import { format } from "date-fns";
import { base44 } from "@/api/base44Client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

const money = (n) => `₱${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

export default function DepositUndepositedDialog({ open, onOpenChange, receivables, advances = [], loans = [], bankAccounts, onDone }) {
  const [bankAccountId, setBankAccountId] = useState("");
  const [selected, setSelected] = useState({});
  const [amounts, setAmounts] = useState({});
  const [saving, setSaving] = useState(false);

  // Flatten all undeposited payment_history entries across receivables
  const entries = useMemo(() => {
    const list = [];
    receivables.forEach((rec) => {
      (rec.payment_history || []).forEach((payment, idx) => {
        if (!payment.is_advance_payment && (!payment.bank_account_id || payment.bank_account_id === "")) {
          list.push({
            key: `${rec.id}-${idx}`,
            receivableId: rec.id,
            entryIndex: idx,
            client_name: rec.client_name,
            invoice_number: rec.invoice_number,
            project_code: rec.project_code,
            amount: payment.amount || 0,
            collection_date: payment.collection_date,
            reference: payment.reference,
          });
        }
      });
    });
    advances.forEach((a) => {
      (a.collections || []).forEach((c, idx) => {
        if (!c.bank_account_id || c.bank_account_id === "undeposited") {
          list.push({ key: `adv-${a.id}-${idx}`, advanceId: a.id, entryIndex: idx, transactionId: c.transaction_id, client_name: a.client_name, invoice_number: "Customer advance", amount: c.amount || 0, collection_date: c.collection_date, reference: c.reference });
        }
      });
    });
    loans.forEach((l) => {
      (l.ledger_entries || []).forEach((entry, idx) => {
        if (entry.undeposited_amount > 0) {
          list.push({ key: `loan-${l.id}-${idx}`, loanId: l.id, entryIndex: idx, client_name: l.creditor, invoice_number: "Loan availment", amount: entry.undeposited_amount, collection_date: entry.entry_date, reference: entry.reference });
        }
      });
    });
    return list;
  }, [receivables, advances, loans]);

  const depositOf = (e) => Math.min(parseFloat(amounts[e.key]) || 0, e.amount || 0);
  const selectedEntries = entries.filter((e) => selected[e.key]);
  const totalSelected = selectedEntries.reduce((s, e) => s + depositOf(e), 0);

  const toggle = (e) => {
    const isOn = !!selected[e.key];
    setSelected((s) => {
      const next = { ...s };
      if (isOn) delete next[e.key]; else next[e.key] = true;
      return next;
    });
    setAmounts((prev) => {
      const next = { ...prev };
      if (isOn) delete next[e.key]; else next[e.key] = String(e.amount || 0);
      return next;
    });
  };

  const setAmount = (e, value) => {
    const n = parseFloat(value);
    const capped = value === "" ? "" : String(Math.max(0, Math.min(n || 0, e.amount || 0)));
    setAmounts((prev) => ({ ...prev, [e.key]: capped }));
  };

  const toggleAll = () => {
    if (selectedEntries.length === entries.length) {
      setSelected({});
      setAmounts({});
    } else {
      const all = {};
      const allAmounts = {};
      entries.forEach((e) => { all[e.key] = true; allAmounts[e.key] = String(e.amount || 0); });
      setSelected(all);
      setAmounts(allAmounts);
    }
  };

  const handleSubmit = async () => {
    if (!bankAccountId || selectedEntries.length === 0 || totalSelected <= 0) return;
    setSaving(true);
    const today = format(new Date(), "yyyy-MM-dd");

    const byAdvance = {};
    selectedEntries.filter((e) => e.advanceId).forEach((e) => { (byAdvance[e.advanceId] ||= []).push(e); });
    for (const [advanceId, advEntries] of Object.entries(byAdvance)) {
      const adv = advances.find((a) => a.id === advanceId);
      const cols = [...(adv.collections || [])];
      const picked = {};
      advEntries.forEach((e) => { picked[e.entryIndex] = e; });

      const nextCols = [];
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const e = picked[i];
        if (!e) { nextCols.push(c); continue; }
        const original = c.amount || 0;
        const deposit = depositOf(e);

        if (deposit >= original) {
          nextCols.push({ ...c, bank_account_id: bankAccountId });
          if (c.transaction_id) await base44.entities.Transaction.update(c.transaction_id, { bank_account_id: bankAccountId });
          continue;
        }

        if (c.transaction_id) {
          await base44.entities.Transaction.update(c.transaction_id, { amount: original - deposit, bank_account_id: "" });
        }
        const tx = await base44.entities.Transaction.create({
          description: `Deposit — ${adv.client_name} (Customer advance)${c.reference ? ` · ${c.reference}` : ""}`,
          amount: deposit,
          type: "income",
          category: "other",
          chart_of_account: "Customer Advances",
          bank_account_id: bankAccountId,
          date: today,
          status: "completed",
        });
        nextCols.push({ ...c, amount: deposit, bank_account_id: bankAccountId, transaction_id: tx.id });
        nextCols.push({ ...c, amount: original - deposit, bank_account_id: "", transaction_id: c.transaction_id || "" });
      }
      await base44.entities.CustomerAdvance.update(advanceId, { collections: nextCols });
    }

    // Loan proceeds: booked as a fund transfer so they reach the bank without counting as revenue.
    for (const e of selectedEntries.filter((x) => x.loanId && depositOf(x) > 0)) {
      const deposit = depositOf(e);
      const loan = await base44.entities.WorkingCapitalLoan.get(e.loanId);
      await base44.entities.WorkingCapitalLoan.update(e.loanId, {
        ledger_entries: loan.ledger_entries.map((entry, i) => i === e.entryIndex ? { ...entry, undeposited_amount: (entry.undeposited_amount || 0) - deposit } : entry),
      });
      await base44.entities.Transaction.create({
        description: `Deposit — ${e.client_name} (Loan availment)${e.reference ? ` · ${e.reference}` : ""}`,
        amount: deposit,
        type: "income",
        category: "fund_transfer",
        chart_of_account: "Cash and Cash Equivalents",
        bank_account_id: bankAccountId,
        date: today,
        status: "completed",
      });
    }

    const byReceivable = {};
    selectedEntries.filter((e) => !e.advanceId && !e.loanId).forEach((e) => {
      if (!byReceivable[e.receivableId]) byReceivable[e.receivableId] = [];
      byReceivable[e.receivableId].push(e);
    });

    for (const [receivableId, recEntries] of Object.entries(byReceivable)) {
      const rec = receivables.find((r) => r.id === receivableId);
      const history = rec.payment_history || [];
      const picked = {};
      recEntries.forEach((e) => { picked[e.entryIndex] = e; });

      const nextHistory = [];
      for (let i = 0; i < history.length; i++) {
        const h = history[i];
        const e = picked[i];
        if (!e) { nextHistory.push(h); continue; }
        const original = h.amount || 0;
        const deposit = depositOf(e);

        if (deposit >= original) {
          nextHistory.push({ ...h, bank_account_id: bankAccountId, undeposited: false });
          continue;
        }
        const note = [h.notes, "Partial deposit"].filter(Boolean).join(" · ");
        nextHistory.push({ ...h, amount: deposit, bank_account_id: bankAccountId, undeposited: false, notes: note });
        nextHistory.push({ ...h, amount: original - deposit, bank_account_id: "", undeposited: true });
      }

      await base44.entities.Receivable.update(receivableId, { payment_history: nextHistory });

      for (const e of recEntries) {
        await base44.entities.Transaction.create({
          description: `Deposit — ${e.client_name}${e.invoice_number ? ` (${e.invoice_number})` : ""}${e.reference ? ` · ${e.reference}` : ""}`,
          amount: depositOf(e),
          type: "income",
          category: "project_payment",
          project_code: e.project_code || "",
          chart_of_account: "Cash and Cash Equivalents",
          bank_account_id: bankAccountId,
          date: today,
          status: "completed",
        });
      }
    }

    setSaving(false);
    setSelected({});
    setAmounts({});
    setBankAccountId("");
    onDone();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Deposit Undeposited Collections</DialogTitle>
        </DialogHeader>

        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No undeposited collections to deposit.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Deposit To</p>
              <Select value={bankAccountId} onValueChange={setBankAccountId}>
                <SelectTrigger><SelectValue placeholder="Select bank account" /></SelectTrigger>
                <SelectContent>
                  {bankAccounts.filter((a) => a.status !== "closed").map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.account_name} – {a.bank_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="border border-border rounded-lg overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 bg-muted/40 border-b border-border text-xs font-semibold text-muted-foreground">
                <Checkbox checked={selectedEntries.length === entries.length} onCheckedChange={toggleAll} />
                <span>Select All ({entries.length})</span>
                <span className="ml-auto font-normal normal-case">Amount to deposit</span>
              </div>
              <div className="divide-y divide-border max-h-64 overflow-y-auto">
                {entries.map((e) => {
                  const isOn = !!selected[e.key];
                  const deposit = depositOf(e);
                  return (
                    <div key={e.key} className="px-3 py-2 text-sm hover:bg-muted/20">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Checkbox checked={isOn} onCheckedChange={() => toggle(e)} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-foreground truncate">{e.client_name}{e.invoice_number ? ` · ${e.invoice_number}` : ""}</p>
                          <p className="text-xs text-muted-foreground">
                            {e.collection_date ? format(new Date(e.collection_date), "MMM d, yyyy") : "—"}
                            {e.reference ? ` · ${e.reference}` : ""}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground whitespace-nowrap">{money(e.amount)}</span>
                      </label>
                      {isOn && (
                        <div className="flex items-center gap-2 mt-1.5 pl-6">
                          <Input
                            type="number"
                            min="0"
                            max={e.amount}
                            step="0.01"
                            className="h-8 w-32 text-right"
                            value={amounts[e.key] ?? ""}
                            onChange={(ev) => setAmount(e, ev.target.value)}
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {deposit >= e.amount
                              ? "Full amount"
                              : `₱${(e.amount - deposit).toLocaleString(undefined, { minimumFractionDigits: 2 })} stays undeposited`}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-between items-center text-sm px-1">
              <span className="text-muted-foreground">Total to Deposit</span>
              <span className="font-bold text-foreground">{money(totalSelected)}</span>
            </div>
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          {entries.length > 0 && (
            <Button onClick={handleSubmit} disabled={saving || !bankAccountId || selectedEntries.length === 0 || totalSelected <= 0}>
              {saving ? "Depositing..." : "Confirm Deposit"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}