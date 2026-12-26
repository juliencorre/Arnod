<script setup lang="ts">
/**
 * Menu déroulant accessible, avec deux niveaux de sous-menu au plus (« Ajouter à un autre
 * workspace ▸ », « Nouveau ▸ Depuis un template ▸ »). Le déclencheur est fourni par le parent
 * via le slot `trigger`, qui reçoit les attributs à lier (`v-bind="attrs"`).
 *
 * Clavier : flèches, Début, Fin, Entrée ou Espace, flèche droite et gauche pour
 * le sous-menu, Échap pour fermer ; le focus revient au déclencheur. `open()` et
 * `close()` sont exposés pour un menu contextuel.
 *
 * Le menu et son sous-menu sont en position fixe, placés depuis le déclencheur et
 * gardés dans la fenêtre : une colonne qui défile (barre latérale, zone) ne les
 * rogne pas. Ils suivent le déclencheur quand la page défile ou change de taille.
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from "vue";

import {
  placeBelow,
  placeBeside,
  type MenuItem,
  type MenuTriggerAttrs,
  type Point,
  type Size,
} from "./menu";

const props = withDefaults(
  defineProps<{
    items: MenuItem[];
    label: string;
    heading?: string;
    /** Bord du déclencheur sur lequel s'aligne le menu. */
    align?: "start" | "end";
  }>(),
  { heading: undefined, align: "start" },
);
/**
 * `opened` : le menu s'ouvre, avant d'être affiché (pour ne calculer qu'alors un long sous-menu) ;
 * `closed` : il s'est fermé, avec ou sans choix.
 */
const emit = defineEmits<{ select: [id: string]; opened: []; closed: [] }>();
defineSlots<{ trigger(props: { open: boolean; attrs: MenuTriggerAttrs }): unknown }>();

const root = useTemplateRef<HTMLElement>("root");
const popover = useTemplateRef<HTMLElement>("popover");
const menuId = useId();
const isOpen = ref(false);
/** Entrée active du menu principal (-1 : aucune). */
const active = ref(-1);
/** Entrée dont le sous-menu est ouvert. */
const subOpen = ref<number | null>(null);
/** Entrée active du sous-menu (-1 : focus dans le menu principal). */
const subActive = ref(-1);
/** Entrée du sous-menu dont le second sous-menu est ouvert. */
const deepOpen = ref<number | null>(null);
/** Entrée active du second sous-menu (-1 : focus dans le sous-menu). */
const deepActive = ref(-1);
let returnFocus: HTMLElement | null = null;
/** Position fixe du menu et du sous-menu ouverts (`null` : pas encore mesurée). */
const menuAt = ref<Point | null>(null);
const subAt = ref<Point | null>(null);
const deepAt = ref<Point | null>(null);

const subItems = computed<MenuItem[]>(() =>
  subOpen.value === null ? [] : (props.items[subOpen.value]?.children ?? []),
);
const deepItems = computed<MenuItem[]>(() =>
  deepOpen.value === null ? [] : (subItems.value[deepOpen.value]?.children ?? []),
);

/** Niveau qui a le focus : 0 (menu), 1 (sous-menu) ou 2 (second sous-menu). */
function focusLevel(): 0 | 1 | 2 {
  if (deepOpen.value !== null && deepActive.value >= 0) return 2;
  if (subOpen.value !== null && subActive.value >= 0) return 1;
  return 0;
}

/** Liste où une entrée se coche : la colonne de la coche vaut pour toutes, alignées. */
function hasChecks(list: MenuItem[] | undefined): boolean {
  return list?.some((item) => item.checked !== undefined) ?? false;
}

function hasChildren(item: MenuItem | undefined): boolean {
  return (item?.children?.length ?? 0) > 0;
}

/** Entrée activable suivante (`delta` = 1) ou précédente (-1), en boucle ; -1 : aucune. */
function step(list: MenuItem[], from: number, delta: 1 | -1): number {
  const enabled = list.flatMap((item, index) => (item.disabled === true ? [] : [index]));
  const next = delta > 0 ? enabled.find((i) => i > from) : enabled.filter((i) => i < from).at(-1);
  return next ?? enabled.at(delta > 0 ? 0 : -1) ?? -1;
}

async function focusActive(): Promise<void> {
  await nextTick();
  const level = focusLevel();
  const index = level === 2 ? deepActive.value : level === 1 ? subActive.value : active.value;
  root.value
    ?.querySelector<HTMLElement>(`[data-level="${String(level)}"][data-index="${String(index)}"]`)
    ?.focus();
}

