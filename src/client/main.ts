import { monsterDefense } from '../server/defense-rules';
import { CAMPS, FIELD, POINT, RADIUS, SIDES } from '../server/battlefield';
import { arenaName, duelRecordText, inDuel, isDuelMap, type DuelCall, type DuelStatus } from '../server/duel-rules';
import { dungeonNote } from '../server/drops';
import { fieldHud } from './battlefield';
import { mountDuelHud } from './duel';
import { ACTIVITY_SPOTS, ACTIVITY_REACH, encounterAt, inReach, type Activity, type ActivitySpot } from '../server/activity-spots';
import type { FarmSpot } from './interact';
import { gameAudio } from './game-audio';
import { combatCue } from './combat-audio';
import { donateOpen } from './donate/status';
import { noticeReceiver, type EconomyNotice } from './economy-notices';
import Phaser from 'phaser';
import { Client, Room, Callbacks } from '@colyseus/sdk';
import { mountLoading } from './loading-screen';
import { FileShares, SHOW_DELAY_MS } from './loading-gate';
import { GroundTiles } from './ground-tiles';
import { groundColour, makeTextures, themeOf } from './sprites';
import type { ChannelEntry } from '../server/map-channels';
import { call, logReport, me as loadMe, mountPanel, runAction, type Ask, type Report } from './panel';
import { mountFullscreen } from './fullscreen';
import { localWorld, mountClusterPicker } from './cluster-picker';
import { mountHeroPreview } from './hero-preview';
import { mountHud, weaponIcons } from './hud';
import { KEY_ACTIONS, byDevice, isTouch, onDevice } from './keys';
import { TALK_REACH, decideInteract } from './interact';
import { OnboardingTracker, type OnboardingPayload, type StepChange } from './onboarding';
import type { OnboardingStep } from '../server/onboarding-rules';
import { HeldKeys } from './held-keys';
import { PlayerPress, figuresAt, menuFor, type Figure, type MenuAction } from './player-menu';
import { box, dot, makeShapes, ring } from './shapes';
import { SteeringFinger, WalkTarget, isWalkClick, pageToMap, type Point } from './walk-target';
import { spreadTags, type Memory, type Tag } from './labels';
import { monsterLook, monsterTexKey } from './monster-tex';
import { drawMarks, kindLine, lookOf as monsterColours, markKey, signOf } from './monster-marks';
import { bodyOf, COUNTER_WINDOW_MS, sizeOf } from '../server/monster-kinds';
import { isTower } from '../server/tower-rules';
import { isTribulation } from '../server/tribulation-rules';
import { artUrl, hasArtFile } from './repo-art';
import { Atlases, COMMON } from './atlas';
import { TextureStore } from './texture-store';
import { REGIONS, atlasOfMap } from './region';
import { SelfBody, type Outfit } from './pose-guard';
import { Animator, GOLD, type Act, type Chore } from './animator';
import { V4Preview } from './v4-preview';
import { BLOW_MS, BOSS_SLOW, beatOf, beatTime, clipMs, type Beat, type Pose } from './poses';
import { composeFrame } from './dressing';
import { dressedKey, readDressed, treasureFor, wingsFor, type Dir } from './wardrobe';
import { figureCode, isRare, itemsOf, parseLook } from '../server/fashion-rules';
import { WorldLighting, type Actor, type Pond } from './lighting';
import { SEASON_DRIFT } from './daylight';
import { VillageView, type Body } from './village-view';
import { WEATHER_TINT, WeatherView } from './weather-view';
import { FAR, layer, slide } from './parallax';
import { WorldTime } from './world-time';
import { WORLD_BOSS, WORLD_BOSS_ID, bossTurn, minutesUntil } from '../server/world-boss';
import { NIGHT_HERB } from '../server/world-events';
import { WEATHER_NAMES } from '../server/weather';
import { NEIGHBOURS, housesAwake, placeOf, whereIs } from '../server/village-life';
import { FarmView, type FarmAction } from './farm';
import { FARM_MAP, baseMap } from '../server/farm-rules';
import { canTake, hasGate } from '../server/passages';
import { headFor, nearestGround, walk } from '../server/terrain';
import { mapSize, VILLAGE_SPAWN, walkArea } from '../server/map-size';
import { DUNGEON, MONSTERS, MONSTER_CAMPS } from '../server/world';
import { SCENERY } from '../server/scenery';
import { BOSS_FX, FIGURE_SCALE, FOOT, HIT_FX, figureOriginY, depthAt, monsterDepth, flightAngle, flightArt, flightMs, fromGround, handAt, hitFx, RELEASE_MS, spellFrames, standFrame } from './fx';
import { MOUNT_ART, lookOfSpeaker, npcArt } from './looks';
import { daoAnhName } from '../server/dao-anh';
import { StoryReader, type StoryInfo } from './story-reader';
import { linesFor, SCENES, type Line } from './story-lines';
import { NpcNavigator, nextNpcFor, type NextNpcTarget } from './npc-nav';
import { warmPortraits } from './portraits';
import { addAccents } from './accents';
import { Ambient, treeSway } from './motion';
import { cull, IDLE_TWEEN } from './offscreen';
import { SkillFx, WARN_EDGE_DEPTH, type Cast } from './skill-fx';
import { CLEAR, castInView, clearPeople, crowdStep, inView, otherLook, otherPlan, touchPoint, type Neighbour, type OtherLook, type Step } from './crowd-view';
import { CrowdLayers, type Band } from './crowd-layers';
import { TribulationFx } from './tribulation-fx';
import { maskPlayer } from './tribulation';
import { HEAL_LEAD, spellSpot } from './skill-frames';
import { playSpell, type Spell } from './spell-art';
import { CAMERA_ZOOM, ELEMENTS, EffectBudget, LEVELS, elementOf, planFor, shouldZoomOnCast, tierOf, type Level, type Plan } from './skill-tiers';
import { hitBy, poseTime, pushOf, stops } from './hit-stop';
import { SmokeField } from './skill-smoke';
import { UltBeat, dimFor, dims, type Blow } from './ult-beat';
import village from './village.json';
import { BOSS_SHOT, COOLDOWN_MS, MONSTER_STEP_MS, NPC_SAFE_COMBAT_MS, NPC_SAFE_RADIUS, NPC_TALK_RANGE, SKILLS, SKILL_STATS, huntText, seasonAt, staffHealTargets, tribulationReady } from '../server/rules';
import { stageOf } from '../server/skill-growth-rules';
import { tierNotice } from './skill-panel';
import { castStats } from '../server/cast-rules';
import { autoSkills, type HitTier } from '../server/damage-rules';
import { AutoFarm, AutoStrike, huntSites, guideTarget, STOP_TEXT, clockText, loadSettings, stopReason, type StopReason } from './auto-farm';
import { arrivalWarning, gateAdvice, placeAdvice } from './realm-advice';
import { isBelow, realmOfLevel, realmOfMap } from '../server/stats';
import { mapPoint, sketch, type Thing } from './map-sketch';
import { MapFade } from './map-fade';
import { LOGIN_ZOOM, MAX_VIEW_W, VIEW_H, fixedView, sharpness, viewWidth, ZOOM_LEVELS, zoomLevel } from './view';
import type { VfxMessage } from '../server/vfx';
import type { MeterHit } from './damage-meter';
import { burstOf, type TicksMessage } from '../server/damage-over-time';
import { skillArea, strikeZone } from '../server/skill-area';
import { canOpenDomain, inOwnDomain } from '../server/domain-rules';
import { dripWounds, markWounds, tickText, woundColour, woundLabel } from './wound-view';
import { hitStyle } from './damage-text';
import { isOwnVfx, vfxMonster, vfxPlayer } from './vfx-lookup';

// The sign-in form keeps its donate link hidden until the server says the page is open.
void donateOpen().then(open => { document.querySelector<HTMLElement>('.ung-ho')!.hidden = !open; });

const HUNT_SITES = huntSites(MONSTERS, MONSTER_CAMPS);
const GROUNDS = new Set(['sect', 'battlefield', 'sea', 'chutuoc', 'tuyetvuc', 'thienvan', 'lathien', 'dongphugioi', 'tiencuong', 'dapthien', 'nongtrai']); // painted by design/dung-nen.py, the farm by pixel-art/nong-trai/build.py
const MAP_NAMES: Record<string,string> = { village:'Sương Khẩu', sect:'Thiên Phong Sơn', battlefield:'Xích Sa Mạc', sea:'Huyết Nham Hiệp', chutuoc:'Thiên Công Thành', tuyetvuc:'Bắc Cương', thienvan:'Vạn Tượng Thành', lathien:'Diêu Quang Mộng Cảnh', dongphugioi:'Thái Hằng Di Chỉ', tiencuong:'Vạn Linh Cốc', dapthien:'Vực Khởi Nguyên', nongtrai:'Nông Trại' }; // same as MAPS in world.ts
// 12 Đạo Ảnh: anim-<anim>-{down,left,right,up}-{0..3} khung đi, cast-<cast>-{attack,cast,meditate,life}-{0..3}
// `name` is the save key, not the text on screen: see daoAnhName().
const DAO_ANH_FORMS = [
  { name:'Lâm Nghịch', anim:'lamnghich', cast:'lamnghich' }, { name:'Uyển Nhi', anim:'uyennhi', cast:'uyennhi' },
  { name:'Nam Cung Liệt', anim:'namcung', cast:'namcung' }, { name:'Điệp Vũ', anim:'diepv', cast:'diepv' },
  { name:'Thanh Lôi', anim:'thanhthuy2', cast:'thanhthuy' }, { name:'Cự Nham', anim:'thacsen', cast:'thacsen' },
  { name:'Thiên Cơ Tử', anim:'thienco', cast:'thienco' }, { name:'Ảnh Vô Tung', anim:'donthien2', cast:'donthien' },
  { name:'Kim Giáp Hầu', anim:'langhau', cast:'langhau' }, { name:'Tuyết Vũ Dao', anim:'tuyetvu', cast:'tuyetvu' },
  { name:'Bạch Kiếm Sinh', anim:'chudat2', cast:'chudat' }, { name:'Tử Mị Nhi', anim:'liumy', cast:'liumy' },
];
// texture chỉ có bản procedural trong sprites.ts, không có file assets/<key>.png -> không lazy-load
const PROCEDURAL_ONLY = new Set(['aura', 'artifact-orb', 'fx-fireball', 'fx-arrow', 'fx-spear', 'fx-ink', 'tree-autumn']);
const overview = (map: string) => `ground-tiles/${map}/overview`;
const streamed = (map: string) => hasArtFile(overview(map));
const sharp = () => sharpness(window.innerWidth, window.innerHeight, window.devicePixelRatio, window.matchMedia('(pointer: coarse)').matches, screenView());
const ZOOM_KEY = 'cuutieu-zoom';
let level = zoomLevel(localStorage.getItem(ZOOM_KEY)), ZOOM: number = ZOOM_LEVELS[level].zoom, mapWidth = 1600;
const screenView = () => viewWidth(window.innerWidth, window.innerHeight, ZOOM, mapWidth);
/** The size of the canvas in pixels. */
const canvasSize = () => {
  const width = Math.round(screenView() * sharp());
  // Crop vertically once a short landscape phone reaches the map or server width limit.
  const height = Math.round(Math.min(VIEW_H * sharp(), width * window.innerHeight / window.innerWidth));
  return { width, height };
};
const FLAT = new Set(['tree4-7', 'tree3-11']); // lotus leaves lie on the water and cast nothing
const WING_TINT: Record<string, number> = { 'Hỏa Diễm Chi Dực': 0xffa060, 'Thất Thải Tiên Dực': 0xffb0f0 }; // the flying sword of the others keeps its own blue
const CHORES: [RegExp, Chore][] = [[/\/gather\/fish/, 'fish'], [/\/(cave|farm)\/plant|\/farm\/(water|fertilize)/, 'plant'], [/\/gather\/herb|\/(cave|farm)\/harvest|\/animal\/collect/, 'pick'], [/\/alchemy\/craft/, 'brew']];
const CHORE_MS: Record<Chore, number> = { fish: 2600, plant: 1100, pick: 950, brew: 1700 };
const FLOATS = new Set(['mob-butterfly', 'mob4-ghost-8']); // these have no feet on the ground
const GLIDE_MS = MONSTER_STEP_MS * 1.3; // the client spreads each step of a monster over a little more than its time, so a late one leaves no pause
const TYPE = { fontFamily: '"Alegreya Sans"', fontStyle: '500', resolution: 1 }; // the resolution follows the canvas; given at birth, a text is drawn and uploaded once and not twice
function fitText(o: Phaser.GameObjects.Text) {
  TYPE.resolution = sharp() * ZOOM;
  if (o.style.resolution !== TYPE.resolution) o.setResolution(TYPE.resolution);
}
/** Said out loud for every container that appears in numbers. Without it a container follows the blend mode of whatever was drawn before it: after one glowing picture, each figure of a crowd switches back for itself and ends a batch (#590). Its children cannot glow then. */
const PLAIN = Phaser.BlendModes.NORMAL;
const TAG_DEPTH = 8.4; // just under the names of people and gates (8.5), above roofs and the light layer (8)
const TAG_TOP = -63, TAG_BOTTOM = -14; // a monster's name, bar and numbers, measured from its centre
const HIT_TEXT_Y = -43; // lower edge of the damage number, just above the health bar
const EFFECTS_KEY = 'cuutieu-hieu-ung';
const loading = mountLoading();
let entryParts = (): number[] => [0]; // the scene fills it in once Phaser has made it
const ENTERING = 'Đang vào tiên cảnh…';
const placeName = (map: string) => map === FIELD ? 'Huyết Sa Chiến Trường' : isDuelMap(map) ? 'Vấn Kiếm Đài' : MAP_NAMES[baseMap(map)] || (isTower(map) ? 'Tháp Thử Thách' : isTribulation(map) ? 'Thiên Kiếp' : map.startsWith('bicanh:') ? 'Bí Cảnh' : map);
const lastTribulationNote = (m: { success: boolean; realm: string; cultivation: number }) => {
  window.dispatchEvent(new CustomEvent('cuutieu-api-success', { detail: { path: '/api/progression/tribulation', data: m } }));
};
/** Covers the world from the sign-in until connect() knows where we are. */
const coverEntry = () => loading.open(ENTERING, () => entryParts(), { patient: true });
window.addEventListener('cuutieu-login', coverEntry);
window.addEventListener('cuutieu-join-error', () => loading.close());
window.addEventListener('cuutieu-stale', () => loading.close());
if ((window as any).__auth) coverEntry(); // signed in before this module ran
const savedEffects = (): Level => LEVELS.find(l => l.id === localStorage.getItem(EFFECTS_KEY))?.id ?? 'auto';
const v4 = new V4Preview();
const hasShownTexture = (list: Phaser.GameObjects.GameObject[], texKey: string): boolean => {
  for (const o of list as any[]) {
    if (o.list) { if (hasShownTexture(o.list, texKey)) return true; }
    else if (o.texture?.key === texKey) return true;
  }
  return false;
};

