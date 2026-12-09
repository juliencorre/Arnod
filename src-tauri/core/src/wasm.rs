//! Moteur WebAssembly des natures du catalogue (V6 lot B, `docs/plan-v6.md`, R2, R5).
//!
//! Un module est interprété par `wasmi` : carburant et mémoire bornés, aucune fonction hôte
//! hors du module `arnod` (réseau filtré, heure relative, hasard, dernière erreur). Il n'ouvre
//! que les hôtes et ports que le cœur lui donne (`allowed`), et chaque lecture ou écriture
//! s'arrête au délai de l'étape. Un module dont l'empreinte diffère de l'index n'est jamais
//! chargé (R2).

use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

use ring::digest::{SHA256, digest};
use serde_json::Value;
use wasmi::{
    Caller, Config, Engine, Extern, Linker, Memory, Module, Store, StoreLimits, StoreLimitsBuilder,
    TypedFunc,
};

/// Carburant d'une exécution : de quoi calculer, jamais tourner sans fin (R5).
pub const FUEL: u64 = 20_000_000_000;
/// Mémoire d'un module.
pub const MEMORY_LIMIT: usize = 64 * 1024 * 1024;
/// Taille maximale de la sortie d'un module.
const MAX_OUTPUT: usize = 16 * 1024 * 1024;

