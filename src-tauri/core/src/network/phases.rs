//! Chronologie d'un envoi (lot K, écran 5.1-c) : où le temps est passé, autant que le client
//! HTTP le laisse mesurer. La résolution DNS passe par un résolveur qui se chronomètre ; la
//! connexion (TCP, puis TLS en HTTPS, ou le tunnel d'un proxy) par une couche autour du
//! connecteur de reqwest. Les deux écrivent dans les mesures de l'envoi en cours, portées par une
//! variable locale à la tâche : une connexion reprise du pool ne mesure rien (« réutilisée »).
//!
//! Étude des parcours (E1, écran 5.1-a) : un observateur posé autour de l'envoi (`observed`)
//! reçoit l'avancement à chaque phase franchie (connexion commencée, DNS, connexion, premier
//! octet), pour une chronologie en direct.

use std::future::Future;
use std::net::ToSocketAddrs;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll};
use std::time::Instant;

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use serde::Serialize;
use tower_layer::Layer;
use tower_service::Service;

/// Mesures d'un envoi, en millisecondes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Phases {
    /// Résolution DNS ; `None` si aucune n'a eu lieu (connexion réutilisée, adresse IP).
    pub dns_ms: Option<u64>,
    /// Connexion complète, DNS compris ; `None` si une connexion du pool a servi.
    pub connect_ms: Option<u64>,
}

/// Avancement d'un envoi en cours (5.1-a, E1) : les phases déjà franchies, en millisecondes.
/// La phase en cours se déduit de la dernière franchie.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SendPhases"))]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// Une nouvelle connexion a commencé (DNS compris) ; faux tant qu'aucune n'a commencé, et
    /// pour tout l'envoi quand une connexion du pool sert.
    pub connecting: bool,
    /// Résolution DNS, une fois faite.
    pub dns_ms: Option<u64>,
    /// Connexion après le DNS (TCP, puis TLS en HTTPS), une fois établie.
    pub connect_ms: Option<u64>,
    /// Premier octet de la réponse, depuis le début de l'envoi : la réception a commencé.
    pub first_byte_ms: Option<u64>,
    /// L'adresse est en HTTPS : la connexion comprend la négociation TLS.
    pub secure: bool,
}

/// Reçoit l'avancement de l'envoi en cours, à chaque phase franchie.
pub type Observer = Arc<dyn Fn(Progress) + Send + Sync>;

/// Mesures et avancement de l'envoi en cours.
struct Measure {
    phases: Mutex<Phases>,
    progress: Mutex<Progress>,
    started: Instant,
    observer: Option<Observer>,
}

impl Measure {
    /// Change l'avancement et le transmet à l'observateur, s'il y en a un.
    fn advance(&self, change: impl FnOnce(&mut Progress)) {
        let Some(observer) = &self.observer else {
            return;
        };
        let Ok(snapshot) = self.progress.lock().map(|mut progress| {
            change(&mut progress);
            *progress
        }) else {
            return;
        };
        observer(snapshot);
    }
}

tokio::task_local! {
    static CURRENT: Arc<Measure>;
    static OBSERVER: Observer;
}

fn millis(start: Instant) -> u64 {
    u64::try_from(start.elapsed().as_millis()).unwrap_or(u64::MAX)
}

fn current() -> Option<Arc<Measure>> {
    CURRENT.try_with(Arc::clone).ok()
}

/// Exécute `send` en transmettant l'avancement de ses envois à `observer` (5.1-a).
pub async fn observed<F: Future>(observer: Observer, send: F) -> F::Output {
    OBSERVER.scope(observer, send).await
}

/// Exécute `send` vers `url` en mesurant ses phases ; l'observateur posé autour (`observed`)
/// reçoit l'avancement.
pub async fn measured<F: Future>(url: &str, send: F) -> (F::Output, Phases) {
    let secure = url.trim_start().to_ascii_lowercase().starts_with("https:");
    let measure = Arc::new(Measure {
        phases: Mutex::default(),
        progress: Mutex::new(Progress {
            secure,
            ..Progress::default()
        }),
        started: Instant::now(),
        observer: OBSERVER.try_with(Arc::clone).ok(),
    });
    let output = CURRENT.scope(Arc::clone(&measure), send).await;
    let measured = measure.phases.lock().map(|p| *p).unwrap_or_default();
    (output, measured)
}

/// Le premier octet de la réponse est arrivé : la réception commence (appelé par `http`).
pub fn first_byte() {
    if let Some(measure) = current() {
        let at = millis(measure.started);
        measure.advance(|progress| progress.first_byte_ms = Some(at));
    }
}

type BoxError = Box<dyn std::error::Error + Send + Sync>;

/// Résolveur du système (getaddrinfo, sur un fil bloquant) qui se chronomètre.
#[derive(Debug, Default)]
pub struct TimedResolver;

impl Resolve for TimedResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let phases = current();
        let host = name.as_str().to_owned();
        Box::pin(async move {
            let start = Instant::now();
            let found = tokio::task::spawn_blocking(move || {
                (host.as_str(), 0)
                    .to_socket_addrs()
                    .map(Iterator::collect::<Vec<_>>)
            })
            .await
            .map_err(|e| Box::new(e) as BoxError)?
            .map_err(|e| Box::new(e) as BoxError)?;
            if let Some(measure) = phases {
                let dns = measure.phases.lock().ok().map(|mut p| {
                    let dns = p.dns_ms.unwrap_or(0) + millis(start);
                    p.dns_ms = Some(dns);
                    dns
                });
                measure.advance(|progress| progress.dns_ms = dns);
            }
            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}

/// Couche autour du connecteur : chronomètre chaque nouvelle connexion.
#[derive(Debug, Clone, Copy, Default)]
pub struct TimedConnectLayer;

impl<S> Layer<S> for TimedConnectLayer {
    type Service = TimedConnect<S>;

    fn layer(&self, inner: S) -> Self::Service {
        TimedConnect(inner)
    }
}

/// Connecteur chronométré.
#[derive(Debug, Clone)]
pub struct TimedConnect<S>(S);

impl<S, R> Service<R> for TimedConnect<S>
where
    S: Service<R>,
    S::Future: Send + 'static,
{
    type Response = S::Response;
    type Error = S::Error;
    type Future = Pin<Box<dyn Future<Output = Result<S::Response, S::Error>> + Send>>;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.0.poll_ready(cx)
    }

    fn call(&mut self, request: R) -> Self::Future {
        let phases = current();
        let connecting = self.0.call(request);
        Box::pin(async move {
            let start = Instant::now();
            if let Some(measure) = &phases {
                measure.advance(|progress| progress.connecting = true);
            }
            let connected = connecting.await;
            if connected.is_ok()
                && let Some(measure) = phases
            {
                let total = millis(start);
                let dns = measure.phases.lock().ok().map(|mut p| {
                    p.connect_ms = Some(total);
                    p.dns_ms.unwrap_or(0)
                });
                let after = total.saturating_sub(dns.unwrap_or(0));
                measure.advance(|progress| progress.connect_ms = Some(after));
            }
            connected
        })
    }
}
