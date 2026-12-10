//! V3 lot B : envoi de fichiers (`docs/plan-v3.md`, R1 à R4, écran 4.5-b).
//!
//! Un corps `multipart-form` ou `file` est résolu par [`super::resolve`] en [`Upload`] (variables
//! remplacées, frontière tirée) ; [`load`] lit les fichiers juste avant l'envoi, relatifs à la
//! racine du projet (R1), construit les octets qui partent et le texte que montre « Envoyé »,
//! où un fichier est remplacé par sa taille (R4). Un fichier introuvable arrête l'envoi avant
//! tout octet parti (R3). [`import`] copie un fichier déposé dans `fichiers/` (R2).

use std::fs;
use std::path::{Component, Path, PathBuf};

use crate::error::{CommandError, CommandErrorKind};
use crate::request::model::{Body, BodyKind};

/// Dossier réservé des fichiers envoyés (R1), comme `contracts/`.
pub const FILES_DIR: &str = "fichiers";

/// Taille d'un fichier envoyé, au plus (un corps de plus part mal par la plupart des serveurs).
pub const MAX_FILE_BYTES: u64 = 200 * 1024 * 1024;

/// Corps à construire au moment d'envoyer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Upload {
    Multipart {
        boundary: String,
        parts: Vec<UploadPart>,
    },
    File {
        path: String,
        content_type: String,
    },
    /// V5 (R6) : SOAP avec pièces jointes MTOM, `multipart/related` (XOP) : l'enveloppe en
    /// première partie (`root_type`, `<racine>`), puis un fichier par partie, identifiée par
    /// son nom (`cid:<nom>`).
    Related {
        boundary: String,
        root_type: String,
        envelope: String,
        files: Vec<String>,
    },
}

/// Partie d'un multipart, variables remplacées.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UploadPart {
    pub name: String,
    /// Texte, ou chemin du fichier.
    pub value: String,
    pub file: bool,
    pub content_type: String,
}

/// Octets qui partent et texte montré par « Envoyé ».
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Loaded {
    pub bytes: Vec<u8>,
    pub shown: String,
}

/// Frontière d'un multipart (R4) : `----arnod` puis 16 chiffres hexadécimaux.
pub fn boundary() -> String {
    let id = uuid::Uuid::new_v4().simple().to_string();
    format!("----arnod{}", &id[..16])
}

/// Type MIME d'après l'extension du fichier ; `application/octet-stream` à défaut.
pub fn guess_type(path: &str) -> &'static str {
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        "json" => "application/json",
        "xml" => "application/xml",
        "csv" => "text/csv",
        "txt" | "log" => "text/plain",
        "html" | "htm" => "text/html",
        "zip" => "application/zip",
        "gz" => "application/gzip",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        _ => "application/octet-stream",
    }
}

/// Type MIME d'un corps `file` : écrit, sinon déduit du nom.
pub fn file_content_type(body: &Body) -> String {
    if body.kind != BodyKind::File {
        return String::new();
    }
    let Some(variant) = body.current() else {
        return "application/octet-stream".to_owned();
    };
    let written = variant.content_type.trim();
    if written.is_empty() {
        guess_type(&variant.file).to_owned()
    } else {
        written.to_owned()
    }
}

/// Taille lisible : « 84 Ko », « 1,2 Mo », « 512 o ».
pub fn size_label(bytes: u64) -> String {
    const KO: u64 = 1024;
    const MO: u64 = 1024 * 1024;
    if bytes < KO {
        format!("{bytes} o")
    } else if bytes < MO {
        format!("{} Ko", bytes.div_ceil(KO))
    } else {
        let tenths = (bytes * 10).div_ceil(MO);
        if tenths.is_multiple_of(10) {
            format!("{} Mo", tenths / 10)
        } else {
            format!("{},{} Mo", tenths / 10, tenths % 10)
        }
    }
}

/// Chemin sur le poste d'un chemin écrit : relatif à la racine du projet (R1), ou absolu.
pub fn locate(root: &Path, path: &str) -> PathBuf {
    let path = Path::new(path.trim());
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        root.join(path)
    }
}

