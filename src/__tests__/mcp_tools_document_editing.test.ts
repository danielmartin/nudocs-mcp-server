import assert from "node:assert/strict";
import test from "node:test";
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import registerTools from "../mcp/tools.js";

type ToolHandler = (args: Record<string, unknown>) => Promise<{
  isError?: boolean;
  content?: Array<{type: string; text?: string}>;
  structuredContent?: unknown;
}>;

class MockMcpServer {
  handlers = new Map<string, ToolHandler>();

  tool(name: string, ...args: unknown[]) {
    const handler = args[args.length - 1];
    if (typeof handler !== "function") {
      throw new Error(`Invalid tool handler registration for ${name}`);
    }
    this.handlers.set(name, handler as ToolHandler);
  }

  isConnected() {
    return false;
  }
}

test("registerTools exposes llm-friendly editing tools", () => {
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async () => ({success: true, queryType: "list_elements", data: {elements: []}}),
    editDocumentFn: async () => ({
      success: true,
      operationType: "delete_element",
      summary: null,
      affectedElementIds: [],
      idMap: {},
      invalidatedSelectors: [],
    }),
  });

  assert.equal(server.handlers.has("list_top_level_elements"), true);
  assert.equal(server.handlers.has("find_elements_by_text"), true);
  assert.equal(server.handlers.has("replace_paragraph_text"), true);
  assert.equal(server.handlers.has("insert_paragraph_text"), true);
  assert.equal(server.handlers.has("insert_table"), true);
  assert.equal(server.handlers.has("move_element"), true);
  assert.equal(server.handlers.has("delete_element"), true);
  assert.equal(server.handlers.has("set_paragraph_style"), true);
  assert.equal(server.handlers.has("insert_image"), true);

  // Low-level tools are intentionally not exposed.
  assert.equal(server.handlers.has("query_document"), false);
  assert.equal(server.handlers.has("replace_paragraph"), false);
});

test("list_top_level_elements maps top-level elements into compact previews", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        queryType: "list_elements",
        data: {
          elements: [
            {
              type: "p",
              id: "p-AAAAAAAAAAAAAAAAAAAAAA",
              elements: [{type: "r", text: "Preview text"}],
            },
            {
              type: "t",
              id: "t-AAAAAAAAAAAAAAAAAAAAAA",
            },
          ],
        },
      };
    },
    editDocumentFn: async () => ({
      success: true,
      operationType: "delete_element",
      summary: null,
      affectedElementIds: [],
      idMap: {},
      invalidatedSelectors: [],
    }),
  });

  const handler = server.handlers.get("list_top_level_elements");
  assert.ok(handler);

  const result = await handler({documentId: "doc-123"});
  assert.equal(result.isError, false);

  assert.deepEqual(calledWith, {
    documentId: "doc-123",
    request: {
      queryType: "list_elements",
      query: {
        parentID: "d-0000000000000000000000",
        offset: 0,
      },
    },
  });

  const payload = (result.structuredContent as {payload: {items: Array<{preview: string}>}}).payload;
  assert.deepEqual(payload.items.map(item => item.preview), ["Preview text", "[table]"]);
});

test("find_elements_by_text escapes regex and forwards query", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        queryType: "search_elements",
        data: {
          elements: [],
        },
      };
    },
    editDocumentFn: async () => ({
      success: true,
      operationType: "delete_element",
      summary: null,
      affectedElementIds: [],
      idMap: {},
      invalidatedSelectors: [],
    }),
  });

  const handler = server.handlers.get("find_elements_by_text");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    text: "foo.bar",
    elementType: "paragraph",
    ignoreCase: true,
  });
  assert.equal(result.isError, false);

  assert.deepEqual(calledWith, {
    documentId: "doc-123",
    request: {
      queryType: "search_elements",
      query: {
        elementType: ["paragraph"],
        regex: {
          pattern: "foo\\.bar",
          ignoreCase: true,
          multiline: true,
        },
      },
    },
  });
});

test("replace_paragraph_text builds low-level replace_paragraph request", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async () => ({
      success: true,
      queryType: "list_elements",
      data: {
        elements: [
          {
            type: "p",
            id: "p-AAAAAAAAAAAAAAAAAAAAAA",
            elements: [{type: "r", text: "Original", rPr: {bold: true}}],
          },
        ],
        window: {startIndex: 0, endIndex: 1, total: 1},
      },
    }),
    editDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        operationType: "replace_paragraph",
        summary: null,
        affectedElementIds: [],
        idMap: {},
        invalidatedSelectors: [],
      };
    },
  });

  const handler = server.handlers.get("replace_paragraph_text");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    id: "p-AAAAAAAAAAAAAAAAAAAAAA",
    text: "Updated text",
  });
  assert.equal(result.isError, false);

  const request = (calledWith as {
    request: {
      operationType: string;
      operation: {
        id: string;
        content: {
          type: string;
          elements: Array<{type: string; text?: string; rPr?: {bold?: boolean}}>;
        };
      };
    };
  }).request;
  assert.equal(request.operationType, "replace_paragraph");
  assert.equal(request.operation.id, "p-AAAAAAAAAAAAAAAAAAAAAA");
  assert.equal(request.operation.content.type, "p");
  assert.equal(request.operation.content.elements[0].text, "Updated text");
  assert.equal(request.operation.content.elements[0].rPr?.bold, true);
});

