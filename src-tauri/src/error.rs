use serde::Serialize;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum FkaError {
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Serialization error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Archive error: {0}")]
    Zip(#[from] zip::result::ZipError),

    #[error("Security violation: {0}")]
    Security(String),

    #[error("Not found: {0}")]
    NotFound(String),

    #[error("Offline mode enabled: {0}")]
    Offline(String),

    #[error("Validation error: {0}")]
    Validation(String),

    #[error("Network/API error: {0}")]
    Network(String),
}

impl Serialize for FkaError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type FkaResult<T> = Result<T, FkaError>;
