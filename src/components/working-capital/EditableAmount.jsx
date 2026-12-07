import { useState } from "react";
import { fmtAmount } from "@/lib/loanSchedule";

// Shows a formatted amount; click to type a new value, saved when leaving the field.
export default function EditableAmount({ value, onCommit, className = "" }) {
  const [draft, setDraft] = useState(null);

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(String(value ?? 0))}
        className={`block w-full text-right tabular-nums hover:bg-yellow-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-ring ${className}`}
      >
        {value ? fmtAmount(value) : "-"}
      </button>
    );
  }

  const commit = () => {
    const next = Number(draft) || 0;
    setDraft(null);
    if (next !== value) onCommit(next);
  };

  return (
    <input
      autoFocus
      type="number"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="w-24 bg-paper text-right text-ink outline outline-1 outline-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}