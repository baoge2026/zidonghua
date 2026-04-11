/**
 * 断点续传模块
 * 通过 checkpoint JSON 文件记录采集进度，支持中断后恢复
 */

const fs = require('fs');
const path = require('path');
const { ensureDir } = require('./writer');

/**
 * 生成 checkpoint 文件路径
 */
function getCheckpointPath(outputDir, province, keyword) {
  const safeName = `${province}_${keyword}`.replace(/[\/\\:*?"<>|]/g, '_');
  return path.join(outputDir, `checkpoint_${safeName}.json`);
}

/**
 * 创建新的 checkpoint
 */
function createCheckpoint(outputDir, province, keyword, cities) {
  const cp = {
    province,
    keyword,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedCities: [],
    completedStreets: {},  // { "城市名_区县名_街道名": true }
    totalStreets: 0,
    completedCount: 0,
    totalRecords: 0,
  };

  // 统计总街道数
  for (const city of cities) {
    for (const district of city.districts) {
      cp.totalStreets += district.streets.length;
    }
  }

  return cp;
}

/**
 * 保存 checkpoint 到文件
 */
function saveCheckpoint(outputDir, checkpoint) {
  const filePath = getCheckpointPath(outputDir, checkpoint.province, checkpoint.keyword);
  ensureDir(path.dirname(filePath));
  checkpoint.updatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(checkpoint, null, 2), 'utf-8');
}

/**
 * 加载已有的 checkpoint
 * 如果存在则返回，否则返回 null
 */
function loadCheckpoint(outputDir, province, keyword) {
  const filePath = getCheckpointPath(outputDir, province, keyword);
  if (!fs.existsSync(filePath)) return null;

  try {
    const data = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(data);
  } catch (e) {
    return null;
  }
}

/**
 * 检查某个街道是否已完成
 */
function isStreetCompleted(checkpoint, cityName, districtName, streetName) {
  const key = `${cityName}_${districtName}_${streetName}`;
  return !!checkpoint.completedStreets[key];
}

/**
 * 标记街道已完成
 */
function markStreetCompleted(checkpoint, cityName, districtName, streetName, recordCount) {
  const key = `${cityName}_${districtName}_${streetName}`;
  checkpoint.completedStreets[key] = true;
  checkpoint.completedCount++;
  checkpoint.totalRecords += recordCount;
}

/**
 * 标记城市已完成
 */
function markCityCompleted(checkpoint, cityName) {
  if (!checkpoint.completedCities.includes(cityName)) {
    checkpoint.completedCities.push(cityName);
  }
}

/**
 * 删除 checkpoint 文件（采集完成后清理）
 */
function removeCheckpoint(outputDir, province, keyword) {
  const filePath = getCheckpointPath(outputDir, province, keyword);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

module.exports = {
  createCheckpoint,
  saveCheckpoint,
  loadCheckpoint,
  isStreetCompleted,
  markStreetCompleted,
  markCityCompleted,
  removeCheckpoint,
};
