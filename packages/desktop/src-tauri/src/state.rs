use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tokio::time::{sleep, Duration};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub role: String,
    pub status: String,
    pub description: String,
    pub model: String,
    pub task_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: String,
    pub status: String,
    pub priority: String,
    pub agent_id: Option<String>,
    pub project_id: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub logs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: String,
    pub agent_count: u32,
    pub task_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub theme: String,
    pub default_model: String,
    pub api_key: String,
    pub log_level: String,
    pub auto_assign: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub id: String,
    pub timestamp: u64,
    pub level: String,
    pub agent_id: Option<String>,
    pub task_id: Option<String>,
    pub message: String,
}

pub struct AppState {
    pub agents: Mutex<Vec<Agent>>,
    pub tasks: Mutex<Vec<Task>>,
    pub projects: Mutex<Vec<Project>>,
    pub logs: Mutex<Vec<LogEntry>>,
    pub settings: Mutex<Settings>,
    /// Resolved project root (where packages/cli/dist/index.js lives)
    pub project_root: Mutex<String>,
}

impl AppState {
    pub fn new() -> Self {
        let agents = vec![
            Agent {
                id: "agent-secretary".to_string(),
                name: "Secretary".to_string(),
                role: "secretary".to_string(),
                status: "idle".to_string(),
                description: "Task coordination and scheduling".to_string(),
                model: "claude-sonnet-4".to_string(),
                task_count: 3,
            },
            Agent {
                id: "agent-architect".to_string(),
                name: "Architect".to_string(),
                role: "architect".to_string(),
                status: "working".to_string(),
                description: "System design and knowledge management".to_string(),
                model: "claude-sonnet-4".to_string(),
                task_count: 2,
            },
            Agent {
                id: "agent-programmer".to_string(),
                name: "Programmer".to_string(),
                role: "programmer".to_string(),
                status: "working".to_string(),
                description: "Code implementation and testing".to_string(),
                model: "claude-sonnet-4".to_string(),
                task_count: 5,
            },
            Agent {
                id: "agent-hr".to_string(),
                name: "HR".to_string(),
                role: "hr".to_string(),
                status: "idle".to_string(),
                description: "Agent lifecycle and governance".to_string(),
                model: "claude-sonnet-4".to_string(),
                task_count: 1,
            },
            Agent {
                id: "agent-auditor".to_string(),
                name: "Auditor".to_string(),
                role: "auditor".to_string(),
                status: "idle".to_string(),
                description: "Quality assurance and review".to_string(),
                model: "claude-sonnet-4".to_string(),
                task_count: 0,
            },
        ];

        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs();

        let tasks = vec![
            Task {
                id: "task-001".to_string(),
                title: "Implement Desktop UI".to_string(),
                description: "Build the Tauri + React desktop application".to_string(),
                status: "in_progress".to_string(),
                priority: "high".to_string(),
                agent_id: Some("agent-programmer".to_string()),
                project_id: "project-agent-team".to_string(),
                created_at: now - 3600,
                updated_at: now - 600,
                logs: vec![
                    "Starting implementation...".to_string(),
                    "Setting up Tauri project structure".to_string(),
                    "Creating React components".to_string(),
                ],
            },
            Task {
                id: "task-002".to_string(),
                title: "Design System Architecture".to_string(),
                description: "Define the overall system architecture".to_string(),
                status: "completed".to_string(),
                priority: "high".to_string(),
                agent_id: Some("agent-architect".to_string()),
                project_id: "project-agent-team".to_string(),
                created_at: now - 7200,
                updated_at: now - 1800,
                logs: vec![
                    "Architecture design completed".to_string(),
                    "Documentation written".to_string(),
                ],
            },
            Task {
                id: "task-003".to_string(),
                title: "Agent Lifecycle Management".to_string(),
                description: "Implement HR governance workflows".to_string(),
                status: "pending".to_string(),
                priority: "medium".to_string(),
                agent_id: Some("agent-hr".to_string()),
                project_id: "project-agent-team".to_string(),
                created_at: now - 1800,
                updated_at: now - 1800,
                logs: vec![],
            },
            Task {
                id: "task-004".to_string(),
                title: "Setup Core SDK".to_string(),
                description: "Initialize @agentic-os/core package".to_string(),
                status: "completed".to_string(),
                priority: "high".to_string(),
                agent_id: Some("agent-programmer".to_string()),
                project_id: "project-agent-team".to_string(),
                created_at: now - 10800,
                updated_at: now - 5400,
                logs: vec![
                    "Core SDK initialized".to_string(),
                    "Tests passing".to_string(),
                ],
            },
            Task {
                id: "task-005".to_string(),
                title: "Code Review".to_string(),
                description: "Review the implementation quality".to_string(),
                status: "pending".to_string(),
                priority: "low".to_string(),
                agent_id: Some("agent-auditor".to_string()),
                project_id: "project-agent-team".to_string(),
                created_at: now - 900,
                updated_at: now - 900,
                logs: vec![],
            },
        ];

        let projects = vec![Project {
            id: "project-agent-team".to_string(),
            name: "Agent Team".to_string(),
            description: "Multi-agent orchestration system".to_string(),
            agent_count: 5,
            task_count: 5,
        }];

        let settings = Settings {
            theme: "dark".to_string(),
            default_model: "claude-sonnet-4".to_string(),
            api_key: "".to_string(),
            log_level: "info".to_string(),
            auto_assign: true,
        };

        // Resolve the project root:
        // Priority: AGENTIC_OS_PROJECT_ROOT env > parent of Cargo manifest > cwd
        let project_root = std::env::var("AGENTIC_OS_PROJECT_ROOT").unwrap_or_else(|_| {
            // In development (cargo run), __file__ is in packages/desktop/src-tauri/src/
            // The monorepo root is 3 levels up from CARGO_MANIFEST_DIR
            if let Ok(manifest_dir) = std::env::var("CARGO_MANIFEST_DIR") {
                let p = std::path::Path::new(&manifest_dir);
                // packages/desktop/src-tauri -> packages/desktop -> packages -> monorepo root
                if let Some(root) = p.parent().and_then(|p| p.parent()).and_then(|p| p.parent()) {
                    return root.to_string_lossy().to_string();
                }
            }
            std::env::current_dir()
                .map(|d| d.to_string_lossy().to_string())
                .unwrap_or_else(|_| ".".to_string())
        });

        AppState {
            agents: Mutex::new(agents),
            tasks: Mutex::new(tasks),
            projects: Mutex::new(projects),
            logs: Mutex::new(vec![]),
            settings: Mutex::new(settings),
            project_root: Mutex::new(project_root),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrchestratorEvent {
    pub event_type: String,
    pub payload: serde_json::Value,
    pub timestamp: u64,
}

pub async fn start_event_loop(app_handle: AppHandle) {
    let mut counter = 0u64;
    loop {
        sleep(Duration::from_secs(3)).await;
        counter += 1;

        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs();

        // Emit periodic events
        let event = match counter % 5 {
            0 => OrchestratorEvent {
                event_type: "task_progress".to_string(),
                payload: serde_json::json!({
                    "task_id": "task-001",
                    "progress": (counter % 100),
                    "message": format!("Processing step {}", counter)
                }),
                timestamp: now,
            },
            1 => OrchestratorEvent {
                event_type: "agent_status".to_string(),
                payload: serde_json::json!({
                    "agent_id": "agent-programmer",
                    "status": if counter % 2 == 0 { "working" } else { "idle" },
                    "current_task": "task-001"
                }),
                timestamp: now,
            },
            2 => OrchestratorEvent {
                event_type: "log_entry".to_string(),
                payload: serde_json::json!({
                    "level": "info",
                    "agent_id": "agent-programmer",
                    "message": format!("Heartbeat #{}", counter)
                }),
                timestamp: now,
            },
            _ => OrchestratorEvent {
                event_type: "system_status".to_string(),
                payload: serde_json::json!({
                    "active_agents": 2,
                    "pending_tasks": 2,
                    "completed_tasks": 2
                }),
                timestamp: now,
            },
        };

        let _ = app_handle.emit("orchestrator-event", event);
    }
}
