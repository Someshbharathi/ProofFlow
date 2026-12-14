import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseConfig } from "@/lib/supabase/config";

const safeDiagnosticValue = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined;

function getAuthErrorDiagnostics(error: unknown) {
  if (typeof error !== "object" || error === null) return { reason: "auth_exchange_error" };
  const details = error as { code?: unknown; name?: unknown; status?: unknown };
  const reason = safeDiagnosticValue(details.code) ?? safeDiagnosticValue(details.name) ?? "auth_exchange_error";
  const type = safeDiagnosticValue(details.name);
  const status = typeof details.status === "number" && Number.isInteger(details.status) && details.status >= 100 && details.status <= 599
    ? String(details.status)
    : undefined;
  return { reason, type, status };
}

function getSafeFetchCause(error: unknown) {
  let current = error;
  let name: string | undefined;
  let message = "Fetch failed before an HTTP response";
  for (let depth = 0; depth < 4 && typeof current === "object" && current !== null; depth += 1) {
    const details = current as { name?: unknown; message?: unknown; cause?: unknown };
    name = safeDiagnosticValue(details.name) ?? name;
    const rawMessage = typeof details.message === "string" ? details.message.toLowerCase() : "";
    if (/enotfound|eai_again|dns|name resolution/.test(rawMessage)) message = "DNS resolution failed";
    else if (/econnrefused|connection refused/.test(rawMessage)) message = "Connection refused";
    else if (/econnreset|socket hang up|connection reset/.test(rawMessage)) message = "Connection reset";
    else if (/etimedout|timed out|timeout/.test(rawMessage)) message = "Connection timed out";
    else if (/certificate|tls|ssl/.test(rawMessage)) message = "TLS negotiation failed";
    else if (/proxy|tunnel/.test(rawMessage)) message = "Proxy connection failed";
    else if (/network is unreachable|no route to host/.test(rawMessage)) message = "Network route unavailable";
    current = details.cause;
  }
  return { name, message };
}

function isPkceTokenEndpoint(input: RequestInfo | URL) {
  try {
    const requestUrl = input instanceof Request ? input.url : input.toString();
    const url = new URL(requestUrl);
    return url.pathname.endsWith("/auth/v1/token") && url.searchParams.get("grant_type") === "pkce";
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const recoveryFlow = request.nextUrl.searchParams.get("flow") === "recovery";
  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.redirect(new URL(recoveryFlow ? "/reset-password?recovery=invalid" : "/login?error=auth_not_configured", request.url));
  }

  const roleParam = request.nextUrl.searchParams.get("role");
  const requestedRole = roleParam === "freelancer" ? "freelancer" : "client";
  let tokenExchangeAttempted = false;
  let tokenExchangeFetchCause: unknown = null;
  const diagnosticFetch: typeof fetch = async (input, init) => {
    const isTokenExchange = isPkceTokenEndpoint(input);
    if (isTokenExchange) tokenExchangeAttempted = true;
    try {
      return await fetch(input, init);
    } catch (cause) {
      if (isTokenExchange) tokenExchangeFetchCause = cause;
      throw cause;
    }
  };
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    return response;
  };
  const response = redirect(recoveryFlow ? "/reset-password?recovery=invalid" : "/login?error=oauth_missing_code");
  const supabase = createServerClient(config.url, config.key, {
    global: { fetch: diagnosticFetch },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError) {
    if (recoveryFlow) return redirect("/reset-password?recovery=invalid");
    const reason = safeDiagnosticValue(request.nextUrl.searchParams.get("error_code")) ?? safeDiagnosticValue(providerError) ?? "oauth_provider_error";
    response.headers.set("Location", new URL(`/login?error=oauth_provider_error&reason=${encodeURIComponent(reason)}`, request.url).toString());
    return response;
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return response;

  let exchangeData: Awaited<ReturnType<typeof supabase.auth.exchangeCodeForSession>>["data"] | null = null;
  let exchangeError: unknown = null;
  try {
    const result = await supabase.auth.exchangeCodeForSession(code);
    exchangeData = result.data;
    exchangeError = result.error;
  } catch (cause) {
    exchangeError = cause;
  }
  if (exchangeError || !exchangeData?.user) {
    if (recoveryFlow) {
      response.headers.set("Location", new URL("/reset-password?recovery=invalid", request.url).toString());
    } else {
      const diagnostics = getAuthErrorDiagnostics(exchangeError);
      const fetchCause = tokenExchangeFetchCause ? getSafeFetchCause(tokenExchangeFetchCause) : null;
      const verifierCookiePresent = request.cookies.getAll().some(({ name }) =>
        name.endsWith("-code-verifier") && !name.endsWith("-flows-code-verifier"),
      );
      const query = new URLSearchParams({
        error: "oauth_exchange_failed",
        reason: diagnostics.reason,
        verifier: verifierCookiePresent ? "present" : "missing",
        attempted: tokenExchangeAttempted ? "yes" : "no",
      });
      if (diagnostics.type) query.set("type", diagnostics.type);
      if (diagnostics.status) query.set("status", diagnostics.status);
      if (fetchCause?.name) query.set("cause_name", fetchCause.name);
      if (fetchCause) query.set("cause_message", fetchCause.message);
      response.headers.set("Location", new URL(`/login?${query.toString()}`, request.url).toString());
    }
    return response;
  }

  if (recoveryFlow) {
    response.headers.set("Location", new URL("/reset-password?recovery=1", request.url).toString());
    return response;
  }

  const user = exchangeData.user;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, role_confirmed")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    response.headers.set("Location", new URL("/login?error=profile_unavailable", request.url).toString());
    return response;
  }

  if (!profile.role_confirmed) {
    // Do not let the public OAuth role flow change a privileged profile.
    if (profile.role === "admin") {
      response.headers.set("Location", new URL("/login?error=profile_unavailable", request.url).toString());
      return response;
    }
    const { error: finalizeError } = await supabase.rpc("finalize_initial_profile", { requested_role: requestedRole });
    if (finalizeError) {
      // A concurrent callback may have finalized this profile; verify before failing.
      const { data: refreshedProfile } = await supabase
        .from("profiles")
        .select("role, role_confirmed")
        .eq("id", user.id)
        .maybeSingle();
      if (!refreshedProfile?.role_confirmed) {
        response.headers.set("Location", new URL("/login?error=profile_unavailable", request.url).toString());
        return response;
      }
    }
  }

  const { data: finalProfile, error: finalProfileError } = await supabase
    .from("profiles")
    .select("role, role_confirmed")
    .eq("id", user.id)
    .maybeSingle();
  if (finalProfileError || !finalProfile?.role_confirmed) {
    response.headers.set("Location", new URL("/login?error=profile_unavailable", request.url).toString());
    return response;
  }

  const destination = finalProfile.role === "admin" ? "/admin/dashboard" : finalProfile.role === "freelancer" ? "/freelancer/dashboard" : "/client/dashboard";
  response.headers.set("Location", new URL(destination, request.url).toString());
  return response;
}
