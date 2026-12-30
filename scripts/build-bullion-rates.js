'use strict';

const fs = require('node:fs');
const path = require('node:path');

const OUT_FILE = path.join(__dirname, '..', 'bullion-latest.json');
const TROY_OZ_TO_10G = 3.11034768;
const TROY_OZ_PER_KG = 32.1507466;

function parseNum(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function extractById(html, id) {
  const re = new RegExp(`id="${id}"[^>]*>([^<]*)<`, 'i');
  const m = html.match(re);
  return m ? parseNum(m[1]) : null;
}

async function fetchJson(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'india-bullion-feed/1.0 (+https://github.com/Harshitbnsl/india-bullion-feed)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchIbja() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch('https://ibjarates.com/', {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; india-bullion-feed/1.0)' },
    });
    if (!res.ok) throw new Error(`IBJA HTTP ${res.status}`);
    const html = await res.text();

    const gold999Am = extractById(html, 'lblGold999_AM');
    const gold999Pm = extractById(html, 'lblGold999_PM');
    const gold916Am = extractById(html, 'lblGold916_AM');
    const gold916Pm = extractById(html, 'lblGold916_PM');
    const silver999Am = extractById(html, 'lblSilver999_AM');
    const silver999Pm = extractById(html, 'lblSilver999_PM');

    const gold999 = gold999Pm || gold999Am;
    const gold916 = gold916Pm || gold916Am;
    const silver999 = silver999Pm || silver999Am;

    if (!gold999 || gold999 < 40000 || gold999 > 500000) {
      throw new Error(`Unexpected IBJA gold999 value: ${gold999}`);
    }
    if (!silver999 || silver999 < 40000 || silver999 > 1000000) {
      throw new Error(`Unexpected IBJA silver999 value: ${silver999}`);
    }

    return {
      gold999,
      gold999Am,
      gold999Pm,
      gold916: gold916 || Math.round(gold999 * 0.916),
      gold916Am,
      gold916Pm,
      silver999,
      silver999Am,
      silver999Pm,
      session: gold999Pm ? 'PM' : 'AM',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUsdInr() {
  try {
    const j = await fetchJson('https://open.er-api.com/v6/latest/USD');
    const rate = Number(j && j.rates && j.rates.INR);
    if (rate > 60 && rate < 150) return Number(rate.toFixed(4));
  } catch (e) {
    console.warn('FX fetch fallback triggered:', e.message);
  }
  return null;
}

async function fetchSpotPrices() {
  let spotXauUsd = null;
  let spotXagUsd = null;

  try {
    const j = await fetchJson('https://data-api.binance.vision/api/v3/ticker/price?symbol=PAXGUSDT');
    const p = Number(j && j.price);
    if (p > 1000 && p < 20000) spotXauUsd = Number(p.toFixed(2));
  } catch (e) {
    console.warn('PAXG spot fetch failed:', e.message);
  }

  try {
    const j = await fetchJson('https://fapi.binance.com/fapi/v1/ticker/price?symbol=XAGUSDT');
    const p = Number(j && j.price);
    if (p > 10 && p < 500) spotXagUsd = Number(p.toFixed(4));
  } catch (e) {
    console.warn('XAG spot fetch failed:', e.message);
  }

  return { spotXauUsd, spotXagUsd };
}

function round4(n) {
  return Number.isFinite(n) ? Number(n.toFixed(4)) : null;
}

async function main() {
  let prev = {};
  if (fs.existsSync(OUT_FILE)) {
    try {
      prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    } catch {
      prev = {};
    }
  }

  const [ibja, usdInrRaw, spots] = await Promise.all([
    fetchIbja(),
    fetchUsdInr(),
    fetchSpotPrices(),
  ]);

  const usdInr = usdInrRaw || prev.usdInr || null;
  const spotXauUsd = spots.spotXauUsd || prev.spotXauUsd || null;
  const spotXagUsd = spots.spotXagUsd || prev.spotXagUsd || null;

  let goldBasis = null;
  if (ibja.gold999 && spotXauUsd && usdInr) {
    const rawSpotInr10g = (spotXauUsd * usdInr) / TROY_OZ_TO_10G;
    const ratio = ibja.gold999 / rawSpotInr10g;
    if (ratio >= 0.90 && ratio <= 1.35) goldBasis = round4(ratio);
  }

  let silverBasis = null;
  if (ibja.silver999 && spotXagUsd && usdInr) {
    const rawSpotInr1kg = spotXagUsd * usdInr * TROY_OZ_PER_KG;
    const ratio = ibja.silver999 / rawSpotInr1kg;
    if (ratio >= 0.90 && ratio <= 1.35) silverBasis = round4(ratio);
  }

  const now = new Date();
  const istDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  const output = {
    date: istDate,
    source: 'IBJA (ex-GST)',
    unit: { gold: 'INR per 10g', silver: 'INR per 1kg' },
    session: ibja.session,
    gold999: Math.round(ibja.gold999),
    gold916: Math.round(ibja.gold916),
    silver999: Math.round(ibja.silver999),
    gold999Am: ibja.gold999Am ? Math.round(ibja.gold999Am) : null,
    gold999Pm: ibja.gold999Pm ? Math.round(ibja.gold999Pm) : null,
    silver999Am: ibja.silver999Am ? Math.round(ibja.silver999Am) : null,
    silver999Pm: ibja.silver999Pm ? Math.round(ibja.silver999Pm) : null,
    usdInr,
    spotXauUsd,
    spotXagUsd,
    goldBasis: goldBasis ?? prev.goldBasis ?? 1.06,
    silverBasis: silverBasis ?? prev.silverBasis ?? 1.06,
    updatedAt: now.toISOString(),
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log('Updated bullion-latest.json:', JSON.stringify(output));
}

main().catch((err) => {
  console.error('build-bullion-rates failed:', err);
  process.exit(1);
});
