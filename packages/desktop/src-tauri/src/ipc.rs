use crate::state::{Agent, AppState, LogEntry, Project, Settings, Task};
use serde::{Deserialize, Serialize};
use tauri::State;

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
