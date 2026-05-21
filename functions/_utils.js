import { randomUUID } from 'crypto';

export const STATUS_OPTIONS = new Set(['Not Started', 'In Progress', 'Waiting', 'Done']);
export const PRIORITY_OPTIONS = new Set(['High', 'Medium', 'Low']);
export const FIRST_JOB_NUMBER = 101;
export const BOARD_KEY = 'board';
export const DEFAULT_SETTINGS = { gatewayPort: '3000' };

export function cors(response) {
  response.headers.set('Access-Control-Allow-Origin', '*');
  response.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return response;
}

export function jsonResponse(data, status = 200) {
  return cors(new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  }));
}

export function errorResponse(message, status = 400) {
  return jsonResponse({ error: message }, status);
}

export async function readBody(request) {
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error('Invalid JSON body.');
  }
}

export async function readBoard(env) {
  const raw = await env.BOARD.get(BOARD_KEY);

  if (!raw) {
    return { projects: [], codexProjects: [], settings: DEFAULT_SETTINGS, nextJobNumber: FIRST_JOB_NUMBER };
  }

  try {
    const parsed = JSON.parse(raw);

    if (!parsed || !Array.isArray(parsed.projects)) {
      return { projects: [], codexProjects: [], settings: DEFAULT_SETTINGS, nextJobNumber: FIRST_JOB_NUMBER };
    }

    const shouldRenumber = parsePositiveInteger(parsed.nextJobNumber) === null;
    const projects = hydrateStoredProjects(parsed.projects, shouldRenumber);
    const codexProjects = seedCodexProjects(projects, Array.isArray(parsed.codexProjects) ? parsed.codexProjects : []);

    return {
      projects,
      codexProjects,
      settings: normalizeSettings(parsed.settings),
      nextJobNumber: getNextJobNumber(projects, parsed.nextJobNumber ?? FIRST_JOB_NUMBER)
    };
  } catch {
    return { projects: [], codexProjects: [], settings: DEFAULT_SETTINGS, nextJobNumber: FIRST_JOB_NUMBER };
  }
}

export async function writeBoard(env, board) {
  const projects = hydrateStoredProjects(Array.isArray(board.projects) ? board.projects : []);
  const codexProjects = seedCodexProjects(projects, Array.isArray(board.codexProjects) ? board.codexProjects : []);
  const data = {
    projects,
    codexProjects,
    settings: normalizeSettings(board.settings),
    nextJobNumber: getNextJobNumber(projects, board.nextJobNumber ?? FIRST_JOB_NUMBER)
  };
  await env.BOARD.put(BOARD_KEY, JSON.stringify(data));
  return data;
}

export function parsePositiveInteger(value) {
  const n = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isInteger(n) && n >= FIRST_JOB_NUMBER ? n : null;
}

function getNextJobNumber(projects = [], startingFrom = FIRST_JOB_NUMBER) {
  const highest = projects.reduce((max, p) => {
    const n = parsePositiveInteger(p?.jobNumber);
    return n !== null && n > max ? n : max;
  }, FIRST_JOB_NUMBER - 1);

  const fromCounter = parsePositiveInteger(startingFrom) ?? FIRST_JOB_NUMBER;
  return Math.max(fromCounter, highest + 1);
}

function hydrateStoredProjects(projects = [], forceSequential = false) {
  let next = FIRST_JOB_NUMBER;
  const used = new Set();

  return projects.map((project) => {
    let n = forceSequential ? null : parsePositiveInteger(project?.jobNumber);

    if (n === null || used.has(String(n))) {
      while (used.has(String(next))) next++;
      n = next;
    }

    used.add(String(n));
    next = Math.max(next, n + 1);
    return { ...project, jobNumber: String(n) };
  });
}

function seedCodexProjects(projects = [], codexProjects = []) {
  const existingSourceIds = new Set(codexProjects.map((p) => sanitizeText(p?.sourceProjectId, '')).filter(Boolean));
  const existingTitles = new Set(codexProjects.map((p) => sanitizeText(p?.title, '').toLowerCase()).filter(Boolean));

  const seeded = projects
    .filter((p) => {
      const id = sanitizeText(p?.id, '');
      const title = sanitizeText(p?.title, '').toLowerCase();
      return id && !existingSourceIds.has(id) && title && !existingTitles.has(title);
    })
    .map((p) => ({
      id: `codex-${randomUUID()}`,
      sourceProjectId: p.id,
      title: sanitizeText(p.title, 'Untitled Project'),
      workDirectory: sanitizeText(p.workDirectory, ''),
      notes: sanitizeText(p.notes, ''),
      createdAt: p.createdAt ?? new Date().toISOString(),
      updatedAt: p.updatedAt ?? new Date().toISOString()
    }));

  return [...codexProjects, ...seeded];
}

