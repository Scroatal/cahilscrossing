import './style.css';
import { RiverWorld } from './world.js';
import { RiverAudio } from './audio.js';
import { MovementPrediction } from './prediction.js';
import { SHOP_ITEMS, ROD_TYPES } from '../shared/items.js';
import { assetStatus, loadBlenderAssets } from './blender-assets.js';
import { DEFAULT_ROOM_CODE } from '../shared/constants.js';
import { isAtFishingEdge } from '../shared/movement.js';

const $ = (id) => document.getElementById(id);
const canvas = $('river'), audio = new RiverAudio();
const ui = Object.fromEntries(['lobby','hud','pause','help','scoreboard','connection-error','join-button','join-note','player-name','room-code','room-label','player-count','round-time','tide-label','tide-fill','beer-count','feed','crosshair','threat','counter-window','toast','health-label','health-fill','bait-count','fish-state','fish-prompt','fish-help','held-fish','held-help','tension','tension-fill','tension-caption','tension-value','score-list','invite-feedback'].map(id => [id, $(id)]));
const view = { yaw: Math.PI / 2, pitch: -.1, playing: false, castCharge: 0, castReleaseAge: 999, slap: 0, reeling: false, thirdPerson: false, weapon: 'rod', throwPulse: 0 };
let world, socket = null, snapshot = null, localId = null, connected = false, intentionalClose = false;
let mouseDown = false, looking = false, chargingAt = 0, castWasCharge = false, lastInput = 0, lastHud = 0, lastFrame = performance.now();
let toastUntil = 0, damageUntil = 0, brawlPopUntil = 0, joinTimeout = 0, lastSnapshotAt = 0, fps = 60, uiReady = false;
let quality = 'high', dragLook = false, resumeAfterHelp = false;
let bagMode = 'inventory', bagSignature = '', chargeKind = 'cast', pendingCastUntil = 0, lastCastReleaseAt = -Infinity;
const keys = new Set(), seenEvents = new Set();
const prediction = new MovementPrediction();
const lifeHistory = [];
let inputSeq = 0, lastLifeState = 'active';
const readPref = (key, fallback) => { try { return localStorage.getItem(`crossing:${key}`) ?? fallback; } catch { return fallback; } };
const savePref = (key, value) => { try { localStorage.setItem(`crossing:${key}`, value); } catch {} };
const query = new URLSearchParams(location.search);
view.thirdPerson = readPref('thirdPerson', 'false') === 'true';
document.body.dataset.camera = view.thirdPerson ? 'third' : 'first';
$('camera-button').textContent = view.thirdPerson ? 'VIEW: THIRD PERSON · V' : 'VIEW: FIRST PERSON · V';
const roomCode = (value) => value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16) || DEFAULT_ROOM_CODE;
ui['player-name'].value = readPref('name', 'Fisho');
ui['room-code'].value = roomCode(query.get('room') || DEFAULT_ROOM_CODE);
audio.setMuted(readPref('muted', 'false') === 'true');
$('sound-button').textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
$('sound-button').setAttribute('aria-pressed', String(audio.muted));

try {
  ui['join-button'].disabled = true;
  try{await loadBlenderAssets(status => { ui['join-note'].textContent = `Preparing the river · ${status.loaded}/${status.total} assets`; });}
  catch(error){console.warn('Using the original models because Blender assets could not load.',error);}
  world = new RiverWorld(canvas);
  ui['join-button'].disabled = false;
  ui['join-note'].textContent = assetStatus.ready?'Same code. Same river. Questionable company.':'Some new models could not load. Original models are available; reload to retry.';
}
catch (error) {
  showConnectionError(`The river couldn't render: ${error.message}. Try an up-to-date desktop browser with hardware acceleration.`);
  ui['join-button'].disabled = true;
  console.error(error);
}

