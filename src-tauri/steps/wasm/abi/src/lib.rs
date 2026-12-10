//! Interface d'un module de nature d'étape d'Arnod (V6, `docs/plan-v6.md`, R5), version 1.
//!
//! Le module n'a ni disque ni horloge réelle : il n'a que les fonctions importées du module
//! `arnod`, fournies par le cœur. `net_connect` refuse tout hôte que l'environnement ne nomme
//! pas. L'entrée et la sortie sont du JSON : `arnod_run(ptr, len)` rend `ptr << 32 | len`.

#![no_std]

extern crate alloc;

use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;
use core::alloc::{GlobalAlloc, Layout};
use core::sync::atomic::{AtomicUsize, Ordering};

#[link(wasm_import_module = "arnod")]
unsafe extern "C" {
    fn net_connect(ptr: *const u8, len: usize) -> i32;
    fn net_write(handle: i32, ptr: *const u8, len: usize) -> i32;
    fn net_read(handle: i32, ptr: *mut u8, cap: usize) -> i32;
    fn net_close(handle: i32);
    fn last_error(ptr: *mut u8, cap: usize) -> i32;
    #[link_name = "now_ms"]
    fn host_now_ms() -> i64;
    #[link_name = "random"]
    fn host_random(ptr: *mut u8, len: usize);
}

/// Allocateur par avancement : un module vit le temps d'une exécution, rien n'est rendu.
struct Bump;

static NEXT: AtomicUsize = AtomicUsize::new(0);
static END: AtomicUsize = AtomicUsize::new(0);

const PAGE: usize = 65_536;

unsafe impl GlobalAlloc for Bump {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        if END.load(Ordering::Relaxed) == 0 {
            let top = core::arch::wasm32::memory_size(0) * PAGE;
            NEXT.store(top, Ordering::Relaxed);
            END.store(top, Ordering::Relaxed);
        }
        let align = layout.align();
        let start = (NEXT.load(Ordering::Relaxed) + align - 1) & !(align - 1);
        let stop = start + layout.size();
        let end = END.load(Ordering::Relaxed);
        if stop > end {
            let pages = (stop - end).div_ceil(PAGE);
            if core::arch::wasm32::memory_grow(0, pages) == usize::MAX {
                return core::ptr::null_mut();
            }
            END.store(end + pages * PAGE, Ordering::Relaxed);
        }
        NEXT.store(stop, Ordering::Relaxed);
        start as *mut u8
    }

    unsafe fn dealloc(&self, _ptr: *mut u8, _layout: Layout) {}
}

#[global_allocator]
static ALLOCATOR: Bump = Bump;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

/// Dernière erreur du cœur, en français.
fn host_error() -> String {
    let mut buf = vec![0u8; 512];
    let len = unsafe { last_error(buf.as_mut_ptr(), buf.len()) };
    buf.truncate(len.max(0) as usize);
    String::from_utf8(buf).unwrap_or_default()
}

/// Millisecondes depuis le début de l'exécution.
pub fn now_ms() -> i64 {
    unsafe { host_now_ms() }
}

/// Octets tirés au hasard par le cœur.
pub fn random(len: usize) -> Vec<u8> {
    let mut buf = vec![0u8; len];
    unsafe { host_random(buf.as_mut_ptr(), len) };
    buf
}

/// Connexion TCP ouverte par le cœur, lue par blocs.
pub struct Conn {
    handle: i32,
    buf: Vec<u8>,
    pos: usize,
}

impl Conn {
    /// Ouvre `hôte:port` ; refusé si l'environnement ne nomme pas cet hôte (R5).
    pub fn connect(address: &str) -> Result<Self, String> {
        let handle = unsafe { net_connect(address.as_ptr(), address.len()) };
        if handle < 0 {
            return Err(host_error());
        }
        Ok(Self {
            handle,
            buf: Vec::new(),
            pos: 0,
        })
    }

    pub fn write_all(&mut self, mut data: &[u8]) -> Result<(), String> {
        while !data.is_empty() {
            let n = unsafe { net_write(self.handle, data.as_ptr(), data.len()) };
            if n <= 0 {
                return Err(host_error());
            }
            data = &data[n as usize..];
        }
        Ok(())
    }

    fn fill(&mut self) -> Result<(), String> {
        let mut chunk = vec![0u8; 16_384];
        let n = unsafe { net_read(self.handle, chunk.as_mut_ptr(), chunk.len()) };
        if n < 0 {
            return Err(host_error());
        }
        if n == 0 {
            return Err(String::from("la connexion a été fermée par le serveur"));
        }
        self.buf.drain(..self.pos);
        self.pos = 0;
        self.buf.extend_from_slice(&chunk[..n as usize]);
        Ok(())
    }

    /// Lit exactement `len` octets.
    pub fn read_exact(&mut self, len: usize) -> Result<Vec<u8>, String> {
        while self.buf.len() - self.pos < len {
            self.fill()?;
        }
        let out = self.buf[self.pos..self.pos + len].to_vec();
        self.pos += len;
        Ok(out)
    }
}

impl Drop for Conn {
    fn drop(&mut self) {
        unsafe { net_close(self.handle) };
    }
}

/// Mémoire réservée pour l'entrée, que le cœur remplit avant `arnod_run`.
pub fn alloc_input(len: usize) -> *mut u8 {
    let mut buf = vec![0u8; len.max(1)];
    let ptr = buf.as_mut_ptr();
    core::mem::forget(buf);
    ptr
}

/// Rend la sortie au cœur : `ptr << 32 | len`.
pub fn output(out: Vec<u8>) -> u64 {
    let len = out.len() as u64;
    let ptr = out.as_ptr() as u64;
    core::mem::forget(out);
    (ptr << 32) | len
}

/// Déclare les points d'entrée du module : `run(entrée) -> sortie`, en JSON.
#[macro_export]
macro_rules! entry {
    ($run:path) => {
        #[unsafe(no_mangle)]
        pub extern "C" fn arnod_alloc(len: usize) -> *mut u8 {
            $crate::alloc_input(len)
        }

        #[unsafe(no_mangle)]
        pub extern "C" fn arnod_run(ptr: *const u8, len: usize) -> u64 {
            let input = unsafe { core::slice::from_raw_parts(ptr, len) };
            $crate::output($run(input))
        }
    };
}
