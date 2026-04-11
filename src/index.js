#!/usr/bin/env node
/**
 * 鞋店采集器 v2.0 - CLI 入口
 * 
 * 用法：
 *   node src/index.js <省份名> [关键词] [选项]
 * 
 * 示例：
 *   node src/index.js 浙江省              # 采集浙江省鞋店
 *   node src/index.js 浙江省 鞋店         # 指定关键词
 *   node src/index.js 浙江省 鞋店 --force  # 忽略断点，从头开始
 *   node src/index.js --list              # 列出可用省份
 * 
 * 断点续传：
 *   中断后重新执行相同命令，自动从上次进度恢复
 *   使用 --force 参数强制从头开始
 */

const fs = require('fs');
const path = require('path');
const { loadConfig, validateConfig, ROOT_DIR } = require('./config');
const { collectProvince } = require('./collector');
const { ensureDir, createLogStream, log } = require('./writer');

/**
 * 获取可用省份列表
 */
function listProvinces() {
  const dataDir = path.join(ROOT_DIR, 'data');
  if (!fs.existsSync(dataDir)) {
    console.error('❌ 数据目录不存在：' + dataDir);
    return [];
  }

  const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.json') && f !== 'template.json');
  return files.map(f => {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf-8'));
      return {
        file: f,
        name: data.province || f.replace('.json', ''),
        cities: data.cities ? data.cities.length : 0,
      };
    } catch {
      return { file: f, name: f.replace('.json', ''), cities: '?' };
    }
  });
}

/**
 * 加载省份数据
 */
function loadProvinceData(provinceName) {
  const dataDir = path.join(ROOT_DIR, 'data');

  // 精确匹配：省名.json
  const exactFile = path.join(dataDir, `${provinceName}.json`);
  if (fs.existsSync(exactFile)) {
    return JSON.parse(fs.readFileSync(exactFile, 'utf-8'));
  }

  // 模糊匹配
  const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.json') && f !== 'template.json');
  for (const f of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf-8'));
      if (data.province === provinceName || f.startsWith(provinceName)) {
        return data;
      }
    } catch { /* skip */ }
  }

  return null;
}

/**
 * 显示使用帮助
 */
function showHelp() {
  console.log(`
鞋店采集器 v2.0 - 高德地图 POI 采集工具

用法：
  node src/index.js <省份名> [关键词] [选项]

选项：
  --force       忽略断点记录，从头开始采集
  --list        列出所有可用省份
  --help        显示帮助信息

示例：
  node src/index.js 浙江省
  node src/index.js 浙江省 鞋店
  node src/index.js 浙江省 鞋店 --force
  node src/index.js --list

配置：
  复制 .env.example 为 .env，填入你的高德 API Key

数据准备：
  在 data/ 目录下放置省份 JSON 文件
  文件名：省份名.json（如 浙江省.json）
  格式参考 data/template.json
`);
}

/**
 * 主函数
 */
async function main() {
  const args = process.argv.slice(2);

  // 解析参数
  const flags = args.filter(a => a.startsWith('--'));
  const params = args.filter(a => !a.startsWith('--'));

  if (flags.includes('--help')) {
    showHelp();
    process.exit(0);
  }

  if (flags.includes('--list')) {
    const provinces = listProvinces();
    if (provinces.length === 0) {
      console.log('暂无可用省份数据，请在 data/ 目录下放置省份 JSON 文件');
      console.log('格式参考 data/template.json');
    } else {
      console.log('可用省份：\n');
      for (const p of provinces) {
        console.log(`  ${p.name} (${p.cities}城市) - ${p.file}`);
      }
    }
    process.exit(0);
  }

  // 必须提供省份名
  const provinceName = params[0];
  if (!provinceName) {
    console.error('❌ 请提供省份名称');
    console.error('用法：node src/index.js <省份名> [关键词]');
    console.error('示例：node src/index.js 浙江省');
    console.error('使用 --list 查看可用省份');
    process.exit(1);
  }

  const keyword = params[1] || '鞋店';
  const forceRestart = flags.includes('--force');

  // 加载配置
  const config = loadConfig({ keyword });
  const errors = validateConfig(config);
  if (errors.length > 0) {
    console.error('❌ 配置错误：');
    errors.forEach(e => console.error(`  - ${e}`));
    console.error('\n请在 .env 文件中配置，参考 .env.example');
    process.exit(1);
  }

  // 加载省份数据
  const provinceData = loadProvinceData(provinceName);
  if (!provinceData) {
    console.error(`❌ 未找到省份 "${provinceName}" 的数据文件`);
    console.error(`请在 data/ 目录下创建 ${provinceName}.json`);
    console.error('格式参考 data/template.json');
    process.exit(1);
  }

  // 确保输出目录存在
  ensureDir(config.outputDir);

  // 如果强制重新开始，清除旧的 checkpoint
  if (forceRestart) {
    const { removeCheckpoint } = require('./checkpoint');
    removeCheckpoint(config.outputDir, provinceName, config.keyword);
  }

  // 创建主日志
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
  const mainLogFile = path.join(config.outputDir, `${provinceName}_全部城市_${timestamp}.log`);
  const mainLog = createLogStream(mainLogFile);

  // 打印任务信息
  log(mainLog, `╔════════════════════════════════════════╗`);
  log(mainLog, `║  鞋店采集器 v2.0                       ║`);
  log(mainLog, `╚════════════════════════════════════════╝`);
  log(mainLog, `省份：${provinceData.province}`);
  log(mainLog, `城市数：${provinceData.cities.length}`);
  log(mainLog, `关键词：${config.keyword}`);
  log(mainLog, `分页：${config.pageSize}条/页，最多${config.maxPages}页`);
  log(mainLog, `重试：${config.maxRetries}次，间隔${config.requestDelay}ms`);
  log(mainLog, `输出：${config.outputDir}`);
  log(mainLog, '────────────────────────────────────────\n');

  // 统计总街道数
  let totalStreets = 0;
  for (const city of provinceData.cities) {
    for (const district of city.districts) {
      totalStreets += district.streets.length;
    }
  }
  log(mainLog, `📊 总计 ${provinceData.cities.length} 城市，${totalStreets} 街道/乡镇`);
  log(mainLog, `📊 预计 API 调用：${totalStreets} - ${totalStreets * config.maxPages} 次\n`);

  // 执行采集
  try {
    const result = await collectProvince(config, provinceData.province, provinceData.cities, mainLog);
    log(mainLog, `\n🎉 全部完成！`);

    // 输出数据预览
    if (result.totalCount > 0) {
      log(mainLog, '\n📊 各城市统计：');
      for (const c of result.cities) {
        log(mainLog, `  ${c.city}: ${c.count}条, ${c.time}秒`);
      }
    }
  } catch (e) {
    log(mainLog, `💥 任务异常：${e.message}`);
    console.error(e);
  } finally {
    mainLog.end();
  }
}

main().catch((e) => {
  console.error('❌ 启动失败：', e.message);
  process.exit(1);
});
