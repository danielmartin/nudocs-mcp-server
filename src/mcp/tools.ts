import {logger} from "./logger.js";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
import getDocumentAccessLink from "../nudocs/get_document_access_link.js";
import {mime, supportedInputMimeTypes, supportedOutputMimeTypes} from "../nudocs/mime-types.js";
import downloadDocument from "../nudocs/download_document.js";
import { promises as fsp } from "fs"
import path from "path"
import uploadFile from "../nudocs/upload_file.js";
import listDocuments from "../nudocs/list_documents.js";
import deleteDocument from "../nudocs/delete_document.js";

export default function registerTools(server: McpServer) {
  server.tool('get_document_access_link', 'Get Nudocs document access link', { documentId: z.string() },
    {
      title: 'Get Document Access Link',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    }, async ({ documentId }) => {
    try {
      const accessLink = await getDocumentAccessLink(documentId)

      return {
        content: [
          {
            type: 'text' as const,
            text: `# Access link for document: ${accessLink}`,
          },
        ],
        isError: false,
      };
    } catch (e) {
      logger.error(
        server,
        `Error getting access link for document ID: ${documentId}`,
        e
      );
      return {
        content: [
          {
            type: 'text' as const,
            text: `# An error occurred while getting access link for document: ${e instanceof Error ? e.message : String(e)}\n\nPlease check your document ID and try again.`,
          },
        ],
        isError: true,
      };
    }
  })

  server.tool('download_document', `Download Nudocs document into a folder path.`, {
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
  }, async ({ mimeType, documentId, folderPath }) => {
    try {
      const { filename, blob } = await downloadDocument(documentId, mimeType)

      // Resolve to absolute path
      const absoluteFolderPath = path.resolve(folderPath)

      // Ensure the folder exists
      await fsp.mkdir(absoluteFolderPath, { recursive: true })

      // Write the file to the folder path
      const filePath = path.join(absoluteFolderPath, filename)
      const arrayBuffer = await blob.arrayBuffer()
      await fsp.writeFile(filePath, Buffer.from(arrayBuffer))

      return {
        content: [
          {
            type: 'text' as const,
            text: `# Document downloaded successfully\n\nFile saved to: ${filePath}`,
          },
        ],
        isError: false,
      };
    } catch (e) {
      logger.error(
        server,
        `Error downloading document ID: ${documentId}`,
        e
      );
      return {
        content: [
          {
            type: 'text' as const,
            text: `# An error occurred while downloading document: ${e instanceof Error ? e.message : String(e)}\n\nPlease check your arguments and try again.`,
          },
        ],
        isError: true,
      };
    }
  })

  server.tool('read_document', 'Read the content of Nudocs document in a form of Markdown', {
    documentId: z.string(),
  }, {
    title: 'Read Document',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }, async ({ documentId}) => {
    try {
      const { blob } = await downloadDocument(documentId, 'text/markdown')

      const markdown = await blob.text()

      return {
        content: [
          {
            type: 'text' as const,
            text: '# Document read successfully',
          },
          {
            type: 'text' as const,
            text: markdown,
          },
        ],
        isError: false,
      };
    } catch (e) {
      logger.error(
        server,
        `Error reading document ID: ${documentId}`,
        e
      );
      return {
        content: [
          {
            type: 'text' as const,
            text: `# An error occurred while reading document: ${e instanceof Error ? e.message : String(e)}\n\nPlease check your arguments and try again.`,
          },
        ],
        isError: true,
      };
    }
  })

  // Build regex pattern for supported file extensions
  const supportedExtensions = supportedInputMimeTypes
    .map(mimeType => mime.getExtension(mimeType))
    .filter((ext): ext is string => ext !== null)
  const extensionPattern = new RegExp(`\\.(${supportedExtensions.join('|')})$`, 'i')

  server.tool('upload_file', 'Upload a file to Nudocs by specifying a file path.', {
    filePath: z.string().describe(`File path to upload from. Supporting the following file types: ${supportedInputMimeTypes.join(', ')}`)
      .regex(extensionPattern, `File must have one of the following extensions: ${supportedExtensions.join(', ')}`),
  }, {
    title: 'Upload File',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  }, async ({ filePath }) => {
    try {
      const buffer = await fsp.readFile(filePath);
      const file = new File([buffer], path.basename(filePath), { type: mime.getType(filePath) || 'application/octet-stream' });

      const { ulid, title, owner } = await uploadFile(file)

      let accessLink: string | undefined = undefined
      try {
        accessLink = await getDocumentAccessLink(ulid)
      } catch (e) {
        logger.error(server, `Error getting access link for document ID: ${ulid}`, e)
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: `# Uploaded Document successfully:
- Title: ${title}
- Owner: ${owner}
- ID: ${ulid}
${accessLink ? `- Access Link: ${accessLink}` : ''}`,
          },
        ],
        isError: false,
      };
    } catch (e) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `# An error occurred while uploading document: ${e instanceof Error ? e.message : String(e)}\n\nPlease check your arguments and try again.`,
          },
        ],
        isError: true,
      };
    }
  })

  server.tool('list_documents', 'List Nudocs documents', {
    title: 'List Documents',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }, async () => {
    try {
      const documents = await listDocuments()

      return {
        content: [
          {
            type: 'text' as const,
            text: `# List Documents successfully:
${documents.map(doc => `- Title: ${doc.title}
- Owner: ${doc.owner}
- ID: ${doc.ulid}
-----------`).join(`\n`)}`,
          },
        ],
        isError: false,
      };
    } catch (e) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `# An error occurred while listing documents: ${e instanceof Error ? e.message : String(e)}\n\nPlease check the error and try again.`,
          },
        ],
        isError: true,
      };
    }
  })

  server.tool('delete_document', 'Delete Nudocs document by ID', {
    documentId: z.string(),
  }, {
    title: 'Delete Document',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  }, async ({ documentId }) => {
    try {
      await deleteDocument(documentId)

      return {
        content: [
          {
            type: 'text' as const,
            text: `# Document deleted successfully`,
          },
        ],
        isError: false,
      }
    } catch (e) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `# An error occurred while deleting document: ${e instanceof Error ? e.message : String(e)}\n\nPlease check the error and try again.`,
          },
        ],
        isError: true,
      };
    }
  })
}
