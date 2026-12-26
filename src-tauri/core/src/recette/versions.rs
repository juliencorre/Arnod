//! Version métier d'un test (`docs/plan-v7.md`, Q3, PV3, R2) : étiquette `version:<id>` du
//! test, copies sœurs « Nom » et « Nom (v3) ». Pour une version V d'un produit, Arnod retient la
//! version du test la plus récente antérieure ou égale à V, dans l'ordre de la liste (6.1-b).

use std::collections::BTreeSet;
use std::path::Path;

use serde::Serialize;

use super::VERSION_TAG;
use super::products::{Product, Products};
use crate::error::{CommandError, CommandErrorKind};
use crate::tree::{self, TreeNode};

/// Un test du projet et sa version métier écrite.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TestTag {
    pub path: String,
    pub name: String,
    /// Identifiant de la version (`version:<id>`) ; `None` sans étiquette.
    pub version: Option<String>,
    /// Étiquettes écrites du test (`folder.yml`), internes comprises (`exig:`…).
    pub tags: Vec<String>,
}

/// Une version d'un test (6.1-b, « Versions du test »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TestVersion {
    pub path: String,
    /// Numéro de la version (« v3 ») ; celui de la première version sans étiquette.
    pub version: String,
}

/// Une ligne de « Ce qui s'applique » (6.1-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AppliedTest {
    /// Nom du test, sans le « (v3) » de ses copies.
    pub name: String,
    pub versions: Vec<TestVersion>,
    /// Chemin de la version retenue ; `None` : aucune n'est antérieure ou égale.
    pub retained: Option<String>,
    /// Numéro de la version retenue.
    pub retained_version: Option<String>,
    /// Pourquoi, en clair : « la plus récente ≤ v3 », « placé avant v3 », « v3.1 vient après v3 ».
    pub reason: String,
}

/// « Ce qui s'applique » à une version (6.1-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Applied {
    pub version: String,
    pub tests: Vec<AppliedTest>,
}

/// Le test `path` et la version métier écrite dans ses étiquettes.
pub(super) fn test_tag(root: &Path, path: &str, name: &str) -> TestTag {
    let tags = tree::folder_tags_raw(&root.join(path));
    TestTag {
        path: path.to_owned(),
        name: name.to_owned(),
        version: tags
            .iter()
            .find_map(|t| t.strip_prefix(VERSION_TAG).map(str::to_owned)),
        tags,
    }
}

/// Tests du projet (dossiers d'étapes) et leur version écrite.
pub fn test_tags(root: &Path) -> Result<Vec<TestTag>, CommandError> {
    fn visit(root: &Path, nodes: &[TreeNode], out: &mut Vec<TestTag>) {
        for node in nodes {
            if let TreeNode::Folder {
                name,
                path,
                children,
                test,
                ..
            } = node
            {
                if *test {
                    out.push(test_tag(root, path, name));
                }
                visit(root, children, out);
            }
        }
    }
    let mut out = Vec::new();
    visit(root, &tree::read(root)?, &mut out);
    Ok(out)
}

/// Nom d'un test sans le suffixe « (numéro) » d'une version du produit.
fn base_name<'a>(name: &'a str, product: &Product) -> &'a str {
    if let Some(open) = name.rfind(" (")
        && name.ends_with(')')
    {
        let inner = &name[open + 2..name.len() - 1];
        if product
            .versions
            .iter()
            .any(|v| v.number.to_lowercase() == inner.to_lowercase())
        {
            return &name[..open];
        }
    }
    name
}

fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(p, _)| p)
}

/// Tests d'un même nom dans un même dossier : (nom sans « (vN) », dossier, versions).
type Group<'a> = (String, String, Vec<(&'a TestTag, usize)>);

