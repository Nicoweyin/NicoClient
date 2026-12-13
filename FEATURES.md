# Feature roadmap

PLAY sets up a NicoClient profile in the official Minecraft Launcher and opens it; the official launcher handles sign-in and starting the game. See `BUILD_STATUS.md` and `TEST_RESULTS.md`.

The separate Fabric project has the HUD modules marked below, Zoom, Low Fire, Fullbright, Reduced Particles, Trajectories, a Right Shift module screen and a draggable HUD editor. "Client test" means it ran in a real Minecraft 1.21.11 client through `gradle runClientGameTest` in a temporary single-player world, with screenshots reviewed by eye. The owner has also played through the official launcher and reported that it works. Multiplayer and long sessions have not been tested systematically. Zoom uses a configurable 2x/4x/8x factor and a rebindable hold key (default C). Fullbright uses configurable ambient-light levels; Trajectories has an optional impact marker. FPS retains its initially unbound separate toggle. Module state, favorites, settings and HUD positions are stored in `config/nicoclient.properties`. Other in-game items below remain planned. See `fabric-mod/LOCAL_TESTING.md` for testing and prediction limitations.

## HUD (15)
1. [x] FPS counter (client test; on by default)
2. [x] CPS counter (displays in client test; real click counting not exercised)
3. [x] Keystrokes (W/A/S/D; client test)
4. [x] Coordinates (client test)
5. [x] Armor HUD (client test)
6. [x] Ping HUD (client test in single-player only)
7. [x] HUD editor for all HUD modules, with layout reset (mouse dragging checked in client test)
8. [x] Clock (client test)
9. [x] Direction indicator (client test)
10. [x] Speed display (client test while standing still only)
11. [x] Biome display (client test)
12. [x] Potion effects display (client test)
13. [x] Held item display (client test)
14. [x] Durability display, as part of Held Item and Armor HUD (client test)
15. [x] Session timer (client test)

