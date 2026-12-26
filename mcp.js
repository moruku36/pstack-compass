import { once } from "node:events";
import { createParameters, evaluateChecklist, formatChecklist } from "./core.js";

export const VERSION = "0.4.0";
/** Upper bound for one input document or one wire line. */
export const MAX_BYTES = 1024 * 1024;

const PROTOCOL_VERSION = "2025-06-18";
const TOOL_NAME = "pstack_checklist";
const TOOL_DESCRIPTION =
  "Organizes self-reported checklist statuses for one work stage and suggests the next step. " +
  "It runs no tests or reviews and approves nothing.";

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const UNKNOWN_METHOD = -32601;
const INVALID_PARAMS = -32602;
const NOT_READY = -32002;

const ERROR_MESSAGES = {
  [PARSE_ERROR]: "Parse error",
  [INVALID_REQUEST]: "Invalid request",
  [UNKNOWN_METHOD]: "Method not found",
  [INVALID_PARAMS]: "Invalid params",
  [NOT_READY]: "Server not initialized",
};

const METHODS = ["ping", "initialize", "tools/list", "tools/call"];

const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isId = (value) => typeof value === "string" || Number.isSafeInteger(value);
const fail = (code) => ({ error: { code, message: ERROR_MESSAGES[code] } });
const envelope = (id, outcome) => ({ jsonrpc: "2.0", id, ...outcome });

function validParams(params) {
  if (params === undefined) return true;
  if (!isObject(params)) return false;
  const meta = own(params, "_meta");
  return meta === undefined || isObject(meta);
}

function validInitialize(params) {
  const version = own(params, "protocolVersion");
  const client = own(params, "clientInfo");
  return (
    typeof version === "string" &&
    version !== "" &&
    isObject(own(params, "capabilities")) &&
    isObject(client) &&
    typeof own(client, "name") === "string" &&
    typeof own(client, "version") === "string"
  );
}

function listTools(params) {
  const cursor = own(params, "cursor");
  if (cursor !== undefined && typeof cursor !== "string") return fail(INVALID_PARAMS);
  const tool = { name: TOOL_NAME, description: TOOL_DESCRIPTION, inputSchema: createParameters() };
  return { result: { tools: [tool] } };
}

function callTool(params) {
  if (own(params, "name") !== TOOL_NAME) return fail(INVALID_PARAMS);
  const args = own(params, "arguments");
  try {
    return {
      result: {
        content: [{ type: "text", text: formatChecklist(args) }],
        structuredContent: evaluateChecklist(args),
      },
    };
  } catch {
    return fail(INVALID_PARAMS);
  }
}

/** Creates one session: a function from a parsed message to its response, or undefined for silence. */
export function createSession() {
  let phase = "cold";

  function answer(method, suppliedParams) {
    if (!METHODS.includes(method)) return fail(UNKNOWN_METHOD);
    if (method === "initialize" && phase !== "cold") return fail(INVALID_REQUEST);
    if (method.startsWith("tools/") && phase !== "ready") return fail(NOT_READY);
    if (!validParams(suppliedParams)) return fail(INVALID_PARAMS);

    const params = suppliedParams ?? {};
    if (method === "ping") return { result: {} };
    if (method === "tools/list") return listTools(params);
    if (method === "tools/call") return callTool(params);

    if (!validInitialize(params)) return fail(INVALID_PARAMS);
    phase = "wait";
    return {
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "pstack-compass", version: VERSION },
      },
    };
  }

  return function handle(message) {
    if (!isObject(message)) return envelope(null, fail(INVALID_REQUEST));

    const id = own(message, "id");
    const method = own(message, "method");
    const params = own(message, "params");
    const replyId = isId(id) ? id : null;

    if (own(message, "jsonrpc") !== "2.0") return envelope(replyId, fail(INVALID_REQUEST));

    const isResponse =
      method === undefined && Object.hasOwn(message, "result") !== Object.hasOwn(message, "error");
    if (isResponse) return undefined;

    if (typeof method !== "string" || (id !== undefined && !isId(id))) {
      return envelope(replyId, fail(INVALID_REQUEST));
    }
    if (id === undefined) {
      if (method === "notifications/initialized" && phase === "wait" && validParams(params)) {
        phase = "ready";
      }
      return undefined;
    }
    return envelope(id, answer(method, params));
  };
}

/** Parses strict UTF-8 JSON bytes. Throws on invalid input. */
export function parseJson(bytes) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

/** Writes text and waits while the reader is slower than the writer. */
export async function send(output, text) {
  if (!output.write(text)) await once(output, "drain");
}

/** Yields each LF-terminated line and any unterminated last line; null marks an oversized one. */
async function* readLines(input) {
  let parts = [];
  let size = 0;
  const take = () => {
    const line = size > MAX_BYTES ? null : Buffer.concat(parts);
    parts = [];
    size = 0;
    return line;
  };

  for await (const chunk of input) {
    let start = 0;
    while (start < chunk.length) {
      const lineFeed = chunk.indexOf(0x0a, start);
      const end = lineFeed === -1 ? chunk.length : lineFeed;
      size += end - start;
      if (size > MAX_BYTES) parts = [];
      else parts.push(chunk.subarray(start, end));
      if (lineFeed !== -1) yield take();
      start = end + 1;
    }
  }
  if (size > 0) yield take();
}

function respond(handle, line) {
  if (line === null) return envelope(null, fail(INVALID_REQUEST));
  let message;
  try {
    message = parseJson(line);
  } catch {
    return envelope(null, fail(PARSE_ERROR));
  }
  return handle(message);
}

/** Serves one session in order until the input ends. */
export async function serve(input, output) {
  const handle = createSession();
  for await (const line of readLines(input)) {
    const response = respond(handle, line);
    if (response !== undefined) await send(output, `${JSON.stringify(response)}\n`);
  }
}
