import type { Unit } from "@/lib/format";

/* Données factices : servent uniquement à construire l'interface (étape 1 des cartes).
   Elles seront remplacées par l'API Django à l'étape de branchement. */

export type Store = { id: string; name: string; address: string; distanceKm: number; open: string; favorite?: boolean; chain: string };
export const stores: Store[] = [
  { id: "centre", name: "Marché du Centre", chain: "Marché", address: "12 place de la Mairie, Lyon", distanceKm: 1.2, open: "08:00–19:30", favorite: true },
  { id: "nord", name: "Supermarché Nord", chain: "Supermarché", address: "Av. des Frères Lumière, Lyon", distanceKm: 3.4, open: "08:30–21:00" },
  { id: "bio", name: "Bio & Co", chain: "Bio", address: "5 rue Garibaldi, Lyon", distanceKm: 0.6, open: "09:00–20:00" },
];

export type Product = {
  id: string; barcode: string; name: string; brand: string; emoji: string;
  qty: number; unit: Unit; kcal: number; nutri: "A" | "B" | "C" | "D" | "E";
  allergens: string[]; aisle: string; source: string; confidence: number;
  fat: number; sugar: number; protein: number; salt: number;
};
export const products: Product[] = [
  { id: "milk", barcode: "3250390000012", name: "Semi-skimmed milk", brand: "Marque Verte", emoji: "🥛", qty: 1000, unit: "ml", kcal: 46, nutri: "B", allergens: ["Milk"], aisle: "Dairy", source: "Open Food Facts", confidence: 0.96, fat: 1.6, sugar: 4.8, protein: 3.2, salt: 0.1 },
  { id: "pasta", barcode: "8076800195057", name: "Spaghetti n°5", brand: "Barilla", emoji: "🍝", qty: 500, unit: "g", kcal: 359, nutri: "A", allergens: ["Gluten"], aisle: "Pantry", source: "Open Food Facts", confidence: 0.99, fat: 2, sugar: 3.5, protein: 13, salt: 0.01 },
  { id: "apples", barcode: "3000000000001", name: "Gala apples", brand: "Local farm", emoji: "🍎", qty: 1, unit: "kg", kcal: 52, nutri: "A", allergens: [], aisle: "Fruit & veg", source: "Manual entry", confidence: 1, fat: 0.2, sugar: 10, protein: 0.3, salt: 0 },
  { id: "yogurt", barcode: "3033490004743", name: "Plain yogurt ×4", brand: "Danone", emoji: "🍶", qty: 500, unit: "g", kcal: 62, nutri: "B", allergens: ["Milk"], aisle: "Dairy", source: "Open Food Facts", confidence: 0.94, fat: 3, sugar: 4.5, protein: 4, salt: 0.1 },
  { id: "choco", barcode: "7622210449283", name: "Milk chocolate bar", brand: "Milka", emoji: "🍫", qty: 100, unit: "g", kcal: 530, nutri: "E", allergens: ["Milk", "Nuts", "Soy"], aisle: "Sweets", source: "UPCitemdb", confidence: 0.82, fat: 30, sugar: 57, protein: 6.3, salt: 0.3 },
  { id: "oil", barcode: "3017620422003", name: "Extra virgin olive oil", brand: "Lesieur", emoji: "🫒", qty: 750, unit: "ml", kcal: 824, nutri: "C", allergens: [], aisle: "Pantry", source: "Open Food Facts", confidence: 0.97, fat: 91, sugar: 0, protein: 0, salt: 0 },
  { id: "eggs", barcode: "3770001234567", name: "Free-range eggs ×6", brand: "Ferme du Val", emoji: "🥚", qty: 6, unit: "pc", kcal: 143, nutri: "A", allergens: ["Eggs"], aisle: "Dairy", source: "Open Food Facts", confidence: 0.9, fat: 10, sugar: 0.4, protein: 13, salt: 0.3 },
  { id: "tomato", barcode: "3000000000002", name: "Tomatoes", brand: "Local farm", emoji: "🍅", qty: 1, unit: "kg", kcal: 18, nutri: "A", allergens: [], aisle: "Fruit & veg", source: "Manual entry", confidence: 1, fat: 0.2, sugar: 2.6, protein: 0.9, salt: 0 },
];
export const productById = (id: string) => products.find((p) => p.id === id);