test("replace_paragraph_text preserves inline run formatting for partial replacements", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async () => ({
      success: true,
      queryType: "list_elements",
      data: {
        elements: [
          {
            type: "p",
            id: "p-AAAAAAAAAAAAAAAAAAAAAA",
            elements: [
              {type: "r", text: "Label: ", rPr: {bold: false}},
              {type: "r", text: "Important", rPr: {bold: true}},
              {type: "r", text: " value", rPr: {bold: false}},
            ],
          },
        ],
        window: {startIndex: 0, endIndex: 1, total: 1},
      },
    }),
    editDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        operationType: "replace_paragraph",
        summary: null,
        affectedElementIds: [],
        idMap: {},
        invalidatedSelectors: [],
      };
    },
  });

  const handler = server.handlers.get("replace_paragraph_text");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    id: "p-AAAAAAAAAAAAAAAAAAAAAA",
    text: "Label: Urgent value",
  });
  assert.equal(result.isError, false);

  const content = (calledWith as {
    request: {
      operation: {
        content: {
          elements: Array<{type: string; text?: string; rPr?: {bold?: boolean}}>;
        };
      };
    };
  }).request.operation.content;

  assert.equal(content.elements[0].text, "Label: ");
  assert.equal(content.elements[1].text, "Urgent");
  assert.equal(content.elements[1].rPr?.bold, true);
  assert.equal(content.elements[2].text, " value");
});

test("insert_table builds low-level add_table request", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async () => ({success: true, queryType: "list_elements", data: {elements: []}}),
    editDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        operationType: "add_table",
        summary: null,
        affectedElementIds: [],
        idMap: {},
        invalidatedSelectors: [],
      };
    },
  });

  const handler = server.handlers.get("insert_table");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    anchorId: "d-0000000000000000000000",
    edge: "end",
    rows: [
      ["A1", "B1"],
      ["A2", "B2"],
    ],
  });
  assert.equal(result.isError, false);

  const request = (calledWith as {request: {operationType: string; operation: {content: {rows: Array<{cells: unknown[]}>}}}})
    .request;
  assert.equal(request.operationType, "add_table");
  assert.equal(request.operation.content.rows.length, 2);
  assert.equal(request.operation.content.rows[0].cells.length, 2);
});

test("set_paragraph_style builds low-level replace_paragraph request", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async (_documentId, request) => {
      if (request.queryType === "list_elements") {
        return {
          success: true,
          queryType: "list_elements",
          data: {
            elements: [
              {
                type: "p",
                id: "p-AAAAAAAAAAAAAAAAAAAAAA",
                pPr: {styleId: "normal"},
                elements: [{type: "r", text: "Hello"}],
              },
            ],
            window: {startIndex: 0, endIndex: 1, total: 1},
          },
        };
      }
      if (request.queryType === "list_styles") {
        return {
          success: true,
          queryType: "list_styles",
          data: {
            "Heading 2": {},
            normal: {},
          },
        };
      }
      return {
        success: true,
        queryType: "list_elements",
        data: {elements: []},
      };
    },
    editDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        operationType: "replace_paragraph",
        summary: null,
        affectedElementIds: [],
        idMap: {},
        invalidatedSelectors: [],
      };
    },
  });

  const handler = server.handlers.get("set_paragraph_style");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    id: "p-AAAAAAAAAAAAAAAAAAAAAA",
    style: "heading_2",
  });
  assert.equal(result.isError, false);

  const request = (
    calledWith as {request: {operation: {content: {pPr: {styleId: string}}}; operationType: string}}
  ).request;
  assert.equal(request.operationType, "replace_paragraph");
  assert.equal(request.operation.content.pPr.styleId, "Heading 2");
});

test("insert_image builds low-level add_paragraphs request", async () => {
  let calledWith: unknown;
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async () => ({success: true, queryType: "list_elements", data: {elements: []}}),
    editDocumentFn: async (documentId, request) => {
      calledWith = {documentId, request};
      return {
        success: true,
        operationType: "add_paragraphs",
        summary: null,
        affectedElementIds: [],
        idMap: {},
        invalidatedSelectors: [],
      };
    },
  });

  const handler = server.handlers.get("insert_image");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    anchorId: "d-0000000000000000000000",
    edge: "end",
    imageUrl: "https://example.com/a.png",
    width: 320,
    height: 180,
  });
  assert.equal(result.isError, false);

  const request = (
    calledWith as {request: {operationType: string; operation: {content: Array<{elements: Array<{type: string}>}>}}}
  ).request;
  assert.equal(request.operationType, "add_paragraphs");
  assert.equal(request.operation.content[0].elements[0].type, "i");
});

test("delete_element returns validation errors for malformed payloads", async () => {
  const server = new MockMcpServer();
  registerTools(server as unknown as McpServer, {
    queryDocumentFn: async () => ({success: true, queryType: "list_elements", data: {elements: []}}),
    editDocumentFn: async () => ({
      success: true,
      operationType: "delete_element",
      summary: null,
      affectedElementIds: [],
      idMap: {},
      invalidatedSelectors: [],
    }),
  });

  const handler = server.handlers.get("delete_element");
  assert.ok(handler);

  const result = await handler({
    documentId: "doc-123",
    elementID: "p-AAAAAAAAAAAAAAAAAAAAAA",
  });

  assert.equal(result.isError, true);
  const text = result.content?.[0]?.text ?? "";
  assert.match(text, /unrecognized_keys|required/i);
});
