export const PLATFORM_PRESETS = [
  { name: "ChatGPT", url: "https://chatgpt.com/" },
  { name: "Claude", url: "https://claude.ai/" },
  { name: "Gemini", url: "https://gemini.google.com/app" },
  { name: "DeepSeek", url: "https://chat.deepseek.com/" },
  { name: "Grok", url: "https://grok.com/" },
  { name: "Muse", url: "https://muse.ai/" },
  { name: "Kustom", url: "" },
] as const;
export type AccountStatus = "active" | "limited" | "expired" | "inactive";
/** Metadata saja. Password/cookie/token tidak pernah disimpan aplikasi ini;
 *  sesi login hidup di folder profil WebView masing-masing akun. */
export interface ManagedAccount {
  id: string; label: string; platform: string; url: string;
  email: string; plan: string; status: AccountStatus;
  quotaPercent: number | null; resetAt: string;
  /** Opsional, mis. http://127.0.0.1:7890 atau socks5://127.0.0.1:1080 */
  proxyUrl: string; notes: string; createdAt: string; updatedAt: string;
  /** Grup akun, mis. Main / Work / Client A. Kosong = tanpa grup. */
  group: string;
  /** Zona waktu pilihan, mis. Asia/Jakarta. Kosong = default sistem. */
  timezone: string;
  /** Rute proxy: none | dedicated | pool. */
  proxyRoute: string;
  /** Front proxy: system | none. */
  frontProxy: string;
}
export type AccountDraft = Omit<ManagedAccount, "id" | "createdAt" | "updatedAt">;
