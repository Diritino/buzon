import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { google } from "googleapis";
import { GoogleOAuthService, GOOGLE_DRIVE_OAUTH_SCOPE } from "../src/services/googleOAuth.service.js";
import { GoogleDriveService } from "../src/services/googleDrive.service.js";
import { createTestServer } from "./helpers/testApp.js";

function createFakeOAuthClientFactory({ tokensToReturn, captured = {} }) {
  return ({ clientId, clientSecret, redirectUri }) => {
    const realClient = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    return {
      generateAuthUrl(opts) {
        return realClient.generateAuthUrl(opts);
      },
      setCredentials(creds) {
        captured.credentialsSet = creds;
      },
      async getToken(code) {
        captured.exchangedCode = code;
        return { tokens: tokensToReturn };
      }
    };
  };
}

test("1. GET /api/v1/auth/google redirige a Google con access_type=offline, prompt=consent, scope drive.file y state", async (t) => {
  const ctx = await createTestServer({
    configOverrides: {
      googleClientId: "test-client-id.apps.googleusercontent.com",
      googleClientSecret: "super-secret-client-value",
      googleRedirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
      googleRefreshToken: ""
    }
  });
  t.after(() => ctx.close());

  const resp = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  assert.equal(resp.status, 302);

  const location = resp.headers.get("location");
  assert.ok(location);
  const authUrl = new URL(location);
  assert.equal(authUrl.origin, "https://accounts.google.com");
  assert.equal(authUrl.searchParams.get("access_type"), "offline");
  assert.equal(authUrl.searchParams.get("prompt"), "consent");
  assert.equal(authUrl.searchParams.get("scope"), GOOGLE_DRIVE_OAUTH_SCOPE);
  assert.equal(authUrl.searchParams.get("redirect_uri"), "http://127.0.0.1:3000/api/v1/auth/google/callback");
  assert.equal(authUrl.searchParams.get("client_id"), "test-client-id.apps.googleusercontent.com");

  const state = authUrl.searchParams.get("state");
  assert.ok(state && state.length >= 20);
  assert.equal(location.includes("super-secret-client-value"), false);
});

test("2. GET /api/v1/auth/google falla con 503 si faltan credenciales OAuth sin exponer secretos", async (t) => {
  const ctx = await createTestServer({
    configOverrides: {
      googleClientId: "",
      googleClientSecret: "",
      googleRedirectUri: ""
    }
  });
  t.after(() => ctx.close());

  const resp = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  assert.equal(resp.status, 503);
  const body = await resp.json();
  assert.equal(body.success, false);
  assert.equal(body.code, "GOOGLE_OAUTH_NOT_CONFIGURED");
});

test("3. Callback rechaza state faltante, inválido, expirado o reutilizado (protección CSRF)", async (t) => {
  const captured = {};
  const oauthService = new GoogleOAuthService({
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    oauthClientFactory: createFakeOAuthClientFactory({
      tokensToReturn: { access_token: "ya29.fake-access", refresh_token: "1//fake-refresh" },
      captured
    }),
    stateTtlMs: 5000
  });

  const ctx = await createTestServer({ oauthService });
  t.after(() => ctx.close());

  // Sin state
  const noStateResp = await fetch(`${ctx.baseUrl}/api/v1/auth/google/callback?code=abc`);
  assert.equal(noStateResp.status, 403);
  assert.equal((await noStateResp.json()).code, "OAUTH_STATE_INVALID");

  // State falsificado
  const forgedResp = await fetch(`${ctx.baseUrl}/api/v1/auth/google/callback?code=abc&state=forged-state`);
  assert.equal(forgedResp.status, 403);
  assert.equal((await forgedResp.json()).code, "OAUTH_STATE_INVALID");

  // State válido consumido una sola vez y bloqueado en reuso
  const startResp = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  const validState = new URL(startResp.headers.get("location")).searchParams.get("state");

  const okResp = await fetch(
    `${ctx.baseUrl}/api/v1/auth/google/callback?code=auth-code-123&state=${encodeURIComponent(validState)}`
  );
  assert.equal(okResp.status, 200);

  const replayResp = await fetch(
    `${ctx.baseUrl}/api/v1/auth/google/callback?code=auth-code-123&state=${encodeURIComponent(validState)}`
  );
  assert.equal(replayResp.status, 403);
  assert.equal((await replayResp.json()).code, "OAUTH_STATE_INVALID");

  // State expirado
  const shortLivedService = new GoogleOAuthService({
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    oauthClientFactory: createFakeOAuthClientFactory({ tokensToReturn: { access_token: "ya29.a" } }),
    stateTtlMs: 15
  });
  const { url: expiredUrl } = shortLivedService.createAuthorizationUrl();
  const expiredState = new URL(expiredUrl).searchParams.get("state");
  await new Promise((r) => setTimeout(r, 30));
  await assert.rejects(
    () => shortLivedService.handleCallback({ code: "code-1", state: expiredState }),
    (err) => err.statusCode === 403 && err.code === "OAUTH_STATE_INVALID"
  );
});

