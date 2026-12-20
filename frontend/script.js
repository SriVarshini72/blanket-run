/* ==========================================================================
  Blanket Run — Winter Hacks 2026
  Main Application Logic & AWS Backend Integration Layer (Vanilla JS)
  --------------------------------------------------------------------------
  ARCHITECTURE NOTE FOR BACKEND TEAMMATE:
  - All API URLs live in one place: API_CONFIG below.
  - API_CONFIG points to the deployed API Gateway HTTP API.
  - Donation records are read and written through AWS Lambda + DynamoDB.
  - Shelter request examples remain local because no shelter API exists.
  - Real double-claim protection MUST be enforced server-side in DynamoDB
    using a ConditionExpression (e.g., attribute_not_exists(claimedBy) AND
    #status = :available).
   ========================================================================== */

'use strict';

/* --------------------------------------------------------------------------
  1. Centralized AWS API Configuration
   -------------------------------------------------------------------------- */
const API_CONFIG = {
  // Existing API Gateway HTTP API in ap-south-1 (Mumbai)
  BASE_URL: 'https://mn731f7hn3.execute-api.ap-south-1.amazonaws.com',
  USE_MOCK_DATA: false,
  ENDPOINTS: {
    donations: '/donations',                 // GET (list), POST (create)
    claimDonation: '/donations/claim',        // POST { donationId, volunteerName }
    updateStatus: '/donations/status',       // PATCH { donationId, status, volunteerName }
  },
};

const STORAGE_KEYS = {
  donations: 'blanketRun_donations_v1',
  shelters: 'blanketRun_shelters_v1',
  activities: 'blanketRun_activities_v1',
  volunteerName: 'blanketRun_volunteerName_v1',
};

const ITEM_CATEGORIES = [
  'Blankets',
  'Jackets',
  'Sweaters',
  'Thermal Wear',
  'Gloves & Scarves',
  'Winter Boots',
  'Other Essentials',
];

const LOCATIONS = [
  'Downtown Core',
  'Northside District',
  'Eastgate',
  'West End',
  'Riverside',
];

/* --------------------------------------------------------------------------
   2. Realistic Initial Demo Data (used when localStorage is empty)
   -------------------------------------------------------------------------- */
function daysAgoISO(daysAgo, hourOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(d.getHours() - hourOffset);
  return d.toISOString();
}

const DEFAULT_SHELTER_REQUESTS = [
  {
    id: 'REQ-201',
    shelterName: 'Harbor Light Shelter',
    location: 'Downtown Core',
    category: 'Blankets',
    requiredItem: 'Thermal Fleece Blankets',
    requiredQty: 40,
    availableQty: 14,
    urgency: 'High',
    status: 'OPEN',
    contactNote: 'Nightly drop-off desk open until 10:00 PM at 142 Harbor St.',
    updatedAt: daysAgoISO(0, 2),
  },
  {
    id: 'REQ-202',
    shelterName: 'Northside Family Haven',
    location: 'Northside District',
    category: 'Jackets',
    requiredItem: 'Insulated Winter Jackets',
    requiredQty: 25,
    availableQty: 10,
    urgency: 'High',
    status: 'OPEN',
    contactNote: 'Priority sizes: Kids M–L and Adult M–XL.',
    updatedAt: daysAgoISO(0, 5),
  },
  {
    id: 'REQ-203',
    shelterName: 'St. Jude Warmth Center',
    location: 'Eastgate',
    category: 'Sweaters',
    requiredItem: 'Heavy Wool Sweaters',
    requiredQty: 30,
    availableQty: 20,
    urgency: 'Medium',
    status: 'PARTIAL',
    contactNote: 'Clean, gently worn or new pullovers welcome.',
    updatedAt: daysAgoISO(1, 3),
  },
  {
    id: 'REQ-204',
    shelterName: 'Riverside Youth Refuge',
    location: 'Riverside',
    category: 'Thermal Wear',
    requiredItem: 'Thermal Base Layer Sets',
    requiredQty: 35,
    availableQty: 8,
    urgency: 'High',
    status: 'OPEN',
    contactNote: 'Teen and young adult sizes urgently needed before the frost.',
    updatedAt: daysAgoISO(0, 7),
  },
  {
    id: 'REQ-205',
    shelterName: 'West End Community House',
    location: 'West End',
    category: 'Gloves & Scarves',
    requiredItem: 'Waterproof Gloves & Knit Beanies',
    requiredQty: 50,
    availableQty: 34,
    urgency: 'Medium',
    status: 'PARTIAL',
    contactNote: 'Morning volunteer intake between 8:00 AM and 12:00 PM.',
    updatedAt: daysAgoISO(1, 6),
  },
  {
    id: 'REQ-206',
    shelterName: 'Pine Ridge Senior Shelter',
    location: 'Northside District',
    category: 'Blankets',
    requiredItem: 'Heavy Quilted Blankets',
    requiredQty: 20,
    availableQty: 20,
    urgency: 'Low',
    status: 'FULFILLED',
    contactNote: 'Current target met! Extra units redirected to overflow storage.',
    updatedAt: daysAgoISO(2, 4),
  },
  {
    id: 'REQ-207',
    shelterName: 'Beacon Street Mission',
    location: 'Downtown Core',
    category: 'Winter Boots',
    requiredItem: 'Insulated Snow Boots',
    requiredQty: 18,
    availableQty: 5,
    urgency: 'Medium',
    status: 'OPEN',
    contactNote: 'Adult sizes 8–12 are in highest demand this week.',
    updatedAt: daysAgoISO(1, 1),
  },
  {
    id: 'REQ-208',
    shelterName: 'Oakwood Transitional Home',
    location: 'Eastgate',
    category: 'Jackets',
    requiredItem: 'Windproof Parka Coats',
    requiredQty: 16,
    availableQty: 12,
    urgency: 'Low',
    status: 'PARTIAL',
    contactNote: 'Side loading bay near Oakwood Park.',
    updatedAt: daysAgoISO(3, 2),
  },
];

