import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export async function probeModelEndpoint(baseUrl, options = {}) {
  const endpoint = modelListEndpoint(baseUrl);
  const timeoutMs = options.timeoutMs ?? 10_000;
  try {
    const response = await (options.fetchImpl ?? fetch)(endpoint, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" }
    });
    await response.body?.cancel().catch(() => undefined);
    return {
      reachable: true,
      classification: response.status === 401 || response.status === 403 ? "authentication_required" : "http_response",
      status: response.status,
      endpointOrigin: new URL(endpoint).origin
    };
  } catch (error) {
    return {
      reachable: false,
      classification: isTimeout(error) ? "timeout" : "connection_failed",
      transportCode: safeTransportCode(error),
      endpointOrigin: new URL(endpoint).origin
    };
  }
}

export function modelListEndpoint(baseUrl) {
  const url = new URL(baseUrl);
  if (url.username.length > 0 || url.password.length > 0 || url.search.length > 0 || url.hash.length > 0) throw new Error("Model endpoint must not contain credentials, query, or fragment");
  const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "::1";
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) throw new Error("Model endpoint smoke requires HTTPS or loopback HTTP");
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/models`;
  return url.toString();
}

function safeTransportCode(error) {
  const found = findTransportCode(error);
  return found !== undefined && /^[A-Z0-9_]{1,48}$/.test(found) ? found : "UNAVAILABLE";
}

function findTransportCode(error, depth = 0) {
  if (depth > 4 || typeof error !== "object" || error === null) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) {
    const causeCode = findTransportCode(error.cause, depth + 1);
    if (causeCode !== undefined) return causeCode;
  }
  if ("errors" in error && Array.isArray(error.errors)) {
    for (const nested of error.errors) {
      const nestedCode = findTransportCode(nested, depth + 1);
      if (nestedCode !== undefined) return nestedCode;
    }
  }
  return undefined;
}

function isTimeout(error) {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /timeout|timed out|etimedout|aborterror/i.test(message);
}

function argumentValue(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function isDirectEntrypoint() {
  return process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isDirectEntrypoint()) {
  const baseUrl = argumentValue(process.argv.slice(2), "--base-url");
  if (baseUrl === undefined) {
    console.error("Usage: node scripts/model-endpoint-smoke.mjs --base-url <provider-base-url>");
    process.exitCode = 2;
  } else {
    probeModelEndpoint(baseUrl).then((result) => {
      console.log(JSON.stringify(result));
      process.exitCode = result.reachable ? 0 : 2;
    }).catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    });
  }
}
