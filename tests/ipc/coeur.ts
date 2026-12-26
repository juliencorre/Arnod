// Généré par `ARNOD_IPC_ECRIRE=1 cargo test --lib ts_mirror` (src-tauri/src/ts_mirror.rs) :
// forme TypeScript des types sérialisés du cœur. Ne pas modifier à la main.

import type * as Ipc from "@/types/ipc";

export type ActiveRequest = { projectId: string, path: string, };

export type Activity = { productId: string, product: string, version: string, versionNumber: string, text: string, at: string, failed: boolean, };

export type AddedHeader = { name: string, value: string, origin: AddedOrigin, source: string | null, };

export type AddedOrigin = "auth" | "body" | "client";

export type AgentCreated = { tests: Array<string>, folder: string, token: string, };

export type AgentEffort = "low" | "medium" | "high" | "max";

export type AgentKeyPlace = "vault" | "session" | "missing";

export type AgentModel = { id: string, label: string, };

export type AgentPrefs = { model: string, effort: AgentEffort, };

export type AgentView = { prefs: AgentPrefs, models: Array<AgentModel>, modelLabel: string, key: AgentKeyPlace, keyHint: string, };

export type Analysis = { path: string, category: AnalysisCategory, confidence: AnalysisConfidence, title: string, explanation: string, expected: string, obtained: string, history: string, suggestions: Array<AnalysisSuggestion>, sent: string, model: string, };

export type AnalysisCategory = "product" | "test" | "environment";

export type AnalysisConfidence = "high" | "medium" | "low";

export type AnalysisSuggestion = { kind: AnalysisSuggestionKind, label: string, assertion: ProposedAssertion | null, };

export type AnalysisSuggestionKind = "anomaly" | "fixAssertion" | "rerun";

export type AnomaliesView = { products: Array<AnomalyProduct>, anomalies: Array<AnomalySummary>, environments: Array<string>, problems: Array<string>, };

export type Anomaly = { id: string, title: string, status: AnomalyStatus, severity: AnomalySeverity, assignee: string, product: string, version: string, environment: string, origin: AnomalyOrigin, expected: Array<string>, obtained: Array<string>, attachments: Array<string>, history: Array<AnomalyEvent>, replay: AnomalyReplay | null, resolution: AnomalyResolution | null, ticket?: AnomalyTicket, };

export type AnomalyCause = "code" | "specification" | "data" | "environment" | "other";

export type AnomalyDraft = { title: string, severity: AnomalySeverity, assignee: string, product: string, version: string, environment: string, origin: AnomalyOrigin, expected: Array<string>, obtained: Array<string>, };

export type AnomalyEnvCount = { name: string, open: number, };

export type AnomalyEvent = { at: string, by: string, kind: AnomalyEventKind, status?: AnomalyStatus, passed?: boolean, text: string, };

export type AnomalyEventKind = "created" | "status" | "comment" | "occurrence" | "replay";

export type AnomalyOrigin = { request: string, test: string | null, name: string, executedAt: string, endpoint: string | null, contract: string | null, requirement: string | null, };

export type AnomalyProduct = { id: string, name: string, versions: Array<AnomalyVersionCount>, };

export type AnomalyProposal = { draft: AnomalyDraft, versions: Array<AnomalyVersionChoice>, newPlace: NewAnomalyPlace | null, attachments: Array<string>, existing: OpenAnomaly | null, };

export type AnomalyReplay = { at: string, passed: boolean, checks: Array<string>, };

export type AnomalyResolution = { kind: AnomalyResolutionKind, fixedIn: string, cause: AnomalyCause, info: string, };

export type AnomalyResolutionKind = "fixed" | "workaround";

export type AnomalySeverity = "blocking" | "major" | "minor";

export type AnomalyStatus = "created" | "acknowledged" | "inProgress" | "toVerify" | "closed" | "rejected";

export type AnomalyStatusChange = { status: AnomalyStatus, comment: string, };

export type AnomalySummary = { id: string, title: string, test: string, executedAt: string, createdAt: string, severity: AnomalySeverity, status: AnomalyStatus, product: string, version: string, environment: string, request: string, testPath: string | null, };

export type AnomalyTicket = { key: string, url: string, status: string, seen: number, comments: Array<string>, syncedAt: string, };

export type AnomalyVersionChoice = { product: string, version: string, label: string, };

export type AnomalyVersionCount = { id: string, number: string, open: number, closed: number, environments: Array<AnomalyEnvCount>, };

export type AnomalyView = { anomaly: Anomaly, productName: string, versionNumber: string, requirementTitle: string | null, canClose: boolean, };

export type ApiKeyLocation = "header" | "query";

export type Appearance = { theme: InterfaceTheme, zoom: number, editorFont: string | null, editorFontSize: number, };

export type Applied = { version: string, tests: Array<AppliedTest>, };

export type AppliedTest = { name: string, versions: Array<TestVersion>, retained: string | null, retainedVersion: string | null, reason: string, };

export type Assertion = { id: string, target: string, operator: AssertionOperator, value?: Scalar | null, origin: AssertionOrigin, enabled: boolean, };

export type AssertionOperator = "equals" | "notEquals" | "exists" | "contains" | "notContains" | "lessThan" | "lessOrEqual" | "greaterThan" | "greaterOrEqual" | "in" | "notIn" | "between" | "startsWith" | "endsWith" | "length" | "matches" | "notMatches" | "isNull" | "isUndefined" | "isEmpty" | "isNotEmpty" | "isTruthy" | "isFalsy" | "isJson" | "isNumber" | "isText" | "isBoolean" | "isArray";

export type AssertionOrigin = "proposed" | "manual" | "default";

export type AssertionResult = { id: string, target: string, passed: boolean, message: string | null, actual: string | null, ignored: boolean, };

export type Auth = { type: AuthKind, username: string, password: string, token: string, name: string, value: string, location: ApiKeyLocation, other: string, oauth2: OAuth2, domain: string, };

export type AuthKind = "none" | "basic" | "bearer" | "apiKey" | "inherit" | "other" | "oauth2" | "ntlm" | "wsse";

export type AuthOverride = { label: string, path: string, type: AuthKind, other: string, count: number, };

export type AuthUsage = { inheriting: number, overrides: Array<AuthOverride>, };

export type AuthorityView = { addedAt: number, subject: string, issuer: string, notBefore: string, notAfter: string, fingerprint: string, names: Array<string>, authority: boolean, selfSigned: boolean, pem: string, };

export type Axis = "row" | "column";

export type BaseUrlSet = { environment: string, value: string, };

export type BatchAction = { "kind": "move", target: string, } | { "kind": "duplicate" } | { "kind": "delete", permanent: boolean, };

export type BatchDone = { items: Array<[string, string | null]>, };

export type BatchResult = { items: Array<[string, string | null]>, undoToken: string, };

export type Body = { kind: BodyKind, variants: Array<BodyVariant>, selected: number, other: string, };

export type BodyFile = { path: string, name: string, size?: number, sizeLabel: string, outside: boolean, contentType: string, };

export type BodyKind = "none" | "json" | "text" | "xml" | "form" | "multipart" | "file" | "other";

export type BodyToken = { text: string, kind: TokenKind, path?: string, };

export type BodyVariant = { title: string, content: string, form: Array<Pair>, parts: Array<FormPart>, file: string, contentType: string, };

export type CampaignChoice = { id: string, name: string, tests: number, };

export type CampaignDraft = { product: string | null, version: string | null, name: string | null, source: NewCampaignSource, launch: string | null, };

export type CampaignEdit = { name?: string, tests?: Array<string>, tags?: Array<string>, excluded?: EnvExclusions, closed?: boolean, conclusion?: EnvConclusion, drop?: string, };

export type CampaignField = "product" | "version" | "name" | "tests";

export type CampaignProblem = { field: CampaignField, message: string, };

export type CampaignProposal = { product: string, version: string, newProduct: boolean, newVersion: boolean, name: string, tests: number, all: number, campaigns: Array<CampaignChoice>, problems: Array<CampaignProblem>, };

export type CampaignRefusal = { version: string, id: string, reason: SelectionRefusal, };

export type CampaignReport = { version: string, campaignId: string, campaign: string, productName: string, versionNumber: string, environment: string, contracts: Array<string>, tests: number, passed: number, remaining: Array<ReportFailure>, fixed: Array<ReportFix>, executions: number, from: string | null, to: string | null, verdict: Verdict, conclusion: string, results: Array<EnvResult>, generated: string, };

export type CampaignSource = { "kind": "all" } | { "kind": "hand" } | { "kind": "plan", id: string, name: string, } | { "kind": "tags", tags: Array<string>, };

export type CampaignSummary = { id: string, name: string, tests: number, excluded: Array<EnvCount>, source: CampaignSource, closed: boolean, launched: boolean, results: Array<EnvResult>, };

export type CampaignTest = { path: string, name: string, version: string | null, excluded: Array<string>, };

export type CampaignView = { version: string, id: string, name: string, productName: string, versionNumber: string, closed: boolean, source: CampaignSource, tags: Array<string>, tests: Array<CampaignTest>, missing: Array<string>, contracts: Array<string>, environments: Array<string>, results: Array<EnvResult>, environment: string, executions: Array<ExecutionSummary>, rows: Array<EvolutionRow>, };

export type CampaignsChange = { view: ValidationsView, id: string | null, version: string | null, undo: string | null, };

export type CaseOutcome = { number: number, values: Array<[string, string]>, outcome: SendOutcome | null, error: string | null, };

export type CasePreview = { method: string, url: string, values: Array<[string, string]>, };

export type CaseResult = { number: number, values: Array<[string, string]>, status: RunItemStatus, httpStatus: number | null, durationMs: number | null, assertions: Array<AssertionResult>, error: string | null, };

export type CasesOutcome = { cases: Array<CaseOutcome>, passed: boolean, };

export type CatalogFile = { version: number, projects: Array<Project>, workspaces: Array<Workspace>, lastWorkspaceId: string | null, inboxProjectId?: string, };

export type CatalogFileV1 = { projects: Array<Project>, workspaces: Array<Workspace>, defaultWorkspaceId: string, lastWorkspaceId: string, };

export type CatalogLoad = { snapshot: CatalogSnapshot, warning: CommandError | null, };

export type CatalogSnapshot = { projects: Array<ProjectView>, workspaces: Array<WorkspaceView>, lastWorkspaceId: string | null, inboxProjectId: string | null, };

export type CategoryCount = { category: FailureCategory, count: number, };

export type CertificateFailure = { problem: CertificateProblem, server: CertificateInfo, authority: CertificateInfo | null, };

export type CertificateInfo = { subject: string, issuer: string, notBefore: string, notAfter: string, fingerprint: string, names: Array<string>, authority: boolean, selfSigned: boolean, pem: string, };

export type CertificateProblem = "unknownIssuer" | "expired" | "notYetValid" | "wrongName" | "revoked" | "other";

export type ClearSecret = { field: string, label: string, suggested: string, };

export type ClearedResult = { result: RequestResult, undoToken: string | null, };

export type CliShell = "powerShell" | "sh";

export type ClientCert = { domains: Array<string>, installed?: ClientCertInfo, vault: string, };

export type ClientCertInfo = { fileName: string, subject: string, issuer: string, notAfter: string, fingerprint: string, };

export type CommandError = { kind: CommandErrorKind, message: string, failure?: NetworkFailure, };

export type CommandErrorKind = "invalidName" | "nameTaken" | "folderNotEmpty" | "alreadyRegistered" | "notAProject" | "notFound" | "undoExpired" | "io" | "corruptState" | "newerVersion" | "unknownVariable" | "invalidRequest" | "network" | "timeout" | "cancelled" | "secretStore" | "protectedEnvironment" | "changedOnDisk" | "conflict";

export type ConflictItem = { key: string, label: string, disk: string | null, draft: string | null, identical: boolean, suggested: ConflictSide | null, };

export type ConflictSide = "disk" | "draft";

export type ContentRef = { "kind": "home", projectId: string, } | { "kind": "request", projectId: string, path: string, } | { "kind": "run", projectId: string, } | { "kind": "contract", projectId: string, path: string, } | { "kind": "result" } | { "kind": "importReport", projectId: string, } | { "kind": "test", projectId: string, path: string, } | { "kind": "folder", projectId: string, path: string, } | { "kind": "environments", projectId: string, } | { "kind": "mock", projectId: string, name: string, } | { "kind": "product", projectId: string, product: string, version: string | null, } | { "kind": "requirements", projectId: string, folder: string, } | { "kind": "requirement", projectId: string, id: string | null, folder: string, } | { "kind": "validation", projectId: string, version: string, } | { "kind": "campaign", projectId: string, version: string, id: string, } | { "kind": "testPlan", projectId: string, id: string | null, } | { "kind": "anomalies", projectId: string, version: string | null, environment: string | null, } | { "kind": "anomaly", projectId: string, id: string, } | { "kind": "pv", projectId: string, version: string, number: number, } | { "kind": "dashboard", projectId: string, } | { "kind": "review", projectId: string, } | { "kind": "agent", projectId: string, generation: string, title: string, } | { "kind": "security", projectId: string, contract: string, } | { "kind": "load", projectId: string, test: string, };

export type ContentTab = { id: string, content: ContentRef, preview: boolean, step?: ShownStep, };

export type ContextContract = { name: string, version: string, };

export type ContractComparison = { previous: string, current: string, endpoints: Array<EndpointChange>, };

export type ContractLink = { file: string, operation: string, };

export type ContractPin = { file: string, version: string, };

export type ContractSource = { "kind": "text", text: string, } | { "kind": "file", name: string, text: string, } | { "kind": "url", url: string, } | { "kind": "template", name: string, };

export type ContractSummary = { deduced: boolean, wsdl: boolean, path: string, name: string, version: string, operationCount: number, error: string | null, resources: Array<ResourceView>, unplaced: Array<LinkedView>, };

export type ContractView = { deduced: boolean, path: string, name: string, version: string, kind: SpecKind | null, specVersion: string, description: string | null, servers: Array<string>, source: string, error: string | null, operations: Array<OperationView>, orphans: Array<OrphanView>, };

export type ConversionExample = { before: string, after: string, };

export type CookieDomain = { domain: string, sending: boolean, cookies: Array<CookieView>, };

export type CookieJarView = { environment: string, host: string | null, domains: Array<CookieDomain>, };

export type CookieView = { name: string, value: string, path: string, expiresAt: number | null, httpOnly: boolean, secure: boolean, receivedFrom: string, };

export type CoverCandidate = { id: string, title: string, since: string, criteria: Array<Criterion>, };

export type CoverLink = { id: string, title: string | null, criteria: Array<string>, ended: boolean, };

export type Coverage = { product: string, productName: string, version: string, versionNumber: string, inForce: number, covered: number, failed: number, uncovered: number, criticalUncovered: number, byType: Array<KindCoverage>, priorities: Array<CoverageRow>, rows: Array<CoverageRow>, excluded: Array<string>, environments: Array<string>, validated: number, };

export type CoverageCell = "passed" | "failed" | "notRun" | "noTest";