const DEFAULT_DONATIONS = [
  {
    id: 'DON-1001',
    donorName: 'Aarav Mehta',
    category: 'Blankets',
    itemName: 'Thermal Fleece Blankets',
    quantity: 12,
    location: 'Downtown Core',
    contact: 'aarav.mehta@example.com',
    description: 'Brand-new vacuum-sealed fleece blankets, twin/full size.',
    destinationShelter: 'Harbor Light Shelter',
    status: 'AVAILABLE',
    claimedBy: null,
    claimedAt: null,
    createdAt: daysAgoISO(0, 3),
  },
  {
    id: 'DON-1002',
    donorName: 'Elena Rostova',
    category: 'Jackets',
    itemName: 'Down Puffer Jackets',
    quantity: 8,
    location: 'Northside District',
    contact: '+1-555-0142',
    description: 'Assorted adult M, L, and XL puffer coats, freshly laundered.',
    destinationShelter: 'Northside Family Haven',
    status: 'CLAIMED',
    claimedBy: 'Maya Chen',
    claimedAt: daysAgoISO(0, 2),
    createdAt: daysAgoISO(1, 4),
  },
  {
    id: 'DON-1003',
    donorName: 'Marcus Vance',
    category: 'Blankets',
    itemName: 'Heavy Quilted Blankets',
    quantity: 20,
    location: 'Northside District',
    contact: 'marcus.v@example.com',
    description: 'Bulk donation from neighborhood winter drive.',
    destinationShelter: 'Pine Ridge Senior Shelter',
    status: 'DELIVERED',
    claimedBy: 'Devon Brooks',
    claimedAt: daysAgoISO(3, 5),
    deliveredAt: daysAgoISO(2, 4),
    createdAt: daysAgoISO(4, 2),
  },
  {
    id: 'DON-1004',
    donorName: 'Priya Nair',
    category: 'Sweaters',
    itemName: 'Merino Wool Sweaters',
    quantity: 15,
    location: 'Eastgate',
    contact: 'priya.nair@example.com',
    description: 'Clean, thick knit sweaters in mixed sizes.',
    destinationShelter: 'St. Jude Warmth Center',
    status: 'AVAILABLE',
    claimedBy: null,
    claimedAt: null,
    createdAt: daysAgoISO(0, 6),
  },
  {
    id: 'DON-1005',
    donorName: 'Greenfield Tech Club',
    category: 'Gloves & Scarves',
    itemName: 'Knit Beanies & Thermal Gloves',
    quantity: 34,
    location: 'West End',
    contact: 'drives@greenfieldclub.org',
    description: 'Student-led campus drive bundle. Packed in 2 labeled boxes.',
    destinationShelter: 'West End Community House',
    status: 'DELIVERED',
    claimedBy: 'Sofia Alvarez',
    claimedAt: daysAgoISO(2, 7),
    deliveredAt: daysAgoISO(1, 6),
    createdAt: daysAgoISO(3, 1),
  },
  {
    id: 'DON-1006',
    donorName: 'Hannah Kim',
    category: 'Thermal Wear',
    itemName: 'Thermal Base Layer Sets',
    quantity: 10,
    location: 'Riverside',
    contact: '+1-555-0198',
    description: 'Unopened unisex long-sleeve thermal tops and bottoms.',
    destinationShelter: 'Riverside Youth Refuge',
    status: 'AVAILABLE',
    claimedBy: null,
    claimedAt: null,
    createdAt: daysAgoISO(0, 8),
  },
  {
    id: 'DON-1007',
    donorName: 'Liam O’Connor',
    category: 'Jackets',
    itemName: 'Kids Waterproof Winter Coats',
    quantity: 6,
    location: 'Northside District',
    contact: 'liam.oc@example.com',
    description: 'Sizes 6–12, warm fleece-lined hoods.',
    destinationShelter: 'Northside Family Haven',
    status: 'DELIVERED',
    claimedBy: 'Maya Chen',
    claimedAt: daysAgoISO(2, 2),
    deliveredAt: daysAgoISO(1, 3),
    createdAt: daysAgoISO(3, 4),
  },
  {
    id: 'DON-1008',
    donorName: 'Nadia Patel',
    category: 'Winter Boots',
    itemName: 'Insulated Snow Boots',
    quantity: 5,
    location: 'Downtown Core',
    contact: '+1-555-0166',
    description: 'Men’s sizes 9–11, waterproof rubber soles.',
    destinationShelter: 'Beacon Street Mission',
    status: 'CLAIMED',
    claimedBy: 'Noah Sterling',
    claimedAt: daysAgoISO(0, 4),
    createdAt: daysAgoISO(1, 8),
  },
  {
    id: 'DON-1009',
    donorName: 'Maple Street Bakery',
    category: 'Blankets',
    itemName: 'Plush Sherpa Throws',
    quantity: 14,
    location: 'Downtown Core',
    contact: 'hello@maplebakers.example.com',
    description: 'Staff holiday collection. Ready for lobby pickup.',
    destinationShelter: 'Harbor Light Shelter',
    status: 'DELIVERED',
    claimedBy: 'Devon Brooks',
    claimedAt: daysAgoISO(1, 9),
    deliveredAt: daysAgoISO(0, 10),
    createdAt: daysAgoISO(2, 6),
  },
  {
    id: 'DON-1010',
    donorName: 'Carlos Rivera',
    category: 'Jackets',
    itemName: 'Windproof Parka Coats',
    quantity: 12,
    location: 'Eastgate',
    contact: 'c.rivera@example.com',
    description: 'Heavy-duty winter parkas in great condition.',
    destinationShelter: 'Oakwood Transitional Home',
    status: 'DELIVERED',
    claimedBy: 'Sofia Alvarez',
    claimedAt: daysAgoISO(4, 3),
    deliveredAt: daysAgoISO(3, 2),
    createdAt: daysAgoISO(5, 1),
  },
  {
    id: 'DON-1011',
    donorName: 'Grace Lin',
    category: 'Sweaters',
    itemName: 'Fleece Zip Pullovers',
    quantity: 9,
    location: 'West End',
    contact: '+1-555-0175',
    description: 'Warm mid-layer pullovers, packed neatly in reusable totes.',
    destinationShelter: null,
    status: 'AVAILABLE',
    claimedBy: null,
    claimedAt: null,
    createdAt: daysAgoISO(0, 1),
  },
  {
    id: 'DON-1012',
    donorName: 'Rohan Kulkarni',
    category: 'Blankets',
    itemName: 'Wool Camp Blankets',
    quantity: 8,
    location: 'Riverside',
    contact: 'rohan.k@example.com',
    description: 'Durable wool-blend blankets ideal for emergency shelter use.',
    destinationShelter: null,
    status: 'AVAILABLE',
    claimedBy: null,
    claimedAt: null,
    createdAt: daysAgoISO(0, 4),
  },
];

const DEFAULT_ACTIVITIES = [
  {
    id: 'ACT-1',
    type: 'donated',
    message: '<strong>Grace Lin</strong> listed <strong>9× Fleece Zip Pullovers</strong> in West End.',
    timestamp: daysAgoISO(0, 1),
  },
  {
    id: 'ACT-2',
    type: 'claimed',
    message: '<strong>Maya Chen</strong> claimed <strong>DON-1002</strong> (8× Down Puffer Jackets).',
    timestamp: daysAgoISO(0, 2),
  },
  {
    id: 'ACT-3',
    type: 'donated',
    message: '<strong>Aarav Mehta</strong> listed <strong>12× Thermal Fleece Blankets</strong> in Downtown Core.',
    timestamp: daysAgoISO(0, 3),
  },
  {
    id: 'ACT-4',
    type: 'claimed',
    message: '<strong>Noah Sterling</strong> claimed <strong>DON-1008</strong> (5× Insulated Snow Boots).',
    timestamp: daysAgoISO(0, 4),
  },
  {
    id: 'ACT-5',
    type: 'delivered',
    message: '<strong>Devon Brooks</strong> delivered <strong>14× Plush Sherpa Throws</strong> to Harbor Light Shelter.',
    timestamp: daysAgoISO(0, 10),
  },
  {
    id: 'ACT-6',
    type: 'delivered',
    message: '<strong>Sofia Alvarez</strong> delivered <strong>34× Knit Beanies & Thermal Gloves</strong> to West End Community House.',
    timestamp: daysAgoISO(1, 6),
  },
];

/* --------------------------------------------------------------------------
   3. localStorage State Helpers
   -------------------------------------------------------------------------- */
function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(fallback));
      return JSON.parse(JSON.stringify(fallback));
    }
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[BlanketRun] Could not read ${key} from localStorage:`, err);
    return JSON.parse(JSON.stringify(fallback));
  }
}

function writeStorage(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn(`[BlanketRun] Could not write ${key} to localStorage:`, err);
  }
}

function getDonationsLocal() {
  return readStorage(STORAGE_KEYS.donations, DEFAULT_DONATIONS);
}

function getSheltersLocal() {
  return readStorage(STORAGE_KEYS.shelters, DEFAULT_SHELTER_REQUESTS);
}

function getActivitiesLocal() {
  return readStorage(STORAGE_KEYS.activities, DEFAULT_ACTIVITIES);
}

function recordActivity(type, htmlMessage) {
  const activities = getActivitiesLocal();
  activities.unshift({
    id: `ACT-${Date.now()}`,
    type,
    message: htmlMessage,
    timestamp: new Date().toISOString(),
  });
  writeStorage(STORAGE_KEYS.activities, activities.slice(0, 25));
}

function resetDemoData() {
  writeStorage(STORAGE_KEYS.donations, DEFAULT_DONATIONS);
  writeStorage(STORAGE_KEYS.shelters, DEFAULT_SHELTER_REQUESTS);
  writeStorage(STORAGE_KEYS.activities, DEFAULT_ACTIVITIES);
}

function getSavedVolunteerName() {
  try {
    return localStorage.getItem(STORAGE_KEYS.volunteerName) || '';
  } catch {
    return '';
  }
}

function saveVolunteerName(name) {
  try {
    localStorage.setItem(STORAGE_KEYS.volunteerName, name.trim());
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

function generateDonationId(existing) {
  let maxNum = 1012;
  existing.forEach((d) => {
    const match = String(d.id || '').match(/(\d+)$/);
    if (match) maxNum = Math.max(maxNum, parseInt(match[1], 10));
  });
  return `DON-${maxNum + 1}`;
}

/* --------------------------------------------------------------------------
   4. AWS API Service Functions
      Donation records use the deployed API when live mode is enabled.
   -------------------------------------------------------------------------- */
function isLiveApiEnabled() {
  return !API_CONFIG.USE_MOCK_DATA && Boolean(API_CONFIG.BASE_URL.trim());
}

function buildApiUrl(endpointPath, params = {}) {
  let path = endpointPath;
  Object.entries(params).forEach(([k, v]) => {
    path = path.replace(`{${k}}`, encodeURIComponent(v));
  });
  return `${API_CONFIG.BASE_URL.replace(/\/+$/, '')}${path}`;
}

/**
 * Fetch all donations.
 * Expected GET response: Array<Donation> or { donations: Array<Donation> }
 */
function normalizeDonation(record = {}) {
  return {
    ...record,
    id: String(record.donationId || record.id || ''),
    donationId: String(record.donationId || record.id || ''),
    donorName: record.donorName || 'Donor',
    category: record.category || 'Other Essentials',
    itemName: record.itemName || 'Winter essentials',
    quantity: Number(record.quantity || 0),
    location: record.location || 'Location not provided',
    contact: record.contact || 'Not provided',
    description: record.description || '',
    destinationShelter: record.destinationShelter || '',
    status: String(record.status || 'AVAILABLE').toUpperCase(),
    claimedBy: record.claimedBy || '',
    createdAt: record.createdAt || '',
  };
}

async function readApiJson(response) {
  const raw = await response.text();
  let data = {};
  if (raw) {
    try { data = JSON.parse(raw); }
    catch { data = { message: raw }; }
  }
  if (!response.ok) {
    const error = new Error(data.message || `Request failed (HTTP ${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

/** Fetch live donation records. Never silently substitute stale mock data. */
async function fetchDonations() {
  if (!isLiveApiEnabled()) return getDonationsLocal().map(normalizeDonation);
  try {
    const data = await readApiJson(await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.donations)));
    const records = Array.isArray(data) ? data : (data.donations || []);
    return records.map(normalizeDonation);
  } catch (err) {
    console.error('[API] fetchDonations failed:', err);
    showToast('Could not load live donations from AWS. Check your connection and refresh.', 'error', 'AWS Connection Error');
    return [];
  }
}

