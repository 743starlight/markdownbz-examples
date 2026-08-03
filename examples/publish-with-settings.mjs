#!/usr/bin/env node

import { readFile } from 'node:fs/promises';

const markdownPath = process.argv[2] || 'README.md';
const markdown = await readFile(markdownPath, 'utf8');
const response = await fetch('https://markdown.bz/api/v1/documents', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    markdown,
    title: 'APIから公開したMarkdown',
    expiryDays: 7,
    allowIndexing: false,
  }),
});
const result = await response.json();

if (!response.ok) {
  console.error(result);
  process.exit(1);
}

console.log(result.publicUrl);
