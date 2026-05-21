import {
  readBoard, writeBoard, readBody,
  jsonResponse, errorResponse,
  normalizeProjectInput
} from '../../_utils.js';

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestPut({ env, request, params }) {
  const projectId = decodeURIComponent(params.id);
  const board = await readBoard(env);
  const projectIndex = board.projects.findIndex((p) => p.id === projectId);

  if (projectIndex === -1) return errorResponse('Project not found.', 404);

  const payload = await readBody(request);
  const normalized = normalizeProjectInput(payload, board.projects[projectIndex], {
    existingProjects: board.projects
  });

  if (normalized.error) return errorResponse(normalized.error);

  board.projects[projectIndex] = normalized.project;
  await writeBoard(env, board);
  return jsonResponse({ project: normalized.project });
}

export async function onRequestDelete({ env, params }) {
  const projectId = decodeURIComponent(params.id);
  const board = await readBoard(env);
  const projectIndex = board.projects.findIndex((p) => p.id === projectId);

  if (projectIndex === -1) return errorResponse('Project not found.', 404);

  const [removed] = board.projects.splice(projectIndex, 1);
  await writeBoard(env, board);
  return jsonResponse({ project: removed });
}
