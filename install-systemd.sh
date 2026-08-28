#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="${RIVERCAM_INSTALL_DIR:-/opt/rivercamdlsystem}"
SERVICE="/etc/systemd/system/rivercamdlsystem.service"
RUN_USER="${RIVERCAM_USER:-${SUDO_USER:-}}"
NODE_BIN="${RIVERCAM_NODE_BIN:-$(command -v node || true)}"

if [[ $EUID -ne 0 ]]; then
  echo "sudo $0 で実行してください" >&2
  exit 1
fi
if [[ -z "$RUN_USER" || "$RUN_USER" == "root" ]]; then
  echo "実行ユーザーを RIVERCAM_USER で指定してください（rootは使用できません）" >&2
  exit 1
fi
if ! id "$RUN_USER" >/dev/null 2>&1; then
  echo "ユーザー '$RUN_USER' が存在しません" >&2
  exit 1
fi
if [[ -z "$NODE_BIN" || "$NODE_BIN" != /* || ! -x "$NODE_BIN" ]]; then
  echo "Node.jsの絶対パスを RIVERCAM_NODE_BIN で指定してください" >&2
  exit 1
fi

RUN_GROUP="$(id -gn "$RUN_USER")"
install -d -o "$RUN_USER" -g "$RUN_GROUP" "$INSTALL_DIR"

# Git履歴、実運用設定、取得データ、キャッシュをコピーしません。
tar \
  --exclude='.git' \
  --exclude='config.json' \
  --exclude='Main' \
  --exclude='cache' \
  --exclude='backup-*' \
  --exclude='node_modules' \
  --exclude='*.log' \
  -C "$SOURCE_DIR" -cf - . | tar -C "$INSTALL_DIR" -xf -

if [[ ! -f "$INSTALL_DIR/config.json" ]]; then
  cp "$INSTALL_DIR/config.example.json" "$INSTALL_DIR/config.json"
fi
chown -R "$RUN_USER:$RUN_GROUP" "$INSTALL_DIR"

cat > "$SERVICE" <<EOF
[Unit]
Description=RiverCam DL System
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
Group=$RUN_GROUP
WorkingDirectory=$INSTALL_DIR
ExecStart=$NODE_BIN $INSTALL_DIR/src/index.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now rivercamdlsystem.service
systemctl --no-pager --full status rivercamdlsystem.service