/**
 * Submit a new donation.
 * Expected POST body: { donorName, category, itemName, quantity, location, contact, description, destinationShelter }
 */
async function addDonation(donationPayload) {
  if (isLiveApiEnabled()) {
    const data = await readApiJson(await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.donations), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(donationPayload),
    }));
    return normalizeDonation({ ...donationPayload, ...data, donationId: data.donationId });
  }

  // Demo Mode: save locally in localStorage
  const donations = getDonationsLocal();
  const newRecord = {
    id: generateDonationId(donations),
    donorName: donationPayload.donorName.trim(),
    category: donationPayload.category,
    itemName: donationPayload.itemName.trim(),
    quantity: Number(donationPayload.quantity),
    location: donationPayload.location.trim(),
    contact: donationPayload.contact.trim(),
    description: (donationPayload.description || '').trim(),
    destinationShelter: donationPayload.destinationShelter || null,
    status: 'AVAILABLE',
    claimedBy: null,
    claimedAt: null,
    createdAt: new Date().toISOString(),
  };

  donations.unshift(newRecord);
  writeStorage(STORAGE_KEYS.donations, donations);

  recordActivity(
    'donated',
    `<strong>${escapeHtml(newRecord.donorName)}</strong> listed <strong>${newRecord.quantity}× ${escapeHtml(newRecord.itemName)}</strong> in ${escapeHtml(newRecord.location)}.`
  );

  return newRecord;
}

/**
 * Fetch all shelter requests.
 * Expected GET response: Array<ShelterRequest> or { requests: Array<ShelterRequest> }
 */
async function fetchShelterRequests() {
  // Shelter requests are currently frontend demo data; no AWS route exists.
  return getSheltersLocal();
}

/**
 * Claim an available donation for pickup. The AWS Lambda backend enforces
 * single-claim behavior with a DynamoDB conditional write and HTTP 409.
 */
async function claimDonation(donationId, volunteerName, destinationShelter = null) {
  if (isLiveApiEnabled()) {
    try {
      const data = await readApiJson(await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.claimDonation), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ donationId, volunteerName }),
      }));
      return { ok: true, donation: normalizeDonation({ ...data, donationId, claimedBy: data.claimedBy || volunteerName }) };
    } catch (err) {
      if (err.status === 409) {
        return { ok: false, reason: 'ALREADY_CLAIMED', message: 'This donation has already been claimed by another volunteer.' };
      }
      throw err;
    }
  }

  // Demo Mode: simulate claim check against localStorage
  const donations = getDonationsLocal();
  const target = donations.find((d) => d.id === donationId);
  if (!target) {
    return { ok: false, reason: 'NOT_FOUND', message: 'Donation record not found.' };
  }
  if (target.status !== 'AVAILABLE') {
    const holder = target.claimedBy ? ` by ${target.claimedBy}` : '';
    return {
      ok: false,
      reason: 'ALREADY_CLAIMED',
      message: `${target.id} has already been ${target.status.toLowerCase()}${holder}.`,
    };
  }

  target.status = 'CLAIMED';
  target.claimedBy = volunteerName.trim();
  target.claimedAt = new Date().toISOString();
  if (destinationShelter) {
    target.destinationShelter = destinationShelter;
  }

  writeStorage(STORAGE_KEYS.donations, donations);

  recordActivity(
    'claimed',
    `<strong>${escapeHtml(target.claimedBy)}</strong> claimed <strong>${escapeHtml(target.id)}</strong> (${target.quantity}× ${escapeHtml(target.itemName)}).`
  );

  return { ok: true, donation: target };
}

/**
 * Update a donation's delivery status (e.g., CLAIMED -> DELIVERED).
 * Also updates the matched shelter's available quantity in demo mode.
 */
async function updateDeliveryStatus(donationId, newStatus, volunteerName) {
  if (isLiveApiEnabled()) {
    const data = await readApiJson(await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.updateStatus), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ donationId, status: newStatus, volunteerName }),
    }));
    return { ok: true, donation: normalizeDonation({ ...data, donationId, status: newStatus, claimedBy: volunteerName }) };
  }

  const donations = getDonationsLocal();
  const target = donations.find((d) => d.id === donationId);
  if (!target) {
    return { ok: false, message: 'Donation not found.' };
  }

  target.status = newStatus;
  if (newStatus === 'DELIVERED') {
    target.deliveredAt = new Date().toISOString();

    // Update shelter fulfillment numbers locally when matched
    if (target.destinationShelter) {
      const shelters = getSheltersLocal();
      const matched = shelters.find(
        (s) =>
          s.shelterName.toLowerCase() === target.destinationShelter.toLowerCase() &&
          s.category === target.category
      );
      if (matched) {
        matched.availableQty = Math.min(matched.requiredQty, matched.availableQty + target.quantity);
        matched.status = matched.availableQty >= matched.requiredQty ? 'FULFILLED' : 'PARTIAL';
        matched.updatedAt = new Date().toISOString();
        writeStorage(STORAGE_KEYS.shelters, shelters);
      }
    }

    const who = target.claimedBy || 'A volunteer';
    const dest = target.destinationShelter ? ` to ${escapeHtml(target.destinationShelter)}` : '';
    recordActivity(
      'delivered',
      `<strong>${escapeHtml(who)}</strong> delivered <strong>${target.quantity}× ${escapeHtml(target.itemName)}</strong>${dest}.`
    );
  }

  writeStorage(STORAGE_KEYS.donations, donations);
  return { ok: true, donation: target };
}

/* --------------------------------------------------------------------------
   5. Analytics & Computed Metrics
   -------------------------------------------------------------------------- */
function computeMetrics(donations, shelters) {
  const totalDonations = donations.length;
  const availableCount = donations.filter((d) => d.status === 'AVAILABLE').length;
  const claimedCount = donations.filter((d) => d.status === 'CLAIMED' || d.status === 'PICKED_UP').length;
  const deliveredCount = donations.filter((d) => d.status === 'DELIVERED').length;

  const totalUnits = donations.reduce((sum, d) => sum + Number(d.quantity || 0), 0);
  const deliveredUnits = donations
    .filter((d) => d.status === 'DELIVERED')
    .reduce((sum, d) => sum + Number(d.quantity || 0), 0);

  const totalBlankets = donations
    .filter((d) => d.category === 'Blankets')
    .reduce((sum, d) => sum + Number(d.quantity || 0), 0);

  const totalJackets = donations
    .filter((d) => d.category === 'Jackets')
    .reduce((sum, d) => sum + Number(d.quantity || 0), 0);

  const shelterSet = new Set();
  donations.forEach((d) => {
    if (d.destinationShelter && (d.status === 'DELIVERED' || d.status === 'CLAIMED')) {
      shelterSet.add(d.destinationShelter);
    }
  });
  shelters.forEach((s) => {
    if (s.availableQty > 0) shelterSet.add(s.shelterName);
  });

  const volunteerSet = new Set();
  donations.forEach((d) => {
    if (d.claimedBy) volunteerSet.add(d.claimedBy.trim());
  });

  return {
    totalDonations,
    availableCount,
    claimedCount,
    deliveredCount,
    totalUnits,
    deliveredUnits,
    totalBlankets,
    totalJackets,
    sheltersHelped: shelterSet.size,
    activeVolunteers: volunteerSet.size,
  };
}

