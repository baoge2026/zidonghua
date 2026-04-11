/**
 * 配置管理模块
 * 从 .env 文件和环境变量加载配置，提供统一配置对象
 */

const fs = require('fs');
const path = require('path');

// 项目根目录
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * 解析 .env 文件为键值对
 */
function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf-8');
  const config = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    config[key] = value;
  }
  return config;
}

/**
 * 加载配置
 * 优先级：命令行参数 > 环境变量 > .env 文件 > 默认值
 */
function loadConfig(overrides = {}) {
  // 加载 .env 文件
  const envPath = path.join(ROOT_DIR, '.env');
  const envConfig = parseEnvFile(envPath);

  return {
    // 高德 API
    apiKey: overrides.apiKey || process.env.AMAP_API_KEY || envConfig.AMAP_API_KEY || '',
    apiBase: 'https://restapi.amap.com/v3/place/text',

    // 分页
    pageSize: parseInt(overrides.pageSize || process.env.PAGE_SIZE || envConfig.PAGE_SIZE || '50', 10),
    maxPages: parseInt(overrides.maxPages || process.env.MAX_PAGES || envConfig.MAX_PAGES || '8', 10),

    // 节流
    requestDelay: parseInt(overrides.requestDelay || process.env.REQUEST_DELAY || envConfig.REQUEST_DELAY || '200', 10),
    cityDelay: parseInt(overrides.cityDelay || process.env.CITY_DELAY || envConfig.CITY_DELAY || '2000', 10),

    // 重试
    maxRetries: parseInt(overrides.maxRetries || process.env.MAX_RETRIES || envConfig.MAX_RETRIES || '3', 10),

    // 通知
    webhookUrl: overrides.webhookUrl || process.env.WEBHOOK_URL || envConfig.WEBHOOK_URL || '',

    // 输出
    outputDir: overrides.outputDir || path.join(ROOT_DIR, 'output'),

    // 采集关键词
    keyword: overrides.keyword || '鞋店',
  };
}

/**
 * 验证配置完整性
 */
function validateConfig(config) {
  const errors = [];
  if (!config.apiKey) {
    errors.push('缺少 AMAP_API_KEY，请在 .env 文件中配置或设置环境变量');
  }
  if (config.pageSize < 1 || config.pageSize > 50) {
    errors.push('PAGE_SIZE 必须在 1-50 之间');
  }
  if (config.maxPages < 1) {
    errors.push('MAX_PAGES 必须 >= 1');
  }
  return errors;
}

module.exports = { loadConfig, validateConfig, ROOT_DIR };
