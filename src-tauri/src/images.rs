//! Pictures and GIFs placed in scripts. Each is kept as a file in an `images` folder next to
//! data.json; scripts only hold the file name, so the save file stays small.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;

use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager};

const MAX_BYTES: usize = 40 * 1024 * 1024;
const EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "gif", "webp"];

fn images_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("images");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Only names this module made: no folders, one of the picture extensions.
fn valid_name(name: &str) -> bool {
    let Some((stem, ext)) = name.rsplit_once('.') else { return false };
    !stem.is_empty()
        && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        && EXTENSIONS.contains(&ext)
}

/// Saves a picture sent as the raw request body, with its extension in the `x-ext` header.
/// The name comes from the content, so adding the same picture twice keeps one file.
#[tauri::command]
pub fn image_save(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The picture didn't arrive.".into());
    };
    if bytes.is_empty() {
        return Err("That file is empty.".into());
    }
    if bytes.len() > MAX_BYTES {
        return Err("That picture is over 40 MB. Try a smaller one.".into());
    }
    let ext = request
        .headers()
        .get("x-ext")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !EXTENSIONS.contains(&ext.as_str()) {
        return Err("Only PNG, JPG, GIF and WebP pictures can be added.".into());
    }
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    let name = format!("{:016x}-{}.{}", hasher.finish(), bytes.len(), ext);
    let path = images_dir(&app)?.join(&name);
    if !path.exists() {
        fs::write(&path, bytes).map_err(|e| format!("Couldn't save the picture: {e}"))?;
    }
    Ok(name)
}

/// The bytes of a saved picture, sent back as binary (an ArrayBuffer in the page).
#[tauri::command]
pub fn image_read(app: AppHandle, file: String) -> Result<Response, String> {
    if !valid_name(&file) {
        return Err("Unknown picture.".into());
    }
    let bytes = fs::read(images_dir(&app)?.join(&file)).map_err(|_| "This picture's file is missing.".to_string())?;
    Ok(Response::new(bytes))
}
