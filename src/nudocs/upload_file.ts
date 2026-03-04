import fetch from "node-fetch";
import {getEnvironment} from "../mcp/environment.js";
import buildApiUrl from "./build_api_url.js";

export default async function uploadFile(file: File) {
  const env = getEnvironment()

  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch(buildApiUrl(env.NUDOCS_SERVER_URL, "/api/public/documents"), {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.NUDOCS_API_KEY}`,
    },
    body: formData
  })

  if (!response.ok) {
    const data = (await response.json()) as { error: string }
    throw new Error(`Failed to get upload file: ${data.error}`)
  }

  return (await response.json()) as { ulid: string, title: string, owner: string }
}
