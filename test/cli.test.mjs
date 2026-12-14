import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';

const cliPath = new URL('../bin/markdownbz.mjs', import.meta.url);

function runCli(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath.pathname, ...args], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('30日を既定値としてMarkdownを公開し完成URLを返す', async () => {
  const workdir = await mkdtemp(join(tmpdir(), 'markdownbz-cli-'));
  const markdownPath = join(workdir, 'README.md');
  const outputPath = join(workdir, 'github-output');
  await writeFile(markdownPath, '# CLIテスト\n', 'utf8');

  let received;
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      received = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      response.writeHead(201, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({
        slug: 'testSlug',
        publicUrl: 'https://markdown.bz/d/testSlug',
        expiresAt: '2027-01-13T00:00:00.000Z',
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();

  try {
    const result = await runCli([
      markdownPath,
      '--base-url',
      `http://127.0.0.1:${address.port}`,
      '--github-output',
    ], { GITHUB_OUTPUT: outputPath });

    assert.equal(result.code, 0);
    assert.equal(result.stdout.trim(), 'https://markdown.bz/d/testSlug');
    assert.equal(received.markdown, '# CLIテスト\n');
    // 期限を指定しないときは、APIの既定と同じ30日を送る。
    assert.equal(received.expiryDays, 30);
    assert.equal(received.allowIndexing, false);
    assert.match(await readFile(outputPath, 'utf8'), /public-url=https:\/\/markdown\.bz\/d\/testSlug/);

    const publicResult = await runCli([
      markdownPath,
      '--base-url',
      `http://127.0.0.1:${address.port}`,
      '--allow-indexing',
    ]);
    assert.equal(publicResult.code, 0);
    assert.equal(received.allowIndexing, true);

    const protectedResult = await runCli([
      markdownPath,
      '--allow-indexing',
      '--password-env',
      'MARKDOWN_PASSWORD',
    ], { MARKDOWN_PASSWORD: 'secret123' });
    assert.equal(protectedResult.code, 1);
    assert.match(protectedResult.stderr, /パスワード付き文書/);
  } finally {
    server.close();
    await rm(workdir, { recursive: true, force: true });
  }
});

test('未対応の期限をAPI送信前に拒否する', async () => {
  const result = await runCli(['README.md', '--expiry-days', '1']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /3, 7, 30, 60, 100 のいずれか/);
});

test('APIでは作れない無期限（never）を、理由を添えて拒否する', async () => {
  const result = await runCli(['README.md', '--expiry-days', 'never']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /APIでは無期限の共有を作れません/);
});
