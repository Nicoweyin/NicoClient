// Mod bundles: hand-picked Modrinth mods that install together with one click.
import { installMod, NoCompatibleVersion } from './modrinth';

export interface Bundle { id: string; name: string; tagline: string; color: string; mods: { id: string; name: string }[] }

export const BUNDLES: Bundle[] = [
  {
    id: 'performance', name: 'Performance', tagline: 'More FPS, faster loading and less memory.', color: '#34c77b',
    mods: [
      { id: 'AANobbMI', name: 'Sodium' }, { id: 'gvQqBUqZ', name: 'Lithium' }, { id: 'uXXizFIs', name: 'FerriteCore' },
      { id: 'NNAgCjsB', name: 'Entity Culling' }, { id: '5ZwdcRci', name: 'ImmediatelyFast' }, { id: 'fQEb0iXm', name: 'Krypton' },
      { id: 'GNxdLCoP', name: 'Cull Leaves' }
    ]
  },
  {
    id: 'shaders', name: 'Shaders & Graphics', tagline: 'Iris shaders, connected textures and dynamic lights.', color: '#4c8dff',
    mods: [
      { id: 'AANobbMI', name: 'Sodium' }, { id: 'YL57xq9U', name: 'Iris Shaders' }, { id: '1IjD5062', name: 'Continuity' },
      { id: 'yBW8D80W', name: 'LambDynamicLights' }
    ]
  },
  {
    id: 'pvp', name: 'PvP', tagline: 'Smooth frames and clearer players for fights.', color: '#ec5fa6',
    mods: [
      { id: 'AANobbMI', name: 'Sodium' }, { id: 'NNAgCjsB', name: 'Entity Culling' }, { id: 'zV5r3pPn', name: '3D Skin Layers' },
      { id: 'MPCX6s5C', name: 'Not Enough Animations' }, { id: 'EsAfCjCV', name: 'AppleSkin' }
    ]
  },
  {
    id: 'survival', name: 'Survival QoL', tagline: 'Minimap, world map, tooltips and inventory comfort.', color: '#f2b84b',
    mods: [
      { id: 'mOgUt4GM', name: 'Mod Menu' }, { id: '1bokaNcj', name: "Xaero's Minimap" }, { id: 'NcUtCpym', name: "Xaero's World Map" },
      { id: 'nvQzSEkH', name: 'Jade' }, { id: 'EsAfCjCV', name: 'AppleSkin' }, { id: 'aC3cM3Vq', name: 'Mouse Tweaks' },
      { id: '2M01OLQq', name: 'Shulker Box Tooltip' }
    ]
  },
  {
    id: 'atmosphere', name: 'Atmosphere', tagline: 'Realistic sound, natural animations and a better debug screen.', color: '#22b8cf',
    mods: [
      { id: 'qyVF9oeo', name: 'Sound Physics Remastered' }, { id: 'MPCX6s5C', name: 'Not Enough Animations' },
      { id: '8shC1gFX', name: 'BetterF3' }, { id: 'mOgUt4GM', name: 'Mod Menu' }
    ]
  }
];

export interface BundleResult { installed: string[]; skipped: { name: string; reason: string }[] }

/** Installs every mod of a bundle that exists for the instance's version; the rest are reported, not fatal. */
export async function installBundle(dir: string, bundleId: unknown, game: string, progress: (text: string, percent: number) => void): Promise<BundleResult> {
  const bundle = BUNDLES.find(item => item.id === bundleId);
  if (!bundle) throw new Error('Unknown bundle.');
  const result: BundleResult = { installed: [], skipped: [] };
  for (let index = 0; index < bundle.mods.length; index++) {
    const mod = bundle.mods[index];
    progress(mod.name, (index / bundle.mods.length) * 100);
    try {
      await installMod(dir, mod.id, (_name, percent) => progress(mod.name, ((index + percent / 100) / bundle.mods.length) * 100), game);
      result.installed.push(mod.name);
    } catch (error) {
      if (error instanceof NoCompatibleVersion) result.skipped.push({ name: mod.name, reason: `not available for ${game} yet` });
      else result.skipped.push({ name: mod.name, reason: error instanceof Error ? error.message : 'failed' });
    }
  }
  progress('Complete', 100);
  return result;
}