export type CoverageRow = { id: string, title: string, type: RequirementKind, criticality: Criticality, status: RequirementStatus, tests: number, failed: boolean, failedTest: string | null, anomalies: Array<string>, cells: Array<CoverageCell>, validated: boolean, };

export type CreatedTest = { folder: string, step: string, };

export type CredentialsPlacement = "basicAuthHeader" | "body";

export type CriteriaSettings = { model: ExitCriteriaModel, environments: Array<string>, };

export type Criterion = { id: string, text: string, };

export type CriterionCoverage = { id: string, text: string, tests: number, };

export type CriterionDraft = { id: string | null, text: string, };

export type Criticality = "critical" | "high" | "medium" | "low";

export type CurlCopy = { command: string, environment: string, };

export type CurlIgnored = { option: string, reason: string, };

export type CurlImport = { secrets: Array<CurlSecret>, ignored: Array<CurlIgnored>, };

export type CurlSecret = { name: string, value: string, header: string, };

export type DashboardAnomaly = { id: string, severity: AnomalySeverity, status: AnomalyStatus, title: string, };

export type DashboardContext = { contracts: Array<ContextContract>, tool: string, by: string, };

export type DashboardExecution = { campaign: string, campaignId: string, number: number, started: string, finished: string, passed: number, failed: number, broken: number, skipped: number, total: number, by: string, };

export type DashboardFormat = "html" | "pdf";

export type DashboardTarget = { "level": "products" } | { "level": "product", product: string, } | { "level": "version", version: string, environment: string | null, failures: boolean, };

export type DashboardVersionState = "planned" | "inProgress" | "validated" | "delivered";

export type DashboardView = { products: Array<ProductCard>, activity: Array<Activity>, problems: Array<string>, };

export type DataLink = { file: string, editable: boolean, };

export type DataReceived = { set: DataSet, undoToken: string, };

export type DataSet = { link: DataLink, error: string | null, columns: Array<string>, rows: Array<Array<string>>, };

export type DataTable = { columns: Array<string>, rows: Array<Array<string>>, };

export type DecisionDraft = { decision: DecisionKind, reserves: Array<Reserve>, comment: string, };

export type DecisionKind = "validated" | "withReserves" | "refused";

export type DecisionRecord = { number: number, decision: DecisionKind, reserves: Array<Reserve>, comment: string, environment: string, execution: ExitExecution | null, criteria: Array<ExitCriterionResult>, author: string, date: string, reference: string, file: string, project: string, productName: string, versionNumber: string, label: string, contracts: Array<string>, signed: SignedPv | null, };

export type Definition = { format: number, id: string, version: string, name: string, title: string, noun: string, description: string, family: StepFamily, publisher: string, engine: StepEngine, action: string, subject: StepSubject, detect: Array<StepRule>, form: Array<StepField>, network?: Array<StepNetworkAccess>, files?: Array<string>, };

export type DetailRow = { label: string, value: string, };

export type Detection = { nature: string, subject: string, values: { [key in string]: string }, curl?: CurlImport, };

export type DiffLine = { part: DiffPart, added: boolean, text: string, };

export type DiffPart = "status" | "header" | "body" | "assertion";

export type DrawnValue = { name: string, value: string, source: string | null, };

export type DropRefusal = { name: string, message: string, openFolder: boolean, };

export type DropRefusals = { requirements: Array<RequirementRefusal>, campaigns: Array<CampaignRefusal>, plans: Array<PlanRefusal>, };

export type Dropped = { contracts: Array<string>, source: ImportSource | null, refusals: Array<DropRefusal>, };

export type DroppedFile = { path: string, text: string | null, };

export type DynamicValue = { name: string, description: string, example: string, };

export type EndpointChange = { key: string, method: string, path: string, summary: string | null, kind: EndpointChangeKind, breaking: boolean, details: Array<string>, };

export type EndpointChangeKind = "added" | "removed" | "modified";

export type EndpointSpec = { delay: number, rules: Array<MockRule>, };

export type EnvConclusion = { environment: string, text: string, };

export type EnvCount = { environment: string, count: number, };

export type EnvExclusions = { environment: string, tests: Array<string>, };

export type EnvOutcome = "passed" | "failed" | "notRun";

export type EnvResult = { environment: string, passed: number, total: number, last: number | null, };

export type EnvState = { environment: string, outcome: EnvOutcome, };

export type EnvVariable = { name: string, value: string, };

export type EnvironmentChoice = { from: string, to: string, };

export type EnvironmentDeleted = { view: EnvironmentsView, undoToken: string, };

export type EnvironmentDoc = { name: string, color: string, protected: boolean, variables: Array<EnvVariable>, locals: Array<string>, };

export type EnvironmentUsage = { environment: string, number: number, folder: string, contract: string | null, startedAt: number, };

export type EnvironmentView = { localVars: Array<LocalVarView>, name: string, color: string, protected: boolean, variables: Array<EnvVariable>, locals: Array<string>, };

export type EnvironmentsView = { environments: Array<EnvironmentView>, active: string, };

export type Evolution = { "kind": "stable" } | { "kind": "alwaysFailed" } | { "kind": "fixed", since: number, } | { "kind": "regressed", since: number, } | { "kind": "failing", since: number, } | { "kind": "notRun" };

export type EvolutionRow = { path: string, name: string, version: string | null, results: Array<TestOutcome | null>, evolution: Evolution, covers: Array<string>, history: Array<HistoryPoint>, failure: FailureRow | null, };

export type Example = { name: string, description: string, status: number | null, statusText: string, headers: Array<ResponseHeader>, bodyKind: ExampleBodyKind, body: string, };

export type ExampleBodyKind = "none" | "json" | "text" | "xml" | "html" | "binary";

export type ExampleInput = { status: number, statusText: string, headers: Array<[string, string]>, body: string, };

export type ExampleRef = { index: number, status: number | null, name: string, };

export type ExecutionSummary = { number: number, started: string, finished: string, passed: number, total: number, cancelled: boolean, };

export type ExitCriteriaModel = { criteria: Array<ExitCriterion>, environment: string | null, };

export type ExitCriterion = { kind: ExitCriterionKind, threshold: number, };

export type ExitCriterionKind = "passRate" | "blocking" | "major" | "minor" | "criticalUncovered" | "executed";

export type ExitCriterionResult = { kind: ExitCriterionKind, threshold: number, adjusted: boolean, met: boolean, value: number | null, detail: string, anomalies: Array<string>, };

export type ExitExecution = { campaign: string, number: number, started: string, passed: number, played: number, planned: number, };

export type ExitView = { version: string, environment: string | null, environments: Array<string>, execution: ExitExecution | null, results: Array<ExitCriterionResult>, adjusted: boolean, model: Array<ExitCriterion>, allowed: Array<DecisionKind>, proposed: Array<Reserve>, decisions: Array<DecisionRecord>, reserves: Array<ReserveView>, problems: Array<string>, };

export type ExtractedValue = { name: string, source: string, value: string | null, message: string | null, };

export type Extraction = { name: string, source: string, enabled: boolean, scope: ExtractionScope, };

export type ExtractionScope = "runtime" | "environment" | "request" | "folder" | "collection";

export type FailureCategory = "product" | "test" | "environment";

export type FailureCause = "certificate" | "proxy" | "proxyAuth" | "dns" | "unreachable" | "timeout" | "tls" | "other";

export type FailureRow = { path: string, name: string, number: number, category: FailureCategory, recategorized: boolean, cause: string, stepNumber: number | null, step: string | null, request: string | null, anomaly: string | null, anomalyStatus: AnomalyStatus | null, covers: Array<string>, endpoint: string | null, history: Array<HistoryPoint>, evolution: Evolution, flaky: boolean, };

export type FileConflict = { item: SharedItem, author: string, at: number, elements: Array<SyncConflictElement>, merged: Array<SyncMergedElement>, ours: string | null, theirs: string | null, };

export type FileProblem = { path: string, message: string, };

export type Filed = { moved: Array<[string, string]>, left: Array<string>, contract: string, contractName: string, };

export type FiledTrials = { undoToken: string, moved: Array<[string, string]>, left: Array<string>, contract: string, contractName: string, };

export type FilesChange = { projectId: string, added: Array<string>, modified: Array<string>, removed: Array<string>, renamed: Array<RenamedFile>, tree: boolean, environments: boolean, contracts: boolean, recette: boolean, };

export type FilterMatch = { path: string, value: string, assertion: Assertion | null, };

export type FilterResult = { matches: Array<FilterMatch>, total: number, error: string | null, };

export type Flaky = { path: string, name: string, outcomes: Array<TestOutcome | null>, recurrent: boolean, text: string, };

export type Flow = { onFailure: OnFailure, steps: Array<FlowStep>, };

export type FlowCheck = { target: string, operator: AssertionOperator, value?: Scalar | null, };

export type FlowRewrite = { language: string, code: string, targets: { [key in string]: string }, };

export type FlowStep = { id: string, name: string, next?: string, onFailure?: OnFailure, rewrite?: FlowRewrite, } & ({ "kind": "request", file: string, } | { "kind": "condition", check: FlowCheck, otherwise?: string, } | { "kind": "loop", count?: number, list?: string, item: string, until?: string, } | { "kind": "wait", file?: string, check: FlowCheck, intervalMs: number, attempts: number, } | { "kind": "variable", variable: string, value: string, } | { "kind": "script", code: string, } | { "kind": "test", test: string, } | { "kind": "template", template: string, values: { [key in string]: string }, } | { "kind": "nature", nature: string, subject: string, values: { [key in string]: string }, } | { "kind": "ui", headless: boolean, actions: Array<UiAction>, } | { "kind": "manual", action: string, expected: string, });

export type FlowStepInfo = { id: string, inputs: Array<StepInput>, extracts: Array<string>, available: Array<StepInput>, rewrite?: RewriteProposal, };

export type FolderHooks = { beforeAll: Array<FlowStep>, beforeEach: Array<FlowStep>, afterEach: Array<FlowStep>, afterAll: Array<FlowStep>, };

export type FolderProperty = { name: string, value: string, origin: PropertyOrigin, };

export type FolderQuality = { path: string, tests: Array<TestQuality>, average?: number, grade?: string, distribution: Array<number>, };

export type FolderTarget = { path: string, current: boolean, };

export type FolderTransferDone = { projectId: string, path: string, name: string, notes: Array<TransferChange>, undoToken: string, };

export type FolderTransferKind = "folder" | "toTemplate" | "fromTemplate";

export type FormPart = { name: string, value: string, file: boolean, contentType: string, enabled: boolean, description: string, };

export type GenerateReport = { folder: string, created: Array<string>, skipped: Array<SkippedOperation>, baseUrl: BaseUrlSet | null, };

export type Generation = { id: string, project: string, source: GenerationSource, folder: string, proposals: Array<Proposal>, groups: Array<ProposalGroup>, model: string, };

export type GenerationSource = { "kind": "contract", path: string, title: string, } | { "kind": "requirement", id: string, title: string, };

export type GhAsset = { name: string, browser_download_url: string, };

export type GhRelease = { tag_name: string, name: string | null, body: string | null, html_url: string, draft: boolean, prerelease: boolean, published_at: string | null, assets: Array<GhAsset>, };

export type GraphqlBody = { query: string, variables: string, };

export type GraphqlField = { name: string, typeLabel: string, typeName: string, description: string, args: Array<GraphqlField>, };

export type GraphqlSchema = { url: string, queryType: string | null, mutationType: string | null, subscriptionType: string | null, types: Array<GraphqlType>, readAt: number, };

export type GraphqlSuggestion = { insert: string, detail: string, kind: SuggestionKind, description: string, };

export type GraphqlType = { name: string, kind: string, fields: Array<GraphqlField>, };

export type HelloResponse = { message: string, timestampMs: number, };

export type HistoryDiff = { previousId: string, lines: Array<DiffLine>, truncated: boolean, };

export type HistoryEntry = { id: string, at: number, environment: string | null, status: number, statusText: string, totalMs: number, sizeBytes: number, passed: boolean, assertions: Array<AssertionResult>, headers: Array<[string, string]>, body: string, truncated: boolean, sent: HistorySent | null, };

export type HistoryItem = { entry: HistoryEntry, previousAt: number | null, changes: Array<string>, };

export type HistoryPoint = { number: number, started: string, outcome: TestOutcome | null, cause: string | null, durationMs: number | null, };

export type HistorySent = { method: string, url: string, headers: Array<[string, string]>, body: string | null, };

export type HistoryView = { path: string, items: Array<HistoryItem>, max: number, };

export type HookPhase = "beforeAll" | "beforeEach" | "afterEach" | "afterAll";

export type HooksView = { folder: string, hooks: FolderHooks, requests: Array<StepView>, };

export type HtmlNode = { "kind": "text", text: string, } | { "kind": "element", tag: string, children: Array<HtmlNode>, };

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export type HttpResponse = { status: number, statusText: string, headers: Array<[string, string]>, body: string, truncated: boolean, sizeBytes: number, waitMs: number, receiveMs: number, totalMs: number, timeline: Timeline, websocket?: WsTranscript, };

export type ImportCounts = { folders: number, requests: number, environments: number, assertions: number, extractions: number, secrets: number, dynamicValues: number, scripts: number, contracts: number, rewrites: number, proposals: number, };

export type ImportDone = { projectId: string, snapshot: CatalogSnapshot | null, report: ImportReport | null, contract: string | null, };

export type ImportFormat = "bruno" | "openCollection" | "openApi" | "postman" | "soapui";

export type ImportItemKind = "tests" | "preRequest" | "postResponse" | "env" | "auth" | "body" | "request" | "assertion" | "extraction" | "option" | "groovy" | "contract";

export type ImportItemStatus = "notRun" | "toFill" | "toCheck" | "skipped" | "stored" | "accepted" | "replaced" | "verified" | "toRewrite";

export type ImportOptions = { environments: Array<EnvironmentChoice>, secretsLocal: boolean, };

export type ImportPreview = { file: string, path: string, columns: Array<string>, ignored: Array<string>, rows: Array<ImportRow>, ready: number, };

export type ImportReport = { collection: string, format: ImportFormat, source: string, sourceFiles: number, projectId: string, projectName: string, folder: string | null, importedAt: number, counts: ImportCounts, items: Array<ImportReportItem>, examples: Array<ConversionExample>, };

export type ImportReportItem = { kind: ImportItemKind, status: ImportItemStatus, name: string, place: string, file: string, block: string | null, request: string | null, detail: string, code: string | null, step?: ImportStepRef, proposal?: RewriteProposal, };

export type ImportRow = { line: number, id: string, title: string, folder: string, problem: string | null, };

export type ImportSource = { path: string, format: ImportFormat, name: string, counts: ImportCounts, files: number, environments: Array<SourceEnvironment>, secrets: Array<string>, };

export type ImportStepRef = { path: string, phase?: HookPhase, id: string, };

export type ImportTarget = { "kind": "newProject", location: string | null, workspaceId: string | null, } | { "kind": "project", projectId: string, };

export type Inherited = { auth: InheritedAuth | null, headers: Array<InheritedHeader>, settings: ResolvedSettings, variables: Array<InheritedVariable>, };

export type InheritedAuth = { auth: Auth, source: string, };

export type InheritedHeader = { name: string, value: string, source: string, };

