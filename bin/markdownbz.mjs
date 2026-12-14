#!/usr/bin/env node

import { appendFile } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';

const API_PATH = '/api/v1/documents';
const MAX_MARKDOWN_BYTES = 1024 * 1024;
// 公開APIはログインしない作成のため、無期限（never）は作れない。無期限はGoogleでログインしたWebの公開だけで選べる。
// 既定はAPIの既定と同じ30日にし、期限を指定しない利用でも送る値と作られる期限を一致させる。
const ALLOWED_EXPIRY_DAYS = new Set(['3', '7', '30', '60', '100']);
const DEFAULT_EXPIRY_DAYS = '30';

function usage() {
  return `markdownbz <file|-> [options]

Markdownファイルをmarkdown共有ツールへ公開し、完成URLを返します。

Options:
  --title <text>               表示タイトル
  --expiry-days <days>         3, 7, 30, 60, 100（既定: 30）
  --password-env <name>        閲覧パスワードを読む環境変数名
  --show-title-when-locked      ロック中もタイトルを表示
  --allow-indexing              Googleなどの検索対象として公開
  --json                       レスポンスJSONを出力
  --base-url <url>             APIのベースURL（既定: https://markdown.bz）
  --help                       このヘルプを表示

Examples:
  markdownbz README.md
  markdownbz report.md --expiry-days 7
  markdownbz public-guide.md --allow-indexing
  MARKDOWN_PASSWORD='...' markdownbz private.md --password-env MARKDOWN_PASSWORD
  cat README.md | markdownbz -`;
}

function fail(message, exitCode = 1) {
  console.error(`markdownbz: ${message}`);
  process.exitCode = exitCode;
}

function takeValue(args, index, option) {
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${option} の値を指定してください`);
  }
  return value;
}

// オプションの未知値を黙って無視せず、誤設定のまま公開されることを防ぐ。
export function parseArgs(args) {
  const options = {
    file: '',
    title: undefined,
    expiryDays: DEFAULT_EXPIRY_DAYS,
    passwordEnv: undefined,
    showTitleWhenLocked: false,
    allowIndexing: false,
    json: false,
    githubOutput: false,
    baseUrl: process.env.MARKDOWNBZ_BASE_URL || 'https://markdown.bz',
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help') return { help: true, options };
    if (arg === '--show-title-when-locked') {
      options.showTitleWhenLocked = true;
      continue;
    }
    if (arg === '--allow-indexing') {
      options.allowIndexing = true;
      continue;
    }
    if (arg === '--json') {
      options.json = true;
      continue;
    }
    if (arg === '--github-output') {
      options.githubOutput = true;
      continue;
    }
    if (arg === '--title') {
      options.title = takeValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg === '--expiry-days') {
      options.expiryDays = takeValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg === '--password-env') {
      options.passwordEnv = takeValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg === '--base-url') {
      options.baseUrl = takeValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`未対応のオプションです: ${arg}`);
    if (options.file) throw new Error('Markdownファイルは1つだけ指定してください');
    options.file = arg;
  }

  if (!options.file) throw new Error('Markdownファイルまたは標準入力の - を指定してください');
  if (options.expiryDays === 'never') {
    throw new Error('APIでは無期限の共有を作れません。--expiry-days は 3, 7, 30, 60, 100 のいずれかです（無期限はGoogleでログインしてWebから公開してください）');
  }
  if (!ALLOWED_EXPIRY_DAYS.has(options.expiryDays)) {
    throw new Error('--expiry-days は 3, 7, 30, 60, 100 のいずれかです');
  }

  try {
    options.baseUrl = new URL(options.baseUrl).origin;
  } catch {
    throw new Error('--base-url は有効なURLを指定してください');
  }

  return { help: false, options };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readMarkdown(file) {
  const bytes = file === '-' ? await readStdin() : await readFile(file);
  if (bytes.byteLength === 0) throw new Error('Markdownが空です');
  if (bytes.byteLength > MAX_MARKDOWN_BYTES) throw new Error('Markdownは1MB以内にしてください');
  return bytes.toString('utf8');
}

function passwordFromEnvironment(name) {
  if (!name) return undefined;
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} にパスワードがありません`);
  return value;
}

async function publish(options) {
  const markdown = await readMarkdown(options.file);
  const body = {
    markdown,
    expiryDays: Number(options.expiryDays),
  };
  if (options.title !== undefined) body.title = options.title;
  const password = passwordFromEnvironment(options.passwordEnv);
  if (password !== undefined && options.allowIndexing) {
    throw new Error('パスワード付き文書は検索エンジンへ公開できません');
  }
  if (password !== undefined) body.password = password;
  if (options.showTitleWhenLocked) body.showTitleWhenLocked = true;
  body.allowIndexing = options.allowIndexing;

  const endpoint = new URL(API_PATH, options.baseUrl);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.error?.message || `HTTP ${response.status}`;
    throw new Error(`公開に失敗しました: ${detail}`);
  }
  if (!payload?.publicUrl || typeof payload.publicUrl !== 'string') {
    throw new Error('APIレスポンスに完成URLがありません');
  }
  return payload;
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    fail(error.message);
    console.error(`\n${usage()}`);
    return;
  }

  if (parsed.help) {
    console.log(usage());
    return;
  }

  try {
    const result = await publish(parsed.options);
    console.log(parsed.options.json ? JSON.stringify(result, null, 2) : result.publicUrl);

    // Composite ActionからURLを安全に受け渡す場合だけ、GitHub所定の出力ファイルへ追記する。
    if (parsed.options.githubOutput) {
      const outputPath = process.env.GITHUB_OUTPUT;
      if (!outputPath) throw new Error('GITHUB_OUTPUT が設定されていません');
      await appendFile(outputPath, `public-url=${result.publicUrl}\nslug=${result.slug}\n`, 'utf8');
    }
  } catch (error) {
    fail(error.name === 'TimeoutError' ? 'APIがタイムアウトしました' : error.message);
  }
}

await main();
