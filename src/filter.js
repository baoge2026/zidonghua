/**
 * POI 过滤模块
 * 统一的过滤逻辑，所有脚本共享同一套规则
 */

/**
 * 必须包含的关键词（店铺名至少命中一个才算鞋店）
 */
const MUST_HAVE = ['鞋', '靴', '履', 'footwear', 'shoe'];

/**
 * 品牌排除列表（连锁品牌门店，非目标采集对象）
 * 包含运动品牌、时尚品牌、服装品牌的门店
 */
const EXCLUDE_BRANDS = [
  // 运动品牌
  '耐克', 'nike', '阿迪达斯', 'adidas', '安踏', 'anta', '李宁', 'li-ning',
  '特步', 'xtep', '361', '鸿星尔克', 'erke', '回力', 'warrior',
  '彪马', 'puma', '锐步', 'reebok', '斐乐', 'fila', '斯凯奇', 'skechers',
  '匡威', 'converse', 'vans', 'new balance', '亚瑟士', 'asics',
  '美津浓', 'mizuno', '茵宝', 'umbro', '卡帕', 'kappa',
  '乔丹', 'jordan', '哥伦比亚', 'columbia', '北面', 'north face',
  '探路者', 'toread', '骆驼', 'camel',
  // 鞋类连锁
  '百丽', 'belle', '他她', 'tata', '天美意', 'teemix',
  '思加图', 'staccato', '百思图', 'basto', '千百度', 'c.banner',
  '达芙妮', 'daphne', '星期六', 'st&sat', '奥康', 'aokang',
  '红蜻蜓', 'rdf', '蜘蛛王', 'spider king', '意尔康', 'yearcon',
  '木林森', 'mulinsen', '哈森', 'hassen',
  // 服装/皮具品牌（常出现在搜索结果中但不是独立鞋店）
  '金利来', 'goldlion', '花花公子', 'playboy', '老人头', '啄木鸟',
  '鳄鱼', 'lacoste', '袋鼠', '七匹狼', '九牧王', '劲霸', '利郎',
  '柒牌', '才子', '太子龙', '梦特娇', '皮尔卡丹',
  // 其他连锁
  '足力健', '万宁', '屈臣氏',
];

/**
 * 类别排除关键词（非鞋店类别的店铺名）
 */
const EXCLUDE_CATEGORIES = [
  // 企业/机构
  '公司', '工厂', '企业', '研究所', '设计院', '办事处', '工作室',
  // 教育
  '学校', '幼儿园', '培训', '教育',
  // 医疗
  '医院', '卫生室', '诊所', '药店', '口腔', '门诊', '养老院', '福利院',
  // 住宿/餐饮
  '酒店', '宾馆', '餐饮', '饭店',
  // 商业
  '超市', '市场', '批发', '物流', '快递', '仓库',
  // 金融
  '银行', '证券', '保险',
  // 房产
  '房产', '物业', '装修', '建材',
  // 汽车
  '汽车', '4s',
  // 生活服务
  '美容', '美发', '美甲', '健身', '搬家', '回收', '废品',
  // 娱乐
  '网吧', 'ktv', '影院', '摄影', '婚庆',
  // 政府
  '派出所', '政府', '村委', '居委', '社区',
  // 其他
  '维修', '售后', '保养',
];

// 预编译小写版本，避免每次调用都转换
const MUST_HAVE_LOWER = MUST_HAVE.map(k => k.toLowerCase());
const EXCLUDE_BRANDS_LOWER = EXCLUDE_BRANDS.map(k => k.toLowerCase());
const EXCLUDE_CATEGORIES_LOWER = EXCLUDE_CATEGORIES.map(k => k.toLowerCase());

/**
 * 判断 POI 是否为目标鞋店
 * @param {string} name - 店铺名称
 * @param {string} type - POI 类型
 * @returns {boolean}
 */
function isTargetPOI(name, type) {
  if (!name || typeof name !== 'string') return false;

  const n = name.toLowerCase();

  // 必须包含鞋相关关键词
  if (!MUST_HAVE_LOWER.some(k => n.includes(k))) return false;

  // 排除品牌连锁
  if (EXCLUDE_BRANDS_LOWER.some(b => n.includes(b))) return false;

  // 排除非目标类别
  if (EXCLUDE_CATEGORIES_LOWER.some(k => n.includes(k))) return false;

  return true;
}

/**
 * 安全提取电话号码
 */
function getPhone(tel) {
  if (!tel) return '';
  if (Array.isArray(tel)) return tel.filter(Boolean).join(';');
  return typeof tel === 'string' ? tel.trim() : String(tel);
}

/**
 * 提取主图 URL
 */
function getMainPhoto(photos) {
  if (!photos || !Array.isArray(photos) || photos.length === 0) return '';
  return photos[0]?.url || '';
}

/**
 * 将原始 POI 数据转为标准化格式
 */
function normalizePOI(raw, province, city, district, street, keyword) {
  return {
    province,
    city,
    district,
    street,
    keyword,
    id: raw.id || '',
    name: raw.name || '',
    address: raw.address || '',
    phone: getPhone(raw.tel),
    type: raw.type || '',
    typecode: raw.typecode || '',
    location: raw.location || '',
    adname: raw.adname || '',
    mainPhoto: getMainPhoto(raw.photos),
    collected_at: new Date().toISOString(),
  };
}

module.exports = {
  isTargetPOI,
  getPhone,
  getMainPhoto,
  normalizePOI,
  MUST_HAVE,
  EXCLUDE_BRANDS,
  EXCLUDE_CATEGORIES,
};
