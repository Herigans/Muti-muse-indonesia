use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};
use crate::models::*;
pub fn init<R: Runtime, C: DeserializeOwned>(app: &AppHandle<R>, _api: PluginApi<R, C>) -> crate::Result<AccountWebview<R>> {
    Ok(AccountWebview(app.clone()))
}
pub struct AccountWebview<R: Runtime>(AppHandle<R>);
impl<R: Runtime> AccountWebview<R> {
    /// Desktop memakai WebviewWindow + data_directory di aplikasi utama,
    /// plugin ini hanya jalur Android.
    pub fn open_account(&self, _payload: OpenAccountRequest) -> crate::Result<OpenAccountResponse> {
        Ok(OpenAccountResponse { profile_supported: false })
    }
    pub fn delete_profile(&self, _payload: DeleteProfileRequest) -> crate::Result<DeleteProfileResponse> {
        Ok(DeleteProfileResponse { deleted: false })
    }
}