test("4. Callback intercambia el código, guarda refresh_token en .env sin exponer tokens ni sobrescribir otros valores", async (t) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "buzon-oauth-env-"));
  t.after(() => fs.rm(tempDir, { recursive: true, force: true }));

  const tempEnvPath = path.join(tempDir, ".env");
  await fs.writeFile(
    tempEnvPath,
    [
      "STORAGE_MODE=local",
      "GOOGLE_CLIENT_ID=test-client-id",
      "GOOGLE_CLIENT_SECRET=secret-value-xyz",
      "GOOGLE_REDIRECT_URI=http://127.0.0.1:3000/api/v1/auth/google/callback",
      "GOOGLE_REFRESH_TOKEN="
    ].join("\n") + "\n",
    "utf8"
  );

  const secretAccessToken = "ya29.SECRET_ACCESS_TOKEN_DO_NOT_LEAK";
  const secretRefreshToken = "1//SECRET_REFRESH_TOKEN_$&_DO_NOT_LEAK";
  const captured = {};

  const driveAdapter = new GoogleDriveService({
    authType: "oauth2",
    clientId: "test-client-id",
    clientSecret: "secret-value-xyz",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    refreshToken: ""
  });

  const oauthService = new GoogleOAuthService({
    clientId: "test-client-id",
    clientSecret: "secret-value-xyz",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    refreshToken: "",
    envFilePath: tempEnvPath,
    oauthClientFactory: createFakeOAuthClientFactory({
      tokensToReturn: {
        access_token: secretAccessToken,
        refresh_token: secretRefreshToken,
        scope: GOOGLE_DRIVE_OAUTH_SCOPE
      },
      captured
    }),
    onRefreshTokenSaved: (token) => {
      driveAdapter.config.refreshToken = token;
      driveAdapter.drive = null;
    }
  });

  const logs = [];
  const originalConsoleLog = console.log;
  const originalConsoleWarn = console.warn;
  const originalConsoleError = console.error;
  console.log = (...args) => logs.push(args.join(" "));
  console.warn = (...args) => logs.push(args.join(" "));
  console.error = (...args) => logs.push(args.join(" "));
  t.after(() => {
    console.log = originalConsoleLog;
    console.warn = originalConsoleWarn;
    console.error = originalConsoleError;
  });

  const ctx = await createTestServer({ storageAdapter: driveAdapter, oauthService });
  t.after(() => ctx.close());

  const startResp = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  const state = new URL(startResp.headers.get("location")).searchParams.get("state");

  const cbResp = await fetch(
    `${ctx.baseUrl}/api/v1/auth/google/callback?code=real-auth-code-001&state=${encodeURIComponent(state)}`
  );
  assert.equal(cbResp.status, 200);

  const rawBody = await cbResp.text();
  assert.equal(rawBody.includes(secretAccessToken), false);
  assert.equal(rawBody.includes(secretRefreshToken), false);
  assert.equal(rawBody.includes("secret-value-xyz"), false);

  const json = JSON.parse(rawBody);
  assert.equal(json.success, true);
  assert.equal(json.data.authorized, true);
  assert.equal(json.data.refreshTokenUpdated, true);
  assert.equal(json.data.hasRefreshToken, true);
  assert.equal(json.data.persistedToEnv, true);
  assert.equal(captured.exchangedCode, "real-auth-code-001");

  // Verificar que los logs no filtraron tokens ni secretos
  const allLogs = logs.join("\n");
  assert.equal(allLogs.includes(secretAccessToken), false);
  assert.equal(allLogs.includes(secretRefreshToken), false);
  assert.equal(allLogs.includes("secret-value-xyz"), false);

  // Verificar que .env conserva otras variables y guardó exactamente el refresh token (incluyendo $&)
  const envAfter = await fs.readFile(tempEnvPath, "utf8");
  assert.ok(envAfter.includes("STORAGE_MODE=local\n"));
  assert.ok(envAfter.includes(`GOOGLE_REFRESH_TOKEN=${secretRefreshToken}\n`));
  assert.equal(driveAdapter.config.refreshToken, secretRefreshToken);
});

test("5. Si Google no devuelve refresh_token en reautorización, conserva el refresh_token existente", async (t) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "buzon-oauth-keep-"));
  t.after(() => fs.rm(tempDir, { recursive: true, force: true }));

  const tempEnvPath = path.join(tempDir, ".env");
  const existingToken = "1//EXISTING_VALID_REFRESH_TOKEN";
  await fs.writeFile(tempEnvPath, `GOOGLE_REFRESH_TOKEN=${existingToken}\n`, "utf8");

  const oauthService = new GoogleOAuthService({
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    refreshToken: existingToken,
    envFilePath: tempEnvPath,
    oauthClientFactory: createFakeOAuthClientFactory({
      tokensToReturn: {
        access_token: "ya29.new-access-only",
        refresh_token: ""
      }
    })
  });

  const { url } = oauthService.createAuthorizationUrl();
  const state = new URL(url).searchParams.get("state");

  const result = await oauthService.handleCallback({ code: "code-without-refresh", state });
  assert.equal(result.authorized, true);
  assert.equal(result.refreshTokenUpdated, false);
  assert.equal(result.hasRefreshToken, true);
  assert.equal(oauthService.config.refreshToken, existingToken);

  const envAfter = await fs.readFile(tempEnvPath, "utf8");
  assert.equal(envAfter.trim(), `GOOGLE_REFRESH_TOKEN=${existingToken}`);
});