/// PV3 : pour la version `version` du produit, chaque test qui existe en plusieurs versions (ou
/// en une version de ce produit) et la version retenue (R2 : ordre de la liste).
pub fn applied(
    product: &Product,
    version: &str,
    tests: &[TestTag],
) -> Result<Applied, CommandError> {
    let target = product
        .versions
        .iter()
        .position(|v| v.id == version)
        .ok_or_else(|| {
            CommandError::new(
                CommandErrorKind::NotFound,
                "Cette version n'existe plus dans ce projet.",
            )
        })?;
    let target_number = &product.versions[target].number;
    let index_of = |id: &Option<String>| match id {
        None => Some(0),
        Some(id) => product.versions.iter().position(|v| &v.id == id),
    };
    // Groupes : même dossier parent, même nom sans « (vN) ».
    let mut groups: Vec<Group<'_>> = Vec::new();
    for test in tests {
        let Some(index) = index_of(&test.version) else {
            continue; // version d'un autre produit
        };
        let name = base_name(&test.name, product).to_owned();
        let folder = parent(&test.path).to_owned();
        match groups
            .iter_mut()
            .find(|(n, f, _)| *n == name && *f == folder)
        {
            Some((_, _, members)) => members.push((test, index)),
            None => groups.push((name, folder, vec![(test, index)])),
        }
    }
    let mut out = Vec::new();
    for (name, _, mut members) in groups {
        // Un groupe sans aucune étiquette de ce produit vaut pour toutes les versions : il n'est
        // pas listé.
        if members.iter().all(|(t, _)| t.version.is_none()) {
            continue;
        }
        members.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.path.cmp(&b.0.path)));
        let versions: Vec<TestVersion> = members
            .iter()
            .map(|(t, i)| TestVersion {
                path: t.path.clone(),
                version: product.versions[*i].number.clone(),
            })
            .collect();
        let candidates: Vec<&(&TestTag, usize)> =
            members.iter().filter(|(_, i)| *i <= target).collect();
        let (retained, retained_version, reason) = match candidates.last() {
            Some((test, index)) => {
                let number = product.versions[*index].number.clone();
                let reason = if candidates.len() == 1 && *index < target {
                    format!("placé avant {target_number}")
                } else {
                    format!("la plus récente ≤ {target_number}")
                };
                (Some(test.path.clone()), Some(number), reason)
            }
            None => {
                let first = &product.versions[members[0].1].number;
                (None, None, format!("{first} vient après {target_number}"))
            }
        };
        out.push(AppliedTest {
            name,
            versions,
            retained,
            retained_version,
            reason,
        });
    }
    Ok(Applied {
        version: version.to_owned(),
        tests: out,
    })
}

/// Tests du référentiel qui valent pour `version` (`docs/plan-recette-courte.md`, R3) : ceux qui
/// n'ont pas de version métier et, de ceux qui en ont, la version que retient [`applied`]. Un test
/// d'un autre produit n'en est pas ; une étiquette de version supprimée ne compte pas.
pub fn applicable(
    products: &Products,
    version: &str,
    tests: &[TestTag],
) -> Result<BTreeSet<String>, CommandError> {
    let (product, _) = products.version(version).ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::NotFound,
            "Cette version n'existe plus dans ce projet.",
        )
    })?;
    let listed = applied(product, version, tests)?.tests;
    Ok(tests
        .iter()
        .filter(|test| {
            match listed
                .iter()
                .find(|group| group.versions.iter().any(|v| v.path == test.path))
            {
                Some(group) => group.retained.as_ref() == Some(&test.path),
                None => test
                    .version
                    .as_deref()
                    .is_none_or(|id| products.version(id).is_none()),
            }
        })
        .map(|test| test.path.clone())
        .collect())
}

/// Pose la version métier d'un test (`None` la retire) ; les autres étiquettes restent.
pub fn set_test_version(
    root: &Path,
    products: &Products,
    test: &str,
    version: Option<&str>,
) -> Result<(), CommandError> {
    if let Some(id) = version
        && products.version(id).is_none()
    {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Cette version n'existe plus dans ce projet.",
        ));
    }
    let dir = tree::resolve(root, test)?;
    let mut tags: Vec<String> = tree::folder_tags_raw(&dir)
        .into_iter()
        .filter(|t| !t.starts_with(VERSION_TAG))
        .collect();
    if let Some(id) = version {
        tags.push(format!("{VERSION_TAG}{id}"));
    }
    tree::set_folder_tags_raw(root, test, &tags)
}

/// Nouvelle version d'un test (Q3) : une copie sœur « Nom (v3) » marquée `version:<id>`, avec
/// son schéma ; rend son chemin.
pub fn new_test_version(
    root: &Path,
    products: &Products,
    test: &str,
    version: &str,
) -> Result<String, CommandError> {
    let Some((product, target)) = products.version(version) else {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Cette version n'existe plus dans ce projet.",
        ));
    };
    let source = tree::resolve(root, test)?;
    if !source.is_dir() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Seul un test a des versions métier.",
        ));
    }
    let name = source
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let base = base_name(&name, product);
    let wanted = format!("{base} ({})", target.number.replace('/', "-"));
    let dir = source.parent().unwrap_or(root).to_path_buf();
    if tree::exists_ignoring_case(&dir, &wanted) {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("« {wanted} » existe déjà."),
        ));
    }
    let target_dir = dir.join(&wanted);
    tree::copy_folder_as(&source, &target_dir, &wanted)?;
    let path = tree::relative_path(root, &target_dir);
    let _ = crate::flow::store::copy(root, test, &path);
    set_test_version(root, products, &path, Some(version))?;
    Ok(path)
}
