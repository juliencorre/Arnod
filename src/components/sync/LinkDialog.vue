<script setup lang="ts">
/**
 * Relier le projet (`docs/plan-v2.md`, lot E, 7.1-a, SY1, SY2) : GitHub, GitLab (y compris
 * auto-hébergé) ou une autre adresse Git ; connexion par le navigateur (Q2) ou jeton personnel,
 * rangé au coffre (R9) ; choix ou création du dépôt, branche ; « Relier et envoyer ».
 */
import { computed, ref, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import type { ChoiceOption } from "@/components/ui/choice";
import ChoiceGroup from "@/components/ui/ChoiceGroup.vue";
import ChoiceList, { type ChoiceItem } from "@/components/ui/ChoiceList.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import { useGuard } from "@/composables/useGuard";
import { ipc } from "@/lib/ipc";
import { initial } from "@/lib/sync";
import { useCatalogStore } from "@/stores/catalog";
import { useSyncStore } from "@/stores/sync";
import type { SyncAccount, SyncDeviceCode, SyncForge, SyncRepository } from "@/types/ipc";

const sync = useSyncStore();
const catalog = useCatalogStore();
const guard = useGuard();

const FORGES: (ChoiceOption<SyncForge> & { host: string })[] = [
  { id: "github", label: "GitHub", hint: "github.com ou Enterprise", host: "github.com" },
  { id: "gitlab", label: "GitLab", hint: "gitlab.com ou auto-hébergé", host: "gitlab.com" },
  { id: "other", label: "Autre URL Git", hint: "Gitea, Azure…", host: "" },
];

const projectName = computed(
  () => catalog.projects.find((p) => p.id === sync.linking)?.name ?? "projet",
);
const forge = ref<SyncForge>("github");
const host = ref("github.com");
const account = ref<SyncAccount | null>(null);
const token = ref("");
const login = ref("");
const device = ref<SyncDeviceCode | null>(null);
const repositories = ref<SyncRepository[]>([]);
const query = ref("");
const url = ref("");
const branch = ref("main");
const error = ref<string | null>(null);

const browser = computed(
  () =>
    (forge.value === "github" && sync.loginOptions.githubBrowser) ||
    (forge.value === "gitlab" && sync.loginOptions.gitlabBrowser),
);
const shown = computed<ChoiceItem[]>(() => {
  const wanted = query.value.trim().toLowerCase();
  return repositories.value
    .filter((r) => wanted === "" || r.name.toLowerCase().includes(wanted))
    .map((r) => ({ id: r.url, label: r.name, note: r.empty ? "vide" : undefined }));
});
const list = useTemplateRef<InstanceType<typeof ChoiceList>>("list");
/** Dépôt choisi dans la liste, par son adresse. */
const repository = computed({
  get: () => (url.value === "" ? null : url.value),
  set: (chosen) => (url.value = chosen ?? ""),
});
const canLink = computed(() => url.value.trim() !== "" && !sync.busy);

// À chaque ouverture : le compte déjà relié au projet, s'il y en a un.
watch(
  () => sync.linking,
  (id) => {
    if (!id) return;
    const known = sync.views[id]?.account ?? null;
    forge.value = known?.forge ?? "github";
    host.value = known?.host ?? "github.com";
    account.value = known;
    token.value = "";
    login.value = "";
    device.value = null;
    repositories.value = [];
    query.value = "";
    url.value = "";
    branch.value = "main";
    error.value = null;
    if (known) void loadRepositories();
  },
);

function choose(next: SyncForge): void {
  forge.value = next;
  host.value = FORGES.find((f) => f.id === next)?.host ?? "";
  account.value = null;
  repositories.value = [];
  url.value = "";
  device.value = null;
}

/** ↑ ↓ choisissent dans la liste sans quitter le champ. */
function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") list.value?.onKeydown(event);
}

async function loadRepositories(): Promise<void> {
  if (!account.value || account.value.forge === "other") return;
  repositories.value = await ipc.syncRepositories(account.value, "");
}

async function connected(next: SyncAccount): Promise<void> {
  account.value = next;
  token.value = "";
  device.value = null;
  await loadRepositories();
}

async function withBrowser(): Promise<void> {
  device.value = await ipc.syncConnectStart(forge.value, host.value.trim());
  try {
    await connected(await ipc.syncConnectWait(forge.value, host.value.trim()));
  } finally {
    device.value = null;
  }
}

function cancelBrowser(): void {
  void ipc.syncConnectCancel(forge.value, host.value.trim());
  device.value = null;
}

async function withToken(): Promise<void> {
  const target = forge.value === "other" ? hostOf(url.value) : host.value.trim();
  await connected(
    await ipc.syncToken(forge.value, target, token.value, login.value.trim() || null),
  );
}

function hostOf(address: string): string {
  const match = /^[a-z]+:\/\/([^/@]+@)?([^/]+)/i.exec(address.trim());
  return match?.[2] ?? address.trim();
}

async function create(): Promise<void> {
  if (!account.value) return;
  const created = await ipc.syncCreateRepository(account.value, projectName.value);
  repositories.value = [created, ...repositories.value];
  url.value = created.url;
}