function me() { return snapshot?.players.find(p => p.id === localId); }
function send(message) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }
function action(kind, power = .7) { if (active()) send({ type: 'action', kind, power }); }
function showConnectionError(message) { ui['connection-error'].textContent = message; ui['connection-error'].hidden = false; }
function toast(text, { danger = false, big = false, duration = 3200 } = {}) {
  ui.toast.textContent = text; ui.toast.className = `toast${danger ? ' danger' : ''}${big ? ' big' : ''}`; ui.toast.hidden = false; toastUntil = performance.now() + duration;
}
function resetInput() { keys.clear(); mouseDown = false; looking = false; chargingAt = 0; view.castCharge = 0; view.reeling = false; castWasCharge = false; if (connected) sendInput(); }
function active() { return connected && (!me()?.lifeState || me().lifeState === 'active') && ui.pause.hidden && ui.help.hidden && ui.scoreboard.hidden && $('bag').hidden; }
function currentInput() {
  const enabled = active() && (!me() || snapshot.time >= me().stunUntil);
  return { forward: enabled ? Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')) : 0,
    strafe: enabled ? Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft')) : 0,
    yaw: view.yaw, pitch: view.pitch, castCharge: enabled && view.weapon === 'rod' && castWasCharge ? view.castCharge : 0,
    reeling: enabled && view.weapon === 'rod' && mouseDown && !!me()?.fishId && !castWasCharge };
}
function sendInput() {
  const input = currentInput(), seq = ++inputSeq;
  prediction.record(seq, input, performance.now());
  send({ type: 'input', seq, ...input });
}
function captureMouse() {
  if (dragLook || document.pointerLockElement === canvas) return;
  try {
    const result = canvas.requestPointerLock?.();
    if (result?.catch) result.catch(() => enableDragLook());
    if (!canvas.requestPointerLock) enableDragLook();
  } catch { enableDragLook(); }
}
function enableDragLook() {
  dragLook = true; $('drag-look').checked = true;
  if (connected) toast('Mouse capture unavailable. Hold right mouse to look around.', { duration: 5000 });
}
function releaseMouse() { if (document.pointerLockElement === canvas) document.exitPointerLock(); }
function setPause(open) {
  ui.pause.hidden = !open; resetInput();
  if (open) releaseMouse(); else captureMouse();
}
function showHelp() {
  resumeAfterHelp = connected && ui.pause.hidden;
  ui.help.hidden = false; resetInput(); releaseMouse();
}
function closeHelp() { ui.help.hidden = true; if (resumeAfterHelp) captureMouse(); resumeAfterHelp = false; }
function toggleCamera() {
  view.thirdPerson = !view.thirdPerson; savePref('thirdPerson', String(view.thirdPerson));
  document.body.dataset.camera = view.thirdPerson ? 'third' : 'first';
  $('camera-button').textContent = view.thirdPerson ? 'VIEW: THIRD PERSON · V' : 'VIEW: FIRST PERSON · V';
  if (connected) toast(view.thirdPerson ? 'Third person. Same questionable decisions.' : 'First person. Up close and personal.', { duration: 1800 });
}
function atShop(p = me()) { return p && Math.min(Math.hypot(p.x + 25, p.z - 10), Math.hypot(p.x - 25, p.z + 10)) < 6; }
function gearAction(kind, item) {
  if (!connected || me()?.lifeState !== 'active') return;
  send({ type: 'action', kind, item });
}
function useSlot(item) {
  if (!active()) return;
  if (['turbo', 'winch', 'repellent'].includes(item)) {
    if (!me()?.inventory?.[item]) { toast(`No ${SHOP_ITEMS[item].name} in your bag. Find tourist loot or shop at an esky.`); return; }
    const field = { turbo: 'speedUntil', winch: 'winchUntil', repellent: 'repellentUntil' }[item];
    if (me()[field] > snapshot.time) { toast(`${SHOP_ITEMS[item].name} is already running. Save the spare.`); return; }
  }
  if (item === 'rod' || item === 'spear') { mouseDown = false; chargingAt = 0; castWasCharge = false; view.castCharge = 0; }
  gearAction(item === 'rod' || item === 'spear' ? 'equip' : 'useItem', item);
}
function openBag(mode) {
  if (!connected || me()?.lifeState !== 'active') return;
  if (mode === 'shop' && !atShop()) { toast('The shop is at a green esky. Bank fish with E; shop with B.', { duration: 3500 }); return; }
  bagMode = mode; bagSignature = ''; $('bag').hidden = false; resetInput(); releaseMouse(); renderBag();
}
function closeBag() { $('bag').hidden = true; if (connected && ui.pause.hidden) captureMouse(); }
function renderBag() {
  const p = me(); if (!p || $('bag').hidden) return;
  const signature = JSON.stringify([bagMode, p.inventory, p.ownedRods, p.rodType, p.beer, p.atRisk, atShop(p), p.speedUntil > snapshot.time, p.winchUntil > snapshot.time, p.repellentUntil > snapshot.time]);
  if (signature === bagSignature) return; bagSignature = signature;
  $('bag-title').textContent = bagMode === 'shop' ? 'THE ESKY EMPORIUM.' : 'YOUR GEAR.';
  $('bag-intro').textContent = bagMode === 'shop' ? 'Locally sourced bad ideas. Prices in banked VB.' : '1 rod · 2 spear · 3 turbo · 4 power reel · 5 repellent';
  $('shop-wallet').textContent = `${p.beer} VB banked · ${p.atRisk || 0} VB at risk`;
  const fragment = document.createDocumentFragment();
  for (const [id, item] of Object.entries(SHOP_ITEMS)) {
    const row = document.createElement('article'), details = document.createElement('div'), name = document.createElement('strong'), info = document.createElement('p'), button = document.createElement('button');
    name.textContent = item.name; info.textContent = item.description; details.append(name, info);
    const count = p.inventory?.[id] || 0;
    const boostField = { turbo: 'speedUntil', winch: 'winchUntil', repellent: 'repellentUntil' }[id], running = boostField && p[boostField] > snapshot.time;
    button.className = 'gear-action';
    button.textContent = bagMode === 'shop' ? `BUY · ${item.cost} VB (${count}/${item.cap})` : running ? 'ALREADY ACTIVE' : `${id === 'spear' ? 'EQUIP' : 'USE'} · ${count} IN BAG`;
    button.disabled = bagMode === 'shop' ? p.beer < item.cost || count >= item.cap || !atShop(p) : count < 1 || running;
    button.addEventListener('click', () => { gearAction(bagMode === 'shop' ? 'buy' : id === 'spear' ? 'equip' : 'useItem', id); button.disabled = true; bagSignature = ''; });
    row.append(details, button); fragment.append(row);
  }
  for(const [id,item] of Object.entries(ROD_TYPES)){
    const owned=(p.ownedRods||['spin']).includes(id),selected=(p.rodType||'spin')===id;
    const row=document.createElement('article'),details=document.createElement('div'),name=document.createElement('strong'),info=document.createElement('p'),button=document.createElement('button');
    name.textContent=item.name;info.textContent=item.description+' Rod styles share casting and reeling strength.';details.append(name,info);
    button.className='gear-action';button.textContent=selected?'EQUIPPED':owned?'EQUIP ROD':`BUY · ${item.cost} VB`;
    button.disabled=selected||(!owned&&(bagMode!=='shop'||p.beer<item.cost||!atShop(p)));
    button.addEventListener('click',()=>{gearAction(owned?'equipRod':'buyRod',id);button.disabled=true;bagSignature='';});
    row.append(details,button);fragment.append(row);
  }
  $('bag-items').replaceChildren(fragment);
}

