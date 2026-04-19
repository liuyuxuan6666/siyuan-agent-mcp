#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE_NAME="${IMAGE_NAME:-siyuan-agent-mcp:local}"
OUTPUT_DIR="${OUTPUT_DIR:-$ROOT_DIR/image-output}"
TAR_NAME="${TAR_NAME:-siyuan-agent-mcp-local.tar}"

mkdir -p "$OUTPUT_DIR"

cd "$ROOT_DIR"
echo "[1/2] Building Docker image: $IMAGE_NAME"
docker build -t "$IMAGE_NAME" .

echo "[2/2] Saving image to: $OUTPUT_DIR/$TAR_NAME"
docker save -o "$OUTPUT_DIR/$TAR_NAME" "$IMAGE_NAME"

echo "Done."
echo "Image: $IMAGE_NAME"
echo "Archive: $OUTPUT_DIR/$TAR_NAME"
