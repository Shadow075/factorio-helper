use serde::{Deserialize, Serialize};
use crate::db::Database;
use crate::error::{FkaError, FkaResult};
use crate::models::SearchHit;
use crate::search::universal_search;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiAnswer {
    pub answer: String,
    pub model: String,
    pub used_ollama: bool,
    pub citations: Vec<SearchHit>,
}

/// Strictly grounded RAG query: retrieves verified entities from SQLite FTS5 first,
/// builds a factual context, and optionally asks local Ollama to synthesize an answer
/// without inventing recipes or items.
pub fn ask_assistant(
    db: &Database,
    profile_id: &str,
    question: &str,
    ollama_url: &str,
    model: &str,
) -> FkaResult<AiAnswer> {
    let citations = {
        let conn = db.conn.lock().unwrap();
        universal_search(&conn, profile_id, question, None, 10)?
    };

    let context_lines: Vec<String> = citations
        .iter()
        .map(|c| format!("- [{}] {} ({}) mod={}", c.entity_type, c.name_ru, c.id, c.source_mod))
        .collect();

    let system_prompt = format!(
        "Ты — технический справочник Factorio Knowledge Assistant. \
         Отвечай строго на основе переданных фактов из базы знаний. \
         НЕ придумывай рецепты, предметы или числа. Ссылайся на ID объектов.\n\n\
         Найденные объекты:\n{}",
        context_lines.join("\n")
    );

    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| FkaError::Network(e.to_string()))?;

    let endpoint = format!("{}/api/generate", ollama_url.trim_end_matches('/'));
    let payload = serde_json::json!({
        "model": model,
        "system": system_prompt,
        "prompt": question,
        "stream": false
    });

    match client.post(&endpoint).json(&payload).send() {
        Ok(resp) if resp.status().is_success() => {
            let body: serde_json::Value = resp.json().map_err(|e| FkaError::Network(e.to_string()))?;
            let answer = body.get("response").and_then(|v| v.as_str()).unwrap_or("").to_string();
            Ok(AiAnswer {
                answer,
                model: model.to_string(),
                used_ollama: true,
                citations,
            })
        }
        _ => {
            // Clean deterministic offline fallback grounded strictly in DB hits
            let summary = if citations.is_empty() {
                "По вашему запросу точных совпадений в активном профиле базы знаний не найдено. Локальный сервер Ollama недоступен.".to_string()
            } else {
                format!(
                    "Ollama недоступна — ниже приведены точные факты напрямую из локальной SQLite-базы:\n{}",
                    context_lines.join("\n")
                )
            };
            Ok(AiAnswer {
                answer: summary,
                model: "offline-grounded".to_string(),
                used_ollama: false,
                citations,
            })
        }
    }
}
