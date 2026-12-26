import { invoke, isTauri } from "@tauri-apps/api/core";
import type { ManagedAccount } from "./types";

const LOCAL_KEY = "multi-account-native:accounts";
export const runningInTauri = (): boolean => isTauri();

export async function loadAccounts(): Promise<ManagedAccount[]> {
  if (runningInTauri()) return invoke<ManagedAccount[]>("load_accounts");
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as ManagedAccount[]; }
  catch { return []; }
}
export async function saveAccounts(accounts: ManagedAccount[]): Promise<void> {
  if (runningInTauri()) { await invoke("save_accounts", { accounts }); return; }
  localStorage.setItem(LOCAL_KEY, JSON.stringify(accounts));
}
/** Buka jendela akun. Di Tauri: WebView dengan folder profil terpisah per akun.
 *  Di browser biasa (mode dev): tab baru, TIDAK terisolasi. */
export async function openAccountWindow(account: ManagedAccount): Promise<boolean> {
  if (runningInTauri()) return invoke<boolean>("open_account_window", { accountId: account.id });
  window.open(account.url, "_blank", "noopener,noreferrer");
  return false;
}
export const isAndroid = (): boolean => /Android/i.test(navigator.userAgent);
export async function closeAccountWindow(account: ManagedAccount): Promise<void> {
  if (runningInTauri()) await invoke("close_account_window", { accountId: account.id });
}
export async function deleteAccountProfile(account: ManagedAccount): Promise<void> {
  if (runningInTauri()) await invoke("delete_account_profile", { accountId: account.id });
}
export async function listOpenAccountIds(): Promise<string[]> {
  if (!runningInTauri()) return [];
  return invoke<string[]>("list_open_account_ids");
}
