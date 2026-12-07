//! Quiet mode: mutes the computer's notification pop-ups while a focus interval runs, and puts
//! things back the way they were afterwards (or when the app closes).
//!
//! - Windows: turns off app notification banners (the "Notifications" switch in Settings) and
//!   restores the student's previous choice afterwards.
//! - macOS: Apple offers apps no way to switch Focus directly, so DearIvy runs two Shortcuts the
//!   student makes once ("DearIvy Quiet On" and "DearIvy Quiet Off", each with a Set Focus action).

use std::sync::Mutex;

static PREVIOUS: Mutex<Option<u32>> = Mutex::new(None);

#[cfg(windows)]
fn set(on: bool) -> Result<String, String> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\PushNotifications")
        .map_err(|e| e.to_string())?;
    let mut prev = PREVIOUS.lock().unwrap();
    if on {
        if prev.is_none() {
            *prev = Some(key.get_value::<u32, _>("ToastEnabled").unwrap_or(1));
        }
        key.set_value("ToastEnabled", &0u32).map_err(|e| e.to_string())?;
        Ok("Notification banners are off".into())
    } else {
        // Only undo our own change: if DearIvy didn't mute, leave the student's setting alone.
        let Some(restore) = prev.take() else { return Ok("Nothing to restore".into()) };
        key.set_value("ToastEnabled", &restore).map_err(|e| e.to_string())?;
        Ok("Notification banners are back".into())
    }
}

#[cfg(target_os = "macos")]
fn set(on: bool) -> Result<String, String> {
    let name = if on { "DearIvy Quiet On" } else { "DearIvy Quiet Off" };
    let mut prev = PREVIOUS.lock().unwrap();
    if !on && prev.is_none() {
        return Ok("Nothing to restore".into());
    }
    let out = std::process::Command::new("/usr/bin/shortcuts")
        .args(["run", name])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(format!("setup: the Shortcut \"{name}\" was not found"));
    }
    *prev = if on { Some(1) } else { None };
    Ok(if on { "Focus is on".into() } else { "Focus is off".into() })
}

#[cfg(not(any(windows, target_os = "macos")))]
fn set(_on: bool) -> Result<String, String> {
    Err("unsupported".into())
}

#[tauri::command]
pub fn set_quiet(on: bool) -> Result<String, String> {
    set(on)
}

/// Called when the app closes, so notifications never stay muted by accident.
pub fn restore() {
    if PREVIOUS.lock().map(|p| p.is_some()).unwrap_or(false) {
        let _ = set(false);
    }
}
