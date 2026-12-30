// What the deploy workflows promise, read from their YAML with small text checks. GitHub itself can't run here, so these
// prove what the files say; what GitHub does with them is checked on the rehearsal. Plan Task 8.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { REHEARSAL_WORKER, ROLLBACK_MESSAGE, SWITCH_TAG } from '../../../tools/deploy-lib.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const read = (file: string) => readFileSync(join(REPO, file), 'utf8').replace(/\r\n/g, '\n');
const workflow = (name: string) => read(`.github/workflows/${name}`);
const DEPLOYING = ['deploy.yml', 'emergency.yml', 'preview.yml', 'rehearsal.yml'];

/** The text of each job under `jobs:`, by name. */
function jobsOf(text: string): Record<string, string> {
  const body = text.slice(text.indexOf('\njobs:\n') + '\njobs:\n'.length);
  const parts = body.split(/^ {2}(?=[A-Za-z0-9_-]+:\n)/m).filter((part) => part.trim());
  return Object.fromEntries(parts.map((part) => [part.slice(0, part.indexOf(':')), part]));
}
/** A job's lines before `steps:`. */
const headOf = (job: string) => job.slice(0, job.indexOf('\n    steps:\n'));
/** A job's steps, each as its own text. */
const stepsOf = (job: string) => job.slice(job.indexOf('\n    steps:\n') + '\n    steps:\n'.length).split(/^ {6}- /m).filter((step) => step.split('\n').some((line) => line.trim() && !line.trim().startsWith('#')));
const ifOf = (step: string) => /^\s*if: (.*)$/m.exec(step)?.[1] ?? '';
const runOf = (step: string) => {
  const at = step.search(/^\s*run: /m);
  return at < 0 ? '' : step.slice(at);
};
const job = (file: string, name: string) => {
  const found = jobsOf(workflow(file))[name];
  if (found === undefined) throw new Error(`${file} has no job ${name}`);
  return found;
};
test('[CI-WEBKIT-RUNTIME] WebKit runs in the same versioned Playwright image as the other browsers', () => {
  const packageJson = JSON.parse(read('package.json')) as { devDependencies: { '@playwright/test': string } };
  const image = `mcr.microsoft.com/playwright:v${packageJson.devDependencies['@playwright/test']}-noble`;
  const webkit = job('pull-request.yml', 'webkit-smoke');
  for (const body of [webkit, job('pull-request.yml', 'browser-shard')]) expect(headOf(body)).toContain(`image: ${image}`);
  expect(webkit).not.toMatch(/install-deps|--with-deps|\bdpkg\b|\bapt-get\b/);
  expect(webkit).toContain('npx playwright test --project=app-webkit-smoke');
});

test('[CI-BROWSER-SHARDS] all three desktop parts, ten phone parts and budgets stay in the required browser check', () => {
  const shards = job('pull-request.yml', 'browser-shard');
  const matrix = headOf(shards).match(/^ +part: \[(.*)\]$/m)?.[1];
  expect(matrix?.split(', ')).toEqual([
    "'1/3'", "'2/3'", "'3/3'",
    ...Array.from({ length: 10 }, (_, i) => `'phone ${i + 1}/10'`),
    "'budgets'",
  ]);
  expect(shards).toContain('WAYFINCH_PHONE_APART=1 npx playwright test --shard="$part"');
  expect(shards).toContain('timeout-minutes: 15');
  expect(shards).toContain('fail-fast: false');
  expect(shards).toContain('This part ran no test.');
  expect(shards).toContain('npx playwright test --project=app-phone --project=app-phone-light --workers=1 --shard="${part#phone }"');
  expect(shards).toContain('node tools/build.mjs --launch=on --out="$WAYFINCH_E2E_SITES/launch"');
  expect(shards).toContain('node tools/build.mjs --launch=on --test-hooks --out="$WAYFINCH_E2E_SITES/hooks"');
  expect(shards).toContain("if [ \"$part\" = budgets ]; then npx playwright test --project=app-budgets");
  expect(headOf(job('pull-request.yml', 'browser'))).toContain('needs: browser-shard');
});

const triggersOf = (text: string) => {
  const on = /^on:\n((?: {2}.*\n|\n)+)/m.exec(text)?.[1] ?? '';
  return [...on.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]);
};