/// Le chemin écrit sort-il du projet (absolu ailleurs, ou `..`) ? (R2 : signalé.)
pub fn outside(root: &Path, path: &str) -> bool {
    let written = Path::new(path.trim());
    let relative = if written.is_absolute() || written.has_root() {
        // Un chemin absolu dans la racine se lit comme relatif à elle : `..` y compte aussi.
        match written.strip_prefix(root) {
            Ok(rest) => rest,
            Err(_) => return true,
        }
    } else {
        written
    };
    let mut depth: i32 = 0;
    for component in relative.components() {
        match component {
            Component::ParentDir => depth -= 1,
            Component::Normal(_) => depth += 1,
            _ => {}
        }
        if depth < 0 {
            return true;
        }
    }
    false
}

fn missing(path: &str) -> CommandError {
    CommandError::new(
        CommandErrorKind::InvalidRequest,
        format!(
            "Fichier « {path} » introuvable : rien n'a été envoyé. Choisissez-le à nouveau dans le corps de la requête."
        ),
    )
}

fn read(root: &Path, path: &str) -> Result<Vec<u8>, CommandError> {
    if path.trim().is_empty() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Un fichier du corps n'est pas choisi : rien n'a été envoyé.",
        ));
    }
    let located = locate(root, path);
    let meta = fs::metadata(&located).map_err(|_| missing(path))?;
    if !meta.is_file() {
        return Err(missing(path));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!(
                "Fichier « {path} » trop gros ({}) : 200 Mo au plus.",
                size_label(meta.len())
            ),
        ));
    }
    fs::read(&located).map_err(|_| missing(path))
}

/// Nom de fichier d'un chemin, pour `filename="…"` (guillemets et retours retirés).
pub fn file_name(path: &str) -> String {
    Path::new(path.trim())
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("fichier")
        .replace(['"', '\r', '\n'], "")
}

fn header_name(name: &str) -> String {
    name.replace(['"', '\r', '\n'], "")
}

/// Refuse un corps dont les fichiers dépassent ensemble [`MAX_FILE_BYTES`], avant d'en lire
/// un seul : le corps entier est construit en mémoire. Un fichier absent est laissé à `read`.
fn check_total<'a>(root: &Path, paths: impl Iterator<Item = &'a str>) -> Result<(), CommandError> {
    let total: u64 = paths
        .filter_map(|path| fs::metadata(locate(root, path)).ok())
        .filter(fs::Metadata::is_file)
        .map(|meta| meta.len())
        .sum();
    if total > MAX_FILE_BYTES {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!(
                "Fichiers du corps trop gros ensemble ({}) : 200 Mo au plus. Rien n'a été envoyé.",
                size_label(total)
            ),
        ));
    }
    Ok(())
}