export function sanitizeText(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback;
}

export function normalizeSettings(input) {
  const n = Number.parseInt(String(input?.gatewayPort ?? DEFAULT_SETTINGS.gatewayPort).trim(), 10);
  return { gatewayPort: Number.isInteger(n) && n >= 1 && n <= 65535 ? String(n) : DEFAULT_SETTINGS.gatewayPort };
}

export function normalizeRank(value, fallback = '') {
  if (value === null || value === undefined || value === '') return fallback;
  const s = String(value).trim();
  if (!s) return fallback;
  const n = Number.parseInt(s, 10);
  return Number.isInteger(n) && n >= 1 ? String(n) : fallback;
}

export function normalizeRequiredItems(value, fallback = []) {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\r?\n/)
      : fallback;

  return list.map((item) => {
    if (typeof item === 'string') {
      return { id: `task-${randomUUID()}`, text: item.trim(), done: false };
    }
    const text = sanitizeText(item?.text, '');
    if (!text) return null;
    return { id: sanitizeText(item.id, `task-${randomUUID()}`), text, done: Boolean(item.done) };
  }).filter(Boolean);
}

export function normalizeJobNumber(value, fallback = '') {
  const s = String(value ?? '').trim();
  if (!s) return { jobNumber: fallback };
  const n = parsePositiveInteger(s);
  if (n === null) return { error: `Job number must be ${FIRST_JOB_NUMBER} or higher.` };
  return { jobNumber: String(n) };
}

export function normalizeProjectInput(input, existingProject, options = {}) {
  const title = sanitizeText(input?.title, existingProject?.title ?? '');
  if (!title) return { error: 'Project name is required.' };

  const status = STATUS_OPTIONS.has(input?.status) ? input.status : existingProject?.status ?? 'Not Started';
  const priority = PRIORITY_OPTIONS.has(input?.priority) ? input.priority : existingProject?.priority ?? 'Medium';
  const now = new Date().toISOString();
  const rank = normalizeRank(input?.rank, existingProject?.rank ?? '');
  const normalizedJobNumber = normalizeJobNumber(
    input?.jobNumber,
    existingProject?.jobNumber ?? options.defaultJobNumber ?? String(FIRST_JOB_NUMBER)
  );

  if (normalizedJobNumber.error) return { error: normalizedJobNumber.error };

  const jobNumber = normalizedJobNumber.jobNumber;
  const duplicate = (options.existingProjects ?? []).find(
    (p) => p.id !== existingProject?.id && String(p.jobNumber || '') === jobNumber
  );

  if (duplicate) return { error: `Job number ${jobNumber} is already in use.` };

  return {
    project: {
      id: sanitizeText(input?.id, existingProject?.id ?? `project-${randomUUID()}`),
      jobNumber,
      rank,
      title,
      devTarget: typeof input?.devTarget === 'string' ? input.devTarget.trim() : existingProject?.devTarget ?? '',
      workDirectory: typeof input?.workDirectory === 'string' ? input.workDirectory.trim() : existingProject?.workDirectory ?? '',
      notes: typeof input?.notes === 'string' ? input.notes.trim() : existingProject?.notes ?? '',
      status,
      priority,
      requiredItems: normalizeRequiredItems(input?.requiredItems, existingProject?.requiredItems ?? []),
      createdAt: existingProject?.createdAt ?? now,
      updatedAt: now
    }
  };
}

export function normalizeCodexProjectInput(input, existingProject) {
  const title = sanitizeText(input?.title, existingProject?.title ?? '');
  if (!title) return { error: 'Codex project name is required.' };

  const now = new Date().toISOString();

  return {
    project: {
      id: sanitizeText(input?.id, existingProject?.id ?? `codex-${randomUUID()}`),
      title,
      workDirectory: typeof input?.workDirectory === 'string' ? input.workDirectory.trim() : existingProject?.workDirectory ?? '',
      notes: typeof input?.notes === 'string' ? input.notes.trim() : existingProject?.notes ?? '',
      createdAt: existingProject?.createdAt ?? now,
      updatedAt: now
    }
  };
}

export function getNextJobNumberValue(projects = [], startingFrom = FIRST_JOB_NUMBER) {
  const highest = projects.reduce((max, p) => {
    const n = parsePositiveInteger(p?.jobNumber);
    return n !== null && n > max ? n : max;
  }, FIRST_JOB_NUMBER - 1);

  const fromCounter = parsePositiveInteger(startingFrom) ?? FIRST_JOB_NUMBER;
  return Math.max(fromCounter, highest + 1);
}
