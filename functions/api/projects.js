import {
  readBoard, writeBoard, readBody,
  jsonResponse, errorResponse,
  normalizeProjectInput, getNextJobNumberValue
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
  return jsonResponse(board);
}

export async function onRequestPost({ env, request }) {
  const board = await readBoard(env);
  const payload = await readBody(request);
  const nextJobNumber = String(getNextJobNumberValue(board.projects, board.nextJobNumber));
  const normalized = normalizeProjectInput(payload, undefined, {
    defaultJobNumber: nextJobNumber,
    existingProjects: board.projects
  });

  if (normalized.error) return errorResponse(normalized.error);

  board.projects.unshift(normalized.project);
  board.nextJobNumber = getNextJobNumberValue(board.projects, Number.parseInt(nextJobNumber, 10) + 1);
  await writeBoard(env, board);
  return jsonResponse({ project: normalized.project }, 201);
}