/// Lit les fichiers et construit le corps (R3, R4). Pur hors de la lecture des fichiers.
pub fn load(upload: &Upload, root: &Path) -> Result<Loaded, CommandError> {
    match upload {
        Upload::Related { files, .. } => check_total(root, files.iter().map(String::as_str))?,
        Upload::Multipart { parts, .. } => check_total(
            root,
            parts.iter().filter(|p| p.file).map(|p| p.value.as_str()),
        )?,
        Upload::File { .. } => {}
    }
    match upload {
        Upload::File { path, .. } => {
            let bytes = read(root, path)?;
            let shown = format!("[{} · {}]", file_name(path), size_label(bytes.len() as u64));
            Ok(Loaded { bytes, shown })
        }
        Upload::Related {
            boundary,
            root_type,
            envelope,
            files,
        } => {
            let head = format!(
                "--{boundary}\r\nContent-Type: application/xop+xml; charset=UTF-8; type=\"{}\"\r\nContent-Transfer-Encoding: 8bit\r\nContent-ID: <racine>\r\n\r\n{envelope}\r\n",
                root_type.replace('"', "")
            );
            let mut bytes = head.as_bytes().to_vec();
            let mut shown = head;
            for path in files {
                let content = read(root, path)?;
                let part = format!(
                    "--{boundary}\r\nContent-Type: {}\r\nContent-Transfer-Encoding: binary\r\nContent-ID: <{}>\r\n\r\n",
                    guess_type(path),
                    file_name(path)
                );
                bytes.extend_from_slice(part.as_bytes());
                bytes.extend_from_slice(&content);
                bytes.extend_from_slice(b"\r\n");
                shown.push_str(&part);
                shown.push_str(&format!("[{}]\r\n", size_label(content.len() as u64)));
            }
            let end = format!("--{boundary}--\r\n");
            bytes.extend_from_slice(end.as_bytes());
            shown.push_str(&end);
            Ok(Loaded { bytes, shown })
        }
        Upload::Multipart { boundary, parts } => {
            let mut bytes = Vec::new();
            let mut shown = String::new();
            for part in parts {
                let mut head = format!("--{boundary}\r\n");
                if part.file {
                    let content = read(root, &part.value)?;
                    let kind = if part.content_type.trim().is_empty() {
                        guess_type(&part.value)
                    } else {
                        part.content_type.trim()
                    };
                    head.push_str(&format!(
                        "Content-Disposition: form-data; name=\"{}\"; filename=\"{}\"\r\nContent-Type: {kind}\r\n\r\n",
                        header_name(&part.name),
                        file_name(&part.value)
                    ));
                    bytes.extend_from_slice(head.as_bytes());
                    bytes.extend_from_slice(&content);
                    bytes.extend_from_slice(b"\r\n");
                    shown.push_str(&head);
                    shown.push_str(&format!("[{}]\r\n", size_label(content.len() as u64)));
                } else {
                    head.push_str(&format!(
                        "Content-Disposition: form-data; name=\"{}\"\r\n",
                        header_name(&part.name)
                    ));
                    if !part.content_type.trim().is_empty() {
                        head.push_str(&format!("Content-Type: {}\r\n", part.content_type.trim()));
                    }
                    head.push_str("\r\n");
                    head.push_str(&part.value);
                    head.push_str("\r\n");
                    bytes.extend_from_slice(head.as_bytes());
                    shown.push_str(&head);
                }
            }
            let end = format!("--{boundary}--\r\n");
            bytes.extend_from_slice(end.as_bytes());
            shown.push_str(&end);
            Ok(Loaded { bytes, shown })
        }
    }
}

/// Copie un fichier choisi hors du projet dans `fichiers/` (R2) et rend son chemin relatif ;
/// un fichier déjà dans le projet garde son chemin. Un nom pris reçoit « (2) », « (3) »…
pub fn import(root: &Path, source: &Path) -> Result<String, CommandError> {
    let io = |message: String| CommandError::new(CommandErrorKind::Io, message);
    if !source.is_file() {
        return Err(io(format!("Fichier « {} » introuvable.", source.display())));
    }
    if let Ok(relative) = source.strip_prefix(root) {
        return Ok(relative
            .components()
            .map(|c| c.as_os_str().to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join("/"));
    }
    let dir = root.join(FILES_DIR);
    fs::create_dir_all(&dir).map_err(|e| {
        io(format!(
            "Le dossier « {FILES_DIR} » n'a pas pu être créé : {e}."
        ))
    })?;
    let name = source
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("fichier")
        .to_owned();
    let (stem, ext) = match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem.to_owned(), format!(".{ext}")),
        _ => (name.clone(), String::new()),
    };
    let mut target = name.clone();
    let mut n = 2;
    while dir.join(&target).exists() {
        if same_content(source, &dir.join(&target)) {
            return Ok(format!("{FILES_DIR}/{target}"));
        }
        target = format!("{stem} ({n}){ext}");
        n += 1;
    }
    let destination = dir.join(&target);
    fs::copy(source, &destination).map_err(|e| {
        io(format!(
            "Le fichier n'a pas pu être copié dans le projet : {e}."
        ))
    })?;
    crate::watch::settle(&destination);
    Ok(format!("{FILES_DIR}/{target}"))
}

