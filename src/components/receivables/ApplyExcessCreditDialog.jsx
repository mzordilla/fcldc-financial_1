import { useState, useEffect } from "react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import ExcessAllocationFields from "./ExcessAllocationFields";
import { applyExcessToReceivables, clampAllocation, distributeExcess, receivableBalance, sourceBank } from "@/lib/applyExcessCredit";

const today = format(new Date(), "yyyy-MM-dd");

export default function ApplyExcessCreditDialog({ open, onOpenChange, receivable, onApplied }) {
  const queryClient = useQueryClient();
  const [targets, setTargets] = useState([]);
  const [allocations, setAllocations] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const credit = receivable?.unapplied_credit || 0;

  useEffect(() => {
    if (!open || !receivable || credit <= 0) { setTargets([]); return; }
    let cancelled = false;
    setLoading(true);
    base44.entities.Receivable.filter({ client_name: receivable.client_name })
      .then((rows) => {
        if (cancelled) return;
        setTargets(rows
          .filter(r => r.id !== receivable.id && r.status !== "paid" && receivableBalance(r) > 0)
          .sort((a, b) => new Date(a.due_date || 0) - new Date(b.due_date || 0)));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, receivable?.id, receivable?.client_name, credit]);

  useEffect(() => {
    setAllocations(credit > 0 ? distributeExcess(targets, credit) : {});
  }, [credit, targets]);

  if (!receivable) return null;

  const allocationList = targets
    .map(t => ({ receivable: t, amount: parseFloat(allocations[t.id]) || 0 }))
    .filter(a => a.amount > 0);
  const total = allocationList.reduce((sum, a) => sum + a.amount, 0);

  const handleSubmit = async () => {
    if (total <= 0) return;
    setSaving(true);
    await applyExcessToReceivables(allocationList, {
      date: today,
      bankAccountId: sourceBank(receivable),
      note: `Excess credit from ${receivable.invoice_number || receivable.project_name || "billing"}`,
    });
    const fresh = await base44.entities.Receivable.get(receivable.id);
    await base44.entities.Receivable.update(receivable.id, {
      unapplied_credit: Math.max(0, (fresh.unapplied_credit || 0) - total),
    });
    queryClient.invalidateQueries({ queryKey: ["receivables"] });
    onApplied?.();
    setSaving(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Apply Excess Credit</DialogTitle>
        </DialogHeader>

        <div className="rounded-lg bg-muted/40 px-4 py-3 text-sm">
          <p className="font-semibold text-foreground">{receivable.client_name}</p>
          <p className="text-muted-foreground">
            Excess received from {receivable.invoice_number || receivable.project_name || "this billing"}
          </p>
          <div className="mt-2 flex justify-between">
            <span className="text-muted-foreground">Credit available</span>
            <span className="font-bold text-primary">
              ₱{credit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        <ExcessAllocationFields
          excess={credit}
          targets={targets}
          allocations={allocations}
          loading={loading}
          onChange={(id, value) => setAllocations(prev => clampAllocation(targets, prev, credit, id, value))}
        />

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || total <= 0}>
            {saving ? "Applying..." : `Apply ₱${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}