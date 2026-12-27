// 仲間の体。身体は AvatarEntity（参加者のいないNPC）。移動・着席・姿勢・動作は、
// プレイヤーと共通の createCharacter が行い、AvatarEntity がそれを包む。
// ここでは、行き先までの経路を移動の入力に変えることと、アバターの表示を扱う。行き先は呼び出し側が決める
import * as THREE from 'three';
import { dampHeading, wrapAngle, dampSpeed } from 'metaroom/util.js';
import { headLookToward } from 'metaroom/avatar/pose.js';
import { clearLine, findPath, freeSpotNear, safeGlideStep, START_CLEARANCE } from './path.js';
import { seatFront } from 'metaroom/player/sitting.js';
import { AvatarEntity, roomAvatarCollision } from 'metaroom/player/avatar-entity.js';
import { createCharacter, worldMove } from 'metaroom/player/character.js';
import { createCharacterAvatar } from 'metaroom/player/character-avatar.js';

import { SPEEDS, CROUCH_SPEED } from 'metaroom/player/movement.js';

const WALK = SPEEDS[2];
const RUN = SPEEDS[4];
const REPLAN_SECONDS = 0.5;
const STUCK_SECONDS = 4;
const GLIDE = 1.6; // 決められた位置（隠れる場所など）へ移る速さ（m/s）
// 経路が箱から離れる最小の距離（出発点の近く）より小さくする。大きいと、経路の通る角で押し戻され続けて動けなくなる
const RADIUS = START_CLEARANCE * 0.9;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const turn = (from, to) => wrapAngle(to - from);

