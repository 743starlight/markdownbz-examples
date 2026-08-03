#!/usr/bin/env bash
set -euo pipefail

markdown_path="${1:-README.md}"

curl --fail-with-body --silent --show-error \
  --request POST 'https://markdown.bz/api/v1/documents' \
  --header 'Content-Type: text/markdown; charset=utf-8' \
  --data-binary "@$markdown_path"
echo
