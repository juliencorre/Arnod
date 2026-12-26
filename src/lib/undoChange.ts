/**
 * Reprise d'un changement fait à un brouillon (docs/plan-test-une-page.md, R7) : « Annuler » d'une
 * valeur déposée retire le texte inséré sans toucher à ce qui a été écrit ailleurs depuis. Pur.
 */

type Branch = Record<string, unknown>;

function isBranch(value: unknown): value is Branch {
  return typeof value === "object" && value !== null;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Des valeurs qui se comparent champ par champ : des objets, ou des listes de même longueur. */
function alike(values: unknown[]): values is Branch[] {
  if (!values.every(isBranch)) return false;
  const lengths = values.map((value) => (Array.isArray(value) ? value.length : null));
  return lengths.every((length) => length === lengths[0]);
}

/**
 * Remet dans `now` ce qu'une action y a changé, de `before` à `after`. Rend `false`, sans rien
 * remettre, si la même valeur a encore changé depuis.
 */
export function undoChange(now: unknown, before: unknown, after: unknown): boolean {
  if (!alike([now, before, after])) return false;
  const restore: (() => void)[] = [];

  function walk(at: Branch, from: Branch, to: Branch): boolean {
    for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
      const [value, old, changed] = [at[key], from[key], to[key]];
      if (same(old, changed) || same(value, old)) continue;
      if (alike([value, old, changed])) {
        if (!walk(value as Branch, old as Branch, changed as Branch)) return false;
      } else if (same(value, changed)) {
        restore.push(() => {
          if (old === undefined) Reflect.deleteProperty(at, key);
          else at[key] = JSON.parse(JSON.stringify(old)) as unknown;
        });
      } else return false;
    }
    return true;
  }

  if (!walk(now as Branch, before as Branch, after as Branch)) return false;
  for (const step of restore) step();
  return true;
}
