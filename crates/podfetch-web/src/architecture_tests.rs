//! Architecture rules of the workspace, checked on every `cargo test`.
//!
//! The rules are written down in `CLAUDE.md` (section 2.2). This test keeps
//! them from staying a rule on paper: it reads the crate graph with
//! `cargo metadata` and fails when a crate gains a dependency on another
//! workspace crate that is not listed below.
//!
//! Adding an edge here is a decision about the architecture, not a way to
//! make the test pass. Contexts talk through events and published `api`
//! modules; the glue between them lives in `podfetch-web`.

use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::process::Command;

/// A bounded context. None of them may depend on another one.
const CONTEXTS: &[&str] = &[
    "podfetch-audiobooks",
    "podfetch-casting",
    "podfetch-catalog",
    "podfetch-gpodder",
    "podfetch-library",
    "podfetch-listening",
    "podfetch-media",
    "podfetch-notifications",
    "podfetch-transcripts",
];

/// For each workspace crate: the workspace crates it may depend on
/// (`dependencies` and `build-dependencies`), and those only tests may use
/// (`dev-dependencies`).
const ALLOWED: &[(&str, &[&str], &[&str])] = &[
    ("common-infrastructure", &[], &[]),
    ("podfetch-kernel", &[], &[]),
    ("podfetch-domain", &[], &[]),
    ("podfetch-cast", &[], &[]),
    ("podfetch-agent-protocol", &["podfetch-cast"], &[]),
    ("podfetch-storage", &["common-infrastructure"], &[]),
    (
        "podfetch-persistence",
        &["common-infrastructure", "podfetch-domain"],
        &[],
    ),
    (
        "podfetch-events",
        &["common-infrastructure"],
        &["podfetch-persistence"],
    ),
    (
        "podfetch-identity",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-kernel",
        ],
        &[],
    ),
    (
        "podfetch-audiobooks",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-identity",
        ],
        &[],
    ),
    (
        "podfetch-casting",
        &[
            "common-infrastructure",
            "podfetch-agent-protocol",
            "podfetch-cast",
            "podfetch-events",
            "podfetch-identity",
        ],
        &[],
    ),
    (
        "podfetch-catalog",
        &["common-infrastructure", "podfetch-events"],
        &[],
    ),
    (
        "podfetch-gpodder",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-identity",
            "podfetch-kernel",
        ],
        &[],
    ),
    (
        "podfetch-library",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-identity",
            "podfetch-kernel",
        ],
        &[],
    ),
    (
        "podfetch-listening",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-identity",
        ],
        &[],
    ),
    (
        "podfetch-media",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-identity",
            "podfetch-kernel",
            "podfetch-storage",
        ],
        &[],
    ),
    (
        "podfetch-notifications",
        &["common-infrastructure", "podfetch-events"],
        &[],
    ),
    (
        "podfetch-transcripts",
        &[
            "common-infrastructure",
            "podfetch-events",
            "podfetch-storage",
        ],
        &["podfetch-persistence"],
    ),
    (
        "podfetch-web",
        &[
            "common-infrastructure",
            "podfetch-agent-protocol",
            "podfetch-audiobooks",
            "podfetch-cast",
            "podfetch-casting",
            "podfetch-catalog",
            "podfetch-domain",
            "podfetch-events",
            "podfetch-gpodder",
            "podfetch-identity",
            "podfetch-kernel",
            "podfetch-library",
            "podfetch-listening",
            "podfetch-media",
            "podfetch-notifications",
            "podfetch-persistence",
            "podfetch-storage",
            "podfetch-transcripts",
        ],
        &[],
    ),
    // The binary: command line, agent and wiring.
    (
        "podfetch",
        &[
            "common-infrastructure",
            "podfetch-agent-protocol",
            "podfetch-cast",
            "podfetch-domain",
            "podfetch-identity",
            "podfetch-persistence",
            "podfetch-storage",
            "podfetch-web",
        ],
        &[],
    ),
];