describe('deploy.yml: who may start it, and what a merge does', () => {
  test('[DEP-TRIGGERS] it follows the checks on main only: conclusion, event, branch and repository all checked', () => {
    const text = workflow('deploy.yml');
    expect(triggersOf(text)).toEqual(['workflow_run']);
    expect(text).toMatch(/workflow_run:\n\s+workflows: \[Pull request checks\]\n\s+types: \[completed\]\n\s+branches: \[main\]/);
    expect(workflow('pull-request.yml')).toMatch(/^name: Pull request checks$/m);
    const head = headOf(job('deploy.yml', 'decide'));
    const gate = /if: >-\n((?: {6}.*\n)+)/.exec(`${head}\n`)?.[1]?.trim().replace(/\s*\n\s*/g, ' ');
    expect(gate).toBe("github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push' && github.event.workflow_run.head_branch == 'main' && github.event.workflow_run.head_repository.full_name == github.repository");
    for (const name of ['decide', 'deploy']) {
      expect(job('deploy.yml', name)).toContain('ref: ${{ github.event.workflow_run.head_sha }}');
    }
  });

  test('[DEP-TRIGGERS] approve skipped means deploy skipped: deploy needs approve, with no always() on the job', () => {
    const approve = job('deploy.yml', 'approve');
    expect(headOf(approve)).toMatch(/needs: decide\n/);
    expect(ifOf(headOf(approve))).toBe("needs.decide.outputs.changed == 'true'");
    expect(headOf(approve)).toContain('environment: production-approval');
    expect(stepsOf(approve)).toHaveLength(1);
    expect(stepsOf(approve)[0]).toContain('echo');
    expect(headOf(approve)).not.toContain('timeout-minutes');
    expect(approve).not.toContain('secrets.');

    const head = headOf(job('deploy.yml', 'deploy'));
    expect(head).toMatch(/needs: approve\n/);
    expect(ifOf(head)).toBe("needs.approve.result == 'success'");
    for (const job of Object.values(jobsOf(workflow('deploy.yml')))) expect(headOf(job)).not.toMatch(/always\(\)|failure\(\)|cancelled\(\)|continue-on-error/);
    expect(job('deploy.yml', 'decide')).toContain('changed: ${{ steps.compare.outputs.changed }}');
  });

  test('[DEP-TRIGGERS] the token stands only behind the production environment: approve has none, decide has none', () => {
    expect(headOf(job('deploy.yml', 'deploy'))).toContain('environment: production\n');
    expect(job('deploy.yml', 'decide')).not.toContain('environment:');
    expect(job('deploy.yml', 'decide')).not.toContain('CLOUDFLARE');
    expect(job('deploy.yml', 'decide')).not.toContain('wrangler');
    for (const file of DEPLOYING) expect(workflow(file)).not.toContain('secrets.CLOUDFLARE_API_TOKEN');
    expect(job('deploy.yml', 'deploy')).toContain('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_WORKER_TOKEN }}');
    expect(job('deploy.yml', 'deploy')).toContain('CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}');
  });

  test('[DEP-LATCH] decide asks the build\'s latch, and only its outputs open approve or the check', () => {
    const steps = stepsOf(job('deploy.yml', 'decide'));
    const compare = steps.find((step) => step.includes('id: compare')) ?? '';
    expect(runOf(compare)).toMatch(/deploy-check\.mjs --decide --build dist\/build\.json --config build\.config\.json --origin "\$LIVE_ORIGIN"/);
    const artifact = steps.find((step) => step.includes('upload-artifact')) ?? '';
    expect(ifOf(artifact)).toBe("steps.compare.outputs.changed == 'true'");
  });

  test('[DEP-LATCH] decide may read the approval environment, and deployWithoutReviewer is off', () => {
    const decideJob = job('deploy.yml', 'decide');
    expect(headOf(decideJob)).toMatch(/permissions:\n\s+contents: read\n\s+issues: write\n\s+actions: read/);
    const compare = stepsOf(decideJob).find((step) => step.includes('id: compare')) ?? '';
    expect(compare).toContain('GH_TOKEN: ${{ github.token }}');
    expect(workflow('deploy.yml')).toContain('GH_REPO: ${{ github.repository }}');
    expect(JSON.parse(read('build.config.json'))).toMatchObject({ deployWithoutReviewer: false });
  });

  test('[DEP-UNCHANGED] the unchanged build\'s check runs in decide, and reports; decide can\'t upload', () => {
    const steps = stepsOf(job('deploy.yml', 'decide'));
    const check = steps.find((step) => step.includes('--report')) ?? '';
    expect(ifOf(check)).toBe("steps.compare.outputs.check == 'true'");
    expect(runOf(check)).toContain('deploy-check.mjs --build dist/build.json --origin "$LIVE_ORIGIN"');
    expect(check).toContain('GH_TOKEN: ${{ github.token }}');
    expect(headOf(job('deploy.yml', 'decide'))).toContain('issues: write');
  });

  test('[DEP-STALE] the first thing deploy does is compare head_sha with main\'s head', () => {
    const steps = stepsOf(job('deploy.yml', 'deploy'));
    const at = steps.findIndex((step) => step.includes('id: stale'));
    expect(steps.slice(0, at).every((step) => /actions\/(checkout|setup-node)@/.test(step))).toBe(true);
    const guard = steps[at] ?? '';
    expect(guard).toContain('HEAD_SHA: ${{ github.event.workflow_run.head_sha }}');
    expect(runOf(guard)).toContain('head=$(gh api "repos/$GITHUB_REPOSITORY/branches/main" --jq .commit.sha)');
    expect(runOf(guard)).toContain('--is-stale "$HEAD_SHA" "$head" --approved-attempt "$APPROVED_ATTEMPT" --this-attempt "$THIS_ATTEMPT"');
    expect(guard).toContain('THIS_ATTEMPT: ${{ github.run_attempt }}');
    expect(guard).toContain('APPROVED_ATTEMPT: ${{ needs.approve.outputs.attempt }}');
  });

  test('[DEP-STALE] approve records the try it was clicked on, so re-running deploy alone can\'t reuse it', () => {
    const approve = job('deploy.yml', 'approve');
    expect(headOf(approve)).toMatch(/outputs:\n\s+attempt: \$\{\{ steps\.attempt\.outputs\.attempt \}\}/);
    const step = stepsOf(approve)[0] ?? '';
    expect(step).toContain('id: attempt');
    expect(runOf(step)).toContain('echo "attempt=$GITHUB_RUN_ATTEMPT" >> "$GITHUB_OUTPUT"');
  });

  test('[DEP-STALE] after a stale exit nothing runs: no upload, no check, no issue, even from always()', () => {
    const steps = stepsOf(job('deploy.yml', 'deploy'));
    const after = steps.slice(steps.findIndex((step) => step.includes('id: stale')) + 1);
    expect(after.length).toBeGreaterThan(4);
    for (const step of after) expect(ifOf(step)).toContain("steps.stale.outputs.stale == 'false'");
    const always = after.filter((step) => ifOf(step).includes('always()'));
    expect(always.length).toBeGreaterThan(0);
    for (const step of always) expect(ifOf(step)).toMatch(/^always\(\) && steps\.stale\.outputs\.stale == 'false'$/);
    expect(job('deploy.yml', 'deploy').match(/steps\.stale\.outputs\.stale == 'true'/)).toBeNull();
  });

  test('[DEP-NOT-ARRIVED] the check is told how the upload went and what was live before it', () => {
    const steps = stepsOf(job('deploy.yml', 'deploy'));
    const upload = steps.find((step) => step.includes('id: upload')) ?? '';
    expect(upload).toContain('timeout-minutes: 10');
    const check = steps.at(-1) ?? '';
    expect(ifOf(check)).toContain('always()');
    expect(check).toContain('UPLOAD_OUTCOME: ${{ steps.upload.outcome }}');
    expect(check).toContain('BEFORE: ${{ steps.before.outputs.version }}');
    expect(check).toContain('AFTER: ${{ steps.after.outputs.version }}');
    expect(runOf(check)).toContain('--report --upload-outcome "$UPLOAD_OUTCOME" --before "$BEFORE" --live "$AFTER"');
    expect(steps.find((step) => step.includes('id: after'))).toContain('continue-on-error: true');
  });

  test('[DEP-ISSUE-ONE] the job may write issues and gh knows the repository', () => {
    const deploy = job('deploy.yml', 'deploy');
    expect(headOf(deploy)).toMatch(/permissions:\n\s+contents: read\n\s+issues: write/);
    expect(stepsOf(deploy).at(-1)).toContain('GH_TOKEN: ${{ github.token }}');
    expect(workflow('deploy.yml')).toContain('GH_REPO: ${{ github.repository }}');
  });

  test('[DEP-TRIGGERS] the bytes approved are the bytes uploaded: deploy downloads the artifact and never builds', () => {
    const deploy = job('deploy.yml', 'deploy');
    expect(deploy).toMatch(/download-artifact@v7[\s\S]*name: dist\n\s+path: dist/);
    expect(deploy).not.toMatch(/build\.mjs|npm run build/);
  });

  test('[DEP-ONE-AT-A-TIME] a hung list can\'t hold the group: every list step has a short timeout', () => {
    for (const id of ['before', 'after']) {
      const step = stepsOf(job('deploy.yml', 'deploy')).find((s) => s.includes(`id: ${id}`)) ?? '';
      expect(step, id).toContain('timeout-minutes: 2');
    }
  });

  test('[DEP-ROLL-ID] the version a rollback returns to is noted in the summary before the upload', () => {
    const steps = stepsOf(job('deploy.yml', 'deploy'));
    const before = steps.findIndex((step) => step.includes('id: before'));
    expect(before).toBeLessThan(steps.findIndex((step) => step.includes('id: upload')));
    expect(runOf(steps[before] ?? '')).toContain('GITHUB_STEP_SUMMARY');
  });
});

