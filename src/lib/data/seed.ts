/**
 * Seed data for the ChainGuard demo ERP.
 *
 * All dates are stored as *day offsets relative to "today"* and materialised when a
 * workspace is seeded, so the demo never goes stale no matter when a reviewer opens it.
 */

export interface CorridorSeed {
  id: string;
  name: string;
  origin: string;
  destination: string;
  /** Chokepoints / ports we pull live weather for. */
  checkpoints: { name: string; lat: number; lon: number }[];
  /** Keywords used to query live news (GDELT). */
  newsQuery: string;
  baseTransitDays: number;
  airFreightPerKg: number;
  airTransitDays: number;
}

export interface AdvisorySeed {
  id: string;
  corridorId: string;
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  detail: string;
  estimatedDelayDays: number;
  source: string;
}

export interface SupplierSeed {
  id: string;
  name: string;
  country: string;
  corridorId: string | null; // null = near-shore / domestic (no ocean corridor)
  reliability: number; // 0..1 on-time delivery rate, trailing 12 months
  catalog: {
    sku: string;
    unitCost: number;
    leadTimeDays: number; // production / pick lead time
    capacityUnits: number; // units available within lead time
  }[];
  freight: {
    mode: "ocean" | "air" | "road" | "rail";
    costPerUnit: number;
    transitDays: number;
  }[];
}

export interface ShipmentSeed {
  poId: string;
  sku: string;
  product: string;
  quantity: number;
  unitWeightKg: number;
  supplierId: string;
  corridorId: string;
  mode: "ocean";
  status: "booked" | "in_transit";
  orderValue: number; // purchase value (USD)
  customer: string;
  customerOrderValue: number; // revenue at risk (USD)
  etaOffset: number; // days from today
  slaDueOffset: number; // days from today, promised delivery to customer
  slaPenaltyPerDay: number; // USD per day late (contractual)
  maxExpediteBudget: number; // USD ops can spend on this PO without exec sign-off
}

export const CORRIDORS: CorridorSeed[] = [
  {
    id: "ASIA-EU-SUEZ",
    name: "Asia → Europe via Red Sea / Suez",
    origin: "Shanghai, CN",
    destination: "Rotterdam, NL",
    checkpoints: [
      { name: "Bab-el-Mandeb Strait", lat: 12.6, lon: 43.3 },
      { name: "Suez Canal", lat: 30.0, lon: 32.55 },
      { name: "Port of Rotterdam", lat: 51.95, lon: 4.14 },
    ],
    newsQuery: '("Red Sea" OR "Suez Canal" OR "Bab el-Mandeb") (shipping OR container OR vessels)',
    baseTransitDays: 32,
    airFreightPerKg: 4.6,
    airTransitDays: 3,
  },
  {
    id: "TRANSPACIFIC",
    name: "Transpacific: South China → US West Coast",
    origin: "Yantian, CN",
    destination: "Los Angeles, US",
    checkpoints: [
      { name: "Yantian Port", lat: 22.57, lon: 114.27 },
      { name: "Port of Los Angeles", lat: 33.74, lon: -118.27 },
    ],
    newsQuery: '("Port of Los Angeles" OR "Yantian" OR "Long Beach port") (congestion OR delay OR strike OR typhoon)',
    baseTransitDays: 18,
    airFreightPerKg: 5.2,
    airTransitDays: 2,
  },
  {
    id: "SEA-INDIA",
    name: "Southeast Asia → India West Coast",
    origin: "Singapore, SG",
    destination: "Nhava Sheva (Mumbai), IN",
    checkpoints: [
      { name: "Strait of Malacca", lat: 2.5, lon: 101.4 },
      { name: "Nhava Sheva Port", lat: 18.95, lon: 72.95 },
    ],
    newsQuery: '("Nhava Sheva" OR "JNPT" OR "Strait of Malacca") (port OR shipping OR cyclone OR delay)',
    baseTransitDays: 9,
    airFreightPerKg: 2.9,
    airTransitDays: 1,
  },
  {
    id: "TRANSATLANTIC",
    name: "Transatlantic: North Europe → US East Coast",
    origin: "Rotterdam, NL",
    destination: "New York / New Jersey, US",
    checkpoints: [
      { name: "Port of Rotterdam", lat: 51.95, lon: 4.14 },
      { name: "Port of NY/NJ", lat: 40.67, lon: -74.04 },
    ],
    newsQuery: '("Port of New York" OR "Port Newark" OR "Rotterdam port") (strike OR delay OR storm OR congestion)',
    baseTransitDays: 12,
    airFreightPerKg: 3.8,
    airTransitDays: 1,
  },
];

