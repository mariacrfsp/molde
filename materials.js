// Gives each part a colour and surface based on its material name.

const TABLE = [
  [/\b(glass|jar|frasco|vidro|bottle|garrafa)/i, { color: 0xcfe6ee, roughness: 0.05, metalness: 0.1, opacity: 0.45 }],
  [/\b(led|bulb|lâmpada|lampada)/i, { color: 0xfff3c4, roughness: 0.2, emissive: 0xffe9a0 }],
  [/\b(cardboard|carton|cartão|cartao|caixa|box|shoebox)/i, { color: 0xc19a6b, roughness: 0.95 }],
  [/\b(tube|roll|rolo)/i, { color: 0xb08a62, roughness: 0.95 }],
  [/\b(paper|papel|newspaper|jornal)/i, { color: 0xf1ede3, roughness: 0.9 }],
  [/\b(fabric|tecido|cloth|cotton|linen|felt|textile|t-shirt|sock|pano)/i, { color: 0x8f9db6, roughness: 1 }],
  [/\b(string|cord|cordel|rope|corda|yarn|fio|thread|linha)/i, { color: 0xd8c7a3, roughness: 1 }],
  [/\b(wood|madeira|plank|tábua|tabua|pine|pinho|plywood|contraplacado|stick|pau)/i, { color: 0xd9b58a, roughness: 0.8 }],
  [/\b(cork|cortiça|cortica)/i, { color: 0xb8875a, roughness: 1 }],
  [/\b(metal|tin|lata|can|wire|arame|alumin|steel|aço)/i, { color: 0xb9bcc0, roughness: 0.35, metalness: 0.8 }],
  [/\b(plastic|plástico|plastico|cap|tampa|lid)/i, { color: 0xe8e4da, roughness: 0.5 }],
  [/\b(clay|barro|ceramic|cerâmica)/i, { color: 0xc2785a, roughness: 0.9 }],
];

const DEFAULT = { color: 0xd6d6d6, roughness: 0.7 };

export function materialStyle(material = '') {
  for (const [re, style] of TABLE) {
    if (re.test(material)) return { opacity: 1, metalness: 0, ...style };
  }
  return { opacity: 1, metalness: 0, ...DEFAULT };
}
