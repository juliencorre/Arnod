<script setup lang="ts">
/**
 * Définition d'une étape qui n'est pas une requête (docs/plan-test-une-page.md, PT5 ; 4.3-a,
 * 4.3-g, 4.3-h, 4.6-a) : un formulaire par nature, écrit dans le brouillon du schéma. Condition,
 * boucle, attente, variable, script, étape reprise d'un script à réécrire (2.3-e), étape manuelle,
 * nature du catalogue, navigateur, test existant, template. Ce qui vaut pour toute étape (son nom,
 * son enchaînement) est autour : `StepPanel`, `StepLinks`.
 */
import { computed, useId, watch } from "vue";

import UiStepEditor from "@/components/flow/UiStepEditor.vue";
import NatureForm from "@/components/home/NatureForm.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { useGuard } from "@/composables/useGuard";
import { OPERATORS } from "@/lib/assertions";
import { stepName, stepRequest } from "@/lib/flow";
import { useFlowsStore } from "@/stores/flows";
import { useImportStore } from "@/stores/imports";
import { useStepsStore } from "@/stores/steps";
import { useTemplatesStore } from "@/stores/templates";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Flow, FlowCheck, FlowStep, Scalar, StepKind, TestView, TreeNode } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  view: TestView;
  flow: Flow;
  step: FlowStep;
  /** Une exécution de l'étape est montrée à côté : la définition n'a plus à l'annoncer. */
  played: boolean;
}>();

const flows = useFlowsStore();
const imports = useImportStore();
const steps = useStepsStore();
const templates = useTemplatesStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const uid = useId();

/** Marque d'une variable, écrite dans l'aide (une interpolation ne peut pas la contenir). */
const VARIABLE_MARK = "{{variables}}";

/** Change l'étape de cette nature dans le brouillon. */
function update<K extends StepKind>(
  kind: K,
  change: (step: Extract<FlowStep, { kind: K }>) => void,
): void {
  if (props.step.kind !== kind) return;
  const copy = JSON.parse(JSON.stringify(props.step)) as Extract<FlowStep, { kind: K }>;
  change(copy);
  flows.setStep(props.projectId, props.path, copy);
}

function valueOf(event: Event): string {
  return (event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;
}

// --- Condition et attente --------------------------------------------------------------------

/** Valeur saisie : un nombre, un booléen, sinon un texte. */
function scalarOf(text: string): Scalar {
  const trimmed = text.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed === "true" || trimmed === "false") return trimmed === "true";
  return text;
}

function valueText(check: FlowCheck): string {
  return check.value === undefined || check.value === null ? "" : String(check.value);
}

function setCheck(change: (check: FlowCheck) => void): void {
  if (props.step.kind === "condition")
    update("condition", (s) => {
      change(s.check);
    });
  else
    update("wait", (s) => {
      change(s.check);
    });
}

/** Requête qu'une attente renvoie à chaque essai. */
const resent = computed(() =>
  props.step.kind === "wait" ? stepRequest(props.step, props.view.steps) : null,
);

function openResent(): void {
  const request = resent.value;
  if (request) guard(() => workbench.openRequest(props.projectId, request.path));
}

// --- Boucle ----------------------------------------------------------------------------------

const REPEATS = [
  { id: "count", label: "N fois" },
  { id: "list", label: "Pour chaque élément d'une liste" },
] as const;
const repeat = computed<"count" | "list">({
  get: () => (props.step.kind === "loop" && props.step.list !== undefined ? "list" : "count"),
  set: (by) => {
    update("loop", (s) => {
      if (by === "list") {
        s.list ??= "";
        delete s.count;
      } else {
        delete s.list;
        s.count ??= 3;
      }
    });
  },
});

const index = computed(() => props.flow.steps.findIndex((s) => s.id === props.step.id));
/** Étapes après la boucle, pour « jusqu'à l'étape ». */
const after = computed(() =>
  props.flow.steps
    .map((s, at) => ({ id: s.id, label: `${String(at + 1)} · ${stepName(s, props.view.steps)}` }))
    .slice(index.value + 1),
);

