import fetch from "node-fetch";
import {getEnvironment} from "../mcp/environment.js";
import buildApiUrl from "./build_api_url.js";

export default async function deleteDocument(documentId: string) {
  const env = getEnvironment()

  const response = await fetch(buildApiUrl(env.NUDOCS_SERVER_URL, `/api/public/documents/${documentId}`), {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${env.NUDOCS_API_KEY}`
    },
    body: JSON.stringify({
      documentId: documentId
    })
  })

  if (!response.ok) {
    const data = (await response.json()) as { error: string }
    throw new Error(`Failed to delete document: ${data.error}`)
  }
}