export type PricePoint = { date: string; storeId: string; price: number };
const mk = (storeId: string, series: [string, number][]): PricePoint[] => series.map(([date, price]) => ({ date, storeId, price }));
export const priceHistory: Record<string, PricePoint[]> = {
  milk: [
    ...mk("centre", [["2026-05-04", 1.05], ["2026-06-10", 1.07], ["2026-07-15", 1.1], ["2026-08-20", 1.12], ["2026-09-25", 1.14], ["2026-10-30", 1.15]]),
    ...mk("nord", [["2026-06-12", 1.02], ["2026-08-22", 1.05], ["2026-10-28", 1.09]]),
    ...mk("bio", [["2026-07-01", 1.45], ["2026-10-02", 1.49]]),
  ],
  pasta: [
    ...mk("centre", [["2026-05-04", 1.65], ["2026-08-20", 1.59], ["2026-10-30", 1.49]]),
    ...mk("nord", [["2026-06-12", 1.39], ["2026-10-28", 1.35]]),
  ],
  apples: [...mk("centre", [["2026-07-10", 3.4], ["2026-09-12", 3.2], ["2026-10-30", 3.2]]), ...mk("bio", [["2026-10-02", 4.2]])],
  yogurt: [...mk("centre", [["2026-08-01", 2.1], ["2026-10-30", 2.1]]), ...mk("nord", [["2026-10-28", 1.89]])],
  choco: [...mk("centre", [["2026-06-01", 1.5], ["2026-10-30", 1.79]]), ...mk("nord", [["2026-10-28", 1.65]])],
  oil: [...mk("centre", [["2026-06-01", 6.9], ["2026-10-30", 7.4]]), ...mk("nord", [["2026-10-28", 6.8]])],
  eggs: [...mk("centre", [["2026-08-01", 2.3], ["2026-10-30", 2.5]]), ...mk("nord", [["2026-10-28", 2.35]]), ...mk("bio", [["2026-10-02", 3.1]])],
  tomato: [...mk("centre", [["2026-09-01", 3.9], ["2026-10-30", 3.5]])],
};
export const latestPrice = (productId: string, storeId: string): number | undefined => {
  const pts = (priceHistory[productId] ?? []).filter((p) => p.storeId === storeId);
  return pts.length ? pts[pts.length - 1].price : undefined;
};
/** Variation en % entre l'avant-dernier et le dernier relevé d'un magasin. */
export function trendFor(productId: string, storeId: string): { pct: number; dir: "up" | "down" | "flat" } {
  const pts = (priceHistory[productId] ?? []).filter((p) => p.storeId === storeId);
  if (pts.length < 2) return { pct: 0, dir: "flat" };
  const a = pts[pts.length - 2].price, b = pts[pts.length - 1].price;
  const pct = ((b - a) / a) * 100;
  return { pct, dir: Math.abs(pct) < 0.5 ? "flat" : pct > 0 ? "up" : "down" };
}

export type ListItem = { id: string; productId?: string; label: string; qty: string; checked: boolean; aisle: string };
export type ShoppingList = { id: string; name: string; storeId?: string; shared: boolean; archived?: boolean; items: ListItem[]; updated: string };
export const lists: ShoppingList[] = [
  { id: "sat", name: "Saturday shop", storeId: "centre", shared: true, updated: "2026-11-04", items: [
    { id: "i1", productId: "apples", label: "Gala apples", qty: "1.2 kg", checked: true, aisle: "Fruit & veg" },
    { id: "i2", productId: "tomato", label: "Tomatoes", qty: "1 kg", checked: false, aisle: "Fruit & veg" },
    { id: "i3", productId: "milk", label: "Semi-skimmed milk", qty: "2 × 1 L", checked: false, aisle: "Dairy" },
    { id: "i4", productId: "eggs", label: "Free-range eggs ×6", qty: "1", checked: false, aisle: "Dairy" },
    { id: "i5", productId: "yogurt", label: "Plain yogurt ×4", qty: "1", checked: false, aisle: "Dairy" },
    { id: "i6", productId: "pasta", label: "Spaghetti n°5", qty: "2", checked: false, aisle: "Pantry" },
    { id: "i7", productId: "oil", label: "Extra virgin olive oil", qty: "1", checked: false, aisle: "Pantry" },
    { id: "i8", label: "Dish sponges", qty: "1", checked: false, aisle: "Cleaning" },
  ] },
  { id: "bbq", name: "Birthday barbecue", shared: true, updated: "2026-10-28", items: [
    { id: "b1", label: "Burger buns", qty: "12", checked: false, aisle: "Bakery" },
    { id: "b2", productId: "choco", label: "Milk chocolate bar", qty: "3", checked: false, aisle: "Sweets" },
  ] },
  { id: "old", name: "Week 43", storeId: "nord", shared: false, archived: true, updated: "2026-10-24", items: [] },
];

