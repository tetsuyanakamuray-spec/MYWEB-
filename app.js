'use strict';

const input = document.getElementById('location-input');
const searchBtn = document.getElementById('search-btn');
const errorMsg = document.getElementById('error-msg');
const resultsSection = document.getElementById('results-section');
const loading = document.getElementById('loading');
const resultsTitle = document.getElementById('results-title');
const parksUl = document.getElementById('parks-ul');

let map = null;
let markers = [];

searchBtn.addEventListener('click', handleSearch);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSearch();
});

async function handleSearch() {
  const query = input.value.trim();
  if (!query) {
    showError('地域名を入力してください。');
    return;
  }

  setLoading(true);
  hideError();
  resultsSection.classList.add('hidden');

  try {
    const location = await geocode(query);
    const parks = await fetchParks(location.lat, location.lon);
    renderResults(query, location, parks);
  } catch (err) {
    showError(err.message);
  } finally {
    setLoading(false);
  }
}

async function geocode(query) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&accept-language=ja`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'ja' } });
  if (!res.ok) throw new Error('地名の検索に失敗しました。');
  const data = await res.json();
  if (!data.length) throw new Error(`「${query}」が見つかりませんでした。別の地域名をお試しください。`);
  return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon), name: data[0].display_name };
}

async function fetchParks(lat, lon) {
  const radius = 3000; // 3km
  const query = `
    [out:json][timeout:25];
    (
      node["leisure"="park"](around:${radius},${lat},${lon});
      way["leisure"="park"](around:${radius},${lat},${lon});
      relation["leisure"="park"](around:${radius},${lat},${lon});
      node["leisure"="garden"](around:${radius},${lat},${lon});
      way["leisure"="garden"](around:${radius},${lat},${lon});
    );
    out center 50;
  `;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: `data=${encodeURIComponent(query)}`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (!res.ok) throw new Error('公園データの取得に失敗しました。しばらくしてから再度お試しください。');
  const data = await res.json();
  return data.elements.map((el) => ({
    id: el.id,
    name: el.tags?.name || el.tags?.['name:ja'] || '名称不明の公園',
    lat: el.lat ?? el.center?.lat,
    lon: el.lon ?? el.center?.lon,
    type: el.tags?.leisure === 'garden' ? '庭園' : '公園',
    access: el.tags?.access || null,
    opening_hours: el.tags?.opening_hours || null,
    website: el.tags?.website || el.tags?.url || null,
  })).filter((p) => p.lat && p.lon);
}

function renderResults(query, location, parks) {
  clearMarkers();
  parksUl.innerHTML = '';

  resultsSection.classList.remove('hidden');

  if (!map) {
    map = L.map('map').setView([location.lat, location.lon], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
  } else {
    map.setView([location.lat, location.lon], 14);
  }

  // Center marker
  const centerIcon = L.divIcon({ className: '', html: '<div style="font-size:24px">📍</div>', iconAnchor: [12, 24] });
  L.marker([location.lat, location.lon], { icon: centerIcon })
    .addTo(map)
    .bindPopup(`<b>検索地点</b><br>${location.name}`)
    .openPopup();

  if (parks.length === 0) {
    resultsTitle.textContent = `「${query}」付近に公園が見つかりませんでした`;
    parksUl.innerHTML = '<p class="no-parks">半径3km以内に登録された公園データがありません。</p>';
    return;
  }

  resultsTitle.textContent = `「${query}」付近の公園（${parks.length}件）`;

  const parkIcon = L.divIcon({ className: '', html: '<div style="font-size:22px">🌳</div>', iconAnchor: [11, 22] });

  parks.forEach((park, idx) => {
    const marker = L.marker([park.lat, park.lon], { icon: parkIcon }).addTo(map);
    marker.bindPopup(`<b>${park.name}</b><br>${park.type}`);
    markers.push(marker);

    const li = document.createElement('li');
    li.className = 'park-item';
    li.dataset.idx = idx;

    const details = [];
    if (park.type !== '公園') details.push(park.type);
    if (park.opening_hours) details.push(`営業時間: ${park.opening_hours}`);
    if (park.website) details.push(`<a href="${park.website}" target="_blank" rel="noopener">公式サイト</a>`);

    li.innerHTML = `
      <div class="park-icon">🌳</div>
      <div class="park-info">
        <div class="park-name">${escapeHtml(park.name)}</div>
        ${details.length ? `<div class="park-details">${details.map(escapeHtmlMaybeLink).join(' ／ ')}</div>` : ''}
      </div>
    `;

    li.addEventListener('click', () => {
      document.querySelectorAll('.park-item').forEach((el) => el.classList.remove('active'));
      li.classList.add('active');
      map.setView([park.lat, park.lon], 16);
      marker.openPopup();
    });

    parksUl.appendChild(li);
  });
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtmlMaybeLink(str) {
  // Allow pre-built anchor tags through
  if (str.startsWith('<a ')) return str;
  return escapeHtml(str);
}

function clearMarkers() {
  markers.forEach((m) => m.remove());
  markers = [];
}

function setLoading(on) {
  loading.classList.toggle('hidden', !on);
  searchBtn.disabled = on;
}

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.classList.remove('hidden');
}

function hideError() {
  errorMsg.classList.add('hidden');
}
