// Importe ARS: miles argentinos o punto decimal de teclado móvil.
export function importeCuota(value) {
  const raw = String(value ?? '').trim().replace(/^\$\s*/, '');
  if (!/^(?:(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?|\d+\.\d{1,2})$/.test(raw)) return NaN;
  const normalized = /^\d+\.\d{1,2}$/.test(raw) ? raw : raw.replace(/\./g, '').replace(',', '.');
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents / 100 : NaN;
}