describe('who may reach the real Worker', () => {
  const wranglerLines = (text: string) => text.split('\n').filter((line) => /\bwrangler\s/.test(line) && !line.trim().startsWith('#'));

  // Any spelling that makes riders see something: npx wrangler@4 deploy, wrangler versions deploy, wrangler rollback.
  const REACHES_RIDERS = /\bwrangler(@\S+)?\s+(deploy|rollback|versions\s+deploy)\b/;

  test('[DEP-TRIGGERS] of all workflows, only deploy\'s deploy job, emergency and rehearsal run anything that reaches riders', () => {
    const files = readdirSync(join(REPO, '.github/workflows'));
    const running = files.filter((file) => REACHES_RIDERS.test(workflow(file))).sort();
    expect(running).toEqual(['deploy.yml', 'emergency.yml', 'rehearsal.yml']);
    expect(wranglerLines(workflow('deploy.yml')).filter((line) => REACHES_RIDERS.test(line))).toHaveLength(1);
    expect(workflow('rehearsal.yml')).not.toMatch(/wrangler(@\S+)?\s+(rollback|versions\s+deploy)/);
    const jobs = jobsOf(workflow('deploy.yml'));
    expect(Object.keys(jobs).filter((name) => REACHES_RIDERS.test(jobs[name] ?? ''))).toEqual(['deploy']);
    expect(headOf(job('deploy.yml', 'deploy'))).toMatch(/needs: approve/);
  });

  test('[DEP-TRIGGERS] pull-request.yml has no environment and no wrangler', () => {
    const text = workflow('pull-request.yml');
    expect(text).not.toMatch(/environment:/);
    expect(text).not.toMatch(/wrangler/);
    expect(text).not.toMatch(/CLOUDFLARE/);
  });

  test('[DEP-TRIGGERS] emergency, preview and rehearsal start only by Run workflow, only from main', () => {
    for (const file of ['emergency.yml', 'preview.yml', 'rehearsal.yml']) {
      expect(triggersOf(workflow(file))).toEqual(['workflow_dispatch']);
      for (const body of Object.values(jobsOf(workflow(file)))) {
        expect(headOf(body)).toContain('environment: production\n');
        expect(ifOf(headOf(body))).toBe("github.ref == 'refs/heads/main'");
      }
    }
  });

  test('[DEP-TRIGGERS] emergency never touches the approval environment or the gate', () => {
    const text = workflow('emergency.yml');
    expect(text).not.toContain('production-approval');
    expect(text).not.toContain('workflow_run');
    expect(text).not.toContain('needs:');
  });

  test('[DEP-TRIGGERS] preview only uploads a version, never deploys, and prints the address', () => {
    const lines = wranglerLines(workflow('preview.yml'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/wrangler versions upload/);
    expect(workflow('preview.yml')).not.toMatch(REACHES_RIDERS);
    expect(workflow('preview.yml')).toContain('--launch=on');
    expect(workflow('preview.yml')).toContain('Version Preview URL');
  });

  test('[DEP-TRIGGERS] rehearsal asserts its Worker before uploading, and passes only that name', () => {
    expect(REHEARSAL_WORKER).toBe('load-check-rehearsal');
    const body = job('rehearsal.yml', 'rehearsal');
    expect(body).toContain('REHEARSAL_WORKER: load-check-rehearsal\n');
    const steps = stepsOf(body);
    const assertAt = steps.findIndex((step) => step.includes('--assert-rehearsal "$REHEARSAL_WORKER"'));
    const uploadAt = steps.findIndex((step) => /wrangler deploy/.test(step));
    expect(assertAt).toBeGreaterThanOrEqual(0);
    expect(assertAt).toBeLessThan(uploadAt);
    const lines = wranglerLines(workflow('rehearsal.yml'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('wrangler deploy --name "$REHEARSAL_WORKER"');
    expect(ifOf(steps[uploadAt] ?? '')).not.toContain('always()');
  });

  test('[DEP-TRIGGERS] rehearsal builds each stage, and legacy fetches the tag explicitly', () => {
    const text = workflow('rehearsal.yml');
    expect(text).toMatch(/options: \[legacy, step-one, switch, launch\]/);
    expect(text).toContain('git fetch --depth=1 origin +refs/tags/load-check-zip-2026-10-30:refs/tags/load-check-zip-2026-10-30');
    expect(text).toMatch(/legacy\)[\s\S]*legacySite[\s\S]*mv [^\n]*legacy dist/);
    expect(text).toMatch(/step-one\) node tools\/build\.mjs --launch=off/);
    expect(text).toMatch(/switch\) node tools\/build\.mjs --emergency/);
    expect(text).toMatch(/launch\) node tools\/build\.mjs --launch=on/);
  });

  test('[DEP-TRIGGERS] no run block interpolates anything: every value reaches the shell through env', () => {
    for (const file of DEPLOYING) {
      for (const [name, body] of Object.entries(jobsOf(workflow(file)))) {
        for (const step of stepsOf(body)) expect(runOf(step), `${file} ${name}`).not.toContain('${{');
      }
    }
  });

  test('[DEP-TRIGGERS] every checkout in the jobs holding a token drops its GitHub credentials', () => {
    for (const file of DEPLOYING) {
      for (const body of Object.values(jobsOf(workflow(file)))) {
        for (const step of stepsOf(body).filter((s) => s.includes('actions/checkout@'))) expect(step).toContain('persist-credentials: false');
      }
    }
  });

  test('[DEP-TRIGGERS] actions are pinned in the same style as pull-request.yml', () => {
    const allowed = new Set(['actions/checkout@v7', 'actions/setup-node@v7', 'actions/upload-artifact@v7', 'actions/download-artifact@v7']);
    for (const file of DEPLOYING) {
      for (const m of workflow(file).matchAll(/uses: (\S+)/g)) expect(allowed.has(String(m[1])), String(m[1])).toBe(true);
    }
  });
});

