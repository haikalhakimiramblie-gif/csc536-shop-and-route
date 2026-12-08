"""Copy the current game exports; keep the Blender masters and previous versions untouched."""
from pathlib import Path
import hashlib,json,shutil
HERE=Path(__file__).resolve().parents[1]
GAMES=HERE.parent/'Games'
exports={'shop':'FruitShop_Game_v02.glb','items':'FruitShop_ItemLibrary_v02.glb','manager':'Shop_Manager_Animation_Test.glb','hijab':'Manager_Female_Hijab_Static_v04.glb','female':'Customer_Young_Female_Animated_v01.glb','male':'Customer_Young_Male_Animated_v03.glb','van':'Delivery_Van_Game_v01.glb'}
manifest={}
for key,name in exports.items():
    src,=GAMES.rglob(name); dest=HERE/'assets'/name; dest.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(src,dest)
    sha=lambda p: hashlib.sha256(p.read_bytes()).hexdigest(); assert sha(src)==sha(dest)
    manifest[key]={'url':dest.relative_to(HERE).as_posix(),'source':src.relative_to(GAMES.parent).as_posix(),'sha256':sha(dest)}
(HERE/'assets/manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
for name,rel in {'three.module.js':'three.module.js','three.core.js':'three.core.js','GLTFLoader.js':'addons/loaders/GLTFLoader.js','BufferGeometryUtils.js':'addons/loaders/BufferGeometryUtils.js','OrbitControls.js':'addons/controls/OrbitControls.js'}.items():
    dest=HERE/'vendor'/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(GAMES/'Shop/Source'/name,dest)
print('Verified exports:',', '.join(manifest))
