/**
 * 采集核心逻辑
 * 串联 API 调用、过滤、断点续传，实现街道级 POI 采集
 */

const path = require('path');
const { searchPOI, sendWebhook, sleep } = require('./api');
const { isTargetPOI, normalizePOI } = require('./filter');
const { writeJSON, writeCSV, createLogStream, log } = require('./writer');
const {
  createCheckpoint, saveCheckpoint, loadCheckpoint,
  isStreetCompleted, markStreetCompleted, markCityCompleted, removeCheckpoint,
} = require('./checkpoint');

/**
 * 采集单个街道的 POI
 * @returns {Promise<Array>} 该街道的有效 POI 列表
 */
async function collectStreet(config, province, cityName, districtName, streetName, logStream) {
  const searchCity = cityName + districtName;
  const keyword = streetName + config.keyword;
  const allPois = [];
  const seenIds = new Set();

  log(logStream, `🔍 ${province}${cityName}${districtName} - ${streetName}${config.keyword}`);

  // 请求第一页获取总数
  const first = await searchPOI(config, keyword, searchCity, 1);
  if (first.error) {
    log(logStream, `  ❌ 第 1 页失败：${first.error}`);
    return [];
  }

  const totalPages = Math.min(Math.ceil(first.count / config.pageSize), config.maxPages);

  // 处理第一页
  let validCount = 0;
  for (const p of first.pois) {
    if (isTargetPOI(p.name, p.type) && !seenIds.has(p.id)) {
      allPois.push(normalizePOI(p, province, cityName, districtName, streetName, config.keyword));
      seenIds.add(p.id);
      validCount++;
    }
  }
  log(logStream, `  总计:${first.count}条，翻${totalPages}页 | 页1: ${first.pois.length}条 → 有效${validCount}条`);

  // 翻页获取后续数据
  for (let page = 2; page <= totalPages; page++) {
    const result = await searchPOI(config, keyword, searchCity, page);
    if (result.error || result.pois.length === 0) {
      if (result.error) log(logStream, `  ❌ 页${page}: ${result.error}`);
      break;
    }

    let newCount = 0;
    for (const p of result.pois) {
      if (isTargetPOI(p.name, p.type) && !seenIds.has(p.id)) {
        allPois.push(normalizePOI(p, province, cityName, districtName, streetName, config.keyword));
        seenIds.add(p.id);
        newCount++;
      }
    }

    log(logStream, `  页${page}: ${result.pois.length}条 → 有效${newCount}条，累计${allPois.length}条`);

    // 没有新数据就提前结束
    if (newCount === 0) break;

    // 请求间隔
    await sleep(config.requestDelay);
  }

  return allPois;
}

/**
 * 采集单个城市
 * @returns {Promise<{city: string, count: number, streets: number, time: number}>}
 */
