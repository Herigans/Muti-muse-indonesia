use serde::de::DeserializeOwned;
use tauri::{plugin::{PluginApi, PluginHandle}, AppHandle, Runtime};
use crate::models::*;
#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_account_webview);
pub fn init<R: Runtime, C: DeserializeOwned>(_app: &AppHandle<R>, api: PluginApi<R, C>) -> crate::Result<AccountWebview<R>> {
    #[cfg(target_os = "android")]
    let handle = api.register_android_plugin("com.plugin.account_webview", "AccountWebviewPlugin")?;
    #[cfg(target_os = "ios")]
    let handle = api.register_ios_plugin(init_plugin_account_webview)?;
    Ok(AccountWebview(handle))
}
pub struct AccountWebview<R: Runtime>(PluginHandle<R>);
impl<R: Runtime> AccountWebview<R> {
    pub fn open_account(&self, payload: OpenAccountRequest) -> crate::Result<OpenAccountResponse> {
        self.0.run_mobile_plugin("openAccount", payload).map_err(Into::into)
    }
    pub fn delete_profile(&self, payload: DeleteProfileRequest) -> crate::Result<DeleteProfileResponse> {
        self.0.run_mobile_plugin("deleteProfile", payload).map_err(Into::into)
    }
}
