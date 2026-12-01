use common_infrastructure::config::FileHandlerType;

pub use crate::FileRequest;
pub use common_infrastructure::config::FileHandlerType as FileHandlerTypeReExport;

/// The stored handler, `default` when none was stored.
pub fn resolve_file_handler_type(
    value: Option<String>,
    default: &FileHandlerType,
) -> FileHandlerType {
    match value {
        Some(val) => FileHandlerType::from_stored(&val),
        None => default.clone(),
    }
}
