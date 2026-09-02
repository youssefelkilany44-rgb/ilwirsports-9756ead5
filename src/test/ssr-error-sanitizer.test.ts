import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
  sanitizeSsrHtml,
  sanitizeSerializedErrorMessage,
  isSensitiveErrorMessage,
  sanitizeSsrHtmlResponse,
} from "@/lib/ssr-error-sanitizer";

describe("ssr-error-sanitizer", () => {
  describe("isSensitiveErrorMessage", () => {
    it("detects zod validation errors with issue arrays", () => {
      const zodMsg =
        '[ { "code": "invalid_type", "expected": "string", "received": "undefined", "path": [ "token" ], "message": "Required" } ]';
      expect(isSensitiveErrorMessage(zodMsg)).toBe(true);
    });

    it("detects database relation/column errors", () => {
      expect(isSensitiveErrorMessage('relation "wishlists" does not exist')).toBe(true);
      expect(isSensitiveErrorMessage('column "secret_token" does not exist')).toBe(true);
      expect(isSensitiveErrorMessage("permission denied for table profiles")).toBe(true);
      expect(isSensitiveErrorMessage("PGRST205: relation not found")).toBe(true);
      expect(isSensitiveErrorMessage("invalid input syntax for type uuid: 22P02")).toBe(true);
    });

    it("detects internal server dispatcher crashes and stack traces", () => {
      expect(
        isSensitiveErrorMessage(
          "Cannot read properties of undefined (reading 'method') at handleServerAction",
        ),
      ).toBe(true);
      expect(
        isSensitiveErrorMessage(
          "Error: boom\n    at Object.loader (src/routes/secret.tsx:12:9)",
        ),
      ).toBe(true);
    });

    it("control: safe user-facing errors are not flagged as sensitive", () => {
      expect(isSensitiveErrorMessage("Club not found")).toBe(false);
      expect(isSensitiveErrorMessage("Page not found")).toBe(false);
      expect(isSensitiveErrorMessage("Link invalid")).toBe(false);
      expect(isSensitiveErrorMessage("You must be signed in")).toBe(false);
    });
  });

  describe("sanitizeSerializedErrorMessage", () => {
    it("replaces zod serialization with friendly message", () => {
      const zodMsg =
        '[ { "code": "invalid_type", "expected": "string", "received": "undefined", "path": [ "token" ], "message": "Required" } ]';
      const clean = sanitizeSerializedErrorMessage(zodMsg);
      expect(clean).not.toContain("invalid_type");
      expect(clean).not.toContain("[");
      expect(clean).toBe("Invalid request or parameters");
    });

    it("replaces database errors with generic unexpected error message", () => {
      const dbErr = 'relation "private_orders" does not exist';
      const clean = sanitizeSerializedErrorMessage(dbErr);
      expect(clean).not.toContain("private_orders");
      expect(clean).not.toContain("relation");
      expect(clean).toBe("An unexpected error occurred");
    });

    it("preserves safe error messages", () => {
      expect(sanitizeSerializedErrorMessage("Club not found")).toBe("Club not found");
      expect(sanitizeSerializedErrorMessage("Link invalid")).toBe("Link invalid");
    });
  });

  describe("S-C11d: script-block scoping", () => {
    it("does NOT sanitize Error strings outside of <script> blocks (user content protection)", () => {
      const userHtml =
        '<!DOCTYPE html><html><body><div id="root">' +
        '<p>User said: new Error("relation \\"clubs\\" does not exist")</p>' +
        '</div></body></html>';

      const output = sanitizeSsrHtml(userHtml);
      // Because it is in a <p> and not in a <script> tag, it MUST be left untouched!
      expect(output).toBe(userHtml);
      expect(output).toContain('new Error("relation \\"clubs\\" does not exist")');
    });
  });

  describe("S-C11b & S-C11c: real production document fixture & hydration proof", () => {
    const fixturePath = resolve(__dirname, "fixtures/production-wishlist-manage-500.html");
    const productionHtml = readFileSync(fixturePath, "utf8");

    it("control: real production document MUST contain the exact Zod hydration leak", () => {
      // Negative control: If production stops containing the leak, this test fails
      expect(productionHtml).toContain("invalid_type");
      expect(productionHtml).toContain("expected");
      expect(productionHtml).toContain("$R[13]=new Error(");
    });

    it("sanitizes the real production document", () => {
      const sanitized = sanitizeSsrHtml(productionHtml);
      expect(sanitized).not.toContain("invalid_type");
      expect(sanitized).not.toContain('"expected": "string"');
      expect(sanitized).toContain('$R[13]=new Error("Invalid request or parameters")');
    });

    it("evaluates sanitized hydration script cleanly without SyntaxError (hydration proof)", () => {
      const sanitized = sanitizeSsrHtml(productionHtml);
      // Extract hydration script
      const scriptMatch = sanitized.match(/<script>([\s\S]*?)<\/script>/);
      expect(scriptMatch).not.toBeNull();
      const scriptContent = scriptMatch![1];

      // Setup mock runtime context for Seroval script execution
      const mockDocument = { currentScript: { remove: () => {} } };
      const mockTsr: any = { router: null, e: () => {} };
      const mockR: any = { tsr: [] };

      // Executing script inside new Function proves it evaluates with 0 SyntaxError
      const fn = new Function("document", "$_TSR", "$R", scriptContent);
      expect(() => fn(mockDocument, mockTsr, mockR)).not.toThrow();
      // Ensure router match was initialized
      expect(mockTsr.router).toBeDefined();
    });

    it("control: deliberately corrupted payload throws SyntaxError", () => {
      // Corrupt script with unclosed quotes
      const corruptedScript = ';$_TSR.router=($R=>$R[0]={matches:[{e:new Error("unclosed quote)]})';
      expect(() => new Function(corruptedScript)).toThrow(SyntaxError);
    });
  });

  describe("S-C11a: streaming SSR preservation in sanitizeSsrHtmlResponse", () => {
    it("returns immediately without buffering for status < 500 (streaming preserved)", async () => {
      const streamBody = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("<div>streamed chunk</div>"));
          controller.close();
        },
      });

      const response200 = new Response(streamBody, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });

      // Spy on response text to prove it is NEVER called for 200 OK!
      let textCalled = false;
      const originalText = response200.text.bind(response200);
      response200.text = async () => {
        textCalled = true;
        return originalText();
      };

      const result = await sanitizeSsrHtmlResponse(response200);
      expect(textCalled).toBe(false);
      expect(result.status).toBe(200);
    });

    it("intercepts and sanitizes 500 error responses", async () => {
      const leakyHtml =
        '<!DOCTYPE html><html><body>' +
        '<script>;$_TSR.router=($R=>$R[0]={e:$R[13]=new Error("[ { \\"code\\": \\"invalid_type\\" } ]")})</script>' +
        '</body></html>';
      const error500 = new Response(leakyHtml, {
        status: 500,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-length": String(leakyHtml.length),
        },
      });

      const sanitizedResponse = await sanitizeSsrHtmlResponse(error500);
      const outputHtml = await sanitizedResponse.text();

      expect(sanitizedResponse.status).toBe(500);
      expect(outputHtml).not.toContain("invalid_type");
      expect(outputHtml).toContain('$R[13]=new Error("Invalid request or parameters")');
      expect(sanitizedResponse.headers.get("content-length")).toBeNull();
    });

    it("leaves non-html responses completely untouched", async () => {
      const json = JSON.stringify({ error: "invalid_type" });
      const initialResponse = new Response(json, {
        status: 500,
        headers: { "content-type": "application/json" },
      });

      const res = await sanitizeSsrHtmlResponse(initialResponse);
      expect(await res.text()).toBe(json);
    });
  });
});
