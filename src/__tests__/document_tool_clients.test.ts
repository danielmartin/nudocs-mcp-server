import assert from "node:assert/strict";
import test from "node:test";
import {ZodError} from "zod";
import {editDocumentWithDependencies} from "../nudocs/edit_document.js";
import {queryDocumentWithDependencies} from "../nudocs/query_document.js";

const mockEnvironment = {
  LOG_LEVEL: "info" as const,
  NUDOCS_API_KEY: "test-key",
  NUDOCS_SERVER_URL: "https://nudocs.ai/",
};

test("queryDocument sends normalized request payload", async () => {
  let receivedUrl = "";
  let receivedInit: unknown;

  const response = await queryDocumentWithDependencies(
    "doc-123",
    {
      queryType: "list_sections",
      query: {},
    },
    {
      getEnvironmentImpl: () => mockEnvironment,
      fetchImpl: async (url, init) => {
        receivedUrl = url;
        receivedInit = init;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            queryType: "list_sections",
            data: [{sectionID: "s-1"}],
          }),
        };
      },
    },
  );

  assert.equal(receivedUrl, "https://nudocs.ai//api/public/documents/doc-123/query");
  assert.deepEqual(response, {
    success: true,
    queryType: "list_sections",
    data: [{sectionID: "s-1"}],
  });

  const requestInit = receivedInit as {method: string; headers: Record<string, string>; body: string};
  assert.equal(requestInit.method, "POST");
  assert.equal(requestInit.headers.Authorization, "Bearer test-key");
  assert.equal(requestInit.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(requestInit.body), {
    queryType: "list_sections",
    query: {},
  });
});

test("queryDocument maps non-2xx JSON error payloads", async () => {
  await assert.rejects(
    queryDocumentWithDependencies(
      "doc-123",
      {
        queryType: "list_sections",
        query: {},
      },
      {
        getEnvironmentImpl: () => mockEnvironment,
        fetchImpl: async () => ({
          ok: false,
          status: 400,
          json: async () => ({
            error: "INVALID_REQUEST",
            message: "Invalid query payload",
          }),
        }),
      },
    ),
    /Failed to query document: INVALID_REQUEST: Invalid query payload/,
  );
});

test("queryDocument rejects unsupported queryType unions", async () => {
  await assert.rejects(
    queryDocumentWithDependencies(
      "doc-123",
      {
        queryType: "not_supported",
        query: {},
      } as unknown as Parameters<typeof queryDocumentWithDependencies>[1],
      {
        getEnvironmentImpl: () => mockEnvironment,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            queryType: "list_sections",
            data: [],
          }),
        }),
      },
    ),
    error => error instanceof ZodError,
  );
});

test("queryDocument rejects malformed list_elements payloads", async () => {
  await assert.rejects(
    queryDocumentWithDependencies(
      "doc-123",
      {
        queryType: "list_elements",
        query: {
          offset: 0,
        },
      } as unknown as Parameters<typeof queryDocumentWithDependencies>[1],
      {
        getEnvironmentImpl: () => mockEnvironment,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            queryType: "list_elements",
            data: [],
          }),
        }),
      },
    ),
    error => error instanceof ZodError,
  );
});

test("editDocument sends normalized request payload", async () => {
  let receivedUrl = "";
  let receivedInit: unknown;

  const response = await editDocumentWithDependencies(
    "doc-456",
    {
      operationType: "replace_paragraph",
      operation: {
        id: "p-1234567890abcdef123456",
        content: {
          type: "p",
          elements: [{type: "r", text: "Updated from test"}],
        },
      },
    },
    {
      getEnvironmentImpl: () => mockEnvironment,
      fetchImpl: async (url, init) => {
        receivedUrl = url;
        receivedInit = init;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            operationType: "replace_paragraph",
            summary: null,
            affectedElementIds: ["p-1234567890abcdef123456"],
            idMap: {},
            invalidatedSelectors: [],
          }),
        };
      },
    },
  );

  assert.equal(receivedUrl, "https://nudocs.ai//api/public/documents/doc-456/edit");
  assert.deepEqual(response, {
    success: true,
    operationType: "replace_paragraph",
    summary: null,
    affectedElementIds: ["p-1234567890abcdef123456"],
    idMap: {},
    invalidatedSelectors: [],
  });

  const requestInit = receivedInit as {method: string; headers: Record<string, string>; body: string};
  assert.equal(requestInit.method, "POST");
  assert.equal(requestInit.headers.Authorization, "Bearer test-key");
  assert.equal(requestInit.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(requestInit.body), {
    operationType: "replace_paragraph",
    operation: {
      id: "p-1234567890abcdef123456",
      content: {
        type: "p",
        elements: [{type: "r", text: "Updated from test"}],
      },
    },
  });
});

test("editDocument rejects unsupported operationType unions", async () => {
  await assert.rejects(
    editDocumentWithDependencies(
      "doc-456",
      {
        operationType: "not_supported",
        operation: {},
      } as unknown as Parameters<typeof editDocumentWithDependencies>[1],
      {
        getEnvironmentImpl: () => mockEnvironment,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            operationType: "replace_paragraph",
            summary: null,
            affectedElementIds: [],
            idMap: {},
            invalidatedSelectors: [],
          }),
        }),
      },
    ),
    error => error instanceof ZodError,
  );
});

test("editDocument maps non-2xx JSON error payloads", async () => {
  await assert.rejects(
    editDocumentWithDependencies(
      "doc-456",
      {
        operationType: "replace_paragraph",
        operation: {
          id: "p-1234567890abcdef123456",
          content: {
            type: "p",
            elements: [{type: "r", text: "Updated from test"}],
          },
        },
      },
      {
        getEnvironmentImpl: () => mockEnvironment,
        fetchImpl: async () => ({
          ok: false,
          status: 404,
          json: async () => ({
            error: "ELEMENT_NOT_FOUND",
            message: "Cannot find element",
          }),
        }),
      },
    ),
    /Failed to edit document: ELEMENT_NOT_FOUND: Cannot find element/,
  );
});
