// What the "Details" step asks, per service. Each service only shows its own choices.
const FABRICS = ["Cotton", "Wool", "Silk", "Linen", "Polyester", "Mixed fabric", "Unknown"];
const STAINS = ["Oil", "Mud", "Food", "Ink", "Odour", "Unknown"];
const COUNT = { quantityLabel: "How many pieces?", quantityPlaceholder: "e.g. 10" };

const DETAILS = {
  laundry: { ...COUNT, weight: true, materials: FABRICS, stains: STAINS,
    items: ["Shirts", "T-shirts", "Trousers", "Dresses", "Skirts", "Sweaters", "Jackets", "Socks", "Innerwear", "Bedsheets", "Blankets", "Duvets", "Towels"] },
  "dry-cleaning": { ...COUNT, materials: ["Wool", "Silk", "Linen", "Leather", "Suede", "Polyester", "Mixed fabric", "Unknown"], stains: STAINS,
    items: ["Suits", "Blazers", "Coats", "Jackets", "Dresses", "Wedding gown", "Trousers", "Skirts", "Ties"] },
  ironing: { ...COUNT, materials: FABRICS, finish: ["On hangers", "Folded"],
    items: ["Shirts", "T-shirts", "Trousers", "Dresses", "Skirts", "Suits", "Uniforms", "Bedsheets", "Curtains"] },
  folding: { ...COUNT, weight: true,
    items: ["Shirts", "T-shirts", "Trousers", "Baby clothes", "Bedsheets", "Towels"] },
  "deep-cleaning": { ...COUNT, weight: true, materials: FABRICS, stains: ["Oil", "Grease", "Paint", "Mud", "Food", "Ink", "Odour", "Unknown"],
    items: ["Jackets", "Duvets", "Blankets", "Curtains", "Sofa covers", "Uniforms", "Work clothes"] },
  "carpet-cleaning": { quantityLabel: "Carpet size", quantityPlaceholder: "e.g. 3 x 4 m", materialLabel: "Carpet type",
    materials: ["Wool", "Synthetic", "Shaggy", "Sisal", "Unknown"], stains: ["Mud", "Food", "Oil", "Pet stains", "Odour", "Unknown"],
    items: ["Carpet", "Rug", "Runner", "Door mat", "Office carpet"] },
  "shoe-cleaning": { quantityLabel: "How many pairs?", quantityPlaceholder: "e.g. 2", itemsLabel: "Type of shoes",
    materials: ["Leather", "Suede", "Canvas", "Mesh", "Synthetic", "Unknown"], stains: ["Mud", "Scuffs", "Yellowing", "Oil", "Odour", "Unknown"],
    items: ["Sneakers", "Leather shoes", "Suede shoes", "Boots", "Sandals", "Sports boots", "Kids' shoes"] },
  other: { quantityLabel: "How many?", quantityPlaceholder: "e.g. 3", items: [] },
};

// A service the admin adds later is matched by its name.
const BY_NAME = [[/carpet|rug/i, "carpet-cleaning"], [/shoe|sneaker/i, "shoe-cleaning"], [/dry/i, "dry-cleaning"],
  [/iron|press/i, "ironing"], [/fold/i, "folding"], [/deep/i, "deep-cleaning"], [/laundry|wash/i, "laundry"]];

export function detailsFor(service) {
  if (DETAILS[service.slug]) return DETAILS[service.slug];
  const match = BY_NAME.find(([pattern]) => pattern.test(service.name));
  return DETAILS[match ? match[1] : "other"];
}

export const emptyDetail = () => ({ items: [], customItemText: "", material: "", customMaterial: "", quantity: "", unsure: false, weight: "", weightUnsure: false, stains: [], stainOther: "", finish: "" });

const materialOf = (d) => (d.material === "Other" ? d.customMaterial.trim() : d.material);
const quantityOf = (d) => (d.unsure ? "Not sure" : d.quantity.trim());
const weightOf = (d) => (d.weightUnsure ? "Not sure" : d.weight.trim());
const stainsOf = (d) => [...d.stains, d.stainOther.trim()].filter(Boolean).join(", ");

// Several services share one request, so each answer is labelled with its service.
export function combine(chosen, details) {
  const many = chosen.length > 1;
  const join = (read) => chosen.map((s) => {
    const value = read(details[s.slug] || emptyDetail());
    return value && (many ? `${s.name}: ${value}` : value);
  }).filter(Boolean).join("; ");
  return {
    quantity: join(quantityOf), weight: join(weightOf), material: join(materialOf), stains: join(stainsOf),
    finish: join((d) => d.finish),
    items: chosen.flatMap((s) => (details[s.slug]?.items || []).map((i) => ({ ...i, name: many ? `${s.name}: ${i.name}` : i.name }))),
  };
}
