# 花蕊 · Huarui

[54huarui.github.io](https://54huarui.github.io/) · [归档](https://54huarui.github.io/posts/) · [RSS](https://54huarui.github.io/index.xml)

使用 Hugo 生成的静态博客。GitHub Pages 发布 `main` 分支的 `/docs` 目录。构建版本为 Hugo Extended 0.154.3。

## 写一篇文章

在仓库根目录用 PowerShell 运行以下命令，替换文件名即可。

```powershell
hugo new content posts/my-first-post.md
hugo server -D
```

编辑 `content/posts/my-first-post.md`，在 [localhost:1313](http://localhost:1313/) 预览。文件名决定文章路径，第一个标签显示在首页。确认可以公开后将 `draft` 改成 `false`，按 Ctrl+C 停止预览，运行以下命令。

```powershell
.\publish.ps1
```

脚本会构建网站，提交已发布文章的 Markdown 和生成的网页，推送到 GitHub。构建会清理 `docs` 中的旧文件，请勿直接编辑该目录。

这是公开仓库。草稿保留在本地，避免手动提交未准备公开的文件。图片放在 `static/images/`，以 `![说明](/images/photo.jpg)` 引用。此目录内所有文件都会发布。

## 修改网站

- 首页文案和链接在 `hugo.toml`，关于页在 `content/about.md`。
- 模板在 `layouts/`，样式、搜索逻辑和山景原图在 `assets/`。
- 改动模板、配置、图片或删除文章时，另行提交相应源文件，再执行发布脚本。仅在 GitHub 网页上修改 Markdown 不会重新生成站点。
