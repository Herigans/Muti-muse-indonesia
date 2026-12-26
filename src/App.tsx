import { Download, ExternalLink, Pencil, Plus, Search, ShieldCheck, Trash2, Upload, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { daysUntil, emptyDraft, parseImport, serializeExport, validateDraft } from "./logic";
import { closeAccountWindow, deleteAccountProfile, isAndroid, listOpenAccountIds, loadAccounts, openAccountWindow, runningInTauri, saveAccounts } from "./storage";
import { PLATFORM_PRESETS, type AccountDraft, type AccountStatus, type ManagedAccount } from "./types";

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
    return q ? accounts.filter((a) => [a.label, a.platform, a.email, a.plan].join(" ").toLowerCase().includes(q)) : accounts;
  }, [accounts, query]);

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
  async function importJson(file: File) {
    if (file.size > 1_000_000) { setError("File impor maksimal 1 MB."); return; }
    const result = parseImport(await file.text());
    if (!result.ok) { setError(result.error); return; }
    await persist([...result.accounts, ...accounts]);
    setToast(`${result.accounts.length} akun diimpor. Sesi login tidak ikut terbawa, login ulang di tiap jendela.`);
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
          <section className="card form-card">
            <h2>{editingId ? "Edit akun" : "Akun baru"}</h2>
            <div className="form-grid">
              <label>Label akun *
                <input value={draft.label} maxLength={80} placeholder="mis. ChatGPT utama" onChange={(e) => setDraft({ ...draft, label: e.target.value })} /></label>
              <label>Platform
                <select value={draft.platform} onChange={(e) => {
                  const preset = PLATFORM_PRESETS.find((p) => p.name === e.target.value);
                  setDraft({ ...draft, platform: e.target.value, url: preset && preset.url ? preset.url : draft.url });
                }}>{PLATFORM_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select></label>
              <label className="span2">URL platform (https) *
                <input value={draft.url} placeholder="https://…" onChange={(e) => setDraft({ ...draft, url: e.target.value })} /></label>
              <label>Email (opsional)
                <input type="email" value={draft.email} placeholder="nama@email.com" onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></label>
              <label>Paket/plan
                <input value={draft.plan} maxLength={60} placeholder="Plus, Pro, Free…" onChange={(e) => setDraft({ ...draft, plan: e.target.value })} /></label>
              <label>Status
                <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as AccountStatus })}>
                  {(Object.keys(STATUS_LABEL) as AccountStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select></label>
              <label>Sisa kuota % (opsional)
                <input type="number" min={0} max={100} value={draft.quotaPercent ?? ""} placeholder="0-100"
                  onChange={(e) => setDraft({ ...draft, quotaPercent: e.target.value === "" ? null : Number(e.target.value) })} /></label>
              <label>Tanggal reset/perpanjang
                <input type="date" value={draft.resetAt} onChange={(e) => setDraft({ ...draft, resetAt: e.target.value })} /></label>
              <label>Proxy per akun (opsional)
                <input value={draft.proxyUrl} placeholder="socks5://127.0.0.1:1080" onChange={(e) => setDraft({ ...draft, proxyUrl: e.target.value })} /></label>
              <label className="span2">Catatan
                <textarea value={draft.notes} maxLength={500} placeholder="Tanpa password/cookie/token." onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
            </div>
            <div className="row-actions">
              <button className="btn primary" onClick={() => void submit()}>{editingId ? "Simpan perubahan" : "Tambahkan"}</button>
              <button className="btn ghost" onClick={() => { setShowForm(false); setEditingId(null); setDraft(emptyDraft()); }}>Batal</button>
            </div>
          </section>
        )}

        <label className="search"><Search size={18} />
          <input type="search" value={query} placeholder="Cari label, platform, email…" onChange={(e) => setQuery(e.target.value)} /></label>

        {accounts.length === 0 ? (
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
                      <p>{account.platform}{account.plan ? ` · ${account.plan}` : ""}{account.email ? ` · ${account.email}` : ""}</p>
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
                      setDraft(rest); setEditingId(account.id); setShowForm(true); window.scrollTo({ top: 0, behavior: "smooth" });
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
    </div>
  );
}
