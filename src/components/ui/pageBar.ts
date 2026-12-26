/** D'où vient une page (`PageBar`) : un dossier, un produit, la section de la barre latérale. */
export interface PageCrumb {
  label: string;
  /** Ouvre ce parent ; sans elle, un simple texte. */
  open?: () => void;
  /** Infobulle, si elle dit plus que le nom (le chemin entier d'un dossier). */
  title?: string;
}
