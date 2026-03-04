import fetch from "node-fetch";
import {getEnvironment} from "../mcp/environment.js";
import buildApiUrl from "./build_api_url.js";

export default async function getDocumentAccessLink(documentId: string): Promise<string> {
  const env = getEnvironment()

  const response = await fetch(buildApiUrl(env.NUDOCS_SERVER_URL, `/api/public/documents/${documentId}`), {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${env.NUDOCS_API_KEY}`
    }
  })

  if (!response.ok) {
    const data = (await response.json()) as { error: string }
    throw new Error(`Failed to get access link: ${data.error}`)
  }

  const data = (await response.json()) as {url: string}

  return data.url
}
