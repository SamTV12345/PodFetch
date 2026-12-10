//! Two-factor login with time-based one-time passwords (TOTP, RFC 6238):
//! six digits from an authenticator app, a new code every 30 seconds.
//!
//! With two-factor on, the password alone opens nothing. Logging in with
//! password and code gives a login session token; clients send that token
//! in place of the password. Sync apps that cannot ask for a code (gPodder,
//! Audiobookshelf) use the API key in place of the password.

use chrono::NaiveDateTime;
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, KeyInit, Mac};
use sha1::Sha1;
use uuid::Uuid;

/// Seconds a code is valid for.
pub const STEP_SECONDS: i64 = 30;
/// Codes one step before or after the current one still count, for clocks
/// that are a little off.
const ALLOWED_DRIFT_STEPS: i64 = 1;
const DIGITS: u32 = 6;
/// Recovery codes handed out when two-factor is turned on.
pub const RECOVERY_CODE_COUNT: usize = 10;
/// Unused login sessions end after this many days.
pub const SESSION_IDLE_DAYS: i64 = 30;

/// A user's authenticator secret, and whether login asks for codes yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TwoFactor {
    pub user_id: Uuid,
    /// Base32, as authenticator apps take it.
    pub secret: String,
    /// False between setup and the first correct code.
    pub enabled: bool,
    /// The last time step a code was used for, so a code works only once.
    pub last_used_step: i64,
    /// SHA-256 hashes of the unused recovery codes.
    pub recovery_codes: Vec<String>,
    pub created_at: NaiveDateTime,
}

/// A login after password and code; the client holds the token.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoginSession {
    /// SHA-256 of the token; the token itself is never stored.
    pub token_hash: String,
    pub user_id: Uuid,
    pub created_at: NaiveDateTime,
    pub last_used_at: NaiveDateTime,
}

pub trait TwoFactorRepository: Send + Sync {
    type Error;

    fn find(&self, user_id: Uuid) -> Result<Option<TwoFactor>, Self::Error>;
    /// The users who have two-factor login on.
    fn enabled_user_ids(&self) -> Result<Vec<Uuid>, Self::Error>;
    /// Inserts or replaces the user's two-factor row.
    fn save(&self, two_factor: TwoFactor) -> Result<(), Self::Error>;
    /// Turns two-factor off and ends the user's login sessions.
    fn delete(&self, user_id: Uuid) -> Result<(), Self::Error>;

    fn create_session(&self, session: LoginSession) -> Result<(), Self::Error>;
    fn find_session(&self, token_hash: &str) -> Result<Option<LoginSession>, Self::Error>;
    fn touch_session(&self, token_hash: &str, now: NaiveDateTime) -> Result<(), Self::Error>;
    fn delete_session(&self, token_hash: &str) -> Result<(), Self::Error>;
    fn delete_sessions_idle_since(&self, cutoff: NaiveDateTime) -> Result<usize, Self::Error>;
}

/// A new random secret, 160 bits as RFC 4226 recommends, in base32.
pub fn new_secret() -> String {
    BASE32_NOPAD.encode(&rand::random::<[u8; 20]>())
}

/// A random token for a login session or a recovery code.
pub fn new_token(bytes: usize) -> String {
    let random: Vec<u8> = (0..bytes).map(|_| rand::random::<u8>()).collect();
    BASE32_NOPAD.encode(&random).to_lowercase()
}

/// A recovery code as the user sees it: `abcde-fghij`.
pub fn new_recovery_code() -> String {
    let code = new_token(7);
    format!("{}-{}", &code[..5], &code[5..10])
}

/// A recovery code the way it is stored and compared: no dash, no case, no spaces.
pub fn recovery_code_hash(code: &str) -> String {
    let normalized: String = code
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect();
    sha256::digest(normalized)
}

