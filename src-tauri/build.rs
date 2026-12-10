fn main() {
    // Depuis tauri-build 2.8, le manifeste d'application (Common Controls v6) est lié à toutes les
    // cibles, binaires de test compris : plus besoin de l'ajouter aux tests d'intégration ici.
    tauri_build::build();
}
