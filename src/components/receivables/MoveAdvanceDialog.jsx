import { useEffect, useState } from "react";
import { format } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const peso = (n) => `₱${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const balanceOf = (r) => (r.amount || 0) - (r.amount_paid || 0);
const statusFor = (paid, total) => (paid >= total ? "paid" : paid > 0 ? "partially_paid" : "outstanding");

// Moves an advance already applied on one billing (receivable) to another open billing of the same client.
export default function MoveAdvanceDialog({ open, onOpenChange, receivable, entryIndex, onMoved }) {
  const [targetId, setTargetId] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  const { data: clientReceivables = [], isLoading } = useQuery({
    queryKey: ["receivables", "client", receivable?.client_name],
    queryFn: () => base44.entities.Receivable.filter({ client_name: receivable.client_name }, "-due_date", 500),
    enabled: open && !!receivable,
  });

  useEffect(() => { if (open) { setTargetId(""); setAmount(""); } }, [open]);

  const entry = receivable?.payment_history?.[entryIndex];
  if (!receivable || !entry) return null;

  const targets = clientReceivables.filter((r) => r.id !== receivable.id && balanceOf(r) > 0);
  const target = targets.find((r) => r.id === targetId);
  const max = target ? Math.min(entry.amount || 0, balanceOf(target)) : 0;
  const value = Number(amount) || 0;
  const valid = !!target && value > 0 && value <= max + 0.005;

  const move = async () => {
    setSaving(true);
    const today = format(new Date(), "yyyy-MM-dd");
    const left = (entry.amount || 0) - value;
    const sourceHistory = receivable.payment_history
      .map((h, i) => (i === entryIndex ? { ...h, amount: left } : h))
      .filter((h, i) => i !== entryIndex || left > 0.005);
    const sourcePaid = Math.max(0, (receivable.amount_paid || 0) - value);
    const targetPaid = (target.amount_paid || 0) + value;
    const from = receivable.invoice_number || receivable.project_name || "another billing";

    await Promise.all([
      base44.entities.Receivable.update(receivable.id, {
        amount_paid: sourcePaid,
        status: statusFor(sourcePaid, receivable.amount || 0),
        payment_history: sourceHistory,
      }),
      base44.entities.Receivable.update(target.id, {
        amount_paid: targetPaid,
        status: statusFor(targetPaid, target.amount || 0),
        payment_history: [...(target.payment_history || []), {
          collection_date: today,
          amount: value,
          reference: entry.reference || "Advance payment applied",
          notes: `Advance moved from ${from}`,
          is_advance_payment: true,
        }],
      }),
    ]);
    queryClient.invalidateQueries({ queryKey: ["receivables"] });
    setSaving(false);
    onOpenChange(false);
    onMoved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Move Advance to Another Billing</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg bg-muted/40 p-3 text-sm">
            <p className="font-semibold">{receivable.client_name}</p>
            <p className="text-muted-foreground">
              Advance of {peso(entry.amount)} applied on {receivable.invoice_number || receivable.project_name || "this billing"}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Move to billing</Label>
            <Select value={targetId} onValueChange={(v) => { setTargetId(v); const t = targets.find((r) => r.id === v); setAmount(String(Math.min(entry.amount || 0, balanceOf(t)).toFixed(2))); }}>
              <SelectTrigger><SelectValue placeholder={isLoading ? "Loading..." : "Select an open billing"} /></SelectTrigger>
              <SelectContent>
                {targets.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {[r.invoice_number, r.project_name].filter(Boolean).join(" · ") || "Receivable"} — balance {peso(balanceOf(r))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!isLoading && targets.length === 0 && (
              <p className="text-xs text-muted-foreground">This client has no other billing with an open balance.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Amount to move (₱)</Label>
            <Input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!target} />
            {target && <p className="text-xs text-muted-foreground">Maximum: {peso(max)}. The original billing's balance goes back up by the amount moved.</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={move} disabled={saving || !valid}>{saving ? "Moving..." : "Move Advance"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}