# Multica Local · 打包与部署 / Build and deploy

[Actions → Multica Local](https://github.com/Kiranwin/multica-local/actions/workflows/local-release.yml) 是唯一的 Local 发布入口。`main` 是维护分支；不要在旧仓库补推标签。历史标签 `local-v1` 和 `v0.16.0-local-base` 不参与发版。

## 怎么选 / Targets

| 需要 | 操作 | 产物 |
| --- | --- | --- |
| 只校验版本 | Run workflow → `verify` | 校验结果、版本、提交 SHA |
| 测 Web 和服务端 | Run workflow → `docker`（默认），或推送到 `preview/local-*` | GHCR 预览镜像和 `docker-manifests`，不占 macOS runner |
| 只测 Apple Silicon | `desktop` → `mac` → `arm64` | `installers-mac-arm64`，内含 DMG 和 ZIP |
| 测其他桌面组合 | `desktop` → `all/mac/win/linux` → `both/x64/arm64` | 每个架构单独一个 `installers-平台-架构` |
| 联调 | `all` | Docker + 选定的桌面矩阵，同一提交和版本 |
| 完整发布 | 推送匹配的 `vX.Y.Z-local.N` 标签 | 3 个双架构镜像、12 个安装包、Compose 文件、SHA256SUMS，GitHub 预发布 |

**Manual runs are previews**, even when a tag is selected. They never replace release assets. Docker runs always build native `linux/amd64` and `linux/arm64`. Preview versions include the short commit SHA, e.g. `0.16.0-local.2-dev.abcdef123456`; Git tags and Docker tags add `v`, while the apps, bundled CLI, server and OCI version label use the bare version. Only a matching tag push creates a GitHub prerelease.

## 部署 / Deploy

1. 使用同一提交的源码，按 [自托管说明](../SELF_HOSTING.md) 配置 `.env` 和数据卷。升级前备份数据库、附件和 `backend_project_repositories` 卷。
2. 下载对应 Release 的 `docker-compose.local.yml`，或解压同一次 Actions 的 `docker-manifests`，把这个文件放在仓库根目录。它只覆盖镜像，按 digest 锁定三个服务；不会修改现有 `.env`。不要只用默认的 `make selfhost`，它面向上游 `latest`。
3. 先检查镜像，再启动；只需要 Web 和服务端时可省略可选的协作服务配置。

```sh
docker compose -f docker-compose.selfhost.yml -f docker-compose.local.yml config --images
docker compose -f docker-compose.selfhost.yml -f docker-compose.local.yml up -d
```

All Multica images should be `ghcr.io/kiranwin/multica-local-…@sha256:…`. Keep this override for subsequent Compose commands. Retain the previous file for rollback and check database compatibility before downgrading. For offline source builds, `make selfhost-build` builds the checkout instead of pulling GHCR images.

## 发版 / Publish

两端的 `package.json` 必须一致，根目录和内部私有包的版本不是产品版本。先在 `main` 完成代码审查和双端验证。以下示例仅在准备发布时执行：

```sh
node scripts/local-release.mjs
node --test scripts/local-release.test.mjs
git status --short
git tag -a v0.16.0-local.2 -m 'Multica Local 0.16.0-local.2'
git push origin refs/tags/v0.16.0-local.2
```

- 在 GitHub 的 Summary 查版本、提交和各镜像摘要。正式发布要等全部平台通过。Docker 可能先完成，只有 GitHub Release 出现才表示整套齐全。
- `mac-arm64` 适用于 Apple Silicon，`mac-x64` 适用于 Intel；两者都包含 DMG、ZIP。Windows 使用 EXE；Linux 提供 AppImage、DEB、RPM。安装包未做开发者证书签名，macOS 未公证。不要运行 Actions 中间目录里的程序。
- 下载全部发布文件后用 `shasum -a 256 -c SHA256SUMS`（Linux：`sha256sum -c SHA256SUMS`）校验。只下载一个文件时，对照清单中该文件的摘要。
- 暂时性错误可在原运行中重试失败任务。若要改源码或已有公开发布，递增 `local.N` 并打新标签，禁止移动旧标签或覆盖已发布版本。手动运行不会补发正式版本。
