# 现代物流管理 · 训练台（GitHub Pages 部署包）

- `index.html`：单文件应用（174 题：笔记题库 90 + 教材习题 84），无需任何依赖
- `.nojekyll`：关闭 Jekyll 处理，避免以 `_` 开头的资源被忽略

## 部署（三步）
1. 把这个目录里的文件（`index.html`、`.nojekyll`）推到仓库的 `gh-pages` 分支根目录
2. 仓库 Settings → Pages → Source 选 `Deploy from a branch` → 分支 `gh-pages`、目录 `/`
3. 等 1 分钟，访问 `https://<用户名>.github.io/<仓库名>/`

命令行一键（推荐）：
```bash
bash push.sh <用户名/仓库名> <你的PAT>
```