## Visuals (12)
16. [x] Zoom (client test)
17. [x] Low fire (client test, compared while burning)
18. [x] No fog (client test, compared on and off)
19. [x] Reduced particles (ordinary particles use Minecraft's minimal setting; loads in client test, effect not compared)
20. [x] Custom crosshair with style, size, gap and color (client test)
21. [x] Fullbright (configurable ambient-light minimum; client test, compared at night)
22. [x] Clear Weather, client-side only (client test, compared in rain)
23. [x] Custom Time, client-side only (client test)
24. [ ] Custom hotbar styling
25. [ ] Custom GUI scale
26. [x] No Hurt Camera (loads in client test; effect not compared)
27. [x] No Vignette (loads in client test; effect not compared)

## Utilities (13)
28. [x] Auto sprint (sprinting while walking forward checked in client test)
29. [x] Toggle sneak, through Minecraft's own option (option change checked in client test)
30. [x] Tool protection, stops mining at a chosen durability left (refusal and release checked in client test)
31. [x] Toggle sprint, through Minecraft's own option (option change checked in client test)
32. [ ] Screenshot shortcut
33. [x] Screenshot notification: a card when a screenshot is saved (game test with F2)
34. [x] Chat timestamps (client test)
35. [x] Chat history extension, 500 to 5000 messages (stored count checked in client test)
36. [x] Waypoint management: save where you stand or mark the looked-at block (colored box), name, recolor, hide and delete in a waypoint screen; markers with distance in the world (client test with real typing and clicks)
37. [x] Copy Coordinates (key press and clipboard checked in client test)
38. [x] Inventory search: a box above inventories and chests dims slots that do not match; Ctrl+F jumps into it, Escape leaves it (game test with real clicks and typing)
39. [x] Item pickup notifications as a movable HUD module (client test with /give; picking items off the ground not exercised)
40. [x] Sound volume shortcut: Quiet Mode turns all game sounds down to 0 to 50% and can have a toggle key (volume math checked in client test; not listened to)

## Client Settings (10)
41. [x] Rounded, animated module menu with a sidebar and the Inter font (opens and closes with Right Shift in client test)
42. [x] Searchable, smoothly scrolling module list with descriptions (typing and scrolling checked in client test)
43. [x] Module categories and filtering (clicking a category checked in client test)
44. [x] Animated module switches (real mouse click checked in client test)
45. [x] Right click any module to configure it (real right click checked in client test; not every setting was exercised)
46. [x] Persistent configuration (save and reload checked in client test)
47. [x] Per-module toggle keys (choosing and pressing a key checked in client test)
48. [x] Theme accent selection (client test)
49. [x] HUD scale settings (client test at 125%)
50. [x] Configuration profiles with PvP, Survival, Performance and Minimal presets, in the game and on the launcher Home page (real clicks in client test and launcher)
51. [x] Server-safe mode: pauses Freelook and Trajectories on public servers, on by default (client test with a simulated server; not tried on a real server)
52. [x] Module rows show a category monogram, their hotkey and why a module is paused; the sidebar shows your face and name (screenshots reviewed)
54. [x] Animated notification cards above the hotbar for hotkeys, waypoints, profiles and Server-safe mode (client test and screenshot)
56. [x] Waypoint menu on its own key (M): add, mark block, rename, recolor, hide, delete, and a switch for all markers (client test with real keys and clicks)
55. [x] HUD editor snaps to screen edges, the middle and other modules with guide lines; Shift for free placement; arrow keys nudge (client test with real mouse and key)
53. [x] The launcher switches quick modules and sets accent color, HUD size and Server-safe mode; a running game follows within two seconds (launcher clicks and client test)

## Additional requested modules (planned)

- Visuals: Trajectories for bow, snowballs, eggs, ender pearls and splash potions with optional impact marker (path draws in client test for a snowball; accuracy not compared with real throws); Block Outline with color and thickness (client test, compared with the vanilla outline). Hit Color (green hurt flash on a pig checked in client test), Clear Water (fog distances and screenshots compared under water), Static FOV (no FOV change while flying, checked in client test) and Freelook on a hold key, default Left Alt (camera switch and turning checked in client test; the test window does not capture the real mouse, so the mouse path was exercised through the same call Minecraft makes). Some servers do not allow Freelook.
- HUD: Server Info (client test in single-player), Day Counter, Light Level, Memory Usage, Reach Display and Combo Counter (real attacks on a pig in client test), Food & Saturation, and Arrow Counter while holding a bow (client test).
- Performance: Dynamic FPS is added (loads in client test; lowering the frame rate while unfocused was not measured). Entity Distance hides entities beyond 16 to 64 blocks, players only when chosen (which entities are hidden checked in client test; the FPS gain was not measured). Smart Animations and Performance Presets remain planned.
- Utility: Death Position writes where you died into chat, can copy it, and after respawning points the way back with an arrow and the distance until you arrive (client test). Auto Reconnect adds a Reconnect button after a disconnect, with an optional countdown (button and countdown checked in client test; a real reconnect to a server was not tested). Inventory Profiles and Screenshot Manager remain planned.
- Cosmetics (only visible to you): 11 capes (Nebula, Flame, Ocean, Nico, Aurora, Sakura, Rainbow, Ice, Gold, Carbon, Lava) on Minecraft's own cape, 7 wings (Angel, Dragon, Neon, Butterfly, Phoenix, Crystal, Bat) with flapping, 4 halos (Gold, Accent, Rainbow, Ice) and 5 particle trails (Hearts, Sparkles, Flames, Notes, Snow), chosen in a Cosmetics screen with a turning 3D preview (clicks, preview and third-person views checked in client test). Particle cosmetics and sharing cosmetics with other players are not implemented.
- Added in 0.5.0 as well: Target HUD, Armor Warning, Tab Ping (milliseconds in the player list) and No Pumpkin (client test; Tab Ping seen in single player only).
- Launcher Cosmetics tab: cards with painted previews of every cape, wing, halo and trail and a combined preview; a click saves the choice into the game settings, and a running game picks it up within two seconds (launcher clicks, saved file and live pickup in the game checked by tests).

## Launcher 0.9 (OneClient-style, not released yet)
- [x] Instances: any stable Fabric version (from Fabric's version list), each with its own folder, mods, resource packs, shaders and worlds. The original NicoClient folder is the main instance and stays where it was. Create, select, rename, recolor, open folder, delete (to the Recycle Bin). Each instance gets its own profile in the official launcher; the NicoClient mod is only added on 1.21.11 (unit tests; create, switch and search checked in the running launcher with an isolated data folder).
- [x] Mod bundles: Performance, Shaders & Graphics, PvP, Survival QoL and Atmosphere install with one click; mods without a build for the instance's version are skipped and listed (unit test; Performance bundle really installed into a 1.20.1 instance with its dependencies).
- [x] Resource packs and Iris shaders from Modrinth with hash-checked downloads, plus a hint to install Iris (a resource pack really installed into a test instance).
- [x] New launcher layout: Instances page with banner cards, "Jump back in" on Home, an instance switcher in the sidebar, and a tabbed Browse page (screenshots reviewed). PLAY through a non-main instance was not tried with the real official launcher.
- [x] Modpacks: browse Fabric modpacks on Modrinth and install one as a new instance, or import a .mrpack file (button or drag and drop). Files are checked against their SHA-512, only come from the hosts the format allows, and cannot be written outside the instance; Forge, NeoForge and Quilt packs are refused with a message (unit tests; Fabulously Optimized really installed with 49 mods).
- [x] Duplicate an instance (mods, config, packs and worlds), and Update all for the installed mods (duplicate checked in the running launcher).
- [x] RAM per instance (Auto, 2 to 16 GB, limited by the PC's memory): PLAY writes only the -Xmx part of the profile's Java arguments in the official launcher and keeps any other arguments (unit tests; dialog checked in the running launcher).
- [x] Screenshots page: all screenshots of every instance, newest first, filter by instance, a large view with arrow keys, copy to clipboard, show in folder and delete to the Recycle Bin (unit tests; gallery, large view and copy checked in the running launcher).
- [x] Zoom: scroll while holding the zoom key to zoom further in or out; the hotbar slot stays (game test).
- [x] Compact Chat: the same message in a row stacks as one line with (x2), (x3); a message in between starts a new count (game test).
- [x] Scoreboard module: hides the red score numbers, or the whole sidebar (game test screenshot).
- [x] Item Counter HUD: totems, ender pearls, golden apples, XP bottles and blocks you carry, each can be turned off (game test).
- [x] Low Health Warning: a pulsing red glow at the screen edges at 2, 3 or 4 hearts, stronger the lower you are (game test screenshot).
- [x] Totem Pop Counter: a chat line when a player pops a totem, with the count since their last death, and the count in the Target HUD (game test).
- [x] Durability Numbers: uses left on each tool in the hotbar, green, yellow or red; optionally only below 25% (game test).
- [x] Crash helper: after a crash, Home says in plain words what went wrong (missing mod, out of memory, broken mod, graphics driver, Java) with a button to fix it or open the report (unit tests; card checked in the running launcher).
