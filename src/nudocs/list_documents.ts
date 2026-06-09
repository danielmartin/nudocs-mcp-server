import fetch from "node-fetch";
import {getEnvironment} from "../mcp/environment.js";
import buildApiUrl from "./build_api_url.js";

export default async function listDocuments() {
  const env = getEnvironment()

  const response = await fetch(buildApiUrl(env.NUDOCS_SERVER_URL, "/api/public/documents"), {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${env.NUDOCS_API_KEY}`
    }
  })

  if (!response.ok) {
    const data = (await response.json()) as { error: string }
    throw new Error(`Failed to list documents: ${data.error}`)
  }

  return (await response.json()) as { ulid: string, title: string, owner: string }[]

}