// --- Script à réécrire (Groovy de SoapUI, 2.3-e) ---------------------------------------------

const rewritten = computed(
  () => props.view.info.find((i) => i.id === props.step.id)?.rewrite ?? null,
);
/** La proposition couvre tout le script. */
const proposed = computed(() => {
  const r = rewritten.value;
  return r !== null && r.total > 0 && r.covered === r.total && r.rows.length > 0;
});

/** « Accepter la proposition » ou « Réécrire en JavaScript » : le brouillon est d'abord enregistré. */
function rewrite(choice: "proposal" | "javascript"): void {
  guard(async () => {
    await flows.save(props.projectId, props.path);
    await imports.rewriteStep(props.projectId, { path: props.path, id: props.step.id }, choice);
  });
}

// --- Nature du catalogue (V6 : SQL, Batch…) --------------------------------------------------

const nature = computed(() => {
  const step = props.step;
  if (step.kind !== "nature") return null;
  return steps.viewOf(props.projectId)?.natures.find((n) => n.id === step.nature) ?? null;
});
watch(
  () => (props.step.kind === "nature" ? props.projectId : null),
  (project) => {
    if (project !== null && steps.viewOf(project) === null)
      void steps.loadFor(project).catch(() => undefined);
  },
  { immediate: true },
);
const natureValues = computed({
  get: () => (props.step.kind === "nature" ? props.step.values : {}),
  set: (values: Record<string, string>) => {
    update("nature", (s) => {
      s.values = values;
    });
  },
});

// --- Test existant, template -----------------------------------------------------------------

/** Tests du référentiel, sauf celui-ci. */
const tests = computed(() => {
  const found: string[] = [];
  const walk = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      if (node.kind !== "folder") continue;
      if (node.test && node.path !== props.path) found.push(node.path);
      walk(node.children);
    }
  };
  walk(workbench.trees[props.projectId]?.tests ?? []);
  return found;
});

const templateList = computed(() => templates.list(props.projectId));
const template = computed(() =>
  props.step.kind === "template" && props.step.template !== ""
    ? templates.view(props.projectId, props.step.template)
    : null,
);
watch(
  () => (props.step.kind === "template" ? props.step.template : ""),
  (path) => {
    if (path !== "" && !templates.view(props.projectId, path))
      void templates.read(props.projectId, path).catch(() => undefined);
  },
  { immediate: true },
);
</script>

