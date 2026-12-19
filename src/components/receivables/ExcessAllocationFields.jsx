import { Input } from "@/components/ui/input";

const money = (n) => `₱${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

export default function ExcessAllocationFields({ excess, targets, allocations, onChange, loading }) {
  const allocated = targets.reduce((sum, t) => sum + (parseFloat(allocations[t.id]) || 0), 0);
  const leftover = Math.max(0, excess - allocated);

  return (
    <div className="space-y-2 rounded-lg border border-border px-4 py-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Apply Excess to Other Billings</p>
        <span className="text-xs font-bold text-primary">{money(excess)}</span>
      </div>

      {loading && <p className="text-xs text-muted-foreground">Loading open billings...</p>}

      {!loading && targets.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No other open billings for this client. The full excess will be kept as a credit you can apply later.
        </p>
      )}

      {targets.map((t) => (
        <div key={t.id} className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-foreground truncate">
              {t.invoice_number || t.project_name || "Billing"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Balance {money((t.amount || 0) - (t.amount_paid || 0))}
            </p>
          </div>
          <Input
            type="number"
            className="h-8 w-32 text-right"
            value={allocations[t.id] ?? ""}
            placeholder="0.00"
            onChange={(e) => onChange(t.id, e.target.value)}
          />
        </div>
      ))}

      <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
        <span className="text-muted-foreground">Applied: {money(allocated)}</span>
        <span className={leftover > 0 ? "font-semibold text-chart-3" : "text-muted-foreground"}>
          Kept as credit: {money(leftover)}
        </span>
      </div>
    </div>
  );
}