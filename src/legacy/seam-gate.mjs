const round3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

const ZOOM_TRANSITIONS = new Set(['zoom-match', 'zoom-through']);
const WHIP_TRANSITIONS = new Set(['vector-whip', 'whip-pan']);
const CINEMA_SMOOTH_TRANSITIONS = new Set(['dissolve', 'zoom-through', 'vector-whip', 'zoom-match', 'none']);
const HARSH_MONOTONY_TRANSITIONS = new Set([
  'pop-zoom', 'glitch', 'wipe-slide', 'flash-drop', 'flash', 'flash-burst',
  'curtain-split', 'iris-circle', 'mask-wipe',
]);
const STATIC_BASIC_SCENE_TYPES = new Set([
  'hook-burst', 'kinetic-quote', 'bento-cards', 'before-after', 'comparison-table',
  'media-stage', 'cta-finale', 'chapter-cover', 'chat-clash', 'file-tree-tour', 'device-mockup',
]);

const HEADLINE_STRIP_MARKUP_RE = /\{!|\{|\}/g;
const HEADLINE_PUNCT_WS_RE = /[\s，。、；：？！「」『』《》（）【】“”‘’—…·,.;:?!'"()\[\]-]/g;

function countEffectiveChars(text) {
  if (typeof text !== 'string') return 0;
  return Array.from(text.replace(HEADLINE_STRIP_MARKUP_RE, '').replace(HEADLINE_PUNCT_WS_RE, '')).length;
}

function axisFromDirection(dir) {
  if (dir === 'left' || dir === 'right') return 'x';
  if (dir === 'up' || dir === 'down') return 'y';
  if (dir === 'in' || dir === 'out') return 'z';
  return 'none';
}

function resolveCutVector(transition, opts) {
  const rawAxis = typeof opts?.axis === 'string' ? opts.axis.trim().toLowerCase() : '';
  const rawDir = typeof opts?.direction === 'string' ? opts.direction.trim().toLowerCase() : '';

  let direction = rawDir;
  let axis = rawAxis;

  if (ZOOM_TRANSITIONS.has(transition) || transition === 'zoom-blur') {
    if (!direction) {
      direction = isFiniteNum(opts?.scale) && opts.scale < 1 ? 'out' : 'in';
    }
    if (!axis) axis = axisFromDirection(direction) || 'z';
  } else if (transition === 'pop-zoom' || transition === 'iris-circle') {
    if (!direction) direction = 'in';
    if (!axis) axis = axisFromDirection(direction) || 'z';
  } else if (WHIP_TRANSITIONS.has(transition) || transition === 'wipe-slide' || transition === 'mask-wipe' || transition === 'curtain-split') {
    if (!direction) direction = axis === 'y' ? 'up' : 'left';
    if (!axis) axis = axisFromDirection(direction);
  } else {
    if (!direction) direction = 'none';
    if (!axis) axis = direction !== 'none' ? axisFromDirection(direction) : 'none';
  }

  return { axis: axis || 'none', direction: direction || 'none' };
}

function isOppositeAxisDir(a, b) {
  return (a === 'left' && b === 'right')
    || (a === 'right' && b === 'left')
    || (a === 'up' && b === 'down')
    || (a === 'down' && b === 'up');
}

function isOppositeZDir(a, b) {
  return (a === 'in' && b === 'out') || (a === 'out' && b === 'in');
}

function resolveSceneId(scene, idx) {
  return typeof scene?.id === 'string' && scene.id.trim() !== ''
    ? scene.id.trim()
    : `scene-${String(idx + 1).padStart(2, '0')}`;
}

function resolveSceneDuration(scene) {
  return isFiniteNum(scene?.duration) && scene.duration > 0 ? scene.duration : 3.5;
}

/**
 * Seam Gate + Vector Law static cut-ledger & motion-continuity gate.
 * Pure, deterministic, zero-dependency analysis of a normalized or raw storyboard plan.
 */
export function checkSeamGate(plan) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const meta = isPlainObject(plan?.meta) ? plan.meta : {};
  if (scenes.length === 0) {
    return { passed: true, score: 100, issues: [], ledger: [] };
  }

  const cinemaActive = Boolean(
    meta.cinema === true || (isPlainObject(meta.cinema) && meta.cinema.enabled !== false),
  );
  const defaultWorld = cinemaActive
    ? (isPlainObject(meta.cinema) && typeof meta.cinema.world === 'string' && meta.cinema.world.trim()
      ? meta.cinema.world.trim()
      : 'vibe-nocturne')
    : null;
  const getWorld = (scene) => (
    typeof scene?.world === 'string' && scene.world.trim() !== '' ? scene.world.trim() : defaultWorld
  );

  // Build cut-by-cut vector ledger for every adjacent [sceneA -> sceneB] seam
  const ledger = [];
  let cursor = resolveSceneDuration(scenes[0]);
  for (let i = 1; i < scenes.length; i += 1) {
    const prev = scenes[i - 1] || {};
    const curr = scenes[i] || {};
    const transition = typeof curr.transition === 'string' && curr.transition.trim() !== ''
      ? curr.transition.trim()
      : 'none';
    const opts = isPlainObject(curr.transitionOptions) ? curr.transitionOptions : {};
    const { axis, direction } = resolveCutVector(transition, opts);
    const cutSec = isFiniteNum(curr.start) ? round3(curr.start) : round3(cursor);
    const worldA = getWorld(prev);
    const worldB = getWorld(curr);

    ledger.push({
      index: i - 1,
      fromId: resolveSceneId(prev, i - 1),
      toId: resolveSceneId(curr, i),
      transition,
      axis,
      direction,
      cutSec,
      worldChange: Boolean(worldA !== worldB),
    });

    cursor += resolveSceneDuration(curr);
  }

  const issues = [];

  // Rules 1 & 2: consecutive seam vector continuity (Z-axis reversal & whip axis flip)
  for (let k = 1; k < ledger.length; k += 1) {
    const prevCut = ledger[k - 1];
    const currCut = ledger[k];

    // Rule 1: SEAM_Z_REVERSAL
    if (
      ZOOM_TRANSITIONS.has(prevCut.transition)
      && ZOOM_TRANSITIONS.has(currCut.transition)
      && isOppositeZDir(prevCut.direction, currCut.direction)
    ) {
      issues.push({
        code: 'SEAM_Z_REVERSAL',
        severity: 'warn',
        cutIndex: currCut.index,
        fromId: currCut.fromId,
        toId: currCut.toId,
        cutSec: currCut.cutSec,
        message: `Z-axis reversal at ${currCut.fromId} -> ${currCut.toId} (${currCut.cutSec}s): ${prevCut.transition}(${prevCut.direction}) immediately followed by ${currCut.transition}(${currCut.direction}) without a buffer cut`,
      });
    }

    // Rule 2: SEAM_AXIS_FLIP
    if (
      WHIP_TRANSITIONS.has(prevCut.transition)
      && WHIP_TRANSITIONS.has(currCut.transition)
      && isOppositeAxisDir(prevCut.direction, currCut.direction)
    ) {
      issues.push({
        code: 'SEAM_AXIS_FLIP',
        severity: 'warn',
        cutIndex: currCut.index,
        fromId: currCut.fromId,
        toId: currCut.toId,
        cutSec: currCut.cutSec,
        message: `Film's Current axis flip at ${currCut.fromId} -> ${currCut.toId} (${currCut.cutSec}s): ${prevCut.transition}(${prevCut.direction}) immediately opposes ${currCut.transition}(${currCut.direction})`,
      });
    }
  }

  // Rule 3: SEAM_MONOTONY (>=3 consecutive identical harsh transitions, or >=3 consecutive 'none' when >4 scenes)
  let runStart = 0;
  while (runStart < ledger.length) {
    const tr = ledger[runStart].transition;
    let runEnd = runStart;
    while (runEnd + 1 < ledger.length && ledger[runEnd + 1].transition === tr) {
      runEnd += 1;
    }
    const runLen = runEnd - runStart + 1;
    const isMonotonousHarsh = HARSH_MONOTONY_TRANSITIONS.has(tr) && runLen >= 3;
    const isMonotonousNone = tr === 'none' && runLen >= 3 && scenes.length > 4;
    if (isMonotonousHarsh || isMonotonousNone) {
      const firstCut = ledger[runStart];
      const lastCut = ledger[runEnd];
      issues.push({
        code: 'SEAM_MONOTONY',
        severity: 'warn',
        cutIndex: firstCut.index,
        fromId: firstCut.fromId,
        toId: lastCut.toId,
        cutSec: firstCut.cutSec,
        transition: tr,
        runLength: runLen,
        message: `Monotonous transitions: "${tr}" repeated ${runLen} consecutive times (${firstCut.fromId} -> ... -> ${lastCut.toId}); vary cut rhythm or use organic transitions`,
      });
    }
    runStart = runEnd + 1;
  }

  // Rule 5: SEAM_CINEMA_ABRUPT (when meta.cinema is active, avoid PPT/cyber hard cuts)
  if (cinemaActive) {
    for (const cut of ledger) {
      if (!CINEMA_SMOOTH_TRANSITIONS.has(cut.transition)) {
        issues.push({
          code: 'SEAM_CINEMA_ABRUPT',
          severity: 'warn',
          cutIndex: cut.index,
          fromId: cut.fromId,
          toId: cut.toId,
          cutSec: cut.cutSec,
          transition: cut.transition,
          message: `Cinema mode uses abrupt transition "${cut.transition}" at ${cut.fromId} -> ${cut.toId} (${cut.cutSec}s); prefer dissolve, zoom-through, vector-whip, zoom-match, or none`,
        });
      }
    }
  }

  // Per-scene rules: Rule 4 (SEAM_STATIC_HOLD) & Rule 6 (SEAM_DENSE_HEADLINE)
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i] || {};
    const sceneId = resolveSceneId(scene, i);
    const duration = resolveSceneDuration(scene);
    const props = isPlainObject(scene.props) ? scene.props : {};

    // Rule 4: SEAM_STATIC_HOLD
    const hasCameraKeyframes = (Array.isArray(props.cameraKeyframes) && props.cameraKeyframes.length > 0)
      || (Array.isArray(scene.cameraKeyframes) && scene.cameraKeyframes.length > 0);
    const hasTextMotion = Boolean(props.textMotion || scene.textMotion);
    const hasSubtitles = Array.isArray(scene.subtitles) && scene.subtitles.length > 0;
    const hasVideoPlate = Boolean(scene.videoPlate);

    if (
      duration > 4.0 + 1e-6
      && STATIC_BASIC_SCENE_TYPES.has(scene.type)
      && !hasCameraKeyframes
      && !hasTextMotion
      && !hasSubtitles
      && !hasVideoPlate
    ) {
      issues.push({
        code: 'SEAM_STATIC_HOLD',
        severity: 'warn',
        sceneIndex: i,
        sceneId,
        duration: round3(duration),
        message: `Scene "${sceneId}" (${scene.type}) holds for ${round3(duration)}s (>4.0s) without cameraKeyframes, textMotion, subtitles, or videoPlate (static >3s risk)`,
      });
    }

    // Rule 6: SEAM_DENSE_HEADLINE (cinema mode props.title / props.headline > 12 effective chars)
    if (cinemaActive) {
      for (const field of ['title', 'headline']) {
        if (typeof props[field] === 'string' && props[field].trim() !== '') {
          const effChars = countEffectiveChars(props[field]);
          if (effChars > 12) {
            issues.push({
              code: 'SEAM_DENSE_HEADLINE',
              severity: 'warn',
              sceneIndex: i,
              sceneId,
              field,
              chars: effChars,
              message: `Cinema scene "${sceneId}" props.${field} has ${effChars} effective chars (>12); trim on-screen display copy to <=8 chars`,
            });
          }
        }
      }
    }
  }

  let penalty = 0;
  for (const issue of issues) {
    penalty += issue.severity === 'error' ? 20 : 8;
  }
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const passed = !issues.some((it) => it.severity === 'error') && score >= 70;

  return { passed, score, issues, ledger };
}
