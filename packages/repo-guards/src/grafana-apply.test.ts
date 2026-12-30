import { execFile } from "node:child_process";
import { chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { REPO_ROOT } from "./repo.js";

/**
 * infra/grafana/apply.sh only ever runs for real in CI, against a shared stack. These tests
 * run it against fixtures/fake-gcx.sh, a stand-in that serves canned lists and records every
 * call, so its upsert logic and its failure handling are proven before it writes anything.
 * The wait before the first gcx call is the one real request: it goes to a local HTTP server.
 */

const run = promisify(execFile);
const APPLY = join(REPO_ROOT, "infra/grafana/apply.sh");
const FAKE_GCX = join(import.meta.dirname, "fixtures", "fake-gcx.sh");

const SITE_JOB = "tarkovgunsmith-site";
const SITE_TARGET = "https://tarkovgunsmith.undermybed.dev/builder";
const API_JOB = "tarkovgunsmith-api";
const API_TARGET = "https://api.tarkovgunsmith.undermybed.dev/healthz";

const check = (job: string, target: string, id: number) => ({
  metadata: { name: `${job}-${id}` },
  spec: { job, target },
});
const existingContactPoint = [{ uid: "tarkovgunsmith-email", name: "TarkovGunsmith email" }];
const existingFaroApp = [
  {
    metadata: { name: "tarkovgunsmith-web-7" },
    spec: {
      name: "tarkovgunsmith-web",
      appKey: "abc123",
      collectEndpointURL: "https://faro-collector-prod-us-west-0.grafana.net/collect",
    },
  },
];

interface Seed {
  contactPoints?: unknown;
  checks?: unknown;
  faroApps?: unknown;
}

interface Outcome {
  code: number;
  calls: string[];
  stderr: string;
  output: string;
}

const answer = (status: number) => (_: IncomingMessage, res: ServerResponse) => {
  res.writeHead(status).end();
};
const hang = () => undefined;

// Stands in for the stack's API. Requests take replies in turn; the last one repeats.
let replies: ((req: IncomingMessage, res: ServerResponse) => void)[] = [];
let requests: { url: string | undefined; authorization: string | undefined }[] = [];
const grafana = createServer((req, res) => {
  requests.push({ url: req.url, authorization: req.headers.authorization });
  replies[Math.min(requests.length, replies.length) - 1]?.(req, res);
});
beforeAll(async () => {
  await new Promise<void>((resolve) => grafana.listen(0, "127.0.0.1", resolve));
});
afterAll(() => {
  grafana.closeAllConnections();
  grafana.close();
});
beforeEach(() => {
  replies = [answer(200)];
  requests = [];
});

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

beforeAll(async () => {
  // apply.sh needs these besides gcx. CI's runner image has them; locally mise provides yq.
  // A missing tool fails here, by name, instead of as a confusing apply failure below.
  await run("bash", [
    "-c",
    "command -v curl && command -v jq && command -v yq && command -v envsubst",
  ]);
});

function newState(seed: Seed): string {
  const state = mkdtempSync(join(tmpdir(), "fake-gcx-"));
  dirs.push(state);
  const write = (name: string, value: unknown) =>
    writeFileSync(join(state, name), JSON.stringify(value ?? []));
  write("contact-points.json", seed.contactPoints);
  write("checks.json", seed.checks);
  write("faro-apps.json", seed.faroApps);
  writeFileSync(join(state, "calls"), "");
  cpSync(FAKE_GCX, join(state, "gcx"));
  chmodSync(join(state, "gcx"), 0o755);
  return state;
}

async function apply(state: string, fail?: string): Promise<Outcome> {
  const output = join(state, "github-output");
  writeFileSync(output, "");
  const env = {
    ...process.env,
    PATH: `${state}:${process.env["PATH"] ?? ""}`,
    FAKE_GCX_STATE: state,
    FAKE_GCX_FAIL: fail ?? "",
    GITHUB_OUTPUT: output,
    GRAFANA_SERVER: `http://127.0.0.1:${(grafana.address() as AddressInfo).port}`,
    GRAFANA_WAIT_SECONDS: "4",
    GRAFANA_WAIT_ATTEMPT_SECONDS: "1",
    GRAFANA_TOKEN: "fake",
    GRAFANA_STACK_ID: "1",
    GRAFANA_PROVIDER_SYNTH_SM_URL: "https://sm.example",
    GRAFANA_PROVIDER_SYNTH_SM_TOKEN: "fake",
    GRAFANA_ALERT_EMAIL: "alerts@example.org",
  };
  const { code, stderr } = await run("bash", [APPLY], { env }).then(
    (done) => ({ code: 0, stderr: done.stderr }),
    (error: unknown) => {
      const failed = error as { code?: number; stderr?: string };
      return { code: failed.code ?? -1, stderr: failed.stderr ?? "" };
    },
  );
  const calls = readFileSync(join(state, "calls"), "utf8").split("\n").filter(Boolean);
  return { code, calls, stderr, output: readFileSync(output, "utf8") };
}

const creates = (calls: string[]) => calls.filter((call) => / create( |$)/.test(call));
const updates = (calls: string[]) =>
  calls.filter((call) => / update /.test(call) && !call.includes("--dry-run"));

// Every test runs the real script, some of them twice: about 4 s each on a CI runner, too close
// to the default 5 s limit.
describe("infra/grafana/apply.sh", { timeout: 20_000 }, () => {
  it("makes no gcx call until Grafana has answered", async () => {
    const state = newState({ checks: null });
    const callsSoFar = () => readFileSync(join(state, "calls"), "utf8");
    let callsWhenReady: string | undefined;
    replies = [
      hang,
      answer(503),
      (req, res) => {
        callsWhenReady ??= callsSoFar();
        answer(200)(req, res);
      },
    ];
    const result = await apply(state);
    expect(result.code).toBe(0);
    expect(callsWhenReady).toBe("");
    // The request gcx itself makes first, with the token: anything less may answer sooner.
    expect(requests).toEqual(Array(3).fill({ url: "/apis", authorization: "Bearer fake" }));
    expect(result.calls[0]).toMatch(/^resources push /);
  });

  it.each([
    ["never answers", hang],
    ["keeps answering 503", answer(503)],
  ])("stops, with no gcx call, when Grafana %s", async (_, reply) => {
    replies = [reply];
    const result = await apply(newState({ checks: null }));
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("::error::Grafana did not answer");
    expect(requests.length).toBeGreaterThan(1);
    expect(result.calls).toEqual([]);
    expect(result.output).toBe("");
  });

  it("does not wait on a refused token: Grafana is up, and gcx reports the refusal", async () => {
    replies = [answer(401)];
    const result = await apply(newState({ checks: null }), "resources push");
    expect(requests).toHaveLength(1);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("fake gcx: failing resources push");
  });

  it("creates everything on an empty stack, where gcx lists checks as null", async () => {
    const state = newState({ checks: null });
    const result = await apply(state);
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(creates(result.calls).filter((c) => !c.includes("--dry-run"))).toEqual([
      expect.stringMatching(/^alert contact-points create /),
      expect.stringMatching(/^synthetic-monitoring checks create /),
      expect.stringMatching(/^synthetic-monitoring checks create /),
      expect.stringMatching(/^frontend apps create /),
    ]);
    expect(result.output).toBe(
      "faro_url=https://faro-collector-prod-us-west-0.grafana.net/collect/abc123\n",
    );
    // The address comes from the secret, filled in at apply time.
    expect(readFileSync(join(state, "contact-point-sent.yaml"), "utf8")).toContain(
      "addresses: alerts@example.org",
    );
  });

  it("creates nothing on a second run against the state the first one left", async () => {
    const state = newState({ checks: null });
    expect((await apply(state)).code).toBe(0);
    writeFileSync(join(state, "calls"), "");
    const second = await apply(state);
    expect(second.code).toBe(0);
    expect(creates(second.calls)).toEqual([]);
    expect(updates(second.calls)).toHaveLength(4);
  });

  it("updates a check that matches by job and target, by its <job>-<id> name", async () => {
    const state = newState({
      contactPoints: existingContactPoint,
      checks: [check(SITE_JOB, SITE_TARGET, 41), check(API_JOB, API_TARGET, 42)],
      faroApps: existingFaroApp,
    });
    const result = await apply(state);
    expect(result.code).toBe(0);
    expect(creates(result.calls)).toEqual([]);
    expect(updates(result.calls)).toEqual([
      expect.stringMatching(/^alert contact-points update tarkovgunsmith-email /),
      // checks/*.yaml in glob order: api.yaml, then site.yaml.
      expect.stringMatching(new RegExp(`^synthetic-monitoring checks update ${API_JOB}-42 `)),
      expect.stringMatching(new RegExp(`^synthetic-monitoring checks update ${SITE_JOB}-41 `)),
      expect.stringMatching(/^frontend apps update tarkovgunsmith-web-7 /),
    ]);
  });

  it("refuses to choose between two matching checks, and creates nothing", async () => {
    const state = newState({
      contactPoints: existingContactPoint,
      checks: [
        check(API_JOB, API_TARGET, 42),
        check(SITE_JOB, SITE_TARGET, 41),
        check(SITE_JOB, SITE_TARGET, 43),
      ],
      faroApps: existingFaroApp,
    });
    const result = await apply(state);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain(`2 objects match check ${SITE_JOB}`);
    expect(creates(result.calls)).toEqual([]);
    expect(result.output).toBe("");
  });

  it("stops when a list fails, rather than reading it as empty and creating a duplicate", async () => {
    const state = newState({ contactPoints: existingContactPoint, faroApps: existingFaroApp });
    const result = await apply(state, "synthetic-monitoring checks list");
    expect(result.code).not.toBe(0);
    // The stop happened at the failed list: it is named, and it is the last call made.
    expect(result.stderr).toContain("fake gcx: failing synthetic-monitoring checks list");
    expect(result.calls.at(-1)).toMatch(/^synthetic-monitoring checks list /);
    expect(creates(result.calls)).toEqual([]);
    expect(result.output).toBe("");
  });

  it("stops when a lookup's jq fails inside $(...), which only inherit_errexit catches", async () => {
    // An array of non-objects passes the array check, then `.spec.job` fails inside
    // one_or_none, which runs in a command substitution.
    const state = newState({
      contactPoints: existingContactPoint,
      checks: ["x"],
      faroApps: existingFaroApp,
    });
    const result = await apply(state);
    expect(result.code).not.toBe(0);
    expect(creates(result.calls)).toEqual([]);
    expect(result.output).toBe("");
  });

  it("uses a collector endpoint that already ends in the app key as it is", async () => {
    const state = newState({
      contactPoints: existingContactPoint,
      checks: [check(SITE_JOB, SITE_TARGET, 41), check(API_JOB, API_TARGET, 42)],
      faroApps: [
        {
          metadata: { name: "tarkovgunsmith-web-7" },
          spec: {
            name: "tarkovgunsmith-web",
            appKey: "abc123",
            collectEndpointURL: "https://faro-collector-prod-us-west-0.grafana.net/collect/abc123/",
          },
        },
      ],
    });
    const result = await apply(state);
    expect(result.code).toBe(0);
    expect(result.output).toBe(
      "faro_url=https://faro-collector-prod-us-west-0.grafana.net/collect/abc123\n",
    );
  });

  it("stops when a list returns something other than an array", async () => {
    const state = newState({
      contactPoints: { message: "unauthorized" },
      checks: [],
      faroApps: existingFaroApp,
    });
    const result = await apply(state);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("did not return a JSON array");
    expect(creates(result.calls)).toEqual([]);
  });

  it("stops when the Faro update fails, and outputs no URL", async () => {
    const state = newState({
      contactPoints: existingContactPoint,
      checks: [check(SITE_JOB, SITE_TARGET, 41), check(API_JOB, API_TARGET, 42)],
      faroApps: existingFaroApp,
    });
    const result = await apply(state, "frontend apps update");
    expect(result.code).not.toBe(0);
    expect(creates(result.calls)).toEqual([]);
    expect(result.output).toBe("");
  });
});
