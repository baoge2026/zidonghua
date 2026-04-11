/**
 * 文件输出模块
 * 负责 JSON、CSV、日志文件的写入，流式写入保证大数据不截断
 */

const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');
const { promisify } = require('util');
const { Readable } = require('stream');

const pipelineAsync = promisify(pipeline);

/**
 * 确保目录存在
 */
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * 流式写入 JSON 文件
 * 使用流式写入避免大数据一次性写入导致截断
 */
async function writeJSON(filePath, data) {
  ensureDir(path.dirname(filePath));
  const content = JSON.stringify(data, null, 2);
  const readable = Readable.from([content]);
  const writable = fs.createWriteStream(filePath, {
    encoding: 'utf-8',
    autoClose: true,
    highWaterMark: 64 * 1024,
  });
  await pipelineAsync(readable, writable);
}

/**
 * 流式写入 CSV 文件
 * Windows 兼容：自动加 UTF-8 BOM，Excel 可直接打开
 * 使用标准英文逗号分隔，正确转义引号
 */
async function writeCSV(filePath, records) {
  ensureDir(path.dirname(filePath));

  // CSV 表头 - 使用英文逗号
  const headers = [
    '序号', '省份', '城市', '区县', '街道', '关键词',
    '店铺名称', '地址', '电话', '类型', '类型代码',
    '经度', '纬度', '主图', '采集时间',
  ];

  const chunks = [];

  // BOM 头（Windows Excel 识别 UTF-8）
  chunks.push('\ufeff');

  // 表头行
  chunks.push(headers.map(escapeCSV).join(',') + '\n');

  // 数据行
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const loc = (r.location || '').split(',');
    const row = [
      String(i + 1),
      r.province, r.city, r.district, r.street, r.keyword,
      r.name, r.address, r.phone, r.type, r.typecode,
      loc[0] || '', loc[1] || '', r.mainPhoto, r.collected_at,
    ].map(escapeCSV).join(',');
    chunks.push(row + '\n');
  }

  const readable = Readable.from(chunks);
  const writable = fs.createWriteStream(filePath, {
    encoding: 'utf-8',
    autoClose: true,
    highWaterMark: 64 * 1024,
  });
  await pipelineAsync(readable, writable);
}

/**
 * CSV 字段转义
 * 规则：含逗号、引号、换行的字段用双引号包裹，内部引号双写
 */
function escapeCSV(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/**
 * 创建日志写入流
 */
function createLogStream(logFile) {
  ensureDir(path.dirname(logFile));
  return fs.createWriteStream(logFile, {
    flags: 'a',
    encoding: 'utf-8',
    autoClose: true,
    highWaterMark: 64 * 1024,
  });
}

/**
 * 格式化日志行
 */
function formatLog(message) {
  return `[${new Date().toISOString()}] ${message}\n`;
}

/**
 * 写入日志（同时输出到控制台和日志流）
 */
function log(logStream, message) {
  const line = formatLog(message);
  process.stdout.write(line, 'utf-8');
  if (logStream && !logStream.destroyed) {
    logStream.write(line, 'utf-8');
  }
}

module.exports = {
  ensureDir,
  writeJSON,
  writeCSV,
  createLogStream,
  log,
  formatLog,
};
