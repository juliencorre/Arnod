//! Serveur SSH factice des e2e (V6 lot G) : celui des tests du cœur (`ssh_testserver.rs`), lancé
//! seul. Affiche `PORT=<n>` dès qu'il écoute, puis tourne jusqu'à son arrêt. Un fichier
//! `/sortant/factures.csv` attend d'être lu.
//!
//! `cargo run -p arnod-core --example serveur_ssh -- [port]`

#[path = "../src/steps/ssh_testserver.rs"]
#[allow(dead_code)]
mod ssh_testserver;

use std::io::Write;

fn main() {
    let port = std::env::args()
        .nth(1)
        .and_then(|p| p.parse().ok())
        .unwrap_or(0);
    let running = match ssh_testserver::start(1, port) {
        Ok(running) => running,
        Err(error) => {
            eprintln!("Serveur SSH impossible : {error}");
            std::process::exit(1);
        }
    };
    running.put(
        "/sortant/factures.csv",
        b"numero;montant\nF-2026-001;120,00\n",
    );
    println!("PORT={}", running.port);
    let _ = std::io::stdout().flush();
    loop {
        std::thread::park();
    }
}
