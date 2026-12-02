import assert from 'assert';
import crypto from 'crypto';
import { env } from '../config/env';
import { buildFileTreeFromEntries } from '../services/fs.service';
import {
  getSandboxProvider,
  InvalidWorkspacePathError,
  resolveWorkspacePath,
  SANDBOX_TIMEOUT_MS,
  SandboxInstance,
} from '../services/sandbox';

async function runPtyEcho(sandbox: SandboxInstance): Promise<string> {
  const marker = `SMOKE_PTY_${Date.now()}`;
  let buffer = '';
  let resolved = false;
  let resolveEcho!: (output: string) => void;
  let rejectEcho!: (err: unknown) => void;

  const done = new Promise<string>((resolve, reject) => {
    resolveEcho = resolve;
    rejectEcho = reject;
  });

  const timeout = setTimeout(() => {
    if (!resolved) {
      resolved = true;
      rejectEcho(new Error(`PTY echo timed out. Captured output: ${JSON.stringify(buffer)}`));
    }
  }, 15_000);

  try {
    const pty = await sandbox.createPty({
      cols: 80,
      rows: 24,
      onData: (chunk) => {
        const text = Buffer.from(chunk).toString('utf8');
        buffer += text;
        if (!resolved && buffer.includes(`ECHO:${marker}`)) {
          resolved = true;
          if (timeout) clearTimeout(timeout);
          void pty.kill().finally(() => resolveEcho(buffer));
        }
      },
    });

    // Small delay so bash prompt initializes before writing command
    await new Promise((r) => setTimeout(r, 400));
    await pty.sendInput(`echo "ECHO:${marker}"\r`);
  } catch (err) {
    if (!resolved) {
      resolved = true;
      if (timeout) clearTimeout(timeout);
      rejectEcho(err);
    }
  }

  return done;
}

async function main() {
  console.log(`=== E2B Sandbox Smoke Test (provider=${env.SANDBOX_PROVIDER}) ===`);
  assert.strictEqual(env.SANDBOX_PROVIDER, 'e2b', 'SANDBOX_PROVIDER must be e2b');

  // Verify path protection rules locally before touching remote sandbox
  assert.throws(() => resolveWorkspacePath('/etc/passwd'), InvalidWorkspacePathError);
  assert.throws(() => resolveWorkspacePath('../escape'), InvalidWorkspacePathError);
  assert.throws(() => resolveWorkspacePath('src/../../escape'), InvalidWorkspacePathError);
  assert.strictEqual(
    resolveWorkspacePath('src/app.ts').absolutePath,
    '/workspace/src/app.ts'
  );
  console.log('1. Path validation checks passed (rejects absolute & traversal paths).');

  const provider = getSandboxProvider();
  const projectId = `smoke-${crypto.randomUUID()}`;
  let sandbox: SandboxInstance | null = null;

  try {
    console.log(`2. Creating sandbox (projectId=${projectId}, timeoutMs=${SANDBOX_TIMEOUT_MS})...`);
    sandbox = await provider.createSandbox({
      projectId,
      timeoutMs: SANDBOX_TIMEOUT_MS,
    });
    console.log(`   Created sandbox: ${sandbox.sandboxId}`);
    console.log(`   Preview URL (port 3000): ${sandbox.getPreviewUrl(3000)}`);

    console.log('3. Writing and reading workspace file...');
    const sampleContent = `hello from smoke test at ${new Date().toISOString()}\n`;
    await sandbox.writeFile('smoke/hello.txt', sampleContent);
    const readBack = await sandbox.readFile('smoke/hello.txt');
    assert.strictEqual(readBack, sampleContent, 'Read-back file content mismatch');
    console.log(`   Write/Read verified (${readBack.trim()}).`);

    const entries = await sandbox.listFiles();
    const tree = buildFileTreeFromEntries(entries);
    assert.ok(
      entries.some((e) => e.path === 'smoke/hello.txt' && !e.isDir),
      'listFiles did not return smoke/hello.txt'
    );
    assert.ok(tree.some((n) => n.name === 'smoke' && n.type === 'directory'));
    console.log(`   listFiles returned ${entries.length} entries; FileNode tree built cleanly.`);

    console.log('4. Executing command inside /workspace...');
    const execResult = await sandbox.exec('pwd && cat smoke/hello.txt');
    assert.strictEqual(execResult.exitCode, 0, `Exec failed: ${execResult.stderr}`);
    console.log(`   Exec stdout:\n${execResult.stdout.trim()}`);

    console.log('5. Testing PTY echo + cleanup...');
    const ptyOutput = await runPtyEcho(sandbox);
    console.log(`   PTY echo succeeded (captured ${ptyOutput.length} bytes).`);
  } finally {
    if (sandbox) {
      console.log(`6. Destroying sandbox ${sandbox.sandboxId}...`);
      const targetId = sandbox.sandboxId;
      await provider.destroySandbox(projectId, targetId);
      const stillRunning = await sandbox.isRunning();
      assert.strictEqual(stillRunning, false, 'Sandbox is still running after destroy');
      console.log(`   Destroyed sandbox ${targetId} (isRunning=${stillRunning}).`);
    }
  }

  console.log('=== Smoke test PASSED ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('Smoke test FAILED:', err);
  process.exit(1);
});
