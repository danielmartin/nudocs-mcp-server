export default function buildApiUrl(serverUrl: string, path: string): string {
  const normalizedServerUrl = serverUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizedServerUrl}${normalizedPath}`;
}
