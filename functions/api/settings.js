import {
  readBoard, writeBoard, readBody,
  jsonResponse, errorResponse,
  normalizeSettings
} from '../_utils.js';

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestGet({ env }) {
  const board = await readBoard(env);
  return jsonResponse({ settings: board.settings });
}

export async function onRequestPut({ env, request }) {
  const board = await readBoard(env);
  const payload = await readBody(request);
  board.settings = normalizeSettings(payload);
  await writeBoard(env, board);
  return jsonResponse({ settings: board.settings });
}
