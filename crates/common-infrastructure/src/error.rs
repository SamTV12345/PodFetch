use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use s3::error::S3Error;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::convert::{Infallible, Into};
use std::error::Error;
use std::fmt::{Debug, Display};
use std::ops::{Deref, DerefMut};
use thiserror::Error;
use tracing::{debug, error};
use tracing_error::SpanTrace;

use crate::db::PersistenceError;

pub struct CustomError {
    pub inner: CustomErrorInner,
    pub span_trace: SpanTrace,
    pub error_severity: ErrorSeverity,
}

pub struct ApiError {
    pub status: StatusCode,
    pub value: ApiErrorValue,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiErrorValue {
    pub error_code: String,
    pub arguments: HashMap<String, String>,
}

impl ApiError {
    pub fn updating_admin_not_allowed(username: &str) -> Self {
        let mut args = HashMap::new();
        args.insert("username".into(), username.into());
        ApiError {
            value: ApiErrorValue {
                error_code: "UPDATE_OF_ADMIN_NOT_ALLOWED".into(),
                arguments: args,
            },
            status: StatusCode::BAD_REQUEST,
        }
    }

    pub fn wrong_user_or_password() -> Self {
        ApiError {
            value: ApiErrorValue {
                error_code: "WRONG_USER_OR_PASSWORD".into(),
                arguments: HashMap::new(),
            },
            status: StatusCode::UNAUTHORIZED,
        }
    }

    fn code(error_code: &str, status: StatusCode) -> Self {
        ApiError {
            value: ApiErrorValue {
                error_code: error_code.into(),
                arguments: HashMap::new(),
            },
            status,
        }
    }

    /// The password was right; the user has two-factor login on and sent no code.
    pub fn totp_required() -> Self {
        Self::code("TOTP_REQUIRED", StatusCode::UNAUTHORIZED)
    }

    pub fn totp_invalid() -> Self {
        Self::code("TOTP_INVALID", StatusCode::UNAUTHORIZED)
    }

    pub fn totp_too_many_attempts() -> Self {
        Self::code("TOTP_TOO_MANY_ATTEMPTS", StatusCode::TOO_MANY_REQUESTS)
    }

    /// Too few words to find the ad by in other episodes.
    pub fn marked_ad_too_short() -> Self {
        Self::code("MARKED_AD_TOO_SHORT", StatusCode::BAD_REQUEST)
    }

    pub fn marked_ad_too_long() -> Self {
        Self::code("MARKED_AD_TOO_LONG", StatusCode::BAD_REQUEST)
    }

    pub fn transcription_url_invalid() -> Self {
        Self::code("TRANSCRIPTION_URL_INVALID", StatusCode::BAD_REQUEST)
    }

    pub fn transcription_job_already_exists() -> Self {
        ApiError {
            value: ApiErrorValue {
                error_code: "TRANSCRIPTION_JOB_ALREADY_EXISTS".into(),
                arguments: HashMap::new(),
            },
            status: StatusCode::CONFLICT,
        }
    }
}

pub enum ErrorType {
    CustomErrorType(CustomError),
    ApiErrorType(ApiError),
}

impl IntoResponse for ErrorType {
    fn into_response(self) -> Response {
        match self {
            ErrorType::CustomErrorType(ce) => ce.into_response(),
            ErrorType::ApiErrorType(ae) => {
                let body = serde_json::to_string(&ae.value)
                    .unwrap_or_else(|_| "{\"error\":\"Serialization error\"}".to_string());
                (ae.status, body).into_response()
            }
        }
    }
}

impl From<CustomError> for ErrorType {
    fn from(value: CustomError) -> Self {
        ErrorType::CustomErrorType(value)
    }
}

impl From<PersistenceError> for CustomError {
    fn from(value: PersistenceError) -> Self {
        match value {
            PersistenceError::Database(db_error) => map_db_error(db_error, ErrorSeverity::Critical),
            PersistenceError::Pool(_)
            | PersistenceError::Connection(_)
            | PersistenceError::Locked { .. } => {
                CustomErrorInner::Unknown(ErrorSeverity::Critical).into()
            }
        }
    }
}

impl From<crate::config::UnknownFileHandlerType> for CustomError {
    fn from(value: crate::config::UnknownFileHandlerType) -> Self {
        tracing::error!("{value}");
        CustomErrorInner::Unknown(ErrorSeverity::Error).into()
    }
}

impl From<url::ParseError> for CustomError {
    fn from(val: url::ParseError) -> Self {
        match val {
            url::ParseError::EmptyHost
            | url::ParseError::IdnaError
            | url::ParseError::InvalidPort
            | url::ParseError::InvalidIpv6Address
            | url::ParseError::RelativeUrlWithoutBase
            | url::ParseError::SetHostOnCannotBeABaseUrl
            | url::ParseError::Overflow => CustomErrorInner::BadRequest(
                "Invalid URL provided".to_string(),
                ErrorSeverity::Warning,
            )
            .into(),
            _ => CustomErrorInner::Unknown(ErrorSeverity::Error).into(),
        }
    }
}

impl From<CustomErrorInner> for ErrorType {
    fn from(value: CustomErrorInner) -> Self {
        ErrorType::CustomErrorType(value.into())
    }
}

impl From<ApiError> for ErrorType {
    fn from(value: ApiError) -> Self {
        ErrorType::ApiErrorType(value)
    }
}

impl Display for CustomError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        writeln!(f, "Initial error: {:}", self.inner)?;
        writeln!(f, "Error context:")?;
        writeln!(f, "{:}", self.span_trace)
    }
}

