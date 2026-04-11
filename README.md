# 鞋店 POI 采集器

基于高德地图 POI API 的鞋店数据采集工具，支持街道/乡镇级精细化采集、断点续传和多城市连续执行。

## 主要改进（相比原版 v1）

| 问题 | 原版 | 重写版 |
|------|------|--------|
| 函数重复声明 | `safeString`/`writeDataStream` 各定义了 2 次 | ✅ 每个函数唯一定义 |
| 6 个重复脚本 | 各有细微差异，重复代码数千行 | ✅ 1 个模块化项目，职责清晰 |
| 城市数据硬编码 | JS 文件里直接写，改一 city 要改几千行 | ✅ 独立 JSON 文件，模板化管理 |
| API Key 明文暴露 | 每个文件都写一遍 | ✅ .env 配置，Git 隔离 |
| CSV 表头乱码 | 使用中文逗号 `，` | ✅ 标准英文逗号 `,`，加 UTF-8 BOM |
| 搜索策略有误 | keyword = 省份+城市+区县+街道+关键词 | ✅ keyword = 街道名+关键词，city = 城市+区县 |
| 无断点续传 | 中途挂了只能从头来 | ✅ checkpoint.json 记录进度 |
| 无重试退避 | 失败立即跳下一条 | ✅ 指数退避，3 次重试 |
| 代码不可读 | 部分文件压缩成一行 | ✅ 全程注释，变量名语义化 |
| 品牌过滤不统一 | 有的脚本排除耐克安踏，有的没有 | ✅ 统一 EXCLUDE_BRANDS 列表 |

## 项目结构

```
shoe-store-collector/
├── src/
│   ├── index.js       # CLI 入口，参数解析
│   ├── config.js       # 配置加载（.env）
│   ├── api.js         # 高德 API 封装（重试/退避）
│   ├── filter.js      # POI 过滤规则
│   ├── writer.js      # 文件输出（JSON/CSV/LOG）
│   ├── checkpoint.js   # 断点续传
│   └── collector.js   # 采集核心逻辑
├── data/
│   ├── template.json  # 数据文件模板
│   └── zhejiang.json  # 浙江省数据（示例）
├── output/            # 采集结果输出目录
├── .env.example      # 配置示例
└── README.md
```

## 快速开始

### 1. 准备高德 API Key

1. 访问 [高德开放平台](https://lbs.amap.com/)，注册并创建应用
2. 获取 Web 服务 API Key（个人认证每日 5000 次调用配额）

### 2. 配置项目

```bash
# 复制配置示例文件
cp .env.example .env

# 编辑 .env，填入你的 API Key
AMAP_API_KEY=你的API密钥
```

### 3. 准备城市数据

在 `data/` 目录下创建省份 JSON 文件，参考 `data/template.json`：

```json
{
  "province": "福建省",
  "cities": [
    {
      "name": "福州市",
      "districts": [
        {
          "name": "鼓楼区",
          "streets": ["鼓东街道", "温泉街道", "东街街道"]
        }
      ]
    }
  ]
}
```

### 4. 开始采集

```bash
# 采集指定省份
node src/index.js 浙江省

# 指定关键词
node src/index.js 浙江省 鞋店

# 从头开始（忽略断点记录）
node src/index.js 浙江省 鞋店 --force

# 查看可用省份
node src/index.js --list
```

## 使用流程

```
① 复制 .env.example → .env，填 API Key
② 在 data/ 下放省份 JSON（格式参考 template.json）
③ node src/index.js <省份名>
④ 等待采集完成（支持中断后自动续传）
⑤ 结果在 output/ 目录下
```

## 配置参数

在 `.env` 中可调整以下参数：

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `AMAP_API_KEY` | （必填） | 高德 API Key |
| `PAGE_SIZE` | 50 | 每页条数（最大 50） |
| `MAX_PAGES` | 8 | 最大翻页数 |
| `REQUEST_DELAY` | 200 | 每次 API 请求间隔（毫秒） |
| `CITY_DELAY` | 2000 | 城市间等待间隔（毫秒） |
| `MAX_RETRIES` | 3 | 失败重试次数 |
| `WEBHOOK_URL` | （空） | 飞书 Webhook URL（可选） |

## 输出文件

每次采集生成以下文件（`output/` 目录）：

- `浙江省杭州市_鞋店_2026-04-11.json` - JSON 格式数据
- `浙江省杭州市_鞋店_2026-04-11.csv` - CSV 格式（Excel 兼容）
- `浙江省杭州市_鞋店_2026-04-11.log` - 城市采集日志
- `浙江省全部城市_2026-04-11.log` - 省份整体日志
- `checkpoint_浙江省_鞋店.json` - 断点记录（采集完成后自动删除）

## 添加新省份

1. 在 `data/` 下创建 `<省份名>.json`
2. 填写城市、区县、街道数据
3. 执行 `node src/index.js <省份名>`

## 过滤规则

### 品牌排除（不采集连锁门店）

耐克、阿迪达斯、安踏、李宁、特步、百丽、达芙妮、奥康、红蜻蜓等主流品牌均被过滤，仅采集独立鞋店。

### 类别排除

公司、学校、医院、超市、物流、派出所等非鞋店类别自动过滤。

## 常见问题

**Q: API 调用次数超限怎么办？**
A: 高德个人认证每日 5000 次，可申请企业认证提升配额。降低 `REQUEST_DELAY` 可加快采集速度，但有被限流风险。

**Q: 中途中断了怎么办？**
A: 重新执行相同命令即可自动从断点恢复，已完成的城市/街道会跳过。

**Q: 采集结果为空？**
A: 检查 API Key 是否有效、关键词是否正确、以及 output/ 目录下是否有错误日志。

## License

MIT