export type StockItem = { id: string; productId: string; qty: number; unit: string; expires?: string; place: string; min: number };
export const stock: StockItem[] = [
  { id: "s1", productId: "milk", qty: 1, unit: "L", expires: "2026-11-06", place: "Fridge", min: 1 },
  { id: "s2", productId: "pasta", qty: 1.5, unit: "kg", place: "Pantry", min: 1 },
  { id: "s3", productId: "yogurt", qty: 2, unit: "pots", expires: "2026-11-08", place: "Fridge", min: 2 },
  { id: "s4", productId: "eggs", qty: 3, unit: "pc", expires: "2026-11-15", place: "Fridge", min: 4 },
  { id: "s5", productId: "oil", qty: 0.4, unit: "L", place: "Pantry", min: 0.3 },
  { id: "s6", productId: "choco", qty: 1, unit: "bar", expires: "2027-02-01", place: "Pantry", min: 0 },
];

export type Recipe = { id: string; name: string; emoji: string; minutes: number; servings: number; kcal: number; utensils: string[]; ingredients: { productId?: string; name: string; qty: string; have: boolean }[]; steps: string[]; source: string };
export const recipes: Recipe[] = [
  { id: "carbonara", name: "Spaghetti carbonara", emoji: "🍝", minutes: 25, servings: 4, kcal: 620, utensils: ["Large pot", "Pan"], source: "TheMealDB", steps: ["Boil the pasta in salted water.", "Fry the bacon until crisp.", "Whisk eggs with cheese and pepper.", "Toss everything off the heat so the sauce stays creamy."],
    ingredients: [{ productId: "pasta", name: "Spaghetti", qty: "400 g", have: true }, { productId: "eggs", name: "Eggs", qty: "4", have: false }, { name: "Bacon", qty: "150 g", have: false }, { name: "Parmesan", qty: "80 g", have: false }] },
  { id: "tomato-pasta", name: "Tomato & olive oil pasta", emoji: "🍅", minutes: 20, servings: 2, kcal: 480, utensils: ["Large pot"], source: "My recipes", steps: ["Boil the pasta.", "Warm the tomatoes in olive oil.", "Combine and season."],
    ingredients: [{ productId: "pasta", name: "Spaghetti", qty: "200 g", have: true }, { productId: "tomato", name: "Tomatoes", qty: "500 g", have: false }, { productId: "oil", name: "Olive oil", qty: "3 tbsp", have: true }] },
  { id: "omelette", name: "Cheese omelette", emoji: "🍳", minutes: 10, servings: 2, kcal: 340, utensils: ["Pan"], source: "TheMealDB", steps: ["Beat the eggs.", "Cook gently in a buttered pan.", "Fold with cheese."],
    ingredients: [{ productId: "eggs", name: "Eggs", qty: "3", have: true }, { name: "Grated cheese", qty: "50 g", have: false }] },
  { id: "yogurt-bowl", name: "Apple yogurt bowl", emoji: "🥣", minutes: 5, servings: 1, kcal: 210, utensils: [], source: "My recipes", steps: ["Dice the apple.", "Layer with yogurt."],
    ingredients: [{ productId: "yogurt", name: "Plain yogurt", qty: "2 pots", have: true }, { productId: "apples", name: "Apple", qty: "1", have: true }] },
];

export const utensilList = ["Large pot", "Pan", "Oven", "Blender", "Pressure cooker", "Rice cooker", "Air fryer", "Stand mixer", "Wok", "Steamer"];

export type Meal = { recipeId?: string; label?: string; people: number; leftovers?: number };
export const planDays = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"];
export const plan: Record<string, Partial<Record<"morning" | "noon" | "evening", Meal>>> = {
  "2026-11-04": { noon: { recipeId: "omelette", people: 2 }, evening: { recipeId: "carbonara", people: 4, leftovers: 1 } },
  "2026-11-05": { noon: { label: "Leftover carbonara", people: 1 }, evening: { recipeId: "tomato-pasta", people: 2 } },
  "2026-11-06": { morning: { recipeId: "yogurt-bowl", people: 1 } },
};