async function collectCity(config, province, cityData, checkpoint, logStream) {
  const cityName = cityData.name;
  const districts = cityData.districts;
  const results = [];
  let completed = 0;
  const totalStreets = districts.reduce((sum, d) => sum + d.streets.length, 0);
  const startTime = Date.now();

  // 城市独立日志
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
  const safeCityName = cityName.replace(/[\/\\:*?"<>|]/g, '_');
  const cityLogFile = path.join(config.outputDir, `${province}_${safeCityName}_${config.keyword}_${timestamp}.log`);
  const cityLog = createLogStream(cityLogFile);

  log(cityLog, `╔════════════════════════════════════════╗`);
  log(cityLog, `║  ${province} - ${cityName} 采集日志              ║`);
  log(cityLog, `╚════════════════════════════════════════╝`);
  log(cityLog, `开始时间：${new Date().toLocaleString('zh-CN')}`);
  log(cityLog, `街道总数：${totalStreets}`);
  log(cityLog, '────────────────────────────────────────');

  for (const district of districts) {
    for (const street of district.streets) {
      // 断点续传：跳过已完成的街道
      if (isStreetCompleted(checkpoint, cityName, district.name, street)) {
        completed++;
        continue;
      }

      const pois = await collectStreet(config, province, cityName, district.name, street, cityLog);
      results.push(...pois);
      completed++;

      // 更新 checkpoint
      markStreetCompleted(checkpoint, cityName, district.name, street, pois.length);
      saveCheckpoint(config.outputDir, checkpoint);

      // 每 50 个街道汇报进度
      if (completed % 50 === 0) {
        log(cityLog, `  进度: ${completed}/${totalStreets} - 累计${results.length}条`);
      }
    }
  }

  const elapsed = Math.floor((Date.now() - startTime) / 1000);

  // 写入城市结果文件
  if (results.length > 0) {
    const jsonFile = path.join(config.outputDir, `${province}_${safeCityName}_${config.keyword}_${timestamp}.json`);
    const csvFile = path.join(config.outputDir, `${province}_${safeCityName}_${config.keyword}_${timestamp}.csv`);

    await writeJSON(jsonFile, results);
    await writeCSV(csvFile, results);

    log(cityLog, `\n✅ 采集完成`);
    log(cityLog, `总数据：${results.length}条`);
    log(cityLog, `总耗时：${elapsed}秒`);
    log(cityLog, `输出文件：${path.basename(jsonFile)}, ${path.basename(csvFile)}`);
  } else {
    log(cityLog, '\n⚠️ 未采集到有效数据');
  }

  cityLog.end();
  markCityCompleted(checkpoint, cityName);
  log(logStream, `✅ ${cityName}: ${results.length}条, ${elapsed}秒`);

  return { city: cityName, count: results.length, streets: totalStreets, time: elapsed };
}

/**
 * 采集整个省份
 * 自动连续执行所有城市，支持断点续传
 */
async function collectProvince(config, provinceName, citiesData, mainLog) {
  // 加载或创建 checkpoint
  let checkpoint = loadCheckpoint(config.outputDir, provinceName, config.keyword);
  if (checkpoint) {
    log(mainLog, `📂 发现已有断点记录，从上次进度恢复`);
    log(mainLog, `  已完成城市：${checkpoint.completedCities.join(', ') || '无'}`);
    log(mainLog, `  已完成街道：${checkpoint.completedCount}/${checkpoint.totalStreets}`);
    log(mainLog, `  已采集记录：${checkpoint.totalRecords}条`);
  } else {
    checkpoint = createCheckpoint(config.outputDir, provinceName, config.keyword, citiesData);
    saveCheckpoint(config.outputDir, checkpoint);
    log(mainLog, `🆕 创建新采集任务`);
  }

  // 通知开始
  await sendWebhook(config.webhookUrl,
    `🚀 ${provinceName}鞋店采集${checkpoint.completedCities.length > 0 ? '（续传）' : ''}\n` +
    `城市数：${citiesData.length}\n` +
    `时间：${new Date().toLocaleString('zh-CN')}`
  );

  const allResults = [];
  const startTime = Date.now();

  for (const cityData of citiesData) {
    // 跳过已完成的城市（但仍然计入统计）
    if (checkpoint.completedCities.includes(cityData.name)) {
      log(mainLog, `⏭️  ${cityData.name} 已完成，跳过`);
      continue;
    }

    try {
      const result = await collectCity(config, provinceName, cityData, checkpoint, mainLog);
      allResults.push(result);

      await sendWebhook(config.webhookUrl,
        `✅ ${provinceName} - ${cityData.name} 完成\n采集：${result.count}条`
      );
    } catch (e) {
      log(mainLog, `❌ ${provinceName} - ${cityData.name} 失败：${e.message}`);
      await sendWebhook(config.webhookUrl,
        `❌ ${provinceName} - ${cityData.name} 失败\n错误：${e.message}`
      );
      // 保存当前进度，继续下一个城市
      saveCheckpoint(config.outputDir, checkpoint);
    }

    // 城市间等待（非最后一个城市时）
    if (cityData !== citiesData[citiesData.length - 1]) {
      await sleep(config.cityDelay);
    }
  }

  const totalTime = Math.floor((Date.now() - startTime) / 1000);
  const totalCount = allResults.reduce((sum, r) => sum + r.count, 0);

  log(mainLog, `\n╔════════════════════════════════════════╗`);
  log(mainLog, `║  🎉 ${provinceName}全部完成（${allResults.length}市）！      ║`);
  log(mainLog, `╚════════════════════════════════════════╝`);
  log(mainLog, `总城市：${allResults.length}`);
  log(mainLog, `总数据：${totalCount}条`);
  log(mainLog, `总耗时：${Math.floor(totalTime / 60)}分${totalTime % 60}秒`);

  await sendWebhook(config.webhookUrl,
    `🏆 ${provinceName}采集完成！\n` +
    `总城市：${allResults.length}\n` +
    `总数据：${totalCount}条\n` +
    `总耗时：${Math.floor(totalTime / 60)}分${totalTime % 60}秒`
  );

  // 采集成功，清理 checkpoint
  removeCheckpoint(config.outputDir, provinceName, config.keyword);

  return { cities: allResults, totalCount, totalTime };
}

module.exports = {
  collectStreet,
  collectCity,
  collectProvince,
};