/** Internal carrier / freight-forwarder advisory feed (simulated, deterministic for demos). */
export const ADVISORIES: AdvisorySeed[] = [
  {
    id: "ADV-101",
    corridorId: "ASIA-EU-SUEZ",
    severity: "high",
    title: "Carriers diverting around Cape of Good Hope",
    detail:
      "Major carriers have suspended Red Sea transits after security incidents near Bab-el-Mandeb. Vessels re-routed via the Cape of Good Hope; schedule reliability on this lane is below 50%.",
    estimatedDelayDays: 12,
    source: "Forwarder advisory (Maersk/Hapag-Lloyd schedule notices)",
  },
  {
    id: "ADV-102",
    corridorId: "TRANSPACIFIC",
    severity: "medium",
    title: "Yantian terminal congestion",
    detail:
      "Yard utilisation above 90% after a pre-holiday volume surge. Blank sailings announced on two loops; expect roll-overs of 1 sailing.",
    estimatedDelayDays: 5,
    source: "Carrier operations bulletin",
  },
  {
    id: "ADV-103",
    corridorId: "SEA-INDIA",
    severity: "low",
    title: "Routine monsoon swell advisories",
    detail: "Intermittent berthing windows at Nhava Sheva; minor 0–1 day slippage reported.",
    estimatedDelayDays: 1,
    source: "Port authority notice",
  },
];

export const SUPPLIERS: SupplierSeed[] = [
  // ---- Primary suppliers (on disrupted corridors) ----
  {
    id: "SUP-SHZ-01",
    name: "Shenzhen Brightline Electronics",
    country: "China",
    corridorId: "ASIA-EU-SUEZ",
    reliability: 0.91,
    catalog: [
      { sku: "SKU-ANC-HP", unitCost: 38, leadTimeDays: 10, capacityUnits: 8000 },
      { sku: "SKU-SMW-02", unitCost: 54, leadTimeDays: 12, capacityUnits: 5000 },
    ],
    freight: [
      { mode: "ocean", costPerUnit: 1.1, transitDays: 32 },
      { mode: "air", costPerUnit: 6.5, transitDays: 3 },
    ],
  },
  {
    id: "SUP-NGB-02",
    name: "Ningbo HomeCraft Appliances",
    country: "China",
    corridorId: "ASIA-EU-SUEZ",
    reliability: 0.87,
    catalog: [{ sku: "SKU-AFR-55", unitCost: 41, leadTimeDays: 14, capacityUnits: 3000 }],
    freight: [
      { mode: "ocean", costPerUnit: 3.4, transitDays: 32 },
      { mode: "air", costPerUnit: 24.0, transitDays: 3 },
    ],
  },
  {
    id: "SUP-YTN-03",
    name: "Yantian Apex Outdoor Gear",
    country: "China",
    corridorId: "TRANSPACIFIC",
    reliability: 0.89,
    catalog: [{ sku: "SKU-TNT-4P", unitCost: 62, leadTimeDays: 12, capacityUnits: 2500 }],
    freight: [
      { mode: "ocean", costPerUnit: 4.1, transitDays: 18 },
      { mode: "air", costPerUnit: 31.0, transitDays: 2 },
    ],
  },
  {
    id: "SUP-SGP-04",
    name: "Lion City Components",
    country: "Singapore",
    corridorId: "SEA-INDIA",
    reliability: 0.95,
    catalog: [{ sku: "SKU-PWB-20K", unitCost: 17, leadTimeDays: 6, capacityUnits: 12000 }],
    freight: [
      { mode: "ocean", costPerUnit: 0.4, transitDays: 9 },
      { mode: "air", costPerUnit: 1.9, transitDays: 1 },
    ],
  },
  // ---- Backup / alternate suppliers ----
  {
    id: "SUP-PL-11",
    name: "Wrocław Audio Manufacturing",
    country: "Poland",
    corridorId: null,
    reliability: 0.93,
    catalog: [{ sku: "SKU-ANC-HP", unitCost: 49, leadTimeDays: 7, capacityUnits: 2500 }],
    freight: [{ mode: "road", costPerUnit: 0.9, transitDays: 2 }],
  },
  {
    id: "SUP-TR-12",
    name: "Izmir Smart Devices",
    country: "Türkiye",
    corridorId: null,
    reliability: 0.84,
    catalog: [
      { sku: "SKU-ANC-HP", unitCost: 44, leadTimeDays: 9, capacityUnits: 6000 },
      { sku: "SKU-SMW-02", unitCost: 61, leadTimeDays: 10, capacityUnits: 1800 },
    ],
    freight: [
      { mode: "road", costPerUnit: 1.6, transitDays: 5 },
      { mode: "rail", costPerUnit: 1.2, transitDays: 8 },
    ],
  },
  {
    id: "SUP-VN-13",
    name: "Hai Phong Precision Electronics",
    country: "Vietnam",
    corridorId: "ASIA-EU-SUEZ",
    reliability: 0.9,
    catalog: [{ sku: "SKU-SMW-02", unitCost: 51, leadTimeDays: 8, capacityUnits: 4000 }],
    freight: [
      { mode: "ocean", costPerUnit: 1.2, transitDays: 44 }, // via Cape of Good Hope
      { mode: "air", costPerUnit: 7.0, transitDays: 3 },
    ],
  },
  {
    id: "SUP-CZ-14",
    name: "Brno Kitchen Systems",
    country: "Czechia",
    corridorId: null,
    reliability: 0.96,
    catalog: [{ sku: "SKU-AFR-55", unitCost: 58, leadTimeDays: 6, capacityUnits: 900 }],
    freight: [{ mode: "road", costPerUnit: 2.2, transitDays: 2 }],
  },
  {
    id: "SUP-MX-15",
    name: "Monterrey Trailworks",
    country: "Mexico",
    corridorId: null,
    reliability: 0.88,
    catalog: [{ sku: "SKU-TNT-4P", unitCost: 74, leadTimeDays: 8, capacityUnits: 1200 }],
    freight: [{ mode: "road", costPerUnit: 3.5, transitDays: 4 }],
  },
  {
    id: "SUP-IN-16",
    name: "Pune PowerCell Industries",
    country: "India",
    corridorId: null,
    reliability: 0.86,
    catalog: [{ sku: "SKU-PWB-20K", unitCost: 19, leadTimeDays: 5, capacityUnits: 6000 }],
    freight: [{ mode: "road", costPerUnit: 0.3, transitDays: 2 }],
  },
];

