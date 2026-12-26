//! Textes français écrits par le cœur : accord d'un nom avec son nombre. Module pur.

use std::fmt::Display;

/// Nombre suivi du nom accordé, au singulier jusqu'à 1, comme `countLabel` de l'interface :
/// « 0 test », « 1 test », « 2 tests ».
pub fn count<N: Display + PartialOrd + From<u8>>(n: N, one: &str, many: &str) -> String {
    let word = if n > N::from(1) { many } else { one };
    format!("{n} {word}")
}

#[cfg(test)]
mod tests {
    use super::count;

    #[test]
    fn un_nombre_s_accorde_avec_ce_qu_il_compte() {
        assert_eq!(count(0_usize, "test", "tests"), "0 test");
        assert_eq!(count(1_u32, "réussi", "réussis"), "1 réussi");
        assert_eq!(count(2_u64, "octet", "octets"), "2 octets");
    }
}
