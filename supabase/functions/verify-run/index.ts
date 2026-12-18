import { handleVerifyRunRequest } from "./handler.ts";

type DenoRuntime = {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const denoRuntime = (globalThis as unknown as { Deno?: DenoRuntime }).Deno;

if (denoRuntime) {
  denoRuntime.serve((req: Request) =>
    handleVerifyRunRequest(req, {
      supabaseUrl: denoRuntime.env.get("SUPABASE_URL") ?? "",
      serviceRoleKey: denoRuntime.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    }),
  );
}
