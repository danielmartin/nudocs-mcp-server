import {logger} from "./logger.js";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
import getDocumentAccessLink from "../nudocs/get_document_access_link.js";
import {mime, supportedInputMimeTypes, supportedOutputMimeTypes} from "../nudocs/mime-types.js";
import downloadDocument from "../nudocs/download_document.js";
import {promises as fsp} from "fs";
import path from "path";
import uploadFile from "../nudocs/upload_file.js";
import listDocuments from "../nudocs/list_documents.js";
import deleteDocument from "../nudocs/delete_document.js";
import queryDocument from "../nudocs/query_document.js";
import editDocument from "../nudocs/edit_document.js";
import {
  DOCJSON_ID_PATTERNS,
  type DocumentEditRequest,
  type DocumentQueryRequest,
} from "../nudocs/document_tool_contracts.js";

const toolJson = (payload: unknown) => `\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``;

const toolSuccess = (title: string, payload: unknown) => ({
  content: [
    {
      type: "text" as const,
      text: `# ${title}`,
    },
    {
      type: "text" as const,
      text: toolJson(payload),
    },
  ],
  structuredContent: {
    title,
    payload,
  },
  isError: false,
});

type ToolErrorEnvelope = {
  message: string;
  code?: string;
  status?: number;
  details?: unknown;
};

const normalizeToolError = (error: unknown): ToolErrorEnvelope => {
  if (error instanceof Error) {
    const record = error as Error & {code?: unknown; status?: unknown; details?: unknown};
    return {
      message: error.message,
      code: typeof record.code === "string" ? record.code : undefined,
      status: typeof record.status === "number" ? record.status : undefined,
      details: record.details,
    };
  }

  return {
    message: String(error),
  };
};

const toolError = (title: string, error: unknown) => {
  const normalized = normalizeToolError(error);
  const header = `# ${title}\n\n${normalized.message}`;
  const metadata =
    normalized.code || normalized.status !== undefined || normalized.details !== undefined
      ? `\n\n${toolJson({
          ...(normalized.code ? {code: normalized.code} : {}),
          ...(normalized.status !== undefined ? {status: normalized.status} : {}),
          ...(normalized.details !== undefined ? {details: normalized.details} : {}),
        })}`
      : "";

  return {
    content: [
      {
        type: "text" as const,
        text: `${header}${metadata}`,
      },
    ],
    structuredContent: {
      title,
      error: normalized,
    },
    isError: true,
  };
};

type RegisterToolsDependencies = {
  queryDocumentFn?: typeof queryDocument;
  editDocumentFn?: typeof editDocument;
};

const ROOT_ELEMENT_ID = "d-0000000000000000000000";

const DocumentIdSchema = z.string().min(1).describe("Nudocs document ULID");
const ParagraphIdSchema = z.string().regex(DOCJSON_ID_PATTERNS.paragraph);
const TableIdSchema = z.string().regex(DOCJSON_ID_PATTERNS.table);
const ImageIdSchema = z.string().regex(DOCJSON_ID_PATTERNS.image);
const BlockIdSchema = z.union([ParagraphIdSchema, TableIdSchema]);
const ParagraphOrTableOrRootSchema = z.union([ParagraphIdSchema, TableIdSchema, z.literal(ROOT_ELEMENT_ID)]);
const EdgeSchema = z.enum(["begin", "end"]);

const ListTopLevelElementsInputSchema = z.object({documentId: DocumentIdSchema}).strict();

const FindElementsByTextInputSchema = z
  .object({
    documentId: DocumentIdSchema,
    text: z.string().min(1),
    elementType: z.enum(["paragraph", "table", "image"]).default("paragraph"),
    ignoreCase: z.boolean().default(true),
  })
  .strict();

const ReplaceParagraphTextInputSchema = z.object({
  documentId: DocumentIdSchema,
  id: ParagraphIdSchema,
  text: z.string(),
}).strict();

const InsertParagraphTextInputSchema = z.object({
  documentId: DocumentIdSchema,
  anchorId: ParagraphOrTableOrRootSchema.describe(
    "Paragraph ID, table ID, or the document root ID d-0000000000000000000000.",
  ),
  edge: EdgeSchema.describe("Use begin for before/start and end for after/end."),
  text: z.string(),
}).strict();

const MoveElementInputSchema = z.object({
  documentId: DocumentIdSchema,
  movingId: BlockIdSchema,
  toAnchorId: ParagraphIdSchema,
  edge: EdgeSchema.describe("begin means before anchor, end means after anchor."),
}).strict();

const DeleteElementInputSchema = z.object({
  documentId: DocumentIdSchema,
  id: z.union([ParagraphIdSchema, TableIdSchema, ImageIdSchema]),
}).strict();

