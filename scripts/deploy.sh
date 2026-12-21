#!/bin/sh
# Deploy / cập nhật OfficeHub trên VPS:  cd /opt/officehub && sh scripts/deploy.sh
# Kéo code mới → build image → chạy lại container đã đổi → dọn cache build + image cũ (tiết kiệm ổ cứng).
# Phiên bản (TEST-333): bộ đếm .deploy/version (gitignore, chỉ có trên VPS) — mỗi lần deploy có commit mới tăng số cuối 1
# (1.0.1, 1.0.2…); chưa có file = 1.0.0. Chỉ ghi số mới sau khi `up -d` thành công; mỗi lần thành công nối "version sha giờUTC"
# vào .deploy/history. Lên 1.1.0 / 2.0.0: sửa tay .deploy/version (vd ghi 1.1.0 → lần deploy có commit mới kế tiếp = 1.1.1).
# Dựng lại VPS: chép thư mục .deploy/ sang (xem .claude/architecture/ops.md).
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Thiếu /opt/officehub/.env (copy từ .env.pro)"; exit 1; }
C="docker compose --env-file .env -f infra/docker-compose.yml"

VERSION_FILE=.deploy/version
HISTORY_FILE=.deploy/history
mkdir -p .deploy
if [ -f "$VERSION_FILE" ]; then
  CURRENT=$(tr -d ' \t\r\n' <"$VERSION_FILE")
else
  CURRENT=1.0.0
fi
# Đúng dạng MAJOR.MINOR.PATCH (số), không thì dừng — không deploy với version rác
if ! printf '%s\n' "$CURRENT" | grep -Eq '^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}$'; then
  echo "Lỗi: $VERSION_FILE sai định dạng ('$CURRENT') — cần dạng x.y.z, vd 1.0.41. Sửa file rồi deploy lại." >&2
  exit 1
fi

BEFORE_SHA=$(git rev-parse HEAD)
git pull --ff-only
HEAD_SHA=$(git rev-parse HEAD)
# Commit đã deploy thành công lần cuối (dòng cuối .deploy/history); chưa có thì lấy commit trước khi pull.
# Nhờ vậy deploy lỗi sau khi đã pull rồi chạy lại vẫn tăng số (code mới chưa từng chạy).
LAST_SHA=$BEFORE_SHA
if [ -s "$HISTORY_FILE" ]; then
  LAST_SHA=$(tail -n 1 "$HISTORY_FILE" | awk '{print $2}')
fi
if [ "$HEAD_SHA" = "$LAST_SHA" ]; then
  APP_VERSION=$CURRENT   # không có commit mới → giữ số đang chạy
else
  APP_VERSION=$(printf '%s\n' "$CURRENT" | awk -F. '{ printf "%d.%d.%d", $1, $2, $3 + 1 }')
fi
echo "Phiên bản: $APP_VERSION (trước: $CURRENT)"

# Phiên bản hiện ở trang Hệ thống → Tổng quan / Vận hành (image backend + web)
GIT_SHA=$(git rev-parse --short HEAD)
BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)
export GIT_SHA BUILD_TIME APP_VERSION
$C build
$C up -d --remove-orphans

# up -d thành công mới ghi số (deploy lỗi thì set -e đã dừng ở trên, file giữ nguyên). Ghi file tạm rồi mv cho an toàn.
printf '%s\n' "$APP_VERSION" >"$VERSION_FILE.tmp"
mv "$VERSION_FILE.tmp" "$VERSION_FILE"
printf '%s %s %s\n' "$APP_VERSION" "$HEAD_SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >>"$HISTORY_FILE"

# SDK .NET / bun chỉ cần lúc build: xoá cache build + image không còn dùng (giữ image đang chạy)
docker builder prune -af >/dev/null
docker image prune -af >/dev/null
$C ps
docker system df