export type InheritedVariable = { name: string, value: string, source: string, folder: string, };

export type InstallState = { "state": "idle" } | { "state": "downloading", received: number, total: number | null, } | { "state": "ready", version: string, onExit: boolean, } | { "state": "failed", message: string, };

export type InstanceView = { path: string, name: string, template: TemplateSummary | null, templatePath: string, values: Array<ParamValue>, content: Array<TreeNode>, };

export type InterfaceTheme = "system" | "light" | "dark";

export type InterfaceView = { appearance: Appearance, zooms: Array<number>, fonts: Array<string>, sizes: Array<number>, shortcuts: Array<ShortcutView>, };

export type Jar = { cookies: Array<StoredCookie>, disabledDomains: Array<string>, };

export type JournalEntry = { author: string, at: number, detail: string, message: string, before: string | null, after: string | null, };

export type KeptSecret = { name: string, header: string, };

export type KindCoverage = { type: RequirementKind, total: number, covered: number, failed: number, };

export type KindShare = { type: RequirementKind, total: number, covered: number, failed: number, };

export type KnownVariable = { name: string, source: string, value: string | null, secret: boolean, };

export type LayoutNode = { "kind": "zone" } & ZoneView | { "kind": "split", id: string, axis: Axis, ratio: number, first: LayoutNode, second: LayoutNode, };

export type LayoutPreset = "one" | "twoColumns" | "twoRows" | "three" | "four";

export type LinkedAnomaly = { id: string, title: string, severity: AnomalySeverity, status: AnomalyStatus, test: string | null, };

export type LinkedTest = { path: string, name: string, criteria: Array<string>, version: string | null, result: boolean | null, endedLinks: Array<string>, review: boolean, };

export type LinkedView = { path: string, name: string, method: HttpMethod, examples: Array<ExampleRef>, };

export type Literal = { name: string, value: string, location: string, };

export type LoadPlan = { test: string, title: string, environment: string, protected: boolean, steps: Array<string>, settings: LoadSettings, refused?: string, last?: LoadReport, running?: LoadReport, };

export type LoadProfile = { users: number, rampSecs: number, durationSecs: number, pauseMs: number, };

export type LoadReport = { id: string, project: string, test: string, title: string, environment: string, settings: LoadSettings, state: LoadState, startedAt: number, elapsedMs: number, requests: number, throughput: number, medianMs: number, p95Ms: number, p99Ms: number, errorsPct: number, thresholds: Array<LoadThresholdResult>, passed: boolean, breach?: string, series: Array<LoadSecond>, steps: Array<LoadStepStats>, };

export type LoadSecond = { t: number, requests: number, errors: number, p95Ms: number, users: number, };

export type LoadSettings = { profile: LoadProfile, thresholds: LoadThresholds, };

export type LoadState = "running" | "finished" | "stopped";

export type LoadStepStats = { name: string, count: number, medianMs: number, p95Ms: number, errorsPct: number, };

export type LoadThresholdKind = "p95" | "errors" | "throughput";

export type LoadThresholdResult = { kind: LoadThresholdKind, limit: number, actual: number, passed: boolean, };

export type LoadThresholds = { p95Ms: number | null, errorsPct: number | null, throughput: number | null, };

export type LocalData = { lastEnvironment: string | null, collapsed: Array<string>, locals: { [key in string]: Array<LocalVar> }, sections: Array<string>, };

export type LocalVar = { name: string, value: string | null, secret: boolean, };

export type LocalVarView = { name: string, secret: boolean, value: string | null, hasValue: boolean, };

export type ManualAnswer = { verdict: ManualVerdict, comment: string, };

export type ManualProxy = { url: string, noProxy: string, username: string, };

export type ManualRun = { name: string, test: string, step: number | null, action: string, expected: string, waiting: boolean, verdict: ManualVerdict | null, comment: string, };

export type ManualVerdict = "passed" | "failed" | "blocked";

export type MatrixCell = "passed" | "failed" | "planned" | "excluded";

export type MatrixRow = { path: string, name: string, version: string | null, cells: Array<MatrixCell>, };

export type MenuShortcut = "placement" | "sidebar";

export type MissingSecrets = { environment: string, names: Array<string>, };

export type MockCall = { id: number, at: number, method: string, path: string, endpoint?: string, rule?: number, hasRules: boolean, status: number, statusText: string, duration: number, requestHeaders: Array<ResponseHeader>, requestBody: string, responseHeaders: Array<ResponseHeader>, responseBody: string, origin?: string, };

export type MockCallChange = { projectId: string, name: string, call: MockCall, };

export type MockCreate = { name: string, contract: string, port: number, environment: string | null, variable: string | null, };

export type MockEndpoint = { key: string, method: string, path: string, summary?: string, status: number, example: boolean, delay: number, rules: Array<MockRule>, calls: number, };

export type MockProposal = { name: string, contract: string, contractTitle: string, contractVersion: string, port: number, endpoints: Array<MockEndpoint>, environment?: string, variable: string, url: string, };

export type MockRule = { when: FlowCheck, status: number, body: string, note: string, };

export type MockSpec = { contract: string, port: number, environment?: string, variable?: string, endpoints: { [key in string]: EndpointSpec }, };

export type MockUse = { environment: string, variable: string, };

export type MockView = { name: string, spec: MockSpec, contractTitle: string, contractVersion: string, error?: string, url: string, running: boolean, since?: number, endpoints: Array<MockEndpoint>, calls: number, usedBy: Array<MockUse>, };

export type NamedItem = { id: string, name: string, };

export type NetworkFailure = { cause: FailureCause, title: string, explanation: string, notSent: boolean, host: string, port: number, proxy: string | null, connectTimeoutMs: number, elapsedMs: number, certificate: CertificateFailure | null, dnsMs: number | null, connectMs: number | null, secure: boolean, sent: Sent | null, };

export type NetworkPrefs = { format: number, proxy: ProxyPrefs, connectTimeoutMs: number, authorities: Array<StoredAuthority>, };

export type NetworkPrefsInput = { proxy: ProxyPrefs, proxyPassword: string | null, connectTimeoutMs: number, };

export type NetworkView = { proxy: ProxyPrefs, hasProxyPassword: boolean, system: SystemProxy, connectTimeoutMs: number, systemAuthorities: number, authorities: Array<AuthorityView>, };

export type NewAnomalyPlace = { product: string, version: string, };

export type NewCampaignSource = { "kind": "all" } | { "kind": "plan", id: string, } | { "kind": "tags", tags: Array<string>, } | { "kind": "campaign", id: string, } | { "kind": "tests", paths: Array<string>, };

export type NewCoveringTest = { name: string, folder: string, criteria: Array<string>, endpoint: string | null, };

export type NewEnvironment = { name: string, baseUrl: string, copyFrom: string | null, after: string | null, protected: boolean, useNow: boolean, };

export type NewRequirement = { id: string, product: string, since: string, draft: RequirementDraft, };

export type NewVersion = { number: string, label: string, after: string | null, due: string, contracts: VersionContracts, };

export type OAuth2 = { flow: OAuth2Flow, authorizationUrl: string, callbackUrl: string, pkceDisabled: boolean, accessTokenUrl: string, clientId: string, clientSecret: string, scope: string, credentials: CredentialsPlacement, tokenPlacement: TokenPlacement, tokenName: string, };

export type OAuth2Flow = "clientCredentials" | "authorizationCode";

export type OnFailure = "stop" | "continue";

export type OpenAnomaly = { id: string, title: string, };

export type OperationNode = { key: string, method: string, path: string, summary: string | null, supported: boolean, requests: Array<LinkedView>, };

export type OperationTarget = { contract: string, contractName: string, operation: string, current: boolean, };

export type OperationView = { key: string, method: string, path: string, summary: string | null, operationId: string | null, tag: string | null, deprecated: boolean, supported: boolean, externalRefs: boolean, requests: Array<LinkedView>, };

export type OrphanView = { path: string, name: string, operation: string, };

export type Pair = { name: string, value: string, enabled: boolean, kind: ParamKind, description: string, };

export type PairsFormat = "header" | "query";

export type PairsText = { pairs: Array<Pair>, errors: Array<TextError>, };

export type ParamKind = "query" | "path";

export type ParamValue = { name: string, value: string, effective: string, origin: ValueOrigin, default: string, description: string, };

export type PastedTest = { folder: string, step: string, secrets: Array<KeptSecret>, ignored: Array<CurlIgnored>, };

export type PathGeneralization = { path: string, template: Template, contract: string, };

export type PathParam = { name: string, value: string, };

export type Placement = "auto" | "right" | "below";

export type PlanRefusal = { id: string, reason: SelectionRefusal, };

export type PlanSummary = { id: string, name: string, tests: number, };

export type PlanUse = { version: string, campaign: string, title: string, results: Array<EnvResult>, };

export type PlanView = { id: string, plan: TestPlanDraft, tests: Array<string>, usedBy: Array<PlanUse>, };

export type ProblemNature = "newerVersion" | "corruptState" | "locked" | "inaccessible";

export type Product = { id: string, name: string, versions: Array<ProductVersion>, };

export type ProductCard = { id: string, name: string, requirements: number, current: string | null, currentNumber: string | null, passRate: number | null, coverage: number | null, criticalUncovered: number, versions: Array<VersionCard>, };

export type ProductDashboard = { id: string, name: string, requirements: number, versions: Array<VersionRow>, environments: Array<string>, };

export type ProductVersion = { id: string, number: string, label: string, state: ProductVersionState, due: string, delivered: string, validated: string, contracts: Array<ContractPin>, };

export type ProductVersionState = "planned" | "inProgress" | "delivered";

export type ProductsChange = { view: ProductsView, id: string | null, undo: string | null, };

export type ProductsView = { products: Array<Product>, error: string | null, };

export type Project = { id: string, name: string, path: string, };

export type ProjectAuthView = { auth: Auth, environment: string, token: TokenStatus | null, hasClientSecret: boolean, usage: AuthUsage, };

export type ProjectChange = { projectId: string, scope: ProjectScope, path: string | null, origin: string, renamed: Array<RenamedFile>, removed: Array<string>, };

export type ProjectCreated = { snapshot: CatalogSnapshot, projectId: string, };

export type ProjectLastRun = { projectId: string, startedAt: number, passed: number, total: number, };

export type ProjectScope = "tree" | "request" | "environments" | "contracts" | "mocks" | "steps" | "recette";

export type ProjectStatus = "ok" | "missing";

export type ProjectView = { id: string, name: string, path: string, status: ProjectStatus, workspaceIds: Array<string>, };

export type PropertyOrigin = { "kind": "here" } | { "kind": "folder", folder: string, } | { "kind": "project" } | { "kind": "environment", name: string, };

export type Proposal = { id: string, name: string, intent: string, kind: string, criterion: string, steps: Array<ProposedStep>, route: string, checks: string, problem?: string, };

export type ProposalGroup = { key: string, label: string, proposals: Array<string>, };

export type ProposalRow = { kind: string, cells: Array<string>, note?: string, };

export type ProposeInput = { status: number, durationMs: number, headers: Array<[string, string]>, body: string, };

export type ProposedAssertion = { target: string, operator: string, value: string, };

export type ProposedExtraction = { name: string, source: string, };

export type ProposedStep = { name: string, method: string, path: string, body: string, assertions: Array<ProposedAssertion>, extractions: Array<ProposedExtraction>, };

export type Protocol = "http" | "graphql" | "websocket" | "soap";

export type ProxyMode = "system" | "none" | "manual";

export type ProxyPrefs = { mode: ProxyMode, manual: ManualProxy, };

export type ProxySource = "environment" | "windows";

export type QualityAction = { label: string, step: string, assertion: boolean, contract?: string, };

export type QualityCriterion = { id: QualityCriterionId, label: string, detail: string, points: number, max: number, mark: QualityMark, action?: QualityAction, };

export type QualityCriterionId = "status" | "body" | "contract" | "data" | "literals" | "duration";

export type QualityMark = "met" | "partial" | "missed";

export type Release = { version: string, prerelease: boolean, highlights: Array<string>, url: string, published: string | null, };

export type RenamedFile = { from: string, to: string, };

export type RenderedBody = { format: ResponseFormat, detected: ResponseFormat, lines: Array<Array<BodyToken>>, notice: string | null, };

export type ReportFailure = { path: string, name: string, version: string | null, since: string, };

export type ReportFix = { path: string, name: string, since: number, };

export type ReportFormat = "junit" | "allure" | "html";

export type RequestConflict = { items: Array<ConflictItem>, modifiedAt: number | null, };

export type RequestDoc = { name: string, description: string, tags: Array<string>, method: HttpMethod, url: string, params: Array<Pair>, headers: Array<Pair>, auth: Auth, body: Body, settings: RequestSettings, docs: string, assertions: Array<Assertion>, extractions: Array<Extraction>, seq?: number, examples: Array<Example>, contract?: ContractLink, data?: DataLink, preserved: Array<string>, inherited: Inherited, protocol: Protocol, graphql: GraphqlBody, websocket: WebsocketSpec, soap: SoapSpec, };

export type RequestInput = { environment: string, known: Array<string>, variables: Array<KnownVariable>, unknown: Array<UnknownVariable>, added: Array<AddedHeader>, secrets: Array<ClearSecret>, };

export type RequestResult = { projectId: string, path: string, sending: boolean, outcome: SendOutcome | null, error: string | null, failure?: NetworkFailure, receivedAt: number | null, request: RequestDoc | null, };

export type RequestSettings = { timeoutMs: number | null, followRedirects: boolean | null, maxRedirects: number | null, encodeUrl: boolean | null, };

export type RequestStatus = { passed: boolean, at: number, httpStatus?: number, failure?: StatusFailure, };

export type Requirement = { format: number, id: string, title: string, description: string, product: string, type: RequirementKind, criticality: Criticality, criteria: Array<Criterion>, lastCriterion: number, since: string, until?: string, replaces?: string, replacedBy?: string, source: string, endpoints: Array<string>, };

export type RequirementChangeLine = { what: string, before: string, after: string, };

export type RequirementCheck = { changes: Array<RequirementChangeLine>, replacementId: string, until: string | null, from: string | null, };

export type RequirementCovered = { change: RequirementsChange, tests: Array<string>, };

export type RequirementDetail = { requirement: Requirement, folder: string, file: string, status: RequirementStatus, criteria: Array<CriterionCoverage>, tests: Array<LinkedTest>, replaces: RequirementRow | null, replacedBy: RequirementRow | null, suggestedEnd: string | null, passed: number, failed: boolean, review: ReviewCause | null, anomalies: Array<LinkedAnomaly>, };

export type RequirementDraft = { title: string, description: string, type: RequirementKind, criticality: Criticality, criteria: Array<CriterionDraft>, folder: string, source: string, endpoints: Array<string>, };

export type RequirementKind = "business" | "security" | "operations" | "regulatory";

export type RequirementRefusal = { id: string, ended: boolean, criteria: Array<string>, };

export type RequirementRow = { id: string, title: string, folder: string, product: string, type: RequirementKind, criticality: Criticality, since: string, until: string | null, tests: number, failed: boolean, status: RequirementStatus, };

