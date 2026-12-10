use std::fmt::Display;

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

#[derive(Debug, Serialize, Deserialize, Clone, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub username: String,
    /// The password, or the session token of an earlier login with a code.
    pub password: String,
    /// The code from the authenticator app, or a recovery code; needed when
    /// the user turned two-factor login on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub totp_code: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct LoginResponse {
    /// For users with two-factor login: send this in place of the password
    /// from now on. Absent for everyone else.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_token: Option<String>,
}

pub enum LoginDecision {
    Authenticated,
    WrongUserOrPassword,
    Forbidden,
}

pub trait LoginApplicationService {
    type Error;

    fn verify_login(&self, username: &str, password: &str) -> Result<LoginDecision, Self::Error>;
}

#[derive(Debug, thiserror::Error)]
pub enum LoginControllerError<E: Display> {
    #[error("unauthorized")]
    Unauthorized,
    #[error("forbidden")]
    Forbidden,
    #[error("{0}")]
    Service(E),
}

pub fn login<S>(service: &S, request: &LoginRequest) -> Result<(), LoginControllerError<S::Error>>
where
    S: LoginApplicationService,
    S::Error: Display,
{
    match service
        .verify_login(&request.username, &request.password)
        .map_err(LoginControllerError::Service)?
    {
        LoginDecision::Authenticated => Ok(()),
        LoginDecision::WrongUserOrPassword => Err(LoginControllerError::Unauthorized),
        LoginDecision::Forbidden => Err(LoginControllerError::Forbidden),
    }
}