function viewport(): Size {
  const { clientWidth, clientHeight } = document.documentElement;
  return { width: clientWidth, height: clientHeight };
}

function sizeOf(element: HTMLElement): Size {
  return { width: element.offsetWidth, height: element.offsetHeight };
}

/** Place le menu sous le déclencheur et le sous-menu à côté de son entrée, dans la fenêtre. */
function place(): void {
  const anchor = root.value;
  const menu = popover.value;
  if (!anchor || !menu) return;
  menuAt.value = placeBelow(anchor.getBoundingClientRect(), sizeOf(menu), viewport(), props.align);
  const beside = (list: HTMLElement | null): Point | null => {
    const item = list?.parentElement;
    return list && item
      ? placeBeside(
          item.getBoundingClientRect(),
          sizeOf(list),
          viewport(),
          props.align === "end" ? "start" : "end",
        )
      : null;
  };
  subAt.value = beside(menu.querySelector<HTMLElement>(".menu__list--sub"));
  deepAt.value = beside(menu.querySelector<HTMLElement>(".menu__list--deep"));
}

/** Coordonnées CSS d'un menu placé ; sans elles, il garde sa place naturelle pour être mesuré. */
function at(point: Point | null): Record<string, string> | undefined {
  return point ? { top: `${String(point.top)}px`, left: `${String(point.left)}px` } : undefined;
}

// Après le rendu : le menu (ou le sous-menu) vient d'apparaître, ou ses entrées ont changé.
watch([isOpen, subOpen, deepOpen, () => props.items], place, { flush: "post" });

// Une entrée grisée menu ouvert (ce qui la refuse vient d'être lu) passe le focus à la suivante.
watch(
  () => props.items,
  () => {
    const levels = [
      [props.items, active],
      [subItems.value, subActive],
      [deepItems.value, deepActive],
    ] as const;
    for (const [list, at] of levels) {
      if (list[at.value]?.disabled !== true) continue;
      at.value = step(list, at.value, 1);
      void focusActive();
    }
  },
);

/** Clic ailleurs : fermeture ; défilement d'une colonne (capture) ou fenêtre redimensionnée : le menu suit. */
function listen(on: boolean): void {
  if (on) {
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
  } else {
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("scroll", place, true);
    window.removeEventListener("resize", place);
  }
}

function onOutside(event: PointerEvent): void {
  if (!(event.target instanceof Node) || !root.value?.contains(event.target)) close(false);
}

function open(last = false): void {
  if (isOpen.value) return;
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  isOpen.value = true;
  emit("opened");
  subOpen.value = null;
  subActive.value = -1;
  closeDeep(false);
  active.value = step(props.items, -1, last ? -1 : 1);
  void focusActive();
  listen(true);
}

/** Ferme le menu ; `restore` rend le focus au déclencheur. */
function close(restore = true): void {
  if (!isOpen.value) return;
  isOpen.value = false;
  active.value = -1;
  subOpen.value = null;
  subActive.value = -1;
  closeDeep(false);
  menuAt.value = null;
  subAt.value = null;
  listen(false);
  if (restore) returnFocus?.focus();
  returnFocus = null;
  emit("closed");
}

onBeforeUnmount(() => {
  listen(false);
});

function toggle(): void {
  if (isOpen.value) close();
  else open();
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  open(event.key === "ArrowUp");
}

const triggerAttrs = computed<MenuTriggerAttrs>(() => ({
  "aria-haspopup": "menu",
  "aria-expanded": isOpen.value,
  "aria-controls": isOpen.value ? menuId : undefined,
  onClick: toggle,
  onKeydown: onTriggerKeydown,
}));

function openSub(index: number): void {
  active.value = index;
  subOpen.value = index;
  subActive.value = step(props.items[index]?.children ?? [], -1, 1);
  closeDeep(false);
  void focusActive();
}

function closeSub(): void {
  subOpen.value = null;
  subActive.value = -1;
  closeDeep(false);
  void focusActive();
}

function openDeep(index: number): void {
  subActive.value = index;
  deepOpen.value = index;
  deepActive.value = step(subItems.value[index]?.children ?? [], -1, 1);
  void focusActive();
}

/** Ferme le second sous-menu ; `refocus` rend le focus à l'entrée du sous-menu. */
function closeDeep(refocus = true): void {
  deepOpen.value = null;
  deepActive.value = -1;
  deepAt.value = null;
  if (refocus) void focusActive();
}

