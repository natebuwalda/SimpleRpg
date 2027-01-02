import { stitchAmount } from '../game/golem';
import { undergroundOnHeroTurn, type VenomTarget } from '../game/scorpion';
import { getBattlePools } from '../game/battle-rules';
import { STITCH_INTERRUPT, FURY_DICE, nextBossAction, petrifiedPool } from '../game/boss-combat';
import { bossCues } from './enemy-details';
import type { Corrodible } from '../game/acid';
import { motionControl } from './motion-settings';
import { isNecromancer, living, UNDEAD, unitStats } from '../game/undead';
import { raging, rageDice, windValue, feastValue } from '../game/rage';
import { withElixir } from '../game/consumable-effects';
import { MUG_ITEM_STACKS } from '../game/loot';
import { isPact } from '../game/cultist';
import { isMiracle } from '../game/priest';
import { devotionMeter, devotionPreview } from './devotion';
import { preparationSummary } from './study-menu';
import type { BattleViewModel } from '../presentation/battle-view-model';
import { actionArtIcon, uiArtIcon } from './ui-art';
import type { GameState } from '../game/types';
import { meditationRecovery } from '../game/preparation';
import {
  resourceName,
  classLabel,
  assassinateBladeDice,
  pounceDice,
  POUNCE_BONUS,
  explosionPower,
  auraDice,
  momentumAttackDice,
  OFFENSIVE_ACTIONS,
} from '../game/combat-actions';
import { gearActionsPanel } from './gear-actions';
import { battleMeter } from './class-action';
import { actorOrder } from '../game/companions';
import { isSleeping, spiritHealing, opponents, enemyTurns } from '../game/opponents';
import { heroPosition, reachableTargets } from '../game/formation';
import { battleEnemyName, enemyDetails } from './enemy-details';
import { turnResult } from './turn-details';