/* --------------------------------------------------------------------------
   6. Shared UI Utilities
   -------------------------------------------------------------------------- */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(iso) {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatRelativeTime(iso) {
  if (!iso) return 'Just now';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

function getCategoryIcon(category) {
  const map = {
    Blankets: 'layers',
    Jackets: 'shield',
    Sweaters: 'shirt',
    'Thermal Wear': 'flame',
    'Gloves & Scarves': 'snowflake',
    'Winter Boots': 'footprints',
    'Other Essentials': 'package',
  };
  return map[category] || 'package';
}

function getStatusBadge(status) {
  const upper = String(status || 'AVAILABLE').toUpperCase();
  const cls =
    upper === 'DELIVERED'
      ? 'badge-delivered'
      : (upper === 'CLAIMED' || upper === 'PICKED_UP')
      ? 'badge-claimed'
      : 'badge-available';
  return `<span class="badge ${cls}"><span class="badge-dot"></span>${escapeHtml(upper)}</span>`;
}

function getUrgencyBadge(urgency) {
  const lower = String(urgency || 'Low').toLowerCase();
  const icon = lower === 'high' ? 'alert-triangle' : lower === 'medium' ? 'clock' : 'info';
  return `<span class="badge badge-${lower}"><i data-lucide="${icon}" style="width:12px;height:12px;"></i>${escapeHtml(urgency)} Urgency</span>`;
}

function getRequestStatusBadge(status) {
  const lower = String(status || 'OPEN').toLowerCase();
  return `<span class="badge badge-${lower}">${escapeHtml(status)}</span>`;
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function getInitials(name) {
  const parts = String(name || 'V').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function animateCounter(el, targetValue, duration = 650) {
  if (!el) return;
  const end = Number(targetValue) || 0;
  const startTime = performance.now();
  function frame(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(eased * end).toLocaleString();
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* Toast Notifications */
function ensureToastContainer() {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  return container;
}

function showToast(message, type = 'info', title = '') {
  const container = ensureToastContainer();
  const iconMap = {
    success: 'check-circle-2',
    error: 'x-circle',
    warning: 'alert-triangle',
    info: 'info',
  };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <i data-lucide="${iconMap[type] || 'info'}"></i>
    <div class="toast-content">
      ${title ? `<strong>${escapeHtml(title)}</strong>` : ''}
      <span>${escapeHtml(message)}</span>
    </div>
    <button type="button" class="toast-close" aria-label="Dismiss notification">
      <i data-lucide="x" style="width:16px;height:16px;"></i>
    </button>
  `;
  toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
  container.appendChild(toast);
  refreshIcons();

  setTimeout(() => {
    if (toast.isConnected) {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(20px)';
      toast.style.transition = 'all 0.22s ease';
      setTimeout(() => toast.remove(), 240);
    }
  }, 4400);
}

/* Modal Helpers */
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.remove('open');
  document.body.style.overflow = '';
}

function initGlobalShell() {
  // Sticky nav shadow on scroll
  const navbar = document.querySelector('.navbar');
  if (navbar) {
    const onScroll = () => navbar.classList.toggle('scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // Mobile drawer toggle
    const toggle = navbar.querySelector('.nav-toggle');
    if (toggle) {
      toggle.addEventListener('click', () => {
        const isOpen = navbar.classList.toggle('menu-open');
        toggle.setAttribute('aria-expanded', String(isOpen));
      });
    }
    // Close mobile menu when clicking a link
    navbar.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        navbar.classList.remove('menu-open');
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Close modals on overlay click or Escape key
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal(overlay.id);
    });
    overlay.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(overlay.id));
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.open').forEach((m) => closeModal(m.id));
    }
  });

  // Footer reset button if present
  document.querySelectorAll('[data-reset-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('Reset all demo donations, shelter requests, and activities to initial sample data?')) {
        resetDemoData();
        showToast('Demo data restored to initial sample records.', 'info', 'Data Reset');
        setTimeout(() => window.location.reload(), 450);
      }
    });
  });

  // Gentle scroll reveal
  const reveals = document.querySelectorAll('.reveal');
  if (reveals.length && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    reveals.forEach((el) => observer.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in-view'));
  }

  refreshIcons();
}

/* --------------------------------------------------------------------------
   7. Reusable Card Renderers
   -------------------------------------------------------------------------- */
function renderShelterCardHTML(req, donateUrl = 'donate.html', volunteerUrl = 'volunteer.html') {
  const pct = req.requiredQty > 0 ? Math.min(100, Math.round((req.availableQty / req.requiredQty) * 100)) : 0;
  const remaining = Math.max(0, req.requiredQty - req.availableQty);
  const urgencyClass = String(req.urgency).toLowerCase();
  const barClass = req.status === 'FULFILLED' ? 'fulfilled' : urgencyClass === 'high' ? 'high' : urgencyClass === 'medium' ? 'medium' : '';

  const donateLink = `${donateUrl}?category=${encodeURIComponent(req.category)}&item=${encodeURIComponent(req.requiredItem)}&shelter=${encodeURIComponent(req.shelterName)}&location=${encodeURIComponent(req.location)}`;

  return `
    <article class="shelter-card urgency-${urgencyClass}">
      <div class="shelter-card-head">
        <div>
          <h3 class="shelter-name">${escapeHtml(req.shelterName)}</h3>
          <span class="shelter-location">
            <i data-lucide="map-pin"></i>${escapeHtml(req.location)}
          </span>
        </div>
        ${getUrgencyBadge(req.urgency)}
      </div>

      <div class="shelter-need-box">
        <div class="shelter-need-top">
          <span class="shelter-need-item">${escapeHtml(req.requiredItem)}</span>
          ${getRequestStatusBadge(req.status)}
        </div>
        <div class="progress-track" aria-label="${pct}% fulfilled">
          <div class="progress-fill ${barClass}" style="width: ${pct}%;"></div>
        </div>
        <div class="shelter-numbers">
          <span>Available: <strong>${req.availableQty}</strong> / ${req.requiredQty}</span>
          <strong>${remaining > 0 ? `${remaining} still needed` : 'Target met'}</strong>
        </div>
      </div>

      <p class="shelter-note">${escapeHtml(req.contactNote || '')}</p>

      <div class="shelter-actions">
        <a href="${donateLink}" class="btn btn-primary btn-sm">
          <i data-lucide="heart-handshake"></i>Donate Item
        </a>
        <a href="${volunteerUrl}" class="btn btn-secondary btn-sm">
          <i data-lucide="truck"></i>Deliver
        </a>
      </div>
    </article>
  `;
}

/* --------------------------------------------------------------------------
   8. Page Initializers
   -------------------------------------------------------------------------- */

/* --- A. Home Page --- */
async function initHomePage() {
  const [donations, shelters] = await Promise.all([fetchDonations(), fetchShelterRequests()]);
  const metrics = computeMetrics(donations, shelters);

  // Floating hero cards + strip stats
  animateCounter(document.getElementById('hero-stat-items'), metrics.totalUnits);
  animateCounter(document.getElementById('hero-stat-shelters'), metrics.sheltersHelped);
  animateCounter(document.getElementById('strip-total-donations'), metrics.totalUnits);
  animateCounter(document.getElementById('strip-available'), metrics.availableCount);
  animateCounter(document.getElementById('strip-shelters'), metrics.sheltersHelped);
  animateCounter(document.getElementById('strip-volunteers'), metrics.activeVolunteers);

  // Preview top 3 urgent open shelter requests
  const urgentContainer = document.getElementById('home-urgent-shelters');
  if (urgentContainer) {
    const rank = { High: 0, Medium: 1, Low: 2 };
    const topNeeds = [...shelters]
      .filter((s) => s.status !== 'FULFILLED')
      .sort((a, b) => (rank[a.urgency] ?? 3) - (rank[b.urgency] ?? 3))
      .slice(0, 3);

    urgentContainer.innerHTML = topNeeds
      .map((req) => renderShelterCardHTML(req, 'pages/donate.html', 'pages/volunteer.html'))
      .join('');
    refreshIcons();
  }
}

/* --- B. Donate Page --- */
async function initDonatePage() {
  const form = document.getElementById('donation-form');
  if (!form) return;

  const shelters = await fetchShelterRequests();
  const shelterSelect = document.getElementById('destinationShelter');
  const locationSelect = document.getElementById('location');
  const categorySelect = document.getElementById('category');
  const itemInput = document.getElementById('itemName');
  const successPanel = document.getElementById('donate-success-panel');

  // Populate optional matched shelter dropdown
  if (shelterSelect) {
    const openShelters = shelters.filter((s) => s.status !== 'FULFILLED');
    shelterSelect.innerHTML =
      `<option value="">No specific shelter (match later)</option>` +
      openShelters
        .map(
          (s) =>
            `<option value="${escapeHtml(s.shelterName)}">${escapeHtml(s.shelterName)} — ${escapeHtml(s.requiredItem)} (${escapeHtml(s.urgency)})</option>`
        )
        .join('');
  }

  // Prefill from query params if coming from Shelter Requests page
  const params = new URLSearchParams(window.location.search);
  if (params.get('category') && categorySelect) categorySelect.value = params.get('category');
  if (params.get('item') && itemInput) itemInput.value = params.get('item');
  if (params.get('location') && locationSelect) locationSelect.value = params.get('location');
  if (params.get('shelter') && shelterSelect) shelterSelect.value = params.get('shelter');

  // Sidebar urgent needs quick-fill buttons
  const sidebarNeeds = document.getElementById('sidebar-urgent-needs');
  if (sidebarNeeds) {
    const urgent = shelters.filter((s) => s.status !== 'FULFILLED').slice(0, 4);
    sidebarNeeds.innerHTML = urgent
      .map(
        (s) => `
        <button type="button" class="mini-need-item"
          data-cat="${escapeHtml(s.category)}"
          data-item="${escapeHtml(s.requiredItem)}"
          data-shelter="${escapeHtml(s.shelterName)}"
          data-loc="${escapeHtml(s.location)}">
          <div class="mini-need-item-top">
            <strong>${escapeHtml(s.requiredItem)}</strong>
            <span class="badge badge-${s.urgency.toLowerCase()}">${escapeHtml(s.urgency)}</span>
          </div>
          <small>${escapeHtml(s.shelterName)} • ${Math.max(0, s.requiredQty - s.availableQty)} needed</small>
        </button>`
      )
      .join('');

    sidebarNeeds.querySelectorAll('.mini-need-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        categorySelect.value = btn.dataset.cat;
        itemInput.value = btn.dataset.item;
        if (locationSelect) locationSelect.value = btn.dataset.loc;
        if (shelterSelect) shelterSelect.value = btn.dataset.shelter;
        itemInput.focus();
        showToast(`Prefilled request for ${btn.dataset.shelter}.`, 'info', 'Quick Match');
      });
    });
  }

  // Validation helpers
  function setFieldError(inputId, message) {
    const input = document.getElementById(inputId);
    const errEl = document.getElementById(`err-${inputId}`);
    if (input) input.classList.toggle('invalid', Boolean(message));
    if (errEl) {
      errEl.textContent = message || '';
      errEl.classList.toggle('visible', Boolean(message));
    }
  }

  function isValidContact(val) {
    const trimmed = val.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const phoneDigits = trimmed.replace(/[\s\-()+.]/g, '');
    const phoneRegex = /^\d{7,15}$/;
    return emailRegex.test(trimmed) || phoneRegex.test(phoneDigits);
  }

  function validateForm() {
    let valid = true;
    const fields = {
      donorName: document.getElementById('donorName').value.trim(),
      category: categorySelect.value,
      itemName: itemInput.value.trim(),
      quantity: document.getElementById('quantity').value,
      location: locationSelect.value.trim(),
      contact: document.getElementById('contact').value.trim(),
    };

    if (!fields.donorName || fields.donorName.length < 2) {
      setFieldError('donorName', 'Please enter your full name (at least 2 characters).');
      valid = false;
    } else setFieldError('donorName', '');

    if (!fields.category) {
      setFieldError('category', 'Please select an item category.');
      valid = false;
    } else setFieldError('category', '');

    if (!fields.itemName || fields.itemName.length < 2) {
      setFieldError('itemName', 'Please describe the winter item you are donating.');
      valid = false;
    } else setFieldError('itemName', '');

    const qtyNum = Number(fields.quantity);
    if (!fields.quantity || !Number.isInteger(qtyNum) || qtyNum <= 0) {
      setFieldError('quantity', 'Quantity must be a positive whole number (1 or more).');
      valid = false;
    } else if (qtyNum > 1000) {
      setFieldError('quantity', 'Please enter a quantity up to 1,000 per submission.');
      valid = false;
    } else setFieldError('quantity', '');

    if (!fields.location) {
      setFieldError('location', 'Please select a collection location.');
      valid = false;
    } else setFieldError('location', '');

    if (!fields.contact || !isValidContact(fields.contact)) {
      setFieldError('contact', 'Enter a valid email address or phone number (7–15 digits).');
      valid = false;
    } else setFieldError('contact', '');

    return valid;
  }

  // Clear field errors live as the user edits
  ['donorName', 'category', 'itemName', 'quantity', 'location', 'contact'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => setFieldError(id, ''));
    el.addEventListener('change', () => setFieldError(id, ''));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateForm()) {
      showToast('Please fix the highlighted fields before submitting.', 'error', 'Validation Error');
      const firstInvalid = form.querySelector('.invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const payload = {
        donorName: document.getElementById('donorName').value,
        category: categorySelect.value,
        itemName: itemInput.value,
        quantity: Number(document.getElementById('quantity').value),
        location: locationSelect.value,
        contact: document.getElementById('contact').value,
        destinationShelter: shelterSelect ? shelterSelect.value || null : null,
        description: document.getElementById('description').value,
      };

      const created = await addDonation(payload);
      const createdId = created.id || created.donationId;

      // Show confirmation panel
      if (successPanel) {
        document.getElementById('confirm-id').textContent = createdId;
        document.getElementById('confirm-item').textContent = `${payload.quantity}× ${payload.itemName}`;
        document.getElementById('confirm-location').textContent = payload.location;
        document.getElementById('confirm-shelter').textContent = payload.destinationShelter || 'To be matched';
        successPanel.classList.add('visible');
        successPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }

      form.reset();
      showToast(`Donation ${createdId} is now live for volunteers!`, 'success', 'Thank You for Donating');
      refreshIcons();
    } catch (err) {
      showToast('Could not submit donation right now. Please try again.', 'error', 'Submission Failed');
    } finally {
      submitBtn.disabled = false;
    }
  });
}

/* --- C. Shelter Requests Page --- */
async function initSheltersPage() {
  const grid = document.getElementById('shelters-grid');
  if (!grid) return;

  const shelters = await fetchShelterRequests();

  const searchInput = document.getElementById('shelter-search');
  const locationFilter = document.getElementById('shelter-location-filter');
  const categoryFilter = document.getElementById('shelter-category-filter');
  const urgencyFilter = document.getElementById('shelter-urgency-filter');
  const resetBtn = document.getElementById('shelter-reset-filters');
  const resultCount = document.getElementById('shelter-result-count');

  // Populate filter dropdowns dynamically
  const locations = [...new Set(shelters.map((s) => s.location))].sort();
  locations.forEach((loc) => {
    locationFilter.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`);
  });

  const categories = [...new Set(shelters.map((s) => s.category))].sort();
  categories.forEach((cat) => {
    categoryFilter.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`);
  });

  // Update mini KPI summary
  const highCount = shelters.filter((s) => s.urgency === 'High' && s.status !== 'FULFILLED').length;
  const openCount = shelters.filter((s) => s.status !== 'FULFILLED').length;
  const totalStillNeeded = shelters.reduce((sum, s) => sum + Math.max(0, s.requiredQty - s.availableQty), 0);

  animateCounter(document.getElementById('sh-stat-total'), shelters.length);
  animateCounter(document.getElementById('sh-stat-high'), highCount);
  animateCounter(document.getElementById('sh-stat-open'), openCount);
  animateCounter(document.getElementById('sh-stat-needed'), totalStillNeeded);

  function render() {
    const q = searchInput.value.trim().toLowerCase();
    const loc = locationFilter.value;
    const cat = categoryFilter.value;
    const urg = urgencyFilter.value;

    const filtered = shelters.filter((s) => {
      const matchesQ =
        !q ||
        s.shelterName.toLowerCase().includes(q) ||
        s.requiredItem.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q);
      const matchesLoc = !loc || s.location === loc;
      const matchesCat = !cat || s.category === cat;
      const matchesUrg = !urg || s.urgency === urg;
      return matchesQ && matchesLoc && matchesCat && matchesUrg;
    });

    // Sort High -> Medium -> Low, then open before fulfilled
    const rank = { High: 0, Medium: 1, Low: 2 };
    filtered.sort((a, b) => {
      const fA = a.status === 'FULFILLED' ? 1 : 0;
      const fB = b.status === 'FULFILLED' ? 1 : 0;
      if (fA !== fB) return fA - fB;
      return (rank[a.urgency] ?? 3) - (rank[b.urgency] ?? 3);
    });

    resultCount.innerHTML = `Showing <strong>${filtered.length}</strong> of <strong>${shelters.length}</strong> shelter requests`;

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="search-x" style="width:28px;height:28px;"></i></div>
          <h3>No matching shelter requests</h3>
          <p>Try clearing one of your filters or searching with a different item keyword.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="empty-reset-shelters">Clear Filters</button>
        </div>
      `;
      document.getElementById('empty-reset-shelters').addEventListener('click', clearFilters);
    } else {
      grid.innerHTML = filtered.map((s) => renderShelterCardHTML(s, 'donate.html', 'volunteer.html')).join('');
    }
    refreshIcons();
  }

  function clearFilters() {
    searchInput.value = '';
    locationFilter.value = '';
    categoryFilter.value = '';
    urgencyFilter.value = '';
    render();
  }

  [searchInput, locationFilter, categoryFilter, urgencyFilter].forEach((el) => {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });
  resetBtn.addEventListener('click', clearFilters);

  render();
}

/* --- D. Volunteer Page --- */
async function initVolunteerPage() {
  const grid = document.getElementById('volunteer-grid');
  if (!grid) return;

  let donations = await fetchDonations();
  const shelters = await fetchShelterRequests();

  const nameInput = document.getElementById('volunteer-name-input');
  const saveNameBtn = document.getElementById('save-volunteer-btn');
  const avatarEl = document.getElementById('volunteer-avatar');
  const searchInput = document.getElementById('vol-search');
  const locationFilter = document.getElementById('vol-location-filter');
  const tabButtons = document.querySelectorAll('[data-vol-tab]');
  let activeTab = 'AVAILABLE';
  let pendingClaimId = null;

  // Restore saved volunteer name
  const storedName = getSavedVolunteerName();
  if (storedName) {
    nameInput.value = storedName;
    avatarEl.textContent = getInitials(storedName);
  }

  function persistVolunteerName() {
    const val = nameInput.value.trim();
    if (!val) {
      showToast('Please enter your name so donations record who claimed them.', 'warning', 'Name Needed');
      nameInput.focus();
      return '';
    }
    saveVolunteerName(val);
    avatarEl.textContent = getInitials(val);
    showToast(`Signed in locally as ${val}.`, 'success', 'Volunteer Profile Saved');
    return val;
  }

  saveNameBtn.addEventListener('click', persistVolunteerName);
  nameInput.addEventListener('input', () => {
    const val = nameInput.value.trim();
    avatarEl.textContent = getInitials(val || 'V');
  });

  // Populate location dropdown
  const allLocations = [...new Set([...LOCATIONS, ...donations.map((d) => d.location)])].sort();
  allLocations.forEach((loc) => {
    locationFilter.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`);
  });

  function updateTabCounts() {
    const avail = donations.filter((d) => d.status === 'AVAILABLE').length;
    const claimed = donations.filter((d) => d.status === 'CLAIMED' || d.status === 'PICKED_UP').length;
    const delivered = donations.filter((d) => d.status === 'DELIVERED').length;
    document.getElementById('tab-count-avail').textContent = avail;
    document.getElementById('tab-count-claimed').textContent = claimed;
    document.getElementById('tab-count-delivered').textContent = delivered;
    document.getElementById('tab-count-all').textContent = donations.length;
  }

  function render() {
    updateTabCounts();
    const q = searchInput.value.trim().toLowerCase();
    const loc = locationFilter.value;

    const filtered = donations.filter((d) => {
      const matchesTab = activeTab === 'ALL' || (activeTab === 'CLAIMED' ? (d.status === 'CLAIMED' || d.status === 'PICKED_UP') : d.status === activeTab);
      const matchesLoc = !loc || d.location === loc;
      const matchesQ =
        !q ||
        d.id.toLowerCase().includes(q) ||
        d.itemName.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        (d.destinationShelter && d.destinationShelter.toLowerCase().includes(q));
      return matchesTab && matchesLoc && matchesQ;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="package-check" style="width:28px;height:28px;"></i></div>
          <h3>No donations in this view</h3>
          <p>Switch tabs or clear your search filter to see other pickups.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="vol-show-all">Show All Donations</button>
        </div>
      `;
      document.getElementById('vol-show-all').addEventListener('click', () => {
        activeTab = 'ALL';
        searchInput.value = '';
        locationFilter.value = '';
        tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.volTab === 'ALL'));
        render();
      });
      refreshIcons();
      return;
    }

    grid.innerHTML = filtered
      .map((d) => {
        const isAvailable = d.status === 'AVAILABLE';
        const isClaimed = d.status === 'CLAIMED';
        const isPickedUp = d.status === 'PICKED_UP';
        const isDelivered = d.status === 'DELIVERED';

        return `
          <article class="donation-card">
            <div class="donation-card-top">
              <span class="badge-id">${escapeHtml(d.id)}</span>
              ${getStatusBadge(d.status)}
            </div>

            <div class="donation-title-row">
              <div class="item-icon-box ${isAvailable ? 'orange' : ''}">
                <i data-lucide="${getCategoryIcon(d.category)}"></i>
              </div>
              <div>
                <h3 class="donation-title">${escapeHtml(d.itemName)}</h3>
                <span class="donation-category">${escapeHtml(d.category)}</span>
              </div>
              <span class="donation-qty-pill">×${d.quantity}</span>
            </div>

            <div class="meta-list">
              <div class="meta-row">
                <i data-lucide="map-pin"></i>
                <span>Pickup: <strong>${escapeHtml(d.location)}</strong></span>
              </div>
              <div class="meta-row">
                <i data-lucide="home"></i>
                <span>Shelter: <strong>${escapeHtml(d.destinationShelter || 'Unmatched — assign on claim')}</strong></span>
              </div>
              <div class="meta-row">
                <i data-lucide="user"></i>
                <span>Donor: ${escapeHtml(d.donorName)} (${escapeHtml(d.contact)})</span>
              </div>
              <div class="meta-row">
                <i data-lucide="calendar"></i>
                <span>Listed ${escapeHtml(formatDate(d.createdAt))}</span>
              </div>
            </div>

            ${
              d.claimedBy
                ? `<div class="volunteer-tag ${isDelivered ? 'delivered' : ''}">
                     <i data-lucide="${isDelivered ? 'check-check' : 'user-check'}"></i>
                     <span>${isDelivered ? 'Delivered' : isPickedUp ? 'Picked up' : 'Claimed'} by <strong>${escapeHtml(d.claimedBy)}</strong></span>
                   </div>`
                : ''
            }

            <div class="donation-card-footer">
              ${
                isAvailable
                  ? `<button type="button" class="btn btn-primary btn-full" data-claim-id="${escapeHtml(d.id)}">
                       <i data-lucide="hand"></i>Claim Donation
                     </button>`
                  : isClaimed
                  ? `<button type="button" class="btn btn-secondary btn-sm" disabled aria-disabled="true">
                       <i data-lucide="lock"></i>Already Claimed
                     </button>
                     <button type="button" class="btn btn-success btn-sm" data-status-id="${escapeHtml(d.id)}" data-next-status="PICKED_UP">
                       <i data-lucide="package-check"></i>Mark Picked Up
                     </button>`
                  : isPickedUp
                  ? `<button type="button" class="btn btn-secondary btn-sm" disabled aria-disabled="true">
                       <i data-lucide="truck"></i>Picked Up
                     </button>
                     <button type="button" class="btn btn-success btn-sm" data-status-id="${escapeHtml(d.id)}" data-next-status="DELIVERED">
                       <i data-lucide="check-circle-2"></i>Mark Delivered
                     </button>`
                  : `<button type="button" class="btn btn-secondary btn-full" disabled aria-disabled="true">
                       <i data-lucide="badge-check"></i>Completed Delivery
                     </button>`
              }
            </div>
          </article>
        `;
      })
      .join('');

    // Bind claim buttons
    grid.querySelectorAll('[data-claim-id]').forEach((btn) => {
      btn.addEventListener('click', () => openClaimModal(btn.dataset.claimId));
    });

    // Bind lifecycle status buttons
    grid.querySelectorAll('[data-status-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleStatusUpdate(btn.dataset.statusId, btn.dataset.nextStatus));
    });

    refreshIcons();
  }

  function openClaimModal(donationId) {
    const target = donations.find((d) => d.id === donationId);
    if (!target) return;

    if (target.status !== 'AVAILABLE') {
      showToast(
        `${target.id} is already ${target.status.toLowerCase()} by ${target.claimedBy || 'another volunteer'}.`,
        'warning',
        'Already Claimed'
      );
      return;
    }

    pendingClaimId = donationId;
    document.getElementById('modal-claim-summary').innerHTML = `
      <div><strong>${escapeHtml(target.id)}</strong> — ${target.quantity}× ${escapeHtml(target.itemName)}</div>
      <div style="margin-top:4px;">Pickup: <strong>${escapeHtml(target.location)}</strong> • Donor: ${escapeHtml(target.donorName)}</div>
    `;
    const modalName = document.getElementById('modal-volunteer-name');
    modalName.value = nameInput.value.trim() || getSavedVolunteerName();

    openModal('claim-modal');
    setTimeout(() => modalName.focus(), 80);
  }

  // Confirm claim inside modal
  document.getElementById('confirm-claim-btn').addEventListener('click', async () => {
    const modalName = document.getElementById('modal-volunteer-name').value.trim();
    if (!modalName) {
      showToast('Please enter your volunteer name to confirm the claim.', 'warning', 'Name Required');
      document.getElementById('modal-volunteer-name').focus();
      return;
    }

    saveVolunteerName(modalName);
    nameInput.value = modalName;
    avatarEl.textContent = getInitials(modalName);

    try {
      const result = await claimDonation(pendingClaimId, modalName);
      closeModal('claim-modal');
      if (!result.ok) {
        showToast(result.message, 'warning', 'Claim Blocked');
      } else {
        showToast(
          `You claimed ${result.donation.id || pendingClaimId}. Please pick up from ${result.donation.location || 'the listed location'}.`,
          'success',
          'Donation Claimed'
        );
      }
      donations = await fetchDonations();
      render();
    } catch {
      showToast('Unable to claim donation. Please try again.', 'error', 'Error');
    }
  });

  async function handleStatusUpdate(donationId, nextStatus) {
    const volunteerName = nameInput.value.trim() || getSavedVolunteerName();
    if (!volunteerName) {
      showToast('Enter and save your volunteer name before updating delivery.', 'warning', 'Name Required');
      nameInput.focus();
      return;
    }
    try {
      const result = await updateDeliveryStatus(donationId, nextStatus, volunteerName);
      if (result.ok) {
        showToast(`${donationId} marked as ${nextStatus}.`, 'success', 'Delivery Updated');
        donations = await fetchDonations();
        render();
      } else {
        showToast(result.message || 'Could not update delivery status.', 'error', 'Update Failed');
      }
    } catch (err) {
      showToast(err.message || 'Error updating delivery status.', 'error', 'Error');
    }
  }

  // Tabs & filters
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.volTab;
      tabButtons.forEach((b) => b.classList.toggle('active', b === btn));
      render();
    });
  });

  searchInput.addEventListener('input', render);
  locationFilter.addEventListener('change', render);

  render();
}