function activate(index: number): void {
  const item = props.items[index];
  if (!item || item.disabled === true) return;
  if (hasChildren(item)) {
    openSub(index);
    return;
  }
  emit("select", item.id);
  close();
}

function activateSub(index: number): void {
  const item = subItems.value[index];
  if (!item || item.disabled === true) return;
  if (hasChildren(item)) {
    openDeep(index);
    return;
  }
  emit("select", item.id);
  close();
}

function activateDeep(index: number): void {
  const item = deepItems.value[index];
  if (!item || item.disabled === true) return;
  emit("select", item.id);
  close();
}

function hover(index: number): void {
  if (props.items[index]?.disabled === true) return;
  active.value = index;
  if (hasChildren(props.items[index])) {
    subOpen.value = index;
    subActive.value = -1;
  } else {
    subOpen.value = null;
  }
  void focusActive();
}

function hoverSub(index: number): void {
  if (subItems.value[index]?.disabled === true) return;
  subActive.value = index;
  if (hasChildren(subItems.value[index])) {
    deepOpen.value = index;
    deepActive.value = -1;
  } else closeDeep(false);
  void focusActive();
}

function hoverDeep(index: number): void {
  if (deepItems.value[index]?.disabled === true) return;
  deepActive.value = index;
  void focusActive();
}