/// Fichier déposé dans l'interface (glisser depuis l'explorateur) : son contenu est écrit dans
/// `fichiers/` sous son nom (R2), « (2) »… si le nom est pris par un autre contenu.
pub fn store(root: &Path, name: &str, content: &[u8]) -> Result<String, CommandError> {
    let clean: String = Path::new(name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("fichier")
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let clean = if clean.trim().is_empty() {
        "fichier".to_owned()
    } else {
        clean
    };
    let staging = staging_dir()?;
    let source = staging.join(&clean);
    let result = fs::write(&source, content)
        .map_err(|e| {
            CommandError::new(
                CommandErrorKind::Io,
                format!("Le fichier n'a pas pu être écrit : {e}."),
            )
        })
        .and_then(|()| import(root, &source));
    let _ = fs::remove_dir_all(&staging);
    result
}

/// Dossier temporaire hors du projet pour un fichier déposé.
fn staging_dir() -> Result<PathBuf, CommandError> {
    let dir = std::env::temp_dir().join(format!("arnod-depot-{}", uuid::Uuid::new_v4().simple()));
    fs::create_dir_all(&dir).map_err(|e| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Dossier temporaire indisponible : {e}."),
        )
    })?;
    Ok(dir)
}

/// État d'un fichier du corps, pour l'affichage (4.5-b) : taille, absent, hors du projet.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct BodyFile {
    pub path: String,
    /// Nom affiché (dernier segment du chemin).
    pub name: String,
    /// Taille en octets ; absente si le fichier est introuvable (R3).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub size: Option<u64>,
    /// Taille lisible (« 84 Ko »).
    pub size_label: String,
    /// Le chemin sort du projet (R2) : signalé.
    pub outside: bool,
    /// Type MIME déduit du nom.
    pub content_type: String,
}

/// État de chaque chemin, dans l'ordre (chemins vides ignorés).
pub fn describe(root: &Path, paths: &[String]) -> Vec<BodyFile> {
    paths
        .iter()
        .filter(|p| !p.trim().is_empty())
        .map(|path| {
            let size = fs::metadata(locate(root, path))
                .ok()
                .filter(|m| m.is_file())
                .map(|m| m.len());
            BodyFile {
                path: path.clone(),
                name: file_name(path),
                size,
                size_label: size.map(size_label).unwrap_or_default(),
                outside: outside(root, path),
                content_type: guess_type(path).to_owned(),
            }
        })
        .collect()
}

