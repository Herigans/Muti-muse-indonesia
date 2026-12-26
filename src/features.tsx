import { useEffect, useState } from "react";
import { parseProxy } from "./logic";
import type { ManagedAccount } from "./types";

function useLocal<T>(key: string, init: T) {
  const [value, setValue] = useState<T>(() => {
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : init; } catch { return init; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* abaikan */ } }, [key, value]);
  return [value, setValue] as const;
}

export function BottomNav({ tab, setTab }: { tab: string; setTab: (t: "messages" | "contacts" | "me") => void }) {
  const items = [["messages", "Messages"], ["contacts", "Contacts"], ["me", "Me"]] as const;
  return (
    <nav className="bottom-nav" aria-label="Utama">
      {items.map(([id, label]) => (
        <button key={id} type="button" className={tab === id ? "bnav active" : "bnav"} onClick={() => setTab(id)}>{label}</button>
      ))}
    </nav>
  );
}

export function ContactsPanel({ accounts, onOpen }: { accounts: ManagedAccount[]; onOpen: (a: ManagedAccount) => void }) {
  const groups = new Map<string, ManagedAccount[]>();
  for (const a of accounts) {
    const key = a.group ? `${a.platform} · ${a.group}` : a.platform;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  if (accounts.length === 0) return <section className="empty"><h2>Belum ada kontak akun</h2><p>Tambahkan akun di tab Messages.</p></section>;
  return (
    <div className="stack">
      {[...groups.entries()].map(([name, list]) => (
        <section className="card" key={name}>
          <h3>{name} <span className="muted">{list.length} akun</span></h3>
          {list.map((a) => (
            <div className="contact-row" key={a.id}>
              <span className="avatar">{a.label.slice(0, 1).toUpperCase()}</span>
              <span className="min0"><strong>{a.label}</strong><small>{a.email || a.url}{a.quotaPercent !== null ? ` · kuota ${a.quotaPercent}%` : ""}</small></span>
              <button className="btn ghost" onClick={() => onOpen(a)}>Open conversation</button>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

async function deriveKey(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: 150_000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function MePanel({ accounts, onImportText, onAssignProxy, onBatchGroup, onBatchDelete, onOpenMany }: {
  accounts: ManagedAccount[];
  onImportText: (text: string) => void;
  onAssignProxy: (ids: string[], proxy: string) => void;
  onBatchGroup: (ids: string[], group: string) => void;
  onBatchDelete: (ids: string[]) => void;
  onOpenMany: (list: ManagedAccount[]) => void;
}) {
  const [notebook, setNotebook] = useLocal("mam-notebook", "");
  const [shortcuts, setShortcuts] = useLocal<{ cmd: string; name: string; text: string }[]>("mam-shortcuts", [
    { cmd: "/sum", name: "Ringkasan inti", text: "Ringkas inti pembahasan di atas." },
    { cmd: "/tr", name: "Terjemahkan", text: "Terjemahkan teks berikut ke bahasa Indonesia." },
    { cmd: "/code", name: "Review kode", text: "Review kode ini: cari bug, risiko keamanan, dan perbaikan." },
  ]);
  const [sc, setSc] = useState({ cmd: "", name: "", text: "" });
  const [sites, setSites] = useLocal<{ name: string; url: string }[]>("mam-sites", []);
  const [site, setSite] = useState({ name: "", url: "" });
  const [poolText, setPoolText] = useLocal("mam-proxy-pool", "");
  const [selected, setSelected] = useState<string[]>([]);
  const [targetGroup, setTargetGroup] = useState("");
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [broadcast, setBroadcast] = useState("Hello");
  const nodes = poolText.split("\n").map((l) => l.trim()).filter(Boolean);
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function exportEncrypted() {
    if (pass.length < 6) { setMsg("Passphrase backup minimal 6 karakter."); return; }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pass, salt);
    const plain = new TextEncoder().encode(JSON.stringify({ app: "multi-account-native", version: 2, accounts }));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain);
    const payload = JSON.stringify({ format: "mam-encrypted-backup", salt: b64(salt), iv: b64(iv), data: b64(cipher) }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "multi-account-backup.maam.json"; a.click();
    URL.revokeObjectURL(url);
    setMsg("Backup terenkripsi AES-256-GCM terunduh. Simpan passphrase-nya, tidak bisa dipulihkan.");
  }
  async function importEncrypted(file: File) {
    try {
      const payload = JSON.parse(await file.text()) as { salt: string; iv: string; data: string };
      const key = await deriveKey(pass, unb64(payload.salt));
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(payload.iv) as BufferSource }, key, unb64(payload.data) as BufferSource);
      onImportText(new TextDecoder().decode(plain));
      setMsg("Backup berhasil didekripsi dan diimpor.");
    } catch { setMsg("Gagal dekripsi: passphrase salah atau file rusak."); }
  }

  const available = accounts.filter((a) => a.status === "active").length;
  const limited = accounts.filter((a) => a.status === "limited" || a.status === "expired").length;
  return (
    <div className="stack">
      {msg && <p className="toast" role="status">{msg}</p>}
      <section className="card">
        <h3>Quota and sign-in dashboard</h3>
        <div className="dash-grid">
          <div><strong>{accounts.length}</strong><span>Total accounts</span></div>
          <div><strong>{available}</strong><span>Available</span></div>
          <div><strong>{limited}</strong><span>Limited or failed</span></div>
          <div><strong>{accounts.filter((a) => a.quotaPercent !== null && a.quotaPercent <= 20).length}</strong><span>Quota low</span></div>
        </div>
        {accounts.map((a) => (
          <div className="contact-row" key={a.id}>
            <span className="min0"><strong>{a.platform} · {a.label}</strong><small>{a.status}{a.resetAt ? ` · reset ${a.resetAt}` : ""}</small></span>
            <strong>{a.quotaPercent !== null ? `${a.quotaPercent}%` : "—"}</strong>
          </div>
        ))}
      </section>

      <section className="card">
        <h3>Groups &amp; Batch Management</h3>
        <div className="row-actions">
          <button className="btn ghost" onClick={() => setSelected(accounts.map((a) => a.id))}>Select all</button>
          <button className="btn ghost" onClick={() => setSelected([])}>Clear</button>
          <span className="muted">{selected.length} selected</span>
        </div>
        {accounts.map((a) => (
          <label className="check-row" key={a.id}>
            <input type="checkbox" checked={selected.includes(a.id)} onChange={() => toggle(a.id)} />
            <span>{a.label}</span><small>{a.platform}{a.group ? ` · ${a.group}` : ""}</small>
          </label>
        ))}
        <div className="proxy-row">
          <input value={targetGroup} placeholder="Target group name" onChange={(e) => setTargetGroup(e.target.value)} />
          <button className="btn primary" disabled={!selected.length} onClick={() => onBatchGroup(selected, targetGroup.trim())}>Apply Group</button>
        </div>
        <div className="row-actions">
          <button className="btn ghost" disabled={!selected.length} onClick={() => onBatchGroup(selected, "")}>Remove from Group</button>
          <button className="btn danger" disabled={!selected.length} onClick={() => { onBatchDelete(selected); setSelected([]); }}>Batch Delete</button>
        </div>
      </section>

      <section className="card">
        <h3>Proxy pools</h3>
        <p className="muted">Satu node per baris: http/https/socks5/vless/vmess/trojan. Node terpilih bisa ditempel ke akun terpilih di atas.</p>
        <textarea value={poolText} placeholder={"vless://uuid@host:443?security=tls#SG-1\nsocks5://user:pass@host:1080"} onChange={(e) => setPoolText(e.target.value)} />
        {nodes.map((n, i) => {
          const p = parseProxy(n);
          return (
            <div className="contact-row" key={i}>
              <span className="min0"><strong>{p.ok ? `${p.protocol} ${p.host}:${p.port}` : "Node tidak valid"}</strong><small>{p.ok ? (p.remark || (p.needsCore ? "butuh core sing-box" : "siap pakai")) : p.error}</small></span>
              <button className="btn ghost" disabled={!selected.length || !p.ok} onClick={() => onAssignProxy(selected, n)}>Assign</button>
            </div>
          );
        })}
      </section>

      <section className="card">
        <h3>1-Click Broadcast / Group chat</h3>
        <p className="muted">Pesan disalin, lalu jendela akun terpilih dibuka satu per satu untuk ditempel. Aplikasi tidak mengirim pesan atas namamu tanpa kamu tempel sendiri.</p>
        <textarea value={broadcast} onChange={(e) => setBroadcast(e.target.value)} />
        <div className="row-actions">
          <button className="btn primary" disabled={!selected.length} onClick={async () => {
            try { await navigator.clipboard.writeText(broadcast); } catch { /* abaikan */ }
            onOpenMany(accounts.filter((a) => selected.includes(a.id)));
          }}>Copy &amp; open {selected.length} accounts</button>
        </div>
      </section>

      <section className="card">
        <h3>Custom isolated sites</h3>
        <div className="proxy-row">
          <input value={site.name} placeholder="Site name (e.g. Kimi)" onChange={(e) => setSite({ ...site, name: e.target.value })} />
          <input value={site.url} placeholder="Entry URL https://…" onChange={(e) => setSite({ ...site, url: e.target.value })} />
          <button className="btn primary" onClick={() => {
            if (!site.name.trim() || !site.url.startsWith("https://")) { setMsg("Nama situs dan URL https wajib diisi."); return; }
            setSites([...sites, { name: site.name.trim(), url: site.url.trim() }]); setSite({ name: "", url: "" });
          }}>+ Add</button>
        </div>
        {sites.map((s, i) => (
          <div className="contact-row" key={i}><span className="min0"><strong>{s.name}</strong><small>{s.url}</small></span>
            <button className="btn ghost" onClick={() => setSites(sites.filter((_, j) => j !== i))}>Delete</button></div>
        ))}
        <p className="muted">Situs kustom dipakai lewat pilihan platform “Kustom” + URL ini saat tambah akun.</p>
      </section>

      <section className="card">
        <h3>Global Notebook</h3>
        <textarea className="notebook" value={notebook} placeholder="Catatan Markdown dan snippet AI, tersimpan lokal di perangkat ini." onChange={(e) => setNotebook(e.target.value)} />
      </section>

      <section className="card">
        <h3>Prompt shortcuts</h3>
        {shortcuts.map((s, i) => (
          <div className="contact-row" key={i}>
            <span className="min0"><strong>{s.cmd}</strong> {s.name}<small>{s.text}</small></span>
            <button className="btn ghost" onClick={async () => { try { await navigator.clipboard.writeText(s.text); setMsg(`Prompt ${s.cmd} disalin.`); } catch { setMsg("Gagal menyalin."); } }}>Copy</button>
            <button className="btn ghost" onClick={() => setShortcuts(shortcuts.filter((_, j) => j !== i))}>Delete</button>
          </div>
        ))}
        <div className="form-grid">
          <input value={sc.cmd} placeholder="Shortcut (/sum)" onChange={(e) => setSc({ ...sc, cmd: e.target.value })} />
          <input value={sc.name} placeholder="Template name" onChange={(e) => setSc({ ...sc, name: e.target.value })} />
          <textarea className="span2" value={sc.text} placeholder="Enter the prompt text…" onChange={(e) => setSc({ ...sc, text: e.target.value })} />
        </div>
        <button className="btn primary" onClick={() => {
          if (!sc.cmd.trim() || !sc.text.trim()) { setMsg("Shortcut dan teks prompt wajib diisi."); return; }
          setShortcuts([...shortcuts, { cmd: sc.cmd.trim(), name: sc.name.trim(), text: sc.text.trim() }]); setSc({ cmd: "", name: "", text: "" });
        }}>+ New template</button>
      </section>

      <section className="card">
        <h3>Encrypted sync / backup</h3>
        <p className="muted">Backup metadata akun terenkripsi AES-256-GCM dengan passphrase kamu. Cookie/sesi login tidak ikut — login ulang di tiap perangkat.</p>
        <div className="proxy-row">
          <input type="password" value={pass} placeholder="Encryption passphrase" onChange={(e) => setPass(e.target.value)} />
          <button className="btn primary" onClick={() => void exportEncrypted()}>Export backup</button>
        </div>
        <label className="btn ghost file-btn">Decrypt and import
          <input type="file" accept=".json,.maam" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importEncrypted(f); e.target.value = ""; }} />
        </label>
      </section>
    </div>
  );
}