/* --- E. Donation & Impact Dashboard Page --- */
async function initDashboardPage() {
  const donationsContainer = document.getElementById('dash-donations-container');
  if (!donationsContainer) return;

  const [donations, shelters] = await Promise.all([fetchDonations(), fetchShelterRequests()]);
  const activities = getActivitiesLocal();
  const metrics = computeMetrics(donations, shelters);

  // Donation KPI cards
  animateCounter(document.getElementById('kpi-total'), metrics.totalDonations);
  animateCounter(document.getElementById('kpi-available'), metrics.availableCount);
  animateCounter(document.getElementById('kpi-claimed'), metrics.claimedCount);
  animateCounter(document.getElementById('kpi-delivered'), metrics.deliveredCount);
  const subTotal = document.getElementById('kpi-total-sub');
  if (subTotal) subTotal.textContent = `${metrics.totalUnits.toLocaleString()} total winter items`;

  // Impact KPI cards
  animateCounter(document.getElementById('imp-blankets'), metrics.totalBlankets);
  animateCounter(document.getElementById('imp-jackets'), metrics.totalJackets);
  animateCounter(document.getElementById('imp-delivered'), metrics.deliveredUnits);
  animateCounter(document.getElementById('imp-shelters'), metrics.sheltersHelped);
  animateCounter(document.getElementById('imp-volunteers'), metrics.activeVolunteers);

  // Activity feed
  const activityList = document.getElementById('dash-activity-list');
  if (activityList) {
    activityList.innerHTML = activities
      .slice(0, 8)
      .map((act) => {
        const icon = act.type === 'delivered' ? 'check-check' : act.type === 'claimed' ? 'hand' : 'gift';
        return `
          <div class="activity-item">
            <div class="activity-icon ${escapeHtml(act.type)}">
              <i data-lucide="${icon}"></i>
            </div>
            <div class="activity-body">
              <div>${act.message}</div>
              <span class="activity-time">${escapeHtml(formatRelativeTime(act.timestamp))}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // Filters & view state
  const searchInput = document.getElementById('dash-search');
  const locationFilter = document.getElementById('dash-location-filter');
  const statusFilter = document.getElementById('dash-status-filter');
  const resultCount = document.getElementById('dash-result-count');
  const gridBtn = document.getElementById('view-grid-btn');
  const tableBtn = document.getElementById('view-table-btn');
  let viewMode = 'grid';

  const locations = [...new Set(donations.map((d) => d.location))].sort();
  locations.forEach((loc) => {
    locationFilter.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`);
  });

  function renderDonations() {
    const q = searchInput.value.trim().toLowerCase();
    const loc = locationFilter.value;
    const status = statusFilter.value;

    const filtered = donations.filter((d) => {
      const matchesQ =
        !q ||
        d.itemName.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.donorName.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q);
      const matchesLoc = !loc || d.location === loc;
      const matchesStatus = !status || d.status === status;
      return matchesQ && matchesLoc && matchesStatus;
    });

    resultCount.innerHTML = `Showing <strong>${filtered.length}</strong> of <strong>${donations.length}</strong> donations`;

    if (filtered.length === 0) {
      donationsContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="inbox" style="width:28px;height:28px;"></i></div>
          <h3>No matching donations found</h3>
          <p>Adjust your search text, location, or status filter.</p>
        </div>
      `;
      refreshIcons();
      return;
    }

    if (viewMode === 'table') {
      donationsContainer.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Item</th>
                <th>Qty</th>
                <th>Donor</th>
                <th>Location</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (d) => `
                  <tr>
                    <td><span class="badge-id">${escapeHtml(d.id)}</span></td>
                    <td><strong>${escapeHtml(d.itemName)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(d.category)}</small></td>
                    <td><strong>${d.quantity}</strong></td>
                    <td>${escapeHtml(d.donorName)}</td>
                    <td>${escapeHtml(d.location)}</td>
                    <td>${getStatusBadge(d.status)}</td>
                    <td>${escapeHtml(formatDate(d.createdAt))}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      donationsContainer.innerHTML = `
        <div class="cards-grid-2">
          ${filtered
            .map(
              (d) => `
              <article class="donation-card">
                <div class="donation-card-top">
                  <span class="badge-id">${escapeHtml(d.id)}</span>
                  ${getStatusBadge(d.status)}
                </div>
                <div class="donation-title-row">
                  <div class="item-icon-box ${d.status === 'AVAILABLE' ? 'orange' : ''}">
                    <i data-lucide="${getCategoryIcon(d.category)}"></i>
                  </div>
                  <div>
                    <h3 class="donation-title">${escapeHtml(d.itemName)}</h3>
                    <span class="donation-category">${escapeHtml(d.category)}</span>
                  </div>
                  <span class="donation-qty-pill">×${d.quantity}</span>
                </div>
                <div class="meta-list">
                  <div class="meta-row"><i data-lucide="user"></i><span>Donor: <strong>${escapeHtml(d.donorName)}</strong></span></div>
                  <div class="meta-row"><i data-lucide="map-pin"></i><span>Location: <strong>${escapeHtml(d.location)}</strong></span></div>
                  <div class="meta-row"><i data-lucide="calendar"></i><span>${escapeHtml(formatDate(d.createdAt))}</span></div>
                  ${d.claimedBy ? `<div class="meta-row"><i data-lucide="truck"></i><span>Volunteer: <strong>${escapeHtml(d.claimedBy)}</strong></span></div>` : ''}
                </div>
                <div class="donation-card-footer">
                  <span style="font-size:0.8rem;color:var(--text-muted);">${d.destinationShelter ? `→ ${escapeHtml(d.destinationShelter)}` : 'Unmatched'}</span>
                  <a href="volunteer.html" class="btn btn-secondary btn-sm">View in Volunteer</a>
                </div>
              </article>`
            )
            .join('')}
        </div>
      `;
    }

    refreshIcons();
  }

  [searchInput, locationFilter, statusFilter].forEach((el) => {
    el.addEventListener('input', renderDonations);
    el.addEventListener('change', renderDonations);
  });

  gridBtn.addEventListener('click', () => {
    viewMode = 'grid';
    gridBtn.classList.add('active');
    tableBtn.classList.remove('active');
    renderDonations();
  });

  tableBtn.addEventListener('click', () => {
    viewMode = 'table';
    tableBtn.classList.add('active');
    gridBtn.classList.remove('active');
    renderDonations();
  });

  renderDonations();

  // Data mode indicator
  const modeLabel = document.getElementById('data-mode-label');
  if (modeLabel) {
    modeLabel.textContent = isLiveApiEnabled()
      ? 'Connected to AWS API Gateway'
      : 'Local Demo Mode (localStorage) — AWS API endpoints ready in script.js';
  }

  // Render pure HTML5 Canvas charts with retina scaling & hover tooltips
  renderDashboardCharts(donations, shelters);
  window.addEventListener('resize', debounce(() => renderDashboardCharts(donations, shelters), 160));
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* --------------------------------------------------------------------------
   9. Pure HTML5 Canvas Interactive Charts (Zero External Libraries)
   -------------------------------------------------------------------------- */
