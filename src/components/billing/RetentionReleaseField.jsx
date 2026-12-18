import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const fmt = (n) => (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Lets a billing cycle bill retention that earlier approved billings of the project withheld.
export default function RetentionReleaseField({ projectName, currentId, value, onChange }) {
  const { data: cycles = [] } = useQuery({
    queryKey: ["billing_cycles", "project", projectName],
    queryFn: () => base44.entities.BillingCycle.filter({ project_name: projectName }),
    enabled: !!projectName,
  });

  const withheld = cycles
    .filter((c) => c.approval_status === "approved")
    .reduce((s, c) => s + (c.retention_amount || 0), 0);
  const alreadyBilled = cycles
    .filter((c) => c.id !== currentId && c.approval_status !== "rejected")
    .reduce((s, c) => s + (c.retention_release || 0), 0);
  const available = Math.max(0, withheld - alreadyBilled);

  return (
    <div className="space-y-1.5">
      <Label>Retention Receivable to Bill (₱)</Label>
      <Input type="number" step="0.01" min="0" placeholder="0.00 — leave blank if none" value={value} onChange={(e) => onChange(e.target.value)} />
      <p className="text-xs text-muted-foreground">
        Retention withheld on earlier billings that is now billed to the client.
        {projectName && (
          <>
            {" "}Available to bill: ₱{fmt(available)}.{" "}
            {available > 0 && (
              <button type="button" className="text-primary font-medium hover:underline" onClick={() => onChange(available.toFixed(2))}>
                Bill full amount
              </button>
            )}
          </>
        )}
      </p>
      {(parseFloat(value) || 0) > available + 0.005 && projectName && (
        <p className="text-xs text-destructive">This is more than the retention available to bill for this project.</p>
      )}
    </div>
  );
}