class WorldScene extends Phaser.Scene {
  room?: Room;
  sprites = new Map<string, Phaser.GameObjects.Container>();
  worldObjects: Phaser.GameObjects.GameObject[] = [];
  heldKeys = new HeldKeys(); walk = new WalkTarget(); finger = new SteeringFinger(); press = new PlayerPress(); walkMark?: Phaser.GameObjects.Ellipse;
  npcNav = new NpcNavigator(); pendingNextNpc?: NextNpcTarget;
  hud!: ReturnType<typeof mountHud>;
  /** `bossJoined`: the appearance (BossTurn.at) of the world boss we have hit, `lastSkillAt`: scene time of the last skill sent. */
  private attackers = new WeakMap<object, number>();
  autoStrike = new AutoStrike(); bossJoined = 0; lastSkillAt = 0; dropped = false;
  autoFarm?: AutoFarm; nextAutoDraw = 0; pills?: number; lighting = new WorldLighting(this);
  atlases = new Atlases(this);
  art = new TextureStore(this.atlases, {
    exists: texKey => this.textures.exists(texKey),
    remove: texKey => { if (this.textures.exists(texKey)) this.textures.remove(texKey); },
    isLoading: () => this.load.isLoading(),
    startLoad: () => this.load.start(),
    loadImage: (texKey, url) => this.load.image(texKey, url),
    sew: async key => {
      const canvas = await composeFrame(key);
      if (!this.textures.exists(key)) { // on a sheet whose sides are powers of two: only those get mipmaps, and without them the figure looks jagged
        const sheet = document.createElement('canvas'), side = (n: number) => 2 ** Math.ceil(Math.log2(n)); sheet.width = side(canvas.width); sheet.height = side(canvas.height);
        sheet.getContext('2d')!.drawImage(canvas, 0, 0);
        const tex = this.textures.addCanvas(key, sheet)!; tex.get().setSize(canvas.width, canvas.height);
        tex.getSourceImage = () => canvas; // the animator bends the figure alone
      }
    },
    isShown: texKey => hasShownTexture(this.children.getAll(), texKey),
    urlOf: artUrl,
    hasFile: hasArtFile,
  }, {
    proceduralOnly: PROCEDURAL_ONLY,
    failed: ['nen/cave'], // the cave's ground is V4 only
    villageGround: [overview('village')],
    originY: figureOriginY,
    atlasOfMap,
    dressedOf: readDressed,
  });
  /** What we see ourselves in, and the state of our own body. */
  selfBody = new SelfBody();
  tagMemory: Memory = new Map(); nextTagLayout = 0;
  monsterViews = new Map<string, any>();
  damageMeter?: (v: Omit<MeterHit, 'at'>) => void; // only with ?dps=1
  private duel?: ReturnType<typeof mountDuelHud>;
  lastHitByMonster = new Map<string, { fromMe: boolean; at: number; landAt: number }>(); // đòn gần nhất lên từng quái (theo vfx), landAt: lúc đạn chạm
  lastMoveAt = 0; pendingSyncState = false;
  private storyReader = new StoryReader();
  storyInfo?: StoryInfo;
  panel!: ReturnType<typeof mountPanel>;
  animator = new Animator(this, v4); idlers: { img: Phaser.GameObjects.Image; art: string; from: number }[] = []; nextBreath = 0;
  life = new VillageView(this); sky = new WeatherView(this); clock = new WorldTime(); bodies = new Map<string, Body>(); // bodies: people of the room by id
  mapFade = new MapFade(); fadeCurtain?: Phaser.GameObjects.Rectangle; fadeRun = 0; fadeCollecting = false;
  farm = new FarmView(this); farmBusy = false; loginBg = false; loginAt = { ms: 0, now: 0 }; // loginAt: the moment the login backdrop shows, held with reduced motion
  pos = { x: 0, y: 0 }; posMap = ''; nextSendAt = 0; // vị trí dự đoán phía client của chính mình, server vẫn quyết định
  /** The open menu of another player: those under the press, the one chosen, and the press on the page. */
  person?: { ids: string[]; id: string; info: boolean; at: Point };
  dialogueProtectionUntil = 0;
  manualCombatUntil = 0;
  dialogueNpcId = ''; pillBusy = false; nextPromptCheck = 0;
  onboarding = new OnboardingTracker(
    payload => this.persistOnboarding(payload),
    {
      store: () => { try { return localStorage; } catch { return undefined; } },
      onReconcile: () => { this.lastOnboardingKey = ''; this.refreshOnboarding(); },
    },
  );
  panelOpen = false; panelView = ''; lastOnboardingKey = '';
  guideRing?: Phaser.GameObjects.Ellipse; guideArrow?: Phaser.GameObjects.Triangle;
  fileShares = new FileShares();
  private tiledMap = '';
  private tiles = new GroundTiles<HTMLImageElement>({
    open: tile => {
      const image = new Image();
      image.fetchPriority = tile.visible ? 'high' : 'low';
      image.src = artUrl(`ground-tiles/${tile.key}`);
      return image;
    },
    show: (tile, image) => {
      const key = `ground-tiles/${tile.key}`;
      const texture = this.textures.addImage(key, image);
      texture?.setFilter(Phaser.Textures.FilterMode.LINEAR); // whole tiles would get mipmaps and the cut ones at the edges not: they must look alike
      texture?.setWrap(Phaser.Textures.WrapMode.CLAMP_TO_EDGE); // Phaser repeats sheets of this size: the far side of the tile would show as a line along the seam
      const sprite = this.add.image(tile.x, tile.y, key).setOrigin(0).setDepth(-3);
      return () => { sprite.destroy(); this.textures.remove(key); };
    },
  });
  /** Map backgrounds cut by design/ground-tiles.ts. Only the tiles around the camera are kept. */
  private syncTiles(centre: Point) {
    if (this.tiledMap) this.tiles.follow(this.tiledMap, mapSize(this.tiledMap), this.cameras.main, centre);
  }
  private leaveTiles() {
    this.tiledMap = '';
    this.tiles.clear();
  }
  private atlasParts(group: string): number[] {
    if (!this.atlases.has(group)) return [];
    return this.atlases.pages(group).map(([page]) => this.fileShares.of(page, this.art.isAtlasBroken(group) || this.textures.exists(page)));
  }
  /** Before the map is known: the shared atlas, and room in the bar for what comes after. */
  entryParts(): number[] { return [...this.atlasParts(COMMON), 0, 0, 0]; }
  /** Painted ground of a map; a cave is laid with tiles. */
  private groundsOf(map: string): string[] {
    if (streamed(map)) return [overview(map)];
    const theme = themeOf(map);
    return [theme === 'cave' ? 'tile-wood' : `nen/${GROUNDS.has(theme) ? theme : 'lathien'}`];
  }
  /** What a map needs before it is worth looking at. */
  private mapParts(map: string): number[] {
    return [
      ...this.atlasParts(COMMON), ...this.atlasParts(atlasOfMap(map)), ...this.tiles.parts,
      ...this.groundsOf(map).map(key => this.fileShares.of(key, this.art.hasOrFailed(key))),
      ...baseMap(map) === FARM_MAP ? [this.farm.built ? 1 : 0] : [],
    ];
  }
  /** Asks for what the map needs, so that nothing waits for a picture nobody has asked for. */
  private fetchMap(map: string) {
    for (const key of this.groundsOf(map)) this.art.ensure(key);
    this.art.flush();
    return { title: `Đang vào ${placeName(map)}…`, parts: () => this.mapParts(map) };
  }
  preload() {
    entryParts = () => this.entryParts();
    this.load.on('fileprogress', (file: any, share: number) => this.fileShares.note(file.key, share));
    // Only the shared atlas (players, gates). Everything else loads on demand through ensureTexture()/lazyImg(), mostly as the atlas of the current map.
    this.load.on('filecomplete', (key: string) => { this.art.onFileLoaded(key); this.fileShares.settle(key); });
    this.load.on('loaderror', (file: any) => { this.fileShares.settle(file.key); this.art.onFileError(file.key); });
    this.art.preload(COMMON);
  }
  ensureTexture(key: string, cb?: (texKey: string) => void) { this.art.ensure(key, cb); }
  /** Drops the frames of a look nobody here wears any more: about 0.5 MB each, up to 16 for a look. */
  unsew(code: string) {
    const worn = !this.room || [...(this.room.state as any).players.values()].some((p: any) => figureCode(p.look, p.weapon) === code);
    if (!this.art.unsew(code, worn)) this.time.delayedCall(500, () => this.unsew(code));
  }
  /** Frees the art of the map we just left. Runs after its objects are gone and before the new ones ask for theirs. */
  switchAtlas(map: string) {
    const { width, height } = mapSize(map);
    this.cameras.main.setBounds(0, 0, width, height);
    mapWidth = width; this.fitCanvas(); // a narrow map limits how wide the view may be
    if (streamed(map)) {
      const centre = this.loginBg ? VILLAGE_SPAWN : this.self();
      this.tiledMap = map;
      this.cameras.main.setBackgroundColor(groundColour(map)).centerOn(centre.x, centre.y);
      this.syncTiles(centre);
      if (!this.tiles.ready) this.mapFade.watch(this.fadeRun, '__tiles__');
    } else {
      this.leaveTiles();
      this.cameras.main.setBackgroundColor('#183826');
    }
    if (atlasOfMap(map) === this.art.map) return;
    v4.leave(this);
    for (const v of this.monsterViews.values()) { v.img.setTexture('__clear'); v.mobKey = ''; } // syncMonster() dresses those who live here
    this.smoke.drop(this.art.switchMap(map));
  }
  // add.image có lazy-load: hiện placeholder (procedural nếu có, không thì trong suốt), tải xong tự refresh
  /** An image that shows `key` as soon as it is loaded. The name stays with it as data, for the drawn map. */
  lazyImg(x: number, y: number, key: string): Phaser.GameObjects.Image { return this.lazyArt(x, y, key).setData('art', key); }
  private lazyArt(x: number, y: number, key: string): Phaser.GameObjects.Image {
    if (!this.textures.exists('__clear')) this.textures.createCanvas('__clear', 2, 2);
    const ready = this.art.get(key);
    if (ready || this.art.isProceduralOnly(key)) return this.add.image(x, y, ready || key);
    const img = this.add.image(x, y, this.textures.exists(key) ? key : '__clear');
    let dw = 0, dh = 0; // ghi nhớ displaySize để khôi phục sau khi đổi texture (scale thì Phaser tự giữ)
    const origSDS = img.setDisplaySize.bind(img), origSS = img.setScale.bind(img);
    (img as any).setDisplaySize = (w: number, h: number) => { dw = w; dh = h; return origSDS(w, h); };
    (img as any).setScale = (sx: number, sy?: number) => { dw = 0; dh = 0; return origSS(sx, sy); };
    const watch = this.fadeCollecting && !this.art.hasFailed(key);
    const runId = this.fadeRun;
    if (watch) this.mapFade.watch(runId, key);
    this.art.ensure(key, texKey => {
      if (watch) this.mapFade.done(runId, key, performance.now());
      if (!img.active || this.art.hasFailed(key)) return;
      img.setTexture(texKey);
      if (dw) origSDS(dw, dh);
    });
    return img;
  }
  // đổi texture cho ảnh đang sống (thân nhân vật/mặt nộ): chưa tải xong thì giữ khung cũ, xong mới refresh
  applyTexture(img: Phaser.GameObjects.Image, key: string, scale?: number) { this.art.apply(img, key, scale); }
  create() {
    for (const event of ['pointerdown', 'touchend', 'keydown']) {
      window.addEventListener(event, () => gameAudio.unlock(), { capture: true, passive: true });
    }
    // A query of its own: the browser skips `change` on a list whose `matches` was already read, and update() reads reducedMotion all the time.
    this.ambient.follow(window.matchMedia(this.reducedMotion.media));
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, () => { v4.sweep(this); cull(this.worldObjects, this.cameras.main, this.ambient.calm); this.crowdLayers.cull(this.cameras.main, this.ambient.calm); });
    makeTextures(this); // procedural fallback; hand-drawn assets loaded in preload keep their keys
    if (!this.textures.exists('__clear')) this.textures.createCanvas('__clear', 2, 2);
    this.load.on('complete', () => this.art.flush()); // nạp tiếp các asset lazy xếp hàng trong lúc loader bận
    this.ensureTexture('fx-slash'); // the effects atlas, before the first fight
    this.cameras.main.setBackgroundColor('#183826');
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (o: Phaser.GameObjects.GameObject) => { if (o instanceof Phaser.GameObjects.Text) fitText(o); });
    this.heldKeys.listen(window, document);
    // On the canvas itself, so a click that lands on the HUD, a panel or the chat never gets here.
    const { canvas } = this.game;
    canvas.addEventListener('pointerdown', e => {
      if (!isWalkClick(e)) return;
      if (e.pointerType !== 'mouse') (document.activeElement as HTMLElement | null)?.blur(); // puts the keyboard of the chat away
      const at = { x: e.clientX, y: e.clientY }, now = performance.now(), hit = this.playersUnder(at, e.pointerType !== 'mouse');
      this.closePerson();
      if (this.chestMarker?.active && this.self()?.dungeonChestState === 'ready') {
        const point = pageToMap(at, canvas.getBoundingClientRect(), this.cameras.main.worldView);
        if (this.chestMarker.getBounds().contains(point.x, point.y)) { this.act('interact'); return; }
      }
      this.finger.down(e, now); this.press.down(e, hit, now);
      if (!hit.length) { this.cancelNpcNav(); this.walkTo(at); }
    });
    canvas.addEventListener('pointermove', e => { this.finger.move(e); this.press.move(e); });
    canvas.addEventListener('pointercancel', e => { this.finger.up(e); this.press.up(e); });
    canvas.addEventListener('pointerup', e => {
      this.finger.up(e);
      const ids = this.press.up(e); if (!ids) return;
      this.person = { ids, id: ids.length === 1 ? ids[0] : '', info: false, at: { x: e.clientX, y: e.clientY } };
      this.drawPerson();
    });
    this.hud = mountHud(action => this.act(action));
    this.hud.onPersonClose(() => this.closePerson());
    this.skillFx.onWarnings = on => { if (on) this.beat.stop(); this.hud.warning(on); };
    const paper = document.getElementById('lon') as HTMLCanvasElement;
    paper.addEventListener('click', e => {
      const me = (this.room?.state as any)?.players.get(this.room!.sessionId);
      if (!me || me.hp <= 0 || !this.room!.connection.isOpen) return;
      const box = paper.getBoundingClientRect();
      const point = mapPoint(paper.width, paper.height, mapSize(me.map),
        (e.clientX - box.left) * paper.width / box.width, (e.clientY - box.top) * paper.height / box.height);
      if (!point) return;
      this.hud.toggleMap(false);
      this.finger.drop();
      this.cancelNpcNav();
      this.walkOnMap(me.map, point);
    });
    if (new URLSearchParams(location.search).get('dps') === '1') {
      void import('./damage-meter-panel').then(m => { this.damageMeter = m.mountDamageMeter(); }, () => this.showToast('Không tải được bảng đo sát thương, hãy tải lại trang'));
    }
    this.panel = mountPanel(() => (this.room?.state as any)?.players.get(this.room!.sessionId)?.spiritStones ?? 0, (action, ask) => this.act(action, ask), (type, payload, ask) => this.ask(type, payload, ask), () => (this.room?.state as any)?.players.get(this.room!.sessionId));
    for (const [key, action] of Object.entries(KEY_ACTIONS)) // holding a key repeats attacks only, never a toggle or a pill
      this.input.keyboard!.on('keydown-' + key, (e: KeyboardEvent) => { if (!e.repeat || action in COOLDOWN_MS) this.act(action); });
    this.updateQuestTracker();
    // API call thành công từ bảng Nhiều hơn hoặc HUD -> syncState để room nạp lại Linh Thạch/tu vi từ DB;
    // câu cá, trồng, hái, luyện đan thì diễn hành động đời sống
    window.addEventListener('cuutieu-api-success', (e: any) => {
      if (this.room) this.room.send('syncState'); else this.pendingSyncState = true;
      const path = String(e.detail?.path || '');
      if (path === '/api/life/alchemy/use') this.advanceOnboarding('pill');
      const chore = CHORES.find(([re]) => re.test(path))?.[1]; if (chore) this.doChore(chore);
      this.farm.apply(e.detail.data);
      if (path.includes('/farm/') && e.detail.data?.message) this.showToast(e.detail.data.message);
      void this.fetchStory(); void this.countPills(); // chính tuyến và túi đồ có thể vừa đổi
    });
    window.addEventListener('cuutieu-activity', (e: any) => this.visitActivity(e.detail));
    window.addEventListener('cuutieu-goto-npc', (e: any) => {
      if (e.detail) this.startNpcNav(e.detail as NextNpcTarget);
    });
    window.addEventListener('cuutieu-panel-view', (e: any) => {
      const { view, open } = e.detail ?? {};
      this.panelOpen = !!open;
      this.panelView = open ? String(view ?? '') : '';
      if (open && view === 'Túi đồ') this.advanceOnboarding('bag');
      else if (open && view === 'Tu luyện') this.advanceOnboarding('realm');
      else this.refreshOnboarding();
    });
    onDevice(() => { this.lastOnboardingKey = ''; this.refreshOnboarding(); });
    makeShapes(this); this.lighting.create();
    this.createFadeCurtain();
    this.startTimers();
    this.enterLoginBg();
    window.addEventListener('cuutieu-tribulation', (e: any) => { e.detail.shown = this.tribulation.run(e.detail.answer); });
    // Result of a live trial: the room owns success or failure.
    window.addEventListener('cuutieu-chat', (e: any) => this.room?.send('chat', e.detail));
    window.addEventListener('cuutieu-logout', () => void this.leaveWorld());
    window.addEventListener('online', () => this.onboarding.retryPending());
    window.addEventListener('resize', () => this.fitCanvas());
    const zoomButton = document.getElementById('zoom') as HTMLButtonElement;
    const paintZoom = () => { const text = `Tầm nhìn: ${ZOOM_LEVELS[level].name}. Bấm để đổi`; zoomButton.title = text; zoomButton.setAttribute('aria-label', text); };
    zoomButton.addEventListener('click', () => {
      level = (level + 1) % ZOOM_LEVELS.length; ZOOM = ZOOM_LEVELS[level].zoom;
      localStorage.setItem(ZOOM_KEY, ZOOM_LEVELS[level].name); paintZoom(); this.fitCanvas(true);
    });
    paintZoom();
    void this.connect();
  }
  /** The window changed: the same spot stays in the middle, drawn with the pixels of the new size. */
  private fitCanvas(rezoomed = false) {
    const { width, height } = canvasSize(); if (!rezoomed && width === this.scale.width && height === this.scale.height) return;
    const cam = this.cameras.main, { x, y } = cam.midPoint;
    this.scale.setGameSize(width, height);
    this.setZoom(this.zoomState.value); cam.centerOn(x, y);
    const sharpen = (list: Phaser.GameObjects.GameObject[]) => { for (const o of list) if (o instanceof Phaser.GameObjects.Text) fitText(o); else if (o instanceof Phaser.GameObjects.Container) sharpen(o.list); };
    sharpen(this.children.getAll());
  }
  /** The other players drawn under a point of the page. */
  playersUnder(page: Point, finger: boolean): string[] {
    if (!this.room || inDuel(this.self())) return []; // in a duel a press on the opponent is a step, not a menu
    const box = this.game.canvas.getBoundingClientRect(), view = this.cameras.main.worldView, figures: Figure[] = [];
    this.sprites.forEach((c: any, id) => { if (id !== this.room!.sessionId && c.visible) figures.push({ id, x: c.x, y: c.y, lift: c.lift }); });
    return figuresAt(pageToMap(page, box, view), figures, box.width / view.width, finger);
  }
  private drawDuel() {
    const me = this.self(); if (!me || !this.duel) return;
    this.duel.draw(me, (this.room?.state as any)?.players.get(this.duel.foeId));
  }
  closePerson() { this.person = undefined; this.hud.person(); }
  /** Draws the open menu from what is known right now, and closes it when the player has left. */
  drawPerson() {
    const { person } = this; if (!person) return;
    const players = (this.room?.state as any)?.players, me: any = players?.get(this.room!.sessionId);
    const here = person.ids.filter(id => me && players.get(id)?.map === me.map);
    if (!here.length || (person.id && !here.includes(person.id))) { this.closePerson(); return; }
    if (!person.id) {
      this.hud.person({ title: 'Chọn người chơi', list: true, buttons: here.map(id => { const p = players.get(id); return { id, label: p.name, detail: this.hud.realm(p) }; }) },
        person.at, id => { person.id = id; this.drawPerson(); });
      return;
    }
    const other: any = players.get(person.id), { items, note } = menuFor(me, other, this.hud.channels.isFriend(other.name));
    if (person.info) {
      const ties = [other.partyId && other.partyId === me.partyId && 'cùng đội', other.guildId && other.guildId === me.guildId && 'cùng bang', this.hud.channels.isFriend(other.name) && 'bạn bè'].filter(Boolean).join(', ');
      this.hud.person({ title: other.name, buttons: [{ id: 'back', label: 'Quay lại' }], facts: [['Cảnh giới', this.hud.realm(other)], ['Binh khí', other.weapon], ['Vấn Kiếm Đài', other.duels || duelRecordText(undefined)],
        ['Khí huyết', `${Math.max(0, Math.ceil(other.hp))}/${other.maxHp}`], ...(ties ? [['Quan hệ', ties] as [string, string]] : [])] },
        person.at, () => { person.info = false; this.drawPerson(); });
      return;
    }
    this.hud.person({ title: other.name, buttons: items.map(({ action, label, off }) => ({ id: action, label, off })), note }, person.at, action => {
      if (action === 'info') { person.info = true; this.drawPerson(); return; }
      this.closePerson();
      void this.meet(other.name, action as MenuAction, person.id);
    });
  }
  /** Runs an entry of the menu through the same API and panels that take a typed name. */
  async meet(name: string, action: MenuAction, sessionId: string) {
    const report: Report = (label, text, ok) => { logReport(label, text, ok); this.showToast(`${label}: ${text}`); };
    const mine = () => (this.room?.state as any)?.players.get(this.room!.sessionId);
    switch (action) {
      case 'friend': await runAction(`Kết bạn với ${name}`, '/extras/friends/add', { name }, report); break;
      case 'party': // only a party can invite, so the first invitation makes one
        if (!mine()?.partyId && !await runAction('Lập đội', '/social/party/create', {}, (label, text, ok) => (ok ? logReport : report)(label, text, ok))) return;
        await runAction(`Mời ${name} vào đội`, '/social/party/invite', { name }, report); break;
      case 'duel': this.ask('duel', { action: 'invite', to: sessionId }, { label: 'Thách đấu', report }); break;
      case 'trade': this.panel.writeTo(name, 'trade'); break;
      case 'mail': this.panel.writeTo(name, 'mail'); break;
      case 'chat': this.hud.chatWith(name); break;
      case 'report': window.dispatchEvent(new CustomEvent('cuutieu-player', { detail: name })); break; // the panel fills the name into both forms
    }
  }
  /** Sends the hero to the clicked ground: the feet arrive there, so the centre goes FOOT higher. */
  walkTo(page: Point, steering = false) {
    const me: any = (this.room?.state as any)?.players.get(this.room!.sessionId);
    if (!me || me.hp <= 0 || !this.room!.connection.isOpen) return;
    const at = pageToMap(page, this.game.canvas.getBoundingClientRect(), this.cameras.main.worldView);
    if (!steering) {
      for (const [id, v] of this.monsterViews) {
        if (!v.c.visible || !v.img.visible || v.dyingAt || !v.img.getBounds().contains(at.x, at.y)) continue;
        const mob = (this.room!.state as any).monsters.get(id);
        if (!mob?.alive || mob.hidden) continue;
        const { armor, resistance, element } = monsterDefense(mob);
        this.showToast(`${mob.name} · ${element} · Giáp ${armor} · Hồn kháng ${resistance}`);
        break;
      }
    }
    this.walkOnMap(me.map, { x: at.x, y: at.y - FOOT }, steering);
  }
  walkOnMap(map: string, point: Point, steering = false) {
    const spot = nearestGround(map, point); // a click on a lake or a house ends beside it
    if (steering && Math.hypot(spot.x - this.pos.x, spot.y - this.pos.y) < 16) return; // the hero is under the finger: stand still, not tremble
    const goal = this.walk.set(spot, walkArea(map));
    if (this.walkMark) { this.walkMark.setPosition(goal.x, goal.y + FOOT); return; }
    this.walkMark = this.add.ellipse(goal.x, goal.y + FOOT, 34, 17, 0xffe9a8, 0.22).setStrokeStyle(2.5, 0xffe9a8, 0.95).setDepth(1); // on the ground, under everyone
    this.ambient.add({ targets: this.walkMark, scale: 0.65, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }
  stopWalk() {
    this.walk.cancel();
    if (this.walkMark) { this.tweens.killTweensOf(this.walkMark); this.walkMark.destroy(); this.walkMark = undefined; }
  }
  startTimers() {
    this.tickClock();
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.tickClock() });
    this.time.addEvent({ delay: 400, loop: true, callback: () => { this.drawMinimap(); this.fetchSpells(); } });
    this.time.addEvent({ delay: 20000, loop: true, callback: () => { if (this.room) void this.fetchStory(); } }); // tracker theo kịp khi nhận thưởng chính tuyến
  }
  private noticeEvents?: AbortController;
  /** Logs out: the server saves on leave, then the scene goes back to how create() left it and waits for the next login. */
  async leaveWorld() {
    const { room } = this; if (!room) return;
    this.room = undefined; // update() and every handler stop here
    loading.close();
    this.finger.drop(); this.press.drop(); this.closePerson(); this.cancelNpcNav(); this.stopWalk();
    this.noticeEvents?.abort(); gameAudio.leave(); this.beat.stop();
    room.removeAllListeners(); // leaving on purpose is not a lost connection
    await Promise.race([room.leave(true).catch(() => {}), new Promise(done => setTimeout(done, 3000))]); // offline: the server saves on its own
    clearTimeout(this.asked?.timer); this.asked = undefined;
    this.farm.forget(); this.panel.reset(); this.hud.reset(); this.hud.call();
    this.activityMarkers.clear(); this.activityCooldowns = {};
    this.tribulation.forget(); this.refreshHud = undefined;
    this.skillFx.endWarning(); this.skillFx.clearHolds(); this.otherFx.clearHolds(); this.sky.forget(); // stop boss zones and weather effects (and their update listeners) before the objects are destroyed
    this.toasts.clear(); this.tweens.killAll(); this.ambient.clear(); this.time.removeAllEvents();
    this.cameras.main.stopFollow(); this.cameras.main.resetFX();
    this.mapFade.reset(); this.fadeCurtain = undefined;
    this.leaveTiles(); // not before the wait above: the world is still on screen there
    for (const o of this.children.getAll()) o.destroy();
    this.worldObjects = []; this.idlers = []; this.dragonImg = undefined; this.rageHud = undefined; this.guideRing = undefined; this.guideArrow = undefined; this.resetCameraZoom();
    for (const store of [this.sprites, this.monsterViews, this.lastHitByMonster]) store.clear();
    this.crowd = 0; this.clearOnes.clear();
    this.storyReader.reset();
    this.storyInfo = undefined; this.dialogueNpcId = ''; this.dialogueProtectionUntil = 0; this.manualCombatUntil = 0; this.posMap = '';
    this.onboarding.reset(); this.panelOpen = false; this.panelView = ''; this.lastOnboardingKey = '';
    this.autoStrike = new AutoStrike(); this.bossJoined = this.lastSkillAt = 0; this.dropped = false;
    this.hud?.auto(); // a new session starts with the button off
    this.autoFarm = this.pills = undefined; this.pendingSyncState = this.pillBusy = this.farmBusy = false;
    this.selfBody.reset();
    this.life.leave(); this.bodies.clear();
    this.lighting.create();
    this.createFadeCurtain();
    this.startTimers();
    this.enterLoginBg();
    window.dispatchEvent(new Event('cuutieu-left')); // the login form reads __auth, then clears it
    void this.connect();
  }
  /** The panel request whose answer (room message 'result') is still due. */
  asked?: Ask & { action: string; timer: number };
  /** Sends a room message for the panel and routes the server's answer back to it. */
  ask(type: string, payload: unknown, ask?: Ask, action = type) {
    if (ask) {
      clearTimeout(this.asked?.timer);
      const timer = window.setTimeout(() => { this.asked = undefined; ask.report(ask.label, 'máy chủ chưa trả lời, hãy thử lại', false); }, 5000);
      this.asked = { ...ask, action, timer };
      if (!this.room) { this.onResult({ action, ok: false, text: 'chưa kết nối máy chủ' }); return; }
    }
    this.room?.send(type, payload);
  }
  onResult(m: { action: string; ok: boolean; text: string }) {
    if (m.action === 'dungeon') this.showToast(m.text, 4000);
    const refused = !m.ok && (Object.hasOwn(COOLDOWN_MS, m.action) || ['soul1', 'soul2', 'domain', 'counter'].includes(m.action));
    if (refused) {
      this.hud.skillRefused(m.action === 'counter' ? 'normal' : m.action, m.text);
      this.showToast(m.text);
    } else if (m.action === 'soul1' || m.action === 'soul2' || m.action === 'teleport' || m.action === 'domain') this.showToast(m.text);
    if (m.ok && m.action === 'domain') this.hud.cooldown('domain');
    if (!m.ok && m.action === 'r' && this.self()?.weapon === 'Trượng') this.autoFarm?.rejected('r');
    const { asked } = this;
    if (asked?.action !== m.action) {
      if (!refused) (window as any).__sysLog?.(m.text);
      return;
    }
    clearTimeout(asked.timer); this.asked = undefined;
    asked.report(asked.label, m.text, m.ok);
  }
  /** One entry for keys, HUD buttons and the key list. `ask` is set when the panel wants to show the outcome. */
  act(action: string, ask?: Ask) {
    const say = (text: string, ok = true) => ask?.report(ask.label, text, ok);
    if (!this.room) { say('chưa kết nối máy chủ', false); return; }
    const me: any = (this.room.state as any).players.get(this.room.sessionId);
    if (me?.hp <= 0 && (action in COOLDOWN_MS || ['pill', 'interact', 'meditate', 'domain'].includes(action))) { say('đang trọng thương, chờ hồi sinh', false); return; }
    const arena = arenaName(me?.map ?? '');
    if (arena && ['farm', 'artifact', 'pill', 'meditate', 'domain'].includes(action)) {
      say('Không dùng được trong ' + arena, false);
      return;
    }
    switch (action) {
      case 'soul1': case 'soul2':
        this.closeDialogue(); this.ask('skill', action, ask, action); break;
      case 'domain': {
        const why = canOpenDomain(me ?? {});
        if (why) { say(why, false); this.showToast(why); break; }
        this.closeDialogue(); this.ask('domain', undefined, ask);
        break;
      }
      case 'artifact': this.closeDialogue(); this.ask('artifact', undefined, ask); this.selfBody.pressSkill('artifact', this.self()?.weapon ?? '', this.myDirWay(), this.time.now); break;
      case 'pill': void this.usePill(ask?.report); break;
      case 'interact': this.interactOrTravel(ask); break;
      case 'outfit': say(this.cycleOutfit()); break; // default, then owned Đạo Ảnh, then 32 still looks
      case 'meditate': { this.closeDialogue(); const was = this.selfBody.meditating, text = this.toggleMeditate(); say(text, was !== this.selfBody.meditating); break; }
      case 'farm': {
        if (this.autoFarm) { this.stopAuto(); say('đã tắt'); break; }
        const no = this.autoStop(me); if (no) { const text = `chưa bật được, ${STOP_TEXT[no]}`; if (ask) say(text, false); else { (window as any).__sysLog?.('Treo máy: ' + text); this.showToast('Treo máy: ' + text); } break; }
        this.cancelNpcNav();
        this.autoFarm = new AutoFarm(me, performance.now(), ...this.castBook(me)); this.nextAutoDraw = 0;
        this.room.send('autoFarm', true);
        void this.countPills();
        if (ask) say('đã bật'); else (window as any).__sysLog?.(byDevice('Bật treo máy đánh quái (T)', 'Bật treo máy đánh quái'));
        break;
      }
      case 'autoset': this.panel.toggle('Treo máy'); break;
      case 'char': this.panel.toggle('Nhân vật'); say('đã mở hoặc đóng bảng Nhân vật'); break;
      case 'quest': this.panel.toggle('Nhiệm vụ'); say('đã mở'); break;
      case 'keys': this.panel.toggle('Phím tắt'); break;
      case 'bag': this.panel.toggle('Túi đồ'); say('đã mở'); break;
      case 'market': this.panel.toggle('Chợ'); break;
      case 'mail': this.panel.toggle('Thư & bạn'); break;
      case 'guild': this.panel.toggle('Tông bang'); break;
      case 'shop': this.panel.toggle('Cửa hàng'); break;
      case 'settings': this.panel.toggle('Cài đặt'); break;
      case 'more': this.panel.toggle('Khác'); break;
      case 'forms': this.panel.toggle('Đạo Ảnh'); break;
      case 'mapChannels': this.room.send('mapChannels'); break;
      case 'destinations': this.room.send('destinations'); break;
      case 'teleport':
        if (me?.hp <= 0 || me?.map.startsWith('bicanh:')) {
          this.showToast('Không thể dịch chuyển khi trọng thương hoặc trong bí cảnh');
          break;
        }
        this.room.send('teleport', this.hud.destination());
        break;
      case 'map': this.hud.toggleMap(); this.drawMinimap(); say('đã mở hoặc đóng bản đồ'); break;
      case 'cultivate': this.panel.toggle('Tu luyện'); say('đã mở'); break;
      case 'music': say(gameAudio.toggle('music') ? 'đã bật nhạc' : 'đã tắt nhạc'); break;
      case 'effects': {
        const next = LEVELS[(LEVELS.findIndex(l => l.id === this.effects.level) + 1) % LEVELS.length];
        this.effects.level = next.id; localStorage.setItem(EFFECTS_KEY, next.id);
        if (next.id === 'lean') this.resetCameraZoom();
        this.tickClock(); // fog goes or comes back now, not at the next tick
        if (ask) say('mức ' + next.name); else (window as any).__sysLog?.('Hiệu ứng: mức ' + next.name);
        break;
      }
      case 'endtalk': this.closeDialogue(); break;
      case 'renewtalk':
        if (this.hud.talking && this.dialogueProtectionUntil > performance.now())
          this.room.send('npcTalkRenew', this.dialogueNpcId);
        break;
      case 'nexttalk': this.nextLine(); break;
      case 'gotoNextNpc': if (this.pendingNextNpc) this.startNpcNav(this.pendingNextNpc); break;
      case 'cancelNav': this.cancelNpcNav(); break;
      case 'closesheet': this.hud.closeSheet(); break;
      case 'skipOnboarding':
        if (this.onboarding.skip()) {
          this.clearOnboardingGuide();
          this.lastOnboardingKey = '';
          this.hud.onboarding(null);
          this.showToast('Đã bỏ qua hướng dẫn tân thủ');
        }
        break;
      case 'escape': this.closePerson(); this.closeDialogue(); this.hud.closeSheet(); this.hud.closeMapChannels(); this.hud.toggleMap(false); this.panel.close(); break;
      default: this.sendSkill(action, ask);
    }
  }
  autoStop(me: any): StopReason | undefined { return stopReason(me.hp, tribulationReady(me.realm, me.layer, me.cultivation), loadSettings()); }
  stopAuto(why?: StopReason) {
    const run = this.autoFarm; if (!run) return;
    this.autoFarm = undefined; this.room?.send('autoFarm', false); this.hud.auto(); this.lastMoveAt = this.time.now; // do not sit down to meditate at once
    const n = (x: number) => x.toLocaleString('vi');
    (window as any).__sysLog?.(`Tắt treo máy${why ? ` vì ${STOP_TEXT[why]}` : ''}. Sau ${clockText(performance.now() - run.startedAt)}: hạ ${n(run.kills)} quái, +${n(run.cultivation)} tu vi, +${n(run.stones)} Linh Thạch`);
    if (why) this.showToast(`Tắt treo máy: ${STOP_TEXT[why]}`);
  }
  /** The skills and cooldowns of this character as the auto-farm wants them, read again on every step: they may change while it runs. */
  castBook(me: any): [ReturnType<typeof autoSkills>, Record<string, number>] {
    const cast = (skill: string) => castStats(me, skill);
    return [autoSkills(me.weapon, cast), { ...COOLDOWN_MS, ...Object.fromEntries(Object.keys(SKILL_STATS).map(skill => [skill, cast(skill).cooldown])) }];
  }
  /** One frame of auto-strike, whether the player walks or stands. */
  runStrike(self: any) {
    if (!loadSettings().strike) return;
    const now = performance.now(), joined = this.bossJoined > 0 && this.bossJoined === bossTurn(this.clock.now())?.at;
    const busy = this.selfBody.meditating || self.meditating || this.hud.talking || this.dropped;
    if (busy) return;
    const npcDist = this.nearestNpc()?.dist ?? Infinity;
    const peaceful = !!this.npcNav.active || (now >= this.manualCombatUntil && npcDist <= NPC_SAFE_RADIUS);
    const approachingNpc = npcDist <= NPC_TALK_RANGE;
    const counter = this.hud.covered;
    let mobs = [...(this.room!.state as any).monsters.values()];
    if (counter) mobs = mobs.filter(m => (this.attackers.get(m) ?? 0) > now);
    if (this.autoStrike.due({ me: self, mobs, now, busy, peaceful, approachingNpc, spared: joined ? undefined : WORLD_BOSS_ID, bodyOf }, castStats(self, 'normal').range)) this.sendSkill('normal', undefined, true, counter);
  }
  /** One frame of auto-farm: sends at most one action and returns where to walk. */
  runAuto(self: any, steering: boolean): { dx: number; dy: number } {
    const run = this.autoFarm!, now = performance.now(), state = this.room!.state as any;
    run.learn(...this.castBook(self));
    const staffTargets = () => staffHealTargets(self, state.players.entries()).targets;
    const step = run.step({ me: self, staffTargets, mobs: [...state.monsters.values()], camps: HUNT_SITES, pills: this.pills, now, steering, headFor: to => headFor(self.map, this.pos, to), bodyOf }, loadSettings());
    if (step.noPill) (window as any).__sysLog?.('Treo máy: đã hết Hồi Xuân Đan, luyện thêm ở mục Túi đồ');
    if (step.action === 'pill') void this.usePill(); else if (step.action) this.sendSkill(step.action);
    if (now >= this.nextAutoDraw) {
      this.nextAutoDraw = now + 500;
      this.hud.auto({ time: clockText(now - run.startedAt), note: step.note, kills: run.kills, cultivation: run.cultivation, stones: run.stones, perHour: run.perHour(now), hunt: huntText(self.realm, self.huntUsed ?? 0) });
    }
    return step;
  }
  async usePill(report?: Report) {
    // A new realm refilled us already: the server's "health is full" would give the result away.
    const held = this.tribulation.hold;
    if (this.pillBusy || (held && this.self()?.realm !== held.realm)) return;
    this.pillBusy = true;
    await runAction('Hồi Xuân Đan', '/life/alchemy/use', { pill: 'Hồi Xuân Đan' }, report);
    this.pillBusy = false;
  }
  async countPills() {
    try {
      const room = this.room, { state } = await loadMe();
      if (room !== this.room) return;
      this.activityCooldowns = state.cooldowns ?? {};
      this.pills = Number(state.inventory?.['Hồi Xuân Đan'] ?? 0);
      this.hud.pills(this.pills); this.refreshOnboarding();
    } catch { /* the next successful action asks again */ }
  }
  persistOnboarding(payload: OnboardingPayload): Promise<{ step?: number } | void> {
    if (!(window as any).__auth?.token) return Promise.resolve();
    return call('POST', '/progression/onboarding', payload);
  }
  finishOnboardingStep(result: StepChange) {
    if (!result.advanced) return;
    if (result.finished) {
      this.clearOnboardingGuide();
      this.showToast('Hoàn thành hướng dẫn tân thủ! Chúc đạo hữu tu luyện thuận lợi.', 3500);
      (window as any).__sysLog?.('Hoàn thành hướng dẫn tân thủ!');
    }
    this.lastOnboardingKey = '';
    this.refreshOnboarding();
  }
  advanceOnboarding(step: OnboardingStep) {
    this.finishOnboardingStep(this.onboarding.complete(step));
  }
  clearOnboardingGuide() {
    this.guideRing?.destroy(); this.guideRing = undefined;
    this.guideArrow?.destroy(); this.guideArrow = undefined;
  }
  refreshOnboarding() {
    if (!this.room || !this.hud) return;
    const self = this.self();
    const hasHealPill = this.pills === undefined ? true : this.pills > 0;
    const early = this.onboarding.checkEarlyPill(hasHealPill);
    if (early.advanced) { this.finishOnboardingStep(early); return; }
    const panelOpen = this.panelOpen && !document.getElementById('system')!.hidden;
    const panelHit = this.onboarding.checkOpenPanel(panelOpen, this.panelView);
    if (panelHit.advanced) { this.finishOnboardingStep(panelHit); return; }
    if (this.onboarding.done) {
      if (this.lastOnboardingKey !== 'done') {
        this.lastOnboardingKey = 'done';
        this.clearOnboardingGuide();
        this.hud.onboarding(null);
      }
      return;
    }
    if (self?.dungeonChestState || arenaName(self?.map ?? '')) { // both health bars and the clock of a fight stand where the guide does; it comes back afterwards
      if (this.lastOnboardingKey !== 'arena') { this.lastOnboardingKey = 'arena'; this.clearOnboardingGuide(); this.hud.onboarding(null); }
      return;
    }
    const decision = this.interactDecision();
    const nearNpc = decision.action.kind === 'talk';
    const view = this.onboarding.view({
      touch: isTouch(),
      nearNpc,
      npcName: decision.action.kind === 'talk' ? decision.action.npc.name : undefined,
      hasHealPill,
      fullVitals: !!self && self.hp >= self.maxHp && self.mp >= self.maxMp,
      panelOpen,
    });
    const key = JSON.stringify(view);
    if (key === this.lastOnboardingKey) return;
    this.lastOnboardingKey = key;
    this.hud.onboarding(view);
  }
  /** The nearest living monster we are sent, otherwise the nearest camp that is too far away to be sent. */
  /** Draws a non-intrusive golden world beacon for map-based steps (move, talk, attack). */
  drawOnboardingGuide(self: any, me: Phaser.GameObjects.Container, now: number) {
    const step = this.onboarding.current;
    if (self.dungeonChestState || (step !== 'move' && step !== 'talk' && step !== 'attack')) { this.clearOnboardingGuide(); return; }
    let ringAt: { x: number; y: number } | undefined;
    let pointTo: { x: number; y: number; minDist: number } | undefined;
    if (step === 'move') {
      ringAt = { x: me.x, y: me.y + FOOT };
    } else if (step === 'talk') {
      const near = this.nearestNpc();
      if (near) {
        ringAt = { x: near.npc.x, y: near.npc.y + FOOT };
        pointTo = { x: near.npc.x, y: near.npc.y, minDist: TALK_REACH };
      }
    } else if (step === 'attack' && this.room) {
      const near = guideTarget(this.pos, self.map, (this.room.state as any).monsters, HUNT_SITES, 'Linh Thỏ');
      if (near) {
        ringAt = { x: near.mob.x, y: near.mob.y + 18 };
        // The final distance controls visibility, even if the next corner is only a few pixels away.
        const waypoint = headFor(self.map, this.pos, near.mob);
        if (near.dist > 185 || waypoint.x !== near.mob.x || waypoint.y !== near.mob.y) {
          pointTo = { ...waypoint, minDist: 0 };
        }
      }
    }
    const pulse = this.reducedMotion.matches ? 1 : 0.9 + Math.sin(now / 260) * 0.14;
    if (ringAt) {
      if (!this.guideRing?.active) {
        this.guideRing = this.add.ellipse(ringAt.x, ringAt.y, 72, 34, 0xffe08a, 0.14).setStrokeStyle(3, 0xffd24a, 0.95).setDepth(1.2);
      }
      this.guideRing.setPosition(ringAt.x, ringAt.y).setScale(pulse).setVisible(true);
    } else this.guideRing?.setVisible(false);
    if (pointTo && Math.hypot(pointTo.x - this.pos.x, pointTo.y - this.pos.y) > pointTo.minDist) {
      const angle = Math.atan2(pointTo.y - this.pos.y, pointTo.x - this.pos.x);
      const ax = me.x + Math.cos(angle) * 76, ay = me.y + Math.sin(angle) * 58;
      if (!this.guideArrow?.active) {
        this.guideArrow = this.add.triangle(ax, ay, 0, -10, 20, 0, 0, 10, 0xffd24a, 0.95).setStrokeStyle(2, 0x3a2010, 0.9).setDepth(8.6);
      }
      this.guideArrow.setPosition(ax, ay).setRotation(angle).setScale(pulse).setVisible(true);
    } else this.guideArrow?.setVisible(false);
    if (!self) this.clearOnboardingGuide();
  }
  /** Live xianxia village backdrop shown behind #login before joining a room. */
  enterLoginBg() {
    this.loginBg = true; this.loginAt = { ms: 0, now: 0 };
    document.body.classList.add('login-bg');
    document.body.classList.remove('login-ready'); // after a logout elsewhere the art of the village is gone
    this.worldObjects.forEach(o => { this.tweens.killTweensOf(o); o.destroy(); }); this.worldObjects = []; this.idlers = []; this.animator.clear(); this.skillFx.endWarning(); this.skillFx.clearHolds(); this.otherFx.clearHolds(); this.ambient.clear();
    this.resetCameraZoom(); this.switchAtlas('village');
    this.farm.leave(); this.life.leave(); this.bodies.clear();
    const now = this.clock.now();
    this.sky.enter('village', now, this.effects.level === 'lean'); this.lighting.tint = WEATHER_TINT[this.sky.now]; this.lighting.awake = housesAwake(now);
    this.renderVillage();
    // Spawn named village NPCs purely on the client without labels or quest marks so the backdrop stays calm.
    for (const who of NEIGHBOURS) {
      const at = whereIs(who, now), art = npcArt({ id: who.id });
      const img = this.lazyImg(at.x, at.y, art).setDepth(depthAt(at.y)).setScale(0.34);
      this.worldObjects.push(img); this.bodies.set(who.id, { img });
    }
    // Gentle drifting mist clouds and rising spirit-qi motes for a xianxia feel.
    const { x: cx, y: cy } = VILLAGE_SPAWN;
    for (let i = 0; i < 4; i++) {
      const y = cy - 400 + i * 240 + (i % 2) * 40;
      const cloud = this.add.image(cx, y, 'acc-cloud').setDepth(6.2).setScale(1.4 + (i % 2) * 0.45).setAlpha(0.16);
      this.worldObjects.push(cloud);
      this.ambient.add({ targets: cloud, x: { from: cx - 1140, to: cx + 1140 }, duration: 36000 + i * 9000, repeat: -1 }).seek(i * 9000);
      this.ambient.add({ targets: cloud, y: y + 16, duration: 4800 + i * 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    for (let i = 0; i < 20; i++) {
      const x = cx - 680 + (i * 197) % 1360, y = cy - 410 + (i * 263) % 820;
      const mote = this.add.circle(x, y, 2 + (i % 3) * 0.8, i % 3 ? 0xffe9a8 : 0x9be7ff, 0.55).setDepth(6.4);
      this.worldObjects.push(mote);
      this.ambient.add({ targets: mote, y: y - 70 - (i % 4) * 18, x: x + (i % 2 ? 26 : -26), alpha: 0.08, duration: 4200 + (i % 5) * 900, repeat: -1, yoyo: true, ease: 'Sine.InOut', delay: i * 220 });
    }
    this.life.enter(this.bodies, village.pond as Pond, true);
    this.lighting.enter('village', now, village.pond as Pond);
    this.cameras.main.centerOn(cx, cy);
    this.tickClock();
  }
  exitLoginBg() {
    if (!this.loginBg) return;
    this.loginBg = false;
    document.body.classList.remove('login-bg');
    this.resetCameraZoom();
  }
  private createFadeCurtain() {
    this.fadeCurtain = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, MAX_VIEW_W * 2, 1600, 0x0b1f1c, 1)
      .setDepth(27).setScrollFactor(0).setAlpha(0).setVisible(false);
  }
  private syncFadeCurtain(alpha: number) {
    if (!this.fadeCurtain) return;
    if (alpha <= 0) { this.fadeCurtain.setAlpha(0).setVisible(false); return; }
    this.fadeCurtain.setPosition(this.scale.width / 2, this.scale.height / 2).setAlpha(alpha).setVisible(true);
  }
  renderWorld(map: string, fade = true) {
    this.resetCameraZoom(); this.tribulation.stop(); this.beat.stop();
    const runId = this.mapFade.begin(performance.now(), !fade || this.reducedMotion.matches);
    this.fadeRun = runId;
    this.fadeCollecting = fade && !this.reducedMotion.matches;
    this.syncFadeCurtain(this.mapFade.alpha);
    try {
      this.worldObjects.forEach(o => { this.tweens.killTweensOf(o); o.destroy(); }); this.worldObjects = []; this.idlers = []; this.animator.clear(); this.skillFx.endWarning(); this.skillFx.clearHolds(); this.otherFx.clearHolds(); this.ambient.clear();
      this.switchAtlas(map);
      this.hud.place(placeName(map), placeAdvice(baseMap(map), this.realmFor(map)));
      this.farm.leave(); this.life.leave(); this.bodies.clear();
      this.sky.enter(map, this.clock.now(), this.effects.level === 'lean'); this.lighting.tint = WEATHER_TINT[this.sky.now]; this.lighting.awake = map === 'village' ? housesAwake(this.clock.now()) : undefined;
      if (map === 'village') this.renderVillage();
      else if (baseMap(map) === FARM_MAP) {
        this.mapFade.watch(runId, '__farm__');
        void this.farm.enter().finally(() => this.mapFade.done(runId, '__farm__', performance.now()));
      } else this.renderScatter(map);
      this.renderInhabitants(baseMap(map));
      if (map === 'village') this.life.enter(this.bodies, village.pond as Pond);
      this.lighting.enter(map, this.clock.now(), map === 'village' ? village.pond as Pond : undefined);
      this.tickClock(); // the new map shows its own weather at once
    } finally {
      this.fadeCollecting = false;
      const now = performance.now();
      this.mapFade.seal(runId, now);
      this.syncFadeCurtain(this.mapFade.update(now, this.reducedMotion.matches));
    }
  }
  addCover(art: string, x: number, footY: number, scale: number, flip = false) {
    const key = art.replace(/^village\//, '');
    const img = this.lazyImg(x, footY, art).setOrigin(0.5, 1).setScale(scale).setFlipX(flip)
      .setDepth(depthAt(footY - FOOT)).setData('cover', true).setData('flat', FLAT.has(key));
    this.worldObjects.push(img);
    const sway = treeSway(key, x, footY);
    if (sway) {
      img.setAngle(sway.angle.from);
      img.setData(IDLE_TWEEN, this.ambient.add({ targets: img, ...sway }));
    }
  }
  // Hand-placed scene: layout in village.json, art built by design/dung-son-thon.py from the same file.
  // A fifth value of true mirrors the sprite.
  renderVillage() {
    const { width, height } = mapSize('village');
    this.worldObjects.push(...addAccents(this, 'village'));
    for (const [key, x, footY, scale, flip = false] of village.scenery as [string, number, number, number, boolean?][])
      this.addCover(`village/${key}`, x, footY, scale, flip);
    const season = seasonAt(this.clock.now()), snow = season === 'Đông';
    const trees = village.scenery.filter(([key]) => key === 'tree3-3');
    for (let i = 0; i < (snow ? 90 : trees.length); i++) {
      const x = snow ? (i * 397) % width : Number(trees[i][1]) + (i * 37) % 100 - 30;
      const y = snow ? (i * 211) % height : Number(trees[i][2]) - 100 + (i * 23) % 45;
      const petal = this.add.ellipse(x, y, snow ? 4 : 6, 4, SEASON_DRIFT[season], 0.9).setDepth(6.5);
      this.worldObjects.push(petal);
      this.ambient.add({ targets: petal, x: petal.x - 90, y: petal.y + 130, angle: 260, alpha: 0, duration: 5200 + i % 16 * 410, repeat: -1, delay: i * 640 % 8000 });
    }
  }
  // Fade what stands in front of our own character; only the base of things stops people (terrain.ts), so they still walk behind roofs and crowns.
  fadeCovers(me: Phaser.GameObjects.Container) {
    for (const o of this.worldObjects as any[]) {
      if (!o.getData?.('cover')) continue;
      const hides = o.y > me.y + FOOT && o.y - o.displayHeight * 0.9 < me.y && Math.abs(o.x - me.x) < o.displayWidth * 0.5;
      o.alpha += ((hides ? 0.45 : 1) - o.alpha) * 0.15;
    }
  }
  followShadows(me: Phaser.GameObjects.Container) {
    const actors = new Map<object, Actor>(), left = (since: number) => since ? Math.max(0, 1 - (this.time.now - since) / clipMs('death')) : 1; // a dying body turns into light
    this.sprites.forEach((c: any) => { const lift = c.sword.visible ? c.lift : 0; actors.set(c, { body: c.mountArt ? c.mount : c.figure, x: c.x, feet: c.y + FOOT, visible: c.visible, lift, weight: left(c.deadAt) * (lift ? 0.6 : 1), plain: c.plain }); });
    for (const v of this.monsterViews.values()) actors.set(v, { body: v.img, x: v.c.x, feet: this.feetOf(v), visible: v.c.visible && v.img.visible, weight: left(v.dyingAt) });
    for (const o of this.worldObjects as Phaser.GameObjects.Image[]) if (o.getData?.('shadow')) actors.set(o, { body: o, x: o.x, feet: o.y + o.displayHeight * (1 - o.originY), visible: o.visible });
    this.life.addActors(actors);
    this.lighting.follow(actors, me);
  }
  renderScatter(map: string) {
    const theme = themeOf(map);
    const isCosmic = ['thienvan', 'lathien', 'dapthien', 'dongphugioi'].includes(theme) || map.startsWith('bicanh:');
    // One painted ground per map (design/dung-nen.py), so shores, roads and snow meet without square steps.
    const tiled = theme === 'cave' && !v4.offers('map/nen/cave.webp'); // only V4 has a painted cave
    if (this.tiledMap) this.worldObjects.push(...addAccents(this, theme));
    else if (!tiled) this.worldObjects.push(this.lazyImg(0, 0, `nen/${GROUNDS.has(theme) || theme === 'cave' ? theme : 'lathien'}`).setOrigin(0).setDepth(-3), ...addAccents(this, theme));
    else for (let x = 0; x < 1600; x += 64) for (let y = 0; y < 1100; y += 64)
      this.worldObjects.push(this.lazyImg(x + 32, y + 32, 'tile-wood').setDepth(-3).setDisplaySize(64, 64));

    if (tiled) {
      for (let x = 0; x < 1600; x += 64) this.worldObjects.push(this.lazyImg(x + 32, 606, 'tile-path').setDepth(-2).setDisplaySize(64, 64));
      for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++)
        this.worldObjects.push(this.lazyImg(1088 + x * 64, 768 + y * 64, 'tile-water').setDepth(-2).setDisplaySize(64, 64));
      for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++)
        this.worldObjects.push(this.lazyImg(224 + x * 64, 832 + y * 64, 'tile-farm').setDepth(-2).setDisplaySize(64, 64));
    }
    if (isCosmic) for (let i = 0; i < 4; i++) {
      const isl = this.lazyImg(200 + i * 400, 120 + (i % 2) * 50, 'island').setDepth(-0.6).setScale(0.48).setAlpha(0.88);
      this.worldObjects.push(isl);
      this.ambient.add({ targets: isl, y: isl.y + 14, duration: 2800 + i * 350, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      if (theme === 'dapthien') this.worldObjects.push(layer(this, [isl], isl.depth, FAR, { x: 800, y: 400 }));
    }
    // The same list tells the server what blocks the way (design/vat-can.ts), so what stands here is what stops people.
    const alive = new Set([...REGIONS[theme].folk, ...REGIONS[theme].animals]);
    for (const [key, x, y, scale] of SCENERY[map.startsWith('bicanh:') ? 'bicanh' : theme]) {
      if (alive.has(key)) {
        const img = this.lazyImg(x, y - 123 * scale, key).setScale(scale).setDepth(depthAt(y - FOOT)).setData('shadow', true); // figures are 246 px high
        this.worldObjects.push(img); this.idlers.push({ img, art: key, from: x * 7 % 1000 });
      } else if (key === 'flowers' || key === 'herbs') this.worldObjects.push(this.lazyImg(x, y, key).setDepth(-1.6).setScale(scale));
      else this.addCover(key, x, y, scale);
    }

    if (map === FIELD) {
      [...CAMPS, POINT].forEach(({ x, y }, i) => {
        const color = [0x6ec9ff, 0xff744e, 0xfade78][i];
        const label = i === 2 ? 'Cứ điểm' : 'Trại ' + SIDES[i];
        this.worldObjects.push(this.add.circle(x, y, RADIUS, color, 0.16).setStrokeStyle(3, color).setDepth(-1),
          this.add.text(x, y - RADIUS, label, { font: 'bold 18px system-ui', color: '#fff', stroke: '#191722', strokeThickness: 4 }).setOrigin(0.5));
      });
    }
    let seed = map.length * 7919 + 13;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    // Hiệu ứng hạt nhẹ đúng không khí từng bản đồ (không lạm dụng cánh hoa/cầu vồng ở mọi nơi).
    const moteColor = theme === 'tuyetvuc' ? 0xffffff : theme === 'chutuoc' ? 0xff9a4a
      : theme === 'sea' ? 0xff7088 : theme === 'battlefield' ? 0xffc478 : isCosmic ? 0x9be7ff : 0xffe9a8;
    const moteCount = theme === 'tuyetvuc' ? 28 : 18;
    for (let i = 0; i < moteCount; i++) {
      const mote = this.add.circle(rnd() * 1600, rnd() * 1100, theme === 'tuyetvuc' ? 2.8 : 2.2, moteColor, 0.7).setDepth(4.5);
      this.worldObjects.push(mote);
      const dy = theme === 'tuyetvuc' ? 120 : -46 - rnd() * 30;
      this.ambient.add({ targets: mote, y: mote.y + dy, x: mote.x + (rnd() - 0.5) * 60, alpha: 0.12,
        duration: 3600 + rnd() * 2400, repeat: -1, yoyo: theme !== 'tuyetvuc', ease: 'Sine.InOut', delay: rnd() * 2000 });
    }
    const sunColor = theme === 'tuyetvuc' ? 0xd8f0ff : theme === 'chutuoc' ? 0xff9e66 : theme === 'sea' ? 0xff8095 : 0xffdf9e;
    const glow = this.add.ellipse(800, 520, 1500, 900, sunColor, 0.06).setDepth(4.4).setBlendMode(Phaser.BlendModes.ADD);
    this.worldObjects.push(glow);
  }
  /** The realm to have on this map, '' where nothing fights. */
  realmFor(map: string): string {
    const { portals, monsters } = this.room!.state as any, gate = [...portals].find((p: any) => p.to === baseMap(map));
    return gate ? gate.realm : realmOfMap(map, monsters.values()); // no gate leads into a secret realm, but its monsters are here with us
  }
  /** Nobody is stopped at a gate, so say it on arrival when the place is too strong. */
  warnRealm(me: any) {
    const need = this.realmFor(me.map); if (!need || !isBelow(me.realm, need)) return;
    const text = arrivalWarning(me.map, need, me.realm, this.storyInfo?.chapter);
    const long = text.includes('\n'); // the three lines of chapter 2: higher, or a phone's portal prompt covers them, and longer to read
    this.showToast(text, long ? 9000 : 5000, long ? 430 : 580, '#ff9a8a'); // low, clear of the boss bar and the red zone warnings
    (window as any).__sysLog?.('⚠ ' + text.replaceAll('\n', ' '));
  }
  renderInhabitants(map: string) {
    const labelDepth = 8.5; // names stay above roofs and the light layer (8)
    const st: any = this.room!.state;
    st.portals.forEach((p: any) => { if (p.map !== map || !hasGate(p)) return;
      this.worldObjects.push(this.lazyImg(p.x, p.y, 'portal').setDepth(-1).setScale(0.5).setData('light', true));
      this.worldObjects.push(this.add.text(p.x, p.y - 62, '→ ' + p.label, { ...TYPE, fontSize: '18px', color: '#bff3ff', stroke: '#10241a', strokeThickness: 3 }).setOrigin(0.5).setDepth(labelDepth));
      const need = this.realmFor(p.to);
      if (need) this.worldObjects.push(this.add.text(p.x, p.y - 42, gateAdvice(p.to, need), { ...TYPE, fontSize: '15px', color: '#ffe9a8', stroke: '#10241a', strokeThickness: 3 }).setOrigin(0.5).setDepth(labelDepth));
    });
    st.npcs.forEach((n: any) => { if (n.map !== map) return;
      const art = npcArt(n), host = n.id === 'npc-laonong'; // the farm draws its own farmer
      const img = host ? this.farm.farmer(n.x, n.y) : this.lazyImg(n.x, n.y, art).setScale(0.34);
      const walks = placeOf(n.id, 0) !== undefined;
      if (!walks && !host) this.idlers.push({ img, art, from: n.x * 7 % 1000 }); // out of step with each other
      this.worldObjects.push(img.setDepth(depthAt(n.y)).setData('shadow', !walks && !host).setAlpha(n.id === 'npc-vuong' ? 0.6 : 1)); // the pearl's remnant soul is see-through
      const icon = this.lazyImg(0, -78, 'ui2-0').setScale(0.14);
      const name = this.add.text(0, -52, n.name, { ...TYPE, fontSize: '17px', color: '#ffe9a8', stroke: '#10241a', strokeThickness: 3 }).setOrigin(0.5);
      const mark = this.add.text(30, -86, '!', { ...TYPE, fontSize: '24px', color: '#ffd24a', fontStyle: 'bold', stroke: '#5a3a10', strokeThickness: 3 }).setOrigin(0.5);
      const tag = this.add.container(n.x, n.y, [icon, name, mark]).setBlendMode(PLAIN).setDepth(labelDepth);
      this.worldObjects.push(tag); this.bodies.set(n.id, { img, tag });
      this.tweens.add({ targets: mark, y: -94, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    });
    this.syncAllMonsters(); // quái là view sống riêng (HP cập nhật theo state), không vẽ tĩnh theo map
  }



  // Keep the visible message in the queue until it fades, so repeats never extend a burst.
  private readonly toasts = new Map<string, { ms: number; y: number; color: string }>();
  showToast(text: string, ms = 2000, y = 540, color = '#ffe9a8') {
    if (!text || this.toasts.has(text)) return;
    this.toasts.set(text, { ms, y, color });
    if (this.toasts.size === 1) this.nextToast();
  }
  private nextToast() {
    const next = this.toasts.entries().next();
    if (next.done) return;
    const [text, { ms, y, color }] = next.value;
    const view = fixedView(this.cameras.main), k = view.height / VIEW_H;
    const height = this.game.canvas.getBoundingClientRect().height || VIEW_H;
    const fontSize = Math.max(22, Math.ceil(14 * VIEW_H / height));
    const t = this.add.text(this.scale.width / 2, view.y + y * k, text, {
      ...TYPE, fontSize: fontSize + 'px', color, stroke: '#3a2a10', strokeThickness: 4,
      align: 'center', wordWrap: { width: view.width * 0.74 / k, useAdvancedWrap: true },
    }).setOrigin(0.5).setScale(k).setDepth(WARN_EDGE_DEPTH - 0.05).setScrollFactor(0);
    this.tweens.add({
      targets: t, alpha: 0, duration: Math.max(ms, Math.min(5000, text.length * 45)), ease: 'Quint.In',
      onComplete: () => { t.destroy(); this.toasts.delete(text); this.nextToast(); },
    });
  }

  // ---- Đạo Ảnh: phím V đổi tạo hình, cast khi đánh ----
  myBody(): Phaser.GameObjects.Image | undefined {
    if (!this.room) return undefined;
    return (this.sprites.get(this.room.sessionId) as any)?.figure as Phaser.GameObjects.Image | undefined;
  }
  private myDirWay(): 1 | -1 { return (this.myBody() as any)?.dir === 'left' ? -1 : 1; }
  /** The only way to change outfit: frames of a cast drawn for the old one must not reach the screen any more. */
  wear(outfit: Outfit, daoCast = '') { this.stopMeditate(false); this.selfBody.wear(outfit, daoCast); }
  /** Returns the name of the new look. */
  cycleOutfit(): string { // mặc định -> các Đạo Ảnh đã mở (anim/cast) -> 16 tạo hình tĩnh -> quay vòng
    const owned = DAO_ANH_FORMS.map((f, i) => ({ ...f, i })).filter(f => (this.storyInfo?.daoAnh ?? ['Lâm Nghịch', 'Uyển Nhi']).includes(f.name));
    const worn = this.selfBody.outfit, now = worn.kind === 'daoanh' ? 1 + owned.findIndex(f => f.i === worn.daoIdx) : worn.kind === 'donghua' ? 1 + owned.length + Number(worn.donghuaKey.split('-').pop()) : 0;
    const step = (now + 1) % (1 + owned.length + 16);
    if (step >= 1 && step <= owned.length) { this.wearDaoAnh(owned[step - 1].i); return `Đạo Ảnh ${daoAnhName(owned[step - 1].name)}`; }
    if (step === 0) this.wear({ kind: 'default', daoIdx: 0, donghuaKey: '' });
    else {
      this.wear({ kind: 'donghua', daoIdx: 0, donghuaKey: `donghua-nu-${step - 1 - owned.length}` });
    }
    const look = step === 0 ? 'Tạo hình mặc định' : `Tạo hình tĩnh ${step - owned.length}/16`;
    this.showToast(look);
    this.refreshBodyFrame();
    return look;
  }
  /** The saved choice, as the room sends it: on entering the game and after a change in the Đạo Ảnh panel. */
  wearSaved(name: string) {
    const index = DAO_ANH_FORMS.findIndex(f => f.name === name);
    if (index >= 0) this.wearDaoAnh(index);
    else { this.wear({ kind: 'default', daoIdx: 0, donghuaKey: '' }); this.refreshBodyFrame(); }
  }
  wearDaoAnh(index: number) {
    const form = DAO_ANH_FORMS[index]; if (!form) return;
    this.wear({ kind: 'daoanh', daoIdx: index, donghuaKey: '' }, form.cast);
    // nạp sẵn 16 khung đi + 16 khung cast của Đạo Ảnh này (lazy, không chặn phím V)
    for (const d of ['down', 'left', 'right', 'up']) for (let i = 0; i < 4; i++) this.ensureTexture(`anim-${form.anim}-${d}-${i}`);
    for (const pose of ['attack', 'cast', 'meditate', 'life']) for (let i = 0; i < 4; i++) this.ensureTexture(`cast-${form.cast}-${pose}-${i}`);
    this.showToast(`Đạo Ảnh: ${daoAnhName(form.name)}`);
    this.refreshBodyFrame();
  }
  /** The Đạo Ảnh a player is drawn in: our own may be a local preview (key V), others show the one they saved. */
  formOf(player: any, isMe: boolean) {
    return isMe ? (this.selfBody.outfit.kind === 'daoanh' ? DAO_ANH_FORMS[this.selfBody.outfit.daoIdx] : undefined) : DAO_ANH_FORMS.find(f => f.name === player?.daoAnh);
  }
  /** Still image of a player as they stand. */
  lookOf(player: any, isMe: boolean, dir = 'down'): string {
    const form = this.formOf(player, isMe), formKey = form && `anim-${form.anim}-${dir}-0`;
    if (formKey && !this.art.hasFailed(formKey)) return formKey;
    if (isMe && this.selfBody.outfit.kind === 'donghua') return this.selfBody.outfit.donghuaKey; // cao ~250px như char/anim -> cùng scale 0.34 mới ngang tầm
    const plain = `${player?.gender === 'nữ' ? 'charf' : 'char'}-${dir}-0`, dressed = dressedKey(figureCode(player?.look ?? '', player?.weapon), plain);
    return this.art.hasFailed(dressed) ? plain : dressed;
  }
  refreshBodyFrame() { // khung đứng yên của tạo hình đang mặc (sau đổi V / hết cast / hết nộ)
    const body = this.myBody(); if (!body || this.selfBody.isRaging(this.time.now)) return; // the rage shadow stays; animatePlayer() shows the outfit after it
    this.applyTexture(body, this.lookOf((this.room!.state as any).players.get(this.room!.sessionId), true, (body as any).dir), FIGURE_SCALE);
  }
  sendSkill(skill: string, ask?: Ask, auto = false, counter = false) {
    if (this.hud.talking) this.closeDialogue();
    this.stopMeditate(false);
    const now = performance.now();
    const staffHeal = skill === 'r' && this.self()?.weapon === 'Trượng';
    if (!auto && skill !== 'e' && !staffHeal) this.manualCombatUntil = now + NPC_SAFE_COMBAT_MS;
    this.room?.send('skill', counter ? 'counter' : skill); this.autoStrike.used(now, skill === 'normal' ? castStats(this.self() ?? { weapon: '' }, skill).cooldown : undefined); this.lastSkillAt = this.time.now;
    if (ask) { // the server answers only a miss, a heal or missing MP
      clearTimeout(this.asked?.timer);
      this.asked = { ...ask, action: skill, timer: window.setTimeout(() => { this.asked = undefined; }, 1500) };
      ask.report(ask.label, 'đã ra chiêu', true);
    }
    // The server takes no ordinary blow sooner than this, so a held key must not start a swing that hits nothing.
    if (skill === 'normal' && !this.selfBody.canBlowNormal(this.time.now, castStats(this.self() ?? { weapon: '' }, 'normal').cooldown)) return;
    this.selfBody.pressSkill(staffHeal ? 'e' : skill, this.self()?.weapon ?? '', this.myDirWay(), this.time.now);
  }
  /** Where the soles of a monster are. Its picture is lifted when its tier makes it larger, see monsterLook(). */
  feetOf(v: any): number { return v.c.y - v.look.rise + v.img.displayHeight * (1 - v.img.originY); }
  /** Plays a pose once on a player or monster view; the same pose already running only turns around. */
  pose(who: { act?: Act; figure?: any; barW?: number }, pose: Pose, way?: 1 | -1, ms = clipMs(pose, (who.barW ?? 0) > 100 ? BOSS_SLOW : 1), still = false, beat?: Beat) {
    const { now } = this.time, running = who.act && who.act.pose === pose && now < (who.act.beat && !beat ? who.act.start + ms : who.act.until); // a skill may cut the end of an ordinary blow, which lasts longer
    if (running) { if (way) who.act!.way = way; return; }
    who.act = { pose, start: now, until: now + ms, way: way ?? (who.figure?.dir === 'left' ? -1 : 1), still, beat };
  }
  /** Câu cá, trồng, hái, luyện đan thành công. Đạo Ảnh có khung vẽ sẵn: life-0..1 câu cá, life-2..3 vun trồng. */
  doChore(chore: Chore) {
    const c: any = this.room && this.sprites.get(this.room.sessionId); if (!c || this.selfBody.dead) return;
    this.stopMeditate(false); this.lastMoveAt = this.time.now;
    const ms = CHORE_MS[chore], way: 1 | -1 = c.figure.dir === 'left' ? -1 : 1;
    const drawn = this.selfBody.doChore(chore, ms, way, this.time.now);
    if (chore === 'pick') this.animator.motes(c.x + 30 * way, c.y + FOOT, 8, { colours: GOLD, spread: 12, delay: 350, to: () => c });
    else if (!drawn || chore === 'brew') this.animator.prop(chore, c.x, c.y, way, ms, depthAt(c.y) + 0.0005);
  }
  // ---- thiền định: phím X bật/tắt, hoặc tự vào khi đứng yên lâu (xem update) ----
  /** Returns what happened, for whoever asked. */
  toggleMeditate(): string {
    if (this.selfBody.meditating) { this.stopMeditate(true); return 'đã đứng dậy'; }
    this.startMeditate();
    if (!this.selfBody.meditating) return 'chưa thiền được lúc này';
    const text = byDevice('🧘 Thiền định: hồi khí huyết, linh lực và thêm ít tu vi · di chuyển hoặc bấm X để đứng dậy', '🧘 Thiền định: hồi khí huyết, linh lực và thêm ít tu vi · di chuyển để đứng dậy');
    this.showToast(text);
    return text;
  }
  startMeditate() {
    if (!this.myBody()) return;
    if (!this.selfBody.startMeditate(this.time.now)) return;
    this.room!.send('meditate', true); // the server recovers us, and stands us up
  }
  stopMeditate(refresh: boolean) {
    if (!this.selfBody.stopMeditate()) return;
    this.room?.send('meditate', false);
    this.lastMoveAt = this.time.now;
    if (refresh && !this.selfBody.isRaging(this.time.now)) this.refreshBodyFrame();
  }
  // ---- quái sống: HP bar/text cập nhật theo state, chết thì ẩn ----
  initMonsterViews(callbacks: any) {
    (this.room!.state as any).monsters.forEach((m: any) => this.createMonsterView(m, callbacks));
  }
  // tạo view cho 1 quái; dùng cho cả quái có sẵn lẫn quái spawn động (onAdd: boss thế giới, bí cảnh).
  // Server push quái mới rồi mới gán name/map/hp/boss nên texture/thanh HP phải refresh trong syncMonster.
  createMonsterView(m: any, callbacks: any) {
    if (!m?.id || this.monsterViews.has(m.id)) return;
    const { barW } = monsterColours(m);
    const look = this.lookOfMonster(m), marks = this.add.graphics();
    const img = this.add.image(0, 0, '__clear').setScale(look.scale); // syncMonster() dresses it once we share its map
    const label = this.add.text(0, -53, '', { ...TYPE, fontSize: '16px', color: '#ffd0ca', stroke: '#3a1010', strokeThickness: 3 }).setOrigin(0.5);
    const hpEdge = box(this, 0, -36, barW + 1, 10, 0x000000, 0.6), hpBg = box(this, 0, -36, barW, 9, 0x2a0f0f, 0.9);
    const hpBar = box(this, -barW / 2 + 1, -36, barW - 2, 6, 0x6bd96b).setOrigin(0, 0.5);
    const hpText = this.add.text(0, -23, '', { ...TYPE, fontSize: '13px', color: '#ffe9a8', stroke: '#3a1010', strokeThickness: 3 }).setOrigin(0.5);
    const c = this.add.container(m.x, m.y, [marks, img]).setBlendMode(PLAIN).setDepth(3).setVisible(false);
    // The tag is apart from the body so that it can move away from other tags, and no other monster stands in front of it.
    const stem = box(this, 0, 0, 2, 1, 0xffd0ca, 0.75).setOrigin(0.5, 0).setVisible(false);
    const tag = this.add.container(m.x, m.y, [stem, label, hpEdge, hpBg, hpBar, hpText]).setBlendMode(PLAIN).setDepth(TAG_DEPTH).setVisible(false);
    this.monsterViews.set(m.id, { c, tag, stem, shift: 0, wantShift: 0, look, marks, markKey: '', tint: 0xffffff, img, label, hpEdge, hpBg, hpBar, hpText, barW, mobKey: '', lastHp: m.hp, lastAlive: m.alive, tx: m.x, ty: m.y, speed: 0, way: 1, float: 0, from: Math.abs(m.x) % 1000, dyingAt: 0 });
    this.syncMonster(m);
    callbacks.onChange(m, () => this.syncMonster(m)); // HP/alive/pos/name/boss đổi là cập nhật ngay
  }
  lookOfMonster(m: any) { return monsterLook(monsterTexKey(m), m.boss, m.tier ? sizeOf(m) : 0); }
  removeMonsterView(m: any) {
    const v = this.monsterViews.get(m?.id); if (!v) return;
    this.tweens.killTweensOf(v.img); v.c.destroy(); v.tag.destroy();
    this.monsterViews.delete(m.id);
  }
  syncMonster(m: any, landed = false) {
    const v = this.monsterViews.get(m.id); if (!v || !this.room) return;
    const shown = v.c.visible; // only what was on screen flinches, falls or walks; the rest appears in its place
    // Đạn còn đang bay: giữ thanh HP, chớp đỏ và cái chết tới lúc đạn chạm (tối đa 160ms).
    const wait = (this.lastHitByMonster.get(m.id)?.landAt ?? 0) - this.time.now;
    if (wait > 0 && !landed) {
      if (!v.waiting) { v.waiting = true; this.time.delayedCall(wait, () => { v.waiting = false; this.syncMonster(m, true); }); }
      return;
    }
    const me: any = this.room.state.players.get(this.room.sessionId);
    const visible = !!m.alive && !!me && m.map === me.map;
    if (shown && v.lastAlive && !m.alive && me && m.map === me.map) {
      const hit = this.lastHitByMonster.get(m.id), mine = !!hit?.fromMe && this.time.now - hit.at < 3000;
      v.dyingAt = this.time.now; v.act = undefined; v.loot = mine; // update() plays the death, then hides the body
      this.animator.motes(v.c.x, v.c.y, m.boss ? 60 : 22, { spread: v.img.displayHeight * 0.4, delay: 200 });
    }
    if (m.alive || m.map !== me?.map) v.dyingAt = 0;
    const mobKey = monsterTexKey(m); // quái spawn động: name/boss gán sau khi push
    if (visible && mobKey !== v.mobKey) { v.mobKey = mobKey; v.look = this.lookOfMonster(m); this.applyTexture(v.img, mobKey, v.look.scale); }
    const colours = monsterColours(m), marks = m.alive ? markKey(m) : '';
    if (v.tint !== colours.tint) { v.tint = colours.tint; v.img.setTint(v.tint); }
    if (v.markKey !== marks) { v.markKey = marks; if (marks) drawMarks(v.marks, m); else v.marks.clear(); }
    if (v.img.visible === !!m.hidden) { // under its mark, or just out of it
      v.img.setVisible(!m.hidden);
      if (!m.hidden && shown && visible) { this.animator.motes(v.c.x, v.c.y + FOOT, 16, { spread: 30 }); this.pose(v, 'charge', v.way, 600); }
    }
    v.barW = colours.barW; v.hpEdge.displayWidth = v.barW + 1; v.hpBg.displayWidth = v.barW; v.hpBar.x = -v.barW / 2 + 1;
    const ratio = Math.max(0, Math.min(1, m.maxHp ? m.hp / m.maxHp : 0));
    v.hpBar.displayWidth = Math.max(0, (v.barW - 2) * ratio);
    v.hpBar.setTint(ratio > 0.5 ? 0x6bd96b : ratio > 0.25 ? 0xffc46b : 0xff5a4a);
    v.hpText.setText(`${kindLine(m)}${isTower(m.map) ? `Tầng ${m.level}` : realmOfLevel(m.level)} · ${Math.max(0, Math.ceil(m.hp))}/${m.maxHp}`);
    if (v.label.style.color !== colours.name) v.label.setColor(colours.name); // Phaser draws the text again even for the same colour
    v.label.setText(`${signOf(m)}${m.name} Lv${m.level}${[m.shield ? 'Khiên ' + m.shield : '', m.spikes, m.status, woundLabel(m.wounds)].filter(Boolean).map(x => ' · ' + x).join('')}`);
    markWounds(this, v, m.alive ? m.wounds : '');
    const far = Math.hypot(m.x - v.c.x, m.y - v.c.y);
    if (!shown || far > 120) v.c.setPosition(m.x, m.y); // hồi sinh, đổi map: tới thẳng chỗ mới
    if (m.x !== v.tx || m.y !== v.ty) v.speed = far / GLIDE_MS;
    v.tx = m.x; v.ty = m.y;
    v.c.setDepth(monsterDepth(v.c.y)); v.c.setVisible(visible || !!v.dyingAt); // chết: diễn xong mới ẩn, khác map: ẩn ngay
    if (!v.c.visible) v.act = undefined;
    if (visible && !m.hidden && !v.tag.visible) { this.layoutTags(); v.shift = v.wantShift; } // appears in its free place instead of sliding there
    v.tag.setVisible(visible && !m.hidden); this.placeTag(v);
    this.nextTagLayout = 0; // it may have stepped into another tag
    if (shown && visible && m.hp < v.lastHp) { // giật mình; đang ra đòn hoặc gồng tuyệt kỹ thì chỉ chớp đỏ, không ngắt động tác
      // So does a tick of damage over time: a flinch every second would look like a stun.
      if ((v.act && v.act.pose !== 'hurt' && this.time.now < v.act.until) || this.time.now - (v.tickedAt ?? -1e9) < 250) {
        v.img.setTint(0xff7a6b);
        this.time.delayedCall(130, () => { if (v.img.active) v.img.setTint(v.tint); });
      } else this.pose(v, 'hurt', v.way);
    }
    v.lastHp = m.hp; v.lastAlive = m.alive;
  }
  /** Walks every visible monster to where the server has it, and shows the frame that fits what it is doing. */
  animateMonsters(now: number, dt: number) {
    for (const v of this.monsterViews.values()) {
      if (!v.c.visible) continue;
      const slow = v.barW > 100 ? BOSS_SLOW : 1, push = pushOf(v.hit, now), t = poseTime(now, v.hit, v.act);
      if (!v.dyingAt) v.float = FLOATS.has(v.mobKey) && !this.reducedMotion.matches ? Math.sin((now + v.from) / 420) * 5 - 5 : 0;
      v.img.setPosition(push.x, v.float + push.y - v.look.rise);
      if (v.dyingAt) {
        if (now - v.dyingAt < clipMs('death', slow)) { this.animator.play(v.img, v.mobKey, 'death', now - v.dyingAt, v.way, slow); continue; }
        v.dyingAt = 0; v.c.setVisible(false);
        if (v.loot) this.collect(v.c.x, v.c.y);
        continue;
      }
      if (v.wounds?.length && !this.reducedMotion.matches && !this.effects.lean(now, this.game.loop.actualFps, true)) dripWounds(this, v, now);
      const dx = v.tx - v.c.x, dy = v.ty - v.c.y, left = Math.hypot(dx, dy), acting = v.act && t < v.act.until;
      if (left > 0.3) {
        const k = Math.min(1, v.speed * dt * 1000 / left);
        v.c.setPosition(v.c.x + dx * k, v.c.y + dy * k).setDepth(monsterDepth(v.c.y));
        this.placeTag(v); v.movedAt = now;
        if (Math.abs(dx) > 1 && !acting) v.way = dx < 0 ? -1 : 1;
      }
      if (acting) this.animator.play(v.img, v.mobKey, v.act.pose, t - v.act.start, v.act.way, slow);
      else if (now - (v.movedAt ?? -1e9) < 200) this.animator.play(v.img, v.mobKey, 'walk', t + v.from, v.way, slow);
      else this.animator.play(v.img, v.mobKey, 'idle', t + v.from, v.way, slow);
    }
  }
  /** Loot of an own kill: it leaves the ground once the body is gone, and we reach for it if our hands are free. */
  collect(x: number, y: number) {
    const c: any = this.room && this.sprites.get(this.room.sessionId); if (!c || this.selfBody.dead) return;
    this.animator.motes(x, y + 20, 9, { colours: GOLD, spread: 14, to: () => c });
    if (!c.movedAt && !this.autoFarm) this.selfBody.collect(x < c.x ? -1 : 1, this.time.now);
  }
  /** One player: riding, death, hurt, attack, chores, sitting, walking or just breathing. */
  animatePlayer(c: any, player: any, isMe: boolean, now: number) {
    const body = c.figure as Phaser.GameObjects.Image, dir = (body as any).dir || 'down', dead = player.hp <= 0;
    const moving = !!c.movedAt, way = dir === 'left' ? -1 : 1;
    if (isMe) {
      if (dead && !this.selfBody.dead) {
        this.selfBody.die(now); this.resetCameraZoom(); this.lastMoveAt = now;
        if (c.visible) this.animator.motes(c.x, c.y + 14, 26, { delay: 420, colours: GOLD });
      } else if (!dead && this.selfBody.dead) this.selfBody.revive();
      if (player.hp < c.lastHp && !dead) {
        if (this.selfBody.meditating) this.stopMeditate(false);
        this.lastMoveAt = now;
        this.selfBody.hurt(way, now);
      }
      c.lastHp = player.hp;
      this.ride(c, player, moving, dead || this.selfBody.isSittingOrStill(now), now); this.adorn(c, player, true, now);
      const pic = this.selfBody.picture(now, { dead, moving, mounted: !!(c.mountArt || c.sword.visible), dirWay: way, hit: c.hit, idleOffset: player.name.length * 170 });
      if (pic.kind === 'frame') { this.applyTexture(body.setFlipX(pic.flipX), pic.key, FIGURE_SCALE); return; }
      let look = this.lookOf(player, true, dir);
      if (!this.art.has(look)) {
        this.ensureTexture(look); look = this.lookOf(player, true);
        if (!this.art.has(look)) { this.applyTexture(body, look, FIGURE_SCALE); return; }
      }
      body.setData('wantKey', look).setScale(FIGURE_SCALE);
      body.setFlipX(pic.face ? (((body as any).diag || 0) < 0 && (dir === 'up' || dir === 'down')) : false);
      this.animator.play(body, standFrame(look), pic.pose, pic.elapsed, pic.way);
      if (pic.walkReset) { body.setRotation(0).setY(-c.lift); }
      return;
    }
    if (dead && !c.deadAt) {
      c.deadAt = now; c.act = undefined;
      if (c.visible) this.animator.motes(c.x, c.y + 14, 26, { delay: 420, colours: GOLD });
    } else if (!dead && c.deadAt) c.deadAt = 0;
    if (c.plain) { c.lastHp = player.hp; this.standPlain(c, player, dir, way, now); return; }
    if (player.hp < c.lastHp && !dead) {
      if (!c.act || c.act.still || now >= c.act.until) this.pose(c, 'hurt');
    }
    c.lastHp = player.hp;
    const t = poseTime(now, c.hit, c.act);
    if (c.act && (t >= c.act.until || (c.act.still && c.movedAt))) c.act = undefined;
    const sitting = player.meditating;
    this.ride(c, player, moving, dead || sitting || !!c.act?.still, now); this.adorn(c, player, false, now);
    let look = this.lookOf(player, false, dir);
    if (!this.art.has(look)) { // still loading: face the camera meanwhile, those frames load first
      this.ensureTexture(look); look = this.lookOf(player, false);
      if (!this.art.has(look)) { this.applyTexture(body, look, FIGURE_SCALE); return; }
    }
    body.setData('wantKey', look).setScale(FIGURE_SCALE); // a late load must not replace the frame below
    const face = !dead && !c.act; if (face) body.setFlipX(((body as any).diag || 0) < 0 && (dir === 'up' || dir === 'down'));
    else body.setFlipX(false);
    const still = standFrame(look);
    if (dead) this.animator.play(body, still, 'death', now - c.deadAt, way);
    else if (c.act) this.animator.play(body, still, c.act.pose, c.act.beat ? beatTime(c.act.beat, t - c.act.start) : t - c.act.start, c.act.way);
    else if (sitting) {
      const form = this.formOf(player, false), drawn = [0, 1, 2, 3].map(i => `cast-${form?.cast}-meditate-${i}`);
      if (form) for (const key of drawn) this.ensureTexture(key);
      if (form && drawn.every(key => this.art.has(key))) this.applyTexture(body.setFlipX(false), drawn[Math.floor(now / 420) % 4], FIGURE_SCALE);
      else this.animator.play(body, still, 'sit', now, way);
    }
    else if (!moving || c.mountArt || c.sword.visible) this.animator.play(body, still, 'idle', now + player.name.length * 170, way);
    else { this.animator.play(body, still, 'walk', now, way); body.setRotation(0).setY(-c.lift); } // drawn steps need no swing or bob
  }
  /** Somebody beyond the nearest people of a crowd: one still pose on foot or on a mount, nothing around the body. */
  standPlain(c: any, player: any, dir: Dir, way: 1 | -1, now: number) {
    const body = c.figure as Phaser.GameObjects.Image, dead = player.hp <= 0, sitting = player.meditating;
    if (c.look !== player.look) { this.adorn(c, player, false, now); this.undress(c, true); }
    c.bob = 0; body.setRotation(0);
    this.ride(c, player, false, dead || sitting, 0);
    let look = this.lookOf(player, false, dir);
    if (!this.art.has(look)) { this.ensureTexture(look); look = this.lookOf(player, false); }
    if (!this.art.has(look)) { this.applyTexture(body, look, FIGURE_SCALE); return; }
    body.setData('wantKey', look).setScale(FIGURE_SCALE);
    this.animator.play(body, standFrame(look), dead ? 'death' : sitting ? 'sit' : 'idle', dead ? now - c.deadAt : 0, way);
  }
  /** Hides or brings back what surrounds a body. adorn() shows the wings again by itself. */
  undress(c: any, plain: boolean) {
    c.orb.setVisible(!plain); c.ring.setVisible(!plain && !!c.worn.quang); c.aura.setVisible(!plain && !c.worn.quang);
    if (plain) for (const w of c.wings) w.setVisible(false);
    for (const tween of c.idle as Phaser.Tweens.Tween[]) if (plain) tween.pause(); else tween.resume();
  }
  /** Looks around a few times a second: how crowded the screen is, and who is near enough to be drawn in full. */
  watchCrowd(self: any, me: Phaser.GameObjects.Container, players: any) {
    const view = this.cameras.main.worldView, near: Neighbour[] = []; let seen = 0;
    this.sprites.forEach((c: any, id) => {
      const player = players.get(id); if (c === me || player?.map !== self.map) return;
      if (inView(view, c, 60)) seen++;
      near.push({ id, distance: Math.hypot(c.x - me.x, c.y - me.y), party: !!self.partyId && self.partyId === player.partyId });
    });
    this.crowd = crowdStep(seen, this.crowd);
    this.clearOnes = clearPeople(near, this.clearOnes);
    for (const { id } of near) {
      const c: any = this.sprites.get(id), plain = !this.clearOnes.has(id);
      if (c.plain === plain) continue;
      c.plain = plain; c.act = undefined; this.undress(c, plain);
    }
  }
  /** What is worn around the body: wings, ground circle, treasure and footprints. The same for every player on the map. */
  adorn(c: any, player: any, isMe: boolean, now: number) {
    if (c.look !== player.look) {
      const dressed = () => figureCode(c.look ?? '', player.weapon), old = dressed(); c.look = player.look; c.worn = itemsOf(player.look); c.rare = isRare(parseLook(player.look)); c.wingsAt = '';
      const { canh, quang, bao } = c.worn;
      for (const w of c.wings) w.setVisible(!!canh).setTint(canh?.tint ?? 0xffffff);
      c.ring.setVisible(!!quang).setTint(quang?.tint ?? 0xffffff); c.aura.setVisible(!quang);
      this.applyTexture(c.orb, bao?.art ?? 'artifact-orb');
      if (bao) this.ensureTexture(bao.art!, () => { if (c.active && c.look === player.look) c.orb.setScale(treasureFor('down').h / c.orb.height); }); else c.orb.setScale(1);
      if (old !== dressed()) this.unsew(old);
    }
    const own = isMe ? this.selfBody.outfit.kind !== 'default' : !!this.formOf(player, false), dead = player.hp <= 0, dir: Dir = c.figure.dir || 'down', still = this.reducedMotion.matches;
    c.orb.x = treasureFor(dir).x;
    if (c.worn.canh) {
      const show = !dead && !own && !(isMe && this.selfBody.isRaging(now)), { front, wings } = wingsFor(dir);
      if (c.wingsAt !== dir) {
        c.wingsAt = dir;
        wings.forEach((w, i) => { const img = c.wings[i]; this.applyTexture(img, w.side > 0 ? 'trang-suc/canh-phai' : 'trang-suc/canh-trai'); if (front) c.moveAbove(img, c.figure); else c.moveBelow(img, c.figure); });
      }
      const beat = still ? 0 : Math.sin(now / (c.movedAt ? 130 : 420)) * (c.movedAt ? 9 : 5);
      wings.forEach((w, i) => { c.wings[i].setVisible(show).setOrigin(w.side > 0 ? 0 : 1, 0.72).setDisplaySize(w.w, w.h).setPosition(w.x, w.y + c.figure.y).setAngle(w.angle - beat * w.side); });
    }
    if (c.worn.quang && !still) c.ring.setAlpha(0.8 + Math.sin(now / 500) * 0.2);
    if (c.rare && !dead && !still && c.visible && now > (c.nextGlow ?? 0)) { // low around the feet, so it never covers the figure
      c.nextGlow = now + 900;
      this.animator.motes(c.x, c.y + FOOT - 8, 1, { spread: 22, colours: [c.worn.canh?.tint ?? c.worn.y?.hem ?? 0xffe9a8] });
    }
    if (c.worn.dau && c.movedAt && c.visible && !dead && Math.hypot(c.x - (c.stepX ?? 0), c.y - (c.stepY ?? 0)) > 26) {
      const dx = c.x - (c.stepX ?? c.x), dy = c.y - (c.stepY ?? c.y); c.stepX = c.x; c.stepY = c.y; c.stepSide = -(c.stepSide ?? 1);
      if (Math.hypot(dx, dy) < 90) {
        const a = Math.atan2(dy, dx), print = this.lazyImg(c.x - Math.sin(a) * 6 * c.stepSide, c.y + FOOT + Math.cos(a) * 4 * c.stepSide, 'trang-suc/dau-chan').setDepth(2.9).setScale(0.36).setRotation(a - 0.45).setTint(c.worn.dau.tint ?? 0xffffff);
        this.tweens.add({ targets: print, alpha: 0, duration: 1500, delay: 300, onComplete: () => print.destroy() });
      }
    }
  }
  /** Thú cưỡi đang dùng, hoặc phi kiếm dưới chân khi có cánh và đang di chuyển. */
  ride(c: any, player: any, moving: boolean, onFoot: boolean, now: number) {
    const art = !onFoot && Object.hasOwn(MOUNT_ART, player.mount) ? MOUNT_ART[player.mount] : '', fly = !art && !onFoot && !!player.wing && moving;
    if (art !== (c.mountArt ?? '')) { c.mountArt = art; c.mount.setVisible(!!art); if (art) this.applyTexture(c.mount, art, 0.3); }
    if (art) {
      this.animator.play(c.mount, art, moving ? 'walk' : 'idle', now, c.figure.dir === 'left' ? -1 : 1);
      c.mount.y = FOOT - c.mount.displayHeight * (1 - c.mount.originY);
    }
    c.sword.setVisible(fly);
    if (fly) {
      const hover = this.reducedMotion.matches ? 0 : Math.sin(now / 200) * 2;
      c.sword.setAngle(flightAngle('fx-sword', c.figure.dir === 'left' ? -1 : 1, 0)).setTint(WING_TINT[player.wing] ?? 0xffffff).setPosition(0, FOOT - 14 + hover);
    }
    c.lift = art ? 28 : fly ? 18 : 0;
    c.figure.y = c.bob - c.lift;
  }
  /** Finds a free place for every tag on this map; update() then glides the tags there. */
  layoutTags() {
    const tags: Tag[] = [];
    for (const [id, v] of this.monsterViews) if (v.c.visible && v.img.visible && !v.dyingAt)
      tags.push({ id, x: v.c.x, top: v.c.y + TAG_TOP - v.look.tagUp, w: Math.max(v.label.width, v.barW, v.hpText.width), h: TAG_BOTTOM - TAG_TOP });
    for (const [id, shift] of spreadTags(tags, this.tagMemory)) this.monsterViews.get(id).wantShift = shift;
  }
  placeTag(v: any) {
    v.tag.setPosition(v.c.x, v.c.y + v.shift - v.look.tagUp);
    // A tag that had to leave is tied to its monster by a thin line.
    const line = v.shift < 0 ? -v.shift : v.shift + TAG_TOP - v.look.tagUp - 20; // up to the tag's lower edge, or from the feet down to its upper edge
    v.stem.setVisible(line > 12);
    if (line > 12) v.stem.setPosition(0, v.shift < 0 ? TAG_BOTTOM : TAG_TOP - line).setDisplaySize(2, line);
  }
  syncAllMonsters() {
    if (!this.room) return;
    (this.room.state as any).monsters.forEach((m: any) => this.syncMonster(m));
  }
  // ---- quest tracker HUD ----
  async fetchStory() {
    const token = (window as any).__auth?.token;
    if (!token) return;
    await this.storyReader.read(token, story => {
      if (token === (window as any).__auth?.token) { this.storyInfo = story; this.updateQuestTracker(); }
    });
  }
  private chestMarker?: Phaser.GameObjects.Text;
  updateQuestTracker() {
    const player = this.self(), state = player?.dungeonChestState;
    if (state === 'ready') {
      if (!this.chestMarker?.active) {
        // Place the personal chest beside its owner, even if a teammate finished the fight elsewhere.
        const x = player.x + (player.x < DUNGEON.arrival.x ? 100 : -100);
        this.chestMarker = this.add.text(x, player.y, 'Mở rương', {
          ...TYPE, color: '#ffe9a8', fontSize: '20px', backgroundColor: 'rgba(47,34,22,0.78)', padding: { x: 14, y: 14 },
        }).setOrigin(0.5).setDepth(9);
      }
    } else {
      this.chestMarker?.destroy(); this.chestMarker = undefined;
    }
    if (state) {
      const total = DUNGEON.monsters.filter(m => !m.boss).length;
      const action = state === 'claimed' ? 'Rời Bí cảnh' : state === 'ready' ? 'Mở rương'
        : player.dungeonMinions ? `Hạ quái ${total - player.dungeonMinions}/${total}` : 'Hạ thủ vệ';
      this.hud.quest('Bí cảnh', action, state === 'guarded' ? '' : byDevice('Bấm F', 'Chạm nút bên dưới'));
      return;
    }
    if (!this.storyInfo) { this.hud.quest('Nhiệm vụ thôn', `Gặp Trưởng thôn ở quảng trường, đứng gần rồi ${byDevice('bấm F', 'chạm Nói chuyện')}`, '', false); return; }
    const { chapter, total, current, lesson } = this.storyInfo;
    if (lesson) {
      this.hud.quest(lesson.name, lesson.objective, 'Đạt ' + lesson.goal);
      return;
    }
    const hint = this.storyInfo.realm && !this.storyInfo.claimable ? 'Nên có ' + this.storyInfo.realm : '';
    this.hud.quest(`Chính tuyến ${Math.min(chapter, total)}/${total}: ${current}`, this.objective(), hint);
  }
  objective() {
    if (this.storyInfo?.claimable) return 'Mở Nhiệm vụ để nhận thưởng chương';
    return this.storyInfo?.objective || 'Đã hoàn thành chính tuyến';
  }
  // ---- NPC tương tác phím F ----
  nearestNpc(): { npc: any; dist: number } | null {
    if (!this.room) return null;
    const st: any = this.room.state;
    const me: any = st.players.get(this.room.sessionId); if (!me) return null;
    let best: any = null, bestDist = 1e9;
    st.npcs.forEach((n: any) => {
      if (n.map !== baseMap(me.map)) return;
      const d = Math.hypot(n.x - me.x, n.y - me.y);
      if (d < bestDist) { bestDist = d; best = n; }
    });
    return best ? { npc: best, dist: bestDist } : null;
  }
  /** The gate or passage the player can take from here. */
  portalHere(): { portal: any; dist: number } | null {
    if (!this.room) return null;
    const st: any = this.room.state;
    const me: any = st.players.get(this.room.sessionId); if (!me) return null;
    let best: any = null, bestDist = 1e9;
    st.portals.forEach((pt: any) => {
      if (pt.map !== baseMap(me.map) || !canTake(pt, me)) return;
      const d = Math.hypot(pt.x - me.x, pt.y - me.y);
      if (d < bestDist) { bestDist = d; best = pt; }
    });
    return best ? { portal: best, dist: bestDist } : null;
  }
  interactDecision() {
    const portal = this.portalHere();
    return decideInteract({
      nightHerb: this.atNightHerb() ? NIGHT_HERB.name : undefined,
      nearNpc: this.nearestNpc(),
      portal: portal ? { ...portal, gated: hasGate(portal.portal) } : null,
      portalAdvice: portal ? placeAdvice(portal.portal.to, this.realmFor(portal.portal.to)) : '',
      farmSpot: this.farmSpot() ?? this.activityHere(),
    });
  }
  interactOrTravel(ask?: Ask) { // F: đang mở thoại thì đóng; còn lại theo quyết định chung ở interact.ts
    if (this.hud.talking) { const more = this.nextLine(); ask?.report(ask.label, more ? 'câu tiếp theo' : 'đã đóng hội thoại', true); return; }
    const state = this.self()?.dungeonChestState;
    if (state === 'ready' || state === 'claimed') {
      this.ask('dungeon', state === 'ready' ? 'chest' : 'leave', ask);
      return;
    }
    const { action } = this.interactDecision();
    switch (action.kind) {
      case 'herb': this.ask('pickHerb', undefined, ask); break;
      case 'talk': this.openDialogue(action.npc); ask?.report(ask.label, `đang nói chuyện với ${action.npc.name}`, true); break;
      case 'travel':
      case 'none': this.ask('travel', undefined, ask, 'interact'); break;
      case 'farm': void this.runFarm(action.action, ask?.report); break;
      case 'info': ask?.report(ask.label, action.text, true); break;
    }
  }
  atNightHerb() {
    const st: any = this.room?.state, me: any = st?.players.get(this.room!.sessionId);
    return !!me && st.nightHerb && me.map === NIGHT_HERB.map && Math.hypot(this.pos.x - NIGHT_HERB.x, this.pos.y - NIGHT_HERB.y) <= NIGHT_HERB.reach;
  }
  nightHerb: Phaser.GameObjects.GameObject[] = [];
  /** The herb is there only while the server says it grows. */
  drawNightHerb() {
    const st: any = this.room?.state, me: any = st?.players.get(this.room!.sessionId);
    const want = !!me && st.nightHerb && me.map === NIGHT_HERB.map;
    if (want === !!this.nightHerb[0]?.active) return;
    this.nightHerb.forEach(o => o.destroy()); this.nightHerb = [];
    if (!want) return;
    const { x, y } = NIGHT_HERB;
    this.nightHerb = [
      this.add.circle(x, y, 30, 0x7be0c3, 0.35).setDepth(-1.7),
      this.lazyImg(x, y, 'herbs').setDepth(-1.6).setScale(0.6).setTint(0x9be7ff),
      this.add.text(x, y - 46, NIGHT_HERB.name, { ...TYPE, fontSize: '16px', color: '#bff3ff', stroke: '#10241a', strokeThickness: 3 }).setOrigin(0.5).setDepth(8.5),
    ];
  }
  activityCooldowns: Record<string, number> = {};
  activityMarkers = new Map<string, Phaser.GameObjects.Container>();
  availableSpot(s: ActivitySpot) {
    if (s.kind === 'encounter') return encounterAt(this.clock.now()) === s.id && !(this.activityCooldowns.encounter > Date.now());
    return s.kind === 'fish' || !(this.activityCooldowns[s.id] > Date.now());
  }
  visitActivity(kind: Activity) {
    const dist = (s: ActivitySpot) => Math.hypot(s.x - this.pos.x, s.y - this.pos.y);
    const spot = ACTIVITY_SPOTS.filter(s => s.kind === kind && this.availableSpot(s)).sort((a, b) => dist(a) - dist(b))[0];
    if (!spot) {
      this.panel.close();
      this.showToast(kind === 'herb' ? 'Linh Thảo chưa mọc lại' : 'Chưa có kỳ ngộ, hãy quay lại sau một phút');
      return;
    }
    this.startNpcNav({ npcId: spot.id, npcName: spot.name, map: spot.map, mapName: 'Sương Khẩu', chapter: 0, reach: ACTIVITY_REACH - 10 });
  }
  drawActivities() {
    const map = this.self()?.map;
    for (const s of ACTIVITY_SPOTS) {
      const marker = this.activityMarkers.get(s.id);
      if (map !== s.map || !this.availableSpot(s)) {
        marker?.destroy(); this.activityMarkers.delete(s.id); continue;
      }
      if (marker?.active) continue;
      const ring = this.add.ellipse(0, FOOT, 76, 36, 0x7be0c3, 0.35).setStrokeStyle(2, 0xffdf90);
      const label = this.add.text(0, -32, s.name, { ...TYPE, fontSize: '16px', color: '#fff2bc', stroke: '#10241a', strokeThickness: 3 }).setOrigin(0.5);
      const group = this.add.container(s.x, s.y, [ring, label]).setDepth(-1.5);
      if (s.kind === 'herb') group.add(this.lazyImg(0, 12, 'herbs').setScale(0.6));
      this.activityMarkers.set(s.id, group);
    }
  }
  activityHere(): FarmSpot | undefined {
    const me = this.self();
    const s = me && ACTIVITY_SPOTS.find(spot => this.availableSpot(spot) && inReach(spot, me));
    if (!s) return;
    if (s.kind === 'encounter') {
      const labels = s.id === 'chess' ? ['Xin chỉ giáo', 'Mở túi dưới bàn'] : ['Uống nước suối', 'Vớt đá sao'];
      return { text: s.name, choices: labels.map((label, choice) => ({ label, path: '/extras/cultivation/encounter', body: { choice } })) };
    }
    const label = s.kind === 'fish' ? 'Thả câu' : 'Hái Linh Thảo';
    return { text: label, primary: { label, path: '/extras/gather/' + s.kind, body: {} }, choices: [] };
  }
  farmSpot() {
    const me: any = this.room?.state.players.get(this.room.sessionId);
    return me && baseMap(me.map) === FARM_MAP ? this.farm.spot(this.pos.x, this.pos.y) : undefined;
  }
  async runFarm(action: FarmAction, report: Report = logReport) {
    if (this.farmBusy) return; // a second press would act on what the first one is about to change
    this.farmBusy = true;
    this.farm.used(action);
    if (!await runAction(action.path.startsWith('/extras/') ? action.label : 'Nông trại', action.path, action.body, report) && report === logReport) this.showToast('Chưa làm được, xem lý do trong khung chat');
    this.farmBusy = false;
  }
  openDialogue(npc: any) {
    this.stopWalk();
    this.finger.drop();
    const self = this.self();
    if (self && Math.hypot(self.x - this.pos.x, self.y - this.pos.y) > 0.5) this.room?.send('move', this.pos);
    this.dialogueProtectionUntil = 0;
    this.hud.talkProtection('Đang xác nhận với máy chủ…');
    this.dialogueNpcId = npc.id;
    this.startTalk(npc, npc.dialogue || '…');
    this.hud.prompt('');
    this.stopMeditate(true);
    this.room?.send('npcTalk', { npcId: npc.id, protect: true }); // server trả thoại + thưởng lần đầu qua onMessage('npcTalk')
  }
  talk = { npc: undefined as any, lines: [] as Line[], at: 0, reward: '' };
  /** The greeting comes from the server, what follows from story-lines.ts. */
  startTalk(npc: any, greeting: string) {
    const lines = linesFor(npc.id, greeting, this.storyInfo?.chapter ?? 0, this.storyInfo?.lesson?.rank);
    this.talk = { npc, lines, at: 0, reward: '' };
    warmPortraits(lines.map(l => [lookOfSpeaker(l.by ?? npc.id)?.face ?? '', l.mood]));
    this.drawTalk();
  }
  drawTalk() {
    const { npc, lines, at, reward } = this.talk, line = lines[at], id = line.by ?? npc.id;
    const who = id === npc.id ? npc : id === 'uyen-nhi' ? { name: daoAnhName('Uyển Nhi'), role: 'Bạn của Vạn Linh Cốc' } : this.npcById(id) ?? npc;
    const look = lookOfSpeaker(id), last = at === lines.length - 1;
    const npcs: { id: string; name: string; map: string }[] = [];
    if (this.room?.state) (this.room.state as any).npcs.forEach((n: any) => npcs.push({ id: n.id, name: n.name, map: n.map }));
    const nextNpc = last && this.storyInfo && !this.storyInfo.awaitClaim ? nextNpcFor({
      chapter: this.storyInfo.lesson ? 2 : this.storyInfo.chapter, claimable: this.storyInfo.claimable, currentNpcId: npc.id,
      scenes: SCENES, npcs, mapNames: MAP_NAMES,
    }) : undefined;
    this.pendingNextNpc = nextNpc;
    this.hud.talk({ name: who.name, role: who.role || '', realm: look?.realm ?? '', face: look?.face, mood: line.mood, line: line.text, more: !last,
      reward: at === 0 ? reward : '', step: last && this.storyInfo ? `${this.storyInfo.lesson?.name ?? this.storyInfo.current}: ${this.objective()}` : '',
      nextNpc: nextNpc ? { label: `Đi tới ${nextNpc.npcName} (${nextNpc.mapName})` } : undefined });
  }
  /** Returns false when the conversation is over and closes. */
  nextLine(): boolean {
    if (!this.hud.talking) return false;
    if (this.talk.at >= this.talk.lines.length - 1) { this.closeDialogue(); return false; }
    this.talk.at++; this.drawTalk(); return true;
  }
  npcById(id: string): any { let found: any; if (this.room?.state) (this.room.state as any).npcs.forEach((n: any) => { if (n.id === id) found = n; }); return found; }
  onNpcTalk(m: any) {
    if (!m) return;
    const open = this.hud.talking && m.npcId === this.dialogueNpcId;
    if (m.error) {
      if (open) this.hud.talkProtection('');
      if (open) { this.talk.lines = [{ mood: 'lanh', text: m.error === 'too_far' ? 'Hãy lại gần hơn rồi nói chuyện.' : String(m.error) }]; this.talk.at = 0; this.drawTalk(); }
      return;
    }
    if (open) this.onTalkProtection(m);
    const reward = m.reward ? `+${m.reward.spiritStones} Linh Thạch, +${m.reward.cultivation} tu vi` : '';
    if (open && reward) { this.talk.reward = `Quà gặp mặt: ${reward}`; this.drawTalk(); }
    if (m.reward) this.showToast(`${m.name}: ${reward}`);
    this.advanceOnboarding('talk');
    void this.fetchStory(); // gặp NPC có thể mở bước chính tuyến tiếp theo
  }
  onTalkProtection(m: { npcId: string; remainingMs?: number; safeZone?: boolean }) {
    if (!this.hud.talking || m.npcId !== this.dialogueNpcId) return;
    const remaining = m.remainingMs ?? 0;
    this.dialogueProtectionUntil = remaining > 0 ? performance.now() + remaining : 0;
    this.hud.talkProtection(
      remaining > 0 ? 'Đang được bảo vệ'
        : m.safeZone ? 'Trong vùng an toàn quanh NPC'
        : 'Chưa được bảo vệ. Hãy để ý quái xung quanh.',
    );
  }
  closeDialogue() {
    if (this.dialogueNpcId && !this.dropped && this.room?.connection.isOpen) this.room.send('npcTalkEnd');
    if (this.dialogueNpcId) this.lastMoveAt = this.time.now;
    this.dialogueProtectionUntil = 0;
    this.dialogueNpcId = ''; this.pendingNextNpc = undefined; this.hud.endTalk();
  }
  startNpcNav(target: NextNpcTarget) {
    const st: any = this.room?.state, me: any = st?.players.get(this.room?.sessionId);
    if (!this.room || !me || !this.room.connection.isOpen) return;
    if (me.hp <= 0) { this.showToast('Đang trọng thương, chưa thể tự di chuyển'); return; }
    const portals = [...st.portals];
    const started = this.npcNav.start(target, me.map, portals);
    if (!started.ok) { this.showToast(`Không có đường đi tới ${target.mapName} từ nơi này`); return; }
    this.closeDialogue();
    this.hud.toggleMap(false);
    this.panel.close();
    this.stopAuto();
    this.stopMeditate(true);
    this.finger.drop();
    this.hud.nav(`Đang đi tới ${target.npcName} (${target.mapName})`);
  }
  cancelNpcNav() {
    if (!this.npcNav.active) return;
    this.npcNav.cancel();
    this.hud.nav();
    this.stopWalk();
  }
  tickNpcNav(self: any, now: number) {
    const active = this.npcNav.active;
    if (!active) return;
    if (this.dropped || !this.room?.connection.isOpen) return;
    if (self.hp <= 0 || this.autoFarm) { this.cancelNpcNav(); return; }
    const st: any = this.room!.state;
    const spot = ACTIVITY_SPOTS.find(s => s.id === active.npcId);
    const npc = spot ?? (baseMap(self.map) === baseMap(active.map) ? this.npcById(active.npcId) : undefined);
    const npcs = npc ? [npc] : [];
    const portals = this.npcNav.needsPortals(self.map) ? [...st.portals] : [];
    const step = this.npcNav.step({ map: self.map, pos: this.pos, serverPos: self, now, npcs, portals, canTakePortal: canTake, hasWalkGoal: !!this.walk.goal });
    if (step.kind === 'walk' && step.retarget) {
      this.walkOnMap(self.map, step.to);
    } else if (step.kind === 'wait') {
      this.stopWalk();
    } else if (step.kind === 'portal') {
      this.stopWalk();
      this.room!.send('move', this.pos);
      this.room!.send('travel');
    } else if (step.kind === 'arrive') {
      this.hud.nav();
      this.stopWalk();
      if (spot) this.showToast(this.availableSpot(spot) ? 'Chạm nút tương tác hoặc nhấn F' : 'Địa điểm này hiện chưa có hoạt động');
      else this.openDialogue(step.npc);
    } else if (step.kind === 'error') {
      this.hud.nav();
      this.stopWalk();
      const text = step.reason === 'unreachable' ? `Không có đường đi tới ${active.mapName} từ nơi này`
        : step.reason === 'missing_npc' ? `Không tìm thấy ${active.npcName}`
        : 'Không thể qua cổng, đã dừng tự di chuyển';
      this.showToast(text);
    }
  }
  updateInteractPrompt() {
    if (!this.room) return;
    if (this.hud.talking) { // đi xa NPC đang thoại thì tự đóng
      const speaker = this.npcById(this.dialogueNpcId), self = this.self();
      const talkDist = speaker && self && speaker.map === baseMap(self.map)
        ? Math.hypot(speaker.x - this.pos.x, speaker.y - this.pos.y) : Infinity;
      if (talkDist <= NPC_TALK_RANGE - 20) {
        if (this.dialogueProtectionUntil) {
          const left = this.dialogueProtectionUntil - performance.now();
          if (left <= 0) {
            this.dialogueProtectionUntil = 0;
            this.hud.talkProtection('Đã hết bảo vệ. Quái có thể tấn công.');
          } else if (left <= 10_000) {
            this.hud.talkProtection(`Hết bảo vệ sau ${Math.ceil(left / 1000)} giây`, true);
          }
        }
        this.hud.choices([]); return;
      }
      this.closeDialogue();
    }
    const decision = this.interactDecision();
    this.hud.choices(decision.choices, i => {
      const choice = decision.choices[i];
      if (choice?.kind === 'travel') this.ask('travel', undefined, undefined, 'interact');
      else if (choice?.kind === 'farm') void this.runFarm(choice.action);
    });
    const state = this.self()?.dungeonChestState;
    if (state === 'ready' || state === 'claimed') this.hud.prompt(state === 'ready' ? 'Mở rương' : 'Rời Bí cảnh');
    else this.hud.prompt(decision.prompt, decision.info);
    this.refreshOnboarding();
  }
  tickClock() {
    this.farm.tick();
    const now = this.clock.now(), gameMin = Math.floor(this.clock.hour() * 60);
    const hh = Math.floor(gameMin / 60), mm = gameMin % 60;
    const phase = hh < 5 ? 'Đêm' : hh < 11 ? 'Sáng' : hh < 17 ? 'Chiều' : hh < 20 ? 'Hoàng hôn' : 'Đêm';
    if (this.sky.tick(now, this.effects.level === 'lean')) { this.lighting.tint = WEATHER_TINT[this.sky.now]; if (this.room) (window as any).__sysLog?.(`Thời tiết đổi: ${WEATHER_NAMES[this.sky.now]}`); }
    this.hud.time(`${phase}, ${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`, WEATHER_NAMES[this.sky.now] + this.bossNotice(now), (this.room?.state as any)?.events ?? '');
    if (this.lighting.awake) this.lighting.awake = housesAwake(now);
    this.lighting.tick(now);
    document.body.classList.toggle('dem', this.lighting.now.lamp > 0.6); // the interface turns dark with the world
  }
  /** Next to the weather: when the world boss comes, or where it is. */
  bossNotice(now: number) {
    const turn = bossTurn(now); if (!turn || !this.room) return '';
    if (!turn.here) return `, boss sau ${minutesUntil(turn, now)} phút`;
    return (this.room.state as any).bossHere ? `, boss ở ${MAP_NAMES[WORLD_BOSS.map]}` : '';
  }
  drawMinimap() {
    const st: any = this.room?.state, me: any = st?.players.get(this.room!.sessionId); if (!me) return;
    let boss: any, near = 760;
    st.monsters.forEach((m: any) => { const d = m.boss && m.alive && m.map === me.map ? Math.hypot(m.x - me.x, m.y - me.y) : near; if (d < near) { near = d; boss = m; } });
    this.hud.boss(boss);
    const painted = [streamed(me.map) ? overview(me.map) : `nen/${themeOf(me.map)}`];
    const images = painted.map(key => this.textures.exists(key) ? this.textures.get(key).getSourceImage() as HTMLImageElement : undefined);
    const things = (this.worldObjects as any[]).filter(o => o.getData?.('art')).map((o): Thing => ({ art: o.getData('art').replace(/^\w+\//, ''), x: o.x, y: o.y }));
    this.hud.minimap(me, st, `${me.map} ${things.length} ${images.map(Boolean)}`, (w, h) => sketch(w, h, mapSize(me.map), groundColour(me.map), things, images));
  }
  effects = new EffectBudget(savedEffects());
  tribulation = new TribulationFx(this, {
    me: () => this.self(),
    anchor: () => { const me = this.self(); return me && me.hp > 0 ? this.sprites.get(this.room!.sessionId) : undefined; },
    lean: () => this.effects.lean(this.time.now, this.game.loop.actualFps, true, this.crowd > 0),
    calm: () => this.reducedMotion.matches,
    warned: () => this.skillFx.hasWarning,
    img: (x, y, key) => this.lazyImg(x, y, key),
    pose: (pose, ms) => {
      const c: any = this.room && this.sprites.get(this.room.sessionId);
      if (c) this.selfBody.tribulationPose(pose, ms, this.myDirWay(), this.time.now);
    },
    motes: (x, y, count, colours) => this.animator.motes(x, y, count, { colours, spread: 40 }),
    open: () => { this.panel.close(); this.stopMeditate(false); this.lastMoveAt = this.time.now; }, // do not sit down in the middle of it
    release: () => this.refreshHud?.(),
  });
  refreshHud?: () => void;
  /** Our own player in the room. */
  self(): any { return (this.room?.state as any)?.players.get(this.room!.sessionId); }
  skillFx = new SkillFx(this, (x, y, key) => this.lazyImg(x, y, key), (x, y, color, n) => this.burst(x, y, color, n));
  /** The skills of other players, in layers of their own. */
  crowdLayers = new CrowdLayers(this);
  otherFx = new SkillFx(this, (x, y, key) => this.lazyImg(x, y, key), (x, y, color, n) => this.burst(x, y, color, n, this.toAir), (o, band) => this.crowdLayers.put(o, band));
  private toAir = <T extends Phaser.GameObjects.GameObject>(o: T): T => this.crowdLayers.put(o, 'air');
  /** How crowded the screen is, and who is drawn in full: see watchCrowd(). */
  crowd: Step = 0; clearOnes = new Set<string>(); nextCrowdCheck = 0;
  private lookNow(plain = false): OtherLook { return otherLook(this.effects.level, this.crowd, this.effects.slow(this.time.now, this.game.loop.actualFps), plain); }
  /** How to draw the cast of another player, or 'unseen' when nothing of it reaches the screen. */
  private otherCast(v: VfxMessage): { look: OtherLook; fx: SkillFx } | 'unseen' {
    const view = this.cameras.main.worldView, caster: any = vfxPlayer(this.sprites, v.fromKind, v.fromId);
    if (!castInView(view, v) && !v.heals?.some(heal => inView(view, heal, 100))) return 'unseen';
    return { look: this.lookNow(!!caster?.plain), fx: this.otherFx };
  }
  beat = new UltBeat(this); smoke = new SmokeField(this);
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** Decorative tweens go through here, so they stop and start with the OS setting (followed in create()). */
  ambient = new Ambient<object, Phaser.Tweens.Tween>({ add: config => this.tweens.add(config) }, this.reducedMotion.matches);
  /** The boss bar is HTML above the canvas, so a warning has to stay below it. */
  warnRoom = () => {
    const view = this.cameras.main.worldView, bar = document.getElementById('boss')!.getBoundingClientRect(); // all zero while hidden
    return { top: view.y, clear: Math.max(view.y, pageToMap({ x: 0, y: bar.bottom }, this.game.canvas.getBoundingClientRect(), view).y) + 16 };
  };
  playCombatCue(v: VfxMessage, phase: 'release' | 'contact') {
    const cue = combatCue(v, phase, isOwnVfx(v, this.room?.sessionId), this.self()?.map);
    if (cue) gameAudio.play(cue);
  }
  playVfx(v: VfxMessage) {
    const { main: color, pale } = ELEMENTS[elementOf(v.weapon)];
    const ult = v.skill === 'r' && !v.heals, mine = isOwnVfx(v, this.room?.sessionId);
    let wait: number | undefined;
    if (mine) { // cast attack/cast của Đạo Ảnh đang mặc (kể cả treo máy/nút cảm ứng)
      const me = this.sprites.get(this.room!.sessionId);
      const way: 1 | -1 | undefined = v.tx === v.x ? undefined : v.tx < (me?.x ?? v.x) ? -1 : 1;
      wait = this.selfBody.confirmSkill(v.heals ? 'e' : v.skill, v.weapon, way, this.myDirWay(), this.time.now);
      this.hud.cooldown(v.soul ?? v.skill); if (!v.soul) this.autoFarm?.used(v.skill, performance.now());
      if ((v.dmg ?? 0) > 0 && v.target) this.advanceOnboarding('attack');
      if (v.targetKind === 'monster' && v.targetId === WORLD_BOSS_ID) this.bossJoined = bossTurn(this.clock.now())?.at ?? 0;
      // From Thông Mạch, so the early realms stay small. Full screen, so only for a hit the player asked for, and after the skill itself has been seen.
      if (ult && !this.autoFarm && tierOf(v.vfxTier ?? v.realm) >= 3) this.time.delayedCall(1900, () => { if (this.room) this.rageMode(); });
    }
    if (!mine) this.poseCaster(v);
    wait ??= this.releaseIn(v);
    if ((v.dmg ?? 0) > 0 && v.target) this.recordMonsterHit(v, wait);
    for (const hit of v.others ?? []) this.recordMonsterHit({ ...v, targetId: hit.id, targetKind: 'monster', tx: hit.x, ty: hit.y, dmg: hit.dmg }, wait);
    if (v.skill === 'mend') { this.mendLight(v); return; }
    if (v.skill === 'telegraph') {
      gameAudio.play('warning');
      this.resetCameraZoom();
      const duration = Math.max(500, Number(v.warningMs) || 2500), boss = vfxMonster(this.monsterViews, v.fromKind, v.fromId);
      this.skillFx.warn(v.x, v.y, v.radius ?? 0, duration, v.skillName, () => !boss?.dyingAt, this.reducedMotion.matches, this.warnRoom);
      return;
    }
    const other = !mine && v.fromKind === 'player' ? this.otherCast(v) : undefined;
    if (other === 'unseen') {
      if ((v.dmg ?? 0) > 0) this.damageText(v.tx, v.ty, v.dmg, false);
      this.splashImpact(v, true, false, undefined, color);
      return;
    }
    const { look, fx } = other ?? { look: undefined, fx: this.skillFx };
    // skill name banner; the plain blow of a monster comes every second and needs no name
    const byMob = v.skill === 'normal' && v.fromKind === 'monster';
    if (!byMob && (!look || look.words)) {
      const banner = this.add.text(v.x, v.y - 78, v.skillName, { ...TYPE, fontSize: ult ? '24px' : '17px', color: '#ffe9a8', stroke: '#3a2a10', strokeThickness: 4 }).setOrigin(0.5).setDepth(20);
      this.tweens.add({ targets: banner, y: v.y - 112, alpha: 0, duration: 1100, onComplete: () => banner.destroy() });
    }
    if (v.skill === 'shot') { this.bossShot(v, color); return; }
    if (v.heals) {
      if (v.skill === 'r') this.playCombatCue(v, 'release');
      for (const { x, y, amount } of v.heals) {
        fx.heal({ x, y, tx: x, ty: y, main: color, pale, phantom: weaponIcons(v.weapon)[2] }, look?.size, look && !look.art);
        if (!look || look.art) this.shockwave(x, y + 18, color, 84 * (look?.size ?? 1), 0, 0.4, look && 'air');
        if (amount && (!look || look.words || this.isHere(x, y))) this.damageText(x, y, -amount, false);
      }
      if (v.skill === 'r') return;
    }
    const whole = planFor(v.skill, v.vfxTier ?? v.realm, !look && this.effects.lean(this.time.now, this.game.loop.actualFps, mine, this.crowd > 0), mine), plan = look ? otherPlan(whole, look) : whole;
    const cast: Cast = { x: v.x, y: v.y, tx: v.tx, ty: v.ty, main: color, pale, phantom: v.weapon === 'Kiếm' ? 'chieu/sword' : weaponIcons(v.weapon)[2] };
    fx.around(cast, plan);
    if (v.skill !== 'e' && v.skill !== 'artifact' && !v.radius) this.time.delayedCall(wait, () => {
      this.playCombatCue(v, 'release');
      fx.slash(cast, plan.scale);
    });
    if (v.skill === 'e' || v.skill === 'artifact') { // heal / artifact glow column
      this.playCombatCue(v, 'release');
      const art = this.castSpell(v, plan, pale, HEAL_LEAD, look), land = () => {
        art?.strike(); if (!look || look.art) this.shockwave(v.tx, v.ty + 18, color, 84 * (look?.size ?? 1), 0, 0.4, look && 'air');
        if (!look || look.words) this.damageText(v.tx, v.ty, v.dmg, false);
      };
      if (art) this.tweens.addCounter({ duration: HEAL_LEAD, onComplete: land }); // the clock of the frames, so none is cut off
      else { fx.heal(cast, look?.size, look && !look.art); land(); }
      return;
    }
    if (v.radius) { this.skillFx.endWarning(v.x, v.y); this.impact(v, color, plan.scale); return; } // tuyệt kỹ boss nổ ngay tại chỗ, không có đạn bay
    // đạn bay tới mục tiêu; viên đầu tiên chạm thì mới nổ và hiện sát thương
    fx.phantoms(cast, plan);
    const n = plan.trail && (ult || v.skill === 'w') ? 3 : 1, flight = flightMs(v.tx - v.x, v.ty - v.y), art = this.castSpell(v, plan, pale, wait + flight, look);
    const fxKey = flightArt(v.weapon), hand = handAt(v.x, v.y, v.tx, v.ty), size = (0.3 + plan.tier * 0.05) * (look?.size ?? 1);
    this.time.delayedCall(wait, () => { for (let i = 0; i < n; i++) {
      const spread = (i - (n - 1) / 2) * 26, tx = v.tx + spread * 0.3, ty = v.ty - 16 + spread * 0.2;
      const proj = this.lazyImg(hand.x, hand.y, fxKey).setDepth(15).setScale(size * 0.4).setAngle(flightAngle(fxKey, tx - hand.x, ty - hand.y));
      if (look) this.toAir(proj);
      const trail = plan.trail && this.time.addEvent({ delay: 28, repeat: 9, callback: () => {
        const ghost = dot(this, proj.x, proj.y, 5, color, 0.55).setDepth(14);
        this.tweens.add({ targets: ghost, alpha: 0, scale: ghost.scale * 0.2, duration: 260, onComplete: () => ghost.destroy() }); } });
      if (trail) proj.once('destroy', () => trail.destroy());
      this.tweens.add({ targets: proj, x: tx, y: ty, scale: size, duration: flight + i * 45,
        onComplete: () => { proj.destroy(); if (i === 0) this.impact(v, color, plan.scale, art, look); else this.burst(v.tx, v.ty - 14, color, 6); } });
    } });
  }
  /** Loads the skills of our own weapon when a monster is about a screen away, so that a walk through the village downloads nothing. */
  fetchSpells() {
    const st: any = this.room?.state, me: any = st?.players.get(this.room!.sessionId), names = Object.values(SKILLS[me?.weapon] ?? {});
    if (names.length && [...st.monsters.values()].some((m: any) => m.alive && m.map === me.map && Math.hypot(m.x - me.x, m.y - me.y) < 900)) this.ensureTexture(spellFrames(names[0])[0]);
  }
  /** Starts the drawn frames of a player's skill, `lead` ms before it lands. Undefined while there are none to show: the old still image serves then. */
  castSpell(v: VfxMessage, plan: Plan, colour: number, lead: number, look?: OtherLook): Spell | undefined {
    const name = SKILLS[v.weapon]?.[v.skill];
    if (!name || v.fromKind === 'monster' || (look && !look.art)) return undefined;
    const keys = spellFrames(name), ready = keys.filter(key => this.art.has(key));
    if (ready.length < keys.length) { for (const key of keys) this.ensureTexture(key); return undefined; }
    const target = vfxMonster(this.monsterViews, v.targetKind, v.targetId), ground = v.ty + (target ? this.feetOf(target) - target.c.y : FOOT);
    const spot = spellSpot(name, v.skill, v, plan.scale, ground, target?.barW > 100);
    if (look) return playSpell(this, keys, key => this.art.get(key), v.skill, spot, lead, { calm: this.reducedMotion.matches, sparks: 0, colour }, () => false, undefined, img => this.crowdLayers.put(img, this.bandOf(look, spot.depth)));
    return playSpell(this, keys, key => this.art.get(key), v.skill, spot, lead,
      { calm: this.reducedMotion.matches, sparks: plan.trail ? (v.skill === 'normal' ? 3 : 6) : 0, colour }, () => this.skillFx.hasWarning, plan.trail ? this.smoke.over(spot) : undefined); // reduced effects: the drawing alone
  }
  /** A support monster heals its neighbour: a green thread between them, and the health it gives. */
  mendLight(v: VfxMessage) {
    const thread = this.add.graphics().setDepth(15);
    thread.lineStyle(6, 0x2f9c5c, 0.5).lineBetween(v.x, v.y, v.tx, v.ty).lineStyle(2, 0xc8ffd8, 1).lineBetween(v.x, v.y, v.tx, v.ty);
    this.tweens.add({ targets: thread, alpha: 0, duration: 700, delay: 150, onComplete: () => thread.destroy() });
    this.shockwave(v.x, v.y + FOOT, 0x7dffa6, 60); this.shockwave(v.tx, v.ty + FOOT, 0x7dffa6, 48, 120);
    this.damageText(v.tx, v.ty, v.dmg, false);
  }
  /** The picture of a skill cast by somebody else lies over the figures only where our own would, and only while few people are around. */
  private bandOf(look: OtherLook, depth: number): Band { return look.over && depth > 8 ? 'air' : 'ground'; }
  /** Whether our own body stands at this place. */
  private isHere(x: number, y: number) { const me = this.self(); return !!me && Math.hypot(me.x - x, me.y - y) < 60; }
  /** All that a crowd leaves of a hit: a dot of light that opens where the blow touches. */
  private touch(v: VfxMessage, color: number, size: number) {
    const { x, y } = touchPoint(v), light = [dot(this, x, y - 14, 8 * size, 0xffffff, 0.9), ring(this, x, y - 14, 'thick', size * 0.5, color)];
    for (const o of light) { this.toAir(o).setDepth(15); this.tweens.add({ targets: o, scale: o.scale * 3, alpha: 0, duration: 260, ease: 'Quad.Out', onComplete: () => o.destroy() }); }
  }
  /** What a boss throws at a player out of its reach: it flies from the boss after its target and strikes when the server takes the health. */
  bossShot(v: VfxMessage, color: number) {
    const target = vfxPlayer(this.sprites, v.targetKind, v.targetId);
    const aim = () => target?.active ? { x: target.x, y: target.y } : { x: v.tx, y: v.ty };
    const key = flightArt(v.weapon), from = { x: v.x, y: v.y - 30 }, map = this.posMap;
    const ball = this.lazyImg(from.x, from.y, key).setDepth(15).setScale(0.5);
    this.burst(from.x, from.y, color, 10);
    let nextGhost = 0;
    this.tweens.addCounter({ from: 0, to: 1, duration: Number(v.flightMs) || BOSS_SHOT.flightMs, onUpdate: tween => {
      const k = tween.getValue() ?? 1, to = aim(), x = from.x + (to.x - from.x) * k, y = from.y + (to.y - 14 - from.y) * k;
      ball.setAngle(flightAngle(key, x - ball.x, y - ball.y)).setPosition(x, y);
      if (this.time.now < nextGhost || this.reducedMotion.matches) return;
      nextGhost = this.time.now + 28;
      const ghost = dot(this, x, y, 8, color, 0.6).setDepth(14);
      this.tweens.add({ targets: ghost, alpha: 0, scale: ghost.scale * 0.2, duration: 420, onComplete: () => ghost.destroy() });
    }, onComplete: () => {
      ball.destroy();
      if (this.room && this.posMap === map) { const { x, y } = aim(); this.impact({ ...v, tx: x, ty: y, dmg: undefined }, color); }
    } });
  }
  /** Ms until the blow leaves the hand. Our own body started to move at the key press, before the server answered. Monsters strike at once. */
  releaseIn(v: VfxMessage): number {
    if (v.fromKind === 'monster') return 0;
    const plain = v.skill === 'normal';
    if (isOwnVfx(v, this.room?.sessionId)) return this.selfBody.releaseIn(v.skill, v.weapon, this.time.now);
    return plain ? beatOf(v.weapon)[0] : RELEASE_MS;
  }
  /** The monster or the other player behind a vfx message moves with it. */
  poseCaster(v: VfxMessage) {
    const way = v.tx < v.x ? -1 : 1;
    if (v.fromKind === 'monster') {
      const mob = vfxMonster(this.monsterViews, v.fromKind, v.fromId);
      if (mob && !mob.dyingAt) {
        if (v.skill === 'telegraph') this.pose(mob, 'charge', mob.way, Math.max(500, Number(v.warningMs) || 2500));
        else if (v.radius || mob.act?.pose !== 'charge' || this.time.now >= mob.act.until) { // an ordinary blow does not break the wind-up
          if (!v.radius) mob.way = way;
          mob.act = undefined;
          this.pose(mob, 'attack', mob.way, clipMs('attack', mob.barW > 100 ? BOSS_SLOW : 1));
        }
      }
      return;
    }
    const c: any = vfxPlayer(this.sprites, v.fromKind, v.fromId);
    if (!c || c.plain) return;
    const beat = v.skill === 'normal' ? beatOf(v.weapon) : undefined;
    if (beat && c.act?.beat && this.time.now - c.act.start >= beat[0] + beat[1]) c.act = undefined; // the network brought the next blow a little early
    this.pose(c, !v.heals && ['normal', 'q', 'w', 'r'].includes(v.skill) ? 'attack' : 'cast', v.tx === v.x ? undefined : way, beat && BLOW_MS, false, beat);
  }
  /** Our own ultimate has touched its target: we both hold still, and the image of the monster is thrown back. */
  holdHit(v: VfxMessage) {
    const { now } = this.time, c: any = this.sprites.get(this.room!.sessionId), mob = vfxMonster(this.monsterViews, v.targetKind, v.targetId);
    if (mob) mob.hit = hitBy(mob.hit, now, v, { x: v.tx, y: v.ty }, mob.barW <= 100);
    if (!c) return;
    const { hit } = c; c.hit = hitBy(hit, now, v, v, false);
    if (c.hit !== hit) this.selfBody.holdHit(now); // the drawn frames of a Đạo Ảnh
  }
  /** Everything that belongs to the moment of contact. */
  impact(v: VfxMessage, color: number, scale = 1, art?: Spell, look?: OtherLook) {
    this.playCombatCue(v, 'contact');
    const words = !look || look.words || (v.targetKind === 'player' && v.targetId === this.room?.sessionId); // a blow at us is always told
    this.drawStrikeZone(v, color, look);
    if (look && !look.art) { this.touch(v, color, look.size); if (words) this.damageText(v.tx, v.ty, v.dmg, false); this.splashImpact(v, words, false, look, color); return; }
    const tier = tierOf(v.vfxTier ?? v.realm), band: Band | undefined = look && 'air';
    const ult = v.skill === 'r', me = this.room && (this.room.state as any).players.get(this.room.sessionId);
    this.burst(v.tx, v.ty - 14, color, Math.ceil((ult ? 26 : 12) * (look?.sparks ?? 1)), look && this.toAir);
    if (v.radius) for (let i = 0; i < 3; i++) this.shockwave(v.tx, v.ty, color, v.radius, i * 110, 1); // phủ đúng vùng đỏ đã báo
    else for (let i = 0; i < (ult && !look ? 3 : 1); i++) this.shockwave(v.tx, v.ty + 18, color, 84 * (look?.size ?? 1), i * 110, 0.4, band);
    // Quái đứng sát đánh mỗi 1,1 giây: ảnh nhỏ thôi, để còn thấy nhân vật.
    const byMob = !ult && v.fromKind === 'monster';
    const light = v.skill === 'normal'; // small and short as well, so the target is seen flinching or falling
    const bigFx = art?.strike() ?? this.lazyImg(v.tx, v.ty - (byMob ? 4 : light ? 14 : 60), v.radius ? BOSS_FX : hitFx(v.weapon, v.skill)).setDepth(15).setScale(byMob ? 0.14 : (ult ? 0.95 : light ? 0.32 : 0.6) * scale).setAlpha(0.96);
    const stand = (art: Phaser.GameObjects.Image) => { // behind the target, which stays in view; a boss is large enough to hide it
      art.setOrigin(0.5, 1).setY(v.ty + 26);
      if (!((vfxMonster(this.monsterViews, v.targetKind, v.targetId)?.barW ?? 0) > 100)) art.setDepth(depthAt(v.ty) - 0.0003);
    };
    if (!art && !byMob && !v.radius && fromGround(hitFx(v.weapon, v.skill))) stand(bigFx);
    if (look && !art) this.crowdLayers.put(bigFx, this.bandOf(look, bigFx.depth));
    if (!art) this.tweens.add({ targets: bigFx, alpha: 0, scale: bigFx.scale * 1.22, angle: v.weapon === 'Quạt' && !ult ? 120 : 0, duration: byMob ? 300 : light ? 380 : 720, onComplete: () => bigFx.destroy() });
    // mỗi vũ khí chỉ thêm một điểm nhấn, để còn thấy mục tiêu; bộ khung vẽ sẵn đã có điểm nhấn của nó
    if (!look && !art && v.weapon === 'Đao' && v.skill === 'w') {
      const pillar = this.lazyImg(v.tx, v.ty - 70, 'fx-pillar').setDepth(15).setScale(0.6).setAlpha(0.95);
      stand(pillar);
      this.tweens.add({ targets: pillar, alpha: 0, scaleY: pillar.scaleY * 1.18, duration: 620, onComplete: () => pillar.destroy() });
    }
    if (!look && !art && ult && v.weapon === 'Thương') {
      const bolt = this.lazyImg(v.tx, v.ty - 110, 'fx-lightning').setDepth(16).setScale(0.9);
      this.tweens.add({ targets: bolt, alpha: 0, duration: 480, onComplete: () => bolt.destroy() });
    }
    if (!look && !art && ult && v.weapon === 'Kiếm') for (let i = 0; i < 3 + tier * 2; i++) { // mưa phi kiếm giáng xuống mục tiêu
      const sx = v.tx - 60 + (Math.random() - 0.5) * 220, sy = v.ty - 340 - Math.random() * 120;
      const sword = this.lazyImg(sx, sy, 'fx-sword').setDepth(16).setScale(0.5).setAngle(flightAngle('fx-sword', 60, v.ty - 10 - sy));
      this.tweens.add({ targets: sword, x: sx + 60, y: v.ty - 10, alpha: 0.15, duration: 300 + Math.random() * 160, delay: i * 40,
        onComplete: () => { sword.destroy(); this.burst(sx + 60, v.ty - 8, color, 5); } });
    }
    // Chớp và rung chỉ dành cho chiêu của mình hoặc boss ở gần, và tắt theo cài đặt giảm chuyển động.
    const mine = isOwnVfx(v, this.room?.sessionId), nearBoss = !!v.radius && !!me && Math.hypot(me.x - v.tx, me.y - v.ty) < 650;
    if (ult && ((mine && tier >= 3) || nearBoss) && !this.reducedMotion.matches) {
      const glow = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, MAX_VIEW_W, VIEW_H, 0xfff0c8, 0.2).setDepth(27).setScrollFactor(0); // camera flash is opaque and hid the fight
      this.tweens.add({ targets: glow, alpha: 0, duration: 200, onComplete: () => glow.destroy() });
      this.cameras.main.shake(220, 0.006);
      if (!!me && me.hp > 0 && (!v.map || me.map === v.map) && shouldZoomOnCast({
        skill: v.skill,
        mine,
        bossAoE: !!v.radius,
        realm: v.vfxTier ?? v.realm,
        reducedMotion: this.reducedMotion.matches,
        effectLevel: this.effects.level,
        bossWarning: this.skillFx.hasWarning,
      })) this.pulseCameraZoom();
    }
    // The last check is for a blow still in the air when we die, change maps or log out.
    const blow: Blow = { own: ult && mine && me?.hp > 0 && v.map === me.map, tier, lean: this.effects.lean(this.time.now, this.game.loop.actualFps, true, this.crowd > 0), calm: this.reducedMotion.matches, warned: this.skillFx.hasWarning };
    if (dims(blow)) this.beat.start(this.time.now, dimFor(this.lighting.now.ambient.map((c, i) => c / 255 * this.lighting.tint[i])), bigFx.depth);
    if (stops(blow)) this.holdHit(v); // #251 path; off when prefers-reduced-motion
    const radius = v.radius;
    if (words && v.burst) {
      const kind = burstOf(v.weapon, v.skill) ?? 'bleed';
      this.burst(v.tx, v.ty - 14, woundColour(kind), 18);
      tickText(this, TYPE, v.tx, v.ty, v.burst.dmg, kind, true);
    }
    if (v.hitTier) { if (words) this.hitText(v, v.hitTier, ult && !look, (v.reduced ? 'Đỡ ' : '') + (v.behind ? 'Sau lưng ' : '')); }
    else if (!radius) { if (words) this.damageText(v.tx, v.ty, v.dmg, ult && !look); }
    else if (me) (this.room!.state as any).players.forEach((p: any, id: string) => { // chiêu vùng: số hiện trên người đứng trong vùng
      if (p.map === me.map && Math.hypot(p.x - v.tx, p.y - v.ty) < radius && !(this.sprites.get(id) as any)?.plain) this.damageText(p.x, p.y, v.guarded?.[id] ?? v.dmg, true);
    });
    this.splashImpact(v, words, ult && !look, look, color);
  }
  /** Ground outline of the zone the server struck, so the drawing matches SKILL_AREAS. Decorative frames stay as they were. */
  drawStrikeZone(v: VfxMessage, color: number, look?: OtherLook) {
    const caster: any = vfxPlayer(this.sprites, v.fromKind, v.fromId) && (this.room?.state as any)?.players.get(v.fromId);
    const area = skillArea(v.weapon, v.skill, inOwnDomain(caster ?? {})); if (!area || v.heals) return;
    if (look && !look.art) return;
    const zone = strikeZone(area, { x: v.x, y: v.y }, { x: v.tx, y: v.ty });
    if (zone.shape === 'circle') { this.shockwave(zone.x, zone.y + FOOT, color, zone.radius, 0, 1, look && 'air'); return; }
    const band = this.add.graphics().setDepth(13).setPosition(zone.x, zone.y + FOOT).setRotation(zone.angle);
    band.lineStyle(4, color, 0.9).strokeRect(0, -zone.width / 2, zone.length, zone.width);
    if (look) this.crowdLayers.put(band, 'air');
    this.tweens.add({ targets: band, alpha: 0, duration: 520, onComplete: () => band.destroy() });
  }
  /** Lasting Lĩnh Vực of everybody on this map. Ours never goes through OtherLook. */
  syncDomains(players: { forEach: (fn: (p: any, id: string) => void) => void }, self: any) {
    const now = Date.now(), live = new Set<string>();
    players.forEach((p, id) => {
      if (!p.inDomain || now >= p.domainUntil || p.map !== self.map || p.hp <= 0) return;
      live.add(id);
      const mine = id === this.room!.sessionId, look = mine ? undefined : this.lookNow();
      const fx = mine ? this.skillFx : this.otherFx;
      const sprite = this.sprites.get(id), { main, pale } = ELEMENTS[elementOf(p.weapon)];
      const cast: Cast = { x: sprite?.x ?? p.x, y: sprite?.y ?? p.y, tx: p.x, ty: p.y, main, pale, phantom: '' };
      const plan = planFor('r', p.realm, !mine && this.effects.lean(this.time.now, this.game.loop.actualFps, false, this.crowd > 0), mine);
      plan.domain = p.domainRadius * (look?.size ?? 1);
      if (!mine) { plan.rocks = look && look.size < 0.55 ? 0 : Math.min(plan.rocks, 4); plan.bolts = 0; }
      else if (this.reducedMotion.matches) { plan.rocks = 0; plan.bolts = 0; }
      const key = `${id}:${p.domainUntil}`;
      if (this.domainKeys.get(id) !== key) { this.domainKeys.set(id, key); fx.holdDomain(id, cast, plan, Math.max(400, p.domainUntil - now)); }
    });
    for (const id of [...this.domainKeys.keys()]) if (!live.has(id)) { this.domainKeys.delete(id); this.skillFx.dropHold(id); this.otherFx.dropHold(id); }
    const at = (id: string) => { const s = this.sprites.get(id), p = (this.room?.state as any)?.players.get(id); return s ? { x: s.x, y: s.y } : p ? { x: p.x, y: p.y } : undefined; };
    this.skillFx.followDomains(at); this.otherFx.followDomains(at);
  }
  private domainKeys = new Map<string, string>();
  /** Places a number on its target, then nudges it if another number of this strike would cover it. */
  private stackAt(placed: { x: number; y: number }[], x: number, y: number) {
    let dx = 0, dy = 0;
    for (let i = 0; i < 8 && placed.some(p => Math.hypot(p.x - x - dx, p.y - y - dy) < 28); i++) {
      dx += (i % 2 ? 1 : -1) * (12 + i * 3); dy -= 14;
    }
    placed.push({ x: x + dx, y: y + dy });
    return { dx, dy };
  }
  /** Damage, burst and flinch of every splash target. Each number sits on its monster; a neighbour only shifts when they would overlap. */
  splashImpact(v: VfxMessage, words: boolean, big: boolean, look?: OtherLook, color = 0xffd24a) {
    const others = v.others ?? []; if (!others.length) return;
    const placed = [{ x: v.tx, y: v.ty }];
    others.forEach(hit => {
      const side: VfxMessage = { ...v, targetId: hit.id, targetKind: 'monster', target: hit.id, tx: hit.x, ty: hit.y, dmg: hit.dmg, hpDamage: hit.hpDamage, hitTier: hit.hitTier, reduced: hit.reduced, behind: hit.behind, burst: hit.burst, absorbedByShield: hit.absorbedByShield, others: undefined };
      const mob = vfxMonster(this.monsterViews, 'monster', hit.id);
      if (mob) mob.hit = hitBy(mob.hit, this.time.now, v, { x: hit.x, y: hit.y }, mob.barW <= 100);
      this.burst(hit.x, hit.y - 14, color, 8, look && this.toAir);
      const { dx, dy } = this.stackAt(placed, hit.x, hit.y);
      if (words && hit.burst) {
        const kind = burstOf(v.weapon, v.skill) ?? 'bleed';
        this.burst(hit.x, hit.y - 14, woundColour(kind), 12);
        tickText(this, TYPE, hit.x + dx, hit.y + dy, hit.burst.dmg, kind, true);
      }
      if (!words) return;
      if (hit.hitTier) this.hitText(side, hit.hitTier, big && !look, (hit.reduced ? 'Đỡ ' : '') + (hit.behind ? 'Sau lưng ' : ''), dx, dy);
      else this.damageText(hit.x + dx, hit.y + dy, hit.dmg, big && !look);
    });
  }
  /** Ground ring growing to `radius`; flat 0.4 matches the ground's perspective, 1 matches a round danger zone. */
  shockwave(x: number, y: number, color: number, radius: number, delay = 0, flat = 0.4, band?: Band) {
    const ring = this.add.graphics({ x, y }).setDepth(13).setScale(0.24);
    ring.lineStyle(6, color, 0.9).strokeEllipse(0, 0, radius * 2, radius * 2 * flat);
    if (band) this.crowdLayers.put(ring, band);
    this.tweens.add({ targets: ring, scale: 1, alpha: 0, duration: 520, delay, ease: 'Quad.Out', onComplete: () => ring.destroy() });
  }
  damageText(x: number, y: number, dmg: number | undefined, big: boolean) {
    if (!dmg) return;
    const text = this.add.text(x, y - 56, dmg < 0 ? '+' + -dmg : '-' + dmg,
      { fontSize: big ? '28px' : '20px', color: dmg < 0 ? '#8affb0' : '#ffd24a', stroke: '#5a2a10', strokeThickness: 4 }).setOrigin(0.5).setDepth(21);
    this.tweens.add({ targets: text, y: y - 96, alpha: 0, duration: 950, delay: 220, onComplete: () => text.destroy() });
  }
  /** Damage over time, as much of it as landed together. */
  playTicks({ map, hits }: TicksMessage) {
    for (const { targetId, fromId, kind, dmg, hpDamage, absorbedByShield, side } of hits) {
      const mine = fromId === this.room?.sessionId, now = this.time.now, v = this.monsterViews.get(targetId);
      if (mine) this.damageMeter?.({ weapon: this.self()?.weapon, skill: 'w', hpDamage, absorbedByShield, overTime: true, side });
      if (!v?.c.visible || map !== this.self()?.map) continue;
      v.tickedAt = now;
      this.lastHitByMonster.set(targetId, { fromMe: mine, at: now, landAt: Math.max(now, this.lastHitByMonster.get(targetId)?.landAt ?? 0) }); // the loot is ours if this was the end of it
      if (mine || !this.effects.lean(now, this.game.loop.actualFps, true)) tickText(this, TYPE, v.c.x, v.c.y, dmg, kind);
    }
  }
  /** The number of a player's strike on a monster. It starts above the health bar, which may have moved up to make room for other tags,
   *  and while a boss warning is shown it stays under the edge of the zone. */
  hitText(v: VfxMessage, tier: HitTier, big: boolean, note = '', dx = 0, dy = 0) {
    if (!v.dmg) return;
    const view = vfxMonster(this.monsterViews, v.targetKind, v.targetId), at = view?.c.visible ? view.c : { x: v.tx, y: v.ty };
    const y = at.y + Math.min(0, view?.shift ?? 0) + HIT_TEXT_Y + dy;
    const text = this.add.text(at.x + dx, y, note + '-' + v.dmg, hitStyle(tier, big)).setOrigin(0.5, 1).setDepth(this.skillFx.hasWarning ? WARN_EDGE_DEPTH - 0.05 : 21);
    this.tweens.add({ targets: text, y: y - 40, alpha: 0, duration: 950, delay: 220, onComplete: () => text.destroy() });
  }
  /** Remembers the latest hit on each monster: syncMonster() waits for it to land and drops the loot if it was the player's own. */
  recordMonsterHit(v: VfxMessage, wait: number) {
    if (!this.room || v.targetKind !== 'monster' || !v.targetId) return;
    if (!vfxMonster(this.monsterViews, v.targetKind, v.targetId)) return;
    const fromMe = isOwnVfx(v, this.room.sessionId);
    const now = this.time.now, pending = this.lastHitByMonster.get(v.targetId)?.landAt ?? 0;
    this.lastHitByMonster.set(v.targetId, { fromMe, at: now, landAt: pending > now ? pending : now + wait + flightMs(v.tx - v.x, v.ty - v.y) });
  }
  burst(x: number, y: number, color: number, n: number, put?: (o: Phaser.GameObjects.GameObject) => void) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = 24 + Math.random() * 56;
      const spark = dot(this, x, y, 2 + Math.random() * 3, i % 3 ? color : 0xffffff).setDepth(16);
      put?.(spark);
      this.tweens.add({ targets: spark, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d - 18, alpha: 0, duration: 420 + Math.random() * 260, onComplete: () => spark.destroy() });
    }
    const wave = ring(this, x, y, 'thin', 1, color, 0.9).setDepth(15);
    put?.(wave);
    this.tweens.add({ targets: wave, scale: wave.scale * 3.2, alpha: 0, duration: 380, onComplete: () => wave.destroy() });
  }
  async connect() {
    const wsUrl = (!localWorld && import.meta.env.VITE_COLYSEUS_URL) || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
    const client = new Client(wsUrl);
    let room: Room | undefined;
    while (!room) {
      const auth: any = (window as any).__auth || await new Promise(r => window.addEventListener('cuutieu-login', () => r((window as any).__auth), { once: true }));
      const options: Record<string, unknown> = { name: auth.name, weapon: auth.weapon, token: auth.token };
      if (typeof auth.expectedSession === 'number') options.expectedSession = auth.expectedSession;
      try { room = await client.joinOrCreate('world', options); }
      catch (e) {
        const err = e as { code?: number; message?: string };
        if (err.code === 4009) window.dispatchEvent(new Event('cuutieu-stale'));
        else window.dispatchEvent(new CustomEvent('cuutieu-join-error', { detail: 'Không vào được thế giới: ' + (err.message || 'máy chủ không phản hồi') }));
      }
    }
    const receive = noticeReceiver((window as any).__auth.id);
    let pending: EconomyNotice[] = [];
    const deliver = () => {
      if (!pending.length || this.room !== room || document.hidden || document.getElementById('rotate')!.getClientRects().length) return;
      receive(pending, this.hud.channels.economy, ids => room.send('ackEconomyNotices', ids));
      pending = [];
    };
    this.noticeEvents = new AbortController();
    const { signal } = this.noticeEvents;
    document.addEventListener('visibilitychange', deliver, { signal });
    window.addEventListener('resize', deliver, { signal });
    room.onMessage('economyNotices', (batch: EconomyNotice[]) => {
      pending = batch; // The server waits for the ACK before sending the next batch.
      deliver();
    });
    room.onMessage('battlefield', fieldHud(signal, join => room.send('battlefield', join)));
    const duel = this.duel = mountDuelHud(signal);
    room.onMessage('duel', (m: DuelStatus) => { if (this.room === room) { duel.receive(m); this.drawDuel(); } });
    room.onMessage('duelNote', (text: string) => { logReport('Thách đấu', text, true); if (this.room === room) this.showToast(text, 4000); });
    room.onMessage('duelCall', (m: DuelCall) => {
      if (this.room !== room) return;
      this.hud.call('duel', m ? { ms: m.ms, text: `${m.from} (${m.realm}) mời bạn đấu 1 chọi 1 ở Vấn Kiếm Đài. Hai bên ngang sức, thua không mất gì`, yes: 'Nhận lời' } : undefined,
        yes => this.ask('duel', { action: yes ? 'accept' : 'refuse', id: m!.id }, { label: 'Thách đấu', report: (label, text, ok) => { logReport(label, text, ok); this.showToast(text); } }));
    });
    room.onMessage('vfx', (v: VfxMessage) => {
      if (isOwnVfx(v, room.sessionId)) {
        this.damageMeter?.(v);
        for (const hit of v.others ?? []) this.damageMeter?.({ skill: v.skill, weapon: v.weapon, hpDamage: hit.hpDamage, absorbedByShield: hit.absorbedByShield, burst: hit.burst, hitTier: hit.hitTier, trueShare: hit.trueShare, side: true });
      }
      if (room === this.room && v.fromKind === 'monster' && v.targetKind === 'player' && v.targetId === room.sessionId) {
        const attacker = (room.state as any).monsters.get(v.fromId);
        if (attacker) this.attackers.set(attacker, performance.now() + COUNTER_WINDOW_MS);
        this.hud.warnHit();
      }
      this.playVfx(v);
    });
    room.onMessage('ticks', (m: TicksMessage) => { if (this.room === room) this.playTicks(m); });
    room.onMessage('shotHit', (hit: { map: string; targetId: string; dmg: number }) => {
      if (room === this.room && hit.map === this.posMap && hit.targetId === room.sessionId) this.hud.warnHit();
      const target = this.sprites.get(hit.targetId);
      if (room === this.room && hit.map === this.posMap && target?.active) this.damageText(target.x, target.y, hit.dmg, false);
    });
    room.onMessage('destinations', (maps: { id: string; name: string }[]) => {
      if (this.room === room) this.hud.destinations(maps.map(m => ({ ...m, realm: this.realmFor(m.id) })));
    });
    room.onMessage('mapChannels', (list: ChannelEntry[]) => {
      if (this.room === room) this.hud.mapChannels(list, channel => this.ask('switchChannel', channel, { label: 'Kênh bản đồ', report: (label, text, ok) => { logReport(label, text, ok); this.showToast(text); } }));
    });
    room.onMessage('dungeonCall', (m: { from: string; ms: number; level: number } | null) => {
      if (this.room === room) this.hud.call('dungeon', m ? { ms: m.ms, text: `${m.from} rủ bạn vào bí cảnh cùng đội. Nếu đủ người: ${dungeonNote(m.level)}`, yes: 'Vào cùng' } : undefined, yes => this.ask('dungeon', yes ? 'accept' : 'refuse', { label: 'Bí cảnh', report: (label, text, ok) => { logReport(label, text, ok); this.showToast(text); } }));
    });
    room.onMessage('gain', (m: any) => this.autoFarm?.gain(m));
    room.onMessage('effect', (m: { ms: number; party?: boolean }) => this.hud.effect(m.ms, !!m.party));
    room.onMessage('cooldownCut', (m: { skills: string[]; ms: number }) => { this.hud.cutCooldowns(m.skills, m.ms); this.autoFarm?.cut(m.skills, m.ms); });
    room.onMessage('npcTalk', (m: any) => this.onNpcTalk(m));
    room.onMessage('npcTalkProtection', m => this.onTalkProtection(m));
    room.onMessage('syncState', () => { this.updateQuestTracker(); void this.fetchStory(); });
    room.onMessage('defeat', (message: string) => {
      if (this.room !== room) return;
      this.hud.defeat(message);
      (window as any).__sysLog?.(message);
    });
    room.onMessage('toast', (m: any) => (window as any).__sysLog?.(String(m)));
    room.onMessage('tribulation', (m: { leftMs?: number }) => { if (this.room === room) this.showToast(`Thiên kiếp: trụ ${Math.round((m.leftMs || 20000) / 1000)} giây, né vòng đỏ`, 5000); });
    room.onMessage('tribulationBolt', (m: { x: number; y: number }) => { if (this.room === room) this.tribulation.bolt(m.x, m.y); });
    room.onMessage('tribulationEnd', (m: { success: boolean; realm: string; cultivation: number }) => {
      if (this.room !== room) return;
      lastTribulationNote(m);
      void this.tribulation.run(Promise.resolve({ success: m.success, realm: m.realm }));
    });
    room.onMessage('result', (m: any) => this.onResult(m));
    room.onMessage('chatContacts', this.hud.channels.contacts);
    room.onMessage('chat', this.hud.channels.receive);
    const connection = document.getElementById('connection-status')!;
    const offline = () => {
      if (this.room !== room || !connection.hidden) return;
      connection.hidden = false;
      (window as any).__sysLog?.(connection.textContent);
    };
    window.addEventListener('offline', offline, { signal });
    window.addEventListener('online', () => { if (!this.dropped) connection.hidden = true; }, { signal });
    signal.addEventListener('abort', () => { connection.hidden = true; }, { once: true });
    room.onDrop(() => {
      if (this.room !== room) return;
      this.dropped = true; this.hud.effect(0); this.closeDialogue(); this.stopWalk(); this.mapFade.reveal(performance.now());
      offline();
    });
    room.onReconnect(() => {
      if (this.room !== room) return;
      this.dropped = false; connection.hidden = true;
      room.send('autoFarm', !!this.autoFarm); this.onboarding.retryPending(); this.panel.retryRead();
      this.showToast('Đã kết nối lại');
    });
    room.onLeave((code: number, reason?: string) => {
      if (code === 4000) window.dispatchEvent(new Event('cuutieu-kicked')); // the server pushed this session out
      this.noticeEvents?.abort(); gameAudio.leave();
      this.mapFade.reset(); this.syncFadeCurtain(0);
      this.tribulation.stop(); this.refreshHud = undefined; this.hud.effect(0);
      this.stopAuto(); this.stopWalk(); this.hud.call(); this.closePerson();
      this.room = undefined; this.closeDialogue(); loading.close();
      window.dispatchEvent(new CustomEvent('cuutieu-lost', { detail: reason || 'Đã mất kết nối với máy chủ. Tiến trình đã lưu tới lần đồng bộ gần nhất.' }));
    });
    const { sessionId } = room;
    while (!(room.state as any)?.players?.get(sessionId)) await new Promise<void>(r => room.onStateChange.once(() => r()));
    this.room = room;
    (window as any).__auth.sessionId = sessionId; // a password change keeps this session
    const me: any = (room.state as any).players.get(sessionId);
    if (typeof me.sessionSeq === 'number' && me.sessionSeq > 0) window.dispatchEvent(new CustomEvent('cuutieu-session', { detail: me.sessionSeq }));
    this.pos = { x: me.x, y: me.y }; this.posMap = me.map;
    this.onboarding.load(me.onboardingStep, (window as any).__auth?.id ?? ''); this.lastOnboardingKey = '';
    this.clock.sync((room.state as any).time, (room.state as any).timeSpeed);
    this.exitLoginBg();
    this.renderWorld(me.map, me.map !== 'village');
    const entry = this.fetchMap(me.map); loading.aim(entry.title, entry.parts);
    if (this.pendingSyncState) { this.pendingSyncState = false; room.send('syncState'); }
    const callbacks = Callbacks.get(room) as any;
    callbacks.listen('time', (time: number) => this.clock.sync(time, (room.state as any).timeSpeed));
    this.lastMoveAt = this.time.now;
    // quái spawn động sau khi vào game (boss thế giới/bí cảnh): onAdd tạo view HP ngay khi xuất hiện
    callbacks.onAdd('monsters', (m: any) => this.createMonsterView(m, callbacks));
    callbacks.onRemove('monsters', (m: any) => this.removeMonsterView(m));
    this.initMonsterViews(callbacks); this.syncAllMonsters();
    for (const key of [...Object.values(HIT_FX[me.weapon] ?? {}), HIT_FX['Quyền'].normal, BOSS_FX, ...SkillFx.ART]) this.ensureTexture(key); // chiêu của mình, đòn quái, tuyệt kỹ boss
    void this.fetchStory(); void this.countPills();
    gameAudio.enter();
    let lastStage = stageOf(me);
    let lastMap = me.map, lastHp = me.hp, lastLayer = me.layer;
    const refreshHud = () => {
      if (this.room !== room) return; // a last patch after logging out
      if (me.hp < Math.min(lastHp, me.maxHp)) gameAudio.play('hit');
      if (me.layer > lastLayer) gameAudio.play('level');
      lastHp = me.hp; lastLayer = me.layer;
      if (me.hp <= 0 || me.map !== lastMap) { this.closeDialogue(); this.stopWalk(); } // here and not in update(), which sleeps in a hidden tab
      if (me.map !== lastMap) {
        if (me.dungeonChestState) this.panel.close();
        this.hud.toggleMap(false); lastMap = me.map; this.renderWorld(me.map); this.warnRealm(me);
        const next = this.fetchMap(me.map); loading.open(next.title, next.parts, { delay: SHOW_DELAY_MS });
      }
      if (me.hp <= 0) this.tribulation.stop(); // also while the tab is hidden
      this.hud.mapChannel(me.channel);
      const visible = maskPlayer(me, this.tribulation.hold);
      this.hud.update(visible); this.panel.pulse();
      const stage = stageOf(visible);
      if (stage.realm > lastStage.realm) {
        let skills = {};
        try { skills = JSON.parse(me.skillBook || '{}'); } catch { skills = {}; }
        const notice = tierNotice(me.weapon, lastStage, stage, skills);
        if (notice) {
          (window as any).__sysLog?.(notice);
          this.showToast('Kỹ năng lên bậc · Xem thay đổi trong nhật ký', 4000);
        }
      }
      lastStage = stage;
      this.onboarding.sync(me.onboardingStep); this.refreshOnboarding();
      const stop = this.autoFarm && this.autoStop(me); if (stop) this.stopAuto(stop); // here and not in update(), which sleeps while the tab is hidden
      this.updateQuestTracker(); this.syncAllMonsters();
    };
    this.refreshHud = refreshHud; refreshHud(); this.hud.show(); this.drawMinimap(); callbacks.onChange(me, refreshHud);
    callbacks.listen('announcement', (raw: string) => { if (this.room === room) this.hud.announce(raw); }); // also runs at once
    deliver();
    callbacks.listen(me, 'daoAnh', (name: string) => { if (this.room === room) this.wearSaved(name); }); // also runs at once, with the form saved before
    callbacks.onAdd('players', (player: any, id: any) => {
      const isMe = id === sessionId;
      const body = this.lazyImg(0, 0, this.lookOf(player, isMe)).setScale(FIGURE_SCALE);
      const label = this.add.text(0, -42, player.name, { ...TYPE, fontSize: '17px', color: '#fff', stroke: '#10241a', strokeThickness: 3 }).setOrigin(0.5);
      const aura = this.lazyImg(0, 34, 'aura');
      const floating = treasureFor('down'), orb = this.lazyImg(floating.x, floating.y + 4, 'artifact-orb');
      const ring = this.lazyImg(0, FOOT, 'trang-suc/phap-tran').setScale(0.34).setVisible(false), wings = [0, 1].map(() => this.add.image(0, 0, '__clear').setVisible(false));
      const mount = this.add.image(0, 0, '__clear').setVisible(false), sword = this.lazyImg(0, FOOT, 'fx-sword').setScale(0.42).setVisible(false);
      const c = this.add.container(player.x, player.y, [aura, ring, sword, ...wings, body, mount, orb]).setBlendMode(PLAIN).setDepth(5); // the rider sits behind the mount's head
      Object.assign(c, { figure: body, mount, sword, aura, ring, wings, orb, look: '', worn: {}, lift: 0, bob: 0, lastHp: player.hp, deadAt: 0, plain: false });
      label.setDepth(TAG_DEPTH); (c as any).label = label; // apart from the body, so the night does not darken it
      (c as any).idle = [this.tweens.add({ targets: orb, y: floating.y - 4, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' }),
        this.tweens.add({ targets: aura, alpha: 0.45, scaleX: 1.12, duration: 1100, yoyo: true, repeat: -1 })];
      this.sprites.set(id, c);
      if (isMe) this.cameras.main.startFollow(c, true, 0.08, 0.08);
      let px0 = player.x, py0 = player.y;
      const animate = () => {
        const dx = player.x - px0, dy = player.y - py0; px0 = player.x; py0 = player.y;
        const moving = Math.abs(dx) + Math.abs(dy) > 0.5 && Math.hypot(dx, dy) < 200; // farther is a gate or a revival, not a step
        const diag = Math.abs(dx) > 0.5 && Math.abs(dy) > 0.5; // 8 hướng: 4 chính + 4 chéo
        const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
        if (moving) { (body as any).dir = dir; (body as any).diag = diag ? Math.sign(dx) : 0; }
        (c as any).bob = moving ? Math.sin(this.time.now / 90) * 2 : 0;
        body.rotation = moving ? Math.sin(this.time.now / 110) * 0.03 + ((body as any).diag || 0) * 0.05 : 0;
        (c as any).movedAt = moving ? this.time.now : 0; // animatePlayer() picks the frame
        body.setTint(isMe ? 0xffffff : 0xd8e4ff);
        (c as any).tx = player.x; (c as any).ty = player.y;
      };
      (c as any).animate = animate; callbacks.onChange(player, animate);
    });
    callbacks.onRemove('players', (p: any, id: any) => { const c: any = this.sprites.get(id); if (c) this.tweens.killTweensOf([c.orb, c.aura]); c?.label.destroy(); c?.destroy(); this.sprites.delete(id); this.unsew(figureCode(c?.look ?? '', p.weapon)); });
  }
  dragonImg?: Phaser.GameObjects.Image; rageHud?: Phaser.GameObjects.Container;
  private zoomTween?: Phaser.Tweens.Tween; private zoomState = { value: 1 };
  /** Keeps the left-corner rage cut-in pinned in screen pixels while the main camera zooms. */
  private syncRageHud() {
    const hud = this.rageHud; if (!hud?.active) return;
    const view = fixedView(this.cameras.main);
    hud.setPosition(view.x, view.y).setScale(view.height / VIEW_H);
  }
  /** `pulse` 1 is the normal view. The only place that sets the zoom: it also carries the pixels of the screen. */
  private setZoom(pulse: number) {
    this.zoomState.value = pulse;
    this.cameras.main.setZoom(sharp() * (this.loginBg ? LOGIN_ZOOM : ZOOM) * pulse);
    this.syncRageHud();
  }
  private resetCameraZoom() {
    this.zoomTween?.stop(); this.zoomTween = undefined;
    this.setZoom(1);
  }
  /** Brief zoom pulse toward a fixed peak so repeated casts never stack zoom. */
  private pulseCameraZoom() {
    this.zoomTween?.stop(); this.zoomTween = undefined;
    this.zoomTween = this.tweens.add({
      targets: this.zoomState,
      value: CAMERA_ZOOM.peak,
      duration: CAMERA_ZOOM.inMs,
      ease: 'Quad.Out',
      onUpdate: () => this.setZoom(this.zoomState.value),
      onComplete: () => {
        this.zoomTween = this.tweens.add({
          targets: this.zoomState,
          value: 1,
          duration: CAMERA_ZOOM.outMs,
          ease: 'Quad.InOut',
          onUpdate: () => this.setZoom(this.zoomState.value),
          onComplete: () => { this.setZoom(1); this.zoomTween = undefined; },
        });
      },
    });
  }
  rageMode() {
    if (!this.room || !this.selfBody.startRage(this.time.now)) return;
    for (let i = 0; i < 4; i++) this.ensureTexture(`rage-face-${i}`);
    for (let i = 3; i < 7; i++) this.ensureTexture(`critfx-${i}`);
    this.ensureTexture('black-dragon'); this.ensureTexture('rage-shadow');
    // Chỉ chớp tối nhẹ trong thoáng chốc và hiện cut-in nhỏ ở góc trái để không che vùng đỏ của boss
    const dim = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, MAX_VIEW_W, VIEW_H, 0x0a0014, 1).setAlpha(0).setDepth(28).setScrollFactor(0);
    this.tweens.add({ targets: dim, alpha: 0.16, duration: 160, yoyo: true, hold: 180, onComplete: () => dim.destroy() });
    this.rageHud?.destroy();
    const hud = this.add.container(0, 0).setDepth(30).setScrollFactor(0);
    this.rageHud = hud;
    this.syncRageHud();
    const face = this.lazyImg(118, 250, 'rage-face-0').setScale(0.34).setAlpha(0);
    const label = this.add.text(118, 336, 'HẮC LONG NỘ', { ...TYPE, fontSize: '20px', color: '#d8a6ff', fontStyle: 'bold', stroke: '#140024', strokeThickness: 4 })
      .setOrigin(0.5).setAlpha(0);
    hud.add([face, label]);
    this.tweens.add({ targets: [face, label], alpha: 0.94, duration: 160 });
    [1, 2, 3].forEach((stage, i) => this.time.delayedCall(220 * (i + 1), () => {
      if (!hud.active) return;
      this.applyTexture(face, `rage-face-${stage}`);
      if (!this.reducedMotion.matches) this.cameras.main.shake(90, 0.0025);
      const fx = this.lazyImg(118, 250, `critfx-${stage + 3}`).setScale(0.65).setAlpha(0.75);
      hud.addAt(fx, 0);
      this.tweens.add({ targets: fx, alpha: 0, scale: 0.95, duration: 300, onComplete: () => fx.destroy() });
    }));
    this.time.delayedCall(950, () => this.tweens.add({ targets: [face, label], alpha: 0, duration: 280,
      onComplete: () => { hud.destroy(); if (this.rageHud === hud) this.rageHud = undefined; } }));
    // rồng đen bao quanh người + thân ảnh bóng tối
    const me = this.sprites.get(this.room!.sessionId);
    if (me) {
      this.dragonImg?.destroy();
      this.dragonImg = this.lazyImg(me.x, me.y - 20, 'black-dragon').setDepth(2.35).setScale(0.34).setAlpha(0);
      this.tweens.add({ targets: this.dragonImg, alpha: 0.96, scale: 0.42, duration: 700, ease: 'Back.Out' });
      const body = (me as any).figure as Phaser.GameObjects.Image;
      this.time.delayedCall(9000, () => {
        if (body?.active) this.refreshBodyFrame(); // hết nộ: trả về tạo hình/Đạo Ảnh đang mặc
        if (this.dragonImg) this.tweens.add({ targets: this.dragonImg, alpha: 0, scale: 0.2, duration: 500,
          onComplete: () => this.dragonImg?.destroy() });
      });
    }
  }
  update(_time: number, deltaMs: number) {
    if (this.tiledMap) {
      this.syncTiles(this.cameras.main.midPoint);
      if (this.tiles.ready) this.mapFade.done(this.fadeRun, '__tiles__', performance.now());
    }
    if (this.mapFade.active) this.syncFadeCurtain(this.mapFade.update(performance.now(), this.reducedMotion.matches));
    const now = this.time.now, dt = Math.min(deltaMs, 100) / 1000;
    this.beat.update(now);
    if (!this.room) {
      if (!this.loginBg) return;
      const calm = this.reducedMotion.matches;
      if (!calm || !this.loginAt.ms) this.loginAt = { ms: this.clock.now(), now };
      this.life.update(this.loginAt.ms, this.loginAt.now, dt, '');
      this.sky.update(now, calm ? 0 : dt);
      if (!document.body.classList.contains('login-ready') && this.tiles.ready && this.art.has('village/building3-1')) document.body.classList.add('login-ready'); // the ground on screen and the atlas are here: hud.css fades the plain colour out
      const actors = new Map<object, Actor>();
      this.life.addActors(actors);
      this.lighting.follow(actors);
      if (!calm) this.cameras.main.centerOn(VILLAGE_SPAWN.x + Math.sin(now / 14000) * 140, VILLAGE_SPAWN.y + Math.cos(now / 18000) * 85);
      return;
    }
    const players = (this.room.state as any).players, self: any = players.get(this.room.sessionId);
    const me = this.sprites.get(this.room.sessionId); if (!me || !self) return;
    if (now > this.nextPromptCheck) { this.nextPromptCheck = now + 160; this.updateInteractPrompt(); this.drawPerson(); this.drawDuel(); this.drawNightHerb(); this.drawActivities(); }
    let { x: dx, y: dy } = this.heldKeys.axis();
    const at = performance.now(), steer = this.press.waits(at) ? undefined : this.finger.aim(at);
    if (steer) { this.press.drop(); this.cancelNpcNav(); this.walkTo(steer, true); }
    if (dx || dy) { this.cancelNpcNav(); this.stopWalk(); } // keys win over a clicked spot or auto-navigation
    const inArena = !!arenaName(self.map);
    if (inArena && this.autoFarm) this.stopAuto();
    if (self.map !== this.posMap) { this.pos = { x: self.x, y: self.y }; this.posMap = self.map; }
    this.tickNpcNav(self, now);
    const way = this.walk.heading(this.pos, self.speed * dt, this.walk.goal && headFor(self.map, this.pos, this.walk.goal));
    if (this.hud.talking && (dx || dy || way)) this.closeDialogue();
    if (way && !this.walk.goal) this.stopWalk(); // this step arrives
    if (self.hp <= 0) { dx = 0; dy = 0; this.pos = { x: self.x, y: self.y }; } // trọng thương: nằm yên chờ hồi sinh
    else if (way) { dx = way.x; dy = way.y; if (this.autoFarm) this.runAuto(self, true); } // auto-farm yields and goes on after the arrival
    else if (this.autoFarm && !this.hud.talking) {
      const step = this.runAuto(self, Math.hypot(dx, dy) > 0.05); // no walking of its own while the player steers
      dx += step.dx; dy += step.dy;
    }
    if (!this.autoFarm && !inArena) this.runStrike(self); // the auto-farm strikes for itself
    // Dự đoán vị trí của mình theo đúng tốc độ server cấp; server lệch quá xa (qua cổng, hồi sinh) thì theo server.
    const input = Math.hypot(dx, dy), movingInput = input > 0.05;
    if (self.map !== this.posMap || Math.hypot(self.x - this.pos.x, self.y - this.pos.y) > 160
      || (!movingInput && (this.selfBody.meditating || now - this.lastMoveAt > 400))) { this.pos = { x: self.x, y: self.y }; this.posMap = self.map; }
    if (movingInput) {
      const step = self.speed * dt / Math.max(1, input);
      this.pos = walk(self.map, this.pos, { x: this.pos.x + dx * step, y: this.pos.y + dy * step }, Math.hypot(dx, dy) * step);
    }
    // 60 ms một gói, và gửi tiếp cho tới khi server bắt kịp vị trí dừng.
    if (!this.hud.talking && now >= this.nextSendAt && Math.hypot(self.x - this.pos.x, self.y - this.pos.y) > 0.5) { this.nextSendAt = now + 60; this.room.send('move', this.pos); }
    this.finishOnboardingStep(this.onboarding.recordMove(this.pos.x, this.pos.y, self.map));
    this.drawOnboardingGuide(self, me, now);
    this.animateMonsters(now, dt);
    for (const { img, art, from } of this.idlers) if (img.active) this.animator.play(img, art, 'idle', now + from);
    if (now > this.nextCrowdCheck) { this.nextCrowdCheck = now + CLEAR.everyMs; this.watchCrowd(self, me, players); }
    this.syncDomains(players, self);
    this.crowdLayers.update(this.lookNow().alpha, this.skillFx.hasWarning, dt);
    const ease = 1 - Math.pow(0.65, dt * 60); // cùng độ mượt ở mọi tần số quét
    this.sprites.forEach((c: any, id) => {
      const target = c === me ? this.pos : { x: c.tx ?? c.x, y: c.ty ?? c.y }, k = c === me ? 0.6 : ease;
      c.x += (target.x - c.x) * k; c.y += (target.y - c.y) * k;
      if (Math.hypot(target.x - c.x, target.y - c.y) > 200) c.setPosition(target.x, target.y);
      const player = players.get(id);
      const waiting = player?.staffHealState === 'waiting' && (c === me || (self.weapon === 'Trượng' && self.partyId && self.partyId === player.partyId));
      if (player && (c.waiting !== waiting || c.banner !== player.banner || c.medal !== player.medal)) {
        c.waiting = waiting;
        c.banner = player.banner;
        c.medal = player.medal;
        c.label.setText(c.banner ? `[${c.banner}] ${player.name}` : c.medal ? `✦ ${player.name}${waiting ? ' ⏳' : ''}` : waiting ? `${player.name} ⏳` : player.name);
      }
      c.setVisible(player?.map === self.map); c.setDepth(depthAt(c.y)); // Y-sorting
      c.label.setPosition(c.x, c.y - 42 - c.lift).setVisible(c.visible);
      if (c.movedAt && now - c.movedAt > 150) c.animate(); // không còn patch vị trí: về khung đứng yên
      this.animatePlayer(c, player ?? self, c === me, now);
    });
    if (now > this.nextTagLayout) { this.nextTagLayout = now + 120; this.layoutTags(); }
    this.monsterViews.forEach(v => {
      if (!v.tag.visible || v.shift === v.wantShift) return;
      v.shift += (v.wantShift - v.shift) * (1 - Math.pow(0.82, dt * 60));
      if (Math.abs(v.wantShift - v.shift) < 0.5) v.shift = v.wantShift;
      this.placeTag(v);
    });
    this.life.update(this.clock.now(), now, dt, this.hud.talking ? this.dialogueNpcId : ''); this.sky.update(now, dt);
    if (self.map === 'dapthien') slide(this.worldObjects, this.cameras.main.midPoint, this.reducedMotion.matches);
    this.fadeCovers(me);
    this.followShadows(me);
    if (this.dragonImg?.active) { this.dragonImg.setPosition(me.x, me.y - 24); this.dragonImg.rotation += 0.36 * dt; }
    if (this.selfBody.syncMeditation(self.meditating, now)) this.stopMeditate(true);
    if (movingInput) { this.lastMoveAt = now; if (this.selfBody.meditating) this.stopMeditate(false); }
    else if (!inArena && this.selfBody.canAutoMeditate(now) && self.hp > 0 && !this.autoFarm && !this.hud.talking
      && now - Math.max(this.lastMoveAt, this.lastSkillAt) > 12000)
      this.startMeditate(); // đứng yên 12 giây: tự thiền định
    if (now > this.nextBreath) {
      this.nextBreath = now + 700;
      this.sprites.forEach((c: any, id) => { if (c.visible && !c.plain && (c === me ? this.selfBody.meditating : players.get(id)?.meditating)) this.animator.motes(c.x, c.y, 3, { spread: 70, to: () => c }); });
    }
  }
}
// The art is 2-4x larger than it is drawn: nearest-neighbour scaling turns it into noise, mipmaps do not.
// Canvas text does not redraw when a font arrives late, so both weights load before the first text is drawn.
mountFullscreen(document.getElementById('toan') as HTMLButtonElement);
mountClusterPicker();
mountHeroPreview();
void Promise.allSettled([v4.load('char'), ...['500', '700'].map(w => document.fonts.load(`${w} 17px "Alegreya Sans"`, 'aạđ'))]).then(() => new Phaser.Game({ type: Phaser.AUTO, ...canvasSize(), scene: WorldScene, render: { roundPixels: true, antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH } }));
