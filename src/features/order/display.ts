/** A compact display hint only; never use it to identify or mutate an order. */
export function shortOrderReference(folio: string): string {
  const dated = /^#\d{8}-(\d{4,})$/.exec(folio);
  if (dated) return dated[1];
  return folio.replace(/^#/, "").slice(-8);
}

/** The local business date encoded in a daily folio, for historical lists. */
export function folioDateLabel(folio: string): string | null {
  const dated = /^#(\d{4})(\d{2})(\d{2})-\d{4,}$/.exec(folio);
  if (!dated) return null;
  return `${dated[3]}/${dated[2]}/${dated[1]}`;
}