function onMenuKeydown(event: KeyboardEvent): void {
  const level = focusLevel();
  const inSub = level === 1;
  const list = level === 2 ? deepItems.value : inSub ? subItems.value : props.items;
  const current = level === 2 ? deepActive.value : inSub ? subActive.value : active.value;
  const move = (index: number): void => {
    if (level === 2) {
      deepActive.value = index;
    } else if (inSub) {
      subActive.value = index;
      closeDeep(false);
    } else {
      active.value = index;
      subOpen.value = null;
    }
    void focusActive();
  };

  switch (event.key) {
    case "ArrowDown":
      move(step(list, current, 1));
      break;
    case "ArrowUp":
      move(step(list, current, -1));
      break;
    case "Home":
      move(step(list, -1, 1));
      break;
    case "End":
      move(step(list, -1, -1));
      break;
    case "Enter":
    case " ":
      if (level === 2) activateDeep(current);
      else if (inSub) activateSub(current);
      else activate(current);
      break;
    case "ArrowRight":
      if (level === 2 || !hasChildren(list[current])) return;
      if (inSub) openDeep(current);
      else openSub(current);
      break;
    case "ArrowLeft":
      if (level === 2) closeDeep();
      else if (inSub) closeSub();
      else return;
      break;
    case "Escape":
      if (level === 2) closeDeep();
      else if (inSub) closeSub();
      else close();
      break;
    case "Tab":
      // Le focus suit son cours naturel ; le menu se ferme simplement.
      close(false);
      return;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Ouverture par le parent, sans passer par le déclencheur : menu contextuel
 * (clic droit, Maj+F10). Le focus revient à l'élément actif à l'ouverture.
 */
defineExpose({ open, close });

function groupId(level: 0 | 1, index: number): string {
  return `${menuId}-${String(level)}-${String(index)}`;
}

/** Titre du groupe d'une entrée, dit avec elle : le dernier au-dessus, si aucun trait ne les sépare. */
function groupOf(list: MenuItem[] | undefined, level: 0 | 1, index: number): string | undefined {
  for (let i = index; i >= 0; i -= 1) {
    if (list?.[i]?.group !== undefined) return groupId(level, i);
    if (list?.[i]?.separatorBefore === true) return undefined;
  }
  return undefined;
}

function role(item: MenuItem): "menuitem" | "menuitemcheckbox" | "menuitemradio" {
  if (item.checked === undefined) return "menuitem";
  return item.radio === true ? "menuitemradio" : "menuitemcheckbox";
}
</script>

<template>
  <div ref="root" class="menu">
    <slot name="trigger" :open="isOpen" :attrs="triggerAttrs" />
    <div
      v-if="isOpen"
      ref="popover"
      class="menu__popover"
      :style="at(menuAt)"
      @keydown="onMenuKeydown"
    >
      <p v-if="heading" class="menu__heading">{{ heading }}</p>
      <ul :id="menuId" role="menu" :aria-label="label" class="menu__list">
        <template v-for="(item, index) in items" :key="item.id">
          <li v-if="item.separatorBefore" role="separator" class="menu__separator" />
          <li
            v-if="item.group"
            :id="groupId(0, index)"
            role="presentation"
            aria-hidden="true"
            class="menu__heading"
          >
            {{ item.group }}
          </li>
          <li
            :role="role(item)"
            tabindex="-1"
            class="menu__item"
            :class="{
              'menu__item--danger': item.tone === 'danger',
              'menu__item--link': item.tone === 'link',
              'menu__item--active': index === active,
            }"
            :data-level="0"
            :data-index="index"
            :aria-describedby="groupOf(items, 0, index)"
            :aria-disabled="item.disabled === true ? 'true' : undefined"
            :aria-checked="item.checked === undefined ? undefined : item.checked"
            :aria-haspopup="hasChildren(item) ? 'menu' : undefined"
            :aria-expanded="hasChildren(item) ? subOpen === index : undefined"
            @click="activate(index)"
            @mouseenter="hover(index)"
          >
            <span v-if="hasChecks(items)" class="menu__check" aria-hidden="true">
              {{ item.checked ? "✓" : "" }}
            </span>
            <span
              v-if="item.badge"
              class="menu__badge"
              :class="`menu__badge--${item.badge.toLowerCase()}`"
              aria-hidden="true"
              >{{ item.badge }}</span
            >
            <span
              v-if="item.swatch"
              class="menu__swatch"
              :style="{ background: item.swatch }"
              aria-hidden="true"
            />
            <span class="menu__text">
              <span class="menu__label"
                >{{ item.label }}<span v-if="item.tag" class="menu__tag">{{ item.tag }}</span></span
              >
              <span v-if="item.hint" class="menu__hint">{{ item.hint }}</span>
            </span>
            <span v-if="item.detail" class="menu__detail">{{ item.detail }}</span>
            <span v-if="item.note" class="menu__note">{{ item.note }}</span>
            <kbd v-if="item.shortcut" class="menu__shortcut">{{ item.shortcut }}</kbd>
            <span v-if="hasChildren(item)" class="menu__arrow" aria-hidden="true">▸</span>
            <ul
              v-if="subOpen === index"
              role="menu"
              :aria-label="item.heading ?? item.label"
              class="menu__list menu__list--sub"
              :style="at(subAt)"
            >
              <li v-if="item.heading" role="presentation" aria-hidden="true" class="menu__heading">
                {{ item.heading }}
              </li>
              <template v-for="(child, childIndex) in item.children" :key="child.id">
                <li v-if="child.separatorBefore" role="separator" class="menu__separator" />
                <li
                  v-if="child.group"
                  :id="groupId(1, childIndex)"
                  role="presentation"
                  aria-hidden="true"
                  class="menu__heading"
                >
                  {{ child.group }}
                </li>
                <li
                  :role="role(child)"
                  tabindex="-1"
                  class="menu__item"
                  :class="{
                    'menu__item--danger': child.tone === 'danger',
                    'menu__item--link': child.tone === 'link',
                    'menu__item--active': childIndex === subActive,
                  }"
                  :data-level="1"
                  :data-index="childIndex"
                  :aria-describedby="groupOf(item.children, 1, childIndex)"
                  :aria-disabled="child.disabled === true ? 'true' : undefined"
                  :aria-checked="child.checked === undefined ? undefined : child.checked"
                  :aria-haspopup="hasChildren(child) ? 'menu' : undefined"
                  :aria-expanded="hasChildren(child) ? deepOpen === childIndex : undefined"
                  @click.stop="activateSub(childIndex)"
                  @mouseenter="hoverSub(childIndex)"
                >
                  <span v-if="hasChecks(item.children)" class="menu__check" aria-hidden="true">
                    {{ child.checked ? "✓" : "" }}
                  </span>
                  <span class="menu__text">
                    <span class="menu__label">{{ child.label }}</span>
                    <span v-if="child.hint" class="menu__hint">{{ child.hint }}</span>
                  </span>
                  <span v-if="child.detail" class="menu__detail">{{ child.detail }}</span>
                  <span v-if="child.note" class="menu__note">{{ child.note }}</span>
                  <kbd v-if="child.shortcut" class="menu__shortcut">{{ child.shortcut }}</kbd>
                  <span v-if="hasChildren(child)" class="menu__arrow" aria-hidden="true">▸</span>
                  <ul
                    v-if="deepOpen === childIndex"
                    role="menu"
                    :aria-label="child.heading ?? child.label"
                    class="menu__list menu__list--sub menu__list--deep"
                    :style="at(deepAt)"
                  >
                    <li
                      v-if="child.heading"
                      role="presentation"
                      aria-hidden="true"
                      class="menu__heading"
                    >
                      {{ child.heading }}
                    </li>
                    <li
                      v-for="(leaf, leafIndex) in child.children"
                      :key="leaf.id"
                      :role="role(leaf)"
                      tabindex="-1"
                      class="menu__item"
                      :class="{ 'menu__item--active': leafIndex === deepActive }"
                      :data-level="2"
                      :data-index="leafIndex"
                      :aria-disabled="leaf.disabled === true ? 'true' : undefined"
                      @click.stop="activateDeep(leafIndex)"
                      @mouseenter="hoverDeep(leafIndex)"
                    >
                      <span class="menu__text">
                        <span class="menu__label">{{ leaf.label }}</span>
                        <span v-if="leaf.hint" class="menu__hint">{{ leaf.hint }}</span>
                      </span>
                      <span v-if="leaf.detail" class="menu__detail">{{ leaf.detail }}</span>
                    </li>
                  </ul>
                </li>
              </template>
            </ul>
          </li>
        </template>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.menu {
  display: inline-block;
}

