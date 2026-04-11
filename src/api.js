/**
 * 高德地图 POI API 封装
 * 负责请求发送、重试、指数退避
 */

const https = require('https');
const http = require('http');

/**
 * 发送 HTTP GET 请求
 */
function httpGet(url, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    const req = protocol.get(url, {
      headers: {
        'User-Agent': 'ShoeStoreCollector/2.0',
        'Accept-Encoding': 'identity', // 避免压缩编码问题
      },
      timeout,
    }, (res) => {
      const chunks = [];
      res.setEncoding('utf-8');
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ statusCode: res.statusCode, data: chunks.join('') }));
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`请求超时 (${timeout}ms)`));
    });
  });
}

/**
 * 搜索 POI（带重试和指数退避）
 * @param {object} config - 配置对象
 * @param {string} keyword - 搜索关键词
 * @param {string} city - 城市名（可含区县）
 * @param {number} page - 页码（从 1 开始）
 * @returns {Promise<{pois: Array, count: number, error?: string}>}
 */
async function searchPOI(config, keyword, city, page) {
  const url = `${config.apiBase}?keywords=${encodeURIComponent(keyword)}&city=${encodeURIComponent(city)}&offset=${config.pageSize}&page=${page}&key=${config.apiKey}`;

  let lastError = null;
  for (let attempt = 1; attempt <= config.maxRetries; attempt++) {
    try {
      const response = await httpGet(url);

      if (response.statusCode !== 200) {
        lastError = `HTTP ${response.statusCode}`;
        // 非 200 不重试
        break;
      }

      const result = JSON.parse(response.data);

      if (result.infocode === '10000' && result.pois) {
        return {
          pois: result.pois,
          count: parseInt(result.count, 10) || 0,
        };
      }

      // 高德返回的业务错误
      lastError = result.info || result.msg || `infocode=${result.infocode}`;

      // 配额超限或 key 无效，不重试
      if (['10001', '10002', '10003', '10004', '10005'].includes(result.infocode)) {
        break;
      }
    } catch (e) {
      lastError = e.message;
    }

    // 指数退避：200ms, 400ms, 800ms...
    if (attempt < config.maxRetries) {
      const delay = config.requestDelay * Math.pow(2, attempt - 1);
      await sleep(delay);
    }
  }

  return { pois: [], count: 0, error: lastError || '未知错误' };
}

/**
 * 发送 Webhook 通知
 */
async function sendWebhook(webhookUrl, text) {
  if (!webhookUrl) return;

  try {
    const payload = JSON.stringify({ msg_type: 'text', content: { text } });
    const url = new URL(webhookUrl);
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;

    return new Promise((resolve) => {
      const req = lib.request({
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(payload),
        },
      }, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ ok: res.statusCode < 400, body }));
      });

      req.on('error', (e) => resolve({ ok: false, error: e.message }));
      req.write(payload);
      req.end();
    });
  } catch (e) {
    // Webhook 失败不影响主流程
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { searchPOI, sendWebhook, sleep };