impl From<CustomErrorInner> for CustomError {
    fn from(inner: CustomErrorInner) -> Self {
        let error = Self {
            error_severity: inner.severity(),
            inner,
            span_trace: SpanTrace::capture(),
        };
        error.emit_log();
        error
    }
}

pub trait ResultExt: Sized {
    type T;
    fn unwrap_or_backtrace(self) -> Self::T {
        self.expect_or_backtrace("ResultExt::unwrap_or_backtrace found Err")
    }
    fn expect_or_backtrace(self, msg: &str) -> Self::T;
}

impl<T> ResultExt for Result<T, CustomError> {
    type T = T;
    fn expect_or_backtrace(self, msg: &str) -> T {
        match self {
            Ok(ok) => ok,
            Err(bterr) => {
                tracing::error!("Error occurred {msg}\n{bterr}");
                panic!("{}", msg);
            }
        }
    }
}

pub struct DynBacktraceError {
    inner: Box<dyn Error + Send + Sync + 'static>,
    span_trace: SpanTrace,
}

impl<E: Error + Send + Sync + 'static> From<E> for DynBacktraceError {
    fn from(inner: E) -> Self {
        let span_trace = SpanTrace::capture();
        Self {
            inner: Box::new(inner),
            span_trace,
        }
    }
}

impl Deref for DynBacktraceError {
    type Target = dyn Error + Send + Sync + 'static;
    fn deref(&self) -> &Self::Target {
        &*self.inner
    }
}

impl DerefMut for DynBacktraceError {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut *self.inner
    }
}

impl Display for DynBacktraceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        writeln!(f, "Initial error: {:}", self.inner)?;
        writeln!(f, "Error context:")?;
        writeln!(f, "{:}", self.span_trace)
    }
}

impl From<Infallible> for CustomError {
    fn from(_: Infallible) -> Self {
        CustomErrorInner::Unknown(ErrorSeverity::Error).into()
    }
}

impl Debug for DynBacktraceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        <Self as Display>::fmt(self, f)
    }
}

impl ResultExt for Result<(), DynBacktraceError> {
    type T = ();
    fn expect_or_backtrace(self, msg: &str) {
        match self {
            Ok(()) => (),
            Err(bterr) => {
                tracing::error!("{msg}\n{bterr}");
                panic!("{}", msg);
            }
        }
    }
}

impl Debug for CustomError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        <Self as Display>::fmt(self, f)
    }
}

impl Error for CustomError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        Some(&self.inner)
    }
}

impl IntoResponse for CustomError {
    fn into_response(self) -> Response {
        (self.inner.status(), self.inner.to_string()).into_response()
    }
}

impl CustomError {
    fn is_client_error(&self) -> bool {
        self.inner.status().is_client_error()
    }