describe('emergency.yml', () => {
  const steps = () => stepsOf(job('emergency.yml', 'emergency'));
  const find = (needle: string) => steps().find((step) => step.includes(needle)) ?? '';
  const ROLLBACK_DONE = "steps.rollback.outcome == 'success'";
  const SWITCH_DONE = "steps.switch.outcome == 'success'";

  test('[DEP-ROLL-ID] rollback goes through pickRollback, and only then wrangler rollback, with the marked message', () => {
    const pick = find('id: pick');
    expect(ifOf(pick)).toBe("inputs.action == 'rollback' || inputs.action == 'check'");
    expect(pick).toContain('NAMED: ${{ inputs.version }}');
    expect(runOf(pick)).toContain('wrangler deployments list --json > rows.json');
    expect(runOf(pick)).toContain('--pick-rollback rows.json --named "$NAMED" --versions-dir versions --check-only "$CHECK_ONLY"');
    expect(pick).toContain("CHECK_ONLY: ${{ inputs.action == 'check' }}");
    const rollback = find('id: rollback');
    expect(ifOf(rollback)).toBe("inputs.action == 'rollback'");
    expect(rollback).toContain('VERSION: ${{ steps.pick.outputs.version }}');
    expect(runOf(rollback)).toContain(`wrangler rollback "$VERSION" --yes --message "${ROLLBACK_MESSAGE}`);
    expect(steps().indexOf(pick)).toBeLessThan(steps().indexOf(rollback));
  });

  test('[DEP-TRIGGERS] the check action reads, says where a rollback would go, and stops: its branch holds no writing command', () => {
    expect(workflow('emergency.yml')).toMatch(/options: \[check, rollback, switch\]/);
    const WRITES = /\bwrangler(@\S+)?\s+(deploy|rollback|versions\s+(upload|deploy|secret)|delete|secret|triggers|tail)\b/;
    const reachable = steps().filter((step) => {
      const condition = ifOf(step);
      return condition === '' || condition.includes("'check'");
    });
    expect(reachable.length).toBeGreaterThan(3);
    for (const step of reachable) expect(runOf(step)).not.toMatch(WRITES);
    // Everything else needs an action that isn't check, or a write that already happened.
    for (const step of steps().filter((s) => WRITES.test(runOf(s)))) {
      expect(["inputs.action == 'rollback'", "inputs.action == 'switch'"]).toContain(ifOf(step));
    }
    const say = find('A rollback would go to');
    expect(ifOf(say)).toBe("inputs.action == 'check'");
    expect(runOf(say)).toContain('A rollback would go to $VERSION');
    expect(steps().indexOf(find('id: pick'))).toBeLessThan(steps().indexOf(say));
    // One click also proves the switch's route: which commit it would read.
    expect(runOf(say)).toContain('--live-version rows.json');
    expect(runOf(say)).toContain('--commit-of "versions/$live.json"');
    expect(runOf(say)).toContain('A switch would build from commit $commit');
    expect(runOf(say)).toContain('No commit known, so a switch would build from `main`');
  });

  test('[DEP-SELF-LIST] a rollback isn\'t passed by the old site: the list is saved before, must change, and the version must be the one picked', () => {
    const save = find('--save-live-list');
    expect(ifOf(save)).toBe("inputs.action == 'rollback'");
    expect(steps().indexOf(save)).toBeLessThan(steps().indexOf(find('id: rollback')));
    const self = find('--self');
    expect(ifOf(self)).toBe(ROLLBACK_DONE);
    expect(runOf(self)).toContain('--self --origin "$LIVE_ORIGIN" --changed-from before-list.txt');
    const confirm = find('id: confirm');
    expect(ifOf(confirm)).toBe(ROLLBACK_DONE);
    expect(confirm).toContain('timeout-minutes: 2');
    expect(runOf(confirm)).toContain('--live-version rows-after.json');
    expect(runOf(confirm)).toContain('if [ "$now" != "$VERSION" ]; then');
    // Cloudflare's answer is most wanted when the site looks wrong, so it comes first: a failed compare can't skip it.
    expect(steps().indexOf(confirm)).toBeLessThan(steps().indexOf(self));
  });

  test('[DEP-SELF-LIST] a switch is compared with its own build, not with its own list', () => {
    const check = find('Compare the live site with the switch');
    expect(ifOf(check)).toBe(SWITCH_DONE);
    expect(runOf(check)).toContain('--build "$BUILD_DIR/dist/build.json" --origin "$LIVE_ORIGIN"');
    expect(runOf(check)).not.toContain('--self');
  });

  test('[DEP-ROLL-WARN] the summary of what stays on main ends the run, whatever the check found, and names what is live', () => {
    const summary = find('--summary "$ACTION"');
    expect(summary).toContain('ACTION: ${{ inputs.action }}');
    expect(summary).toContain('VERSION: ${{ steps.pick.outputs.version }}');
    expect(ifOf(summary)).toBe(`always() && (${ROLLBACK_DONE} || ${SWITCH_DONE})`);
    expect(runOf(summary)).toContain('--version "$VERSION"');
  });

  test('[DEP-ROLL-WARN] when the emergency itself fails, the owner is told in words what did and didn\'t happen', () => {
    const last = steps().at(-1) ?? '';
    expect(ifOf(last)).toBe('failure()');
    expect(last).toContain(`ACTED: \${{ ${ROLLBACK_DONE} || ${SWITCH_DONE} }}`);
    expect(runOf(last)).toContain('--failure-summary "$ACTION" --acted "$ACTED"');
  });

  test('[SW-SWITCH] switch builds from the commit that is live, read from the live version, in its own folder', () => {
    const source = find('id: source');
    expect(ifOf(source)).toBe("inputs.action == 'switch'");
    expect(source).toContain('timeout-minutes: 3');
    expect(runOf(source)).toContain('wrangler deployments list --json > rows.json');
    expect(runOf(source)).toContain('wrangler versions view');
    expect(runOf(source)).toContain('--commit-of live-version.json');
    // The heart of it: the folder written is the folder that was checked out.
    expect(runOf(source)).toContain('if [ -n "$commit" ]; then echo "dir=live-commit" >> "$GITHUB_OUTPUT"; else echo "dir=." >> "$GITHUB_OUTPUT"; fi');
    const install = find('Install what that commit needs');
    expect(ifOf(install)).toBe("inputs.action == 'switch' && steps.source.outputs.commit != ''");
    expect(install).toContain('working-directory: live-commit');
    expect(runOf(install)).toContain('npm ci');
    expect(steps().indexOf(install)).toBeLessThan(steps().indexOf(find('--emergency')));
    expect(runOf(find('--check-emergency'))).toContain('--check-emergency "$BUILD_DIR/dist"');
    expect(find('--check-emergency')).toContain('BUILD_DIR: ${{ steps.source.outputs.dir }}');
    const live = find('path: live-commit');
    expect(live).toContain('ref: ${{ steps.source.outputs.commit }}');
    expect(live).toContain('persist-credentials: false');
    expect(ifOf(live)).toBe("inputs.action == 'switch' && steps.source.outputs.commit != ''");
    const build = find('--emergency');
    expect(build).toContain('working-directory: ${{ steps.source.outputs.dir }}');
    const upload = find('id: switch');
    expect(upload).toContain('working-directory: ${{ steps.source.outputs.dir }}');
    expect(steps().indexOf(source)).toBeLessThan(steps().indexOf(live));
    expect(steps().indexOf(live)).toBeLessThan(steps().indexOf(build));
    // What deploy.yml writes is what the switch reads.
    expect(runOf(stepsOf(job('deploy.yml', 'deploy')).find((s) => s.includes('id: upload')) ?? '')).toContain('--message "Commit $HEAD_SHA"');
  });

  test('[SW-SWITCH] a live commit that won\'t build can\'t leave the switch stuck: the tick builds from main, through the guard', () => {
    const source = find('id: source');
    expect(source).toContain('ALSO_RELEASE_MAIN: ${{ inputs.also_release_main }}');
    const run = runOf(source);
    const unknown = 'if [ "$ALSO_RELEASE_MAIN" = true ]; then commit=""; fi';
    expect(run).toContain(unknown);
    // After the read, before anything uses it.
    expect(run.indexOf('--commit-of live-version.json')).toBeLessThan(run.indexOf(unknown));
    expect(run.indexOf(unknown)).toBeLessThan(run.indexOf('echo "commit=$commit"'));
    expect(workflow('emergency.yml')).toMatch(/also_release_main:\n\s+description: .*won't build.*\n/);
  });

  test('[SW-SWITCH] with no commit known, a step before the upload names what main would also release', () => {
    expect(workflow('emergency.yml')).toMatch(/also_release_main:\n(?:\s+.*\n)*?\s+type: boolean\n\s+default: false/);
    const guard = find('--switch-guard');
    expect(ifOf(guard)).toBe("inputs.action == 'switch' && steps.source.outputs.commit == ''");
    expect(guard).toContain('ALSO_RELEASE_MAIN: ${{ inputs.also_release_main }}');
    expect(runOf(guard)).toContain('--also-release-main "$ALSO_RELEASE_MAIN"');
    expect(steps().indexOf(find('--emergency'))).toBeLessThan(steps().indexOf(guard));
    expect(steps().indexOf(guard)).toBeLessThan(steps().indexOf(find('id: switch')));
  });

  test('[SW-SWITCH] switch passes its build check, marks the version with its commit, then says what riders lose', () => {
    const build = find('--emergency');
    const check = find('--check-emergency');
    const upload = find('id: switch');
    for (const step of [build, check, upload]) expect(ifOf(step)).toBe("inputs.action == 'switch'");
    expect(steps().indexOf(build)).toBeLessThan(steps().indexOf(check));
    expect(steps().indexOf(check)).toBeLessThan(steps().indexOf(upload));
    expect(runOf(upload)).toContain(`wrangler deploy --tag ${SWITCH_TAG} --message "${SWITCH_TAG} from Run workflow, commit $BUILT_FROM"`);
    expect(upload).toContain("BUILT_FROM: ${{ steps.source.outputs.commit || github.sha }}");
    const summary = find('--summary "$ACTION"');
    expect(runOf(summary)).toContain('--built-from "$BUILT_FROM" --built-kind "$BUILT_KIND"');
    expect(summary).toContain("BUILT_KIND: ${{ steps.guard.outputs.kind || 'live' }}");
  });
});

describe('every deploying workflow', () => {
  test('[DEP-ONE-AT-A-TIME] deploy, both emergency actions, preview and rehearsal share one group, and none cancels another', () => {
    const holders: Array<[string, string]> = [['deploy.yml', 'deploy'], ['emergency.yml', 'emergency'], ['preview.yml', 'preview'], ['rehearsal.yml', 'rehearsal']];
    for (const [file, name] of holders) {
      const head = headOf(job(file, name));
      // queue: max, or a later job in the group would cancel one still pending: a rollback, say.
      expect(head, file).toMatch(/concurrency:\n\s+group: worker-deploy\n\s+cancel-in-progress: false\n\s+queue: max\b/);
    }
    for (const file of DEPLOYING) expect(workflow(file)).not.toContain('cancel-in-progress: true');
  });

  test('[DEP-ONE-AT-A-TIME] waiting for a click holds no group, so it can\'t block a rollback', () => {
    expect(headOf(job('deploy.yml', 'approve'))).not.toContain('concurrency');
    expect(headOf(job('deploy.yml', 'decide'))).not.toContain('concurrency');
    expect(workflow('deploy.yml').slice(0, workflow('deploy.yml').indexOf('\njobs:\n'))).not.toContain('concurrency');
  });

  test('[DEP-TRIGGERS] nothing runs past a guard: continue-on-error only on id: after; always() only on after, the check and the emergency summary', () => {
    const notes: string[] = [];
    for (const file of DEPLOYING) {
      for (const [name, body] of Object.entries(jobsOf(workflow(file)))) {
        expect(headOf(body), name).not.toContain('continue-on-error');
        for (const step of stepsOf(body)) {
          const label = /name: (.*)/.exec(step)?.[1] ?? step.split('\n')[0];
          if (/^\s*continue-on-error:/m.test(step)) notes.push(`continue-on-error ${file} ${label}`);
          if (ifOf(step).includes('always()')) notes.push(`always ${file} ${label}`);
          // No conditional spelling may get past the implicit success().
          expect(ifOf(step)).not.toMatch(/\bcancelled\(\)/);
        }
      }
    }
    expect(notes.sort()).toEqual([
      'always deploy.yml After-deploy check',
      'always deploy.yml Note what is live now',
      'always emergency.yml Say what stays on main, and what riders have now',
      'continue-on-error deploy.yml Note what is live now',
    ]);
  });

  test('[DEP-ONE-AT-A-TIME] every step runs with pipefail, so a failed upload can\'t look green through tee', () => {
    for (const file of DEPLOYING) expect(workflow(file)).toMatch(/defaults:\n\s+run:\n\s+shell: bash/);
  });
});

describe('the environments', () => {
  const json = (file: string) => JSON.parse(read(`tools/${file}`)) as Record<string, unknown>;

  test('production is limited to named branches and has no reviewer, no bypass', () => {
    const env = json('env-production.json');
    expect(env.deployment_branch_policy).toEqual({ protected_branches: false, custom_branch_policies: true });
    expect(env.reviewers ?? null).toBeNull();
    expect(env.can_admins_bypass).toBe(false);
  });

  test('production-approval has the owner as reviewer, who may approve their own merge; no bypass', () => {
    const env = json('env-approval.json');
    const reviewers = env.reviewers as Array<{ type: string; id: number }>;
    expect(reviewers).toHaveLength(1);
    expect(reviewers[0]?.type).toBe('User');
    expect(reviewers[0]?.id).toBe(186399519);
    expect(env.prevent_self_review).toBe(false);
    expect(env.can_admins_bypass).toBe(false);
  });
});

describe('commits that serve nothing new', () => {
  function hashTree(dir: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
      if (!e.isFile()) continue;
      const path = join(e.parentPath, e.name);
      out[relative(dir, path).split(sep).join('/')] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
    return out;
  }

  test('[DEP-TRIGGERS] pipeline/-only and docs/-only commits leave dist/ byte-identical, so no click', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'wf-trig-'));
    const clone = join(tmp, 'clone');
    const link = join(clone, 'node_modules');
    const quiet = { cwd: clone, stdio: 'pipe' as const };
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], quiet);
    const build = (name: string) => {
      const out = join(tmp, name);
      execFileSync(process.execPath, ['tools/build.mjs', `--out=${out}`], quiet);
      return hashTree(out);
    };
    try {
      execFileSync('git', ['clone', '--quiet', '--shared', REPO, clone], { stdio: 'pipe' });
      symlinkSync(join(REPO, 'node_modules'), link, 'junction');
      const first = build('first');
      expect(Object.keys(first)).toContain('offline-worker.js');

      writeFileSync(join(clone, 'pipeline', 'touched-by-test.txt'), 'a commit under pipeline/ only\n');
      git('add', '-A', 'pipeline');
      git('commit', '-q', '-m', 'pipeline only');
      expect(build('second')).toEqual(first);

      appendFileSync(join(clone, 'docs', 'rules.md'), '\n<!-- a commit under docs/ only -->\n');
      git('add', '-A', 'docs');
      git('commit', '-q', '-m', 'docs only');
      expect(build('third')).toEqual(first);
    } finally {
      // The link first, so nothing can follow it into the real node_modules.
      try { unlinkSync(link); } catch { /* the clone never got that far */ }
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 120_000);
});
