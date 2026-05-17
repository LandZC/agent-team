use crate::state::{Agent, AppState, LogEntry, Project, Settings, Task};
use serde::Deserialize;
use tauri::{Manager, State};
use tauri::Emitter;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

// ─── Agent Commands ───────────────────────────────────────────

#[tauri::command]
pub async fn get_agents(state: State<'_, AppState>) -> Result<Vec<Agent>, String> {
    let agents = state.agents.lock().map_err(|e| e.to_string())?;
    Ok(agents.clone())
}

#[derive(Debug, Deserialize)]
pub struct CreateAgentInput {
    pub name: String,
    pub role: String,
    pub description: String,
    pub model: String,
}

#[tauri::command]
pub async fn create_agent(
    input: CreateAgentInput,
    state: State<'_, AppState>,
) -> Result<Agent, String> {
    let mut agents = state.agents.lock().map_err(|e| e.to_string())?;
    let id = format!("agent-{}", uuid::Uuid::new_v4().to_string().split('-').next().unwrap_or("new"));
    let agent = Agent {
        id: id.clone(),
        name: input.name,
        role: input.role,
        status: "idle".to_string(),
        description: input.description,
        model: input.model,
        task_count: 0,
    };
    agents.push(agent.clone());
    Ok(agent)
}

#[derive(Debug, Deserialize)]
pub struct UpdateAgentInput {
    pub id: String,
    pub name: Option<String>,
    pub role: Option<String>,
    pub description: Option<String>,
    pub model: Option<String>,
    pub status: Option<String>,
}

#[tauri::command]
pub async fn update_agent(
    input: UpdateAgentInput,
    state: State<'_, AppState>,
) -> Result<Agent, String> {
    let mut agents = state.agents.lock().map_err(|e| e.to_string())?;
    let agent = agents
        .iter_mut()
        .find(|a| a.id == input.id)
        .ok_or_else(|| format!("Agent not found: {}", input.id))?;

    if let Some(name) = input.name {
        agent.name = name;
    }
    if let Some(role) = input.role {
        agent.role = role;
    }
    if let Some(description) = input.description {
        agent.description = description;
    }
    if let Some(model) = input.model {
        agent.model = model;
    }
    if let Some(status) = input.status {
        agent.status = status;
    }

    Ok(agent.clone())
}

#[tauri::command]
pub async fn delete_agent(id: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut agents = state.agents.lock().map_err(|e| e.to_string())?;
    let len_before = agents.len();
    agents.retain(|a| a.id != id);
    if agents.len() == len_before {
        return Err(format!("Agent not found: {}", id));
    }
    Ok(())
}

// ─── Task Commands ────────────────────────────────────────────

#[tauri::command]
pub async fn get_tasks(state: State<'_, AppState>) -> Result<Vec<Task>, String> {
    let tasks = state.tasks.lock().map_err(|e| e.to_string())?;
    Ok(tasks.clone())
}

#[derive(Debug, Deserialize)]
pub struct CreateTaskInput {
    pub title: String,
    pub description: String,
    pub priority: String,
    pub project_id: String,
    pub agent_id: Option<String>,
}

#[tauri::command]
pub async fn create_task(
    input: CreateTaskInput,
    state: State<'_, AppState>,
) -> Result<Task, String> {
    let mut tasks = state.tasks.lock().map_err(|e| e.to_string())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let id = format!("task-{}", uuid::Uuid::new_v4().to_string().split('-').next().unwrap_or("new"));
    let task = Task {
        id: id.clone(),
        title: input.title,
        description: input.description,
        status: "pending".to_string(),
        priority: input.priority,
        agent_id: input.agent_id,
        project_id: input.project_id,
        created_at: now,
        updated_at: now,
        logs: vec![],
    };
    tasks.push(task.clone());
    Ok(task)
}