<template>
  <div class="def">
    <!-- Condition (4.3-a) et attente : ce qui est comparé sur la dernière réponse. -->
    <template v-if="step.kind === 'condition' || step.kind === 'wait'">
      <section class="def__block">
        <h3 class="def__title">{{ step.kind === "wait" ? "Jusqu'à ce que" : "Si" }}</h3>
        <div class="def__check">
          <input
            class="def__target"
            aria-label="Cible : status, body.chemin, headers.Nom ou vars.nom"
            placeholder="status"
            spellcheck="false"
            :value="step.check.target"
            @input="
              setCheck((c) => {
                c.target = valueOf($event);
              })
            "
          />
          <select
            class="def__operator"
            aria-label="Opérateur"
            :value="step.check.operator"
            @change="
              setCheck((c) => {
                c.operator = valueOf($event) as FlowCheck['operator'];
              })
            "
          >
            <option v-for="o in OPERATORS" :key="o.id" :value="o.id">{{ o.label }}</option>
          </select>
          <input
            class="def__value"
            aria-label="Valeur"
            spellcheck="false"
            :value="valueText(step.check)"
            @input="
              setCheck((c) => {
                c.value = scalarOf(valueOf($event));
              })
            "
          />
        </div>
        <p class="def__help">
          {{
            step.kind === "wait"
              ? "Lu sur la réponse à chaque essai."
              : "Lue sur la dernière réponse."
          }}
          <code>vars.nom</code> lit une variable du test.
        </p>
      </section>
      <template v-if="step.kind === 'wait'">
        <section class="def__block">
          <div class="def__row">
            <label :for="`${uid}-interval`" class="def__label">Toutes les (s)</label>
            <input
              :id="`${uid}-interval`"
              class="def__number"
              type="number"
              min="0"
              max="60"
              step="0.5"
              :value="step.intervalMs / 1000"
              @input="
                update('wait', (s) => {
                  s.intervalMs = Math.round(Number(valueOf($event)) * 1000);
                })
              "
            />
          </div>
          <div class="def__row">
            <label :for="`${uid}-attempts`" class="def__label">Essais au plus</label>
            <input
              :id="`${uid}-attempts`"
              class="def__number"
              type="number"
              min="1"
              max="100"
              :value="step.attempts"
              @input="
                update('wait', (s) => {
                  s.attempts = Number(valueOf($event));
                })
              "
            />
          </div>
          <div v-if="resent" class="def__row">
            <span class="def__label">Renvoie</span>
            <span class="def__resent">
              <code class="def__url"
                ><b>{{ resent.method }}</b> {{ resent.url }}</code
              >
              <BaseButton variant="link" @click="openResent">Ouvrir la requête</BaseButton>
            </span>
          </div>
        </section>
      </template>
    </template>

    <!-- Boucle -->
    <section v-else-if="step.kind === 'loop'" class="def__block">
      <div class="def__row">
        <span class="def__label">Répéter</span>
        <SegmentedControl v-model="repeat" label="Répéter" :options="REPEATS" />
      </div>
      <div v-if="step.list === undefined" class="def__row">
        <label :for="`${uid}-count`" class="def__label">Nombre de tours</label>
        <input
          :id="`${uid}-count`"
          class="def__number"
          type="number"
          min="1"
          max="1000"
          :value="step.count ?? 1"
          @input="
            update('loop', (s) => {
              s.count = Number(valueOf($event));
            })
          "
        />
      </div>
      <div v-else class="def__row">
        <label :for="`${uid}-list`" class="def__label">Liste</label>
        <input
          :id="`${uid}-list`"
          class="def__mono"
          placeholder="body.items ou {{ids}}"
          spellcheck="false"
          :value="step.list"
          @input="
            update('loop', (s) => {
              s.list = valueOf($event);
            })
          "
        />
      </div>
      <div class="def__row">
        <label :for="`${uid}-item`" class="def__label">Élément rangé dans</label>
        <input
          :id="`${uid}-item`"
          class="def__mono"
          spellcheck="false"
          :value="step.item"
          @input="
            update('loop', (s) => {
              s.item = valueOf($event);
            })
          "
        />
      </div>
      <div class="def__row">
        <label :for="`${uid}-until`" class="def__label">Jusqu'à l'étape</label>
        <select
          :id="`${uid}-until`"
          :value="step.until ?? flow.steps[index + 1]?.id ?? ''"
          @change="
            update('loop', (s) => {
              s.until = valueOf($event);
            })
          "
        >
          <option v-for="t in after" :key="t.id" :value="t.id">{{ t.label }}</option>
        </select>
      </div>
    </section>

    <!-- Variable -->
    <section v-else-if="step.kind === 'variable'" class="def__block">
      <div class="def__row">
        <label :for="`${uid}-variable`" class="def__label">Variable</label>
        <input
          :id="`${uid}-variable`"
          class="def__mono"
          spellcheck="false"
          :value="step.variable"
          @input="
            update('variable', (s) => {
              s.variable = valueOf($event);
            })
          "
        />
      </div>
      <div class="def__row">
        <label :for="`${uid}-value`" class="def__label">Valeur</label>
        <input
          :id="`${uid}-value`"
          class="def__mono"
          data-variables
          placeholder="{{prix}} ou {{$randomUUID}}"
          spellcheck="false"
          :value="step.value"
          @input="
            update('variable', (s) => {
              s.value = valueOf($event);
            })
          "
        />
      </div>
    </section>

    <!-- Script repris de SoapUI, à réécrire (2.3-e) -->
    <template v-else-if="step.kind === 'script' && step.rewrite">
      <p class="def__warning">
        À réécrire : le test ne s'exécute pas tant que cette étape reste en
        {{ step.rewrite.language === "groovy" ? "Groovy" : step.rewrite.language }}.
      </p>
      <section class="def__block">
        <h3 class="def__title">Avant · Groovy</h3>
        <pre class="def__code def__code--shown">{{ step.rewrite.code }}</pre>
      </section>
      <section v-if="proposed && rewritten" class="def__block">
        <h3 class="def__title">Proposition d'Arnod · sans code</h3>
        <p v-for="(row, i) in rewritten.rows" :key="i" class="def__line">
          <b>{{ row.kind }}</b> {{ row.cells.join(" · ") }}
          <span v-if="row.note" class="def__help">{{ row.note }}</span>
        </p>
      </section>
      <p v-else class="def__help">
        Pas de proposition sans code : {{ rewritten?.covered ?? 0 }} instruction(s) sur
        {{ rewritten?.total ?? 0 }} ont un équivalent.
      </p>
      <div class="def__actions">
        <BaseButton v-if="proposed" @click="rewrite('proposal')"
          >Accepter la proposition</BaseButton
        >
        <BaseButton @click="rewrite('javascript')">Réécrire en JavaScript</BaseButton>
      </div>
    </template>

    <!-- Script (4.3-g) -->
    <template v-else-if="step.kind === 'script'">
      <section class="def__block">
        <label :for="`${uid}-code`" class="def__title">JavaScript</label>
        <textarea
          :id="`${uid}-code`"
          class="def__code"
          spellcheck="false"
          rows="8"
          :value="step.code"
          @input="
            update('script', (s) => {
              s.code = valueOf($event);
            })
          "
        />
      </section>
      <section class="def__block">
        <h3 class="def__title">À disposition</h3>
        <dl class="def__given">
          <dt><code>vars</code></dt>
          <dd>variables du test ; <code>vars.set("nom", valeur)</code> en donne une</dd>
          <dt><code>response</code></dt>
          <dd>réponse de l'étape précédente</dd>
          <dt><code>assert()</code></dt>
          <dd>fait échouer l'étape si la condition est fausse</dd>
        </dl>
        <p class="def__help">Isolé : ni disque ni réseau, 2 s au plus.</p>
      </section>
    </template>

    <!-- Étape manuelle (4.6-a) -->
    <template v-else-if="step.kind === 'manual'">
      <section class="def__block">
        <label :for="`${uid}-action`" class="def__title">Ce que la personne fait</label>
        <textarea
          :id="`${uid}-action`"
          class="def__text"
          data-variables
          rows="3"
          placeholder="Sur le téléphone de test, ouvrir le SMS reçu après le paiement."
          :value="step.action"
          @input="
            update('manual', (s) => {
              s.action = valueOf($event);
            })
          "
        />
      </section>
      <section class="def__block">
        <label :for="`${uid}-expected`" class="def__title">Résultat attendu</label>
        <textarea
          :id="`${uid}-expected`"
          class="def__text"
          data-variables
          rows="3"
          placeholder="Le SMS cite la commande {{orderId}}."
          :value="step.expected"
          @input="
            update('manual', (s) => {
              s.expected = valueOf($event);
            })
          "
        />
        <p class="def__help">
          À l'exécution, la personne répond Réussi, Échec ou Bloqué, avec un commentaire si besoin.
        </p>
      </section>
    </template>

    <!-- Nature du catalogue -->
    <template v-else-if="step.kind === 'nature'">
      <template v-if="nature">
        <section class="def__block">
          <label :for="`${uid}-subject`" class="def__title">{{ nature.subject.label }}</label>
          <textarea
            :id="`${uid}-subject`"
            class="def__code"
            data-variables
            spellcheck="false"
            rows="3"
            :placeholder="nature.subject.placeholder"
            :value="step.subject"
            @input="
              update('nature', (s) => {
                s.subject = valueOf($event);
              })
            "
          />
        </section>
        <NatureForm v-model="natureValues" :nature="nature" in-step />
        <p class="def__help">
          Les <code>{{ VARIABLE_MARK }}</code> du test et de l'environnement sont remplacées avant
          l'exécution.
        </p>
      </template>
      <p v-else class="def__help">
        La nature « {{ step.nature }} » n'est pas dans le catalogue de ce projet : ajoutez-la depuis
        le catalogue des étapes.
      </p>
    </template>

    <!-- Navigateur (4.3-h) -->
    <UiStepEditor
      v-else-if="step.kind === 'ui'"
      :step="step"
      :played="played"
      @change="(changed) => flows.setStep(projectId, path, changed)"
    />

    <!-- Test existant -->
    <section v-else-if="step.kind === 'test'" class="def__block">
      <div class="def__row">
        <label :for="`${uid}-test`" class="def__label">Test du référentiel</label>
        <select
          :id="`${uid}-test`"
          :value="step.test"
          @change="
            update('test', (s) => {
              s.test = valueOf($event);
            })
          "
        >
          <option value="" disabled>Choisir un test…</option>
          <option v-for="test in tests" :key="test" :value="test">{{ test }}</option>
        </select>
      </div>
      <p class="def__help">
        Joué tel quel, avec les variables du test ; ce qu'il extrait passe à la suite.
      </p>
    </section>

    <!-- Template -->
    <template v-else-if="step.kind === 'template'">
      <section class="def__block">
        <div class="def__row">
          <label :for="`${uid}-template`" class="def__label">Template</label>
          <select
            :id="`${uid}-template`"
            :value="step.template"
            @change="
              update('template', (s) => {
                s.template = valueOf($event);
                s.values = {};
              })
            "
          >
            <option value="" disabled>Choisir un template…</option>
            <option v-for="t in templateList" :key="t.path" :value="t.path">{{ t.name }}</option>
          </select>
        </div>
        <p v-if="templateList.length === 0" class="def__help">
          Aucun template dans ce projet : créez-en un depuis la vue d'un dossier.
        </p>
      </section>
      <section v-if="template && template.parameters.length > 0" class="def__block">
        <h3 class="def__title">Valeurs des paramètres</h3>
        <div v-for="(param, i) in template.parameters" :key="param.name" class="def__row">
          <label :for="`${uid}-param-${i}`" class="def__label"
            ><code>{{ param.name }}</code></label
          >
          <input
            :id="`${uid}-param-${i}`"
            class="def__mono"
            spellcheck="false"
            :placeholder="param.default === '' ? 'obligatoire' : param.default"
            :value="step.values[param.name] ?? ''"
            @input="
              update('template', (s) => {
                const value = valueOf($event);
                if (value === '') delete s.values[param.name];
                else s.values[param.name] = value;
              })
            "
          />
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.def {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
  container-type: inline-size;
}

