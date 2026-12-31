//! PodFetch Desktop: the web UI of your PodFetch server in a native window,
//! with a tray icon, autostart and a hint when a newer release is out.

mod server;
mod settings;
mod update;

use settings::{Settings, SettingsFile};
use tauri::menu::{CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;

const MAIN_WINDOW: &str = "main";
/// Passed by the autostart entry: start in the tray instead of opening the window.
const MINIMIZED_FLAG: &str = "--minimized";

/// The bundled setup page; Windows serves app pages from http://tauri.localhost.
fn setup_page() -> Url {
    let origin = if cfg!(windows) {
        "http://tauri.localhost"
    } else {
        "tauri://localhost"
    };
    Url::parse(&format!("{origin}/index.html")).expect("valid setup page URL")
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(MAIN_WINDOW)
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Connects to a server: checks that PodFetch answers there, remembers it and
/// opens its web UI. Returns the web UI's address.
#[tauri::command]
async fn connect(
    app: AppHandle,
    settings: State<'_, SettingsFile>,
    url: String,
) -> Result<String, String> {
    let server = server::normalize_server_url(&url)?;
    server::check_server(&server).await?;
    settings.save(&Settings {
        server_url: Some(server.to_string()),
    })?;

    let ui = server::ui_url(&server);
    if let Some(window) = main_window(&app) {
        window
            .navigate(ui.clone())
            .map_err(|error| error.to_string())?;
    }
    Ok(ui.to_string())
}

/// The server the app is connected to, for prefilling the setup page.
#[tauri::command]
fn current_server(settings: State<'_, SettingsFile>) -> Option<String> {
    settings.load().server_url
}

/// Whether a link that wants a new tab may be handed to the system. Show notes come from the
/// internet, so only web and mail addresses go there, never a file or another program's scheme.
fn opens_outside(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "mailto")
}

fn create_main_window(app: &AppHandle, start_minimized: bool) -> tauri::Result<WebviewWindow> {
    let saved = app.state::<SettingsFile>().load().server_url;
    let start = saved
        .and_then(|url| server::normalize_server_url(&url).ok())
        .map(|server| WebviewUrl::External(server::ui_url(&server)))
        .unwrap_or_else(|| WebviewUrl::App("index.html".into()));

    let links = app.clone();
    let window = WebviewWindowBuilder::new(app, MAIN_WINDOW, start)
        .title("PodFetch")
        .inner_size(1280.0, 820.0)
        .min_inner_size(420.0, 560.0)
        .visible(!start_minimized)
        // The app has only one window, so such links go to the browser.
        .on_new_window(move |url, _features| {
            if opens_outside(&url) {
                let _ = links.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .build()?;

    // Closing keeps PodFetch in the tray, so playback goes on; "Quit" ends it.
    let handle = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = handle.hide();
        }
    });
    Ok(window)
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let open = MenuItemBuilder::with_id("open", "Open PodFetch").build(app)?;
    let change_server = MenuItemBuilder::with_id("change-server", "Change server…").build(app)?;
    let autostart: CheckMenuItem<_> =
        CheckMenuItemBuilder::with_id("autostart", "Start with the system")
            .checked(autostart_enabled)
            .build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
    let menu = MenuBuilder::new(app)
        .item(&open)
        .item(&change_server)
        .separator()
        .item(&autostart)
        .separator()
        .item(&quit)
        .build()?;

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("PodFetch")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => show_main_window(app),
            "change-server" => {
                if let Some(window) = main_window(app) {
                    let _ = window.navigate(setup_page());
                }
                show_main_window(app);
            }
            "autostart" => {
                let launcher = app.autolaunch();
                let enable = !launcher.is_enabled().unwrap_or(false);
                let _ = if enable {
                    launcher.enable()
                } else {
                    launcher.disable()
                };
                let _ = autostart.set_checked(launcher.is_enabled().unwrap_or(enable));
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// Offers the download page once at startup when GitHub has a newer release.
fn offer_update(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Some(latest) = update::check_for_update(env!("CARGO_PKG_VERSION")).await else {
            return;
        };
        let opener = app.clone();
        app.dialog()
            .message(format!(
                "PodFetch Desktop {latest} is available (you have {}). Open the download page?",
                env!("CARGO_PKG_VERSION")
            ))
            .title("Update available")
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Download".into(),
                "Later".into(),
            ))
            .show(move |download| {
                if download {
                    let _ = opener
                        .opener()
                        .open_url(update::RELEASES_PAGE, None::<&str>);
                }
            });
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // First: a second start only brings the running app to the front.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app)
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![MINIMIZED_FLAG]),
        ))
        .plugin(tauri_plugin_dialog::init())
        // Its own script would catch the clicks on links first and then fail, as pages from the
        // server may not call the plugin.
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![connect, current_server])
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            app.manage(SettingsFile::new(config_dir.join("settings.json")));

            let start_minimized = std::env::args().any(|arg| arg == MINIMIZED_FLAG);
            create_main_window(app.handle(), start_minimized)?;
            create_tray(app.handle())?;
            offer_update(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running PodFetch Desktop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_and_mail_addresses_leave_the_app() {
        let outside = |url: &str| opens_outside(&Url::parse(url).unwrap());
        assert!(outside("https://example.com/show"));
        assert!(outside("http://example.com/show"));
        assert!(outside("mailto:show@example.com"));
        assert!(!outside("file:///etc/passwd"));
        assert!(!outside("steam://run/1"));
        assert!(!outside("javascript:alert(1)"));
    }
}