/// Empreinte SHA-256 en hexadécimal.
pub fn sha256_hex(bytes: &[u8]) -> String {
    digest(&SHA256, bytes)
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

struct Host {
    allowed: Vec<String>,
    sockets: Vec<Option<TcpStream>>,
    error: String,
    started: Instant,
    deadline: Instant,
    limits: StoreLimits,
}

impl Host {
    fn remaining(&self) -> Duration {
        self.deadline
            .saturating_duration_since(Instant::now())
            .max(Duration::from_millis(1))
    }

    fn fail(&mut self, message: impl Into<String>) -> i32 {
        self.error = message.into();
        -1
    }
}

fn memory(caller: &Caller<'_, Host>) -> Option<Memory> {
    caller.get_export("memory").and_then(Extern::into_memory)
}

fn read_bytes(caller: &Caller<'_, Host>, ptr: i32, len: i32) -> Option<Vec<u8>> {
    let memory = memory(caller)?;
    let mut buf = vec![0u8; usize::try_from(len).ok()?];
    memory
        .read(caller, usize::try_from(ptr).ok()?, &mut buf)
        .ok()?;
    Some(buf)
}

fn write_bytes(caller: &mut Caller<'_, Host>, ptr: i32, data: &[u8]) -> bool {
    let Some(memory) = memory(caller) else {
        return false;
    };
    let Ok(ptr) = usize::try_from(ptr) else {
        return false;
    };
    memory.write(caller, ptr, data).is_ok()
}

/// `hôte:port` en minuscules, pour comparer à la liste permise.
pub fn normalize_address(address: &str) -> String {
    address.trim().to_ascii_lowercase()
}

fn link(linker: &mut Linker<Host>) -> Result<(), wasmi::Error> {
    linker.func_wrap(
        "arnod",
        "net_connect",
        |mut caller: Caller<'_, Host>, ptr: i32, len: i32| -> i32 {
            let Some(bytes) = read_bytes(&caller, ptr, len) else {
                return caller.data_mut().fail("adresse illisible");
            };
            let address = normalize_address(&String::from_utf8_lossy(&bytes));
            let host = caller.data_mut();
            if !host.allowed.contains(&address) {
                let allowed = if host.allowed.is_empty() {
                    "aucun".to_owned()
                } else {
                    host.allowed.join(", ")
                };
                return host.fail(format!(
                    "l'étape n'a pas le droit d'ouvrir {address} (permis : {allowed})"
                ));
            }
            let timeout = host.remaining().min(Duration::from_secs(10));
            let addrs: Vec<_> = match address.to_socket_addrs() {
                Ok(addrs) => addrs.collect(),
                Err(error) => return host.fail(format!("{address} est introuvable : {error}")),
            };
            let mut last = String::from("aucune adresse");
            for addr in addrs {
                match TcpStream::connect_timeout(&addr, timeout) {
                    Ok(stream) => {
                        let remaining = host.remaining();
                        let _ = stream.set_read_timeout(Some(remaining));
                        let _ = stream.set_write_timeout(Some(remaining));
                        let _ = stream.set_nodelay(true);
                        host.sockets.push(Some(stream));
                        return i32::try_from(host.sockets.len() - 1).unwrap_or(-1);
                    }
                    Err(error) => last = error.to_string(),
                }
            }
            host.fail(format!("connexion à {address} impossible : {last}"))
        },
    )?;
    linker.func_wrap(
        "arnod",
        "net_write",
        |mut caller: Caller<'_, Host>, handle: i32, ptr: i32, len: i32| -> i32 {
            let Some(bytes) = read_bytes(&caller, ptr, len) else {
                return caller.data_mut().fail("données illisibles");
            };
            let host = caller.data_mut();
            let remaining = host.remaining();
            let Some(Some(stream)) = usize::try_from(handle)
                .ok()
                .and_then(|h| host.sockets.get_mut(h))
            else {
                return host.fail("connexion fermée");
            };
            let _ = stream.set_write_timeout(Some(remaining));
            match stream.write_all(&bytes) {
                Ok(()) => len,
                Err(error) => host.fail(explain_io(&error)),
            }
        },
    )?;
    linker.func_wrap(
        "arnod",
        "net_read",
        |mut caller: Caller<'_, Host>, handle: i32, ptr: i32, cap: i32| -> i32 {
            let host = caller.data_mut();
            let remaining = host.remaining();
            let Some(Some(stream)) = usize::try_from(handle)
                .ok()
                .and_then(|h| host.sockets.get_mut(h))
            else {
                return host.fail("connexion fermée");
            };
            let _ = stream.set_read_timeout(Some(remaining));
            let mut buf = vec![0u8; usize::try_from(cap).unwrap_or(0).min(1 << 20)];
            let n = match stream.read(&mut buf) {
                Ok(n) => n,
                Err(error) => return host.fail(explain_io(&error)),
            };
            if !write_bytes(&mut caller, ptr, &buf[..n]) {
                return caller.data_mut().fail("mémoire du module trop petite");
            }
            i32::try_from(n).unwrap_or(-1)
        },
    )?;
    linker.func_wrap(
        "arnod",
        "net_close",
        |mut caller: Caller<'_, Host>, handle: i32| {
            if let Some(slot) = usize::try_from(handle)
                .ok()
                .and_then(|h| caller.data_mut().sockets.get_mut(h))
            {
                *slot = None;
            }
        },
    )?;
    linker.func_wrap(
        "arnod",
        "last_error",
        |mut caller: Caller<'_, Host>, ptr: i32, cap: i32| -> i32 {
            let text = caller.data().error.clone().into_bytes();
            let n = text.len().min(usize::try_from(cap).unwrap_or(0));
            if write_bytes(&mut caller, ptr, &text[..n]) {
                i32::try_from(n).unwrap_or(0)
            } else {
                0
            }
        },
    )?;
    linker.func_wrap("arnod", "now_ms", |caller: Caller<'_, Host>| -> i64 {
        i64::try_from(caller.data().started.elapsed().as_millis()).unwrap_or(i64::MAX)
    })?;
    linker.func_wrap(
        "arnod",
        "random",
        |mut caller: Caller<'_, Host>, ptr: i32, len: i32| {
            let mut buf = vec![0u8; usize::try_from(len).unwrap_or(0).min(4096)];
            let _ = ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut buf);
            write_bytes(&mut caller, ptr, &buf);
        },
    )?;
    Ok(())
}

fn explain_io(error: &std::io::Error) -> String {
    match error.kind() {
        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut => {
            "délai de l'étape dépassé".to_owned()
        }
        _ => error.to_string(),
    }
}