fn same_content(a: &Path, b: &Path) -> bool {
    match (fs::metadata(a), fs::metadata(b)) {
        (Ok(ma), Ok(mb)) if ma.len() == mb.len() => fs::read(a).ok() == fs::read(b).ok(),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn part(name: &str, value: &str, file: bool) -> UploadPart {
        UploadPart {
            name: name.to_owned(),
            value: value.to_owned(),
            file,
            content_type: String::new(),
        }
    }

    #[test]
    fn r4_frontiere_arnod() {
        let b = boundary();
        assert!(b.starts_with("----arnod"));
        assert_eq!(b.len(), "----arnod".len() + 16);
        assert_ne!(b, boundary());
    }

    #[test]
    fn r4_multipart_construit_et_montre_la_taille() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("fichiers")).unwrap();
        fs::write(dir.path().join("fichiers/facture.pdf"), vec![7u8; 2048]).unwrap();
        let upload = Upload::Multipart {
            boundary: "----arnodX".to_owned(),
            parts: vec![
                part("titre", "Facture mars", false),
                part("piece", "fichiers/facture.pdf", true),
            ],
        };
        let loaded = load(&upload, dir.path()).unwrap();
        let text = String::from_utf8_lossy(&loaded.bytes);
        assert!(text.starts_with(
            "------arnodX\r\nContent-Disposition: form-data; name=\"titre\"\r\n\r\nFacture mars\r\n"
        ));
        assert!(text.contains(
            "name=\"piece\"; filename=\"facture.pdf\"\r\nContent-Type: application/pdf\r\n\r\n"
        ));
        assert!(text.ends_with("\r\n------arnodX--\r\n"));
        assert_eq!(loaded.bytes.iter().filter(|b| **b == 7).count(), 2048);
        assert!(loaded.shown.contains("[2 Ko]"));
        assert!(!loaded.shown.contains('\u{7}'));
    }

    #[test]
    fn r4_fichiers_trop_gros_ensemble_refuses_avant_lecture() {
        let dir = tempfile::tempdir().unwrap();
        let half = MAX_FILE_BYTES / 2 + 1;
        for name in ["a.bin", "b.bin"] {
            let file = fs::File::create(dir.path().join(name)).unwrap();
            file.set_len(half).unwrap();
        }
        let upload = Upload::Multipart {
            boundary: "----arnodX".to_owned(),
            parts: vec![part("a", "a.bin", true), part("b", "b.bin", true)],
        };
        let error = load(&upload, dir.path()).unwrap_err();
        assert!(error.message.contains("ensemble"), "{}", error.message);
    }

    #[test]
    fn r3_fichier_introuvable_arrete() {
        let dir = tempfile::tempdir().unwrap();
        let upload = Upload::File {
            path: "fichiers/absent.bin".to_owned(),
            content_type: String::new(),
        };
        let error = load(&upload, dir.path()).unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
        assert!(error.message.contains("fichiers/absent.bin"));
        assert!(error.message.contains("rien n'a été envoyé"));
    }

    #[test]
    fn r1_chemin_relatif_a_la_racine() {
        let root = Path::new("/projets/boutique");
        assert_eq!(
            locate(root, "fichiers/a.pdf"),
            PathBuf::from("/projets/boutique/fichiers/a.pdf")
        );
        assert!(!outside(root, "fichiers/a.pdf"));
        assert!(outside(root, "../a.pdf"));
        assert!(outside(root, "/ailleurs/a.pdf"));
        assert!(!outside(root, "/projets/boutique/a.pdf"));
        assert!(outside(root, "/projets/boutique/../externe.pdf"));
        assert!(outside(root, "fichiers/../../externe.pdf"));
    }

    #[test]
    fn r2_import_copie_dans_fichiers() {
        let project = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let source = elsewhere.path().join("facture.pdf");
        fs::write(&source, b"un").unwrap();
        assert_eq!(
            import(project.path(), &source).unwrap(),
            "fichiers/facture.pdf"
        );
        // Même contenu : le fichier déjà copié sert.
        assert_eq!(
            import(project.path(), &source).unwrap(),
            "fichiers/facture.pdf"
        );
        fs::write(&source, b"deux").unwrap();
        assert_eq!(
            import(project.path(), &source).unwrap(),
            "fichiers/facture (2).pdf"
        );
        // Un fichier du projet garde son chemin.
        let inside = project.path().join("donnees.csv");
        fs::write(&inside, b"a").unwrap();
        assert_eq!(import(project.path(), &inside).unwrap(), "donnees.csv");
    }

    #[test]
    fn r2_depot_ecrit_dans_fichiers() {
        let project = tempfile::tempdir().unwrap();
        assert_eq!(
            store(project.path(), "../facture.pdf", b"pdf").unwrap(),
            "fichiers/facture.pdf"
        );
        assert_eq!(
            fs::read(project.path().join("fichiers/facture.pdf")).unwrap(),
            b"pdf"
        );
        let files = describe(
            project.path(),
            &[
                "fichiers/facture.pdf".to_owned(),
                "fichiers/x.png".to_owned(),
            ],
        );
        assert_eq!(files[0].size, Some(3));
        assert_eq!(files[0].size_label, "3 o");
        assert_eq!(files[0].name, "facture.pdf");
        assert_eq!(files[1].size, None);
        assert_eq!(files[1].content_type, "image/png");
        assert!(!files[0].outside);
    }

    #[test]
    fn tailles_lisibles() {
        assert_eq!(size_label(512), "512 o");
        assert_eq!(size_label(84 * 1024), "84 Ko");
        assert_eq!(size_label(1024 * 1024), "1 Mo");
        assert_eq!(size_label(1_258_291), "1,2 Mo");
    }

    #[test]
    fn type_deduit_du_nom() {
        assert_eq!(guess_type("a/B.PDF"), "application/pdf");
        assert_eq!(guess_type("x"), "application/octet-stream");
    }
}
