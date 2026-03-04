import fetch from "node-fetch";
import {getEnvironment} from "../mcp/environment.js";
import buildApiUrl from "./build_api_url.js";

export default async function downloadDocument(documentId: string, mimeType: string): Promise<{filename: string, blob: Blob}> {
  const env = getEnvironment()

  const response = await fetch(buildApiUrl(env.NUDOCS_SERVER_URL, `/api/public/documents/${documentId}`), {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.NUDOCS_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      mimeType: mimeType
    })
  })

  if (!response.ok) {
    const data = (await response.json()) as { error: string }
    throw new Error(`Failed to download document: ${data.error}`)
  }

  const blob = await response.blob()

  // Extract filename from Content-Disposition header
  const contentDisposition = response.headers.get('Content-Disposition')
  let filename = 'document'
  if (contentDisposition) {
    const filenameMatch = contentDisposition.match(/filename="?([^"]+)"?/)
    if (filenameMatch) {
      filename = filenameMatch[1]
    }
  }

  // Convert Blob to File
  return { filename, blob }
}
