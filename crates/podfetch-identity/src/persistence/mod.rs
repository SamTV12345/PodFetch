//! Diesel repositories for the tables this context owns:
//! `users`, `sessions`, `invites`, `user_totp` and `login_sessions`.

pub mod adapters;
pub mod invite;
pub mod session;
pub mod two_factor;
pub mod user_admin;
