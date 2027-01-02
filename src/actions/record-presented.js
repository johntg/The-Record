import { getConductedUnitsField } from "../reports/stake-business.js";

const MAX_ATTEMPTS = 5;

const toArrayLiteral = (values) =>
  `{${values.map((v) => `"${String(v).replace(/(["\\])/g, "\\$1")}"`).join(",")}}`;

// Adds units to an item's list of units where it has been presented.
// Several people may report on the same item at once, so read the current list
// and only write if it has not changed since; otherwise read again and retry.
export async function recordPresentedInUnits({ supabase, table, row, units }) {
  const field = getConductedUnitsField(row);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { data: latest, error: readError } = await supabase
      .from(table)
      .select(field)
      .eq("id", row.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!latest) throw new Error("This item is no longer in the active list.");

    const current = latest[field];
    const next = [...new Set([...(current || []), ...units])];
    if (next.length === (current || []).length) return next;

    const update = supabase
      .from(table)
      .update({ [field]: next })
      .eq("id", row.id);
    const { data: saved, error: saveError } = await (
      current == null
        ? update.is(field, null)
        : update.filter(field, "eq", toArrayLiteral(current))
    ).select("id");
    if (saveError) throw new Error(saveError.message);
    if (saved?.length) return next;
  }

  throw new Error("Someone else is updating this item. Please try again.");
}
