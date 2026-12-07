import { base44 } from "@/api/base44Client";

// Renames the supplier on every Payable linked to a payment request.
// Only supplier_name changes; amounts, status and payment history are untouched.
export async function syncPayableSupplier(pr, newPayee) {
  const oldPayee = pr.payee || "";
  if (!newPayee || newPayee === oldPayee) return 0;

  const linked = new Map();
  const add = (rows) => (Array.isArray(rows) ? rows : rows?.items || []).forEach((p) => linked.set(p.id, p));

  // Primary link: payables created from this request carry "PR:<id>" in notes
  add(await base44.entities.Payable.filter({ notes: { $regex: `PR:${pr.id}` } }));

  // PO-sourced requests link through the PO number
  const poRef = (pr.supporting_docs || "").match(/PO:\s*(.+)/)?.[1]?.trim();
  if (poRef) add(await base44.entities.Payable.filter({ $or: [{ po_number: poRef }, { po_id: poRef }], supplier_name: oldPayee }));

  // Legacy untagged payables matched by old supplier + amount + invoice
  if (linked.size === 0 && oldPayee) {
    const invoice = pr.invoice_number || pr.request_number;
    if (invoice) add(await base44.entities.Payable.filter({ supplier_name: oldPayee, amount: pr.amount, invoice_number: invoice }));
  }

  const ids = [...linked.keys()];
  if (ids.length) await base44.entities.Payable.bulkUpdate(ids.map((id) => ({ id, supplier_name: newPayee })));
  return ids.length;
}