export function createBody({ id, scene, camera, player, renderer, models, appearance, onStep, expressionFor = () => ({}), hooks = null, registries = null }) {
  const avatar = createCharacterAvatar({ models, parent: scene, renderer, player, appearance: () => appearance?.() });
  let steering = null; // 今のフレームの { intent, boxes, walls, supports, bounds }
  // 経路は平面で求めるため、いる階の箱だけを使う。階段の段は歩いて上り下りする
  const floorBoxes = (boxes) => boxes.filter((c) => !c.stair && (position.y < -1 ? !(c.minY >= -0.05) : !(c.topY < 0)));
  // 決められた位置への演出移動も、壁・家具・部屋境界の衝突判定を通す。
  const glide = {
    active: () => Boolean(steering?.intent.fixed),
    update(dt) {
      const { fixed } = steering.intent;
      const d = distance(position, fixed);
      const next = safeGlideStep(position, fixed, dt, GLIDE, {
        boxes: steering.walls(),
        bounds: steering.bounds,
        radius: RADIUS,
        ignore: fixed.ignore ?? []
      });
      const moved = distance(position, next);
      position.x = next.x;
      position.z = next.z;
      if (next.blocked) record.blocked = true;
      actor.rotation.y = dampHeading(actor.rotation.y, fixed.yaw, dt, 8);
      if (d <= 0.05 || moved <= 1e-5) return false;
      character.gait.advance(dt, moved / Math.max(dt, 1e-4));
      return true;
    }
  };
  const character = createCharacter({
    resolveEmote: (emote, params) => player.resolveEmote?.(emote, params),
    onStep,
    movement: {
      radius: RADIUS,
      world: {
        ceiling: Infinity,
        clampToRoom(at) {
          const { bounds } = steering;
          at.x = THREE.MathUtils.clamp(at.x, bounds.minX, bounds.maxX);
          at.z = THREE.MathUtils.clamp(at.z, bounds.minZ, bounds.maxZ);
          return true;
        },
        colliders: () => steering.boxes(),
        supports: () => steering.supports()
      },
      input: {
        sprintHeld: () => false,
        setSprintHeld() {},
        sneakHeld: () => Boolean(steering?.intent.crouch),
        showCrouch() {},
        showProne() {}
      },
      // 低い場所を通れるよう、いつも深くしゃがむ
      hooks: { applyFilters: (name, value) => name === 'player:crouch-depth' || value },
      controllers: { values: () => [glide] }
    }
  });
  const { actor, sitting } = character;
  const { position } = actor;
  // 身体は AvatarEntity。AI制御（update の経路）とネットワーク受信（follow）の
  // どちらでも同じ実体を使う。参加者ではないので participantId は null
  const entity = new AvatarEntity({
    name: id, character, position: actor.position.toArray(), yaw: actor.rotation.y
  })._markAdded();
  // 身体の柔らかい当たり判定（既定）。押されると動く。部屋の avatarCollision で切れる
  if (hooks) entity.registerBodyCollider(hooks, { roomCollision: roomAvatarCollision(registries) });
  // 参加者の一覧（multiplayer:remotes）の1件と同じ形
  const record = {
    id,
    position,
    get heading() { return actor.rotation.y; },
    set heading(yaw) { actor.rotation.y = yaw; },
    get prone() { return entity.pose()?.[3] ?? 0; },
    get seated() { return entity.pose()?.[0] ?? 0; },
    avatarHeight: 1.56,
    rightHand: null,
    action: {},
    actionAt: 0,
    overrides: {},
    entity,
    avatarEntity: entity
  };
  let path = null;
  let planAge = Infinity;
  let failedGoal = null; // 経路が見つからなかった行き先
  let stuck = 0;
  let pace = 0; // 歩く速さ。急に歩き出したり止まったりしないよう、目標の速さへ少しずつ近づける
  let lastFriend = null;
  let placed = false;
  let visible = false;
  let requestedSeat=null,seatBlocked=0;
  function stand(){
    requestedSeat=null;path=null;planAge=Infinity;
    if(['approach','turn'].includes(sitting.state.phase))sitting.reset();
    else sitting.standUp();
  }
  function sit(seat){if(sitting.state.active)return false;requestedSeat=seat;seatBlocked=0;path=null;planAge=Infinity;return true;}
  function seatStatus(){return sitting.state.phase==='seated'?'done':requestedSeat||sitting.state.active?'running':'failed';}

  // 読み込めたときだけ差し替える。model が null なら箱型のアバターにする
  async function setAvatar(model, custom = null, beforeCommit = undefined) {
    if (!(await avatar.show(model, { custom, wanted: beforeCommit }))) return false;
    record.avatarHeight = avatar.ref.height;
    record.rightHand = avatar.ref.controller?.rig?.rightHand ?? null;
    return true;
  }

  function place(at, yaw) {
    entity.reset();
    requestedSeat = null;
    position.set(at.x, 0, at.z);
    record.heading = yaw;
    path = null;
    planAge = Infinity;
    stuck = 0;
    pace = 0;
    lastHeading = null;
    lastFriend = null;
    placed = true;
  }

  // intent: { visible, place, friend: { position, yaw }, fixed, goal, reach, accept, run, crouch, rescue, face, turn, jump, glance, present, expressive, action }（companion-game と index.js が作る）
  // glance は、見る相手がいないときに辺りを見回すか。present(action, { heading, expressive }) は、視線を決めた後に送る動作を仕上げる。expressive は、表情を変えてよいか
  // world: { boxes(), bounds }
  function update(dt, intent, world, look) {
    // 部屋の障害物に加え、Metaroom共通の衝突フックから動的オブジェクト・他のAvatarEntityも取得する。
    // 自分自身の柔らかい当たり判定は経路探索から除く。
    let boxes = null;
    const roomId = player.rooms?.currentId?.() ?? world.room;
    const registered = hooks?.applyFilters
      ? hooks.applyFilters('player:colliders', world.boxes(), { room: roomId })
      : world.boxes();
    const frameBoxes = [...new Set(registered)].filter((collider) => collider?.entity !== entity);
    let walls = null;
    steering = { intent, boxes: () => (boxes ??= frameBoxes), walls: () => (walls ??= floorBoxes(frameBoxes)), supports: () => world.supports?.() ?? [], bounds: world.bounds };
    const { position: friend, yaw: friendYaw } = intent.friend ?? { position: player.group.position, yaw: player.group.rotation.y };
    const beside = () => {
      const yaw = friendYaw;
      const spot = freeSpotNear(friend, yaw, { boxes: steering.walls(), bounds: world.bounds });
      place(spot, Math.atan2(friend.x - spot.x, friend.z - spot.z));
    };
    visible = intent.visible !== false;
    record.blocked = false;
    if (visible && (intent.place || !placed)) beside();
    // 座っている間は移動しない。立つのは stand() だけが決める
    const stay=()=>{
      steering.intent={...intent,crouch:false,fixed:null};
      const walking=character.step(dt,null);
      entity.act(intent.action?.id,intent.action?.params);
      character.animate(dt,walking);
      show(dt,0,steering.intent,null);
    };
    if(sitting.state.active)return stay();
    if(requestedSeat){
      const seat=requestedSeat,front=seatFront(seat);
      const approachClear=p=>clearLine(p,front,steering.walls(),.22);
      if(distance(position,front)<=.16&&approachClear(position)){
        sitting.sitDown(seat);
        if(!sitting.state.active)requestedSeat=null;
        return stay();
      }
      intent={...intent,goal:front,reach:.16,accept:approachClear,rescue:false,run:false,crouch:false,face:null};
      steering.intent=intent;
    }
    if (lastFriend && lastFriend.id !== intent.friend?.id) {
      lastFriend = null;
      path = null;
      planAge = Infinity;
      stuck = 0;
    }
    lastFriend = { id: intent.friend?.id, x: friend.x, z: friend.z };
    const { goal, reach } = intent;
    // Follow a destination, not the friend's instantaneous movement.
    const legs = []; // このフレームの移動。経由点ごとに分ける
    const done = (p) => distance(p, goal) <= reach && (intent.accept?.(p) ?? true);
    if (visible && intent.fixed) {
      legs.push({}); // glide が引き受ける
      path = null;
      planAge = Infinity;
    } else if (visible && goal && !done(position)) {
      planAge += dt;
      // 行けない場所は全域を調べることになるため、行き先が変わらない間は毎フレーム調べ直さない
      const unreachable = !path && failedGoal && distance(failedGoal, goal) < 0.5;
      if (planAge >= REPLAN_SECONDS || (!path?.length && !unreachable)) {
        planAge = 0;
        path = findPath(position, goal, { boxes: steering.walls(), bounds: world.bounds, done });
        failedGoal = path ? null : { x: goal.x, z: goal.z };
      }
      record.blocked = !path;
      if(requestedSeat){seatBlocked=path?0:seatBlocked+dt;if(seatBlocked>2)requestedSeat=null;}
      stuck = path ? 0 : stuck + dt;
      if (stuck > STUCK_SECONDS && intent.rescue) beside();
      const rate = intent.moveSpeed ?? (intent.crouch ? CROUCH_SPEED : intent.run ? RUN : WALK);
      const stoppingDistance = Math.max(0, distance(position, goal) - reach);
      const approachRate = Math.min(rate, Math.sqrt(2 * 5 * stoppingDistance) + .15);
      pace = path ? dampSpeed(pace, approachRate, dt, 5, 8) : 0;
      let at = position;
      let left = dt;
      while (path?.length && left > 1e-9 && pace > 1e-3) {
        const [target] = path;
        const d = distance(at, target);
        if (d < 1e-4) { path.shift(); continue; }
        const time = Math.min(left, d / pace);
        legs.push(worldMove(target.x - at.x, target.z - at.z, { speed: pace, dt: time, turnRate: intent.run ? 8 : 6 }));
        left -= time;
        if (time * pace < d - 1e-9) break;
        at = target;
        path.shift();
      }
    } else {
      pace = 0;
      path = null;
      planAge = Infinity;
      stuck = 0;
      if (intent.face) {
        const yaw = Math.atan2(intent.face.x - position.x, intent.face.z - position.z);
        if (Math.abs(turn(record.heading, yaw)) > 0.5) record.turning = true;
        if (record.turning) {
          const rest = turn(record.heading, yaw);
          record.heading = dampHeading(record.heading, yaw, dt, 5);
          if (Math.abs(rest) < 0.06) record.turning = false;
        }
      }
    }
    if (intent.turn) record.heading += intent.turn;
    if (intent.jump) character.movement.startJump();
    const before = { x: position.x, z: position.z };
    const moving = character.step(dt, legs);
    const speed = dt > 0 ? distance(before, position) / dt : 0;
    // その場で向きを変える間も足を踏みかえる
    const spin = lastHeading === null || dt <= 0 ? 0 : Math.abs(turn(lastHeading, record.heading)) / dt;
    lastHeading = record.heading;
    const shuffling = !moving && visible && !character.movement.jump.active && !intent.fixed && spin > .25;
    if (shuffling) character.gait.advance(dt, Math.min(.65, spin * .24));
    entity.act(intent.action?.id, intent.action?.params);
    character.animate(dt, moving || shuffling);
    const near = look && distance(position, look) < 4 && speed < WALK * .65 && !intent.fixed;
    const focus = intent.lookTarget;
    show(dt, speed, intent, focus && Number.isFinite(focus.y) ? new THREE.Vector3(focus.x, focus.y, focus.z) : near ? look : null);
  }

  // ほかの参加者の画面で、ホストから届いた状態を追う。state は multiplayer の hostCharacter の received() の値
  let lastState = null;
  function follow(dt, state, shown) {
    visible = shown;
    if (state !== lastState) {
      lastState = state;
      entity.receive(state);
    }
    entity.follow(dt);
    placed = true;
    show(dt, 0, { action: { ...state.action, ...entity.action() } }, null);
  }

  let scanRemaining = 0;
  let scanYaw = 0, scanPitch = 0;
  let gazeYaw = 0, gazePitch = 0;
  let lastHeading = null;
  // アバターの表示。視線と表情を決め、姿勢は character が付ける
  function show(dt, speed, intent, look) {
    scanRemaining -= dt;
    record.actionAt = performance.now() - entity.actionAge() * 1000;
    // 動作の ID・時刻と体の状態は character のものを使う（終わった動作は送らない）
    record.action = { blink: true, look: [0, 0], ...intent.action, ...entity.action() };

    const { ref, object: shown } = avatar;
    if (!shown) return;
    // カメラが体の中に入るときは描かない
    shown.visible = visible && record.action.concealed !== true && !(camera && distance(camera.position, position) < 0.45);
    if (!visible) return;
    entity.place(ref);
    if (look && ref.rig?.head?.bone) {
      const { yaw, pitch } = headLookToward(ref.rig, shown, look);
      record.action.look = [yaw, pitch];
    } else if (intent.glance && !intent.action?.look) {
      if (scanRemaining <= 0) {
        scanRemaining = 1.2 + Math.random() * 2.4;
        scanYaw = (Math.random() - .5) * (speed > .1 ? .35 : .65);
        scanPitch = (Math.random() - .5) * .48;
      }
      record.action.look = [scanYaw, scanPitch];
    }
    gazeYaw = THREE.MathUtils.damp(gazeYaw, record.action.look[0], 5, dt);
    gazePitch = THREE.MathUtils.damp(gazePitch, record.action.look[1], 5, dt);
    record.action.look = [gazeYaw, gazePitch];
    intent.present?.(record.action, { heading: record.heading, expressive: intent.expressive !== false });
    // 怖がる表情など、状況による表情。送らずに、それぞれの画面で動作から求める
    entity.render(ref, dt, { ...record.action, ...expressionFor(record.action, ref.controller.expressionTargets ?? new Map(), dt) });
    avatar.update(dt);
  }

  return {
    record,
    entity,
    avatarEntity: entity,
    setAvatar,
    sit,stand,seatStatus,
    get seat(){return requestedSeat??(sitting.state.active?sitting.state.seat:null);},
    get customization(){return avatar.ref?.customization??null;},
    update,
    follow,
    pose: () => entity.pose(),
    isVisible: () => Boolean(avatar.ref) && visible,
    viewTarget: () => (visible ? avatar.viewTarget() : null),
    overhead(target) {
      const { ref } = avatar;
      if (!ref || !visible) return null;
      if (ref.overhead) return ref.overhead(target);
      target.copy(position);
      target.y += ref.height;
      return target;
    },
    hide() {
      visible = false;
      requestedSeat=null;entity.reset();
      placed = false;
      if (avatar.object) avatar.object.visible = false;
    },
    dispose() {
      avatar.dispose();
      entity.dispose();
    }
  };
}
