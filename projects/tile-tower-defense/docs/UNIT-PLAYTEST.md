# Unit abilities — manual playtest

Status: first visual feedback received; revised presentation awaits another playtest.
Keep the current balance until observations show what needs changing.

## Findings — 2026-11-24

- Archer arrows and Monk healing were not noticeable during the user's playtest.
- The shield circle looked poor; the user requested an extra blue health bar.
- Implemented for the next pass: a framed blue shield bar above HP, a larger/slower
  interception arrow with a trail and impact flash, and larger Monk healing effects
  with a green cross and source link. Cast poses remain visible longer at high speed.

Refresh the frontend before repeating these observations. These revisions change
presentation only, so the existing ability-enabled world does not need republishing.
Check both self-cover and ally-cover for the Archer; test the Monk beside wounded
recruits from the same sender. Lack of visible feedback alone does not establish
whether the authoritative effect activated.

## Start

1. Open <http://127.0.0.1:5175/> and join **Recruit effects playtest**.
2. Add a COM for an ordinary match. For controlled defenses, open
   <http://127.0.0.1:5175/?captain=2> in another tab and join the same world instead.
3. Start the match. Buy a few affordable soldiers for the chosen opponent and
   inspect that opponent's island when the troops land.

The local server, frontend and provisioner were restarted on 2026-11-24. The
playtest database is `tile-td-c200a493d5b5-27`, already published with the abilities
in the previous session. At preparation time it had no world row: the first join
initializes a fresh lobby. If the session has since finished, create a new world
through the menu; the running provisioner uses current source.

## First pass: recruitment and readability

- Buy mixed units during combat. Check idle sprites and type counts on the fixed
  castle-side recruitment tiles, including after closing and reopening the tray.
- Check that the army waits until the next shared wave, then travels to the chosen
  opponent and lands. Staged units should not fight locally.
- Observe at normal speed first. After 30 seconds of combat, try the speed vote
  and check whether effects remain understandable. Effect durations use simulation
  time, so they appear shorter at higher speed.
- Compare displayed health and speed across departure waves. Record the wave when
  judging whether troops survive long enough or deal too much keep damage.

## Ability observations

Effects apply to landed recruits. Support affects recruits from the same sender,
not neutral enemies or another captain's army. Start with small groups; repeat in
later waves if early troops die before their effects are visible.

| Recruit   | What to look for                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warrior   | Arrives with a shield worth 25% of max HP. Hits consume it without regeneration. Is the shield readable?                                                            |
| Archer    | Intercepts a tower projectile for itself or a nearby same-sender recruit, ready on arrival and then every 5 seconds. Look for the arrow/spark and cancelled impact. |
| Lancer    | Under the same frost defense, slows are half as strong and freezes half as long. Compare against another recruit.                                                   |
| Monk      | With wounded allies nearby, casts every 3 seconds and heals up to three allies for 7% of their max HP. Look for the cast pose and recipient overlay. No self-heal.  |
| Berserker | Below half HP, moves 35% faster. Healing back above the threshold ends the bonus.                                                                                   |
| Horseman  | Moves 40% faster for its first 3 seconds after landing, then returns to its ordinary speed.                                                                         |
| King      | Nearby same-sender recruits take 15% less damage. The King receives no guard protection; two Kings do not stack it. Check aura visibility.                          |
| Swordsman | Takes 40% less collateral splash damage. A direct Catapult target takes normal damage; watch a nearby Swordsman instead.                                            |

Use a Watchtower for straightforward projectile observations, a Catapult for
collateral splash, and a Mage Tower with frost upgrades for Lancer comparisons.
These are visual observations; exact reductions can be hard to judge in a busy
match and should not be marked verified solely from an impression.

## Mixed-army and match pass

- Send Warrior/King/Monk together and watch whether support stays in range as the
  formation moves. Compare with fast Horsemen/Berserkers that may outrun support.
- Try multiple Monks: each recipient can receive only one Monk heal per 3 seconds.
- Reload while troops are staged or fighting. Counts, destination, HP and ability
  state should persist; reload should not grant a fresh shield or charge.
- Play enough waves to judge survivability, raid value, wave duration and readable
  combat at both normal and accelerated speed. Building remains preparation-only;
  campaigns still loop after wave 20.

Report the unit/group, wave, defending towers, game speed, and what felt wrong.
Separate unclear visuals from an ability apparently failing and from balance.
Record findings in the roadmap before moving to building windows and phase clarity.
