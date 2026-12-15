use std::process::Command;

fn main() {
    // Exact tag for the current commit (empty if not on a tag)
    if let Ok(exact) = run(&["git", "describe", "--abbrev=0", "--tags", "--exact-match"]) {
        println!("cargo:rustc-env=GIT_EXACT_TAG={exact}");
    } else {
        println!("cargo:rustc-env=GIT_EXACT_TAG=unknown");
    }

    // Most recent tag
    let last_tag = run(&["git", "describe", "--abbrev=0", "--tags"]).map_or_else(
        |_| {
            println!("cargo:rustc-env=GIT_LAST_TAG=unknown");
            "unknown".to_string()
        },
        |t| {
            println!("cargo:rustc-env=GIT_LAST_TAG={t}");
            t
        },
    );

    // Branch name
    let branch = run(&["git", "rev-parse", "--abbrev-ref", "HEAD"]).map_or_else(
        |_| {
            println!("cargo:rustc-env=GIT_BRANCH=unknown");
            "unknown".to_string()
        },
        |b| {
            println!("cargo:rustc-env=GIT_BRANCH={b}");
            b
        },
    );

    // Commit hash
    let rev = run(&["git", "rev-parse", "HEAD"])
        .inspect(|r| {
            let short = r.get(..8).unwrap_or_default();
            println!("cargo:rustc-env=GIT_REV={short}");
        })
        .unwrap_or_else(|_| {
            println!("cargo:rustc-env=GIT_REV=unknown");
            "unknown".to_string()
        });
    let rev_short = rev.get(..8).unwrap_or("unknown");

    // Combined version — always <tag>-<hash> format
    if last_tag != "unknown" || rev_short != "unknown" {
        let version = if &branch != "main" && &branch != "master" && &branch != "unknown" {
            format!("{last_tag}-{rev_short} ({branch})")
        } else {
            format!("{last_tag}-{rev_short}")
        };
        println!("cargo:rustc-env=VW_VERSION={version}");
    } else {
        println!("cargo:rustc-env=VW_VERSION=unknown");
    }

    // Generate build-time info (BUILT_TIME_UTC, CI_PLATFORM, etc.) via the built crate
    let src = std::env::var("CARGO_MANIFEST_DIR").expect("Cargo sets CARGO_MANIFEST_DIR");
    let dst = std::path::Path::new(&std::env::var("OUT_DIR").expect("Cargo sets OUT_DIR"))
        .join("built.rs");
    built::write_built_file_with_opts(Some(std::path::Path::new(&src)), &dst)
        .expect("Failed to acquire build-time information");
}

fn run(args: &[&str]) -> Result<String, std::io::Error> {
    let out = Command::new(args[0]).args(&args[1..]).output()?;
    if !out.status.success() {
        return Err(std::io::Error::other("Command not successful"));
    }
    String::from_utf8(out.stdout)
        .map(|text| text.trim().to_string())
        .map_err(std::io::Error::other)
}
