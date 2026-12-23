#!/usr/bin/env bash
set -euo pipefail

export PATH="/Users/lucas/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")/.."

echo "==> 1/3 同步 Obsidian 博客文章..."
node scripts/sync-obsidian.mjs

echo "==> 2/3 构建并校验网站..."
pnpm build

echo "==> 3/3 推送到 GitHub（触发 Cloudflare Pages 自动部署）..."
if [ ! -d .git ]; then
  echo "尚未初始化 Git 仓库。首次上线请先运行："
  echo "  git init && git add . && git commit -m 'init: cb00 blog (mizuki)'"
  echo "  git branch -M main && git remote add origin <你的GitHub仓库地址>"
  echo "  git push -u origin main"
  exit 0
fi

git add .
if git diff --cached --quiet; then
  echo "没有检测到新改动，无需提交。"
  exit 0
fi

git commit -m "publish: $(date '+%Y-%m-%d %H:%M')"

if git remote get-url origin >/dev/null 2>&1; then
  git push
  echo "✅ 已推送到 GitHub，Cloudflare Pages 将在 1 分钟内自动更新。"
else
  echo "⚠️ 已本地提交，但尚未配置 GitHub origin 远程地址。"
  echo "请先运行：git remote add origin <你的GitHub仓库地址> && git push -u origin main"
fi