.def__block {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.def__title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

/* La grille d'une ligne de réglage, celle de l'enchaînement (`StepLinks`). */
.def__row {
  display: grid;
  grid-template-columns: 10rem minmax(0, 1fr);
  gap: 0.25rem 0.5rem;
  align-items: center;
}

.def__label {
  color: var(--color-muted);
}

.def__check {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 0.8fr) minmax(0, 1fr);
  gap: 0.5rem;
}

.def__check > *,
.def__row > select,
.def__mono {
  width: 100%;
  min-width: 0;
}

.def__target,
.def__value,
.def__mono {
  font-family: var(--font-mono);
}

.def__number {
  width: 6rem;
}

.def__code {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
  font-family: var(--editor-font);
  font-size: var(--editor-font-size);
  line-height: 1.6;
}

.def__code--shown {
  max-height: 18rem;
  margin: 0;
  padding: 0.5rem 0.625rem;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--color-text);
  background-color: var(--color-bg);
}

.def__text {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
}

.def__given {
  display: grid;
  grid-template-columns: 6.25rem minmax(0, 1fr);
  gap: 0.25rem 0.5rem;
  margin: 0;
  font-size: var(--text-small);
}

.def__given dt {
  font-weight: 600;
}

.def__given dd {
  margin: 0;
  color: var(--color-muted);
}

.def__resent {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 0.75rem;
  min-width: 0;
}

.def__url {
  min-width: 0;
  overflow-wrap: anywhere;
}

.def__line {
  margin: 0;
}

.def__help {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.def__warning {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  color: var(--color-text);
  background: var(--color-accent-soft);
}

.def__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

@container (max-width: 24rem) {
  .def__row,
  .def__check {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
