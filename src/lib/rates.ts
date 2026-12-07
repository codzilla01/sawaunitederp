import { db } from "@/db";
import { exchangeRates } from "@/db/schema";
import { FALLBACK_RATES, type Rates } from "./money";

export { FALLBACK_RATES };

/** يقرأ أسعار الصرف المعتمدة من قاعدة البيانات ويكمل الناقص بالقيم التقديرية */
export async function getRates(): Promise<Rates> {
  try {
    const rows = await db.select().from(exchangeRates);
    const out: Rates = { ...FALLBACK_RATES };
    for (const r of rows) {
      const value = Number(r.rateToEgp);
      out[r.currency] = Number.isFinite(value) && value > 0 ? value : (out[r.currency] ?? 1);
    }
    return out;
  } catch {
    return { ...FALLBACK_RATES };
  }
}