function golemPicker(battle: BattleViewModel['state']) {
  const foes = opponents(battle).filter((o) => o.hp);
  const body = foes.at(0)!;
  const action = nextBossAction({ ...body, enemyHp: body.hp });
  const progress = body.bossEffects.stitchDamage;
  const next =
    action === 'stitchHeal'
      ? 'Heal +' + stitchAmount(body, foes) + ' · ' + progress + '/' + STITCH_INTERRUPT
      : action === 'stitchPrep'
        ? 'Stitch Flesh'
        : body.bossEffects.golemPhase === 'armless'
          ? 'Headbutt'
          : 'Attack';
  return (
    '<div role="group" aria-label="Choose target" class="boss-notice battle-targets golem-targets">' +
    foes
      .map((o) => {
        const detail =
          o.id === 0
            ? '<small aria-label="Next boss action">' + next + '</small>'
            : '<small>' + o.hp + ' HP</small>';
        const name = o.id === 0 ? 'Torso · ' + o.hp + ' HP' : battleEnemyName(o);
        return (
          '<button data-combat-command data-action="selectTarget" data-target="' +
          o.id +
          '" aria-pressed="' +
          (o.id === battle.formation?.selected) +
          '">' +
          name +
          detail +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
function targetPicker(battle: BattleViewModel['state']) {
  if (!battle.formation) return '';
  if (battle.formation.encounter.kind === 'boss' && battle.formation.encounter.bossId === 'flesh-golem')
    return golemPicker(battle);
  const living = opponents(battle).filter((o) => o.hp);
  const sleeping = isSleeping(battle);
  const heal = spiritHealing(battle.formation.encounter.stats.maxHp);
  const allowed = reachableTargets(heroPosition(battle), battle.offense, living);
  return (
    '<div role="group" aria-label="Choose target" class="boss-notice battle-targets' +
    (sleeping
      ? ' slumber-targets'
      : battle.formation.encounter.kind === 'boss' && battle.formation.encounter.bossId === 'bandit-lord'
        ? ' bandit-targets'
        : '') +
    '">' +
    living
      .map((o) => {
        const blocked = !allowed.includes(o);
        const bear = sleeping && o.enemy.kind === 'boss';
        const lord = o.enemy.kind === 'boss' && o.enemy.bossId === 'bandit-lord';
        const detail = lord
          ? 'Back · ' + bossCues[nextBossAction({ ...o, enemyHp: o.hp })!].split(' · ')[0]
          : sleeping
            ? o.enemy.kind === 'boss'
              ? 'Asleep'
              : '+' + heal + ' HP in ' + o.enemy.distance
            : o.row === 'front'
              ? 'Front'
              : 'Back';
        return `<button data-combat-command data-action="selectTarget" data-target="${o.id}" aria-pressed="${o.id === battle.formation?.selected}" ${blocked ? 'disabled data-unavailable' : ''}>${bear ? 'Bear' : battleEnemyName(o)} · ${o.hp} HP<small>${detail}${blocked ? ' · Protected' : ''}</small></button>`;
      })
      .join('') +
    '</div>'
  );
}
function initiativeEntry(
  name: string,
  portrait: string,
  successes: number,
  current: boolean,
  compact = false,
) {
  const unit = compact ? '' : successes === 1 ? ' success' : ' successes';
  return `<li${current ? ' aria-current="step"' : ''}><img src="${portrait}" width="36" height="36" alt=""><span>${name} · ${successes}${unit}</span></li>`;
}
function formationOrder(battle: BattleViewModel['state'], heroPortrait: string) {
  if (isSleeping(battle))
    return (
      '<section class="turn-order"><h2>Ancestral Slumber</h2><span>Each arrival heals and adds +' +
      FURY_DICE +
      ' Maul dice.</span></section>'
    );
  const foes = opponents(battle);
  const order = actorOrder(
    battle.turnOrder,
    battle.classAction,
    battle.baseCharacter,
    battle.heroPending,
    enemyTurns(foes),
  );
  const turns = order.flatMap((actor) => {
    if (actor.combatant === 'hero')
      return [{ name: 'You', portrait: heroPortrait, successes: actor.successes }];
    if (actor.combatant !== 'enemy') return [];
    const target = foes.find((o) => o.id === actor.targetId)!;
    return [
      { name: battleEnemyName(target), portrait: enemyPortrait(target.enemy), successes: actor.successes },
    ];
  });
  const first = turns.at(0)?.name;
  return (
    '<section class="turn-order"><h2>' +
    (first === 'You' ? 'Your Turn' : first + '’s Turn') +
    '</h2><ol aria-label="Turn Order">' +
    turns
      .map(({ name, portrait, successes }, index) =>
        initiativeEntry(name, portrait, successes, index === 0, true),
      )
      .join('') +
    '</ol></section>'
  );
}
function enemyPortrait(enemy: BattleViewModel['state']['enemy']) {
  const base = `${import.meta.env.BASE_URL}sprites/`;
  if (enemy.kind === 'boss') return base + `bosses/${enemy.bossId}-map.png`;
  if (enemy.child === 'Left Arm') return base + 'bosses/flesh-golem-left-arm-battle.png';
  if (enemy.child === 'Right Arm') return base + 'bosses/flesh-golem-right-arm-battle.png';
  if (enemy.child === 'Sly' || enemy.child === 'Mok')
    return base + `bosses/${enemy.child.toLowerCase()}-battle.png`;
  return base + `monsters/${enemy.species}-map.png`;
}
function turnOrderDetails(model: BattleViewModel, enemyName: string, heroPortrait: string): string {
  const battle = model.state;
  if (!battle.enemyHp && raging(battle.classAction))
    return '<section class="turn-order"><h2>Come Down</h2><p>One action before Debt settles.</p></section>';
  if (battle.formation) return formationOrder(battle, heroPortrait);
  const { turnOrder } = battle;
  const first = model.firstCombatant;
  const afterOpening = model.openingOrder;
  const opening = afterOpening
    ? `<div class="opening-prepare"><button type="button" data-combat-command data-action="openingPrepare" aria-describedby="opening-prepare-effect">${actionArtIcon('openingPrepare')}Opening Prepare</button>
      <p id="opening-prepare-effect">1 Opportunity · +1 initiative success and Stealth. ${afterOpening[0].combatant === 'hero' ? 'You' : enemyName} would act first. ${enemyName} acts on a Stealth tie.</p></div>`
    : '';
  return `<section class="turn-order"><h2>${first === 'hero' ? 'Your Turn' : `${enemyName}’s Turn`}</h2><ol aria-label="Turn Order">
    ${turnOrder.map(({ combatant, successes }) => initiativeEntry(combatant === 'hero' ? 'You' : enemyName, combatant === 'hero' ? heroPortrait : enemyPortrait(battle.enemy), successes, combatant === first)).join('')}
  </ol>${opening}</section>`;
}

function wizardFocus(model: BattleViewModel): string {
  const { classAction } = model.state;
  if (classAction.kind !== 'nuke') return '';
  const current = Math.round(classAction.concentration * 100);
  const next = Math.round((model.projectedConcentration ?? classAction.concentration) * 100);
  const forecast = next === current ? '' : ` → ${next}% next turn`;
  return `<div class="wizard-focus"><span aria-label="Concentration">Concentration <b>${current}%${forecast}</b></span>
    <meter aria-label="Concentration level" min="0" max="1" value="${classAction.concentration}"></meter></div>${preparationSummary(model.state)}`;
}

function bladePreview(
  { blades, envenomed }: { blades: number; envenomed: number },
  dice: number,
  defense: number,
) {
  return (
    blades +
    (blades === 1 ? ' blade' : ' blades') +
    ' · ' +
    envenomed +
    ' envenomed<br>' +
    dice +
    'd10 per blade vs ' +
    defense +
    'd10 Defense'
  );
}

function roguePreview({ state, mugGold, enemyDefense, projectedResources }: BattleViewModel) {
  const action = state.classAction;
  if (action.kind !== 'exploit') return '';
  if (action.path === 'scout') {
    const fuel = action.stacks + BigInt(projectedResources);
    const text = action.wolf
      ? 'Wolf · ' +
        fuel +
        ' attacks left · ' +
        (action.stacks ? 'Stack' : 'Opportunity') +
        ' next' +
        (action.stealthed ? ' · Stealth +2 dice' : '') +
        (pounceDice(state.turnOrder) ? ` · Pounce +${POUNCE_BONUS} dice` : '')
      : 'Human · ' + action.stacks + ' stacks · Form changes are free';
    return '<div class="battle-class-values"><span>' + text + '</span></div>';
  }
  if (action.path === 'assassin') {
    const swarm = action.swarm;
    const preview = swarm?.blades
      ? bladePreview(
          swarm,
          assassinateBladeDice(withElixir(state.baseCharacter, state.items.activeElixir), swarm.tier),
          enemyDefense,
        )
      : 'No blades';
    return (
      '<div class="battle-class-values"><span>Toxin Flask T' +
      action.toxinTier +
      ' · Assassinate · ' +
      preview +
      ' · Cost 2 Opportunity</span></div>'
    );
  }
  if (action.path === 'archer')
    return (
      '<div class="battle-class-values"><span>' +
      (state.offense === 'ranged'
        ? 'Take Cover · ' + action.stacks + ' stacks · Shots cost 2 each'
        : 'Archer skills require a Ranged weapon.') +
      '</span></div>'
    );
  if (!mugGold) return '';
  const bonus = (action.muggedStacks ?? action.stacks) >= MUG_ITEM_STACKS ? ' + 1 consumable' : '';
  const reward = '+' + mugGold + ' gold' + bonus + ' on victory';
  const text = action.muggedStacks
    ? reward
    : action.stacks
      ? 'Deal damage for ' + reward
      : 'Build Exploit stacks with basic attacks.';
  return '<div class="battle-class-values"><span aria-label="Mug reward">Mug · ' + text + '</span></div>';
}

function enchantmentPreview(
  blade: NonNullable<Extract<BattleViewModel['state']['classAction'], { kind: 'momentum' }>['blade']>,
  stacks: bigint,
) {
  const { tier, enchantment, unspent } = blade;
  const effect =
    enchantment === 'flame'
      ? 'Flame · Harm ' + tier + ' on any success'
      : enchantment === 'siphon'
        ? 'Siphon · Heal up to ' + tier + ' Health from damage dealt'
        : 'Strike builds Stamina · Momentum costs ' + stacks + ' Stamina';
  return (
    '<div class="battle-class-values"><span>' +
    effect +
    '</span><span>Momentum ×' +
    stacks +
    ' · ' +
    unspent +
    ' kept on escape</span><span>Toggle freely. Enchanted Strikes spend 1 stack even on a miss.</span></div>'
  );
}

function companionStatus({ acid, venom }: Corrodible & VenomTarget) {
  if (venom) return ' · Venom ×' + venom.stacks + ' (' + venom.remaining + 't)';
  return acid ? ' · −' + acid.penalty + ' Def' + (acid.harm ? ' · Harm ×' + acid.harm.remaining : '') : '';
}

function squirePanel(model: BattleViewModel) {
  const { classAction } = model.state;
  if (classAction.kind !== 'momentum' || !classAction.squire) return '';
  const s = classAction.squire;
  if (!s.hp) return '<div class="squire-panel">Squire down · Stand Firm costs 3 Momentum</div>';
  const status =
    (s.stance ? ' · ' + s.stance : '') + (s.interpose ? ' · Guarded' : '') + (s.healed ? ' · Heal used' : '');
  return (
    '<div class="squire-panel"><strong>Squire · ' +
    s.hp +
    '/' +
    s.maxHp +
    ' HP</strong> · Initiative ' +
    s.successes +
    status +
    (s.airborne ? ' · Airborne' : '') +
    companionStatus(s) +
    battleMeter(s.hp, s.maxHp, 'health') +
    '</div>'
  );
}
function wizardDetails(
  action: Extract<BattleViewModel['state']['classAction'], { kind: 'nuke' }>,
  model: BattleViewModel,
) {
  if (isNecromancer(action)) {
    const hero = withElixir(model.state.baseCharacter, model.state.items.activeElixir);
    const groups = action.host.groups.map((g) => {
      const name = UNDEAD[g.kind].name;
      if (!g.units.length) return '<div class="host-group">' + name + ' · Suppressed</div>';
      const boosted = g.units.some((u) => u.hp && u.empowered);
      const hp = g.units.reduce((total, unit) => total + unit.hp, 0);
      const max = unitStats(g.kind, hero).maxHp * g.units.length;
      return `<div class="host-group${boosted ? ' empowered' : ''}"><span>${name} ${living(g)}/${g.units.length}${boosted ? ' ↑' : ''}${g.units.some((u) => u.airborne) ? ' · Airborne' : ''}${companionStatus(g)}</span><div class="host-health" role="meter" aria-label="${name} Health" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${hp}">${battleMeter(hp, max, 'health')}${hp}/${max} HP</div></div>`;
    });
    return `<div class="nuke-preview" role="group" aria-label="Undead host"><strong>Undead host</strong>${groups.length ? '<div class="host-groups">' + groups.join('') + '</div>' : '<span>Study a group, then use Raise Dead.</span>'}</div>`;
  }
  if (action.path === 'evoker') {
    const focus = model.projectedConcentration ?? action.concentration;
    return `<div class="nuke-preview" role="group" aria-label="Explosion preview"><strong>Explosion · Next turn · +${action.slots.explosion} prepared</strong><b aria-label="Explosion damage">${explosionPower(action.damage, action.slots.explosion, focus)} before Defense</b><span>${Math.round(focus * 100)}% Concentration · Cost 1</span></div>`;
  }
  if (action.path === 'abjurer') {
    const focus =
      model.firstCombatant === 'hero'
        ? (model.projectedConcentration ?? action.concentration)
        : action.concentration;
    const { immolation, enfeeblement, retribution, celerity } = action.slots;
    const effects = [
      immolation && `${auraDice(immolation, focus)}d10 burn`,
      enfeeblement && `${auraDice(enfeeblement, focus)}d10 weaken`,
      retribution && `+${retribution} Arcane Bomb per damaging hit`,
      celerity && `${auraDice(celerity, focus, model.state.initiative.hero.rawInitiative)}d10 initiative`,
    ].filter(Boolean);
    return `<div class="nuke-preview" role="group" aria-label="Aura power"><strong>Auras</strong><span>${effects.join(' · ') || 'Study to sustain an aura'}</span></div>`;
  }
  const recovery =
    action.path === 'archmage'
      ? meditationRecovery(action.maxResources, model.projectedResources, action.slots)
      : 0;
  return `<div class="nuke-preview" role="group" aria-label="Nuke preview">${recovery ? `<span>Meditation +${recovery}</span>` : ''}
        <strong>Nuke · ${action.slots.nuke ? 'Prepared' : 'Half power'} · Next turn</strong>
        <b aria-label="Nuke damage">${model.nukeDamage} before Defense</b>
        <span>${action.damage} potential${action.slots.nuke ? '' : ' × ½'} × ${Math.round(model.projectedConcentration! * 100)}% Concentration</span>
      </div>`;
}
function classBattleDetails(model: BattleViewModel): string {
  const { classAction: action } = model.state;
  switch (action.kind) {
    case 'momentum': {
      const pools = model.pools;
      const attack = OFFENSIVE_ACTIONS[model.state.offense].label;

      if (action.squire)
        return (
          '<div class="battle-class-values">Momentum · Cost ' +
          action.stacks +
          ' · +2 Defense per stack. Interpose spends one stack without taking a turn to guard your Squire until targeted. Reprisal spends all stacks for +2 attack dice each. ' +
          (action.squire.hp
            ? 'Stand Firm spends one stack to heal both allies by 15%.'
            : 'Defense halved. Stand Firm spends 3 stacks to revive your Squire at 25% Health and restore full Defense.') +
          '</div>'
        );
      if (action.blade) return enchantmentPreview(action.blade, action.stacks);
      const bloodlust = model.availability.find(({ action }) => action === 'bloodlust');
      return `<div class="battle-class-values"><span aria-label="Momentum cost">Momentum${model.state.meleeWeapon ? ' ' + petrifiedPool(momentumAttackDice(getBattlePools(model.state).attack), model.state.bossEffects.petrification) + 'd10' : ''} · Cost ${action.stacks}</span>
        <span aria-label="Battle ${attack} and Defense">${attack} ${pools.attack}d10 · Defense ${pools.defense}d10</span>
        ${bloodlust ? `<span>Rage is free. Gain 3 attack dice per stack. Delay damage until Rampage or one recovery turn after victory. No items or escape during Rage.</span><span>Bloodlust · ${bloodlust.reason ?? `Harm ${action.stacks} · Cost ${model.projectedResources} (all)`}</span>` : `<span aria-label="Execute threshold">Execute requires target Health below ${model.projectedResources}</span>`}</div>`;
    }
    case 'exploit':
      return roguePreview(model);
    case 'nuke':
      return wizardDetails(action, model);
    case 'cleric':
      return '';
  }
}

interface BattleScreenOptions {
  enemyName: string;
  model: BattleViewModel;
  bindDraft: string;
  heroStatus: string;
  enemyStatus: string;
  heroPortrait: string;
  waveLabel: string;
}

function openingForecast({ state, enemyDefense, pools, wolf }: BattleViewModel) {
  const action = state.classAction;
  if (action.kind !== 'exploit' || action.path !== 'scout') {
    const attack =
      OFFENSIVE_ACTIONS[state.offense].label + ' ' + pools.attack + 'd10 vs ' + enemyDefense + 'd10 defense.';
    if (action.kind !== 'exploit' || action.path !== 'assassin') return attack;
    return (
      (action.stealthed
        ? 'Ambush · You act first and start in Stealth. '
        : 'Ambush missed · Enemy acts first. ') + attack
    );
  }
  const recon =
    'Reconnaissance ' +
    action.reconnaissance +
    ' vs ' +
    state.initiative.enemy.successes +
    (action.stacks ? ' · +1 stack.' : ' · No stack.');
  return recon + (wolf ? ' Wolf attacks cost 1.' : '');
}

function debtMeter({ state }: BattleViewModel) {
  const a = state.classAction;
  if (!raging(a)) return '';
  const left = state.heroHp - a.debt;
  const forecast =
    left > 0 ? left + ' Health after release' : 'Fatal on release · Recover ' + (1 - left) + ' to survive';
  return (
    '<div class="rage-debt" data-fatal="' +
    (left <= 0) +
    '"><strong>Rage · Debt ' +
    a.debt +
    '</strong> · ' +
    forecast +
    '<meter aria-label="Damage Debt" min="0" max="' +
    Math.max(a.debt, state.heroHp) +
    '" value="' +
    a.debt +
    '"></meter></div>'
  );
}
function rageInfo(state: BattleViewModel['state']) {
  const pools = getBattlePools(state);
  const a = state.classAction;
  if (!raging(a)) return '';
  const feast = 'Blood Feast consumes Harm for up to ' + feastValue(state) + ' recovery.';
  if (!state.enemyHp)
    return (
      '<h2>Come Down</h2><p>Second Wind recovers up to ' +
      windValue(state.maxHeroHp, a.stacks) +
      '. ' +
      feast +
      ' Use a Health potion from Items or accept the remaining Debt. Healing pays Debt first.</p>'
    );
  const dice = (c: 'frenzy' | 'recklessBlow' | 'rampage') =>
    petrifiedPool(rageDice(c, pools.attack, pools.defense, a.stacks), state.bossEffects.petrification) +
    'd10';
  return (
    '<h2>Rage</h2><p>Frenzy 2 × ' +
    dice('frenzy') +
    ' · Reckless Blow ' +
    dice('recklessBlow') +
    ' costs 1 Stamina and leaves 0 Defense this round. Each earns 1 Stamina even on a miss. Deal Health damage to gain 1 Momentum per action.</p><p>Bloodlust spends all Stamina for Harm ' +
    a.stacks +
    ' on any success. ' +
    feast +
    '</p><p>Rampage ' +
    dice('rampage') +
    ' spends all stacks and settles Debt immediately, even on victory. Any other victory grants one recovery turn.</p>'
  );
}
function battleControls({ wolf, state, pools, attackReason }: BattleViewModel) {
  if (state.bossEffects.airborne)
    return {
      basic: '<button class="primary" data-combat-command data-action="land">Land</button>',
      run: '',
      info:
        '<h2>Airborne</h2><p>Lose this action and take ' +
        (state.enemy.kind === 'boss' ? (state.enemy.tier ?? 1) : 1) +
        ' damage on landing.</p>',
    };
  if (undergroundOnHeroTurn(state))
    return {
      basic: '<button class="primary" data-combat-command data-action="wait">Wait</button>',
      run:
        wolf || raging(state.classAction) ? '' : '<button data-combat-command data-action="run">Run</button>',
      info: '<h2>Burrow</h2><p>The Scorpion is underground on your turn. Use a support action or wait one turn.</p>',
    };
  if (raging(state.classAction)) return { basic: '', run: '', info: rageInfo(state) };
  if (wolf)
    return {
      basic: '',
      run: '',
      info: `<div class="basic-attack"><h2>Wolf Form</h2><p>Bite +2 dice · Savage Bite needs Health damage for Harm · Pounce slows and gains ${POUNCE_BONUS} dice with more initiative successes. Return for free to use items, gear or Run.</p></div>`,
    };
  const { offense } = state;
  const attack = actionArtIcon(offense) + OFFENSIVE_ACTIONS[offense].label;
  return {
    basic:
      '<button class="primary" data-combat-command data-action="' +
      offense +
      '"' +
      (attackReason ? ' disabled data-unavailable aria-describedby="attack-reason"' : '') +
      '>' +
      attack +
      '</button>',
    run: state.bossEffects.swallowed
      ? ''
      : '<button data-combat-command data-action="run">' + actionArtIcon('run') + 'Run</button>',
    info:
      '<div class="basic-attack"><h2>' +
      attack +
      '</h2>' +
      (attackReason ? '<p id="attack-reason">' + attackReason + '</p>' : '') +
      '<p>Attack pool <strong>' +
      pools.attack +
      'd10</strong> · ' +
      resourceName(state.baseCharacter) +
      ' cost <strong>0</strong></p></div>',
  };
}

function classButtons(model: BattleViewModel, specialization?: string) {
  const actionState = model.state.classAction;
  if (model.state.bossEffects.airborne) return { actionButtons: '', actionReasons: '' };
  const availability = model.availability.filter(({ action }) => !isMiracle(action) && !isPact(action));
  const actionButtons = availability
    .map(({ action, reason, label }) => {
      const toggle =
        actionState.kind === 'momentum' && (action === 'flame' || action === 'siphon')
          ? ' aria-pressed="' + (actionState.blade?.enchantment === action) + '"'
          : '';
      return `<button data-combat-command data-action="${action}"${toggle} ${action === 'raiseDead' || action === 'study' || action === 'discharge' ? 'aria-haspopup="dialog"' : ''} ${reason ? `disabled data-unavailable aria-describedby="${action}-reason"` : ''}>${actionArtIcon(action)}${label}</button>`;
    })
    .join('');
  const actionReasons = availability
    .filter(({ reason }) => reason)
    .map(
      ({ action, reason }) =>
        `<p class="action-reason" id="${action}-reason" ${reason ? '' : 'hidden'}>${reason ?? ''}</p>`,
    )
    .join('');
  return {
    actionButtons: `${actionButtons}${isNecromancer(actionState) ? '<button data-combat-command data-action="command" aria-haspopup="dialog" ' + (actionState.host.groups.some((g) => living(g)) ? '' : 'disabled data-unavailable') + '>Command</button>' : ''}${specialization === 'cultist' ? '<button data-combat-command data-action="pacts" aria-haspopup="dialog">' + actionArtIcon('harm') + 'Pacts</button>' : ''}${specialization === 'priest' ? '<button data-combat-command data-action="miracles" aria-haspopup="dialog">' + actionArtIcon('shield') + 'Miracles</button>' : ''}`,
    actionReasons,
  };
}

export function battleScreen(
  state: Extract<GameState, { kind: 'battle' }>,
  options: BattleScreenOptions,
): string {
  const { enemyName, model, bindDraft, heroStatus, enemyStatus, heroPortrait, waveLabel } = options;
  const { character, progression } = state.checkpoint;
  const { battle } = state;
  const actionState = battle.classAction;

  const { actionButtons, actionReasons } = classButtons(model, character.specialization);
  const controls = battleControls(model);
  const encounter = enemyDetails(battle);
  return `
  <div class="result-region" role="region" aria-label="Current turn" tabindex="0"><h2 class="current-turn-title">Current turn</h2>${battle.lastTurn ? turnResult(battle.lastTurn, enemyName, resourceName(character)) : `<p class="description combat-result">${openingForecast(model)}</p>`}</div>
  <div class="combat-sidebar"><div class="hero-region">
  <div class="combat-stats">
    <section class="combatant combat-hero" aria-labelledby="combat-hero-name" ${model.firstCombatant === 'hero' ? 'data-acts-first' : ''}>
      <img class="battle-hero-portrait" src="${heroPortrait}" width="128" height="128" alt="">
      <h2 id="combat-hero-name" class="combatant-name" data-hero-name></h2>
      <p class="combatant-meta">${classLabel(character)} · Level ${progression.level} · <span class="hero-row">${model.heroRow === 'front' ? 'Front' : 'Back'} row</span></p>
      <div class="battle-vital">${uiArtIcon('health')}<strong class="combatant-health" aria-label="Hero health">${battle.heroHp} / ${battle.maxHeroHp} Health</strong>
      ${battleMeter(battle.heroHp, battle.maxHeroHp, 'health')}</div>
      <div class="battle-vital">${uiArtIcon('resources')}<p class="combatant-meta" aria-label="${resourceName(character)}">${actionState.currentResources} / ${actionState.maxResources} ${resourceName(character)}</p>
      ${actionState.kind === 'cleric' ? '' : battleMeter(actionState.currentResources, actionState.maxResources, 'resources')}</div>
      ${devotionMeter(actionState)}
      ${wizardFocus(model)}${debtMeter(model)}
      ${heroStatus}
    </section>
    <section class="combatant combat-enemy" aria-labelledby="combat-enemy-name" ${model.firstCombatant === 'enemy' ? 'data-acts-first' : ''}>
      <h1 id="combat-enemy-name" class="combatant-name">${enemyName}</h1>
      <p class="combatant-meta">${encounter.classification}</p>
      <div class="battle-vital">${uiArtIcon('health')}<strong class="combatant-health" aria-label="Enemy health">${battle.enemyHp} / ${battle.enemy.stats.maxHp} Health</strong>
      ${battleMeter(battle.enemyHp, battle.enemy.stats.maxHp, 'health')}</div>
      ${enemyStatus}
    </section>
  </div>${battle.enemyHp ? (battle.formation ? targetPicker(battle) : (encounter.cue ?? '')) : ''}${turnOrderDetails(model, enemyName, heroPortrait)}
  <p class="battle-location"><strong>${state.checkpoint.world.tileset}</strong><span>${waveLabel}</span></p>
  <p class="battle-nameplate" data-hero-name aria-hidden="true"></p></div>
  <div class="context-region">${squirePanel(model)}${devotionPreview(model)}${actionState.kind === 'nuke' ? classBattleDetails(model) : ''}<div class="actions four-combat-actions">${controls.basic}
    ${actionButtons}${controls.run}</div>
  <div class="phone-combat-tools"><button type="button" data-open-phone-log aria-haspopup="dialog" aria-controls="phone-combat-log">Log &amp; rolls</button></div>
  <dialog id="phone-combat-log" class="phone-combat-log" aria-labelledby="phone-log-title">
    <div class="phone-log-header"><h2 id="phone-log-title">Combat log</h2><form method="dialog"><button autofocus>Close</button></form></div>
    <div class="phone-log-content"></div>
  </dialog>
  <div class="combat-command-info"><div class="combat-command-options">${controls.info}
  ${actionReasons}</div></div></div></div>
  <div class="detail-region"><div class="battle-extra">${battle.enemyHp ? encounter.mechanics : ''}${actionState.kind !== 'nuke' && !raging(actionState) ? classBattleDetails(model) : ''}
  ${battle.heroPending ? '<p class="action-reason">Choose another action to finish this turn.</p>' : ''}
  ${model.wolf || !battle.enemyHp ? '' : gearActionsPanel(battle, bindDraft, enemyName)}</div>${motionControl()}</div>`;
}