/* Position fixe : `top` et `left` viennent de place(). */
.menu__popover {
  position: fixed;
  z-index: 20;
  width: max-content;
  min-width: 15rem;
  max-width: min(26rem, 90vw);
  padding: 0.375rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  box-shadow: var(--shadow-popover);
}

/*
 * Flou derrière le menu, sur un calque à lui : posé sur le menu, il servirait de repère aux
 * sous-menus (`position: fixed`) et les décalerait.
 */
.menu__popover::before,
.menu__list--sub::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  content: "";
  backdrop-filter: var(--popover-filter, none);
}

.menu__heading {
  margin: 0.25rem 0.625rem 0.375rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

/* Un groupe après un autre. */
.menu__item + .menu__heading {
  margin-top: 0.625rem;
}

.menu__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.menu__list--sub {
  position: fixed;
  z-index: 21;
  width: max-content;
  min-width: 13rem;
  max-width: min(26rem, 90vw);
  padding: 0.375rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  box-shadow: var(--shadow-popover);
}

/* Second sous-menu, au-dessus du premier. */
.menu__list--deep {
  z-index: 22;
}

.menu__item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-height: var(--control-sm);
  box-sizing: border-box;
  padding: 0.25rem 0.625rem;
  border-radius: var(--radius-md);
  color: var(--color-text);
  cursor: pointer;
  outline: none;
}

.menu__item--active {
  background: var(--color-accent-soft);
}

.menu__item:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.menu__item[aria-disabled="true"] {
  cursor: default;
  color: var(--color-subtle);
  background: none;
}

.menu__item--danger {
  color: var(--color-danger);
}

/* Ligne d'ajout d'un menu (« + Nouvel environnement »), comme « + Nouveau workspace ». */
.menu__item--link {
  color: var(--color-link);
}

.menu__check {
  flex: none;
  width: 1rem;
  text-align: center;
}

.menu__text {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.menu__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.menu__shortcut,
.menu__detail {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.menu__note {
  font-size: var(--text-small);
  color: var(--color-muted);
  white-space: nowrap;
}

/* Sur l'entrée choisie, le gris se lit mal : raccourci, détail et mention suivent son texte. */
.menu__item--active > :is(.menu__shortcut, .menu__detail, .menu__note) {
  color: inherit;
}

.menu__detail {
  max-width: 12rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Ce que l'on a choisi dans un sous-menu (« Type · Sécurité ») se lit comme un texte. */
.menu__item[aria-haspopup] > .menu__detail {
  font-family: inherit;
}

.menu__badge {
  flex: none;
  min-width: 2.25rem;
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.menu__badge--get {
  color: var(--color-success);
}

.menu__badge--post,
.menu__badge--put,
.menu__badge--patch {
  color: var(--color-link);
}

.menu__badge--delete {
  color: var(--color-danger);
}

.menu__swatch {
  flex: none;
  width: 0.625rem;
  height: 0.625rem;
  border-radius: var(--radius-sm);
}

/* L'espace avant la mention fait partie du nom accessible (« Recette protégé »). */
.menu__tag::before {
  content: " ";
}

.menu__tag {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
}

.menu__arrow {
  color: var(--color-muted);
}

.menu__separator {
  height: 1px;
  margin: 0.375rem 0.5rem;
  background: var(--color-border);
}
</style>
