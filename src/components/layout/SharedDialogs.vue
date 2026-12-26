<script setup lang="ts">
/** Fenêtres partagées (store `dialogs`), rendues une fois par fenêtre qui en a besoin. */
import AddToWorkspacesDialog from "@/components/projects/AddToWorkspacesDialog.vue";
import NewProjectDialog from "@/components/projects/NewProjectDialog.vue";
import ConfirmProtectedDialog from "@/components/workbench/ConfirmProtectedDialog.vue";
import AddProjectsDialog from "@/components/workspaces/AddProjectsDialog.vue";
// Lot C - Import Bruno.
import ImportDialog from "@/components/import/ImportDialog.vue";
// Lot H - Réseau et authentification.
import PreferencesDialog from "@/components/preferences/PreferencesDialog.vue";
import ProjectSettingsDialog from "@/components/projects/ProjectSettingsDialog.vue";
// Lot J - Copier et déplacer.
import CopyMoveDialog from "@/components/workbench/CopyMoveDialog.vue";
// « Ajouter à un test ▸ » : nouveau test, recherche d'un test (3.2-c).
import AddToTestDialog from "@/components/workbench/AddToTestDialog.vue";
// V5 lot D : « Nouveau mock » (3.5-a).
import NewMockDialog from "@/components/mocks/NewMockDialog.vue";
import AgentGenerateDialog from "@/components/agent/AgentGenerateDialog.vue";
// V7 lot A : « Nouvelle version » d'un produit (6.1-c).
import NewVersionDialog from "@/components/recette/NewVersionDialog.vue";
// V7 lot B : déplacer, terminer, supprimer une exigence ou un dossier (6.2-a bis à b quater).
import RequirementDialogs from "@/components/recette/RequirementDialogs.vue";
// V7 lot C1 : nouvelle validation, nouvelle campagne, suppressions (6.3-0, 6.3-b).
import AnomalyDialogs from "@/components/anomalies/AnomalyDialogs.vue";
import CampaignDialogs from "@/components/campaigns/CampaignDialogs.vue";
import NewCampaignDialog from "@/components/campaigns/NewCampaignDialog.vue";
import DecisionDialog from "@/components/campaigns/DecisionDialog.vue";
import ManualDialog from "@/components/manual/ManualDialog.vue";
import RequirementLinkDialogs from "@/components/recette/RequirementLinkDialogs.vue";
import FolderTransferDialog from "@/components/workbench/FolderTransferDialog.vue";
// Sélection multiple (4.1-a quater).
import SelectionBar from "@/components/workbench/SelectionBar.vue";
</script>

<template>
  <NewProjectDialog />
  <AddToWorkspacesDialog />
  <AddProjectsDialog />
  <ConfirmProtectedDialog />
  <ImportDialog />
  <PreferencesDialog />
  <ProjectSettingsDialog />
  <CopyMoveDialog />
  <AddToTestDialog />
  <NewMockDialog />
  <AgentGenerateDialog />
  <NewVersionDialog />
  <RequirementDialogs />
  <CampaignDialogs />
  <NewCampaignDialog />
  <DecisionDialog />
  <AnomalyDialogs />
  <ManualDialog />
  <RequirementLinkDialogs />
  <FolderTransferDialog />
  <SelectionBar />
</template>
