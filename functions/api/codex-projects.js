import {
  readBoard, writeBoard, readBody,
  jsonResponse, errorResponse,
  normalizeCodexProjectInput
} from '../_utils.js';

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestGet({ env }) {
  const board = await readBoard(env);
  return jsonResponse({ codexProjects: board.codexProjects });
}

export async function onRequestPost({ env, request }) {
  const board = await readBoard(env);
  const payload = await readBody(request);
  const normalized = normalizeCodexProjectInput(payload);

  if (normalized.error) return errorResponse(normalized.error);

  board.codexProjects.unshift(normalized.project);
  await writeBoard(env, board);
  return jsonResponse({ project: normalized.project }, 201);
}
