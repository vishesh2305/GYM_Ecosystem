import { handle, type Env } from "./proxy";

// Only /api/* reaches this Worker (wrangler.jsonc run_worker_first); everything else is the app's files.
export default {
  fetch: (request, env) => handle(request, env),
} satisfies ExportedHandler<Env>;