export const SHIPMENTS: ShipmentSeed[] = [
  // Asia–Europe (heavily disrupted)
  {
    poId: "PO-24017",
    sku: "SKU-ANC-HP",
    product: "NovaSound ANC Headphones",
    quantity: 2000,
    unitWeightKg: 0.45,
    supplierId: "SUP-SHZ-01",
    corridorId: "ASIA-EU-SUEZ",
    mode: "ocean",
    status: "booked",
    orderValue: 76000,
    customer: "MediaMarkt Benelux",
    customerOrderValue: 158000,
    etaOffset: 30,
    slaDueOffset: 34,
    slaPenaltyPerDay: 2400,
    maxExpediteBudget: 40000,
  },
  {
    poId: "PO-24022",
    sku: "SKU-SMW-02",
    product: "Pulse 2 Smartwatch",
    quantity: 1500,
    unitWeightKg: 0.12,
    supplierId: "SUP-SHZ-01",
    corridorId: "ASIA-EU-SUEZ",
    mode: "ocean",
    status: "in_transit",
    orderValue: 81000,
    customer: "Fnac Darty",
    customerOrderValue: 172500,
    etaOffset: 18,
    slaDueOffset: 22,
    slaPenaltyPerDay: 3100,
    maxExpediteBudget: 35000,
  },
  {
    poId: "PO-24031",
    sku: "SKU-AFR-55",
    product: "CrispAir 5.5L Air Fryer",
    quantity: 800,
    unitWeightKg: 5.2,
    supplierId: "SUP-NGB-02",
    corridorId: "ASIA-EU-SUEZ",
    mode: "ocean",
    status: "booked",
    orderValue: 32800,
    customer: "Bol.com",
    customerOrderValue: 71200,
    etaOffset: 33,
    slaDueOffset: 40,
    slaPenaltyPerDay: 900,
    maxExpediteBudget: 12000,
  },
  // Transpacific (moderately disrupted)
  {
    poId: "PO-24044",
    sku: "SKU-TNT-4P",
    product: "Ridgeline 4-Person Tent",
    quantity: 600,
    unitWeightKg: 6.8,
    supplierId: "SUP-YTN-03",
    corridorId: "TRANSPACIFIC",
    mode: "ocean",
    status: "booked",
    orderValue: 37200,
    customer: "REI Co-op",
    customerOrderValue: 89400,
    etaOffset: 19,
    slaDueOffset: 21,
    slaPenaltyPerDay: 1500,
    maxExpediteBudget: 15000,
  },
  // SEA–India (mostly fine)
  {
    poId: "PO-24050",
    sku: "SKU-PWB-20K",
    product: "VoltGo 20,000mAh Power Bank",
    quantity: 5000,
    unitWeightKg: 0.38,
    supplierId: "SUP-SGP-04",
    corridorId: "SEA-INDIA",
    mode: "ocean",
    status: "in_transit",
    orderValue: 85000,
    customer: "Croma Retail",
    customerOrderValue: 164000,
    etaOffset: 6,
    slaDueOffset: 12,
    slaPenaltyPerDay: 1200,
    maxExpediteBudget: 20000,
  },
  // Transatlantic (no advisory)
  {
    poId: "PO-24063",
    sku: "SKU-ANC-HP",
    product: "NovaSound ANC Headphones",
    quantity: 700,
    unitWeightKg: 0.45,
    supplierId: "SUP-PL-11",
    corridorId: "TRANSATLANTIC",
    mode: "ocean",
    status: "in_transit",
    orderValue: 34300,
    customer: "Best Buy US",
    customerOrderValue: 62300,
    etaOffset: 9,
    slaDueOffset: 15,
    slaPenaltyPerDay: 800,
    maxExpediteBudget: 10000,
  },
];
