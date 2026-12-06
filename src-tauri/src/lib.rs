// The installed app for the computers of a dry dock. It shows the same interface as the web app, from
// files bundled with the app, and works with the site server whose address is typed at first launch.
//
// - Requests to the site server go through the HTTP plugin: the page's own fetch would be held back by
//   the webview's rules on plain-HTTP addresses of the site network.
// - Files the app hands over (daily report, time sheet, database backup) are saved where the person
//   chooses, with the save dialog: webviews do not all download files the way a browser does.

use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

/// Asks where to save a file, then writes it there. The request body is the file itself; its
/// suggested name comes percent-encoded in the `X-File-Name` header. Resolves `false` when the
/// person cancels the dialog.
#[tauri::command]
async fn save_file(window: tauri::Window, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("expected the file's bytes".into());
    };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(|v| percent_encoding::percent_decode_str(v).decode_utf8_lossy().into_owned())
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "drydock-safety".into());
    // Runs off the main thread (async command), where the blocking dialog is allowed.
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(&name)
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, data).map_err(|e| e.to_string())?;
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![save_file])
        .run(tauri::generate_context!())
        .expect("error while running DryDock Safety");
}
