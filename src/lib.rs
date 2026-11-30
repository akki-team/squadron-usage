use squadron_extension_api::{Agent, Extension, host, squadron_extension};

const PANEL: &str = "main";

struct Usage;

impl Extension for Usage {
    fn on_event(name: String, _agent: Option<Agent>, data: String) {
        if name != "panel.message" || !data.contains(r#""type":"ready""#) {
            return;
        }
        let message = match host::usage_stats() {
            Ok(stats) => format!(r#"{{"type":"stats","stats":{stats}}}"#),
            Err(error) => serde_json::json!({ "type": "error", "error": error }).to_string(),
        };
        host::panel_post(PANEL, &message);
    }

    fn run(action: String, _agent: Option<Agent>) -> Result<(), String> {
        match action.as_str() {
            "open" => host::panel_open(PANEL),
            _ => Err(format!("Unknown action {action}.")),
        }
    }
}

squadron_extension!(Usage);
