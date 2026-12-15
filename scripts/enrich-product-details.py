"""Curated catalogue display estimates; never overwrites verified supplier fields."""
import json,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
products=json.loads((root/'data/products.json').read_text())
notes=json.loads((root/'src/product-enrichment.json').read_text())
color_rules={
 'white':r'\b(white|ivory|cream)\b', 'beige':r'\b(sand|oatmeal|beige|taupe|natural|pale|light wood)\b',
 'grey':r'\b(grey|gray|charcoal)\b', 'black':r'\bblack\b|\bdark (?!wood|brown|plum|green|stone)',
 'brown':r'\b(brown|camel|cognac|tan|honey|wood|wooden)\b|warm-toned',
 'green':r'\b(olive|sage|green|teal)\b', 'blue':r'\bblue\b', 'pink':r'\b(blush|rose|pink)\b',
 'purple':r'\bplum\b','red':r'\bred\b','terracotta':r'\b(rust|terracotta)\b',
 'yellow':r'\b(ochre|mustard)\b','gold':r'gold-tone|golden (?!wood|figured)|warm metallic',
 'silver':r'silver|metal frame|metal-looking|metallic','clear':r'clear-looking|translucent'
}
material_rules={
 'wood-look':r'wood|figured|slatted|brown (?:frame|cabinet)',
 'upholstery':r'upholster|upholstered|padded|cushions|slipcover|boucle|fabric-looking|pleated',
 'leather-look':r'smooth (?:upholster|seat)|smooth upholstered',
 'woven-look':r'woven|weav|rattan', 'metal-look':r'metal|silver|gold-tone|fine .*frame|slender dark frame',
 'glass-look':r'clear-looking|translucent|reflective-looking', 'stone-look':r'stone|vein',
 'smooth-finish':r'moulded|glossy|high-gloss'
}
def dims(t,a):
 if t=='sofa': return 'W 280 × D 160 × H 85 cm' if 'chaise' in a else 'W 280 × D 100 × H 80 cm' if 'modul' in a else 'W 180 × D 90 × H 80 cm' if 'compact' in a else 'W 220 × D 95 × H 85 cm'
 if t=='armchair': return 'W 75 × D 85 × H 100 cm' if 'tall' in a or 'wing' in a else 'W 75 × D 85 × H 80 cm'
 if t=='dining-chair': return 'W 50 × D 55 × H 80 cm'
 if t=='dining-table': return 'Ø 120 × H 75 cm' if re.search(r'\bround\b',a) else 'W 120 × D 120 × H 75 cm' if 'square' in a else 'L 180 × W 90 × H 75 cm'
 if t=='coffee-table': return 'Ø 85 × H 40 cm' if 'bowl' in a else 'L 110 × W 60 × H 40 cm'
 if t=='bed': return 'W 175 × L 215 × H 205 cm' if 'four-poster' in a else 'W 175 × L 215 × H 110 cm'
 if t=='bedside-table': return 'Ø 45 × H 50 cm' if 'cylindrical' in a else 'W 50 × D 40 × H 55 cm'
 if t=='bathroom-vanity': return 'W 160 × D 50 × H 85 cm' if 'double-basin' in a else 'W 60 × D 45 × H 85 cm' if 'pedestal' in a else 'W 120 × D 50 × H 85 cm' if re.search('broad|wide',a) else 'W 100 × D 50 × H 85 cm'
 if t=='mirror': return 'Ø 60 cm' if 'small round' in a else 'Ø 80 cm' if re.search(r'\bround\b',a) else 'W 70 × H 170 cm' if re.search('tall|elongated',a) else 'W 100 × H 70 cm' if 'horizontal' in a else 'W 70 × H 100 cm'
 if t=='rug': return 'W 160 × L 230 cm'
 if t=='pendant-light': return 'Fixture: W 100 × D 25 × H 35 cm' if re.search('long|horizontal|crossbar',a) else 'Fixture: Ø 60 × H 50 cm' if re.search('chandelier|ring of',a) else 'Shade: Ø 20 × H 30 cm' if re.search('small|slim|slender',a) else 'Shade: Ø 40 × H 30 cm'
 if t=='wall-light': return 'W 45 × D 20 × H 15 cm' if 'picture' in a else 'W 20 × D 20 × H 45 cm' if re.search('tall|tube',a) else 'W 25 × D 20 × H 30 cm'
 if t=='ceiling-light': return 'Ø 50 × H 30 cm'
 if t=='table-lamp': return 'Ø 25 × H 40 cm'
 if t=='floor-lamp': return 'W 45 × D 45 × H 155 cm'
 if t=='side-table': return 'W 45 × D 35 × H 50 cm' if 'rectangular' in a else 'Ø 45 × H 50 cm'
 if t=='tv-console': return 'W 180 × D 40 × H 55 cm'
 if t=='shelving': return 'W 80 × D 30 × H 180 cm' if re.search('tall|six',a) else 'W 100 × D 35 × H 100 cm'
 if t=='chest-of-drawers': return 'W 80 × D 45 × H 100 cm'
 return {'desk':'W 120 × D 60 × H 75 cm','rocking-chair':'W 70 × D 95 × H 95 cm','ottoman':'W 60 × D 50 × H 40 cm','stool':'Ø 40 × H 45 cm'}[t]
for p in products:
 n=notes[str(p['id'])];a=n['appearance'].lower();t=p['product_type']
 colors=[k for k,rule in color_rules.items() if re.search(rule,a)]
 if not colors: colors=['beige']
 # A generic pale shade is cream unless an explicit hue or wood tone is visible.
 if 'beige' in colors and re.search(r'pale (grey|green|blue|sage|pink|ivory)',a) and not re.search(r'wood|sand|beige|taupe',a): colors.remove('beige')
 materials=[k for k,rule in material_rules.items() if re.search(rule,a)]
 if 'leather-look' in materials and 'upholstery' in materials: materials.remove('upholstery')
 if t=='dining-chair' and re.search(r'slender dark legs|fine dark frame|slim dark legs',a) and 'metal-look' not in materials: materials.append('metal-look')
 if t=='rug': materials=['textile']
 if t=='mirror': materials.insert(0,'mirror')
 if not materials: materials=['smooth-finish']
 n.update(color_groups=colors,material_groups=materials,estimated_dimensions=dims(t,a))
(root/'src/product-enrichment.json').write_text(json.dumps(notes,ensure_ascii=False,indent=2)+'\n')
print('Updated dimensions, palette and visible finishes for',len(products),'products.')
