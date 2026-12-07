/**
 * يُنفَّذ مرة واحدة عند إقلاع خادم Node: السرّ، ثم ترحيلات قاعدة البيانات، ثم المُجدوِل الداخلي.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // أثناء `next build` لا نلمس القاعدة ولا نولّد أسرارًا
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { runStartup } = await import("./startup");
  await runStartup();
}
