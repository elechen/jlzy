# 救了只鸭 · Web 原型版 (Save the Duck)

基于 **Cocos Creator 2.4.11 Web Runtime + Rsbuild + TypeScript SDK 适配层** 构建的 Web 端复刻原型，预留标准登录与激励视频/插屏广告接口（详见 [SDK_INTEGRATION.md](./SDK_INTEGRATION.md)）。

## 快速启动

```bash
npm install
npm run dev       # 本地开发服务 (http://localhost:3000)
npm run typecheck # TypeScript 类型检查
npm run build     # 生产构建 -> dist/
npm run preview   # 预览 dist/
```

## 自动部署

仓库已内置 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)，推送至 `main` 分支后自动构建并部署到 GitHub Pages（首次需在仓库 **Settings → Pages → Source** 中选择 **GitHub Actions**）。
