use tauri::{
  plugin::{Builder, TauriPlugin},
  Manager, Runtime,
};

pub use models::*;

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

mod commands;
mod error;
mod models;

pub use error::{Error, Result};

#[cfg(desktop)]
use desktop::AccountWebview;
#[cfg(mobile)]
use mobile::AccountWebview;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`] and [`tauri::Window`] to access the account-webview APIs.
pub trait AccountWebviewExt<R: Runtime> {
  fn account_webview(&self) -> &AccountWebview<R>;
}

impl<R: Runtime, T: Manager<R>> crate::AccountWebviewExt<R> for T {
  fn account_webview(&self) -> &AccountWebview<R> {
    self.state::<AccountWebview<R>>().inner()
  }
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
  Builder::new("account-webview")
    .invoke_handler(tauri::generate_handler![commands::open_account, commands::delete_profile])
    .setup(|app, api| {
      #[cfg(mobile)]
      let account_webview = mobile::init(app, api)?;
      #[cfg(desktop)]
      let account_webview = desktop::init(app, api)?;
      app.manage(account_webview);
      Ok(())
    })
    .build()
}
