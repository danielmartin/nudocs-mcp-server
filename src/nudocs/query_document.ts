import fetch, {type RequestInit} from "node-fetch";
import {getEnvironment, type ParsedEnvironment} from "../mcp/environment.js";
import {DocumentQueryRequestSchema, QueryTypeSchema, type DocumentQueryRequest} from "./document_tool_contracts.js";
import buildApiUrl from "./build_api_url.js";
import {z} from "zod";

type JsonResponseLike = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

type FetchLike = (url: string, init?: RequestInit) => Promise<JsonResponseLike>;

export type QueryDocumentDependencies = {
  fetchImpl?: FetchLike;
  getEnvironmentImpl?: () => ParsedEnvironment;
};

export class NudocsApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(input: {status: number; message: string; code?: string; details?: unknown}) {
    super(input.message);
    this.name = "NudocsApiError";
    this.status = input.status;
    this.code = input.code;
    this.details = input.details;
  }
}

const QueryDocumentResponseSchema = z.object({
  success: z.literal(true),
  queryType: QueryTypeSchema,
  data: z.unknown(),
});

const ApiErrorBodySchema = z.object({
  error: z.string().optional(),
  message: z.string().optional(),
  details: z.unknown().optional(),
});

const parseApiErrorResponse = async (
  response: JsonResponseLike,
): Promise<{message: string; code?: string; details?: unknown}> => {
  try {
    const body = await response.json();
    const parsed = ApiErrorBodySchema.safeParse(body);
    if (parsed.success) {
      const code = parsed.data.error;
      const message = parsed.data.message ?? code ?? `HTTP ${response.status}`;
      return {message, code, details: parsed.data.details};
    }
  } catch {
    // Ignore parsing failures and use status fallback.
  }

  return {message: `HTTP ${response.status}`};
};

export async function queryDocumentWithDependencies(
  documentId: string,
  request: DocumentQueryRequest,
  dependencies: QueryDocumentDependencies = {},
) {
  const env = (dependencies.getEnvironmentImpl ?? getEnvironment)();
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const parsedRequest = DocumentQueryRequestSchema.parse(request);

  const response = await fetchImpl(buildApiUrl(env.NUDOCS_SERVER_URL, `/api/public/documents/${documentId}/query`), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.NUDOCS_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(parsedRequest),
  });

  if (!response.ok) {
    const errorInfo = await parseApiErrorResponse(response);
    throw new NudocsApiError({
      status: response.status,
      code: errorInfo.code,
      details: errorInfo.details,
      message: `Failed to query document: ${
        errorInfo.code ? `${errorInfo.code}: ${errorInfo.message}` : errorInfo.message
      }`,
    });
  }

  const parsedResponse = QueryDocumentResponseSchema.safeParse(await response.json());
  if (!parsedResponse.success) {
    throw new Error(`Failed to query document: Invalid response payload from Nudocs`);
  }

  return parsedResponse.data;
}

export default async function queryDocument(documentId: string, request: DocumentQueryRequest) {
  return queryDocumentWithDependencies(documentId, request);
}