/// The workspace crates and the workspace crates each one depends on, split
/// into (normal and build, dev).
type Graph = BTreeMap<String, (BTreeSet<String>, BTreeSet<String>)>;

fn workspace_graph() -> Graph {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".to_string());
    let output = Command::new(cargo)
        .args([
            "metadata",
            "--format-version",
            "1",
            "--no-deps",
            "--offline",
        ])
        .arg("--manifest-path")
        .arg(root.join("Cargo.toml"))
        .output()
        .expect("`cargo metadata` could not be started");
    assert!(
        output.status.success(),
        "`cargo metadata` failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let metadata: Value =
        serde_json::from_slice(&output.stdout).expect("`cargo metadata` did not return JSON");
    let packages = metadata["packages"]
        .as_array()
        .expect("`cargo metadata` has no packages");
    let names: BTreeSet<String> = packages
        .iter()
        .map(|p| p["name"].as_str().expect("package name").to_string())
        .collect();

    let mut graph = Graph::new();
    for package in packages {
        let name = package["name"].as_str().expect("package name").to_string();
        let (mut normal, mut dev) = (BTreeSet::new(), BTreeSet::new());
        for dependency in package["dependencies"].as_array().expect("dependencies") {
            let target = dependency["name"].as_str().expect("dependency name");
            if !names.contains(target) {
                continue;
            }
            match dependency["kind"].as_str() {
                Some("dev") => dev.insert(target.to_string()),
                _ => normal.insert(target.to_string()),
            };
        }
        graph.insert(name, (normal, dev));
    }
    graph
}

fn allowed(name: &str) -> Option<(BTreeSet<&'static str>, BTreeSet<&'static str>)> {
    ALLOWED
        .iter()
        .find(|(crate_name, _, _)| *crate_name == name)
        .map(|(_, normal, dev)| {
            (
                normal.iter().copied().collect(),
                dev.iter().copied().collect(),
            )
        })
}

/// Crates of `graph` that have no rule, and rules without a crate.
fn rule_problems(graph: &Graph) -> Vec<String> {
    let known: BTreeSet<&str> = ALLOWED.iter().map(|(name, _, _)| *name).collect();
    let mut problems = Vec::new();
    for name in graph.keys() {
        if !known.contains(name.as_str()) {
            problems.push(format!("{name} has no entry in ALLOWED"));
        }
    }
    for name in &known {
        if !graph.contains_key(*name) {
            problems.push(format!("ALLOWED lists {name}, which does not exist"));
        }
    }
    problems
}

/// Dependencies between workspace crates that ALLOWED does not list.
fn edge_violations(graph: &Graph) -> Vec<String> {
    let mut violations = Vec::new();
    for (name, (normal, dev)) in graph {
        let Some((allowed_normal, allowed_dev)) = allowed(name) else {
            continue; // reported by `rule_problems`
        };
        for dependency in normal {
            if !allowed_normal.contains(dependency.as_str()) {
                violations.push(format!("{name} -> {dependency}"));
            }
        }
        for dependency in dev {
            if !allowed_normal.contains(dependency.as_str())
                && !allowed_dev.contains(dependency.as_str())
            {
                violations.push(format!("{name} -> {dependency} (dev-dependency)"));
            }
        }
    }
    violations
}

/// Edges from a context to another context, in any kind of dependency.
fn context_violations(graph: &Graph) -> Vec<String> {
    let mut violations = Vec::new();
    for (name, (normal, dev)) in graph {
        if !CONTEXTS.contains(&name.as_str()) {
            continue;
        }
        for dependency in normal.iter().chain(dev.iter()) {
            if CONTEXTS.contains(&dependency.as_str()) {
                violations.push(format!("{name} -> {dependency}"));
            }
        }
    }
    violations
}

/// Crates other than the binary that depend on the web crate.
fn web_dependants(graph: &Graph) -> Vec<String> {
    graph
        .iter()
        .filter(|(name, (normal, dev))| {
            name.as_str() != "podfetch"
                && (normal.contains("podfetch-web") || dev.contains("podfetch-web"))
        })
        .map(|(name, _)| name.clone())
        .collect()
}

#[test]
fn every_workspace_crate_has_a_rule() {
    let problems = rule_problems(&workspace_graph());
    assert!(
        problems.is_empty(),
        "{problems:?}. A new workspace crate needs an entry in ALLOWED \
         (crates/podfetch-web/src/architecture_tests.rs) saying which \
         workspace crates it may depend on, and a line in CLAUDE.md section 2."
    );
}

#[test]
fn crates_only_depend_on_the_crates_they_are_allowed_to() {
    let violations = edge_violations(&workspace_graph());
    assert!(
        violations.is_empty(),
        "Forbidden dependencies between workspace crates:\n  {}\n\n\
         Contexts must not depend on each other and nothing but the binary \
         may depend on podfetch-web. Use an event, a port adapted in \
         podfetch-web, or a published `api` module instead. If the new edge \
         is really intended, change ALLOWED and CLAUDE.md section 2.2 in the \
         same pull request and say why.",
        violations.join("\n  ")
    );
}

#[test]
fn no_context_depends_on_another_context() {
    let violations = context_violations(&workspace_graph());
    assert!(
        violations.is_empty(),
        "A context must never depend on another context: {violations:?}"
    );
}

#[test]
fn only_the_binary_depends_on_the_web_crate() {
    let dependants = web_dependants(&workspace_graph());
    assert!(
        dependants.is_empty(),
        "Only the `podfetch` binary may depend on podfetch-web, found {dependants:?}"
    );
}

/// A graph with the given (crate, normal dependencies, dev dependencies).
fn graph_of(entries: &[(&str, &[&str], &[&str])]) -> Graph {
    entries
        .iter()
        .map(|(name, normal, dev)| {
            (
                (*name).to_string(),
                (
                    normal.iter().map(|d| (*d).to_string()).collect(),
                    dev.iter().map(|d| (*d).to_string()).collect(),
                ),
            )
        })
        .collect()
}

#[test]
fn the_checks_reject_a_context_that_depends_on_another_context() {
    let graph = graph_of(&[("podfetch-catalog", &["podfetch-media"], &[])]);
    assert_eq!(
        context_violations(&graph),
        vec!["podfetch-catalog -> podfetch-media".to_string()]
    );
    assert_eq!(
        edge_violations(&graph),
        vec!["podfetch-catalog -> podfetch-media".to_string()]
    );
    // The same edge as a dev-dependency is not allowed either.
    let graph = graph_of(&[("podfetch-catalog", &[], &["podfetch-media"])]);
    assert_eq!(context_violations(&graph).len(), 1);
    assert_eq!(edge_violations(&graph).len(), 1);
}

#[test]
fn the_checks_reject_a_dependency_on_the_web_crate() {
    let graph = graph_of(&[
        ("podfetch-media", &["podfetch-web"], &[]),
        ("podfetch", &["podfetch-web"], &[]),
    ]);
    assert_eq!(web_dependants(&graph), vec!["podfetch-media".to_string()]);
    assert!(edge_violations(&graph).contains(&"podfetch-media -> podfetch-web".to_string()));
}

#[test]
fn the_checks_reject_an_unlisted_crate_and_accept_the_allowed_edges() {
    let graph = graph_of(&[("podfetch-new", &[], &[])]);
    assert!(rule_problems(&graph).contains(&"podfetch-new has no entry in ALLOWED".to_string()));
    let graph = graph_of(&[
        ("podfetch-catalog", &["podfetch-events"], &[]),
        (
            "podfetch-events",
            &["common-infrastructure"],
            &["podfetch-persistence"],
        ),
    ]);
    assert!(edge_violations(&graph).is_empty());
    assert!(context_violations(&graph).is_empty());
}