$('join-form').addEventListener('submit', async (event) => {
  event.preventDefault(); if (connected || ui['join-button'].disabled || !world) return;
  const name = ui['player-name'].value.trim().slice(0, 18) || 'Fisho', room = roomCode(ui['room-code'].value);
  savePref('name', name); ui['room-code'].value = room; ui['join-button'].disabled = true; ui['join-button'].firstElementChild.textContent = 'HEADING TO THE RIVER…';
  ui['connection-error'].hidden = true; ui['join-note'].textContent = 'Finding your patch of river…';
  audio.start().catch(() => {});
  intentionalClose = false; seenEvents.clear(); ui.feed.replaceChildren(); snapshot = null; uiReady = false;
  prediction.reset(); inputSeq = 0; lastLifeState = 'active'; lifeHistory.length = 0; pendingCastUntil = 0; lastCastReleaseAt = -Infinity;
  const candidate = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`); socket = candidate;
  joinTimeout = window.setTimeout(() => { if (!connected && socket === candidate) { showConnectionError('The river server did not answer. Check that npm run dev is still running.'); candidate.close(); } }, 10000);
  candidate.addEventListener('open', () => { if (socket === candidate) send({ type: 'join', name, room, npcAnglers: $('npc-anglers').checked }); });
  candidate.addEventListener('message', (event) => {
    if (socket !== candidate) return;
    let data; try { data = JSON.parse(event.data); } catch { return; }
    if (data.type === 'welcome') {
      clearTimeout(joinTimeout); localId = data.id; connected = true; view.playing = true; view.yaw = Math.PI / 2; view.pitch = -.1;
      ui.lobby.hidden = true; ui.hud.hidden = false; ui.pause.hidden = true; ui['join-button'].disabled = false;
      document.body.classList.add('playing');
      const url = new URL(location.href); url.searchParams.set('room', data.room); history.replaceState({}, '', url);
      ui['room-label'].textContent = data.room.toUpperCase();
      toast('Click the river to look around. Hold left mouse to cast.', { duration: 6500 });
    } else if (data.type === 'snapshot') {
      snapshot = data; lastSnapshotAt = performance.now();
      prediction.receive(me() ? { ...me(), movementBlocked: me().stunUntil > snapshot.time } : null, lastSnapshotAt);
      if (!uiReady && me()) { view.yaw = me().yaw; view.pitch = me().pitch || -.1; uiReady = true; }
      receiveEvents(data.events || []); updateHUD();
    } else if (data.type === 'error') {
      if (connected) toast(data.message, { danger: true });
      else { showConnectionError(data.message); intentionalClose = true; candidate.close(); }
    }
  });
  candidate.addEventListener('error', () => { if (socket === candidate && !connected) showConnectionError('Cannot reach the river server. Start it with npm run dev, then try again.'); });
  candidate.addEventListener('close', () => {
    if (socket !== candidate) return;
    clearTimeout(joinTimeout); const wasConnected = connected; connected = false; view.playing = false; localId = null; snapshot = null; socket = null;
    resetInput(); releaseMouse(); ui.hud.hidden = true; ui.pause.hidden = true; ui.scoreboard.hidden = true; ui.help.hidden = true; ui.lobby.hidden = false;
    ui['join-button'].disabled = !world; ui['join-button'].firstElementChild.textContent = 'WET A LINE'; ui['join-note'].textContent = 'Same code. Same river. Questionable company.';
    document.body.classList.remove('playing');
    delete document.body.dataset.life; $('capture-status').hidden = true; $('bag').hidden = true; prediction.reset(); view.predictedPosition = null;
    if (!intentionalClose && wasConnected) showConnectionError('Connection lost. Your room may still be running—join again to get back in.');
  });
});

function receiveEvents(events) {
  for (const event of events) {
    if (seenEvents.has(event.id)) continue; seenEvents.add(event.id);
    if (seenEvents.size > 300) seenEvents.delete(seenEvents.values().next().value);
    const line = document.createElement('p'); line.textContent = event.text; ui.feed.prepend(line); while (ui.feed.children.length > 4) ui.feed.lastElementChild.remove();
    const own = event.playerId === localId;
    if (['brawl', 'snatch', 'fishHit'].includes(event.kind) && (own || event.actorId === localId)) {
      const pop = $('brawl-pop'); pop.textContent = event.kind === 'snatch' ? own ? 'NICKED!' : 'YOINK!' : event.kind === 'fishHit' ? "FISH’D!" : event.text.split('!')[0] + '!';
      pop.hidden = false; pop.classList.remove('pop'); void pop.offsetWidth; pop.classList.add('pop'); brawlPopUntil = performance.now() + 850;
      audio.event(event.kind);
      if (own) { damageUntil = performance.now() + 320; document.body.classList.add('hit'); view.impact = 1; }
    }
    if (own) {
      audio.event(event.kind);
      if (['catch','bank','counter','snap','stolen','attack','vehicle','hint','splash','risk','riskLost','pickup','buy','powerup','spearHit'].includes(event.kind)) {
        toast(event.text, { danger: ['snap','attack','vehicle','stolen','splash','riskLost'].includes(event.kind), big: ['counter','bank','catch','risk'].includes(event.kind) });
      }
      if (['attack','grab','vehicle','splash','prank'].includes(event.kind)) { damageUntil = performance.now() + 480; document.body.classList.add('hit'); }
    }
  }
}
function updateHUD() {
  const p = me(); if (!p) return;
  view.weapon = p.equipped || 'rod';
  const life = p.lifeState || 'active';
  document.body.dataset.life = life;
  const captured = life !== 'active';
  $('capture-status').hidden = !captured;
  if (captured) {
    if (!$('bag').hidden) $('bag').hidden = true;
    const labels = { grabbed: ['GOT YOU.', 'That was not a log.'], dragged: ['RIVER TAX.', 'Hold your breath…'], submerged: ['DOWN YOU GO.', 'Your banked tinnies are safe.'], respawning: ['BACK IN A TICK.', 'Finding you a dry patch…'] };
    const label = labels[life] || labels.grabbed;
    $('capture-title').textContent = label[0]; $('capture-help').textContent = label[1];
    ui.toast.hidden = true;
  }
  const boosts = [['speedUntil', 'TURBO THONGS'], ['winchUntil', 'POWER REEL'], ['repellentUntil', 'CROC REPELLENT']].filter(([field]) => p[field] > snapshot.time);
  $('powerup-bar').hidden = captured || !boosts.length;
  $('powerup-bar').replaceChildren(...boosts.map(([field, name]) => { const chip = document.createElement('span'); chip.textContent = `${name} · ${Math.ceil(p[field] - snapshot.time)}s`; return chip; }));
  for (const item of ['spear', 'turbo', 'winch', 'repellent']) $(`count-${item}`).textContent = p.inventory?.[item] || 0;
  document.querySelectorAll('[data-slot]').forEach(button => button.classList.toggle('selected', button.dataset.slot === view.weapon));
  if (!$('bag').hidden) renderBag();
  if (life !== lastLifeState) {
    lifeHistory.push({ state: life, time: snapshot.time, x: p.x, y: p.y, z: p.z, beer: p.beer });
    if (lifeHistory.length > 30) lifeHistory.shift();
    resetInput();
    if (life === 'active') { view.pitch = -.1; toast('Back on the bank. Banked beer kept. Dignity lost.', { duration: 3600 }); }
    lastLifeState = life;
  }
  const fish = snapshot.fish.find(f => f.id === p.fishId), held = snapshot.fish.find(f => f.id === p.heldFishId);
  const total = Math.ceil(snapshot.roundLeft), minutes = Math.floor(total / 60), seconds = total % 60;
  ui['round-time'].textContent = `${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`;
  ui['tide-label'].textContent = snapshot.tide > .68 ? 'HIGH TIDE · HOLD ON' : snapshot.tide > .42 ? 'TIDE IS BUILDING' : 'INCOMING TIDE';
  ui['tide-fill'].style.width = `${snapshot.tide * 100}%`;
  const locals = snapshot.players.filter(player => player.isBot).length, humans = snapshot.players.length - locals;
  const host = snapshot.roomSettings?.hostId === localId;
  $('room-npcs').checked = snapshot.roomSettings?.npcAnglers ?? locals > 0;
  $('room-npcs').disabled = !host;
  $('room-host-note').textContent = host ? 'You host this river. Switch the locals on or off.' : 'The room host controls NPC fishermen.';
  $('shove-status').textContent = p.shoveReadyAt > snapshot.time ? `${(p.shoveReadyAt - snapshot.time).toFixed(1)}s` : 'BARGE';
  $('shove-button').disabled = captured || p.shoveReadyAt > snapshot.time;
  ui['player-count'].textContent = `${humans}/${snapshot.maxPlayers} PLAYERS${locals ? ` · ${locals} LOCALS` : ''}`;
  const leader = snapshot.players.reduce((best, player) => !best || player.beer > best.beer ? player : best, null);
  $('competition-leader').textContent = leader?.beer ? `${leader.name.toUpperCase()} LEADS · ${leader.beer} VB` : 'THE LEAD IS UP FOR GRABS';
  ui['beer-count'].textContent = p.beer; ui['health-label'].textContent = `${Math.round(p.health)}%`; ui['health-fill'].style.width = `${p.health}%`;
  ui['bait-count'].textContent = p.bait; ui['held-fish'].textContent = held ? held.species.toUpperCase() : 'NOTHING. YET.';
  const atEsky = Math.min(Math.hypot(p.x + 25, p.z - 10), Math.hypot(p.x - 25, p.z + 10)) < 6;
  const stake = p.atRisk || 0, cashout = stake + (held?.value || 0), multiplier = p.nextCatchMultiplier || 1;
  $('risk-panel').hidden = captured || (!stake && !held);
  $('risk-value').textContent = `${cashout} VB`;
  $('risk-label').textContent = stake ? 'UNBANKED HAUL' : 'BANK IT OR RISK IT';
  $('risk-bonus').textContent = `NEXT CATCH ×${(held ? Math.min(3, 1 + ((p.riskStreak || 0) + 1) * .5) : multiplier).toFixed(1)}`;
  $('risk-rule').textContent = held ? 'R to risk this catch. E to bank at an esky.' : 'More croc attention. One lost catch wipes the haul.';
  $('risk-heat').style.width = `${Math.min(100, (p.riskStreak || 0) * 25)}%`;
  ui['held-help'].textContent = held ? `${held.value} tinnies · ${atEsky ? `E banks ${cashout} / R risks it` : 'G throws it / R risks it'}` : stake ? `${stake} VB at stake · ${atEsky ? 'E to bank it' : 'Find an esky to bank'}` : 'E snatches a nearby mate’s fish.';
  const isCharging = chargingAt > 0 && castWasCharge;
  ui.tension.hidden = !fish && !isCharging;
  const tension = isCharging ? view.castCharge : Math.min(1, p.tension || 0);
  ui['tension-fill'].style.width = `${tension * 100}%`; ui['tension-fill'].style.background = tension > .8 && !isCharging ? '#ef7951' : '#e8b653';
  ui['tension-value'].textContent = `${Math.round(tension * 100)}%`; ui['tension-caption'].textContent = isCharging ? 'CAST POWER' : 'LINE TENSION';
  ui.crosshair.classList.toggle('hooked', fish?.state === 'hooked');
  if (isCharging) setFishText(chargeKind === 'throwSpear' ? 'QUESTIONABLE AIM' : 'PICK YOUR SPOT', 'Release to send it', chargeKind === 'throwSpear' ? 'A spear knocks a mate’s catch loose. Six seconds between throws.' : 'A longer cast gives the crocs more time to notice.');
  else if (view.weapon === 'spear') setFishText(`${p.inventory?.spear || 0} SPEARS IN THE BAG`, p.spearReadyAt > snapshot.time ? `Ready in ${Math.ceil(p.spearReadyAt - snapshot.time)}s` : 'Hold left mouse to throw', '1 returns to your rod. B shops at an esky.');
  else if (held) setFishText(stake ? `${cashout} VB · STILL UNBANKED` : 'THAT ONE COUNTS', atEsky ? 'Press E to trade for beer' : 'Get it to the esky', 'R risks the haul for a bigger next catch. G throws this fish.');
  else if (fish?.state === 'hooked') setFishText(`${fish.species.toUpperCase()} ON THE LINE`, tension > .8 ? 'Ease off! Your line’s cooking.' : !isAtFishingEdge(p) ? 'Step right to the water’s edge' : 'Hold to reel. Watch for crocs.', !isAtFishingEdge(p) ? 'You must stand at the bank or crossing edge to land it.' : 'You’re close enough to land it. The crocs can reach you too.');
  else if (fish?.state === 'casting') setFishText('LOOK AT THAT CAST', 'Here comes trouble', 'Watch your lure hit the water.');
  else if (fish?.state === 'waiting') setFishText('LURE IN THE WATER', 'Wait for the bite…', 'There’s something out there. Probably a fish.');
  else if (stake) setFishText(`${stake} VB AT STAKE · NEXT CATCH ×${multiplier.toFixed(1)}`, 'Another cast. Bigger payout.', atEsky ? 'Hold left mouse to cast, or E to secure the haul.' : 'Hold left mouse to cast. An esky banks the haul.');
  else setFishText('FISH. BIFF. FLEE.', 'Cast a line. Start a fight.', 'F slaps · Space punches · C barges · E steals fish');
  const threat = !captured && snapshot.crocs.find(c => c.targetPlayerId === localId && ['windup','lunge'].includes(c.state));
  ui.threat.hidden = !threat;
  if (threat) {
    const remaining = threat.attackAt - snapshot.time;
    ui['counter-window'].style.width = `${Math.max(0,Math.min(1, remaining / .65)) * 100}%`;
    ui['counter-window'].style.background = '#e8b653';
    const bearing = Math.atan2(threat.x - p.x, -(threat.z - p.z));
    const angle = Math.atan2(Math.sin(bearing - view.yaw), Math.cos(bearing - view.yaw));
    $('threat-direction').textContent = Math.abs(angle) < .45 ? 'RIGHT IN FRONT OF YOU' : angle < 0 ? '← CROC TO YOUR LEFT' : 'CROC TO YOUR RIGHT →';
    $('threat-title').textContent = 'SLAP NOW!';
    ui.toast.hidden = true;
  }
  if (!ui.scoreboard.hidden) renderScores();
}
function setFishText(state, prompt, help) { ui['fish-state'].textContent = state; ui['fish-prompt'].textContent = prompt; ui['fish-help'].textContent = help; }
function renderScores() {
  ui['score-list'].replaceChildren();
  for (const [index, player] of [...(snapshot?.players || [])].sort((a,b) => b.beer - a.beer).entries()) {
    const row = document.createElement('li'), name = document.createElement('span'), score = document.createElement('strong');
    name.textContent = `${index + 1}. ${player.name}${player.isBot ? ' · LOCAL' : ''}`; score.textContent = `${player.beer} VB`; row.title = `${player.brawlHits || 0} hits · ${player.fishSteals || 0} fish stolen`; row.className = player.id === localId ? 'self' : player.isBot ? 'local-angler' : ''; row.append(name, score); ui['score-list'].append(row);
  }
}
function showScores(open) { ui.scoreboard.hidden = !open; resetInput(); if (open) { renderScores(); releaseMouse(); } }

canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('mousedown', (event) => {
  if (!active()) return;
  audio.start().catch(() => {});
  if (event.button === 2 && dragLook) { looking = true; return; }
  if (event.button !== 0) return;
  if (!dragLook && document.pointerLockElement !== canvas) { captureMouse(); return; }
  mouseDown = true;
  if (view.weapon === 'spear' || (!me()?.fishId && !me()?.heldFishId && performance.now() > pendingCastUntil)) { chargingAt = performance.now(); castWasCharge = true; chargeKind = view.weapon === 'spear' ? 'throwSpear' : 'cast'; }
});
window.addEventListener('mouseup', (event) => {
  if (event.button === 2) looking = false;
  if (event.button !== 0) return;
  if (active() && castWasCharge && chargingAt) {
    action(chargeKind, Math.max(.15, view.castCharge));
    if (chargeKind === 'throwSpear') { view.throwPulse = 1; audio.splash(.12, .1, 3200); }
    else { lastCastReleaseAt = performance.now(); pendingCastUntil = lastCastReleaseAt + 700; audio.cast(view.castCharge); }
  }
  mouseDown = false; chargingAt = 0; view.castCharge = 0; castWasCharge = false;
});
window.addEventListener('mousemove', (event) => {
  if (!active() || !(document.pointerLockElement === canvas || (dragLook && looking))) return;
  view.yaw += event.movementX * .0023; view.pitch = Math.max(-1.15, Math.min(.95, view.pitch - event.movementY * .0023));
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && connected && !dragLook && ui.help.hidden && ui.scoreboard.hidden && $('bag').hidden) { ui.pause.hidden = false; resetInput(); }
});
document.addEventListener('pointerlockerror', () => enableDragLook());
window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement) return;
  if (!connected) { if (event.code === 'Escape') closeHelp(); return; }
  if (['Tab','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)) event.preventDefault();
  if (event.code === 'Escape') {
    if (!$('bag').hidden) closeBag();
    else if (!ui.help.hidden) closeHelp();
    else if (!ui.scoreboard.hidden) showScores(false);
    else if (document.pointerLockElement !== canvas) setPause(ui.pause.hidden);
    return;
  }
  if (event.code === 'Tab') { if (!event.repeat) showScores(ui.scoreboard.hidden); return; }
  if (event.code === 'KeyV') { if (!event.repeat) toggleCamera(); return; }
  if (event.code === 'KeyI' || event.code === 'KeyB') { if (!event.repeat) { if (!$('bag').hidden) closeBag(); else openBag(event.code === 'KeyB' ? 'shop' : 'inventory'); } return; }
  if (!active()) return;
  const slots = { Digit1: 'rod', Digit2: 'spear', Digit3: 'turbo', Digit4: 'winch', Digit5: 'repellent' };
  if (slots[event.code]) { if (!event.repeat) useSlot(slots[event.code]); return; }
  keys.add(event.code); if (event.repeat) return; sendInput();
  const actions = { KeyQ: 'chum', KeyF: 'slap', Space: 'punch', KeyC: 'shove', KeyG: 'throwFish', KeyE: 'interact', KeyX: 'cut', KeyR: 'riskCatch' };
  if (actions[event.code]) { action(actions[event.code]); if (['KeyF', 'Space', 'KeyC'].includes(event.code)) { view.slap = 1; audio.splash(.1, .15, 2200); } if (event.code === 'KeyG') view.throwPulse = 1; }
});
window.addEventListener('keyup', (event) => { keys.delete(event.code); if (connected) sendInput(); });
window.addEventListener('blur', resetInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
$('how-button').addEventListener('click', showHelp); $('pause-how').addEventListener('click', showHelp); $('close-help').addEventListener('click', closeHelp);
$('menu-button').addEventListener('click', () => setPause(true)); $('resume-button').addEventListener('click', () => setPause(false));
$('camera-button').addEventListener('click', toggleCamera);
$('room-npcs').addEventListener('change', event => send({ type: 'roomSettings', npcAnglers: event.target.checked }));
$('shove-button').addEventListener('click', () => { if (active()) { action('shove'); view.slap = 1; } });
$('bag-button').addEventListener('click', () => openBag('inventory')); $('shop-button').addEventListener('click', () => openBag('shop')); $('close-bag').addEventListener('click', closeBag);
document.querySelectorAll('[data-slot]').forEach(button => button.addEventListener('click', () => useSlot(button.dataset.slot)));
$('close-scores').addEventListener('click', () => { showScores(false); captureMouse(); });
$('leave-button').addEventListener('click', () => { intentionalClose = true; socket?.close(); });
$('drag-look').addEventListener('change', (event) => { dragLook = event.target.checked; if (dragLook) releaseMouse(); });
$('sound-button').addEventListener('click', () => { audio.setMuted(!audio.muted); savePref('muted', String(audio.muted)); $('sound-button').textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON'; $('sound-button').setAttribute('aria-pressed', String(audio.muted)); if (!audio.muted) audio.start().catch(() => {}); });
$('quality-button').addEventListener('click', () => { quality = quality === 'high' ? 'medium' : quality === 'medium' ? 'low' : 'high'; world?.setQuality?.(quality); $('quality-button').textContent = `QUALITY: ${quality.toUpperCase()}`; });
$('invite-button').addEventListener('click', async () => {
  const url = new URL(location.href); url.searchParams.set('room', snapshot?.room || ui['room-code'].value);
  const localOnly = ['localhost','127.0.0.1'].includes(url.hostname);
  try {
    await navigator.clipboard.writeText(url.href);
    ui['invite-feedback'].textContent = localOnly ? 'Copied for another tab on this PC. Friends need this PC’s LAN address with the same party code.' : 'Party link copied. Send it to your mates.';
  } catch { ui['invite-feedback'].textContent = `Party ${snapshot?.room}: ${url.href}`; }
});
window.addEventListener('resize', () => world?.resize());
window.addEventListener('beforeunload', () => socket?.close());

function frame(now) {
  const elapsed = Math.max(.001, (now - lastFrame) / 1000), dt = Math.min(.05, elapsed); lastFrame = now; fps += (1 / elapsed - fps) * .03;
  view.castCharge = chargingAt ? Math.min(1, (now - chargingAt) / 600) : 0;
  view.castReleaseAge = Math.min(999, (now - lastCastReleaseAt) / 1000);
  view.throwPulse = Math.max(0, view.throwPulse - dt * 4);
  view.impact = Math.max(0, (view.impact || 0) - dt * 3);
  view.slap = Math.max(0, view.slap - dt * 3.2); view.reeling = active() && view.weapon === 'rod' && mouseDown && !!me()?.fishId && !castWasCharge;
  if (connected && now - lastInput > 33) { sendInput(); lastInput = now; }
  view.predictedPosition = connected ? prediction.update(currentInput(), dt, now) : null;
  if (connected && now - lastHud > 80) { updateHUD(); lastHud = now; }
  if (toastUntil && now > toastUntil) { ui.toast.hidden = true; toastUntil = 0; }
  if (damageUntil && now > damageUntil) { document.body.classList.remove('hit'); damageUntil = 0; }
  if (brawlPopUntil && now > brawlPopUntil) { $('brawl-pop').hidden = true; brawlPopUntil = 0; }
  audio.update(now / 1000, view.reeling, me()?.lifeState || 'active');
  try { world?.update(snapshot, localId, view, dt); } catch (error) { console.error('Render error', error); return; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// Read-only observability for local QA; all gameplay remains server-authoritative.
Object.defineProperty(window, '__CROSSING__', { get: () => ({ connected, assets: { ...assetStatus }, localId, snapshot, player: me(), predictedPosition: view.predictedPosition, camera: world?.camera?.position.toArray(), thirdPerson: view.thirdPerson, weapon: view.weapon, waterY: world?.water?.mesh.position.y, lifeHistory: lifeHistory.map(phase => ({ ...phase })), drawCalls: world?.renderer?.info.render.calls, fps: Math.round(fps), lastSnapshotAge: Math.round(performance.now() - lastSnapshotAt), quality, dragLook }) });