#[tauri::command]
pub async fn update_task(
    id: String,
    status: Option<String>,
    agent_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<Task, String> {
    let mut tasks = state.tasks.lock().map_err(|e| e.to_string())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let task = tasks
        .iter_mut()
        .find(|t| t.id == id)
        .ok_or_else(|| format!("Task not found: {}", id))?;

    if let Some(s) = status {
        task.status = s;
    }
    if let Some(aid) = agent_id {
        task.agent_id = Some(aid);
    }
    task.updated_at = now;
    Ok(task.clone())
}

#[tauri::command]
pub async fn cancel_task(id: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut tasks = state.tasks.lock().map_err(|e| e.to_string())?;
    let task = tasks
        .iter_mut()
        .find(|t| t.id == id)
        .ok_or_else(|| format!("Task not found: {}", id))?;
    task.status = "cancelled".to_string();
    Ok(())
}

// ─── Project Commands ─────────────────────────────────────────

#[tauri::command]
pub async fn get_projects(state: State<'_, AppState>) -> Result<Vec<Project>, String> {
    let projects = state.projects.lock().map_err(|e| e.to_string())?;
    Ok(projects.clone())
}

// ─── Log Commands ─────────────────────────────────────────────

#[tauri::command]
pub async fn get_logs(
    agent_id: Option<String>,
    task_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<LogEntry>, String> {
    let logs = state.logs.lock().map_err(|e| e.to_string())?;
    let filtered: Vec<LogEntry> = logs
        .iter()
        .filter(|l| {
            if let Some(ref aid) = agent_id {
                if l.agent_id.as_ref() != Some(aid) {
                    return false;
                }
            }
            if let Some(ref tid) = task_id {
                if l.task_id.as_ref() != Some(tid) {
                    return false;
                }
            }
            true
        })
        .cloned()
        .collect();
    Ok(filtered)
}

// ─── Settings Commands ────────────────────────────────────────

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let settings = state.settings.lock().map_err(|e| e.to_string())?;
    Ok(settings.clone())
}

#[tauri::command]
pub async fn update_settings(
    settings: Settings,
    state: State<'_, AppState>,
) -> Result<Settings, String> {
    let mut current = state.settings.lock().map_err(|e| e.to_string())?;
    *current = settings.clone();
    Ok(settings)
}

// ─── Project Root Command ───────────────────────────────────────────

#[tauri::command]
pub async fn get_project_root(state: State<'_, AppState>) -> Result<String, String> {
    let root = state.project_root.lock().map_err(|e| e.to_string())?;
    Ok(root.clone())
}

// ─── Run Task Command ───────────────────────────────────────────

/// Execute a task using the real Core orchestrator via Node.js subprocess.
///
/// Spawns `node packages/cli/dist/index.js run "<description>"` in the
/// project root, streams stdout as log_entry events, and emits task_completed
/// or task_failed on exit. Task status is updated in AppState throughout.
#[tauri::command]
pub async fn run_task(
    task_id: String,
    description: String,
    project_root: Option<String>,
    state: State<'_, AppState>,
    app_handle: tauri::AppHandle,
) -> Result<(), String> {
    use std::time::{SystemTime, UNIX_EPOCH};

    // Determine the working directory (project root)
    let cwd = project_root.unwrap_or_else(|| {
        // Use the resolved project_root from AppState (set during AppState::new())
        state.project_root.lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| ".".to_string())
    });

    // Update task status → running
    {
        let mut tasks = state.tasks.lock().map_err(|e| e.to_string())?;
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
        if let Some(task) = tasks.iter_mut().find(|t| t.id == task_id) {
            task.status = "in_progress".to_string();
            task.updated_at = now;
        }
    }

    // Emit start event
    let now_ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
    let _ = app_handle.emit(
        "orchestrator-event",
        serde_json::json!({
            "event_type": "log_entry",
            "payload": {
                "level": "info",
                "task_id": task_id,
                "message": format!("▶ Starting task: {}", description)
            },
            "timestamp": now_ts
        }),
    );

    // Resolve the CLI entry point
    // Try: <cwd>/packages/cli/dist/index.js (monorepo layout)
    let cli_path = format!("{}/packages/cli/dist/index.js", cwd);

    // Build the node command
    // We pass the task description as a positional argument with --prompt flag
    let mut cmd = Command::new("node");
    cmd.current_dir(&cwd)
        .arg(&cli_path)
        .arg("run")
        .arg(&description)
        .env("FORCE_COLOR", "0")  // disable ANSI escape codes in output
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    // Forward ANTHROPIC env vars
    if let Ok(api_key) = std::env::var("ANTHROPIC_API_KEY") {
        cmd.env("ANTHROPIC_API_KEY", api_key);
    }
    if let Ok(base_url) = std::env::var("ANTHROPIC_BASE_URL") {
        cmd.env("ANTHROPIC_BASE_URL", base_url);
    }
    if let Ok(agentic_model) = std::env::var("AGENTIC_OS_MODEL") {
        cmd.env("AGENTIC_OS_MODEL", agentic_model);
    }

    let mut child = cmd.spawn().map_err(|e| {
        format!("Failed to spawn node process: {}. Is node installed and CLI built?", e)
    })?;

    // Stream stdout as log events
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let stderr = child.stderr.take().ok_or("no stderr")?;

    let task_id_clone = task_id.clone();
    let app_clone = app_handle.clone();
    tokio::spawn(async move {
        let reader = BufReader::new(stdout);
        let mut lines = reader.lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if line.trim().is_empty() { continue; }
            let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
            let _ = app_clone.emit(
                "orchestrator-event",
                serde_json::json!({
                    "event_type": "log_entry",
                    "payload": {
                        "level": "info",
                        "task_id": task_id_clone,
                        "message": line
                    },
                    "timestamp": ts
                }),
            );
        }
    });

    let task_id_clone2 = task_id.clone();
    let app_clone2 = app_handle.clone();
    tokio::spawn(async move {
        let reader = BufReader::new(stderr);
        let mut lines = reader.lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if line.trim().is_empty() { continue; }
            let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
            let _ = app_clone2.emit(
                "orchestrator-event",
                serde_json::json!({
                    "event_type": "log_entry",
                    "payload": {
                        "level": "warn",
                        "task_id": task_id_clone2,
                        "message": format!("[stderr] {}", line)
                    },
                    "timestamp": ts
                }),
            );
        }
    });

    // Wait for process and emit completion event
    let task_id_done = task_id.clone();
    let app_done = app_handle.clone();
    tokio::spawn(async move {
        let exit_result = child.wait().await;
        let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();

        let success = exit_result.as_ref().map(|s| s.success()).unwrap_or(false);

        // Update task status in state via app_handle
        {
            let task_status = if success { "completed" } else { "failed" };
            if let Some(state) = app_done.try_state::<AppState>() {
                if let Ok(mut tasks) = state.tasks.lock() {
                    if let Some(task) = tasks.iter_mut().find(|t| t.id == task_id_done) {
                        task.status = task_status.to_string();
                        task.updated_at = ts;
                    }
                }
            }
        }

        if success {
            let _ = app_done.emit(
                "orchestrator-event",
                serde_json::json!({
                    "event_type": "task_completed",
                    "payload": { "task_id": task_id_done },
                    "timestamp": ts
                }),
            );
        } else {
            let err_msg = exit_result
                .err()
                .map(|e| e.to_string())
                .unwrap_or_else(|| "process exited with non-zero status".to_string());
            let _ = app_done.emit(
                "orchestrator-event",
                serde_json::json!({
                    "event_type": "task_failed",
                    "payload": { "task_id": task_id_done, "error": err_msg },
                    "timestamp": ts
                }),
            );
        }
    });

    Ok(())
}

// ─── Test Commands ────────────────────────────────────────────

#[tauri::command]
pub async fn emit_test_event(app_handle: tauri::AppHandle) -> Result<(), String> {
    use tauri::Emitter;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let _ = app_handle.emit(
        "orchestrator-event",
        serde_json::json!({
            "event_type": "test",
            "payload": { "message": "Test event fired!" },
            "timestamp": now
        }),
    );
    Ok(())
}