    fn emit_log(&self) {
        if self.is_client_error() {
            tracing::debug!(error = %self.inner, "client error");
            return;
        }
        match self.error_severity {
            ErrorSeverity::Critical | ErrorSeverity::Error => {
                tracing::error!(error = %self.inner, span_trace = %self.span_trace, "server error");
            }
            ErrorSeverity::Warning => {
                tracing::warn!(error = %self.inner, span_trace = %self.span_trace, "warning");
            }
            ErrorSeverity::Info => {
                tracing::info!(error = %self.inner, "info");
            }
            ErrorSeverity::Debug => {
                tracing::debug!(error = %self.inner, "debug");
            }
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorSeverity {
    Info,
    Warning,
    Error,
    Debug,
    Critical,
}

#[derive(Error, Debug)]
pub enum CustomErrorInner {
    #[error("Requested file was not found")]
    NotFound(ErrorSeverity),
    #[error("You are forbidden to access requested file.")]
    Forbidden(ErrorSeverity),
    #[error("You are not authorized to access this resource. {0}")]
    UnAuthorized(String, ErrorSeverity),
    #[error("Bad Request: {0}")]
    BadRequest(String, ErrorSeverity),
    #[error("The following error occurred: {0}")]
    Conflict(String, ErrorSeverity),
    #[error("Unknown Internal Error")]
    Unknown(ErrorSeverity),
    #[error("Unknown Internal Error")]
    DatabaseError(diesel::result::Error, ErrorSeverity),
    #[error("Sysinfo Error")]
    SysInfoError(sysinfo::Error, ErrorSeverity),
}

impl CustomErrorInner {
    pub fn name(&self) -> &str {
        match self {
            Self::NotFound(_) => "NotFound",
            Self::Forbidden(_) => "Forbidden",
            Self::Unknown(_) | Self::SysInfoError(..) => "Unknown",
            Self::DatabaseError(..) => "DatabaseError",
            Self::Conflict(e, _) | Self::BadRequest(e, _) => e,
            Self::UnAuthorized(..) => "UnAuthorized",
        }
    }

    pub fn status(&self) -> StatusCode {
        match self {
            Self::NotFound(_) => StatusCode::NOT_FOUND,
            Self::Forbidden(_) => StatusCode::FORBIDDEN,
            Self::UnAuthorized(..) => StatusCode::UNAUTHORIZED,
            Self::BadRequest(..) => StatusCode::BAD_REQUEST,
            Self::Conflict(..) => StatusCode::CONFLICT,
            Self::Unknown(_) | Self::DatabaseError(..) | Self::SysInfoError(..) => {
                StatusCode::INTERNAL_SERVER_ERROR
            }
        }
    }

    pub fn severity(&self) -> ErrorSeverity {
        match self {
            Self::NotFound(sev) | Self::Forbidden(sev) | Self::Unknown(sev) => *sev,
            Self::DatabaseError(_, sev)
            | Self::Conflict(_, sev)
            | Self::SysInfoError(_, sev)
            | Self::BadRequest(_, sev)
            | Self::UnAuthorized(_, sev) => *sev,
        }
    }
}

pub fn map_io_error(
    e: std::io::Error,
    path: Option<String>,
    error_severity: ErrorSeverity,
) -> CustomError {
    let path = path.unwrap_or_default();
    match e.kind() {
        std::io::ErrorKind::NotFound => {
            debug!("IO not found: {} for path {}", e, path);
            CustomError::from(CustomErrorInner::NotFound(error_severity))
        }
        std::io::ErrorKind::PermissionDenied => {
            debug!("IO permission denied: {} for path {}", e, path);
            CustomError::from(CustomErrorInner::Forbidden(error_severity))
        }
        _ => {
            error!("IO error: {} for path {}", e, path);
            CustomError::from(CustomErrorInner::Unknown(error_severity))
        }
    }
}

pub fn map_s3_error(error: S3Error, error_severity: ErrorSeverity) -> CustomError {
    tracing::info!("S3 error: {error}");
    CustomErrorInner::Unknown(error_severity).into()
}

pub fn map_io_extra_error(
    e: fs_extra::error::Error,
    path: Option<String>,
    severity: ErrorSeverity,
) -> CustomError {
    error!(
        "IO extra error: {} for path {}",
        e,
        path.unwrap_or_default()
    );
    CustomError::from(CustomErrorInner::Unknown(severity))
}

pub fn map_db_error(e: diesel::result::Error, severity: ErrorSeverity) -> CustomError {
    match e {
        diesel::result::Error::NotFound => {
            debug!("Database not found");
            CustomError::from(CustomErrorInner::NotFound(severity))
        }
        diesel::result::Error::InvalidCString(_) => {
            debug!("Database invalid C string mapped as not found");
            CustomError::from(CustomErrorInner::NotFound(severity))
        }
        diesel::result::Error::DatabaseError(_, _) => {
            error!("Database error: {e}");
            CustomError::from(CustomErrorInner::DatabaseError(e, severity))
        }
        _ => {
            error!("Database error: {e}");
            CustomError::from(CustomErrorInner::Unknown(severity))
        }
    }
}

pub fn map_sys_error(e: sysinfo::Error, severity: ErrorSeverity) -> CustomError {
    CustomError::from(CustomErrorInner::SysInfoError(e, severity))
}

pub fn map_r2d2_error(e: r2d2::Error, error_severity: ErrorSeverity) -> CustomError {
    error!("R2D2 error: {e}");
    CustomError::from(CustomErrorInner::Unknown(error_severity))
}

pub fn map_reqwest_error(e: reqwest::Error) -> CustomError {
    debug!("Reqwest client error: {e}");

    CustomErrorInner::BadRequest(
        format!("Error requesting resource from server: {e}"),
        ErrorSeverity::Warning,
    )
    .into()
}

#[cfg(test)]
mod tests {
    use crate::error::{
        ApiError, CustomError, CustomErrorInner, ErrorSeverity, map_db_error, map_io_error,
    };
    use axum::http::StatusCode;
    use axum::response::IntoResponse;
    use diesel::result::Error;
    use serial_test::serial;
    use std::io::ErrorKind;

    #[test]
    #[serial]
    fn test_map_io_error() {
        let io_error = std::io::Error::new(ErrorKind::NotFound, "File not found");
        let custom_error = map_io_error(io_error, None, ErrorSeverity::Error);
        assert!(
            custom_error
                .to_string()
                .contains("Requested file was not found")
        );
    }

    #[test]
    #[serial]
    fn test_map_db_error() {
        let db_error = Error::NotFound;
        let custom_error = map_db_error(db_error, ErrorSeverity::Debug);
        assert!(
            custom_error
                .to_string()
                .contains("Requested file was not found")
        );
    }

    #[test]
    #[serial]
    fn test_custom_error() {
        let custom_error = CustomErrorInner::NotFound;
        assert_eq!(
            custom_error(ErrorSeverity::Error).to_string(),
            "Requested file was not found"
        );
    }

    #[test]
    #[serial]
    fn test_transcription_job_already_exists_api_error() {
        let api_error = ApiError::transcription_job_already_exists();
        assert_eq!(api_error.status, StatusCode::CONFLICT);
        assert_eq!(
            api_error.value.error_code,
            "TRANSCRIPTION_JOB_ALREADY_EXISTS"
        );
    }

    #[test]
    #[serial]
    fn test_custom_conflict_message() {
        let custom_error =
            CustomErrorInner::Conflict("An error occured".to_string(), ErrorSeverity::Warning);
        assert_eq!(
            custom_error.to_string(),
            "The following error occurred: An error occured"
        );
    }

    #[test]
    #[serial]
    fn test_client_errors_are_classified_correctly() {
        let client_error: CustomError = CustomErrorInner::Forbidden(ErrorSeverity::Info).into();
        assert!(client_error.is_client_error());

        let server_error: CustomError = CustomErrorInner::Unknown(ErrorSeverity::Error).into();
        assert!(!server_error.is_client_error());
    }

    #[test]
    #[serial]
    fn test_bad_request_into_response_returns_400() {
        let error: CustomError =
            CustomErrorInner::BadRequest("payload invalid".to_string(), ErrorSeverity::Warning)
                .into();
        let response = error.into_response();
        assert_eq!(response.status().as_u16(), 400);
    }

    #[test]
    #[serial]
    fn test_not_found_into_response_returns_404() {
        let error: CustomError = CustomErrorInner::NotFound(ErrorSeverity::Info).into();
        let response = error.into_response();
        assert_eq!(response.status().as_u16(), 404);
    }
}