const InsertTableBaseInputSchema = z.object({
  documentId: DocumentIdSchema,
  anchorId: z.union([ParagraphIdSchema, z.literal(ROOT_ELEMENT_ID)]).describe(
    "Paragraph ID or the document root ID d-0000000000000000000000.",
  ),
  edge: EdgeSchema,
  rows: z.array(z.array(z.string()).min(1)).min(1),
}).strict();

const InsertTableInputSchema = InsertTableBaseInputSchema.superRefine((value, ctx) => {
    const width = value.rows[0]?.length ?? 0;
    for (let rowIndex = 0; rowIndex < value.rows.length; rowIndex += 1) {
      if (value.rows[rowIndex].length !== width) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rows", rowIndex],
          message: "All rows must have the same number of cells.",
        });
      }
    }
  });

const ParagraphStyleSchema = z.enum([
  "normal",
  "heading_1",
  "heading_2",
  "heading_3",
  "heading_4",
  "heading_5",
  "heading_6",
  "bullet_list",
  "numbered_list",
]);

const SetParagraphStyleInputSchema = z
  .object({
    documentId: DocumentIdSchema,
    id: ParagraphIdSchema,
    style: ParagraphStyleSchema,
  })
  .strict();

const InsertImageInputSchema = z
  .object({
    documentId: DocumentIdSchema,
    anchorId: ParagraphOrTableOrRootSchema.describe(
      "Paragraph ID, table ID, or the document root ID d-0000000000000000000000.",
    ),
    edge: EdgeSchema.describe("Use begin for before/start and end for after/end."),
    imageUrl: z.string().url(),
    width: z.number().positive().default(320),
    height: z.number().positive().default(180),
  })
  .strict();

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const inlineTextFromElement = (element: unknown): string => {
  if (!element || typeof element !== "object") {
    return "";
  }
  const record = element as {type?: unknown; text?: unknown};
  if (record.type === "r" && typeof record.text === "string") {
    return record.text;
  }
  return "";
};

const elementPreview = (element: unknown): string => {
  if (!element || typeof element !== "object") {
    return "";
  }
  const record = element as {type?: unknown; elements?: unknown[]};
  if (record.type === "p" && Array.isArray(record.elements)) {
    const text = record.elements.map(item => inlineTextFromElement(item)).join("").trim();
    if (text.length > 0) {
      return text.slice(0, 120);
    }
    const hasImage = record.elements.some(item => {
      if (!item || typeof item !== "object") {
        return false;
      }
      return (item as {type?: unknown}).type === "i";
    });
    if (hasImage) {
      return "[image]";
    }
    return "";
  }
  if (record.type === "t") {
    return "[table]";
  }
  if (record.type === "i") {
    return "[image]";
  }
  return "";
};