export type RequirementStatus = "ended" | "covered" | "partial" | "uncovered";

export type RequirementsChange = { view: RequirementsView, id: string | null, undo: string | null, };

export type RequirementsShare = { inForce: number, covered: number, criticalUncovered: number, byType: Array<KindShare>, };

export type RequirementsView = { folders: Array<string>, requirements: Array<RequirementRow>, problems: Array<FileProblem>, };

export type Reserve = { text: string, anomaly: string | null, };

export type ReserveView = { text: string, anomaly: string | null, status: AnomalyStatus | null, };

export type ResolvedSettings = { timeoutMs: number, followRedirects: boolean, maxRedirects: number, encodeUrl: boolean, };

export type ResourceView = { path: string, operations: Array<OperationNode>, };

export type ResponseFormat = "json" | "xml" | "html" | "text";

export type ResponseHeader = { name: string, value: string, };

export type ResultChange = { result: RequestResult, origin: string, };

export type RetryPlan = { attempt: number, maxAttempts: number, delaySeconds: number, };

export type ReviewCause = { id: string, kind: ReviewCauseKind, subject: string, title: string, summary: string, at: string, by: string, changes: Array<RequirementChangeLine>, previous?: Requirement, comparison?: ContractComparison, tests: Array<ReviewTest>, };

export type ReviewCauseKind = "requirement" | "contract";

export type ReviewChange = { view: ReviewView, lifted: number, undo: string | null, };

export type ReviewTest = { path: string, name: string, reason: string, endpoint?: string, };

export type ReviewView = { causes: Array<ReviewCause>, tests: Array<string>, contracts: Array<ReviewCause>, };

export type RewriteProposal = { covered: number, total: number, rows: Array<ProposalRow>, };

export type RunChange = { projectId: string, run: RunView, origin: string, };

export type RunGroup = { name: string, path: string, passed: number, failed: number, total: number, };

export type RunItem = { path: string, name: string, method: HttpMethod, status: RunItemStatus, httpStatus: number | null, durationMs: number | null, slow: boolean, assertions: Array<AssertionResult>, error: string | null, test: string | null, step: number | null, extracted: Array<ExtractedValue>, kind: StepKind, stepId: string | null, detail: string | null, branch: boolean | null, passes: number, hook: HookPhase | null, folder: string | null, cases: Array<CaseResult>, ui?: UiRun, manual?: ManualRun, network: boolean, };

export type RunItemStatus = "pending" | "running" | "passed" | "failed" | "error" | "cancelled" | "skipped";

export type RunTest = { path: string, name: string, status: RunItemStatus, steps: number, passed: number, failedStep: number | null, failure?: TestFailure, };

export type RunView = { id: string, number: number, folder: string, environment: string, concurrency: number, startedAt: number, finishedAt: number | null, finished: boolean, cancelled: boolean, items: Array<RunItem>, contract: string | null, revision: number, groups: Array<RunGroup>, tests: Array<RunTest>, ends: Array<TestEnd>, };

export type RunningMock = { project: string, name: string, port: number, url: string, since: number, calls: number, };

export type Scalar = boolean | number | number | string;

export type ScriptChoice = "accept" | "replace" | "verified" | "proposal" | "javascript";

export type ScriptResolved = { report: ImportReport, undoToken: string, };

export type SearchGroup = { title: string, hits: Array<SearchHit>, total: number, };

export type SearchHit = { kind: SearchKind, projectId: string, label: string, detail: string, method: string | null, path: string | null, contract: string | null, operation: string | null, highlight: Array<[number, number]>, };

export type SearchKind = "request" | "test" | "folder" | "operation" | "contract" | "environment" | "project";

export type SearchResults = { text: string, address: boolean, groups: Array<SearchGroup>, };

export type SecurityCheckKind = "noAuth" | "badToken" | "headers" | "injection" | "idor";

export type SecurityExchange = { title: string, request: string, response: string, };

export type SecurityKindPlan = { kind: SecurityCheckKind, label: string, rule: string, count: number, };

export type SecurityMark = "passed" | "failed" | "error";

export type SecurityPlan = { contract: string, title: string, environment: string, protected: boolean, kinds: Array<SecurityKindPlan>, total: number, refused?: string, last?: SecurityReport, };

export type SecurityReport = { id: string, contract: string, title: string, environment: string, at: number, durationMs: number, results: Array<SecurityResult>, failed: number, total: number, cleaned: number, };

export type SecurityResult = { kind: SecurityCheckKind, label: string, target: string, mark: SecurityMark, detail: string, severity?: SecuritySeverity, operation?: string, count: number, exchange?: SecurityExchange, };

export type SecuritySeverity = "high" | "medium";

export type SelectionAdded = { change: CampaignsChange, added: Array<string>, };

export type SelectionRefusal = "played" | "closed" | "noTest";

export type SelectionTarget = { "kind": "campaign", version: string, id: string, } | { "kind": "plan", id: string, };

export type SendOutcome = { response: HttpResponse, assertions: Array<AssertionResult>, passed: boolean, slow: boolean, sent: Sent | null, };

export type SendPhases = { connecting: boolean, dnsMs: number | null, connectMs: number | null, firstByteMs: number | null, secure: boolean, };

export type SendProgress = { projectId: string, path: string, progress: SendPhases, };

export type Sent = { environment: string, method: string, url: string, headers: Array<[string, string]>, body: string | null, drawn: Array<DrawnValue>, used: Array<UsedVariable>, extracted: Array<ExtractedValue>, oauth2: SentToken | null, };

export type SentToken = { tokenUrl: string, status: TokenStatus | null, };

export type SharedItem = { key: string, kind: SharedItemKind, label: string, place: string, detail: string, author: string | null, at: number | null, };

export type SharedItemKind = "step" | "request" | "endpoint" | "folder" | "contract" | "environment" | "project" | "other";

export type ShortcutChange = { view: InterfaceView, conflict: ShortcutConflict | null, };

export type ShortcutConflict = { keys: string, action: string, label: string, };

export type ShortcutGroup = "request" | "window" | "project";

export type ShortcutScope = "global" | "editor" | "response" | "sidebar" | "contract";

export type ShortcutView = { id: string, label: string, group: ShortcutGroup, scope: ShortcutScope, keys: Array<string>, defaults: Array<string>, editable: boolean, };

export type ShownStep = { "kind": "request", path: string, } | { "kind": "other", id: string, };

export type Side = "right" | "bottom";

export type SignedPv = { file: string, original: string, date: string, author: string, };

export type SkippedOperation = { operation: string, reason: string, };

export type SoapSpec = { service: string, operation: string, version: SoapVersion, action: string, addressing: boolean, attachments: Array<string>, security: WsSecurity, };

export type SoapVersion = "1.1" | "1.2";

export type SourceEnvironment = { name: string, variables: Array<string>, };

export type SpecKind = "openApi3" | "swagger2" | "wsdl";

export type StartupAction = "openReleases" | "startEmpty" | "retry" | "openFolder";

export type StartupOption = { action: StartupAction, title: string, description: string, button: string, recommended: boolean, note: string | null, };

export type StartupProblem = { nature: ProblemNature, file: string, title: string, message: string, intactLead: string, intactText: string, options: Array<StartupOption>, pathLabel: string, path: string, retry: RetryPlan | null, details: Array<DetailRow>, supportText: string, issueUrl: string, footer: string, };

export type StartupTarget = "folder" | "releases" | "issue";

export type StatusFailure = { step: string | null, reason: string | null, };

export type StatusMapping = { arnod: AnomalyStatus, tracker: string, };

export type StatusesChange = { projectId: string, statuses: { [key in string]: RequestStatus }, };

export type StepAdded = { step: string, request: string | null, };

export type StepCatalog = { source: StepCatalogSource, natures: Array<StepNature>, };

export type StepCatalogSource = { name: string, updated: string, origin: StepIndexOrigin, configured: boolean, checkedAt: number | null, };

export type StepCheck = { outcome: StepCheckOutcome, message: string, };

export type StepCheckOutcome = "updated" | "current" | "notConfigured";

export type StepEngine = { "kind": "builtin", id: string, abi: number, } | { "kind": "wasm", module: string, sha256: string, abi: number, };

export type StepFamily = "calls" | "data" | "messages" | "jobs" | "interface" | "code" | "files";

export type StepField = { key: string, label: string, kind: StepFieldKind, default: string | null, placeholder: string | null, hint: string | null, options: Array<string>, visibleWhen: StepVisibleWhen | null, };

export type StepFieldKind = "choice" | "text" | "multiline" | "secret";

export type StepIndexOrigin = "embedded" | "downloaded";

export type StepInput = { name: string, from: string | null, source: string, };

export type StepKind = "request" | "condition" | "loop" | "wait" | "variable" | "script" | "test" | "template" | "nature" | "ui" | "manual";

export type StepNature = { origin: StepOrigin, runnable: boolean, trial: boolean, inProject: boolean, pinned: string | null, update: boolean, new: boolean, reviewed: boolean, projects: number, requires: Array<string>, repository: string | null, format: number, id: string, version: string, name: string, title: string, noun: string, description: string, family: StepFamily, publisher: string, engine: StepEngine, action: string, subject: StepSubject, detect: Array<StepRule>, form: Array<StepField>, network?: Array<StepNetworkAccess>, files?: Array<string>, };

export type StepNetworkAccess = { field: string, port: number, };

export type StepOrigin = "builtin" | "catalog";

export type StepPlacement = { "kind": "end" } | { "kind": "free" } | { "kind": "start" } | { "kind": "link", after: string, otherwise: boolean, };

export type StepRemoved = { view: TestView, undoToken: string, };

export type StepRule = { "kind": "url", schemes: Array<string>, methodField: string | null, } | { "kind": "keywords", words: Array<string>, } | { "kind": "prefix", text: string, } | { "kind": "suffix", text: string, } | { "kind": "curl" };

export type StepRunResult = { ok: boolean, summary: string, message?: string, code?: string, table?: StepTable, output?: string, durationMs: number, };

export type StepSubject = { key: string, label: string, placeholder: string, };

export type StepTable = { columns: Array<string>, rows: Array<Array<string | null>>, total: number, truncated: boolean, };

export type StepView = { path: string, file: string, name: string, method: HttpMethod | null, url: string, extractions: Array<string>, invalid: boolean, protocol: Protocol, soap?: SoapSpec, };

export type StepVisibleWhen = { key: string, in: Array<string>, };

export type StoredAuthority = { pem: string, addedAt: number, };

export type StoredCookie = { name: string, value: string, domain: string, hostOnly: boolean, path: string, expiresAt: number | null, secure: boolean, httpOnly: boolean, receivedFrom: string, receivedAt: number, };

export type SuggestionKind = "field" | "argument";

export type SyncAccount = { forge: SyncForge, host: string, login: string, name: string, email: string, };

export type SyncChoice = "ours" | "theirs" | "both";

export type SyncConflictElement = { key: string, label: string, ours: string | null, theirs: string | null, both: boolean, };

export type SyncConflicts = { projectId: string, conflicts: Array<FileConflict>, };

export type SyncDeviceCode = { userCode: string, verificationUri: string, intervalSecs: number, expiresInSecs: number, };

export type SyncForge = "github" | "gitlab" | "other";

export type SyncLoginOptions = { githubBrowser: boolean, gitlabBrowser: boolean, };

export type SyncMergedElement = { label: string, theirs: boolean, };

export type SyncRemote = { url: string, forge: SyncForge, host: string, name: string, branch: string, };

export type SyncRepository = { name: string, url: string, private: boolean, empty: boolean, };

export type SyncView = { projectId: string, repository: boolean, remote: SyncRemote | null, account: SyncAccount | null, incoming: Array<SharedItem>, outgoing: Array<SharedItem>, conflicts: number, checkedAt: number | null, error: string | null, members: Array<string>, received: { [key in string]: string }, };

export type SystemProxy = { http: string | null, https: string | null, noProxy: string, source: ProxySource | null, autoConfig: string | null, };

export type Template = { path: string, params: Array<PathParam>, };

export type TemplateCandidate = { name: string, value: string, origin: string, checked: boolean, };

export type TemplateKind = "test" | "folder" | "tree";

export type TemplateParam = { name: string, default: string, description: string, };

export type TemplateSummary = { path: string, name: string, kind: TemplateKind, category: string, params: number, folders: number, tests: number, assertions: number, };

export type TemplateUse = { path: string, name: string, values: { [key in string]: string }, };

export type TemplateView = { parameters: Array<TemplateParam>, content: Array<TreeNode>, uses: Array<TemplateUse>, path: string, name: string, kind: TemplateKind, category: string, params: number, folders: number, tests: number, assertions: number, };

export type TestCoverage = { test: string, product: string | null, version: string | null, versionNumber: string | null, links: Array<CoverLink>, candidates: Array<CoverCandidate>, };

export type TestEnd = { test: string, passed: boolean, reason: string | null, failedStep: string | null, };

export type TestFailure = { stepNumber: number | null, step: string | null, cause: string, };

export type TestOutcome = "passed" | "failed" | "notRun";

export type TestPlanDraft = { name: string, description: string, folders: Array<string>, tests: Array<string>, };

export type TestProposal = { requirement: string, title: string, name: string, criteria: Array<TestProposalCriterion>, checked: Array<string>, folder: string, folderTests: number, folders: Array<string>, version: string | null, versionNumber: string | null, endpoints: Array<string>, };

export type TestProposalCriterion = { id: string, text: string, tests: number, };

export type TestQuality = { path: string, name: string, score: number, grade: string, criteria: Array<QualityCriterion>, lost: string, };

export type TestTarget = { path: string, name: string, steps: Array<string>, current: number | null, uses: boolean, };

export type TestVersion = { path: string, version: string, };

export type TestView = { path: string, name: string, test: boolean, steps: Array<StepView>, flow: Flow, info: Array<FlowStepInfo>, };

export type TextError = { line: number, message: string, };

export type Timeline = { dnsMs: number | null, connectMs: number | null, secure: boolean, serverMs: number, receiveMs: number, totalMs: number, };

export type TokenKind = "key" | "string" | "number" | "literal" | "punct" | "tag" | "attr" | "attrValue" | "comment" | "text";

export type TokenPlace = "vault" | "session" | "missing";

export type TokenPlacement = "header" | "query";

export type TokenStatus = { obtainedAt: number, expiresAt: number | null, };

export type TrackerConfig = { kind: TrackerKind, host: string, project: string, user: string, mapping: Array<StatusMapping>, };

export type TrackerDefault = { kind: TrackerKind, label: string, mapping: Array<StatusMapping>, };

export type TrackerKind = "github" | "gitlab" | "jira";

export type TrackerView = { config: TrackerConfig | null, label: string, token: TokenPlace, defaults: Array<TrackerDefault>, };

export type TransferChange = { title: string, detail: string, warning: boolean, };

export type TransferDone = { projectId: string, path: string, name: string, undoToken: string, };

export type TransferMode = "copy" | "move";

export type TransferTarget = { "kind": "folder", folder: string, } | { "kind": "step", test: string, position: number, } | { "kind": "place", test: string, placement: StepPlacement, } | { "kind": "operation", contract: string, operation: string, } | { "kind": "newTest", folder: string, name: string, };