/// The code for one time step.
pub fn code_at_step(secret: &str, step: i64) -> Option<String> {
    let key = BASE32_NOPAD
        .decode(secret.trim_end_matches('=').to_ascii_uppercase().as_bytes())
        .ok()?;
    let mut mac = Hmac::<Sha1>::new_from_slice(&key).ok()?;
    mac.update(&step.to_be_bytes());
    let hash = mac.finalize().into_bytes();
    let offset = (hash[hash.len() - 1] & 0x0f) as usize;
    let binary = u32::from_be_bytes([
        hash[offset],
        hash[offset + 1],
        hash[offset + 2],
        hash[offset + 3],
    ]) & 0x7fff_ffff;
    Some(format!(
        "{:0width$}",
        binary % 10u32.pow(DIGITS),
        width = DIGITS as usize
    ))
}

/// The time step a code typed at `unix_seconds` belongs to, if it is right
/// and newer than `last_used_step`.
pub fn verify_code(
    secret: &str,
    code: &str,
    unix_seconds: i64,
    last_used_step: i64,
) -> Option<i64> {
    let code: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    if code.len() != DIGITS as usize || !code.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let current = unix_seconds.div_euclid(STEP_SECONDS);
    (current - ALLOWED_DRIFT_STEPS..=current + ALLOWED_DRIFT_STEPS)
        .filter(|step| *step > last_used_step)
        .find(|step| {
            code_at_step(secret, *step).is_some_and(|expected| constant_time_eq(&expected, &code))
        })
}

/// The link authenticator apps read from the QR code.
pub fn otpauth_url(issuer: &str, account: &str, secret: &str) -> String {
    let label = format!("{}:{}", encode(issuer), encode(account));
    format!(
        "otpauth://totp/{label}?secret={secret}&issuer={}&algorithm=SHA1&digits={DIGITS}&period={STEP_SECONDS}",
        encode(issuer)
    )
}

fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |acc, (x, y)| acc | (x ^ y))
            == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    /// RFC 6238's SHA-1 key, "12345678901234567890", in base32.
    const RFC_SECRET: &str = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    #[test]
    fn matches_the_rfc_6238_test_vectors() {
        // The RFC lists eight digits; six-digit codes are their last six.
        for (time, eight_digits) in [
            (59, "94287082"),
            (1_111_111_109, "07081804"),
            (1_234_567_890, "89005924"),
            (2_000_000_000, "69279037"),
        ] {
            assert_eq!(
                code_at_step(RFC_SECRET, time / STEP_SECONDS).unwrap(),
                &eight_digits[2..]
            );
        }
    }

    #[test]
    fn accepts_the_neighbouring_steps_once() {
        let now = 1_234_567_890;
        let previous = code_at_step(RFC_SECRET, now / STEP_SECONDS - 1).unwrap();
        let step = verify_code(RFC_SECRET, &previous, now, 0).unwrap();
        assert_eq!(step, now / STEP_SECONDS - 1);
        // Used once, it is spent.
        assert_eq!(verify_code(RFC_SECRET, &previous, now, step), None);
        let too_old = code_at_step(RFC_SECRET, now / STEP_SECONDS - 2).unwrap();
        assert_eq!(verify_code(RFC_SECRET, &too_old, now, 0), None);
    }

    #[test]
    fn ignores_spaces_and_rejects_garbage() {
        let now = 59;
        assert!(verify_code(RFC_SECRET, "287 082", now, 0).is_some());
        assert!(verify_code(RFC_SECRET, "28708", now, 0).is_none());
        assert!(verify_code(RFC_SECRET, "abcdef", now, 0).is_none());
        assert!(verify_code("not base32!", "287082", now, 0).is_none());
    }

    #[test]
    fn new_secrets_are_valid_base32_of_160_bits() {
        let secret = new_secret();
        assert_eq!(secret.len(), 32);
        assert!(code_at_step(&secret, 1).is_some());
        assert_ne!(secret, new_secret());
    }

    #[test]
    fn recovery_codes_compare_without_dash_or_case() {
        let code = new_recovery_code();
        assert_eq!(code.len(), 11);
        assert_eq!(
            recovery_code_hash(&code),
            recovery_code_hash(&code.replace('-', "").to_uppercase())
        );
    }

    #[test]
    fn builds_the_link_for_authenticator_apps() {
        assert_eq!(
            otpauth_url("PodFetch", "Alex Doe", "ABC"),
            "otpauth://totp/PodFetch:Alex%20Doe?secret=ABC&issuer=PodFetch&algorithm=SHA1&digits=6&period=30"
        );
    }
}
