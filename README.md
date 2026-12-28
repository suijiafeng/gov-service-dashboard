# 政务服务大厅综合监控平台

[在线演示](https://suijiafeng.github.io/gov-service-dashboard/) · 设计分辨率 1920×1080

值班长在「调度」模式下查看各业务队列、16 个窗口的忙闲状态和设备预警。点击杭州地图上的网点或区县，可以查看当地排队人数和当日等待情况。

![调度模式](./docs/screenshots/dispatch-1920.webp)

切换到「汇报」可查看办件量、客流和办事市民的居住地分布。[查看汇报模式](./docs/screenshots/report-1920.webp)

默认使用本地模拟数据，未接入排队叫号或好差评系统。「标记已知悉」只更新当前标签页的预警清单，可以从「已知悉」恢复。督办仅作演示，刷新页面或切换模式后重置。

<details>
<summary>查看窗口详情、网点队列、督办操作和手机布局</summary>

<table>
<tr>
<td width="400" align="center" valign="top"><img src="./docs/screenshots/highlight-window.webp" width="400" alt="08 号窗口详情"><br>超过 20 分钟会提示分流</td>
<td width="400" align="center" valign="top"><img src="./docs/screenshots/highlight-site.webp" width="400" alt="桐庐县便民中心"><br>点击网点看队列和当日等待</td>
</tr>
<tr>
<td width="400" align="center" valign="top"><img src="./docs/screenshots/highlight-urge.webp" width="400" alt="承诺件督办"><br>本次已督办的事项不能重复提交</td>
<td width="400" align="center" valign="top"><img src="./docs/screenshots/highlight-mobile.webp" width="400" alt="窄屏窗口矩阵"><br>窄屏窗口排成两列</td>
</tr>
</table>

</details>

## 预警规则

预计等待时间按「排队人数 × 平均办理时长 ÷ 开放窗口数」计算，四舍五入到分钟。人数和时间只要有一项超过阈值就触发预警，红色优先。

| 对象 | 黄色 | 红色 |
| --- | --- | --- |
| 队列 | 超过 20 人或 30 分钟 | 超过 35 人或 45 分钟 |
| 设备 | 离线不超过 30 分钟 | 故障或离线超过 30 分钟 |
| 承诺件 | — | 已超期 |

点队列可高亮对应的窗口。单个窗口办理超过 20 分钟时，详情页会提示分流。只有空闲且获授权受理该业务的窗口才会被推荐。未开窗且无人排队时不预警。有人等待却无开放窗口时直接显示红色预警，不估算等待时长。规则见 [alertEngine.ts](src/utils/alertEngine.ts)。

## 页面与数据

React 19、TypeScript、Vite 7、Tailwind CSS 4、ECharts 6、autofit.js。

组件通过 `src/api` 异步读取数据。`useApiData` 统一处理加载、空结果和失败重试。屏幕宽于 1100px 时整页等比缩放，窄屏下三栏改为纵向滚动。

ECharts 按需注册图表。`vite-plugin-singlefile` 将页面打包为 `dist/index.html`，GitHub Pages 从 `main` 发布。

## 本地运行

需要 Node.js 20+，页面无需登录。

```bash
npm install
npm run dev
```

打开 <http://127.0.0.1:5173/gov-service-dashboard/>。开发服务器监听 `127.0.0.1`。

`npm run typecheck` 做类型检查，`npm run build` 生成 `dist/index.html`。使用 Node.js 24 运行 `npm test`，核对预警、窗口授权和快照异常。持续集成和 Pages 发布前都会运行这些检查。

## 接入大厅数据

构建时指定同源的只读快照地址，例如 `VITE_DASHBOARD_SNAPSHOT_URL=/api/hall/snapshot npm run build`。留空使用演示数据。页面仍按杭州主厅、各区县网点和现有业务口径展示。部署方负责接口访问控制和数据脱敏。

接口返回 JSON 对象，含毫秒时间戳 `generatedAt` 和对象 `data`。字段、类型和状态值见 [完整样例](src/api/mock/data.ts) 与 [校验规则](src/api/snapshot.ts)。

- `serviceRecords[].ticketNo` 是叫号号码。姓名在接口返回前脱敏。
- `queueData[].openWindows` 只计入同一业务中正在办理或空闲的窗口。若与 `windowMatrix` 不一致，页面提示快照异常。有排队人员时，全部窗口停办会触发新的红色预警，即使此前已知悉长时间等待的红色预警。
- `visitStatistics.lastMonth` 分别用 `online`、`onSite` 记录网上和现场办件数。`thisMonth` 分别用 `immediate`、`committed` 记录即办件和承诺件数。
- `visitStatistics.onlineRate` 是网上办件率，取值为 0 到 100。`diversionStats.onlineRate` 是调度页的网办分流率，两个指标分开提供。

旧快照仍可用 `serviceRecords[].date` 传叫号号码，`lastMonth.infant/adult` 分别传网上和现场办件数，`thisMonth.youth/elderly` 分别传即办件和承诺件数，`educationStats.bachelor` 传网上办件率。新旧字段并存时以新字段为准。缺少网上办件率时不会用分流率替代。

在 Node.js 24 下可打印一份用于本地联调的响应。

```bash
node --input-type=module -e "import * as data from './src/api/mock/data.ts'; console.log(JSON.stringify({generatedAt:Date.now(), data}, null, 2))"
```

每次请求结束 15 秒后再次读取，8 秒超时。请求失败、数据无效或生成时间距今达到 60 秒时撤下数字，可手动重试。页面不会用模拟数据补缺。接入后不提供模拟督办，「已知悉」只在本页内存中保留。预警升级、工单更换或异常消失后再次出现，需要重新确认。

## 目录

```text
src/api/                 演示数据、快照加载和校验
src/components/          顶栏、两种模式的三栏、地图和弹窗
src/hooks/useData.ts     加载、失败、空数据和重试
src/utils/alertEngine.ts 告警规则
vite.config.ts           base 为 /gov-service-dashboard/，host 为 127.0.0.1
```

叫号姓名已脱敏，网点和办件主体是虚构的。本仓库是个人项目，仅供学习交流。