export type TransferTargets = { method: string, testName: string, proposed: string | null, operations: Array<OperationTarget>, folders: Array<FolderTarget>, tests: Array<TestTarget>, };

export type TransferredFolder = { path: string, name: string, notes: Array<TransferChange>, };

export type TransferredRequest = { path: string, name: string, };

export type TransferredTrial = { test: string, step: string, };

export type TreeNode = { "kind": "folder", name: string, path: string, children: Array<TreeNode>, requestCount: number, test: boolean, tags: Array<string>, template: string | null, steps: number, flowSteps: Array<TreeStep>, } | { "kind": "request", name: string, path: string, method: HttpMethod | null, assertionCount: number, invalid: boolean, contract: string | null, url: string, tags: Array<string>, step: number | null, };

export type TreeStep = { id: string, kind: StepKind, name: string, file: string | null, };

export type TreeView = { nodes: Array<TreeNode>, tests: Array<TreeNode>, collapsed: Array<string>, templates: Array<TemplateSummary>, sections: Array<string>, };

export type TrendPoint = { number: number, started: string, passed: number, failed: number, broken: number, total: number, };

export type TrialResult = { snapshot: CatalogSnapshot, projectId: string, path: string, contract: string, outcome: SendOutcome, };

export type UiAction = { kind: UiActionKind, by?: UiBy, target?: string, value?: string, variable?: string, timeoutMs?: number, };

export type UiActionKind = "open" | "fill" | "click" | "check" | "read" | "wait";

export type UiActionResult = { ok: boolean, durationMs: number, message?: string, value?: string, capture?: string, };

export type UiBy = "css" | "text" | "label";

export type UiConsoleLine = { level: string, text: string, };

export type UiRecording = { actions: Array<UiAction>, secrets: Array<string>, closed: boolean, };

export type UiRequest = { method: string, url: string, status?: number, };

export type UiRun = { browser: string, headless: boolean, actions: Array<UiActionResult>, console: Array<UiConsoleLine>, network: Array<UiRequest>, url: string, title: string, };

export type Undoable = { snapshot: CatalogSnapshot, undoToken: string, };

export type UnknownVariable = { name: string, definedIn: Array<VariableSource>, };

export type UpdateChannel = "stable" | "prerelease";

export type UpdatePrefs = { automatic: boolean, channel: UpdateChannel, lastCheck: number | null, };

export type UpdatesView = { current: string, prefs: UpdatePrefs, latest: Release | null, checked: boolean, installable: boolean, install: InstallState, };

export type UsedSource = "environment" | "local" | "extracted";

export type UsedVariable = { name: string, value: string, source: UsedSource, };

export type ValidationProposal = { product: string, version: string, inForce: number, ended: number, uncovered: number, criticalUncovered: number, tests: number, contracts: Array<string>, exists: boolean, };

export type ValidationSummary = { version: string, productName: string, versionNumber: string, state: ProductVersionState, campaigns: Array<NamedItem>, };

export type ValidationView = { version: string, product: string, productName: string, versionNumber: string, label: string, state: ProductVersionState, due: string, validated: string, contracts: Array<string>, environments: Array<string>, campaigns: Array<CampaignSummary>, matrix: Array<MatrixRow>, problems: Array<string>, };

export type ValidationsView = { validations: Array<ValidationSummary>, plans: Array<PlanSummary>, problems: Array<string>, };

export type ValueOrigin = { "kind": "here" } | { "kind": "property", folder: string, } | { "kind": "default" } | { "kind": "missing" };

export type VariableScope = "shared" | "local";

export type VariableSource = { environment: string, value: string | null, };

export type VariableUser = { path: string, name: string, method: HttpMethod, url: string, variables: Array<string>, };

export type Verdict = "notRun" | "validated" | "withReserves" | "notValidated";

export type VersionCard = { id: string, number: string, state: DashboardVersionState, passRate: number | null, };

export type VersionContracts = { "kind": "version", id: string, } | { "kind": "project" } | { "kind": "none" };

export type VersionDashboard = { product: string, productName: string, version: string, versionNumber: string, state: DashboardVersionState, environment: string | null, environments: Array<string>, execution: DashboardExecution | null, trend: Array<TrendPoint>, categories: Array<CategoryCount>, requirements: RequirementsShare | null, flaky: Array<Flaky>, exit: ExitView | null, context: DashboardContext, anomalies: Array<DashboardAnomaly>, failures: Array<FailureRow>, problems: Array<string>, };

export type VersionEdit = { number: string, label: string, due: string, };

export type VersionRow = { id: string, number: string, label: string, state: DashboardVersionState, due: string, validated: string, environments: Array<EnvState>, passRate: number | null, coverage: number | null, requirements: number, criticalUncovered: number, defects: number, };

export type WebsocketSpec = { message: string, wait?: Assertion, timeoutMs: number, close: boolean, };

export type WindowBounds = { x: number, y: number, width: number, height: number, };

export type WindowContext = { label: string, windows: WindowsSnapshot, activeRequest: ActiveRequest | null, };

export type WindowKind = "main" | "content" | "sidebar";

export type WindowLayout = { root: LayoutNode, activeZone: string, };

export type WindowView = { label: string, kind: WindowKind, layout: WindowLayout | null, follow: boolean, sidebarWidth: number, sidebarDetached: boolean, bounds: WindowBounds | null, sidebarHidden: boolean, };

export type WindowsSnapshot = { version: number, windows: Array<WindowView>, };

export type Workspace = { id: string, name: string, color: WorkspaceColor, projectIds: Array<string>, };

export type WorkspaceColor = "gray" | "orange" | "blue" | "green" | "purple" | "red" | "yellow" | "teal";

export type WorkspaceCreated = { snapshot: CatalogSnapshot, workspaceId: string, };

export type WorkspaceView = { id: string, name: string, color: WorkspaceColor, projectIds: Array<string>, };

export type WsMessage = { outgoing: boolean, at: number, afterMs: number, data: string, };

export type WsSecurity = { usernameToken: boolean, digest: boolean, timestamp: boolean, ttl: number, sign: boolean, };

export type WsTranscript = { messages: Array<WsMessage>, connectedMs: number, matched: number | null, waited: boolean, timedOut: boolean, closed: boolean, closedByServer: number | null, };

export type ZoneView = { id: string, tabs: Array<ContentTab>, activeTab: string | null, placement: Placement, recent: Array<string>, };

// --- Concordance avec src/types/ipc.ts (vérifiée par vue-tsc) ---

/** Vrai si chaque type est assignable à l'autre et qu'ils ont les mêmes clés. */
type Same<A, B> = [A] extends [B]
  ? [B] extends [A]
    ? [keyof A] extends [keyof B]
      ? [keyof B] extends [keyof A]
        ? true
        : false
      : false
    : false
  : false;
type Check<T extends true> = T;

