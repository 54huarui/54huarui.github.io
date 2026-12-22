+++
title = "从一封 HTML 邮件到 root 命令执行：CyberPanel <=3.0.0 无需认证远程1-Click RCE漏洞"
tags = ["CyberPanel"]
date = 2026-12-22T18:26:33+08:00
+++

*本漏洞在八月经过作者申请编号后，GitHub的CNA迟迟没有分配CVE编号。经过四个月后我决定在此披露*


CyberPanel 把网站、邮箱和服务器配置集成在同一个控制面板中。在 CyberPanel 3.0.0（build 1）的测试环境中，一封外部 HTML 邮件可以串联两处漏洞：**内置 Webmail 的存储型 XSS，以及 SSH 密码修改功能中的命令注入**。已登录的用户打开邮件后，浏览器可能执行邮件中的脚本。如果该会话有权管理目标网站，脚本发起的请求就能进入存在命令注入的后台逻辑，并以 `root` 权限执行命令。

这条链的关键是两次对输入的解释。第一次发生在浏览器中，邮件正文被当作可信 HTML 渲染。第二次发生在服务器上，密码字段被拼进 Shell 命令。下面沿着数据流分析这两处问题。

## 一、Webmail 存储型 XSS

### 邮件正文从哪里进入页面

HTML 邮件到达后会保存在邮箱中。用户打开邮件时，Webmail 通过 IMAP 读取原始邮件，解析出 HTML 正文，再调用 `sanitize_html()` 清理内容。后台把处理结果放入 `body_html` 字段，由前端取出并渲染。

```text
邮箱中的原始邮件
  → IMAP 读取与邮件解析
  → sanitize_html() 清理 HTML 正文
  → API 返回 body_html
  → AngularJS 将正文插入面板页面
```

这里的 `body_html` 来自外部发件人。邮件经过存储、解析和 JSON 序列化后，正文的来源依然没有改变。决定脚本能否执行的环节，是最后一步的 HTML 渲染。

### 正则过滤与浏览器解析之间的差异

`sanitize_html()` 位于 `webmail/services/email_parser.py`。它使用正则表达式删除预先列出的危险标签、事件属性和 URL 写法。正则直接匹配原始字符，而浏览器会先按 HTML 语法把字符解析成标签、属性和节点，并对某些不规范的标记进行容错处理。

这会产生一个具体的差异：**一段正文可能没有匹配过滤器预期的属性写法，却仍被浏览器解析为有效的事件属性。** 因此，验证过滤效果时，除了检查清理后的字符串，还应检查浏览器最终构建的节点及其属性。基于 HTML 解析器的白名单净化器可以在解析后的结构上决定哪些元素、属性和 URL 协议允许保留。[OWASP XSS 防护指南](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)

前端的关键代码位于 `webmail/static/webmail/webmail.js`。下面摘出 HTML 正文分支：

```javascript
var html = data.message.body_html || '';

if (html) {
    $scope.trustedBody = $sce.trustAsHtml(html);
}
```

模板再把 `trustedBody` 绑定到正文容器：

```html
<div class="wm-read-body" ng-bind-html="trustedBody"></div>
```

`$sce.trustAsHtml()` 的作用是告诉 AngularJS，调用方已经信任这段 HTML。这里直接把后台返回的正文交给它，相当于把渲染安全完全交给前面的 `sanitize_html()`。一旦过滤遗漏了可执行内容，正文就会带着这些内容进入浏览器的 HTML 解析流程。

### CSP 为什么没有拦住脚本

`CyberCP/secMiddleware.py` 中还存在一个独立的配置问题。中间件多次对同一个 `Content-Security-Policy` 响应头赋值。用简化代码表示，其行为如下：

```python
response["Content-Security-Policy"] = script_policy
response["Content-Security-Policy"] = connection_policy
response["Content-Security-Policy"] = font_policy
response["Content-Security-Policy"] = style_policy
```

对同一个响应头键反复赋值会覆盖先前的值。这里最后写入的是样式规则，因此浏览器收到的策略缺少前面配置的脚本限制。有效的脚本策略原本可以在净化器发生遗漏时拦截内联事件处理器。检查这类配置时，应直接断言最终响应头包含预期指令，因为代码中出现了 `script-src` 并不能保证它出现在响应里。[OWASP 内容安全策略指南](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)

### 为什么 Webmail 的 XSS 能影响控制面板

Webmail 和管理面板共享相同的协议、主机和端口，在浏览器看来属于同一个来源。脚本在 Webmail 页面中执行后，可以向面板发起同源请求，浏览器会按正常的会话规则携带 Cookie。即使会话 Cookie 设置了 `HttpOnly`，浏览器仍会在符合条件的请求中附带它。

外部发件人因此可以借用收件人已有的登录会话。触发点是用户打开邮件正文，无需再点击正文里的链接。请求能够执行哪些操作，仍由面板根据当前用户的权限判断。

## 二、后台命令注入与远程代码执行

### 授权检查之后，密码进入了哪里

`websiteFunctions/website.py` 中的 `saveSSHAccessChanges()` 用于修改网站对应系统账户的 SSH 密码。后台首先检查当前用户是否有权管理目标网站。通过检查后，后台从网站记录中读取系统账户名，再把账户名和请求中的密码拼接成一条 Shell 命令。

下面用伪代码表示关键数据流：

```python
site = get_site_from_request(request)
require_site_access(current_user, site)

account = site.system_account
password = request_data["password"]

command = build_shell_command(account, password)
privileged_executor.run(command)
```

这里有两个不同的判断。`require_site_access()` 决定用户能否管理这个网站。后续代码则需要保证用户提交的密码始终作为数据处理。即使网站授权检查按预期工作，直接拼接命令仍会把用户输入交给 Shell 解释。

### 字段类型检查为什么重要

请求体经过 JSON 解析后，字段值可以是字符串、数字、数组、对象或 `null`。密码修改功能只需要接收字符串，但这个接口没有在入口处明确约束类型。通用中间件会根据值的类型采用不同的检查方式，对结构化输入的检查存在遗漏。

问题在于，中间件看到的是 **JSON 解析后的值**，执行层接收到的却是 **字符串格式化后的命令**。非字符串值可能在中间件里按容器处理，到了命令构造环节又被隐式转成文本。这种转换改变了输入的表示方式，也让前一层检查与后一层实际执行的内容产生差异。

更根本的问题是调用方式。密码和命令语法出现在同一段文本里，Shell 就可能把输入的一部分解释成额外操作。在测试环境中，命令经由 `ProcessUtilities.executioner()` 交给高权限服务处理，服务端执行结果确认了 `root` 权限。

### 两处漏洞如何形成完整链条

```text
外部 HTML 邮件
  → 用户在已登录的 Webmail 中打开正文
  → 脚本借用当前面板会话发出请求
  → 后台检查该用户对目标网站的权限
  → 密码字段进入 Shell 命令构造逻辑
  → 高权限服务执行命令
```

这条链有明确的权限前提：收件人必须处于已登录状态，且其会话有权管理目标网站。拥有网站管理权限的普通用户也可能满足这一条件。Webmail XSS 使外部邮件获得面板会话的操作能力，后台命令注入则把网站管理权限扩大为服务器级命令执行。

验证时也应区分两段证据。面板访问日志可以确认请求抵达了密码修改功能。命令是否真正执行、以哪个系统身份执行，则要看服务端进程记录或测试产物的属主。仅凭 HTTP `200` 无法得出 `root` 执行的结论。

*本文讨论的端到端验证范围为 CyberPanel 3.0.0（build 1）。*