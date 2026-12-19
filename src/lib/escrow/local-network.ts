export function isLoopbackHttpEndpoint(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const endpoint = new URL(value);
    return endpoint.protocol === "http:" &&
      ["localhost", "127.0.0.1", "::1", "[::1]"].includes(endpoint.hostname) &&
      !endpoint.username && !endpoint.password && endpoint.pathname === "/" &&
      !endpoint.search && !endpoint.hash;
  } catch {
    return false;
  }
}
