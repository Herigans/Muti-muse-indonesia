import { Download, ExternalLink, Pencil, Plus, Search, ShieldCheck, Trash2, Upload, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { daysUntil, emptyDraft, parseImport, parseProxy, serializeExport, validateDraft } from "./logic";
import { closeAccountWindow, deleteAccountProfile, isAndroid, listOpenAccountIds, loadAccounts, openAccountWindow, runningInTauri, saveAccounts } from "./storage";
import { PLATFORM_PRESETS, type AccountDraft, type AccountStatus, type ManagedAccount } from "./types";
import { BottomNav, ContactsPanel, MePanel } from "./features";

const STATUS_LABEL: Record<AccountStatus, string> = { active: "Aktif", limited: "Kena limit", expired: "Kedaluwarsa", inactive: "Nonaktif" };

export default function App() {
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<AccountDraft>(emptyDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [formTab, setFormTab] = useState<"single" | "batch">("single");
  const [proxyTest, setProxyTest] = useState<string | null>(null);
  const [tab, setTab] = useState<"messages" | "contacts" | "me">("messages");
  const [platformFilter, setPlatformFilter] = useState("All");
  const fileRef = useRef<HTMLInputElement>(null);
  const inTauri = runningInTauri();

  const refreshOpen = useCallback(async () => { try { setOpenIds(await listOpenAccountIds()); } catch { /* abaikan */ } }, []);
  useEffect(() => {
    loadAccounts().then(setAccounts).catch((e) => setError(`Gagal memuat akun: ${String(e)}`));
    void refreshOpen();
    const timer = setInterval(() => void refreshOpen(), 3000);
    return () => clearInterval(timer);
  }, [refreshOpen]);

  const persist = useCallback(async (next: ManagedAccount[]) => {
    setAccounts(next);
    try { await saveAccounts(next); } catch (e) { setError(`Gagal menyimpan: ${String(e)}`); }
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts.filter((a) =>
      (platformFilter === "All" || a.platform === platformFilter) &&
      (!q || [a.label, a.platform, a.email, a.plan, a.group ?? ""].join(" ").toLowerCase().includes(q)));
  }, [accounts, query, platformFilter]);

  async function submit() {
    const v = validateDraft(draft);
    if (!v.ok) { setError(v.error); return; }
    const now = new Date().toISOString();
    if (editingId) {
      await persist(accounts.map((a) => a.id === editingId ? { ...a, ...v.value, updatedAt: now } : a));
      setToast("Akun diperbarui. Tutup lalu buka lagi jendelanya agar proxy/URL baru berlaku.");
    } else {
      await persist([{ ...v.value, id: crypto.randomUUID(), createdAt: now, updatedAt: now }, ...accounts]);
      setToast("Akun ditambahkan. Tekan Buka untuk login di jendela terisolasi.");
    }
    setDraft(emptyDraft()); setEditingId(null); setShowForm(false); setError(null);
  }

  async function open(account: ManagedAccount) {
    setBusyId(account.id); setError(null);
    try {
      const isolated = await openAccountWindow(account);
      setToast(isolated
        ? `Jendela "${account.label}" dibuka dengan profil terpisah.`
        : `Jendela "${account.label}" dibuka, tetapi WebView HP ini belum mendukung profil terpisah. Perbarui Android System WebView/Chrome agar sesi tidak tercampur.`);
    }
    catch (e) { setError(`Gagal membuka jendela: ${String(e)}`); }
    finally { setBusyId(null); void refreshOpen(); }
  }
  async function openAllActive() {
    for (const account of accounts.filter((a) => a.status === "active")) {
      try { await openAccountWindow(account); } catch (e) { setError(`Gagal membuka "${account.label}": ${String(e)}`); break; }
    }
    void refreshOpen();
  }
  async function remove(account: ManagedAccount, withProfile: boolean) {
    try {
      await closeAccountWindow(account);
      if (withProfile) await deleteAccountProfile(account);
    } catch (e) { setError(String(e)); return; }
    await persist(accounts.filter((a) => a.id !== account.id));
    setConfirmId(null);
    setToast(withProfile ? "Akun dan folder profil loginnya dihapus." : "Akun dihapus dari daftar. Folder profilnya masih tersimpan.");
    void refreshOpen();
  }
  function exportJson() {
    const url = URL.createObjectURL(new Blob([serializeExport(accounts)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "multi-account-export.json"; a.click();
    URL.revokeObjectURL(url);
  }
  async function importText(text: string) {
    const result = parseImport(text);
    if (!result.ok) { setError(result.error); return; }
    await persist([...result.accounts, ...accounts]);
    setToast(`${result.accounts.length} akun diimpor. Sesi login tidak ikut terbawa, login ulang di tiap jendela.`);
  }
  async function importJson(file: File) {
    if (file.size > 1_000_000) { setError("File impor maksimal 1 MB."); return; }
    await importText(await file.text());
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon"><Users size={20} /></span>
          <span><strong>Multi Account</strong><small>Manager · Tauri</small></span></div>
        <div className="side-stats">
          <div><strong>{accounts.length}</strong><span>Total akun</span></div>
          <div><strong>{accounts.filter((a) => a.status === "active").length}</strong><span>Aktif</span></div>
          <div><strong>{openIds.length}</strong><span>Jendela terbuka</span></div>
          <div><strong>{new Set(accounts.map((a) => a.platform)).size}</strong><span>Platform</span></div>
        </div>
        <p className="side-note"><ShieldCheck size={16} /> Tiap akun punya folder profil WebView sendiri, jadi cookie &amp; sesi login tidak tercampur. Aplikasi tidak menyimpan password.</p>
        {inTauri && isAndroid() && <p className="side-note">Android: tiap akun dibuka di layar WebView dengan profil MULTI_PROFILE sendiri. Proxy per akun belum didukung di Android.</p>}
        {!inTauri && <p className="side-warn">Mode browser (dev): jendela akun TIDAK terisolasi. Jalankan via Tauri untuk isolasi penuh.</p>}
      </aside>

      <main className="main">
        <header className="toolbar">
          <div>
            <h1>Akun AI saya</h1>
            <p>Buka tiap akun di jendelanya sendiri, login sekali, sesi tersimpan per profil.</p>
          </div>
          <div className="toolbar-actions">
            <button className="btn ghost" onClick={() => void openAllActive()} disabled={!accounts.some((a) => a.status === "active")}>Buka semua aktif</button>
            <button className="btn ghost" onClick={exportJson} disabled={accounts.length === 0}><Download size={16} /> Ekspor</button>
            <button className="btn ghost" onClick={() => fileRef.current?.click()}><Upload size={16} /> Impor</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Impor JSON"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ""; }} />
            <button className="btn primary" onClick={() => { setShowForm((v) => !v); setError(null); }}>
              {showForm ? <X size={16} /> : <Plus size={16} />} {showForm ? "Tutup" : "Tambah akun"}
            </button>
          </div>
        </header>

        {error && <p className="alert" role="alert">{error}</p>}
        {toast && <p className="toast" role="status">{toast}</p>}

        {showForm && (
          <section className="card form-card sheet">
            <h2>{editingId ? "Edit akun" : `Add ${draft.platform} account`}</h2>
            <div className="segmented" role="tablist">
              <button type="button" className={formTab === "single" ? "seg active" : "seg"} onClick={() => setFormTab("single")}>Single Create</button>
              <button type="button" className={formTab === "batch" ? "seg active" : "seg"} onClick={() => setFormTab("batch")}>Batch Import</button>
            </div>
            {formTab === "batch" ? (
              <div className="batch-box">
                <p>Impor banyak akun sekaligus dari file JSON metadata (label, platform, grup, proxy, zona waktu). File berisi password/cookie/token otomatis ditolak — sesi login dibuat dengan login langsung di jendela tiap akun.</p>
                <button className="btn primary" onClick={() => fileRef.current?.click()}><Upload size={16} /> Pilih file JSON</button>
              </div>
            ) : (
            <div className="form-grid">
              <label className="span2">Display name (kosongkan untuk memakai email login)
                <input value={draft.label} maxLength={80} placeholder="mis. Muse utama" onChange={(e) => setDraft({ ...draft, label: e.target.value })} /></label>
              <label>Platform
                <select value={draft.platform} onChange={(e) => {
                  const preset = PLATFORM_PRESETS.find((p) => p.name === e.target.value);
                  setDraft({ ...draft, platform: e.target.value, url: preset && preset.url ? preset.url : draft.url });
                }}>{PLATFORM_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select></label>
              <label>URL platform (https) *
                <input value={draft.url} placeholder="https://…" onChange={(e) => setDraft({ ...draft, url: e.target.value })} /></label>
              <label className="span2">Account Group (opsional, kosong = tanpa grup)
                <input value={draft.group} maxLength={60} placeholder="mis. Main, Work, Client A" onChange={(e) => setDraft({ ...draft, group: e.target.value })} /></label>
              <label className="span2">Proxy route (pilih pool atau dedicated proxy)
                <select value={draft.proxyRoute} onChange={(e) => setDraft({ ...draft, proxyRoute: e.target.value })}>
                  <option value="none">No pool (dedicated proxy or system network)</option>
                  <option value="dedicated">Dedicated proxy</option>
                  <option value="pool">Proxy pool</option>
                </select></label>
              <label className="span2">Dedicated proxy (HTTP / HTTPS / SOCKS5 / VLESS / VMess / Trojan, kosong = jaringan sistem)
                <span className="proxy-row">
                  <input value={draft.proxyUrl} placeholder="socks5://user:pass@host:port atau vless://uuid@host:443?security=tls#nama" onChange={(e) => { setDraft({ ...draft, proxyUrl: e.target.value }); setProxyTest(null); }} />
                  <button type="button" className="btn ghost" onClick={() => {
                    const v = draft.proxyUrl.trim();
                    if (!v) { setProxyTest("Proxy kosong — akun memakai jaringan sistem."); return; }
                    const p = parseProxy(v);
                    setProxyTest(p.ok ? `${p.protocol} ${p.host}:${p.port}${p.remark ? ` (${p.remark})` : ""} — format valid.${p.needsCore ? " Protokol ini butuh core lokal (sing-box) agar trafik benar-benar lewat server itu." : " Berlaku saat jendela akun dibuka."}` : p.error);
                  }}>Test and check IP</button>
                </span>
                {proxyTest && <small className="hint">{proxyTest}</small>}
                {inTauri && isAndroid() && <small className="hint">Android: proxy HTTP/SOCKS5 berlaku untuk jendela akun ini. VLESS/VMess/Trojan butuh core lokal sing-box.</small>}
              </label>
              <label className="span2">Front Proxy
                <select value={draft.frontProxy} onChange={(e) => setDraft({ ...draft, frontProxy: e.target.value })}>
                  <option value="system">Follow system proxy (default for SOCKS5)</option>
                  <option value="none">No front proxy (direct)</option>
                </select>
                <small className="hint">Berlaku untuk halaman di dalam aplikasi dan koneksi langsungnya.</small></label>
              <label className="span2">Custom time zone (kosong = default sistem)
                <input value={draft.timezone} maxLength={60} placeholder="mis. Asia/Jakarta" onChange={(e) => setDraft({ ...draft, timezone: e.target.value })} />
                <span className="chips">
                  {["", "Asia/Jakarta", "Asia/Singapore", "Asia/Tokyo", "Europe/London", "America/New_York", "America/Los_Angeles", "UTC"].map((tz) => (
                    <button type="button" key={tz || "system"} className={draft.timezone === tz ? "chip active" : "chip"} onClick={() => setDraft({ ...draft, timezone: tz })}>{tz === "" ? "System default" : tz.split("/").pop()?.replace("_", " ")}</button>
                  ))}
                </span></label>
              <label>Email (opsional)
                <input type="email" value={draft.email} placeholder="nama@email.com" onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></label>
              <label>Paket/plan
                <input value={draft.plan} maxLength={60} placeholder="Plus, Pro, Free…" onChange={(e) => setDraft({ ...draft, plan: e.target.value })} /></label>
              <label>Status
                <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as AccountStatus })}>
                  {(Object.keys(STATUS_LABEL) as AccountStatus[]).map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}
                </select></label>
              <label>Sisa kuota % (opsional)
                <input type="number" min={0} max={100} value={draft.quotaPercent ?? ""} placeholder="0-100"
                  onChange={(e) => setDraft({ ...draft, quotaPercent: e.target.value === "" ? null : Number(e.target.value) })} /></label>
              <label>Tanggal reset/perpanjang
                <input type="date" value={draft.resetAt} onChange={(e) => setDraft({ ...draft, resetAt: e.target.value })} /></label>
              <label className="span2">Catatan
                <textarea value={draft.notes} maxLength={500} placeholder="Tanpa password/cookie/token." onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
            </div>
            )}
            <div className="row-actions">
              {formTab === "single" && <button className="btn primary" onClick={() => void submit()}>{editingId ? "Simpan perubahan" : "Create account"}</button>}
              <button className="btn ghost" onClick={() => { setShowForm(false); setEditingId(null); setDraft(emptyDraft()); setFormTab("single"); }}>Batal</button>
            </div>
          </section>
        )}

        <label className="search"><Search size={18} />
          <input type="search" value={query} placeholder="Search conversations, accounts, or groups" onChange={(e) => setQuery(e.target.value)} /></label>
        {tab === "messages" && (
          <div className="chips">
            {["All", ...new Set(accounts.map((a) => a.platform))].map((p) => (
              <button type="button" key={p} className={platformFilter === p ? "chip active" : "chip"} onClick={() => setPlatformFilter(p)}>{p}</button>
            ))}
          </div>
        )}
        {tab === "contacts" && <ContactsPanel accounts={accounts} onOpen={(a) => void open(a)} />}
        {tab === "me" && (
          <MePanel
            accounts={accounts}
            onImportText={(t) => void importText(t)}
            onAssignProxy={(ids, proxy) => { void persist(accounts.map((a) => ids.includes(a.id) ? { ...a, proxyUrl: proxy } : a)); setToast("Node proxy ditempel ke akun terpilih."); }}
            onBatchGroup={(ids, group) => { void persist(accounts.map((a) => ids.includes(a.id) ? { ...a, group } : a)); setToast(group ? `Grup "${group}" diterapkan.` : "Akun dikeluarkan dari grup."); }}
            onBatchDelete={(ids) => { void persist(accounts.filter((a) => !ids.includes(a.id))); setToast("Akun terpilih dihapus dari daftar."); }}
            onOpenMany={(list) => { for (const a of list) void open(a); }}
          />
        )}

        {tab !== "messages" ? null : accounts.length === 0 ? (
          <section className="empty"><Users size={32} /><h2>Belum ada akun</h2>
            <p>Tekan “Tambah akun”, pilih platform, lalu “Buka” untuk login di jendela terisolasi milik akun itu.</p></section>
        ) : visible.length === 0 ? (
          <section className="empty"><Search size={32} /><h2>Tidak ada yang cocok</h2><p>Coba kata pencarian lain.</p></section>
        ) : (
          <div className="grid">
            {visible.map((account) => {
              const days = daysUntil(account.resetAt);
              const isOpen = openIds.includes(account.id);
              return (
                <article className="card" key={account.id}>
                  <div className="card-head">
                    <div className="min0">
                      <h3>{account.label}</h3>
                      <p>{account.platform}{account.group ? ` · ${account.group}` : ""}{account.plan ? ` · ${account.plan}` : ""}{account.email ? ` · ${account.email}` : ""}{account.timezone ? ` · ${account.timezone}` : ""}</p>
                    </div>
                    <span className={`badge ${account.status}`}>{STATUS_LABEL[account.status]}</span>
                  </div>
                  <p className="url">{account.url}{account.proxyUrl ? ` · proxy ${account.proxyUrl}` : ""}</p>
                  {account.quotaPercent !== null && (
                    <div className="quota"><div className="quota-label"><span>Sisa kuota</span><strong>{account.quotaPercent}%</strong></div>
                      <div className="bar"><div style={{ width: `${account.quotaPercent}%` }} className={account.quotaPercent <= 20 ? "low" : account.quotaPercent <= 50 ? "mid" : "high"} /></div></div>
                  )}
                  {days !== null && <p className={days <= 7 ? "warn-text" : "muted"}>{days < 0 ? `Reset lewat ${Math.abs(days)} hari lalu` : days === 0 ? "Reset hari ini" : `Reset ${days} hari lagi`} ({account.resetAt})</p>}
                  {account.notes && <p className="notes">{account.notes}</p>}
                  <div className="row-actions">
                    <button className="btn primary" disabled={busyId === account.id} onClick={() => void open(account)}>
                      <ExternalLink size={16} /> {busyId === account.id ? "Membuka…" : isOpen ? "Fokus jendela" : "Buka"}
                    </button>
                    {isOpen && <button className="btn ghost" onClick={() => void closeAccountWindow(account).then(refreshOpen)}>Tutup jendela</button>}
                    <button className="btn ghost" onClick={() => {
                      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = account;
                      setDraft({ ...emptyDraft(), ...rest }); setEditingId(account.id); setShowForm(true); window.scrollTo({ top: 0, behavior: "smooth" });
                    }}><Pencil size={16} /> Edit</button>
                    {confirmId === account.id ? (<>
                      <button className="btn danger" onClick={() => void remove(account, false)}>Hapus daftar saja</button>
                      <button className="btn danger" onClick={() => void remove(account, true)}>Hapus + profil login</button>
                      <button className="btn ghost" onClick={() => setConfirmId(null)}>Batal</button>
                    </>) : (
                      <button className="btn ghost" onClick={() => setConfirmId(account.id)}><Trash2 size={16} /> Hapus</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
      <BottomNav tab={tab} setTab={setTab} />
    </div>
  );
}