function getTooltipEl() {
  let el = document.getElementById('chart-tooltip');
  if (!el) {
    el = document.createElement('div');
    el.id = 'chart-tooltip';
    el.className = 'chart-tooltip';
    document.body.appendChild(el);
  }
  return el;
}

function setupCanvas(canvas) {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(240, rect.width);
  const height = Math.max(220, rect.height);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return { ctx, width, height };
}

function renderDashboardCharts(donations, shelters) {
  const catCanvas = document.getElementById('chart-categories');
  const statusCanvas = document.getElementById('chart-status');
  const shelterCanvas = document.getElementById('chart-shelters');

  if (catCanvas) drawCategoryBarChart(catCanvas, donations);
  if (statusCanvas) drawStatusDonutChart(statusCanvas, donations);
  if (shelterCanvas) drawShelterGroupedChart(shelterCanvas, shelters);
}

function drawRoundedBar(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
}

function drawCategoryBarChart(canvas, donations) {
  const { ctx, width, height } = setupCanvas(canvas);
  const totals = {};
  donations.forEach((d) => {
    totals[d.category] = (totals[d.category] || 0) + Number(d.quantity || 0);
  });
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const maxVal = Math.max(10, ...entries.map((e) => e[1]));

  const pad = { top: 20, right: 18, bottom: 52, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Gridlines
  ctx.strokeStyle = '#E6EDF5';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#6C829B';
  ctx.font = '500 11px Inter, sans-serif';
  ctx.textAlign = 'right';
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const val = Math.round((maxVal / steps) * i);
    const y = pad.top + plotH - (plotH / steps) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(val, pad.left - 8, y + 4);
  }

  const slot = plotW / Math.max(1, entries.length);
  const barW = Math.min(48, slot * 0.56);
  const hitBoxes = [];

  entries.forEach(([label, val], i) => {
    const barH = (val / maxVal) * plotH;
    const x = pad.left + slot * i + (slot - barW) / 2;
    const y = pad.top + plotH - barH;

    const grad = ctx.createLinearGradient(0, y, 0, y + barH);
    if (i === 0) {
      grad.addColorStop(0, '#F97316');
      grad.addColorStop(1, '#EA580C');
    } else {
      grad.addColorStop(0, '#2E86DE');
      grad.addColorStop(1, '#0B1F3A');
    }
    ctx.fillStyle = grad;
    drawRoundedBar(ctx, x, y, barW, barH, 7);

    // Value label
    ctx.fillStyle = '#0F233C';
    ctx.font = '700 11px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(val, x + barW / 2, y - 6);

    // X-axis label (shortened nicely)
    const shortLabel = label.replace('Gloves & Scarves', 'Gloves').replace('Thermal Wear', 'Thermals').replace('Winter Boots', 'Boots');
    ctx.fillStyle = '#475E78';
    ctx.font = '500 11px Inter, sans-serif';
    ctx.fillText(shortLabel, x + barW / 2, pad.top + plotH + 20);

    hitBoxes.push({ x, y, w: barW, h: barH, text: `${label}: ${val} items` });
  });

  bindCanvasTooltip(canvas, hitBoxes);
}

