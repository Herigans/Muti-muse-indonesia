const COMMANDS: &[&str] = &["open_account", "delete_profile"];
fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