export type CheckCommandErrorKind = Check<Same<Ipc.CommandErrorKind, CommandErrorKind>>;
export type CheckCommandError = Check<Same<Ipc.CommandError, CommandError>>;
export type CheckHelloResponse = Check<Same<Ipc.HelloResponse, HelloResponse>>;
export type CheckWorkspaceColor = Check<Same<Ipc.WorkspaceColor, WorkspaceColor>>;
export type CheckProjectStatus = Check<Same<Ipc.ProjectStatus, ProjectStatus>>;
export type CheckProjectView = Check<Same<Ipc.ProjectView, ProjectView>>;
export type CheckWorkspaceView = Check<Same<Ipc.WorkspaceView, WorkspaceView>>;
export type CheckCatalogSnapshot = Check<Same<Ipc.CatalogSnapshot, CatalogSnapshot>>;
export type CheckCatalogLoad = Check<Same<Ipc.CatalogLoad, CatalogLoad>>;
export type CheckUndoable = Check<Same<Ipc.Undoable, Undoable>>;
export type CheckProjectCreated = Check<Same<Ipc.ProjectCreated, ProjectCreated>>;
export type CheckWorkspaceCreated = Check<Same<Ipc.WorkspaceCreated, WorkspaceCreated>>;
export type CheckProjectLastRun = Check<Same<Ipc.ProjectLastRun, ProjectLastRun>>;
export type CheckHttpMethod = Check<Same<Ipc.HttpMethod, HttpMethod>>;
export type CheckTreeNode = Check<Same<Ipc.TreeNode, TreeNode>>;
export type CheckTreeStep = Check<Same<Ipc.TreeStep, TreeStep>>;
export type CheckTreeView = Check<Same<Ipc.TreeView, TreeView>>;
export type CheckParamKind = Check<Same<Ipc.ParamKind, ParamKind>>;
export type CheckPair = Check<Same<Ipc.Pair, Pair>>;
export type CheckAuthKind = Check<Same<Ipc.AuthKind, AuthKind>>;
export type CheckApiKeyLocation = Check<Same<Ipc.ApiKeyLocation, ApiKeyLocation>>;
export type CheckAuth = Check<Same<Ipc.Auth, Auth>>;
export type CheckCredentialsPlacement = Check<Same<Ipc.CredentialsPlacement, CredentialsPlacement>>;
export type CheckTokenPlacement = Check<Same<Ipc.TokenPlacement, TokenPlacement>>;
export type CheckOAuth2Flow = Check<Same<Ipc.OAuth2Flow, OAuth2Flow>>;
export type CheckOAuth2 = Check<Same<Ipc.OAuth2, OAuth2>>;
export type CheckBodyKind = Check<Same<Ipc.BodyKind, BodyKind>>;
export type CheckBodyVariant = Check<Same<Ipc.BodyVariant, BodyVariant>>;
export type CheckFormPart = Check<Same<Ipc.FormPart, FormPart>>;
export type CheckBodyFile = Check<Same<Ipc.BodyFile, BodyFile>>;
export type CheckBody = Check<Same<Ipc.Body, Body>>;
export type CheckRequestSettings = Check<Same<Ipc.RequestSettings, RequestSettings>>;
export type CheckResolvedSettings = Check<Same<Ipc.ResolvedSettings, ResolvedSettings>>;
export type CheckExampleBodyKind = Check<Same<Ipc.ExampleBodyKind, ExampleBodyKind>>;
export type CheckResponseHeader = Check<Same<Ipc.ResponseHeader, ResponseHeader>>;
export type CheckExample = Check<Same<Ipc.Example, Example>>;
export type CheckInherited = Check<Same<Ipc.Inherited, Inherited>>;
export type CheckInheritedVariable = Check<Same<Ipc.InheritedVariable, InheritedVariable>>;
export type CheckAssertionOperator = Check<Same<Ipc.AssertionOperator, AssertionOperator>>;
export type CheckAssertionOrigin = Check<Same<Ipc.AssertionOrigin, AssertionOrigin>>;
export type CheckScalar = Check<Same<Ipc.Scalar, Scalar>>;
export type CheckAssertion = Check<Same<Ipc.Assertion, Assertion>>;
export type CheckRequestDoc = Check<Same<Ipc.RequestDoc, RequestDoc>>;
export type CheckProtocol = Check<Same<Ipc.Protocol, Protocol>>;
export type CheckSoapVersion = Check<Same<Ipc.SoapVersion, SoapVersion>>;
export type CheckSoapSpec = Check<Same<Ipc.SoapSpec, SoapSpec>>;
export type CheckWsSecurity = Check<Same<Ipc.WsSecurity, WsSecurity>>;
export type CheckWebsocketSpec = Check<Same<Ipc.WebsocketSpec, WebsocketSpec>>;
export type CheckWsMessage = Check<Same<Ipc.WsMessage, WsMessage>>;
export type CheckWsTranscript = Check<Same<Ipc.WsTranscript, WsTranscript>>;
export type CheckGraphqlBody = Check<Same<Ipc.GraphqlBody, GraphqlBody>>;
export type CheckGraphqlSchema = Check<Same<Ipc.GraphqlSchema, GraphqlSchema>>;
export type CheckGraphqlType = Check<Same<Ipc.GraphqlType, GraphqlType>>;
export type CheckGraphqlField = Check<Same<Ipc.GraphqlField, GraphqlField>>;
export type CheckGraphqlSuggestion = Check<Same<Ipc.GraphqlSuggestion, GraphqlSuggestion>>;
export type CheckSuggestionKind = Check<Same<Ipc.SuggestionKind, SuggestionKind>>;
export type CheckContractLink = Check<Same<Ipc.ContractLink, ContractLink>>;
export type CheckAssertionResult = Check<Same<Ipc.AssertionResult, AssertionResult>>;
export type CheckHttpResponse = Check<Same<Ipc.HttpResponse, HttpResponse>>;
export type CheckTimeline = Check<Same<Ipc.Timeline, Timeline>>;
export type CheckSendOutcome = Check<Same<Ipc.SendOutcome, SendOutcome>>;
export type CheckEnvVariable = Check<Same<Ipc.EnvVariable, EnvVariable>>;
export type CheckEnvironmentDoc = Check<Same<Ipc.EnvironmentDoc, EnvironmentDoc>>;
export type CheckLocalVarView = Check<Same<Ipc.LocalVarView, LocalVarView>>;
export type CheckEnvironmentView = Check<Same<Ipc.EnvironmentView, EnvironmentView>>;
export type CheckEnvironmentsView = Check<Same<Ipc.EnvironmentsView, EnvironmentsView>>;
export type CheckEnvironmentUsage = Check<Same<Ipc.EnvironmentUsage, EnvironmentUsage>>;
export type CheckNewEnvironment = Check<Same<Ipc.NewEnvironment, NewEnvironment>>;
export type CheckVariableScope = Check<Same<Ipc.VariableScope, VariableScope>>;
export type CheckEnvironmentDeleted = Check<Same<Ipc.EnvironmentDeleted, EnvironmentDeleted>>;
export type CheckRunItemStatus = Check<Same<Ipc.RunItemStatus, RunItemStatus>>;
export type CheckRunItem = Check<Same<Ipc.RunItem, RunItem>>;
export type CheckCaseResult = Check<Same<Ipc.CaseResult, CaseResult>>;
export type CheckTestEnd = Check<Same<Ipc.TestEnd, TestEnd>>;
export type CheckRunGroup = Check<Same<Ipc.RunGroup, RunGroup>>;
export type CheckRunView = Check<Same<Ipc.RunView, RunView>>;
export type CheckStatusFailure = Check<Same<Ipc.StatusFailure, StatusFailure>>;
export type CheckRequestStatus = Check<Same<Ipc.RequestStatus, RequestStatus>>;
export type CheckStatusesChange = Check<Same<Ipc.StatusesChange, StatusesChange>>;
export type CheckProposeInput = Check<Same<Ipc.ProposeInput, ProposeInput>>;
export type CheckExampleInput = Check<Same<Ipc.ExampleInput, ExampleInput>>;
export type CheckContentRef = Check<Same<Ipc.ContentRef, ContentRef>>;
export type CheckShownStep = Check<Same<Ipc.ShownStep, ShownStep>>;
export type CheckContentTab = Check<Same<Ipc.ContentTab, ContentTab>>;
export type CheckPlacement = Check<Same<Ipc.Placement, Placement>>;
export type CheckAxis = Check<Same<Ipc.Axis, Axis>>;
export type CheckSide = Check<Same<Ipc.Side, Side>>;
export type CheckLayoutPreset = Check<Same<Ipc.LayoutPreset, LayoutPreset>>;
export type CheckZoneView = Check<Same<Ipc.ZoneView, ZoneView>>;
export type CheckLayoutNode = Check<Same<Ipc.LayoutNode, LayoutNode>>;
export type CheckWindowLayout = Check<Same<Ipc.WindowLayout, WindowLayout>>;
export type CheckWindowKind = Check<Same<Ipc.WindowKind, WindowKind>>;
export type CheckWindowBounds = Check<Same<Ipc.WindowBounds, WindowBounds>>;
export type CheckWindowView = Check<Same<Ipc.WindowView, WindowView>>;
export type CheckWindowsSnapshot = Check<Same<Ipc.WindowsSnapshot, WindowsSnapshot>>;
export type CheckWindowContext = Check<Same<Ipc.WindowContext, WindowContext>>;
export type CheckActiveRequest = Check<Same<Ipc.ActiveRequest, ActiveRequest>>;
export type CheckRequestResult = Check<Same<Ipc.RequestResult, RequestResult>>;
export type CheckResultChange = Check<Same<Ipc.ResultChange, ResultChange>>;
export type CheckClearedResult = Check<Same<Ipc.ClearedResult, ClearedResult>>;
export type CheckRunChange = Check<Same<Ipc.RunChange, RunChange>>;
export type CheckProjectScope = Check<Same<Ipc.ProjectScope, ProjectScope>>;
export type CheckProjectChange = Check<Same<Ipc.ProjectChange, ProjectChange>>;
export type CheckSpecKind = Check<Same<Ipc.SpecKind, SpecKind>>;
export type CheckContractSummary = Check<Same<Ipc.ContractSummary, ContractSummary>>;
export type CheckResourceView = Check<Same<Ipc.ResourceView, ResourceView>>;
export type CheckOperationNode = Check<Same<Ipc.OperationNode, OperationNode>>;
export type CheckLinkedView = Check<Same<Ipc.LinkedView, LinkedView>>;
export type CheckExampleRef = Check<Same<Ipc.ExampleRef, ExampleRef>>;
export type CheckOperationView = Check<Same<Ipc.OperationView, OperationView>>;
export type CheckOrphanView = Check<Same<Ipc.OrphanView, OrphanView>>;
export type CheckContractView = Check<Same<Ipc.ContractView, ContractView>>;
export type CheckContractSource = Check<Same<Ipc.ContractSource, ContractSource>>;
export type CheckSkippedOperation = Check<Same<Ipc.SkippedOperation, SkippedOperation>>;
export type CheckBaseUrlSet = Check<Same<Ipc.BaseUrlSet, BaseUrlSet>>;
export type CheckGenerateReport = Check<Same<Ipc.GenerateReport, GenerateReport>>;
export type CheckStepFamily = Check<Same<Ipc.StepFamily, StepFamily>>;
export type CheckStepFieldKind = Check<Same<Ipc.StepFieldKind, StepFieldKind>>;
export type CheckStepEngine = Check<Same<Ipc.StepEngine, StepEngine>>;
export type CheckStepSubject = Check<Same<Ipc.StepSubject, StepSubject>>;
export type CheckStepVisibleWhen = Check<Same<Ipc.StepVisibleWhen, StepVisibleWhen>>;
export type CheckStepField = Check<Same<Ipc.StepField, StepField>>;
export type CheckStepRule = Check<Same<Ipc.StepRule, StepRule>>;
export type CheckStepNature = Check<Same<Ipc.StepNature, StepNature>>;
export type CheckStepNetworkAccess = Check<Same<Ipc.StepNetworkAccess, StepNetworkAccess>>;
export type CheckStepTable = Check<Same<Ipc.StepTable, StepTable>>;
export type CheckStepRunResult = Check<Same<Ipc.StepRunResult, StepRunResult>>;
export type CheckStepOrigin = Check<Same<Ipc.StepOrigin, StepOrigin>>;
export type CheckStepIndexOrigin = Check<Same<Ipc.StepIndexOrigin, StepIndexOrigin>>;
export type CheckStepCatalogSource = Check<Same<Ipc.StepCatalogSource, StepCatalogSource>>;
export type CheckStepCheckOutcome = Check<Same<Ipc.StepCheckOutcome, StepCheckOutcome>>;
export type CheckStepCheck = Check<Same<Ipc.StepCheck, StepCheck>>;
export type CheckStepCatalog = Check<Same<Ipc.StepCatalog, StepCatalog>>;
export type CheckDetection = Check<Same<Ipc.Detection, Detection>>;
export type CheckTrialResult = Check<Same<Ipc.TrialResult, TrialResult>>;
export type CheckResponseFormat = Check<Same<Ipc.ResponseFormat, ResponseFormat>>;
export type CheckTokenKind = Check<Same<Ipc.TokenKind, TokenKind>>;
export type CheckBodyToken = Check<Same<Ipc.BodyToken, BodyToken>>;
export type CheckRenderedBody = Check<Same<Ipc.RenderedBody, RenderedBody>>;
export type CheckHtmlNode = Check<Same<Ipc.HtmlNode, HtmlNode>>;
export type CheckFilterMatch = Check<Same<Ipc.FilterMatch, FilterMatch>>;
export type CheckFilterResult = Check<Same<Ipc.FilterResult, FilterResult>>;
export type CheckVariableSource = Check<Same<Ipc.VariableSource, VariableSource>>;
export type CheckUnknownVariable = Check<Same<Ipc.UnknownVariable, UnknownVariable>>;
export type CheckAddedOrigin = Check<Same<Ipc.AddedOrigin, AddedOrigin>>;
export type CheckAddedHeader = Check<Same<Ipc.AddedHeader, AddedHeader>>;
export type CheckKnownVariable = Check<Same<Ipc.KnownVariable, KnownVariable>>;
export type CheckRequestInput = Check<Same<Ipc.RequestInput, RequestInput>>;
export type CheckCurlCopy = Check<Same<Ipc.CurlCopy, CurlCopy>>;
export type CheckPairsFormat = Check<Same<Ipc.PairsFormat, PairsFormat>>;
export type CheckTextError = Check<Same<Ipc.TextError, TextError>>;
export type CheckPairsText = Check<Same<Ipc.PairsText, PairsText>>;
export type CheckCurlSecret = Check<Same<Ipc.CurlSecret, CurlSecret>>;
export type CheckCurlIgnored = Check<Same<Ipc.CurlIgnored, CurlIgnored>>;
export type CheckCurlImport = Check<Same<Ipc.CurlImport, CurlImport>>;
export type CheckImportFormat = Check<Same<Ipc.ImportFormat, ImportFormat>>;
export type CheckImportSource = Check<Same<Ipc.ImportSource, ImportSource>>;
export type CheckDroppedFile = Check<Same<Ipc.DroppedFile, DroppedFile>>;
export type CheckDropped = Check<Same<Ipc.Dropped, Dropped>>;
export type CheckDropRefusal = Check<Same<Ipc.DropRefusal, DropRefusal>>;
export type CheckSourceEnvironment = Check<Same<Ipc.SourceEnvironment, SourceEnvironment>>;
export type CheckImportOptions = Check<Same<Ipc.ImportOptions, ImportOptions>>;
export type CheckEnvironmentChoice = Check<Same<Ipc.EnvironmentChoice, EnvironmentChoice>>;
export type CheckImportTarget = Check<Same<Ipc.ImportTarget, ImportTarget>>;
export type CheckImportItemKind = Check<Same<Ipc.ImportItemKind, ImportItemKind>>;
export type CheckImportItemStatus = Check<Same<Ipc.ImportItemStatus, ImportItemStatus>>;
export type CheckImportStepRef = Check<Same<Ipc.ImportStepRef, ImportStepRef>>;
export type CheckProposalRow = Check<Same<Ipc.ProposalRow, ProposalRow>>;
export type CheckRewriteProposal = Check<Same<Ipc.RewriteProposal, RewriteProposal>>;
export type CheckImportReportItem = Check<Same<Ipc.ImportReportItem, ImportReportItem>>;
export type CheckConversionExample = Check<Same<Ipc.ConversionExample, ConversionExample>>;
export type CheckImportCounts = Check<Same<Ipc.ImportCounts, ImportCounts>>;
export type CheckImportReport = Check<Same<Ipc.ImportReport, ImportReport>>;
export type CheckImportDone = Check<Same<Ipc.ImportDone, ImportDone>>;
export type CheckScriptChoice = Check<Same<Ipc.ScriptChoice, ScriptChoice>>;
export type CheckScriptResolved = Check<Same<Ipc.ScriptResolved, ScriptResolved>>;
export type CheckExtraction = Check<Same<Ipc.Extraction, Extraction>>;
export type CheckExtractionScope = Check<Same<Ipc.ExtractionScope, ExtractionScope>>;
export type CheckExtractedValue = Check<Same<Ipc.ExtractedValue, ExtractedValue>>;
export type CheckDrawnValue = Check<Same<Ipc.DrawnValue, DrawnValue>>;
export type CheckUsedSource = Check<Same<Ipc.UsedSource, UsedSource>>;
export type CheckUsedVariable = Check<Same<Ipc.UsedVariable, UsedVariable>>;
export type CheckSent = Check<Same<Ipc.Sent, Sent>>;
export type CheckSentToken = Check<Same<Ipc.SentToken, SentToken>>;
export type CheckRunTest = Check<Same<Ipc.RunTest, RunTest>>;
export type CheckTestFailure = Check<Same<Ipc.TestFailure, TestFailure>>;
export type CheckStepView = Check<Same<Ipc.StepView, StepView>>;
export type CheckTestView = Check<Same<Ipc.TestView, TestView>>;
export type CheckStepRemoved = Check<Same<Ipc.StepRemoved, StepRemoved>>;
export type CheckCreatedTest = Check<Same<Ipc.CreatedTest, CreatedTest>>;
export type CheckKeptSecret = Check<Same<Ipc.KeptSecret, KeptSecret>>;
export type CheckPastedTest = Check<Same<Ipc.PastedTest, PastedTest>>;
export type CheckVariableUser = Check<Same<Ipc.VariableUser, VariableUser>>;
export type CheckPathParam = Check<Same<Ipc.PathParam, PathParam>>;
export type CheckPathGeneralization = Check<Same<Ipc.PathGeneralization, PathGeneralization>>;
export type CheckTransferredTrial = Check<Same<Ipc.TransferredTrial, TransferredTrial>>;
export type CheckFiledTrials = Check<Same<Ipc.FiledTrials, FiledTrials>>;
export type CheckDynamicValue = Check<Same<Ipc.DynamicValue, DynamicValue>>;
export type CheckProxyMode = Check<Same<Ipc.ProxyMode, ProxyMode>>;
export type CheckProxySource = Check<Same<Ipc.ProxySource, ProxySource>>;
export type CheckManualProxy = Check<Same<Ipc.ManualProxy, ManualProxy>>;
export type CheckProxyPrefs = Check<Same<Ipc.ProxyPrefs, ProxyPrefs>>;
export type CheckSystemProxy = Check<Same<Ipc.SystemProxy, SystemProxy>>;
export type CheckCertificateInfo = Check<Same<Ipc.CertificateInfo, CertificateInfo>>;
export type CheckClientCertInfo = Check<Same<Ipc.ClientCertInfo, ClientCertInfo>>;
export type CheckClientCert = Check<Same<Ipc.ClientCert, ClientCert>>;
export type CheckAuthorityView = Check<Same<Ipc.AuthorityView, AuthorityView>>;
export type CheckNetworkView = Check<Same<Ipc.NetworkView, NetworkView>>;
export type CheckNetworkPrefsInput = Check<Same<Ipc.NetworkPrefsInput, NetworkPrefsInput>>;
export type CheckFailureCause = Check<Same<Ipc.FailureCause, FailureCause>>;
export type CheckCertificateProblem = Check<Same<Ipc.CertificateProblem, CertificateProblem>>;
export type CheckCertificateFailure = Check<Same<Ipc.CertificateFailure, CertificateFailure>>;
export type CheckNetworkFailure = Check<Same<Ipc.NetworkFailure, NetworkFailure>>;
export type CheckSendPhases = Check<Same<Ipc.SendPhases, SendPhases>>;
export type CheckSendProgress = Check<Same<Ipc.SendProgress, SendProgress>>;
export type CheckTokenStatus = Check<Same<Ipc.TokenStatus, TokenStatus>>;
export type CheckAuthOverride = Check<Same<Ipc.AuthOverride, AuthOverride>>;
export type CheckAuthUsage = Check<Same<Ipc.AuthUsage, AuthUsage>>;
export type CheckProjectAuthView = Check<Same<Ipc.ProjectAuthView, ProjectAuthView>>;
export type CheckCookieView = Check<Same<Ipc.CookieView, CookieView>>;
export type CheckCookieDomain = Check<Same<Ipc.CookieDomain, CookieDomain>>;
export type CheckCookieJarView = Check<Same<Ipc.CookieJarView, CookieJarView>>;
export type CheckMenuShortcut = Check<Same<Ipc.MenuShortcut, MenuShortcut>>;
export type CheckRenamedFile = Check<Same<Ipc.RenamedFile, RenamedFile>>;
export type CheckFilesChange = Check<Same<Ipc.FilesChange, FilesChange>>;
export type CheckConflictSide = Check<Same<Ipc.ConflictSide, ConflictSide>>;
export type CheckConflictItem = Check<Same<Ipc.ConflictItem, ConflictItem>>;
export type CheckRequestConflict = Check<Same<Ipc.RequestConflict, RequestConflict>>;
export type CheckProblemNature = Check<Same<Ipc.ProblemNature, ProblemNature>>;
export type CheckStartupAction = Check<Same<Ipc.StartupAction, StartupAction>>;
export type CheckStartupTarget = Check<Same<Ipc.StartupTarget, StartupTarget>>;
export type CheckStartupOption = Check<Same<Ipc.StartupOption, StartupOption>>;
export type CheckRetryPlan = Check<Same<Ipc.RetryPlan, RetryPlan>>;
export type CheckDetailRow = Check<Same<Ipc.DetailRow, DetailRow>>;
export type CheckStartupProblem = Check<Same<Ipc.StartupProblem, StartupProblem>>;
export type CheckTransferMode = Check<Same<Ipc.TransferMode, TransferMode>>;
export type CheckTransferTarget = Check<Same<Ipc.TransferTarget, TransferTarget>>;
export type CheckOperationTarget = Check<Same<Ipc.OperationTarget, OperationTarget>>;
export type CheckFolderTarget = Check<Same<Ipc.FolderTarget, FolderTarget>>;
export type CheckTestTarget = Check<Same<Ipc.TestTarget, TestTarget>>;
export type CheckTransferTargets = Check<Same<Ipc.TransferTargets, TransferTargets>>;
export type CheckTransferChange = Check<Same<Ipc.TransferChange, TransferChange>>;
export type CheckTransferDone = Check<Same<Ipc.TransferDone, TransferDone>>;
export type CheckFolderTransferKind = Check<Same<Ipc.FolderTransferKind, FolderTransferKind>>;
export type CheckTransferredFolder = Check<Same<Ipc.TransferredFolder, TransferredFolder>>;
export type CheckFolderTransferDone = Check<Same<Ipc.FolderTransferDone, FolderTransferDone>>;
export type CheckUpdateChannel = Check<Same<Ipc.UpdateChannel, UpdateChannel>>;
export type CheckUpdatePrefs = Check<Same<Ipc.UpdatePrefs, UpdatePrefs>>;
export type CheckRelease = Check<Same<Ipc.Release, Release>>;
export type CheckUpdatesView = Check<Same<Ipc.UpdatesView, UpdatesView>>;
export type CheckClearSecret = Check<Same<Ipc.ClearSecret, ClearSecret>>;
export type CheckBatchAction = Check<Same<Ipc.BatchAction, BatchAction>>;
export type CheckBatchResult = Check<Same<Ipc.BatchResult, BatchResult>>;
export type CheckInstallState = Check<Same<Ipc.InstallState, InstallState>>;
export type CheckInterfaceTheme = Check<Same<Ipc.InterfaceTheme, InterfaceTheme>>;
export type CheckAppearance = Check<Same<Ipc.Appearance, Appearance>>;
export type CheckShortcutGroup = Check<Same<Ipc.ShortcutGroup, ShortcutGroup>>;
export type CheckShortcutScope = Check<Same<Ipc.ShortcutScope, ShortcutScope>>;
export type CheckShortcutView = Check<Same<Ipc.ShortcutView, ShortcutView>>;
export type CheckInterfaceView = Check<Same<Ipc.InterfaceView, InterfaceView>>;
export type CheckShortcutConflict = Check<Same<Ipc.ShortcutConflict, ShortcutConflict>>;
export type CheckShortcutChange = Check<Same<Ipc.ShortcutChange, ShortcutChange>>;
export type CheckHistorySent = Check<Same<Ipc.HistorySent, HistorySent>>;
export type CheckHistoryEntry = Check<Same<Ipc.HistoryEntry, HistoryEntry>>;
export type CheckHistoryItem = Check<Same<Ipc.HistoryItem, HistoryItem>>;
export type CheckHistoryView = Check<Same<Ipc.HistoryView, HistoryView>>;
export type CheckDiffPart = Check<Same<Ipc.DiffPart, DiffPart>>;
export type CheckDiffLine = Check<Same<Ipc.DiffLine, DiffLine>>;
export type CheckHistoryDiff = Check<Same<Ipc.HistoryDiff, HistoryDiff>>;
export type CheckSearchKind = Check<Same<Ipc.SearchKind, SearchKind>>;
export type CheckSearchHit = Check<Same<Ipc.SearchHit, SearchHit>>;
export type CheckSearchGroup = Check<Same<Ipc.SearchGroup, SearchGroup>>;
export type CheckSearchResults = Check<Same<Ipc.SearchResults, SearchResults>>;
export type CheckCliShell = Check<Same<Ipc.CliShell, CliShell>>;
export type CheckReportFormat = Check<Same<Ipc.ReportFormat, ReportFormat>>;
export type CheckSyncForge = Check<Same<Ipc.SyncForge, SyncForge>>;
export type CheckSyncAccount = Check<Same<Ipc.SyncAccount, SyncAccount>>;
export type CheckSyncRemote = Check<Same<Ipc.SyncRemote, SyncRemote>>;
export type CheckSharedItemKind = Check<Same<Ipc.SharedItemKind, SharedItemKind>>;
export type CheckSharedItem = Check<Same<Ipc.SharedItem, SharedItem>>;
export type CheckSyncView = Check<Same<Ipc.SyncView, SyncView>>;
export type CheckSyncChoice = Check<Same<Ipc.SyncChoice, SyncChoice>>;
export type CheckSyncConflictElement = Check<Same<Ipc.SyncConflictElement, SyncConflictElement>>;
export type CheckSyncMergedElement = Check<Same<Ipc.SyncMergedElement, SyncMergedElement>>;
export type CheckFileConflict = Check<Same<Ipc.FileConflict, FileConflict>>;
export type CheckSyncConflicts = Check<Same<Ipc.SyncConflicts, SyncConflicts>>;
export type CheckJournalEntry = Check<Same<Ipc.JournalEntry, JournalEntry>>;
export type CheckSyncRepository = Check<Same<Ipc.SyncRepository, SyncRepository>>;
export type CheckSyncDeviceCode = Check<Same<Ipc.SyncDeviceCode, SyncDeviceCode>>;
export type CheckMissingSecrets = Check<Same<Ipc.MissingSecrets, MissingSecrets>>;
export type CheckSyncLoginOptions = Check<Same<Ipc.SyncLoginOptions, SyncLoginOptions>>;
export type CheckOnFailure = Check<Same<Ipc.OnFailure, OnFailure>>;
export type CheckStepKind = Check<Same<Ipc.StepKind, StepKind>>;
export type CheckFlowCheck = Check<Same<Ipc.FlowCheck, FlowCheck>>;
export type CheckFlowStep = Check<Same<Ipc.FlowStep, FlowStep>>;
export type CheckManualVerdict = Check<Same<Ipc.ManualVerdict, ManualVerdict>>;
export type CheckManualAnswer = Check<Same<Ipc.ManualAnswer, ManualAnswer>>;
export type CheckManualRun = Check<Same<Ipc.ManualRun, ManualRun>>;
export type CheckUiActionKind = Check<Same<Ipc.UiActionKind, UiActionKind>>;
export type CheckUiBy = Check<Same<Ipc.UiBy, UiBy>>;
export type CheckUiAction = Check<Same<Ipc.UiAction, UiAction>>;
export type CheckUiActionResult = Check<Same<Ipc.UiActionResult, UiActionResult>>;
export type CheckUiConsoleLine = Check<Same<Ipc.UiConsoleLine, UiConsoleLine>>;
export type CheckUiRequest = Check<Same<Ipc.UiRequest, UiRequest>>;
export type CheckUiRun = Check<Same<Ipc.UiRun, UiRun>>;
export type CheckUiRecording = Check<Same<Ipc.UiRecording, UiRecording>>;
export type CheckFlowRewrite = Check<Same<Ipc.FlowRewrite, FlowRewrite>>;
export type CheckFlow = Check<Same<Ipc.Flow, Flow>>;
export type CheckStepInput = Check<Same<Ipc.StepInput, StepInput>>;
export type CheckFlowStepInfo = Check<Same<Ipc.FlowStepInfo, FlowStepInfo>>;
export type CheckStepPlacement = Check<Same<Ipc.StepPlacement, StepPlacement>>;
export type CheckStepAdded = Check<Same<Ipc.StepAdded, StepAdded>>;
export type CheckHookPhase = Check<Same<Ipc.HookPhase, HookPhase>>;
export type CheckFolderHooks = Check<Same<Ipc.FolderHooks, FolderHooks>>;
export type CheckHooksView = Check<Same<Ipc.HooksView, HooksView>>;
export type CheckPropertyOrigin = Check<Same<Ipc.PropertyOrigin, PropertyOrigin>>;
export type CheckFolderProperty = Check<Same<Ipc.FolderProperty, FolderProperty>>;
export type CheckDataLink = Check<Same<Ipc.DataLink, DataLink>>;
export type CheckDataTable = Check<Same<Ipc.DataTable, DataTable>>;
export type CheckDataSet = Check<Same<Ipc.DataSet, DataSet>>;
export type CheckDataReceived = Check<Same<Ipc.DataReceived, DataReceived>>;
export type CheckCasePreview = Check<Same<Ipc.CasePreview, CasePreview>>;
export type CheckCaseOutcome = Check<Same<Ipc.CaseOutcome, CaseOutcome>>;
export type CheckCasesOutcome = Check<Same<Ipc.CasesOutcome, CasesOutcome>>;
export type CheckTemplateKind = Check<Same<Ipc.TemplateKind, TemplateKind>>;
export type CheckTemplateParam = Check<Same<Ipc.TemplateParam, TemplateParam>>;
export type CheckTemplateSummary = Check<Same<Ipc.TemplateSummary, TemplateSummary>>;
export type CheckTemplateUse = Check<Same<Ipc.TemplateUse, TemplateUse>>;
export type CheckTemplateView = Check<Same<Ipc.TemplateView, TemplateView>>;
export type CheckValueOrigin = Check<Same<Ipc.ValueOrigin, ValueOrigin>>;
export type CheckParamValue = Check<Same<Ipc.ParamValue, ParamValue>>;
export type CheckInstanceView = Check<Same<Ipc.InstanceView, InstanceView>>;
export type CheckTemplateCandidate = Check<Same<Ipc.TemplateCandidate, TemplateCandidate>>;
export type CheckLiteral = Check<Same<Ipc.Literal, Literal>>;
export type CheckMockRule = Check<Same<Ipc.MockRule, MockRule>>;
export type CheckEndpointSpec = Check<Same<Ipc.EndpointSpec, EndpointSpec>>;
export type CheckMockSpec = Check<Same<Ipc.MockSpec, MockSpec>>;
export type CheckMockEndpoint = Check<Same<Ipc.MockEndpoint, MockEndpoint>>;
export type CheckMockUse = Check<Same<Ipc.MockUse, MockUse>>;
export type CheckMockView = Check<Same<Ipc.MockView, MockView>>;
export type CheckRunningMock = Check<Same<Ipc.RunningMock, RunningMock>>;
export type CheckMockCall = Check<Same<Ipc.MockCall, MockCall>>;
export type CheckMockCallChange = Check<Same<Ipc.MockCallChange, MockCallChange>>;
export type CheckMockProposal = Check<Same<Ipc.MockProposal, MockProposal>>;
export type CheckMockCreate = Check<Same<Ipc.MockCreate, MockCreate>>;
export type CheckProductVersionState = Check<Same<Ipc.ProductVersionState, ProductVersionState>>;
export type CheckContractPin = Check<Same<Ipc.ContractPin, ContractPin>>;
export type CheckProductVersion = Check<Same<Ipc.ProductVersion, ProductVersion>>;
export type CheckProduct = Check<Same<Ipc.Product, Product>>;
export type CheckProductsView = Check<Same<Ipc.ProductsView, ProductsView>>;
export type CheckProductsChange = Check<Same<Ipc.ProductsChange, ProductsChange>>;
export type CheckVersionContracts = Check<Same<Ipc.VersionContracts, VersionContracts>>;
export type CheckNewVersion = Check<Same<Ipc.NewVersion, NewVersion>>;
export type CheckVersionEdit = Check<Same<Ipc.VersionEdit, VersionEdit>>;
export type CheckTestVersion = Check<Same<Ipc.TestVersion, TestVersion>>;
export type CheckAppliedTest = Check<Same<Ipc.AppliedTest, AppliedTest>>;
export type CheckApplied = Check<Same<Ipc.Applied, Applied>>;
export type CheckRequirementKind = Check<Same<Ipc.RequirementKind, RequirementKind>>;
export type CheckCriticality = Check<Same<Ipc.Criticality, Criticality>>;
export type CheckCriterion = Check<Same<Ipc.Criterion, Criterion>>;
export type CheckRequirement = Check<Same<Ipc.Requirement, Requirement>>;
export type CheckCriterionDraft = Check<Same<Ipc.CriterionDraft, CriterionDraft>>;
export type CheckRequirementDraft = Check<Same<Ipc.RequirementDraft, RequirementDraft>>;
export type CheckNewRequirement = Check<Same<Ipc.NewRequirement, NewRequirement>>;
export type CheckRequirementStatus = Check<Same<Ipc.RequirementStatus, RequirementStatus>>;
export type CheckRequirementRow = Check<Same<Ipc.RequirementRow, RequirementRow>>;
export type CheckFileProblem = Check<Same<Ipc.FileProblem, FileProblem>>;
export type CheckRequirementsView = Check<Same<Ipc.RequirementsView, RequirementsView>>;
export type CheckCriterionCoverage = Check<Same<Ipc.CriterionCoverage, CriterionCoverage>>;
export type CheckLinkedTest = Check<Same<Ipc.LinkedTest, LinkedTest>>;
export type CheckLinkedAnomaly = Check<Same<Ipc.LinkedAnomaly, LinkedAnomaly>>;
export type CheckRequirementDetail = Check<Same<Ipc.RequirementDetail, RequirementDetail>>;
export type CheckRequirementsChange = Check<Same<Ipc.RequirementsChange, RequirementsChange>>;
export type CheckRequirementCovered = Check<Same<Ipc.RequirementCovered, RequirementCovered>>;
export type CheckDropRefusals = Check<Same<Ipc.DropRefusals, DropRefusals>>;
export type CheckRequirementRefusal = Check<Same<Ipc.RequirementRefusal, RequirementRefusal>>;
export type CheckCampaignRefusal = Check<Same<Ipc.CampaignRefusal, CampaignRefusal>>;
export type CheckPlanRefusal = Check<Same<Ipc.PlanRefusal, PlanRefusal>>;
export type CheckSelectionRefusal = Check<Same<Ipc.SelectionRefusal, SelectionRefusal>>;
export type CheckSelectionTarget = Check<Same<Ipc.SelectionTarget, SelectionTarget>>;
export type CheckRequirementChangeLine = Check<Same<Ipc.RequirementChangeLine, RequirementChangeLine>>;
export type CheckRequirementCheck = Check<Same<Ipc.RequirementCheck, RequirementCheck>>;
export type CheckCoverLink = Check<Same<Ipc.CoverLink, CoverLink>>;
export type CheckCoverCandidate = Check<Same<Ipc.CoverCandidate, CoverCandidate>>;
export type CheckTestCoverage = Check<Same<Ipc.TestCoverage, TestCoverage>>;
export type CheckTestProposalCriterion = Check<Same<Ipc.TestProposalCriterion, TestProposalCriterion>>;
export type CheckTestProposal = Check<Same<Ipc.TestProposal, TestProposal>>;
export type CheckNewCoveringTest = Check<Same<Ipc.NewCoveringTest, NewCoveringTest>>;
export type CheckCoverageRow = Check<Same<Ipc.CoverageRow, CoverageRow>>;
export type CheckCoverageCell = Check<Same<Ipc.CoverageCell, CoverageCell>>;
export type CheckKindCoverage = Check<Same<Ipc.KindCoverage, KindCoverage>>;
export type CheckCoverage = Check<Same<Ipc.Coverage, Coverage>>;
export type CheckImportRow = Check<Same<Ipc.ImportRow, ImportRow>>;
export type CheckImportPreview = Check<Same<Ipc.ImportPreview, ImportPreview>>;
export type CheckValidationsView = Check<Same<Ipc.ValidationsView, ValidationsView>>;
export type CheckValidationSummary = Check<Same<Ipc.ValidationSummary, ValidationSummary>>;
export type CheckNamedItem = Check<Same<Ipc.NamedItem, NamedItem>>;
export type CheckPlanSummary = Check<Same<Ipc.PlanSummary, PlanSummary>>;
export type CheckValidationView = Check<Same<Ipc.ValidationView, ValidationView>>;
export type CheckCampaignSummary = Check<Same<Ipc.CampaignSummary, CampaignSummary>>;
export type CheckCampaignSource = Check<Same<Ipc.CampaignSource, CampaignSource>>;
export type CheckEnvCount = Check<Same<Ipc.EnvCount, EnvCount>>;
export type CheckEnvResult = Check<Same<Ipc.EnvResult, EnvResult>>;
export type CheckMatrixCell = Check<Same<Ipc.MatrixCell, MatrixCell>>;
export type CheckMatrixRow = Check<Same<Ipc.MatrixRow, MatrixRow>>;
export type CheckValidationProposal = Check<Same<Ipc.ValidationProposal, ValidationProposal>>;
export type CheckCampaignView = Check<Same<Ipc.CampaignView, CampaignView>>;
export type CheckCampaignTest = Check<Same<Ipc.CampaignTest, CampaignTest>>;
export type CheckExecutionSummary = Check<Same<Ipc.ExecutionSummary, ExecutionSummary>>;
export type CheckEvolutionRow = Check<Same<Ipc.EvolutionRow, EvolutionRow>>;
export type CheckEvolution = Check<Same<Ipc.Evolution, Evolution>>;
export type CheckTestOutcome = Check<Same<Ipc.TestOutcome, TestOutcome>>;
export type CheckVerdict = Check<Same<Ipc.Verdict, Verdict>>;
export type CheckCampaignReport = Check<Same<Ipc.CampaignReport, CampaignReport>>;
export type CheckReportFailure = Check<Same<Ipc.ReportFailure, ReportFailure>>;
export type CheckReportFix = Check<Same<Ipc.ReportFix, ReportFix>>;
export type CheckPlanView = Check<Same<Ipc.PlanView, PlanView>>;
export type CheckPlanUse = Check<Same<Ipc.PlanUse, PlanUse>>;
export type CheckTestPlanDraft = Check<Same<Ipc.TestPlanDraft, TestPlanDraft>>;
export type CheckCampaignDraft = Check<Same<Ipc.CampaignDraft, CampaignDraft>>;
export type CheckNewCampaignSource = Check<Same<Ipc.NewCampaignSource, NewCampaignSource>>;
export type CheckCampaignProposal = Check<Same<Ipc.CampaignProposal, CampaignProposal>>;
export type CheckCampaignChoice = Check<Same<Ipc.CampaignChoice, CampaignChoice>>;
export type CheckCampaignProblem = Check<Same<Ipc.CampaignProblem, CampaignProblem>>;
export type CheckCampaignField = Check<Same<Ipc.CampaignField, CampaignField>>;
export type CheckCampaignEdit = Check<Same<Ipc.CampaignEdit, CampaignEdit>>;
export type CheckEnvExclusions = Check<Same<Ipc.EnvExclusions, EnvExclusions>>;
export type CheckEnvConclusion = Check<Same<Ipc.EnvConclusion, EnvConclusion>>;
export type CheckCampaignsChange = Check<Same<Ipc.CampaignsChange, CampaignsChange>>;
export type CheckSelectionAdded = Check<Same<Ipc.SelectionAdded, SelectionAdded>>;
export type CheckAnomalyStatus = Check<Same<Ipc.AnomalyStatus, AnomalyStatus>>;
export type CheckAnomalySeverity = Check<Same<Ipc.AnomalySeverity, AnomalySeverity>>;
export type CheckAnomalyCause = Check<Same<Ipc.AnomalyCause, AnomalyCause>>;
export type CheckAnomalyResolutionKind = Check<Same<Ipc.AnomalyResolutionKind, AnomalyResolutionKind>>;
export type CheckAnomalyOrigin = Check<Same<Ipc.AnomalyOrigin, AnomalyOrigin>>;
export type CheckAnomalyEventKind = Check<Same<Ipc.AnomalyEventKind, AnomalyEventKind>>;
export type CheckAnomalyEvent = Check<Same<Ipc.AnomalyEvent, AnomalyEvent>>;
export type CheckAnomalyReplay = Check<Same<Ipc.AnomalyReplay, AnomalyReplay>>;
export type CheckAnomalyResolution = Check<Same<Ipc.AnomalyResolution, AnomalyResolution>>;
export type CheckAnomaly = Check<Same<Ipc.Anomaly, Anomaly>>;
export type CheckAnomalyTicket = Check<Same<Ipc.AnomalyTicket, AnomalyTicket>>;
export type CheckTrackerKind = Check<Same<Ipc.TrackerKind, TrackerKind>>;
export type CheckStatusMapping = Check<Same<Ipc.StatusMapping, StatusMapping>>;
export type CheckTrackerConfig = Check<Same<Ipc.TrackerConfig, TrackerConfig>>;
export type CheckTrackerDefault = Check<Same<Ipc.TrackerDefault, TrackerDefault>>;
export type CheckTokenPlace = Check<Same<Ipc.TokenPlace, TokenPlace>>;
export type CheckTrackerView = Check<Same<Ipc.TrackerView, TrackerView>>;
export type CheckAnomalyDraft = Check<Same<Ipc.AnomalyDraft, AnomalyDraft>>;
export type CheckAnomalyVersionChoice = Check<Same<Ipc.AnomalyVersionChoice, AnomalyVersionChoice>>;
export type CheckOpenAnomaly = Check<Same<Ipc.OpenAnomaly, OpenAnomaly>>;
export type CheckNewAnomalyPlace = Check<Same<Ipc.NewAnomalyPlace, NewAnomalyPlace>>;
export type CheckAnomalyProposal = Check<Same<Ipc.AnomalyProposal, AnomalyProposal>>;
export type CheckAnomalySummary = Check<Same<Ipc.AnomalySummary, AnomalySummary>>;
export type CheckAnomalyEnvCount = Check<Same<Ipc.AnomalyEnvCount, AnomalyEnvCount>>;
export type CheckAnomalyVersionCount = Check<Same<Ipc.AnomalyVersionCount, AnomalyVersionCount>>;
export type CheckAnomalyProduct = Check<Same<Ipc.AnomalyProduct, AnomalyProduct>>;
export type CheckAnomaliesView = Check<Same<Ipc.AnomaliesView, AnomaliesView>>;
export type CheckAnomalyView = Check<Same<Ipc.AnomalyView, AnomalyView>>;
export type CheckAnomalyStatusChange = Check<Same<Ipc.AnomalyStatusChange, AnomalyStatusChange>>;
export type CheckExitCriterionKind = Check<Same<Ipc.ExitCriterionKind, ExitCriterionKind>>;
export type CheckExitCriterion = Check<Same<Ipc.ExitCriterion, ExitCriterion>>;
export type CheckExitCriteriaModel = Check<Same<Ipc.ExitCriteriaModel, ExitCriteriaModel>>;
export type CheckCriteriaSettings = Check<Same<Ipc.CriteriaSettings, CriteriaSettings>>;
export type CheckExitCriterionResult = Check<Same<Ipc.ExitCriterionResult, ExitCriterionResult>>;
export type CheckExitExecution = Check<Same<Ipc.ExitExecution, ExitExecution>>;
export type CheckDecisionKind = Check<Same<Ipc.DecisionKind, DecisionKind>>;
export type CheckReserve = Check<Same<Ipc.Reserve, Reserve>>;
export type CheckReserveView = Check<Same<Ipc.ReserveView, ReserveView>>;
export type CheckSignedPv = Check<Same<Ipc.SignedPv, SignedPv>>;
export type CheckDecisionRecord = Check<Same<Ipc.DecisionRecord, DecisionRecord>>;
export type CheckDecisionDraft = Check<Same<Ipc.DecisionDraft, DecisionDraft>>;
export type CheckExitView = Check<Same<Ipc.ExitView, ExitView>>;
export type CheckFailureCategory = Check<Same<Ipc.FailureCategory, FailureCategory>>;
export type CheckDashboardVersionState = Check<Same<Ipc.DashboardVersionState, DashboardVersionState>>;
export type CheckVersionCard = Check<Same<Ipc.VersionCard, VersionCard>>;
export type CheckProductCard = Check<Same<Ipc.ProductCard, ProductCard>>;
export type CheckActivity = Check<Same<Ipc.Activity, Activity>>;
export type CheckDashboardView = Check<Same<Ipc.DashboardView, DashboardView>>;
export type CheckEnvOutcome = Check<Same<Ipc.EnvOutcome, EnvOutcome>>;
export type CheckEnvState = Check<Same<Ipc.EnvState, EnvState>>;
export type CheckVersionRow = Check<Same<Ipc.VersionRow, VersionRow>>;
export type CheckProductDashboard = Check<Same<Ipc.ProductDashboard, ProductDashboard>>;
export type CheckDashboardExecution = Check<Same<Ipc.DashboardExecution, DashboardExecution>>;
export type CheckTrendPoint = Check<Same<Ipc.TrendPoint, TrendPoint>>;
export type CheckCategoryCount = Check<Same<Ipc.CategoryCount, CategoryCount>>;
export type CheckFlaky = Check<Same<Ipc.Flaky, Flaky>>;
export type CheckKindShare = Check<Same<Ipc.KindShare, KindShare>>;
export type CheckRequirementsShare = Check<Same<Ipc.RequirementsShare, RequirementsShare>>;
export type CheckContextContract = Check<Same<Ipc.ContextContract, ContextContract>>;
export type CheckDashboardContext = Check<Same<Ipc.DashboardContext, DashboardContext>>;
export type CheckDashboardAnomaly = Check<Same<Ipc.DashboardAnomaly, DashboardAnomaly>>;
export type CheckHistoryPoint = Check<Same<Ipc.HistoryPoint, HistoryPoint>>;
export type CheckFailureRow = Check<Same<Ipc.FailureRow, FailureRow>>;
export type CheckVersionDashboard = Check<Same<Ipc.VersionDashboard, VersionDashboard>>;
export type CheckDashboardTarget = Check<Same<Ipc.DashboardTarget, DashboardTarget>>;
export type CheckDashboardFormat = Check<Same<Ipc.DashboardFormat, DashboardFormat>>;
export type CheckEndpointChangeKind = Check<Same<Ipc.EndpointChangeKind, EndpointChangeKind>>;
export type CheckEndpointChange = Check<Same<Ipc.EndpointChange, EndpointChange>>;
export type CheckContractComparison = Check<Same<Ipc.ContractComparison, ContractComparison>>;
export type CheckReviewCauseKind = Check<Same<Ipc.ReviewCauseKind, ReviewCauseKind>>;
export type CheckReviewTest = Check<Same<Ipc.ReviewTest, ReviewTest>>;
export type CheckReviewCause = Check<Same<Ipc.ReviewCause, ReviewCause>>;
export type CheckReviewView = Check<Same<Ipc.ReviewView, ReviewView>>;
export type CheckReviewChange = Check<Same<Ipc.ReviewChange, ReviewChange>>;
export type CheckAgentEffort = Check<Same<Ipc.AgentEffort, AgentEffort>>;
export type CheckAgentKeyPlace = Check<Same<Ipc.AgentKeyPlace, AgentKeyPlace>>;
export type CheckAgentModel = Check<Same<Ipc.AgentModel, AgentModel>>;
export type CheckAgentPrefs = Check<Same<Ipc.AgentPrefs, AgentPrefs>>;
export type CheckAgentView = Check<Same<Ipc.AgentView, AgentView>>;
export type CheckProposedAssertion = Check<Same<Ipc.ProposedAssertion, ProposedAssertion>>;
export type CheckProposedExtraction = Check<Same<Ipc.ProposedExtraction, ProposedExtraction>>;
export type CheckProposedStep = Check<Same<Ipc.ProposedStep, ProposedStep>>;
export type CheckProposal = Check<Same<Ipc.Proposal, Proposal>>;
export type CheckProposalGroup = Check<Same<Ipc.ProposalGroup, ProposalGroup>>;
export type CheckGenerationSource = Check<Same<Ipc.GenerationSource, GenerationSource>>;
export type CheckGeneration = Check<Same<Ipc.Generation, Generation>>;
export type CheckAgentCreated = Check<Same<Ipc.AgentCreated, AgentCreated>>;
export type CheckAnalysisCategory = Check<Same<Ipc.AnalysisCategory, AnalysisCategory>>;
export type CheckAnalysisConfidence = Check<Same<Ipc.AnalysisConfidence, AnalysisConfidence>>;
export type CheckAnalysisSuggestionKind = Check<Same<Ipc.AnalysisSuggestionKind, AnalysisSuggestionKind>>;
export type CheckAnalysisSuggestion = Check<Same<Ipc.AnalysisSuggestion, AnalysisSuggestion>>;
export type CheckAnalysis = Check<Same<Ipc.Analysis, Analysis>>;
export type CheckQualityCriterionId = Check<Same<Ipc.QualityCriterionId, QualityCriterionId>>;
export type CheckQualityMark = Check<Same<Ipc.QualityMark, QualityMark>>;
export type CheckQualityAction = Check<Same<Ipc.QualityAction, QualityAction>>;
export type CheckQualityCriterion = Check<Same<Ipc.QualityCriterion, QualityCriterion>>;
export type CheckTestQuality = Check<Same<Ipc.TestQuality, TestQuality>>;
export type CheckFolderQuality = Check<Same<Ipc.FolderQuality, FolderQuality>>;
export type CheckSecurityCheckKind = Check<Same<Ipc.SecurityCheckKind, SecurityCheckKind>>;
export type CheckSecuritySeverity = Check<Same<Ipc.SecuritySeverity, SecuritySeverity>>;
export type CheckSecurityMark = Check<Same<Ipc.SecurityMark, SecurityMark>>;
export type CheckSecurityKindPlan = Check<Same<Ipc.SecurityKindPlan, SecurityKindPlan>>;
export type CheckSecurityExchange = Check<Same<Ipc.SecurityExchange, SecurityExchange>>;
export type CheckSecurityResult = Check<Same<Ipc.SecurityResult, SecurityResult>>;
export type CheckSecurityReport = Check<Same<Ipc.SecurityReport, SecurityReport>>;
export type CheckSecurityPlan = Check<Same<Ipc.SecurityPlan, SecurityPlan>>;
export type CheckLoadProfile = Check<Same<Ipc.LoadProfile, LoadProfile>>;
export type CheckLoadThresholds = Check<Same<Ipc.LoadThresholds, LoadThresholds>>;
export type CheckLoadSettings = Check<Same<Ipc.LoadSettings, LoadSettings>>;
export type CheckLoadState = Check<Same<Ipc.LoadState, LoadState>>;
export type CheckLoadThresholdKind = Check<Same<Ipc.LoadThresholdKind, LoadThresholdKind>>;
export type CheckLoadThresholdResult = Check<Same<Ipc.LoadThresholdResult, LoadThresholdResult>>;
export type CheckLoadSecond = Check<Same<Ipc.LoadSecond, LoadSecond>>;
export type CheckLoadStepStats = Check<Same<Ipc.LoadStepStats, LoadStepStats>>;
export type CheckLoadReport = Check<Same<Ipc.LoadReport, LoadReport>>;
export type CheckLoadPlan = Check<Same<Ipc.LoadPlan, LoadPlan>>;

// Sans homologue généré (écrits seulement côté interface) :
// - CommandName
// - ProjectCreateInput
// - EnvironmentColor
// - RequestStatuses
