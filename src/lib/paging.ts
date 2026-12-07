/** حسابات الترقيم — وحدة نقية صالحة للخادم والعميل */

export type PageMeta = { page: number; perPage: number; total: number; pages: number };

export function pageMeta(total: number, page: number, perPage: number): PageMeta {
  const safePerPage = Math.max(1, perPage);
  const pages = Math.max(1, Math.ceil(Math.max(0, total) / safePerPage));
  const safePage = Math.min(Math.max(1, page), pages);
  return { page: safePage, perPage: safePerPage, total: Math.max(0, total), pages };
}

export function pageRange(meta: PageMeta) {
  const from = meta.total === 0 ? 0 : (meta.page - 1) * meta.perPage + 1;
  const to = Math.min(meta.total, meta.page * meta.perPage);
  return { from, to };
}
