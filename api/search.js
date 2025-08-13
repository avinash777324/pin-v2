// api/search.js
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

let cache = {
  pincodes: null,
  urgent: null,
  parsedUrgent: null
};

function readWorkbook(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const wb = XLSX.readFile(filePath);
  const sheetName = wb.SheetNames[0];
  return XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
}

// --- Hardcoded Normal service rates (exact from your PNGs) ---
const normalUnder5 = {
  "Local (HYD)": { first250: 80, first500: 110, addl500: 60 },
  "AP / Telangana": { first250: 120, first500: 150, addl500: 70 },
  "Metro City Mum, Del, Kol": { first250: 180, first500: 200, addl500: 140 },
  "Che, Blr": { first250: 150, first500: 180, addl500: 110 },
  "Rest of India": { first250: 200, first500: 240, addl500: 160 }
};

const normalAbove5 = {
  // per kg rates: surface, air (air may be null)
  "Local (HYD)": { surface: 70, air: null },
  "AP / Telangana": { surface: 80, air: null },
  "Metro City Mum, Del, Kol": { surface: 120, air: 200 },
  "Che, Blr": { surface: 110, air: 150 },
  "Rest of India": { surface: 150, air: 250 }
};

function normalizeKey(k) {
  return String(k || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function loadData() {
  if (cache.pincodes && cache.urgent && cache.parsedUrgent) return;

  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) {
    cache.pincodes = null;
    cache.urgent = null;
    cache.parsedUrgent = null;
    return;
  }
  const files = fs.readdirSync(dataDir);
  const pincodeFile = files.find(n => n.toLowerCase().includes('pincode'));
  const urgentFile = files.find(n => n.toLowerCase().includes('urgent'));

  if (!pincodeFile || !urgentFile) {
    cache.pincodes = null;
    cache.urgent = null;
    cache.parsedUrgent = null;
    return;
  }

  cache.pincodes = readWorkbook(path.join(dataDir, pincodeFile));
  cache.urgent = readWorkbook(path.join(dataDir, urgentFile));
  cache.parsedUrgent = parseUrgent(cache.urgent || []);
}

function ceilDiv(a, b) { return Math.ceil(a / b); }
function toGrams(weightKg) { return Math.round(parseFloat(weightKg) * 1000); }

// determine which column in pincode sheet is pincode/area/state/district
function detectPincodeColumns(rows) {
  if (!rows || rows.length === 0) return {};
  const headers = Object.keys(rows[0] || {});
  const mapped = {};
  for (const h of headers) {
    const n = normalizeKey(h);
    if (!mapped.pincode && (n.includes('pincode') || n.includes('pin') || n.includes('postal') || n.includes('zipcode'))) mapped.pincode = h;
    if (!mapped.area && (n.includes('area') || n.includes('office') || n.includes('name') || n.includes('location'))) mapped.area = h;
    if (!mapped.state && n.includes('state')) mapped.state = h;
    if (!mapped.district && (n.includes('district') || n.includes('city') || n.includes('town'))) mapped.district = h;
  }
  // fallbacks
  if (!mapped.pincode) mapped.pincode = headers[0]; // assume first column contains pincode
  return mapped;
}

function findPincodeRow(pincode) {
  if (!cache.pincodes || cache.pincodes.length === 0) return null;
  const cols = detectPincodeColumns(cache.pincodes);
  const pcol = cols.pincode;
  const needle = String(pincode).trim();
  return cache.pincodes.find(r => {
    const val = String(r[pcol] || '').trim();
    return val === needle || val === needle.padStart(6,'0');
  });
}

function determineCategoryFromRow(row) {
  if (!row) return 'Rest of India';
  const cols = detectPincodeColumns(cache.pincodes);
  const district = String(row[cols.district] || '').toLowerCase();
  const state = String(row[cols.state] || '').toLowerCase();

  // Local (HYD) if district includes hyderabad
  if (district.includes('hyderabad') || district.includes('hydr') || state.includes('telangana') && district.includes('hyder')) return 'Local (HYD)';
  // AP / Telangana
  if (state.includes('andhra') || state.includes('telangana')) return 'AP / Telangana';
  // Metro: Mumbai, Delhi, Kolkata
  if (district.includes('mumbai') || district.includes('mum') || state.includes('maharashtra') && district.includes('mumbai')) return 'Metro City Mum, Del, Kol';
  if (district.includes('delhi') || district.includes('newdelhi') || state.includes('delhi')) return 'Metro City Mum, Del, Kol';
  if (district.includes('kolkata') || district.includes('kol') || state.includes('westbengal') || district.includes('howrah')) return 'Metro City Mum, Del, Kol';
  // Che, Blr (Chennai, Bangalore)
  if (district.includes('chennai') || district.includes('chen') || state.includes('tamil')) return 'Che, Blr';
  if (district.includes('bangalore') || district.includes('bengaluru') || district.includes('blr') || state.includes('karnataka')) return 'Che, Blr';

  // Fallback
  return 'Rest of India';
}

// Parse urgent sheet into structured mapping
function parseUrgent(rows) {
  const out = {};
  if (!rows || rows.length === 0) return out;
  for (const r of rows) {
    // find destination column name by checking keys
    const keys = Object.keys(r);
    let destKey = keys.find(k => normalizeKey(k).includes('destination') || normalizeKey(k).includes('dest') || normalizeKey(k).includes('location'));
    if (!destKey) destKey = keys[0];
    const destName = String(r[destKey] || '').trim();
    if (!destName) continue;
    const destObj = { bands: {}, perKg: {} };
    for (const k of keys) {
      const kn = k.trim();
      const vn = r[k];
      const nk = normalizeKey(k);
      if (nk.includes('0') && nk.includes('250')) destObj.bands.g0_250 = Number(cleanNumber(vn));
      else if (nk.includes('250') && nk.includes('500')) destObj.bands.g250_500 = Number(cleanNumber(vn));
      else if (nk.includes('addl') && nk.includes('500')) destObj.bands.addl500 = Number(cleanNumber(vn));
      else if (nk.includes('surface') && nk.includes('kg')) destObj.perKg.surface = Number(cleanNumber(vn));
      else if (nk.includes('air') && nk.includes('kg')) destObj.perKg.air = Number(cleanNumber(vn));
      else if (nk.includes('price') && (nk.includes('min') || nk.includes('max') || nk.includes('band'))) {
        // ignore
      }
    }
    out[destName] = destObj;
  }
  return out;
}

function cleanNumber(v) {
  if (v === null || v === undefined) return NaN;
  if (typeof v === 'number') return v;
  const s = String(v).replace(/[^0-9.]/g, '');
  return s === '' ? NaN : Number(s);
}

function findBestUrgent(destCategory, weightG, transportMode) {
  // try match by substring in parsedUrgent keys
  const keys = Object.keys(cache.parsedUrgent || {});
  const search = destCategory.toLowerCase().split(' ')[0];
  let matchKey = keys.find(k => k.toLowerCase().includes(search));
  if (!matchKey) {
    // fallback: try each key and choose one with max overlap
    matchKey = keys.find(k => true); // pick first if nothing matches
  }
  if (!matchKey) return null;
  const info = cache.parsedUrgent[matchKey];
  if (!info) return null;
  // if weight < 5kg (5000g) and bands exist, use them
  if (weightG < 5000 && info.bands && (info.bands.g0_250 || info.bands.g250_500 || info.bands.addl500)) {
    const g0 = info.bands.g0_250 || NaN;
    const g500 = info.bands.g250_500 || NaN;
    const addl = info.bands.addl500 || NaN;
    if (!isNaN(g0) && weightG <= 250) return { ok:true, price: g0, breakdown: { baseRate: g0, extra: 0 } };
    if (!isNaN(g500) && weightG > 250 && weightG <= 500) return { ok:true, price: g500, breakdown: { baseRate: g500, extra: 0 } };
    if (!isNaN(g500) && !isNaN(addl) && weightG > 500) {
      const extraUnits = ceilDiv(weightG - 500, 500);
      const price = g500 + extraUnits * addl;
      return { ok:true, price, breakdown: { baseRate: g500, extra: extraUnits*addl } };
    }
  }
  // if weight >= 5kg and perKg exists, apply per-kg
  const mode = (transportMode || 'surface').toLowerCase();
  const perkg = mode === 'air' ? info.perKg.air : info.perKg.surface;
  if (perkg && !isNaN(perkg)) {
    const kg = Math.ceil(weightG / 1000);
    return { ok:true, price: kg * perkg, breakdown: { perKg: perkg, chargedKg: kg, extra: 0 } };
  }
  // fallback: if no per-kg but bands exist, extend bands
  if (info.bands && info.bands.g250_500 && info.bands.addl500) {
    const g500 = info.bands.g250_500;
    const addl = info.bands.addl500;
    if (weightG <= 500) return { ok:true, price: g500, breakdown: { baseRate: g500, extra:0 } };
    const extraUnits = ceilDiv(weightG - 500, 500);
    const price = g500 + extraUnits * addl;
    return { ok:true, price, breakdown: { baseRate: g500, extra: extraUnits * addl } };
  }
  return null;
}

function calcNormalPriceByCategory(category, weightG, transportMode) {
  if (weightG < 5000) {
    const band = normalUnder5[category];
    if (!band) return { ok: false, msg: "Category not supported for <5kg" };
    if (weightG <= 250) return { ok: true, price: band.first250, breakdown: { baseRate: band.first250, extra: 0 } };
    if (weightG <= 500) return { ok: true, price: band.first500, breakdown: { baseRate: band.first500, extra: 0 } };
    const extraUnits = ceilDiv(weightG - 500, 500);
    const extraCharge = extraUnits * band.addl500;
    const price = band.first500 + extraCharge;
    return { ok: true, price, breakdown: { baseRate: band.first500, extra: extraCharge, addlUnits: extraUnits, addlRate: band.addl500 } };
  } else {
    const perKgRates = normalAbove5[category];
    if (!perKgRates) return { ok: false, msg: "Category not supported for >=5kg" };
    const mode = (transportMode || 'surface').toLowerCase();
    const rate = mode === 'air' ? perKgRates.air : perKgRates.surface;
    if (rate === null || rate === undefined) return { ok: false, msg: `Transport mode ${mode} not available for ${category}` };
    const kg = Math.ceil(weightG / 1000);
    const price = kg * rate;
    return { ok: true, price, breakdown: { perKg: rate, chargedKg: kg, extra: 0 } };
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(200).json({ ok: true, msg: "POST JSON { pincode, weightKg, serviceType, transportMode }" });
    return;
  }

  loadData();
  if (!cache.pincodes || !cache.urgent) {
    res.status(500).json({ ok: false, msg: "Required Excel files not found in /api/data. Place Pincode and urgent files there." });
    return;
  }

  const { pincode, weightKg, serviceType, transportMode } = req.body || {};
  if (!pincode || !weightKg || !serviceType) {
    res.status(400).json({ ok: false, msg: "Missing required params: pincode, weightKg, serviceType" });
    return;
  }

  const weightG = toGrams(weightKg);
  const prow = findPincodeRow(pincode);
  if (!prow) {
    res.status(404).json({ ok: false, msg: "Pincode not found in pincode file" });
    return;
  }

  const areaName = prow[ detectPincodeColumns(cache.pincodes).area ] || '';
  const category = determineCategoryFromRow(prow);

  if (String(serviceType).toLowerCase() === 'normal') {
    const calc = calcNormalPriceByCategory(category, weightG, transportMode);
    if (!calc.ok) { res.status(400).json({ ok: false, msg: calc.msg }); return; }
    res.status(200).json({
      ok: true,
      areaName: areaName,
      category,
      serviceType: 'Normal',
      price: calc.price,
      breakdown: calc.breakdown
    });
    return;
  } else {
    // Urgent
    const urgentRes = findBestUrgent(category, weightG, transportMode);
    if (!urgentRes) {
      res.status(404).json({ ok: false, msg: "Urgent price not available for this weight/category." });
      return;
    }
    res.status(200).json({
      ok: true,
      areaName,
      category,
      serviceType: 'Urgent',
      price: urgentRes.price,
      breakdown: urgentRes.breakdown
    });
    return;
  }
};