const updateParagraphTextPreservingRuns = (
  paragraph: unknown,
  nextText: string,
): {
  content: Extract<DocumentEditRequest, {operationType: "replace_paragraph"}>["operation"]["content"];
  preservedFormatting: boolean;
} | null => {
  type ReplaceParagraphContent = Extract<DocumentEditRequest, {operationType: "replace_paragraph"}>["operation"]["content"];

  if (!paragraph || typeof paragraph !== "object") {
    return null;
  }

  const cloned = JSON.parse(JSON.stringify(paragraph)) as {
    type?: unknown;
    id?: unknown;
    elements?: unknown[];
  };
  if (cloned.type !== "p" || !Array.isArray(cloned.elements)) {
    return null;
  }
  const normalizedParagraph = cloned as ReplaceParagraphContent;

  const runEntries: Array<{
    elementIndex: number;
    text: string;
    start: number;
    end: number;
  }> = [];
  const paragraphElements = normalizedParagraph.elements;
  let cursor = 0;
  paragraphElements.forEach((element, elementIndex) => {
    if (!element || typeof element !== "object") {
      return;
    }
    const record = element as {type?: unknown; text?: unknown};
    if (record.type !== "r" || typeof record.text !== "string") {
      return;
    }
    const start = cursor;
    const end = cursor + record.text.length;
    runEntries.push({
      elementIndex,
      text: record.text,
      start,
      end,
    });
    cursor = end;
  });

  if (runEntries.length === 0) {
    return {
      content: {
        type: "p",
        elements: [{type: "r", text: nextText}],
      } as ReplaceParagraphContent,
      preservedFormatting: false,
    };
  }

  if (runEntries.length === 1) {
    const runElement = paragraphElements[runEntries[0].elementIndex] as {text?: unknown};
    runElement.text = nextText;
    return {
      content: normalizedParagraph,
      preservedFormatting: true,
    };
  }

  const currentText = runEntries.map(entry => entry.text).join("");
  if (currentText === nextText) {
    return {
      content: normalizedParagraph,
      preservedFormatting: true,
    };
  }

  let prefixLength = 0;
  while (
    prefixLength < currentText.length
    && prefixLength < nextText.length
    && currentText[prefixLength] === nextText[prefixLength]
  ) {
    prefixLength += 1;
  }

  let suffixLength = 0;
  while (
    suffixLength < currentText.length - prefixLength
    && suffixLength < nextText.length - prefixLength
    && currentText[currentText.length - 1 - suffixLength] === nextText[nextText.length - 1 - suffixLength]
  ) {
    suffixLength += 1;
  }

  const replaceStart = prefixLength;
  const replaceEnd = currentText.length - suffixLength;
  const insertedText = nextText.slice(prefixLength, nextText.length - suffixLength);
  const isInsertion = replaceStart === replaceEnd;

  let insertionRunIndex = 0;
  if (isInsertion) {
    if (replaceStart <= 0) {
      insertionRunIndex = 0;
    } else {
      const previousCharacterPosition = replaceStart - 1;
      insertionRunIndex = runEntries.findIndex(
        entry => previousCharacterPosition >= entry.start && previousCharacterPosition < entry.end,
      );
      if (insertionRunIndex === -1) {
        insertionRunIndex = runEntries.length - 1;
      }
    }
  } else {
    insertionRunIndex = runEntries.findIndex(entry => replaceStart >= entry.start && replaceStart < entry.end);
    if (insertionRunIndex === -1) {
      insertionRunIndex = runEntries.length - 1;
    }
  }

  runEntries.forEach((entry, runIndex) => {
    const runElement = paragraphElements[entry.elementIndex] as {text?: unknown};
    const original = entry.text;

    if (isInsertion) {
      if (runIndex !== insertionRunIndex) {
        return;
      }
      const insertionOffset = Math.max(0, Math.min(original.length, replaceStart - entry.start));
      runElement.text = `${original.slice(0, insertionOffset)}${insertedText}${original.slice(insertionOffset)}`;
      return;
    }

    const hasOverlap = replaceStart < entry.end && replaceEnd > entry.start;
    if (!hasOverlap) {
      return;
    }

    const leftLength = Math.max(0, Math.min(original.length, replaceStart - entry.start));
    const rightStart = Math.max(0, Math.min(original.length, replaceEnd - entry.start));
    const left = original.slice(0, leftLength);
    const right = original.slice(rightStart);

    runElement.text = runIndex === insertionRunIndex ? `${left}${insertedText}${right}` : `${left}${right}`;
  });

  return {
    content: normalizedParagraph,
    preservedFormatting: true,
  };
};

