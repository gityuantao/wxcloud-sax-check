# 云函数重新部署后报 `WritableStream is not defined`

微信云开发的云函数，代码一行没改，重新部署后整个调不通，日志里是：

```
ReferenceError: WritableStream is not defined
```

## 原因

`wx-server-sdk` 2.x / 3.x 会间接装上 `sax`，而且不限制版本（`xml2js` 只要求 `sax >=0.6.0`）。`sax` 2.x 要求 Node 22 以上。云端安装依赖时装到了 2.x，在 Node 16 上一加载就崩。

直接依赖 `xml2js`、`tenpay`、`tcb-admin-node` 的项目也一样。

## 改法（二选一）

**改动最小：把 sax 固定住。** 在出问题的云函数 `package.json` 里加一行：

```json
{
  "dependencies": {
    "wx-server-sdk": "~3.0.1",
    "sax": "1.4.1"
  }
}
```

**或者升级到 `wx-server-sdk` 4.x**，它不带 `sax`。这是大版本升级，改完把功能完整走一遍。

腾讯云开发 12 月 18 日的[官方公告](https://docs.cloudbase.net/changelog/announcement/sax-2-nodejs16-function-deploy-issue)写的是放进 `overrides`。本机实测 npm 8.1.2 和 8.2.0 会忽略 `overrides`，照样装到 2.x；8.3.0 起才生效。写在 `dependencies` 里，这几个版本都有效。如果同时写两处，版本要一样，否则 npm 会报 `EOVERRIDE`。

然后重新部署（选“云端安装依赖”）。先部署一个不重要的函数，在控制台调用一次，正常了再部署其他的。

## 一次查完所有云函数

下载 [check-sax.js](check-sax.js)，在项目目录运行：

```bash
node check-sax.js ./cloudfunctions
```

它只读 `package.json` 和 `package-lock.json`，不联网，不需要装依赖。只认上面这几个来源，别的包带进来的 `sax` 要靠锁文件才能看出来。

## 本机测试结果（2026-12-31）

在空目录里全新安装后 `require`。这是本机用 Node 16.20.2 和 18.20.8 测的，不是在云函数环境里测的。

| 安装 | 装到的 sax | Node 16 | Node 18 |
|---|---|---|---|
| wx-server-sdk 2.6.3 | 2.0.1 | 崩 | 正常 |
| wx-server-sdk 3.0.4 | 2.0.1 | 崩 | 正常 |
| 上面两个加 sax 1.4.1 | 1.4.1 | 正常 | 正常 |
| wx-server-sdk 4.0.3 | 不装 | 正常 | 正常 |
| xml2js 0.6.2 | 2.0.1 | 崩 | 正常 |

`sax` 或 `xml2js` 以后发了兼容版本，这个问题会自己消失。自己复现：

```bash
npm init -y && npm install wx-server-sdk@3.0.4
npx -y node@16 -e "require('wx-server-sdk')"
```

## 上线前的其他坑

定时触发器丢失、订阅消息点开进体验版、开放接口报 -604101 这类“自己测正常、上线才坏”的问题，我做了一个付费的 AI 技能包（9.9 元，买断）：[小程序上线检查（微信云开发）](https://skillpay.alipay.com/user/product?merchantId=2088532294519352&productId=P0806000219899569)。修本页这个问题不需要买它。
