// Unified Backend API Client
// Calls our local SQLite FTS5 HTTP API (works in both browser preview & standalone desktop mode)
// and seamlessly routes to Tauri invoke() when bundled inside Tauri 2.

import type {
  AiAnswer,
  BlueprintResult,
  DashboardPayload,
  EntityType,
  ModInfo,
  PlannerResult,
  ProductionGraph,
  Profile,
  ProfileDiff,
  SearchHit,
  SnapshotRecord,
} from '../types/knowledge';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  dashboard: (profileId?: string) =>
    apiFetch<DashboardPayload>(`/api/dashboard${profileId ? `?profile_id=${encodeURIComponent(profileId)}` : ''}`),

  profiles: () => apiFetch<Profile[]>('/api/profiles'),

  createProfile: (payload: { name: string; factorio_version: string; description: string; clone_from?: string }) =>
    apiFetch<{ id: string; ok: boolean }>('/api/profiles', { method: 'POST', body: JSON.stringify(payload) }),

  switchProfile: (profileId: string) =>
    apiFetch<{ ok: boolean }>('/api/profiles/switch', { method: 'POST', body: JSON.stringify({ profile_id: profileId }) }),

  deleteProfile: (profileId: string) =>
    apiFetch<{ ok: boolean }>(`/api/profiles/${encodeURIComponent(profileId)}`, { method: 'DELETE' }),

  search: (profileId: string, q: string, type: string = 'all', limit = 60) =>
    apiFetch<SearchHit[]>(
      `/api/search?profile_id=${encodeURIComponent(profileId)}&q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}&limit=${limit}`
    ),

  reverseSearch: (profileId: string, mode: string, value: string) =>
    apiFetch<SearchHit[]>(
      `/api/reverse-search?profile_id=${encodeURIComponent(profileId)}&mode=${encodeURIComponent(mode)}&value=${encodeURIComponent(value)}`
    ),

  catalog: (profileId: string, type: EntityType, q = '', mod = '') =>
    apiFetch<{ items: any[]; mods: string[]; total: number }>(
      `/api/catalog?profile_id=${encodeURIComponent(profileId)}&type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}&mod=${encodeURIComponent(mod)}`
    ),

  entity: (profileId: string, type: EntityType, id: string) =>
    apiFetch<any>(
      `/api/entity/${encodeURIComponent(type)}/${encodeURIComponent(id)}?profile_id=${encodeURIComponent(profileId)}`
    ),

  graph: (payload: {
    profile_id: string;
    root_id: string;
    direction: 'upstream' | 'downstream';
    max_depth: number;
    recipe_overrides: Record<string, string>;
  }) => apiFetch<ProductionGraph>('/api/graph', { method: 'POST', body: JSON.stringify(payload) }),

  plan: (payload: {
    profile_id: string;
    target_item: string;
    target_rate_per_min: number;
    recipe_overrides: Record<string, string>;
    building_overrides: Record<string, string>;
    speed_bonus: number;
    productivity_bonus: number;
  }) => apiFetch<PlannerResult>('/api/planner', { method: 'POST', body: JSON.stringify(payload) }),

  autoFactory: (payload: {
    profile_id: string;
    target_item: string;
    target_rate_per_min: number;
    priority: 'balanced' | 'min_raw' | 'min_power' | 'min_buildings' | 'max_speed';
    max_module_tier: number;
    allow_beacons: boolean;
    allow_productivity: boolean;
    allow_oil: boolean;
    vanilla_only: boolean;
  }) => apiFetch<any>('/api/autofactory/build', { method: 'POST', body: JSON.stringify(payload) }),

  optimizeResource: (payload: {
    profile_id: string;
    target_resource: string;
    target_rate_per_min: number;
    priority: 'balanced' | 'min_raw' | 'min_power' | 'min_buildings' | 'max_speed';
    max_module_tier: number;
    allow_beacons: boolean;
    allow_productivity: boolean;
    allow_oil: boolean;
    vanilla_only: boolean;
  }) => apiFetch<any>('/api/optimize-resource', { method: 'POST', body: JSON.stringify(payload) }),

  generateBlueprint: (payload: {
    profile_id: string;
    recipe_id: string;
    target_rate_per_min: number;
    strategy: 'compact' | 'eco' | 'beaconed';
    module_tier: number;
    building_id?: string | null;
    label?: string | null;
  }) => apiFetch<BlueprintResult>('/api/blueprint/generate', { method: 'POST', body: JSON.stringify(payload) }),

  decodeBlueprint: (blueprint_string: string) =>
    apiFetch<any>('/api/blueprint/decode', { method: 'POST', body: JSON.stringify({ blueprint_string }) }),

  previewBlueprintString: (blueprint_string: string, profileId?: string, bookIndex = 0) =>
    apiFetch<any>('/api/blueprint/preview', {
      method: 'POST',
      body: JSON.stringify({ blueprint_string, profile_id: profileId, book_index: bookIndex }),
    }),

  blueprintLibrary: (params?: { q?: string; category?: string; only_books?: boolean; parent_book?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.category) sp.set('category', params.category);
    if (params?.only_books) sp.set('only_books', 'true');
    if (params?.parent_book) sp.set('parent_book', params.parent_book);
    return apiFetch<{ items: any[]; categories: Array<{ category: string; count: number }>; total: number }>(
      `/api/blueprints/library?${sp.toString()}`
    );
  },

  blueprintLibraryItem: (id: string) =>
    apiFetch<any>(`/api/blueprints/library/${encodeURIComponent(id)}`),

  blueprintLibraryPreview: (id: string, bookIndex = 0, profileId?: string) =>
    apiFetch<any>(
      `/api/blueprints/library/${encodeURIComponent(id)}/preview?book_index=${bookIndex}${profileId ? `&profile_id=${encodeURIComponent(profileId)}` : ''}`
    ),

  saveCustomBlueprint: (payload: { title: string; category?: string; description?: string; blueprint_string: string }) =>
    apiFetch<any>('/api/blueprints/library', { method: 'POST', body: JSON.stringify(payload) }),

  deleteLibraryBlueprint: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/blueprints/library/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  chainBlueprint: (payload: { profile_id: string; target_item: string; target_rate_per_min: number; max_stages: number }) =>
    apiFetch<any>('/api/blueprint/chain', { method: 'POST', body: JSON.stringify(payload) }),

  upgradeBlueprint: (payload: { profile_id?: string; blueprint_string: string; belt_tier?: string; assembler_tier?: string; furnace_tier?: string; inserter_tier?: string }) =>
    apiFetch<any>('/api/blueprint/upgrade', { method: 'POST', body: JSON.stringify(payload) }),

  buildBlueprintBook: (payload: { title: string; description?: string; items: Array<{ title?: string; blueprint_string: string }> }) =>
    apiFetch<{ blueprint_string: string; title: string; count: number }>('/api/blueprint/build-book', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkBlueprintCompatibility: (blueprint_string: string, profile_id?: string) =>
    apiFetch<any>('/api/blueprint/compatibility', {
      method: 'POST',
      body: JSON.stringify({ blueprint_string, profile_id }),
    }),

  generateUpgradePlanner: (payload: {
    belt_tier?: string;
    assembler_tier?: string;
    furnace_tier?: string;
    inserter_tier?: string;
    label?: string;
  }) => apiFetch<{ blueprint_string: string; mapper_count: number; mappers: any[] }>('/api/blueprint/upgrade-planner', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  techTree: (profileId: string, target = '', science = '') =>
    apiFetch<any>(`/api/tech-tree?profile_id=${encodeURIComponent(profileId)}&target=${encodeURIComponent(target)}&science=${encodeURIComponent(science)}`),

  oilBalance: (payload: any) =>
    apiFetch<any>('/api/oil-balance', { method: 'POST', body: JSON.stringify(payload) }),

  uraniumBalance: (payload: any) =>
    apiFetch<any>('/api/uranium-balance', { method: 'POST', body: JSON.stringify(payload) }),

  powerCalc: (targetMw: number) =>
    apiFetch<any>('/api/power-calc', { method: 'POST', body: JSON.stringify({ target_mw: targetMw }) }),

  listPlans: (profileId: string) =>
    apiFetch<any[]>(`/api/plans?profile_id=${encodeURIComponent(profileId)}`),

  savePlan: (payload: { profile_id: string; title: string; target_item: string; target_rate_per_min: number; plan: any; notes?: string }) =>
    apiFetch<{ id: string; ok: boolean }>('/api/plans', { method: 'POST', body: JSON.stringify(payload) }),

  updatePlan: (id: string, patch: { checklist?: Record<string, boolean>; notes?: string; title?: string }) =>
    apiFetch<{ ok: boolean }>(`/api/plans/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),

  deletePlan: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/plans/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  exporterStatus: () => apiFetch<any>('/api/exporter/status'),

  installExporter: () => apiFetch<any>('/api/exporter/install', { method: 'POST' }),

  importExporterOutput: (profileId: string) =>
    apiFetch<any>(`/api/exporter/import-output?profile_id=${encodeURIComponent(profileId)}`, { method: 'POST' }),

  mods: (profileId: string) =>
    apiFetch<ModInfo[]>(`/api/mods?profile_id=${encodeURIComponent(profileId)}`),

  portalSearch: (q: string) =>
    apiFetch<any>(`/api/mods/portal/search?q=${encodeURIComponent(q)}`),

  reseed: () =>
    apiFetch<{ ok: boolean; integrity: string }>('/api/mods/reseed', { method: 'POST' }),

  importJson: (profileId: string, label: string, dataset: any) =>
    apiFetch<{ ok: boolean }>('/api/mods/import-json', {
      method: 'POST',
      body: JSON.stringify({ profile_id: profileId, label, dataset }),
    }),

  compare: (left: string, right: string) =>
    apiFetch<ProfileDiff>(`/api/compare?left=${encodeURIComponent(left)}&right=${encodeURIComponent(right)}`),

  snapshots: () => apiFetch<SnapshotRecord[]>('/api/snapshots'),

  createSnapshot: (profileId: string, label: string, reason = 'manual') =>
    apiFetch<SnapshotRecord>('/api/snapshots', {
      method: 'POST',
      body: JSON.stringify({ profile_id: profileId, label, reason }),
    }),

  rollbackSnapshot: (snapshotId: string) =>
    apiFetch<{ ok: boolean; restored: string; integrity: string }>('/api/snapshots/rollback', {
      method: 'POST',
      body: JSON.stringify({ snapshot_id: snapshotId }),
    }),

  integrity: () =>
    apiFetch<{ status: string; db_path: string; size_bytes: number }>('/api/integrity'),

  aiStatus: () =>
    apiFetch<{ available: boolean; models: string[]; url: string; offline_mode: boolean }>('/api/ai/status'),

  askAi: (payload: { profile_id: string; question: string; ollama_url?: string; model?: string }) =>
    apiFetch<AiAnswer>('/api/ai/ask', { method: 'POST', body: JSON.stringify(payload) }),

  settings: () => apiFetch<Record<string, string>>('/api/settings'),

  saveSettings: (patch: Record<string, string>) =>
    apiFetch<Record<string, string>>('/api/settings', { method: 'POST', body: JSON.stringify(patch) }),
};
