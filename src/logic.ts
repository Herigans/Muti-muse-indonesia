import type { AccountDraft, ManagedAccount } from "./types";
const SENSITIVE = ["password", "cookie", "cookies", "token", "access_token", "refresh_token", "session", "secret", "api_key", "apikey"];
export function emptyDraft(): AccountDraft {
  return { label: "", platform: "Muse", url: "https://muse.ai/", email: "", plan: "", status: "active", quotaPercent: null, resetAt: "", proxyUrl: "", notes: "", group: "", timezone: "", proxyRoute: "none", frontProxy: "system" };
}
export function validateDraft(d: AccountDraft): { ok: true; value: AccountDraft } | { ok: false; error: string } {
  if (!d.label.trim()) return { ok: false, error: "Label akun wajib diisi." };
  let url: URL;
  try { url = new URL(d.url.trim()); } catch { return { ok: false, error: "URL platform tidak valid." }; }
  if (url.protocol !== "https:") return { ok: false, error: "URL platform wajib https://." };
  if (d.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) return { ok: false, error: "Format email tidak valid." };
  if (d.quotaPercent !== null && (d.quotaPercent < 0 || d.quotaPercent > 100)) return { ok: false, error: "Sisa kuota harus 0-100%." };
  if (d.proxyUrl.trim()) {
    const p = parseProxy(d.proxyUrl.trim());
    if (!p.ok) return { ok: false, error: p.error };
  }
  return { ok: true, value: { ...d, label: d.label.trim().slice(0, 80), url: url.toString(), email: d.email.trim(), plan: d.plan.trim().slice(0, 60), proxyUrl: d.proxyUrl.trim(), notes: d.notes.trim().slice(0, 500), group: (d.group ?? "").trim().slice(0, 60), timezone: (d.timezone ?? "").trim().slice(0, 60), proxyRoute: d.proxyRoute ?? "none", frontProxy: d.frontProxy ?? "system" } };
}
export function daysUntil(date: string): number | null {
  if (!date) return null;
  const t = new Date(`${date}T00:00:00`); if (Number.isNaN(t.getTime())) return null;
  const now = new Date(); const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((t.getTime() - today.getTime()) / 86_400_000);
}
export function parseImport(raw: string): { ok: true; accounts: ManagedAccount[] } | { ok: false; error: string } {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return { ok: false, error: "File bukan JSON valid." }; }
  const list = Array.isArray(data) ? data : (typeof data === "object" && data !== null && "accounts" in data ? (data as { accounts: unknown }).accounts : null);
  if (!Array.isArray(list)) return { ok: false, error: "Format impor tidak dikenal." };
  if (list.length > 200) return { ok: false, error: "Maksimal 200 akun per impor." };
  const now = new Date().toISOString(); const out: ManagedAccount[] = [];
  for (const item of list) {
    if (typeof item !== "object" || item === null) return { ok: false, error: "Ada data akun tidak valid." };
    const r = item as Record<string, unknown>;
    const bad = Object.keys(r).find((k) => SENSITIVE.includes(k.toLowerCase()));
    if (bad) return { ok: false, error: `Impor ditolak: ada field sensitif "${bad}".` };
    const draft: AccountDraft = {
      label: String(r.label ?? ""), platform: String(r.platform ?? "Kustom"), url: String(r.url ?? ""),
      email: String(r.email ?? ""), plan: String(r.plan ?? ""),
      status: (["active", "limited", "expired", "inactive"].includes(String(r.status)) ? r.status : "active") as AccountDraft["status"],
      quotaPercent: typeof r.quotaPercent === "number" ? r.quotaPercent : null,
      resetAt: String(r.resetAt ?? ""), proxyUrl: String(r.proxyUrl ?? ""), notes: String(r.notes ?? ""), group: String(r.group ?? ""), timezone: String(r.timezone ?? ""), proxyRoute: String(r.proxyRoute ?? "none"), frontProxy: String(r.frontProxy ?? "system"),
    };
    const v = validateDraft(draft);
    if (!v.ok) return { ok: false, error: `Akun "${draft.label || "(tanpa label)"}": ${v.error}` };
    out.push({ ...v.value, id: crypto.randomUUID(), createdAt: now, updatedAt: now });
  }
  return { ok: true, accounts: out };
}
export function serializeExport(accounts: ManagedAccount[]): string {
  return JSON.stringify({ app: "multi-account-native", version: 1, exportedAt: new Date().toISOString(), accounts }, null, 2);
}

export type ParsedProxy = { ok: true; protocol: string; host: string; port: string; remark: string; needsCore: boolean } | { ok: false; error: string };
/** Parse http/https/socks5 dan link VLESS/VMess/Trojan (format share link umum). */
export function parseProxy(raw: string): ParsedProxy {
  const v = raw.trim();
  const lower = v.toLowerCase();
  if (lower.startsWith("vmess://")) {
    try {
      const json = JSON.parse(atob(v.slice(8).replace(/-/g, "+").replace(/_/g, "/")));
      if (!json.add || !json.port || !json.id) return { ok: false, error: "Link VMess tidak lengkap (add/port/id)." };
      return { ok: true, protocol: "VMess", host: String(json.add), port: String(json.port), remark: String(json.ps ?? ""), needsCore: true };
    } catch { return { ok: false, error: "Link VMess tidak bisa dibaca (base64 JSON rusak)." }; }
  }
  let u: URL;
  try { u = new URL(v); } catch { return { ok: false, error: "Link proxy tidak valid. Contoh: vless://uuid@host:443?security=tls#nama" }; }
  const scheme = u.protocol.replace(":", "").toLowerCase();
  if (["vless", "trojan"].includes(scheme)) {
    if (!u.hostname || !u.port || !u.username) return { ok: false, error: `Link ${scheme.toUpperCase()} wajib berisi ${scheme === "vless" ? "uuid" : "password"}@host:port.` };
    return { ok: true, protocol: scheme.toUpperCase(), host: u.hostname, port: u.port, remark: decodeURIComponent(u.hash.replace(/^#/, "")), needsCore: true };
  }
  if (["http", "https", "socks5", "socks5h"].includes(scheme)) {
    if (!u.hostname || !u.port) return { ok: false, error: "Proxy wajib berisi host dan port." };
    return { ok: true, protocol: scheme.toUpperCase(), host: u.hostname, port: u.port, remark: "", needsCore: false };
  }
  return { ok: false, error: "Protokol proxy harus http/https/socks5/vless/vmess/trojan." };
}
