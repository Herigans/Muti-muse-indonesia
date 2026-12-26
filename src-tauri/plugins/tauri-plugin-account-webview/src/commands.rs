use tauri::{command, AppHandle, Runtime};
use crate::{models::*, AccountWebviewExt, Result};
#[command]
pub(crate) async fn open_account<R: Runtime>(app: AppHandle<R>, payload: OpenAccountRequest) -> Result<OpenAccountResponse> {
    app.account_webview().open_account(payload)
}
#[command]
pub(crate) async fn delete_profile<R: Runtime>(app: AppHandle<R>, payload: DeleteProfileRequest) -> Result<DeleteProfileResponse> {
    app.account_webview().delete_profile(payload)
}