export default function registerTools(server: McpServer, dependencies: RegisterToolsDependencies = {}) {
  const queryDocumentFn = dependencies.queryDocumentFn ?? queryDocument;
  const editDocumentFn = dependencies.editDocumentFn ?? editDocument;
  const documentIdMaps = new Map<string, Map<string, string>>();
  const documentElementMetadata = new Map<string, Map<string, {type: string; preview: string}>>();
  const documentTopLevelItems = new Map<string, Array<{id: string; type: string; preview: string}>>();

  const toTopLevelItem = (element: unknown): {id: string; type: string; preview: string} | null => {
    if (!element || typeof element !== "object") {
      return null;
    }
    const record = element as {id?: unknown; type?: unknown};
    if (typeof record.id !== "string" || typeof record.type !== "string") {
      return null;
    }
    return {
      id: record.id,
      type: record.type,
      preview: elementPreview(element),
    };
  };

  const rememberElementMetadata = (documentId: string, items: Array<{id: string; type: string; preview: string}>) => {
    let metadata = documentElementMetadata.get(documentId);
    if (!metadata) {
      metadata = new Map<string, {type: string; preview: string}>();
      documentElementMetadata.set(documentId, metadata);
    }
    for (const item of items) {
      metadata.set(item.id, {
        type: item.type,
        preview: item.preview,
      });
    }
  };

  const rememberItems = (documentId: string, items: Array<{id: string; type: string; preview: string}>) => {
    documentTopLevelItems.set(documentId, items);
    rememberElementMetadata(documentId, items);
  };

  const listTopLevelItems = async (documentId: string): Promise<Array<{id: string; type: string; preview: string}>> => {
    let offset = 0;
    const items: Array<{id: string; type: string; preview: string}> = [];

    for (;;) {
      const request: DocumentQueryRequest = {
        queryType: "list_elements",
        query: {
          parentID: ROOT_ELEMENT_ID,
          offset,
        },
      };
      const result = await queryDocumentFn(documentId, request);
      const data = (result.data ?? {}) as {
        elements?: unknown[];
        window?: {endIndex?: number; total?: number};
      };
      const elements = Array.isArray(data.elements) ? data.elements : [];
      for (const element of elements) {
        const item = toTopLevelItem(element);
        if (item) {
          items.push(item);
        }
      }

      const endIndex = typeof data.window?.endIndex === "number" ? data.window.endIndex : offset + elements.length;
      const total = typeof data.window?.total === "number" ? data.window.total : endIndex;
      if (elements.length === 0 || endIndex >= total) {
        break;
      }
      offset = endIndex;
    }

    rememberItems(documentId, items);
    return items;
  };

  const rememberIdMap = (documentId: string, idMap: Record<string, string> | null | undefined) => {
    if (!idMap || typeof idMap !== "object") {
      return;
    }
    let map = documentIdMaps.get(documentId);
    if (!map) {
      map = new Map<string, string>();
      documentIdMaps.set(documentId, map);
    }
    for (const [oldId, newId] of Object.entries(idMap)) {
      if (typeof oldId !== "string" || typeof newId !== "string" || oldId.length === 0 || newId.length === 0) {
        continue;
      }
      map.set(oldId, newId);
    }
  };

  const followIdMap = (documentId: string, id: string): string => {
    const map = documentIdMaps.get(documentId);
    if (!map) {
      return id;
    }
    let current = id;
    const seen = new Set<string>();
    while (map.has(current) && !seen.has(current)) {
      seen.add(current);
      current = map.get(current) ?? current;
    }
    return current;
  };

  const resolveId = async (documentId: string, id: string): Promise<string> => {
    const mapped = followIdMap(documentId, id);
    const topLevelItems = documentTopLevelItems.get(documentId) ?? (await listTopLevelItems(documentId));
    if (topLevelItems.some(item => item.id === mapped)) {
      return mapped;
    }
    if (mapped !== id && topLevelItems.some(item => item.id === id)) {
      rememberIdMap(documentId, {[mapped]: id});
      return id;
    }

    const metadata = documentElementMetadata.get(documentId);
    const staleMetadata = metadata?.get(mapped) ?? metadata?.get(id);
    if (staleMetadata) {
      const candidates = topLevelItems.filter(
        item => item.type === staleMetadata.type && item.preview === staleMetadata.preview,
      );
      if (candidates.length === 1) {
        const resolvedId = candidates[0].id;
        rememberIdMap(documentId, {
          [id]: resolvedId,
          [mapped]: resolvedId,
        });
        return resolvedId;
      }
    }

    return mapped;
  };

  const resolveElementLikeId = async (documentId: string, id: string): Promise<string> => {
    if (id === ROOT_ELEMENT_ID) {
      return id;
    }
    return resolveId(documentId, id);
  };

  const rememberEditOutcome = async (documentId: string, result: unknown) => {
    rememberIdMap(documentId, (result as {idMap?: Record<string, string> | null | undefined}).idMap);
    await listTopLevelItems(documentId);
  };

  const getParagraphById = async (documentId: string, paragraphId: string) => {
    const resolvedId = await resolveId(documentId, paragraphId);
    let offset = 0;
    const candidates: unknown[] = [];
    const staleMetadata = documentElementMetadata.get(documentId)?.get(resolvedId)
      ?? documentElementMetadata.get(documentId)?.get(paragraphId);

    for (;;) {
      const queryRequest: DocumentQueryRequest = {
        queryType: "list_elements",
        query: {
          parentID: ROOT_ELEMENT_ID,
          offset,
        },
      };
      const queryResult = await queryDocumentFn(documentId, queryRequest);
      const data = (queryResult.data ?? {}) as {
        elements?: unknown[];
        window?: {endIndex?: number; total?: number};
      };
      const elements = Array.isArray(data.elements) ? data.elements : [];

      for (const element of elements) {
        if (!element || typeof element !== "object") {
          continue;
        }
        const record = element as {id?: unknown; type?: unknown};
        if (record.type !== "p") {
          continue;
        }
        if (record.id === resolvedId) {
          return element;
        }
        if (staleMetadata) {
          const item = toTopLevelItem(element);
          if (item && item.type === staleMetadata.type && item.preview === staleMetadata.preview) {
            candidates.push(element);
          }
        }
      }

      const endIndex = typeof data.window?.endIndex === "number" ? data.window.endIndex : offset + elements.length;
      const total = typeof data.window?.total === "number" ? data.window.total : endIndex;
      if (elements.length === 0 || endIndex >= total) {
        break;
      }
      offset = endIndex;
    }

    if (candidates.length === 1 && candidates[0] && typeof candidates[0] === "object") {
      const candidateId = (candidates[0] as {id?: unknown}).id;
      if (typeof candidateId === "string") {
        rememberIdMap(documentId, {
          [paragraphId]: candidateId,
          [resolvedId]: candidateId,
        });
      }
      return candidates[0];
    }
    return undefined;
  };

  const extractStyleIds = (data: unknown): string[] => {
    if (Array.isArray(data)) {
      return data
        .map(entry => (entry && typeof entry === "object" ? (entry as {styleId?: unknown}).styleId : undefined))
        .filter((styleId): styleId is string => typeof styleId === "string" && styleId.length > 0);
    }
    if (data && typeof data === "object") {
      return Object.keys(data);
    }
    return [];
  };

  const listStyleEntries = async (documentId: string): Promise<Array<{id: string; normalized: string}>> => {
    const styleResult = await queryDocumentFn(documentId, {
      queryType: "list_styles",
      query: {},
    });
    const styleIds = extractStyleIds(styleResult.data);
    return styleIds.map(styleId => ({
      id: styleId,
      normalized: styleId.trim().toLowerCase().replace(/\s+/g, " "),
    }));
  };

  const extractListFormatIds = (data: unknown): string[] => {
    if (Array.isArray(data)) {
      return data
        .map(entry =>
          entry && typeof entry === "object" ? (entry as {listFormatId?: unknown}).listFormatId : undefined,
        )
        .filter((listFormatId): listFormatId is string => typeof listFormatId === "string" && listFormatId.length > 0);
    }
    if (data && typeof data === "object") {
      return Object.keys(data);
    }
    return [];
  };

  const pickParagraphStyleId = (
    styleEntries: Array<{id: string; normalized: string}>,
    requestedStyle: z.infer<typeof ParagraphStyleSchema>,
  ): string => {
    if (requestedStyle === "normal") {
      return (
        styleEntries.find(entry => entry.normalized === "normal")?.id ??
        styleEntries.find(entry => entry.normalized.includes("normal"))?.id ??
        "normal"
      );
    }

    const headingMatch = requestedStyle.match(/^heading_(\d)$/);
    if (!headingMatch) {
      return "normal";
    }

    const level = headingMatch[1];
    const exact = styleEntries.find(entry => entry.normalized === `heading ${level}`);
    if (exact) {
      return exact.id;
    }
    const compact = styleEntries.find(entry => entry.normalized === `heading${level}`);
    if (compact) {
      return compact.id;
    }
    const contains = styleEntries.find(entry => entry.normalized.includes(`heading ${level}`));
    if (contains) {
      return contains.id;
    }
    return `Heading ${level}`;
  };

  const pickListFormatId = async (documentId: string, ordered: boolean): Promise<string | null> => {
    const queryRequest: DocumentQueryRequest = {
      queryType: "list_list_formats",
      query: {},
    };
    const queryResult = await queryDocumentFn(documentId, queryRequest);
    const listFormatIds = extractListFormatIds(queryResult.data);
    if (listFormatIds.length === 0) {
      return null;
    }
    if (listFormatIds.length === 1) {
      return listFormatIds[0];
    }

    for (const listFormatId of listFormatIds) {
      try {
        const viewResult = await queryDocumentFn(documentId, {
          queryType: "view_list_format",
          query: {listFormatId},
        });
        const viewData = (viewResult.data ?? {}) as {
          levels?: Array<{numberFormat?: unknown}>;
        };
        const numberFormat = viewData.levels?.[0]?.numberFormat;
        const isOrdered = typeof numberFormat === "string" && numberFormat !== "none";
        const isBullet = numberFormat === "none";
        if ((ordered && isOrdered) || (!ordered && isBullet)) {
          return listFormatId;
        }
      } catch {
        // Ignore list formats that cannot be viewed and continue with the next candidate.
      }
    }

    return listFormatIds[0];
  };

  server.tool('get_document_access_link', 'Get Nudocs document access link', {documentId: z.string()}, {
    title: 'Get Document Access Link',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }, async ({documentId}) => {
    try {
      const accessLink = await getDocumentAccessLink(documentId);

      return toolSuccess('Access link fetched successfully', {documentId, accessLink});
    } catch (e) {
      logger.error(server, `Error getting access link for document ID: ${documentId}`, e);
      return toolError('An error occurred while getting access link for document', e);
    }
  });

  server.tool('download_document', 'Download Nudocs document into a folder path.', {
    mimeType: z.enum(supportedOutputMimeTypes as [string, ...string[]])
      .describe(`Supporting the following MIME types: ${supportedOutputMimeTypes.join(', ')}`),
    documentId: z.string(),
    folderPath: z.string(),
  }, {
    title: 'Download Document',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  }, async ({mimeType, documentId, folderPath}) => {
    try {
      const {filename, blob} = await downloadDocument(documentId, mimeType);

      const absoluteFolderPath = path.resolve(folderPath);
      await fsp.mkdir(absoluteFolderPath, {recursive: true});

      const filePath = path.join(absoluteFolderPath, filename);
      const arrayBuffer = await blob.arrayBuffer();
      await fsp.writeFile(filePath, Buffer.from(arrayBuffer));

      return toolSuccess('Document downloaded successfully', {documentId, mimeType, filePath});
    } catch (e) {
      logger.error(server, `Error downloading document ID: ${documentId}`, e);
      return toolError('An error occurred while downloading document', e);
    }
  });

  server.tool('read_document', 'Read the content of Nudocs document in a form of Markdown', {
    documentId: z.string(),
  }, {
    title: 'Read Document',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }, async ({documentId}) => {
    try {
      const {blob} = await downloadDocument(documentId, 'text/markdown');
      const markdown = await blob.text();
      const note =
        "Markdown export may omit list bullets/numbering and inline image URLs. Use structure tools for exact formatting checks.";

      return {
        content: [
          {
            type: 'text' as const,
            text: '# Document read successfully',
          },
          {
            type: "text" as const,
            text: note,
          },
          {
            type: 'text' as const,
            text: markdown,
          },
        ],
        structuredContent: {
          documentId,
          note,
          markdown,
        },
        isError: false,
      };
    } catch (e) {
      logger.error(server, `Error reading document ID: ${documentId}`, e);
      return toolError('An error occurred while reading document', e);
    }
  });

  const supportedExtensions = supportedInputMimeTypes
    .map(mimeType => mime.getExtension(mimeType))
    .filter((ext): ext is string => ext !== null);
  const extensionPattern = new RegExp(`\\.(${supportedExtensions.join('|')})$`, 'i');

  server.tool('upload_file', 'Upload a file to Nudocs by specifying a file path.', {
    filePath: z.string()
      .describe(`File path to upload from. Supporting the following file types: ${supportedInputMimeTypes.join(', ')}`)
      .regex(extensionPattern, `File must have one of the following extensions: ${supportedExtensions.join(', ')}`),
  }, {
    title: 'Upload File',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  }, async ({filePath}) => {
    try {
      const buffer = await fsp.readFile(filePath);
      const file = new File([buffer], path.basename(filePath), {
        type: mime.getType(filePath) || 'application/octet-stream',
      });

      const {ulid, title, owner} = await uploadFile(file);

      let accessLink: string | undefined;
      try {
        accessLink = await getDocumentAccessLink(ulid);
      } catch (e) {
        logger.error(server, `Error getting access link for document ID: ${ulid}`, e);
      }

      return toolSuccess('Uploaded document successfully', {
        documentId: ulid,
        title,
        owner,
        ...(accessLink ? {accessLink} : {}),
      });
    } catch (e) {
      return toolError('An error occurred while uploading document', e);
    }
  });

  server.tool('list_documents', 'List Nudocs documents', {
    title: 'List Documents',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }, async () => {
    try {
      const documents = await listDocuments();
      return toolSuccess('Listed documents successfully', {documents});
    } catch (e) {
      return toolError('An error occurred while listing documents', e);
    }
  });

  server.tool('delete_document', 'Delete Nudocs document by ID', {
    documentId: z.string(),
  }, {
    title: 'Delete Document',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  }, async ({documentId}) => {
    try {
      await deleteDocument(documentId);
      return toolSuccess('Document deleted successfully', {documentId});
    } catch (e) {
      return toolError('An error occurred while deleting document', e);
    }
  });

  server.tool(
    "list_top_level_elements",
    "List top-level elements in a Nudocs document.",
    ListTopLevelElementsInputSchema.shape,
    {
      title: "List Top-level Elements",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = ListTopLevelElementsInputSchema.parse(args);
        const items = await listTopLevelItems(parsedArgs.documentId);

        return toolSuccess("Listed top-level elements successfully", {
          documentId: parsedArgs.documentId,
          items,
          total: items.length,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running list_top_level_elements for document ID: ${documentId}`, e);
        return toolError("An error occurred while listing top-level elements", e);
      }
    },
  );

  server.tool(
    "find_elements_by_text",
    "Find elements by text and return matching IDs.",
    FindElementsByTextInputSchema.shape,
    {
      title: "Find Elements by Text",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = FindElementsByTextInputSchema.parse(args);
        const request: DocumentQueryRequest = {
          queryType: "search_elements",
          query: {
            elementType: [parsedArgs.elementType],
            regex: {
              pattern: escapeRegex(parsedArgs.text),
              ignoreCase: parsedArgs.ignoreCase,
              multiline: true,
            },
          },
        };
        const result = await queryDocumentFn(parsedArgs.documentId, request);
        const data = (result.data ?? {}) as {elements?: unknown[]};
        const elements = Array.isArray(data.elements) ? data.elements : [];
        const items = elements.map(element => toTopLevelItem(element)).filter((item): item is {
          id: string;
          type: string;
          preview: string;
        } => item !== null);
        rememberElementMetadata(parsedArgs.documentId, items);

        return toolSuccess("Element search completed", {
          documentId: parsedArgs.documentId,
          text: parsedArgs.text,
          elementType: parsedArgs.elementType,
          items,
          total: items.length,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running find_elements_by_text for document ID: ${documentId}`, e);
        return toolError("An error occurred while finding elements by text", e);
      }
    },
  );

  server.tool(
    "replace_paragraph_text",
    "Replace paragraph text while preserving existing inline run formatting when possible.",
    ReplaceParagraphTextInputSchema.shape,
    {
      title: "Replace Paragraph Text",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = ReplaceParagraphTextInputSchema.parse(args);
        const paragraphId = await resolveId(parsedArgs.documentId, parsedArgs.id);
        const paragraph = await getParagraphById(parsedArgs.documentId, paragraphId);
        if (!paragraph) {
          throw new Error(`Paragraph ${paragraphId} was not found`);
        }
        const replacement = updateParagraphTextPreservingRuns(paragraph, parsedArgs.text);
        if (!replacement) {
          throw new Error(`Paragraph ${paragraphId} could not be prepared for replacement`);
        }
        const replacementId =
          replacement.content && typeof replacement.content === "object" && typeof replacement.content.id === "string"
            ? replacement.content.id
            : paragraphId;
        const request: DocumentEditRequest = {
          operationType: "replace_paragraph",
          operation: {
            id: replacementId,
            content: replacement.content,
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Paragraph text replaced successfully", {
          documentId: parsedArgs.documentId,
          paragraphId: replacementId,
          preservedFormatting: replacement.preservedFormatting,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running replace_paragraph_text for document ID: ${documentId}`, e);
        return toolError("An error occurred while replacing paragraph text", e);
      }
    },
  );

  server.tool(
    "insert_paragraph_text",
    "Insert a paragraph with plain text at an anchor.",
    InsertParagraphTextInputSchema.shape,
    {
      title: "Insert Paragraph Text",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = InsertParagraphTextInputSchema.parse(args);
        const anchorId = await resolveElementLikeId(parsedArgs.documentId, parsedArgs.anchorId);
        const request: DocumentEditRequest = {
          operationType: "add_paragraphs",
          operation: {
            anchor: {
              id: anchorId,
              edge: parsedArgs.edge,
            },
            content: [
              {
                type: "p",
                elements: [{type: "r", text: parsedArgs.text}],
              },
            ],
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Paragraph inserted successfully", {
          documentId: parsedArgs.documentId,
          anchorId,
          edge: parsedArgs.edge,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running insert_paragraph_text for document ID: ${documentId}`, e);
        return toolError("An error occurred while inserting paragraph text", e);
      }
    },
  );

  server.tool(
    "insert_table",
    "Insert a table from text cells.",
    InsertTableBaseInputSchema.shape,
    {
      title: "Insert Table",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = InsertTableInputSchema.parse(args);
        const anchorId = await resolveElementLikeId(parsedArgs.documentId, parsedArgs.anchorId);
        const request: DocumentEditRequest = {
          operationType: "add_table",
          operation: {
            anchor: {
              id: anchorId,
              edge: parsedArgs.edge,
            },
            content: {
              type: "t",
              rows: parsedArgs.rows.map(row => ({
                type: "tr",
                cells: row.map(cellText => ({
                  type: "td",
                  elements: [
                    {
                      type: "p",
                      elements: [{type: "r", text: cellText}],
                    },
                  ],
                })),
              })),
            },
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Table inserted successfully", {
          documentId: parsedArgs.documentId,
          rows: parsedArgs.rows.length,
          columns: parsedArgs.rows[0]?.length ?? 0,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running insert_table for document ID: ${documentId}`, e);
        return toolError("An error occurred while inserting table", e);
      }
    },
  );

  server.tool(
    "move_element",
    "Move one paragraph or table before/after a target paragraph.",
    MoveElementInputSchema.shape,
    {
      title: "Move Element",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = MoveElementInputSchema.parse(args);
        const movingId = await resolveElementLikeId(parsedArgs.documentId, parsedArgs.movingId);
        const toAnchorId = await resolveId(parsedArgs.documentId, parsedArgs.toAnchorId);
        const request: DocumentEditRequest = {
          operationType: "move_paragraphs_and_tables",
          operation: {
            movingIDs: [movingId],
            toAnchor: {
              id: toAnchorId,
              edge: parsedArgs.edge,
            },
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Element moved successfully", {
          documentId: parsedArgs.documentId,
          movingId,
          toAnchorId,
          edge: parsedArgs.edge,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running move_element for document ID: ${documentId}`, e);
        return toolError("An error occurred while moving element", e);
      }
    },
  );

  server.tool(
    "delete_element",
    "Delete a paragraph, table, or image by ID.",
    DeleteElementInputSchema.shape,
    {
      title: "Delete Element",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = DeleteElementInputSchema.parse(args);
        const elementId = await resolveElementLikeId(parsedArgs.documentId, parsedArgs.id);
        const request: DocumentEditRequest = {
          operationType: "delete_element",
          operation: {
            id: elementId,
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Element deleted successfully", {
          documentId: parsedArgs.documentId,
          elementId,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running delete_element for document ID: ${documentId}`, e);
        return toolError("An error occurred while deleting element", e);
      }
    },
  );

  server.tool(
    "set_paragraph_style",
    "Set a paragraph style (normal, heading, or list). For list styles, markdown export may not show bullet markers.",
    SetParagraphStyleInputSchema.shape,
    {
      title: "Set Paragraph Style",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = SetParagraphStyleInputSchema.parse(args);
        const paragraphId = await resolveId(parsedArgs.documentId, parsedArgs.id);
        const paragraph = await getParagraphById(parsedArgs.documentId, paragraphId);
        if (!paragraph || typeof paragraph !== "object") {
          throw new Error(`Paragraph ${paragraphId} was not found`);
        }

        const content = JSON.parse(JSON.stringify(paragraph)) as {
          type: "p";
          pPr?: {
            styleId?: string;
            listProperties?: {
              level: number;
              listFormatId: string;
              listInstanceId: string;
            };
          };
          elements: unknown[];
        };

        content.pPr = content.pPr ?? {};
        const styleEntries = await listStyleEntries(parsedArgs.documentId);
        if (parsedArgs.style === "bullet_list" || parsedArgs.style === "numbered_list") {
          const ordered = parsedArgs.style === "numbered_list";
          const listFormatId = await pickListFormatId(parsedArgs.documentId, ordered);
          if (!listFormatId) {
            throw new Error("No list formats are available in this document");
          }
          content.pPr.styleId = pickParagraphStyleId(styleEntries, "normal");
          content.pPr.listProperties = {
            level: 0,
            listFormatId,
            listInstanceId: listFormatId,
          };
        } else {
          content.pPr.styleId = pickParagraphStyleId(styleEntries, parsedArgs.style);
          delete content.pPr.listProperties;
        }
        const contentId = (content as {id?: unknown}).id;
        const targetParagraphId = typeof contentId === "string" ? contentId : paragraphId;

        const request: DocumentEditRequest = {
          operationType: "replace_paragraph",
          operation: {
            id: targetParagraphId,
            content,
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Paragraph style updated successfully", {
          documentId: parsedArgs.documentId,
          paragraphId: targetParagraphId,
          style: parsedArgs.style,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running set_paragraph_style for document ID: ${documentId}`, e);
        return toolError("An error occurred while setting paragraph style", e);
      }
    },
  );

  server.tool(
    "insert_image",
    "Insert an image paragraph from a URL at an anchor. Markdown export may omit image URLs.",
    InsertImageInputSchema.shape,
    {
      title: "Insert Image",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async (args: Record<string, unknown>) => {
      try {
        const parsedArgs = InsertImageInputSchema.parse(args);
        const anchorId = await resolveElementLikeId(parsedArgs.documentId, parsedArgs.anchorId);
        const request: DocumentEditRequest = {
          operationType: "add_paragraphs",
          operation: {
            anchor: {
              id: anchorId,
              edge: parsedArgs.edge,
            },
            content: [
              {
                type: "p",
                elements: [
                  {
                    type: "i",
                    extent: {x: parsedArgs.width, y: parsedArgs.height},
                    source: {
                      resource: parsedArgs.imageUrl,
                    },
                    placement: {
                      type: "i",
                    },
                  },
                ],
              },
            ],
          },
        };
        const result = await editDocumentFn(parsedArgs.documentId, request);
        await rememberEditOutcome(parsedArgs.documentId, result);
        return toolSuccess("Image inserted successfully", {
          documentId: parsedArgs.documentId,
          anchorId,
          edge: parsedArgs.edge,
          imageUrl: parsedArgs.imageUrl,
          result,
        });
      } catch (e) {
        const documentId = typeof args.documentId === "string" ? args.documentId : "unknown";
        logger.error(server, `Error running insert_image for document ID: ${documentId}`, e);
        return toolError("An error occurred while inserting image", e);
      }
    },
  );
}