/// Exécute un module : son empreinte doit être `sha256` (R2), l'entrée et la sortie sont du
/// JSON. L'erreur dit pourquoi en français.
pub fn run(
    bytes: &[u8],
    sha256: &str,
    input: &Value,
    allowed: Vec<String>,
    timeout: Duration,
) -> Result<Value, String> {
    // L'interpréteur a besoin de plus de pile que les fils ordinaires (2 Mo) : un fil à lui.
    let bytes = bytes.to_vec();
    let sha256 = sha256.to_owned();
    let input = input.clone();
    std::thread::Builder::new()
        .name("arnod-wasm".to_owned())
        .stack_size(STACK_SIZE)
        .spawn(move || run_here(&bytes, &sha256, &input, allowed, timeout))
        .map_err(|e| format!("fil du module : {e}"))?
        .join()
        .map_err(|_| "le module s'est arrêté brutalement".to_owned())?
}

/// Pile du fil qui interprète un module.
const STACK_SIZE: usize = 16 * 1024 * 1024;

fn run_here(
    bytes: &[u8],
    sha256: &str,
    input: &Value,
    allowed: Vec<String>,
    timeout: Duration,
) -> Result<Value, String> {
    if !sha256_hex(bytes).eq_ignore_ascii_case(sha256) {
        return Err(
            "le module ne correspond pas à l'empreinte du catalogue : il n'est pas chargé"
                .to_owned(),
        );
    }
    let mut config = Config::default();
    config.consume_fuel(true);
    let engine = Engine::new(&config);
    let module = Module::new(&engine, bytes).map_err(|e| format!("module illisible : {e}"))?;
    let started = Instant::now();
    let host = Host {
        allowed: allowed.iter().map(|a| normalize_address(a)).collect(),
        sockets: Vec::new(),
        error: String::new(),
        started,
        deadline: started + timeout,
        limits: StoreLimitsBuilder::new().memory_size(MEMORY_LIMIT).build(),
    };
    let mut store = Store::new(&engine, host);
    store.limiter(|host| &mut host.limits);
    store
        .set_fuel(FUEL)
        .map_err(|e| format!("carburant : {e}"))?;
    let mut linker = Linker::new(&engine);
    link(&mut linker).map_err(|e| format!("fonctions de l'hôte : {e}"))?;
    let instance = linker
        .instantiate_and_start(&mut store, &module)
        .map_err(|e| format!("le module demande ce qu'Arnod ne fournit pas : {e}"))?;
    let alloc: TypedFunc<i32, i32> = instance
        .get_typed_func(&store, "arnod_alloc")
        .map_err(|_| "le module n'exporte pas arnod_alloc".to_owned())?;
    let entry: TypedFunc<(i32, i32), i64> = instance
        .get_typed_func(&store, "arnod_run")
        .map_err(|_| "le module n'exporte pas arnod_run".to_owned())?;
    let memory = instance
        .get_memory(&store, "memory")
        .ok_or_else(|| "le module n'exporte pas sa mémoire".to_owned())?;
    let data = serde_json::to_vec(input).map_err(|e| e.to_string())?;
    let len = i32::try_from(data.len()).map_err(|_| "entrée trop grande".to_owned())?;
    let ptr = alloc
        .call(&mut store, len)
        .map_err(|e| trap(&e, store.data()))?;
    memory
        .write(&mut store, usize::try_from(ptr).unwrap_or(0), &data)
        .map_err(|_| "mémoire du module trop petite".to_owned())?;
    let packed = entry
        .call(&mut store, (ptr, len))
        .map_err(|e| trap(&e, store.data()))?;
    let packed = u64::from_ne_bytes(packed.to_ne_bytes());
    let out_ptr = usize::try_from(packed >> 32).unwrap_or(0);
    let out_len = usize::try_from(packed & 0xffff_ffff).unwrap_or(0);
    if out_len > MAX_OUTPUT {
        return Err("sortie du module trop grande".to_owned());
    }
    let mut out = vec![0u8; out_len];
    memory
        .read(&store, out_ptr, &mut out)
        .map_err(|_| "sortie du module illisible".to_owned())?;
    serde_json::from_slice(&out).map_err(|e| format!("sortie du module illisible : {e}"))
}

fn trap(error: &wasmi::Error, host: &Host) -> String {
    if matches!(error.as_trap_code(), Some(wasmi::TrapCode::OutOfFuel)) {
        return "le module a calculé trop longtemps : il est arrêté".to_owned();
    }
    if Instant::now() >= host.deadline {
        return "délai de l'étape dépassé".to_owned();
    }
    format!("le module s'est arrêté : {error}")
}