function close(): void {
  if (device.value) cancelBrowser();
  sync.linking = null;
}

async function link(): Promise<void> {
  const id = sync.linking;
  if (!id) return;
  error.value = null;
  try {
    await sync.link(id, url.value.trim(), branch.value.trim() || "main", account.value);
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}
</script>

<template>
  <BaseDialog
    :open="sync.linking !== null"
    :title="`Synchroniser ${projectName}`"
    description="On relie le projet à un dépôt GitHub ou GitLab pour travailler à plusieurs."
    wide
    closable
    @close="close"
  >
    <ChoiceGroup
      class="link__forges"
      :model-value="forge"
      label="Où partager le projet"
      hide-label
      cards
      :options="FORGES"
      @update:model-value="choose"
    />

    <div class="link__grid">
      <template v-if="forge !== 'other'">
        <label class="link__label" for="link-host">Serveur</label>
        <input id="link-host" v-model="host" class="link__input" type="text" />
      </template>

      <span class="field-label link__label">Compte</span>
      <div class="link__account">
        <p v-if="account" class="link__connected">
          <span class="link__avatar" aria-hidden="true">{{ initial(account.login) }}</span>
          <strong>{{ account.login }}</strong>
          <span class="link__ok">✓ connecté</span>
          <BaseButton variant="link" @click="account = null">Changer</BaseButton>
        </p>
        <template v-else>
          <div v-if="device" class="link__device" role="status">
            Saisissez le code <strong class="link__code">{{ device.userCode }}</strong> sur la page
            ouverte dans le navigateur…
            <BaseButton variant="link" @click="cancelBrowser">Annuler</BaseButton>
          </div>
          <BaseButton v-else-if="browser" @click="guard(withBrowser)"
            >Se connecter par le navigateur</BaseButton
          >
          <div class="link__token">
            <input
              v-if="forge === 'other'"
              v-model="login"
              class="link__input link__login"
              type="text"
              aria-label="Nom d'utilisateur"
              placeholder="Nom d'utilisateur (facultatif)"
            />
            <input
              v-model="token"
              class="link__input"
              type="password"
              autocomplete="off"
              :aria-label="browser ? 'Ou un jeton personnel' : 'Jeton personnel'"
              :placeholder="browser ? 'Ou un jeton personnel' : 'Jeton personnel'"
            />
            <BaseButton :disabled="token.trim() === ''" @click="guard(withToken)"
              >Vérifier le jeton</BaseButton
            >
          </div>
        </template>
        <p class="link__note">
          Connexion par le navigateur : Arnod ne voit jamais votre mot de passe. Le jeton est rangé
          dans le coffre du système, jamais dans le projet.
        </p>
      </div>

      <span class="field-label link__label">Dépôt</span>
      <div class="link__repo">
        <template v-if="account && forge !== 'other'">
          <SearchInput
            v-model="query"
            label="Rechercher un dépôt"
            placeholder="Rechercher…"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            :aria-controls="list?.listId"
            :aria-activedescendant="list?.activeId"
            @keydown="onSearchKeydown"
          />
          <ChoiceList
            v-if="shown.length > 0"
            ref="list"
            v-model="repository"
            :items="shown"
            label="Dépôts du compte"
          />
          <BaseButton variant="link" @click="guard(create)"
            >+ Créer un dépôt « {{ projectName }} »</BaseButton
          >
        </template>
        <input
          v-else
          v-model="url"
          class="link__input"
          type="text"
          aria-label="Adresse du dépôt"
          placeholder="https://git.exemple.fr/equipe/boutique-tests.git"
        />
      </div>

      <label class="link__label" for="link-branch">Branche</label>
      <input id="link-branch" v-model="branch" class="link__input link__branch" type="text" />
    </div>
    <p v-if="error" class="link__error" role="alert">{{ error }}</p>

    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton variant="primary" :disabled="!canLink" @click="guard(link)"
        >Relier et envoyer</BaseButton
      >
    </template>
  </BaseDialog>
</template>

<style scoped>
.link__forges {
  margin-bottom: 1rem;
}

.link__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.link__grid {
  display: grid;
  grid-template-columns: 6rem 1fr;
  gap: 0.75rem;
  align-items: start;
}

.link__label {
  padding-top: 0.4375rem;
}

.link__input {
  width: 100%;
}

.link__branch {
  width: 12rem;
}

.link__account,
.link__repo {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: flex-start;
}

/* Le jeton et sa vérification sur une ligne ; le nom d'utilisateur, au-dessus, a la sienne. */
.link__token {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  width: 100%;
}

.link__token .link__input {
  flex: 1;
  min-width: 12rem;
}

.link__token .link__login {
  flex-basis: 100%;
}

.link__connected {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin: 0;
}

.link__avatar {
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  background: var(--color-accent-soft);
}

.link__ok {
  color: var(--color-success);
}

.link__code {
  font-family: var(--editor-font);
}

.link__error {
  margin: 0.75rem 0 0;
  color: var(--color-danger);
}
</style>