export type ReceiptLine = { id: string; raw: string; productId?: string; qty: number; price: number; confidence: number };
export const receipt = { id: "r1", storeId: "centre", date: "2026-10-30", total: 21.74, lines: [
  { id: "l1", raw: "LAIT DEMI ECR 1L", productId: "milk", qty: 2, price: 2.3, confidence: 0.98 },
  { id: "l2", raw: "SPAG BARILLA 500", productId: "pasta", qty: 1, price: 1.49, confidence: 0.95 },
  { id: "l3", raw: "OEUFS PLEIN AIR6", productId: "eggs", qty: 1, price: 2.5, confidence: 0.72 },
  { id: "l4", raw: "HUILE OLIVE 75CL", productId: "oil", qty: 1, price: 7.4, confidence: 0.9 },
  { id: "l5", raw: "TABLT CHOC LT 100", productId: "choco", qty: 1, price: 1.79, confidence: 0.55 },
  { id: "l6", raw: "SAC CAISSE", qty: 1, price: 0.1, confidence: 0.2 },
] as ReceiptLine[] };

export const spending = {
  months: [{ m: "Jul", v: 412 }, { m: "Aug", v: 389 }, { m: "Sep", v: 436 }, { m: "Oct", v: 401 }, { m: "Nov", v: 142 }],
  budget: 420,
  byStore: [{ id: "centre", v: 214 }, { id: "nord", v: 148 }, { id: "bio", v: 39 }],
  byCategory: [{ c: "Fruit & veg", v: 71 }, { c: "Dairy", v: 64 }, { c: "Pantry", v: 58 }, { c: "Sweets", v: 21 }, { c: "Cleaning", v: 18 }],
  saved: 23.4,
};

export const alerts = [
  { id: "a1", kind: "expiry", text: "Semi-skimmed milk expires in 2 days", when: "Today" },
  { id: "a2", kind: "low", text: "Free-range eggs are below your minimum (3/4)", when: "Today" },
  { id: "a3", kind: "price", text: "Spaghetti dropped 6% at Marché du Centre", when: "Yesterday" },
  { id: "a4", kind: "trip", text: "Suggested next trip: Saturday", when: "Yesterday" },
];

export const members = [
  { id: "u1", name: "Alex Martin", email: "alex@example.com", role: "admin" as const, you: true },
  { id: "u2", name: "Sam Martin", email: "sam@example.com", role: "member" as const },
  { id: "u3", name: "Lou Martin", email: "lou@example.com", role: "member" as const },
];

export const nextTrip = {
  date: "2026-11-07", savings: 6.8, store: "nord",
  reasons: ["Eggs and yogurt will run out by Friday", "Your planner needs 3 more dinners", "Supermarché Nord is cheaper for 9 of your 15 items", "Milk expires on Thursday"],
  items: ["Eggs ×6", "Plain yogurt ×4", "Tomatoes 1 kg", "Semi-skimmed milk ×2", "Bacon 150 g", "Parmesan 80 g"],
};

/** Prix moyen d'un produit dans les autres magasins (sert à estimer un prix manquant). */
export function estimatedPrice(productId: string, storeId: string): number | undefined {
  const others = stores.filter((s) => s.id !== storeId).map((s) => latestPrice(productId, s.id)).filter((v): v is number => v !== undefined);
  return others.length ? others.reduce((a, b) => a + b, 0) / others.length : undefined;
}

/** Total d'une liste dans un magasin.
 *  - `priced` : lignes avec un prix relevé dans CE magasin
 *  - `estimated` : lignes chiffrées via la moyenne des autres magasins (rend les magasins comparables)
 *  - `unknown` : lignes sans aucun prix connu (exclues du total pour tous les magasins) */
export function listTotalFor(list: ShoppingList, storeId: string) {
  let total = 0, priced = 0, estimated = 0, unknown = 0;
  for (const it of list.items) {
    const times = parseFloat(it.qty) || 1;
    const real = it.productId ? latestPrice(it.productId, storeId) : undefined;
    const est = it.productId && real === undefined ? estimatedPrice(it.productId, storeId) : undefined;
    if (real !== undefined) { total += real * times; priced++; }
    else if (est !== undefined) { total += est * times; estimated++; }
    else unknown++;
  }
  return { total, priced, estimated, unknown, count: list.items.length };
}
