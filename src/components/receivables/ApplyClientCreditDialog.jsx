import { useState, useEffect } from "react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  applyClientCredit,
  availableCredit,
  clampAllocation,
  distributeExcess,
  receivableBalance,
} from "@/lib/applyExcessCredit";

const money = (n) => `₱${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
const today = format(new Date(), "yyyy-MM-dd");

export default function ApplyClientCreditDialog({ open, onOpenChange, clientName, onApplied }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState([]);
  const [allocations, setAllocations] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !clientName) { setRows([]); return; }
    let cancelled = false;
    setLoading(true);
    base44.entities.Receivable.filter({ client_name: clientName })
      .then((list) => { if (!cancelled) setRows(list); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, clientName]);

  const sources = rows.filter((r) => availableCredit(r) > 0);
  const targets = rows
    .filter((r) => receivableBalance(r) > 0)
    .sort((a, b) => new Date(a.due_date || 0) - new Date(b.due_date || 0));
  const creditTotal = sources.reduce((sum, r) => sum + availableCredit(r), 0);

  useEffect(() => {
    if (creditTotal <= 0 || targets.length === 0) { setAllocations({}); setSelected([]); return; }
    const dist = distributeExcess(targets, creditTotal);
    setAllocations(dist);
    setSelected(targets.filter((t) => dist[t.id]).map((t) => t.id));
  }, [creditTotal, rows]);

  const allocationList = targets
    .filter((t) => selected.includes(t.id))
    .map((t) => ({ receivable: t, amount: parseFloat(allocations[t.id]) || 0 }))
    .filter((a) => a.amount > 0);
  const allocatedTotal = allocationList.reduce((sum, a) => sum + a.amount, 0);
  const unusedCredit = Math.max(0, creditTotal - allocatedTotal);

  const toggle = (t) => {
    if (selected.includes(t.id)) {
      setSelected((prev) => prev.filter((id) => id !== t.id));
      setAllocations((prev) => ({ ...prev, [t.id]: "" }));
      return;
    }
    const free = Math.max(0, creditTotal - allocatedTotal);
    const amount = Math.min(receivableBalance(t), free);
    setSelected((prev) => [...prev, t.id]);
    setAllocations((prev) => ({ ...prev, [t.id]: amount > 0 ? amount.toFixed(2) : "" }));
  };

  const handleSubmit = async () => {
    if (allocationList.length === 0) return;
    setSaving(true);
    await applyClientCredit({ sources, allocations: allocationList, date: today, reference: "Client credit" });
    queryClient.invalidateQueries({ queryKey: ["receivables"] });
    onApplied?.();
    setSaving(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Apply Client Credit</DialogTitle>
        </DialogHeader>

        <div className="rounded-lg bg-muted/40 px-4 py-3 text-sm space-y-1">
          <p className="font-semibold text-foreground">{clientName}</p>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Credit available</span>
            <span className="font-bold text-chart-3">{money(creditTotal)}</span>
          </div>
          {sources.length > 0 && (
            <p className="text-[11px] text-muted-foreground">
              Held on {sources.map((s) => s.invoice_number || s.project_name || "billing").join(", ")}
            </p>
          )}
        </div>

        {loading && <p className="text-xs text-muted-foreground">Loading open billings...</p>}

        {!loading && targets.length === 0 && (
          <p className="text-xs text-muted-foreground">This client has no open billings to apply the credit to.</p>
        )}

        {!loading && targets.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Select billings to settle
            </p>
            <div className="rounded-lg border border-border divide-y divide-border">
              {targets.map((t) => {
                const isOn = selected.includes(t.id);
                return (
                  <div key={t.id} className="flex items-center gap-3 px-3 py-2">
                    <Checkbox checked={isOn} onCheckedChange={() => toggle(t)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-foreground truncate">
                        {t.invoice_number || t.project_name || "Billing"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {t.project_name ? `${t.project_name} · ` : ""}Balance {money(receivableBalance(t))}
                        {t.due_date ? ` · due ${format(new Date(t.due_date), "MMM d, yyyy")}` : ""}
                      </p>
                    </div>
                    <Input
                      type="number"
                      className="h-8 w-32 text-right"
                      value={isOn ? allocations[t.id] ?? "" : ""}
                      placeholder="0.00"
                      disabled={!isOn}
                      onChange={(e) =>
                        setAllocations((prev) => clampAllocation(targets, prev, creditTotal, t.id, e.target.value))
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
          <span className="text-muted-foreground">Applied: {money(allocatedTotal)}</span>
          <span className={unusedCredit > 0 ? "font-semibold text-chart-3" : "text-muted-foreground"}>
            Credit left: {money(unusedCredit)}
          </span>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || allocatedTotal <= 0}>
            {saving ? "Applying..." : `Apply ${money(allocatedTotal)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}