function drawStatusDonutChart(canvas, donations) {
  const { ctx, width, height } = setupCanvas(canvas);
  const counts = [
    { label: 'Available', value: donations.filter((d) => d.status === 'AVAILABLE').length, color: '#10B981' },
    { label: 'In Progress', value: donations.filter((d) => d.status === 'CLAIMED' || d.status === 'PICKED_UP').length, color: '#F59E0B' },
    { label: 'Delivered', value: donations.filter((d) => d.status === 'DELIVERED').length, color: '#2E86DE' },
  ];
  const total = Math.max(1, counts.reduce((s, c) => s + c.value, 0));

  const cx = width / 2;
  const cy = height / 2 - 4;
  const radius = Math.min(width, height) * 0.37;
  const inner = radius * 0.62;

  let startAngle = -Math.PI / 2;
  counts.forEach((seg) => {
    if (seg.value === 0) return;
    const slice = (seg.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, startAngle + slice - 0.03);
    ctx.closePath();
    ctx.fillStyle = seg.color;
    ctx.fill();
    startAngle += slice;
  });

  // Inner cutout
  ctx.beginPath();
  ctx.arc(cx, cy, inner, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Center text
  ctx.fillStyle = '#0B1F3A';
  ctx.font = '800 28px Plus Jakarta Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(donations.length, cx, cy + 5);
  ctx.fillStyle = '#6C829B';
  ctx.font = '600 11px Inter, sans-serif';
  ctx.fillText('DONATIONS', cx, cy + 23);

  // Legend DOM update
  const legend = document.getElementById('status-donut-legend');
  if (legend) {
    legend.innerHTML = counts
      .map(
        (c) => `
        <span class="legend-item">
          <span class="legend-swatch" style="background:${c.color};"></span>
          ${c.label}: <strong>${c.value}</strong>
        </span>`
      )
      .join('');
  }
}

function drawShelterGroupedChart(canvas, shelters) {
  const { ctx, width, height } = setupCanvas(canvas);
  const top = [...shelters].slice(0, 6);
  const maxVal = Math.max(10, ...top.map((s) => s.requiredQty));

  const pad = { top: 20, right: 20, bottom: 56, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Gridlines
  ctx.strokeStyle = '#E6EDF5';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#6C829B';
  ctx.font = '500 11px Inter, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = Math.round((maxVal / 4) * i);
    const y = pad.top + plotH - (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(val, pad.left - 8, y + 4);
  }

  const slot = plotW / Math.max(1, top.length);
  const barW = Math.min(24, slot * 0.28);
  const gap = 5;
  const hitBoxes = [];

  top.forEach((s, i) => {
    const center = pad.left + slot * i + slot / 2;
    const reqH = (s.requiredQty / maxVal) * plotH;
    const availH = (s.availableQty / maxVal) * plotH;

    // Required bar (Navy)
    const x1 = center - barW - gap / 2;
    const y1 = pad.top + plotH - reqH;
    ctx.fillStyle = '#0B1F3A';
    drawRoundedBar(ctx, x1, y1, barW, reqH, 5);

    // Available bar (Orange)
    const x2 = center + gap / 2;
    const y2 = pad.top + plotH - availH;
    ctx.fillStyle = '#F97316';
    drawRoundedBar(ctx, x2, y2, barW, availH, 5);

    // X label
    const shortName = s.shelterName.split(' ').slice(0, 2).join(' ');
    ctx.fillStyle = '#475E78';
    ctx.font = '500 10.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(shortName, center, pad.top + plotH + 20);

    hitBoxes.push({ x: x1, y: y1, w: barW, h: reqH, text: `${s.shelterName} — Required: ${s.requiredQty}` });
    hitBoxes.push({ x: x2, y: y2, w: barW, h: availH, text: `${s.shelterName} — Available: ${s.availableQty}` });
  });

  bindCanvasTooltip(canvas, hitBoxes);
}

function bindCanvasTooltip(canvas, hitBoxes) {
  const tooltip = getTooltipEl();
  canvas.onmousemove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = hitBoxes.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
    if (hit) {
      tooltip.textContent = hit.text;
      tooltip.style.left = `${e.clientX}px`;
      tooltip.style.top = `${e.clientY}px`;
      tooltip.classList.add('visible');
      canvas.style.cursor = 'pointer';
    } else {
      tooltip.classList.remove('visible');
      canvas.style.cursor = 'default';
    }
  };
  canvas.onmouseleave = () => tooltip.classList.remove('visible');
}

/* --------------------------------------------------------------------------
   10. Bootstrap Application
   -------------------------------------------------------------------------- */
document.addEventListener('DOMContentLoaded', () => {
  initGlobalShell();
  const page = document.body.dataset.page;
  if (page === 'home') initHomePage();
  else if (page === 'donate') initDonatePage();
  else if (page === 'shelters') initSheltersPage();
  else if (page === 'volunteer') initVolunteerPage();
  else if (page === 'dashboard') initDashboardPage();
});
