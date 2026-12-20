//! Assistant: talks to Ollama, a local model runner, on this PC only. Nothing leaves the machine.
//! The page builds the request; this side only ever calls Ollama's own address, never one the page picks.

use std::time::Duration;

use serde_json::Value;

const OLLAMA: &str = "http://127.0.0.1:11434";

fn agent(read_secs: u64) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(2))
        .timeout_read(Duration::from_secs(read_secs))
        .build()
}

/// Turns a failed call into a message for the chat. "offline" means Ollama isn't running.
fn explain(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(_, resp) => resp
            .into_json::<Value>()
            .ok()
            .and_then(|v| v["error"].as_str().map(String::from))
            .unwrap_or_else(|| "Ollama couldn't answer.".into()),
        ureq::Error::Transport(_) => "offline".into(),
    }
}

/// Names of the models Ollama has downloaded.
#[tauri::command]
pub async fn assistant_models() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let tags: Value = agent(5)
            .get(&format!("{OLLAMA}/api/tags"))
            .call()
            .map_err(explain)?
            .into_json()
            .map_err(|e| e.to_string())?;
        Ok(tags["models"]
            .as_array()
            .map(|list| list.iter().filter_map(|m| m["name"].as_str().map(String::from)).collect())
            .unwrap_or_default())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// One chat request to Ollama (`/api/chat`, not streamed). The first one also loads the model, which takes a while.
#[tauri::command]
pub async fn assistant_chat(body: Value) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        agent(300)
            .post(&format!("{OLLAMA}/api/chat"))
            .send_json(body)
            .map_err(explain)?
            .into_json::<Value>()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------- Setup help: is Ollama installed, start it, open its download page ----------

/// Where Ollama's installer puts it, or wherever `ollama.exe` is on PATH.
fn find_ollama() -> Option<std::path::PathBuf> {
    let installed = std::env::var_os("LOCALAPPDATA")
        .map(|d| std::path::PathBuf::from(d).join("Programs").join("Ollama").join("ollama.exe"))
        .filter(|p| p.is_file());
    installed.or_else(|| {
        std::env::split_paths(&std::env::var_os("PATH")?)
            .map(|dir| dir.join("ollama.exe"))
            .find(|p| p.is_file())
    })
}

#[tauri::command]
pub fn assistant_ollama_installed() -> bool {
    find_ollama().is_some()
}

/// Starts Ollama the way its Start menu shortcut does (the tray app), or its server if there's no tray app.
#[tauri::command]
pub fn assistant_start_ollama() -> Result<(), String> {
    use std::process::Command;
    let exe = find_ollama().ok_or("Ollama isn't installed")?;
    let tray = exe.with_file_name("ollama app.exe");
    let mut cmd = if tray.is_file() {
        Command::new(tray)
    } else {
        let mut c = Command::new(exe);
        c.arg("serve");
        c
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn().map(|_| ()).map_err(|e| format!("Couldn't start Ollama: {e}"))
}

/// Opens Ollama's Windows download page. The address is fixed here, so the page can't open anything else.
#[tauri::command]
pub fn assistant_open_download(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url("https://ollama.com/download/windows", None::<&str>)
        .map_err(|e| e.to_string())
}