test("6. Ruta de estado administrativo protege contra visitantes no autorizados y nunca expone tokens", async (t) => {
  const secretRefresh = "1//NEVER_EXPOSE_IN_STATUS";
  const oauthService = new GoogleOAuthService({
    clientId: "test-client-id",
    clientSecret: "secret-client",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    refreshToken: secretRefresh,
    oauthClientFactory: createFakeOAuthClientFactory({ tokensToReturn: {} }),
    driveCheckFactory: () => async () => ({ data: { files: [] } })
  });

  // Sin ADMIN_API_TOKEN configurado -> 503
  const ctxNoAdmin = await createTestServer({
    oauthService,
    configOverrides: { adminApiToken: "" }
  });
  t.after(() => ctxNoAdmin.close());
  const noAdminResp = await fetch(`${ctxNoAdmin.baseUrl}/api/v1/auth/google/status`);
  assert.equal(noAdminResp.status, 503);

  // Con ADMIN_API_TOKEN configurado -> requiere Bearer válido
  const validAdminToken = "admin-token-con-mas-de-24-caracteres-seguro";
  const ctxWithAdmin = await createTestServer({
    oauthService,
    configOverrides: { adminApiToken: validAdminToken }
  });
  t.after(() => ctxWithAdmin.close());

  const unauthResp = await fetch(`${ctxWithAdmin.baseUrl}/api/v1/auth/google/status`);
  assert.equal(unauthResp.status, 401);

  const wrongResp = await fetch(`${ctxWithAdmin.baseUrl}/api/v1/auth/google/status`, {
    headers: { Authorization: "Bearer wrong-token-value-1234567890" }
  });
  assert.equal(wrongResp.status, 403);

  const authResp = await fetch(`${ctxWithAdmin.baseUrl}/api/v1/auth/google/status?verify=true`, {
    headers: { Authorization: `Bearer ${validAdminToken}` }
  });
  assert.equal(authResp.status, 200);
  const raw = await authResp.text();
  assert.equal(raw.includes(secretRefresh), false);
  assert.equal(raw.includes("secret-client"), false);
  const parsed = JSON.parse(raw);
  assert.deepEqual(parsed, {
    success: true,
    data: {
      configured: true,
      hasRefreshToken: true,
      scope: GOOGLE_DRIVE_OAUTH_SCOPE,
      driveConnected: true
    }
  });
});

test("7. Callback maneja error=access_denied, code faltante y fallos de intercambio sin filtrar detalles internos", async (t) => {
  const oauthService = new GoogleOAuthService({
    clientId: "test-client-id",
    clientSecret: "secret-client",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    oauthClientFactory: ({ clientId, clientSecret, redirectUri }) => {
      const realClient = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
      return {
        generateAuthUrl: (opts) => realClient.generateAuthUrl(opts),
        async getToken() {
          throw new Error("invalid_grant secret_client_leak");
        }
      };
    }
  });

  const ctx = await createTestServer({ oauthService });
  t.after(() => ctx.close());

  // 1) error=access_denied con state válido
  const r1 = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  const s1 = new URL(r1.headers.get("location")).searchParams.get("state");
  const deniedResp = await fetch(
    `${ctx.baseUrl}/api/v1/auth/google/callback?error=access_denied&state=${encodeURIComponent(s1)}`
  );
  assert.equal(deniedResp.status, 400);
  assert.equal((await deniedResp.json()).code, "OAUTH_AUTHORIZATION_DENIED");

  // 2) falta code con state válido
  const r2 = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  const s2 = new URL(r2.headers.get("location")).searchParams.get("state");
  const noCodeResp = await fetch(
    `${ctx.baseUrl}/api/v1/auth/google/callback?state=${encodeURIComponent(s2)}`
  );
  assert.equal(noCodeResp.status, 400);
  assert.equal((await noCodeResp.json()).code, "OAUTH_CODE_MISSING");

  // 3) fallo al intercambiar código
  const r3 = await fetch(`${ctx.baseUrl}/api/v1/auth/google`, { redirect: "manual" });
  const s3 = new URL(r3.headers.get("location")).searchParams.get("state");
  const failExchangeResp = await fetch(
    `${ctx.baseUrl}/api/v1/auth/google/callback?code=bad-code&state=${encodeURIComponent(s3)}`
  );
  assert.equal(failExchangeResp.status, 502);
  const failText = await failExchangeResp.text();
  assert.equal(failText.includes("secret_client_leak"), false);
  assert.equal(JSON.parse(failText).code, "OAUTH_TOKEN_EXCHANGE_FAILED");
});
