#!/usr/bin/env bash
# Deploy the DECODE game server to Fly, then RE-APPLY the per-region VM sizes.
#
# Why this wrapper exists: `fly deploy` re-applies fly.toml's single `[[vm]]`
# (performance-2x, 4096 MB: the primary's size) to EVERY machine, which resets the cheaper
# satellite regions. fly.toml has no way to express per-region VM sizes, so we re-apply
# each satellite's own size back here. ALWAYS deploy via this script, not a bare `fly deploy`.
#
# Sizing policy: iad (matchmaker + always-warm primary) takes fly.toml's [[vm]] as it is.
# EVERY other region is a satellite with its OWN size and its own MAX_ROOMS, listed in
# SATELLITE_SIZES below (shared-cpu-4x or 8x, from the capacity checkup; see LAUNCH SIZING).
# A region missing from that list is NOT left alone, it is upsized to the primary's size.
# A shared size can burn burst credits and throttle the 60Hz loop (the flap risk fly.toml
# warns about), but the satellites rarely host a match and auto-stop when idle, so the cost
# win outweighs it; bump a far region to a performance-* size if it starts flapping under
# real matches. Tune below.
#
# ALPHA: `./scripts/fly-deploy.sh --alpha` deploys the PREVIEW app from fly.alpha.toml
# instead — one region, its own database, and no satellites to re-shrink. The two are kept
# in one script on purpose: a second script is a second thing to forget to update, and the
# only real difference is which config file and which app name.
set -euo pipefail

ALPHA=0
ROUTER=0
CHECK=0
ARGS=()
for arg in "$@"; do
  case "$arg" in
    --alpha) ALPHA=1 ;;
    --router) ROUTER=1 ;;
    --check) CHECK=1 ;;
    *) ARGS+=("$arg") ;;
  esac
done
set -- ${ARGS+"${ARGS[@]}"}

# PRODUCTION IS BUILT FROM A COMMIT ON main, WITH NOTHING UNCOMMITTED, OR NOT AT ALL.
#
# `fly deploy` builds the files in this directory, whatever branch they are. With no flag this
# script deploys production, and the usual checkout is alpha: on 2026-09-13 a hotfix deploy ran
# there and shipped eight unreviewed commits, and alpha's migrations apply to the production
# database when the server boots. Only prose said "deploy from a main worktree".
#
# Asked of the COMMIT, not the branch name: a release worktree is often detached at origin/main,
# and an older commit of main is a rollback. So HEAD must be origin/main or one of its ancestors
# (push before deploying), and tracked files must match it, because the image is built from the
# files. `--alpha` is not asked: the preview is deployed from feature branches on purpose.
# DEPLOY_ANY_TREE=1 overrides, and says so. `--check` runs this and stops (announce-deploy.sh
# asks before it tells every player a restart is coming).
require_main_tree() {
  if [ "${DEPLOY_ANY_TREE:-0}" = "1" ]; then
    echo "!! DEPLOY_ANY_TREE=1: PRODUCTION from $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?') @ $(git rev-parse --short HEAD 2>/dev/null || echo '?'), not checked against main"
    return 0
  fi
  if ! git rev-parse --git-dir >/dev/null 2>&1; then
    echo "!! refused: this is not a git checkout, so there is no telling what it would deploy to PRODUCTION."
    return 1
  fi
  git fetch -q origin main 2>/dev/null || true
  if ! git rev-parse -q --verify origin/main >/dev/null; then
    echo "!! refused: there is no origin/main here to check this tree against."
    return 1
  fi
  local head branch dirty
  head=$(git rev-parse HEAD)
  branch=$(git rev-parse --abbrev-ref HEAD)
  if ! git merge-base --is-ancestor "$head" origin/main; then
    echo "!! refused: this tree is $branch @ ${head:0:8}, which is not a commit on origin/main."
    echo "   Production is main. Deploy from a main worktree, after pushing; --alpha deploys the preview."
    echo "   DEPLOY_ANY_TREE=1 overrides this."
    return 1
  fi
  dirty=$(git status --porcelain --untracked-files=no)
  if [ -n "$dirty" ]; then
    echo "!! refused: tracked files here have uncommitted changes, and the image is built from the files:"
    echo "$dirty" | head -10
    echo "   Commit them or drop them. DEPLOY_ANY_TREE=1 overrides this."
    return 1
  fi
  return 0
}
if [ "$ALPHA" -eq 0 ]; then
  require_main_tree || exit 1
  # each environment's app name can be overridden, but not with the OTHER environment's
  if [ "${FLY_APP:-}" = "dsim-alpha" ]; then
    echo "!! refused: FLY_APP names the alpha app, and without --alpha this deploys fly.toml (production's config) onto it."
    exit 1
  fi
elif [ "${FLY_ALPHA_APP:-}" = "dohun-sim-decode" ]; then
  echo "!! refused: FLY_ALPHA_APP names the PRODUCTION app, and --alpha deploys fly.alpha.toml (SERVER_CHANNEL=alpha) onto it."
  exit 1
fi
# The image `npm ci`s the vendored Zenith tarballs (`COPY vendor`), which are never committed.
# A no-op when they are present (or when Zenith comes from npm); otherwise it fetches them with
# ZENITH_VENDOR_* from the environment and checks them against the lockfile, or stops here with
# a message rather than letting the remote build fail on a missing file. The packages are OPTIONAL
# dependencies (a contributor's clone builds without them), so the Dockerfile checks after each
# `npm ci` that all three installed and fails the image by name if not: a server never ships without.
# ⚠️ IT RUNS BEFORE THE `--check` EXIT, because `--check` is what announce-deploy.sh asks before it
# tells every player a restart is coming: with the fetch after it, a fresh worktree with no tarballs
# and no ZENITH_VENDOR_* said "ok to deploy", the countdown ran, and the deploy then died here with
# nothing deployed. It has no deploy side effect and is idempotent. Skipped for `--router` (the
# router app has no Zenith) and when this checkout has no fetch script (the day Zenith comes from
# npm, docs/area/autos.md; the guard test's throwaway repositories).
if [ "$ROUTER" -eq 0 ] && [ -f scripts/fetch-zenith.mjs ]; then
  node scripts/fetch-zenith.mjs
fi

if [ "$CHECK" -eq 1 ]; then
  echo "==> ok to deploy $([ "$ALPHA" -eq 1 ] && echo 'the alpha preview' || echo 'PRODUCTION') from $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?') @ $(git rev-parse --short HEAD 2>/dev/null || echo '?')"
  exit 0
fi

# THE PRIMARY ROUTER (router/, src/net/primaryHost.ts): a separate tiny app, pinned to the game
# app's primary region (iad; ord for alpha), that fly-replays every request to the game app's
# primary machine so idle tabs never start a satellite. `--router` deploys it (production's
# dsim-primary, or dsim-alpha-primary with --alpha) and nothing else. One machine, in that
# region only: a router machine anywhere else would sit nearest some players and start for
# their polls. `fly deploy` never moves a machine between regions: after changing the region,
# clone the machine into the new one and destroy the old (docs/deploy.md).
if [ "$ROUTER" -eq 1 ]; then
  if [ "$ALPHA" -eq 1 ]; then RCONFIG=fly.alpha.toml; else RCONFIG=fly.toml; fi
  RAPP=$(sed -n "s/^app = '\(.*\)'/\1/p" "router/$RCONFIG")
  echo "==> primary router deploy ($RAPP, router/$RCONFIG)"
  if ! fly status -a "$RAPP" >/dev/null 2>&1; then
    echo "==> creating app $RAPP"
    fly apps create "$RAPP" --org "${FLY_ORG:-personal}"
  fi
  (cd router && fly deploy --remote-only --ha=false -c "$RCONFIG" -a "$RAPP" "$@")
  RREGION=$(sed -n "s/^primary_region = '\(.*\)'/\1/p" "router/$RCONFIG")
  echo "==> done. verify: curl -sI https://$RAPP.fly.dev/health  (x-region: $RREGION)"
  echo "    machines:     fly machine list -a $RAPP  (one, $RREGION)"
  exit 0
fi

if [ "$ALPHA" -eq 1 ]; then
  APP="${FLY_ALPHA_APP:-dsim-alpha}"
  CONFIG=fly.alpha.toml
  echo "==> ALPHA preview deploy ($APP) — production is untouched"
  # -c pins the config: without it `fly deploy` reads fly.toml and would deploy PRODUCTION
  # under an alpha app name, quietly giving the preview production's multi-region VM block.
  deploy_rc=0
  # --ha=false: Fly's default launches a SECOND machine for high availability, and for this
  # server that is not redundancy, it is a SPLIT. Rooms live in the process's memory and the
  # routing hints resolve to a REGION, not a machine — so two machines in one region means
  # two players can land on different ones and sit in different rooms with the same code,
  # which is exactly the cross-region bug this app just fixed, one level down.
  fly deploy --remote-only --ha=false -c "$CONFIG" -a "$APP" "$@" || deploy_rc=$?
  if [ "$deploy_rc" -ne 0 ]; then
    echo "!! fly deploy exited $deploy_rc — CHECK THE DEPLOY (fly machine list -a $APP)"
    exit "$deploy_rc"
  fi
  # no satellites here: the preview is single-region, so there is nothing to re-shrink
  echo "==> done. verify: fly machine list -a $APP"
  echo "    health: curl https://$APP.fly.dev/health"
  exit 0
fi

APP="${FLY_APP:-dohun-sim-decode}"

# THE FLEET, DECLARED. This line is the in-repo source of truth for which regions run
# a machine, and `npm run test:mm` asserts that server/regions.ts agrees with it.
#
# It exists because the two drifted and the failure was silent: `ord`, `gru` and `jnb`
# all had live machines while `DEPLOY_REGIONS` still listed five regions, and
# `interRegionMs` answers a RADIUS_MAX-sized penalty for any region it has no row for.
# So a player whose Anycast landing region was missing did not read as "far" — they read
# as unpairable until the search radius saturated six seconds later, and never at all if
# they had asked to stay region-local. Two players in the same city could not be matched
# to each other. Nothing logs when this happens.
#
# ADD A REGION HERE AND IN server/regions.ts (both DEPLOY_REGIONS and the RTT table) IN
# THE SAME CHANGE. The test fails if this list names a region the code does not know.
FLEET_REGIONS=(iad ord sjc lhr syd nrt gru jnb)

# EVERY region except the always-warm primary (iad) runs the cheap shared size.
# sjc joined this list 2026-07-20 (cost pass): US West is redundant with iad for
# the ~75% of games that are solo record runs, and it auto-stops when idle anyway.
# ord (US Central) joined 2026-09-06 for the same reason it is cheap to have: a
# satellite costs nothing while it is stopped, and it only wakes when somebody in
# the middle of the country actually hosts a room there.
# gru (Sao Paulo) and jnb (Johannesburg) joined the same day, on the same logic:
# both continents were >200ms from EVERY existing region, which is the difference
# between playable and not. There is NO Middle East region on Fly - the nearest
# option for those players stays lhr, or fra if it is ever added here.
#
# WARNING: EVERY SATELLITE STAYS IN SATELLITE_SIZES. Omitting a region here does not
# leave it ALONE, it leaves it to fly.toml, whose single [[vm]] is the PRIMARY's size
# (performance-2x). So a region missing from the list is UPSIZED to that on the next
# deploy, which is the exact bug this wrapper exists to prevent.
#
# LAUNCH SIZING (2026-09-13, BIOBUZZ + the alpha promotion). PER-REGION now, because the
# regions are not alike. Each entry is region:size:memoryMB. Reasoning, from docs/capacity.md:
#   · one server process uses ~one core (Node is single-threaded), so the only size step
#     that buys ROOMS is a DEDICATED core: ~8-10 driven rooms on performance-1x against 3-5 on
#     shared-cpu-1x, whose sustained baseline (~6% of a core) is about ONE busy room. A bigger
#     shared size barely helps; shared-cpu-1x is what flapped /health under a single match.
#   · US Central, US West and Europe carry real traffic, so they get the dedicated core.
#   · Sydney, Tokyo, São Paulo and Johannesburg rarely host, so they get shared-cpu-4x: four
#     shared vCPUs of baseline headroom (it sustained 2 rooms / 8 players at 0.244 cores).
#   · every satellite AUTO-STOPS, and a stopped machine bills only its rootfs, so a bigger
#     satellite costs money only while somebody is playing on it.
# The primary (iad) is not listed: it takes fly.toml's [[vm]], performance-2x/4096.
# performance-* enforces a 2048MB-per-core memory floor and shared-cpu-4x a 1024MB one, so
# the memory column is the floor, not a choice. Change a size HERE — a manual
# `fly machine update` is undone by the next deploy.
SATELLITE_SIZES=(
  ord:shared-cpu-4x:1024
  sjc:shared-cpu-8x:2048
  lhr:performance-1x:2048
  gru:shared-cpu-8x:2048
  jnb:shared-cpu-8x:2048
  syd:shared-cpu-4x:1024
  nrt:shared-cpu-4x:1024
)
# 2026-09-30: these are the sizes the capacity checkup has been running since 09-28 under the
# $150/month budget, each fitted to the worst hourly-mean cores of the past week with no
# throttling. Before this they were set only live, so every deploy put the old sizes back.
# 2026-09-24 (BIOBUZZ Act 2): gru, syd and nrt stay on the dedicated core the capacity task
# moved them to on 09-23 (peaks 0.17-0.43 cores against shared-cpu-4x's 0.175 baseline), because
# every online BIOBUZZ room is now a 3D solve. 2026-09-27: rooms can now use more than one core
# (SIM_WORKERS=auto in fly.toml, docs/scaling-multicore.md), so a bigger size DOES add rooms now —
# but a performance-1x has one vCPU and runs in-process as before. Upsizing a satellite means
# raising its MAX_ROOMS below with it, or the cap binds before the cores do.
SATELLITES=()
for entry in "${SATELLITE_SIZES[@]}"; do SATELLITES+=("${entry%%:*}"); done

# MAX_ROOMS for a satellite, PER SIZE. The default (server/index.ts) is 24 for EVERY region
# with FLY_REGION set, sized for iad's dedicated performance-2x core — far more than any
# satellite here, dedicated-core or shared, is meant to carry alone.
# These are RUNAWAY GUARDS (see server/index.ts), not admission limits: most rooms are PARKED
# (0.031 cores) rather than driven (0.075). A dedicated core (performance-*) gets 10, the top
# of the 8-10-with-margin band (docs/capacity.md §4); anything shared keeps 6.
# 2026-09-25: this was one value, 6, for every size, and lhr (performance-1x) refused every
# new room at "6/6" with 2 live matches and 0.25 cores in use, two staged RANKED rooms among
# them. Most of the six were finished matches on the results screen, which server/index.ts no
# longer counts (Room.holdsCapacity); 6 was also below what a dedicated core carries. If it
# bites again while `/api/perf` shows headroom, raise the dedicated figure toward 13, not 24.
# ⚠️ IT MUST BE APPLIED HERE, NOT IN fly.toml. `fly deploy` regenerates machine config
# from fly.toml, so a hand-run `fly machine update --env` reverts on the next deploy,
# silently. Putting MAX_ROOMS in fly.toml's `[env]` (which does exist: SIM_WORKERS and
# LAN_*) is the wrong fix in the other direction: it would cap iad at 6 too.
# ⚠️ THE COST OF A CAP THAT BITES, stated because the matchmaker cannot see it. A staged
# RANKED match is created through the same `join` path this cap gates (server/index.ts), and
# the matchmaker is NOT load-aware — so a satellite already at its cap refuses the room with
# `region_full`, nobody connects, `RANKED_JOIN_GRACE_MS` lapses, and `cancelPending` charges
# the innocent players a NO-SHOW dodge. Do not "fix" it by exempting staged rooms from the cap
# unless the exemption is verified against `pending_matches` (a room CODE is client-supplied,
# so trusting its shape would be an admission bypass).
SATELLITE_MAX_ROOMS=6
SATELLITE_MAX_ROOMS_DEDICATED=10

echo "==> fly deploy ($APP)"
# NOTE: do NOT let a non-zero deploy skip the re-shrink below. `fly deploy` exits
# non-zero on transient api.machines.dev flakes (health-check wait timeouts, cancelled
# requests) even when every machine actually updated — and with `set -e` that aborted
# the script mid-way, silently leaving the satellites on shared-cpu-4x. Observed
# 2026-07-20. So capture the status, ALWAYS re-shrink, and re-raise at the end.
deploy_rc=0
update_rc=0 # any satellite whose re-shrink failed — reported at the end, never silent
# --ha=false: the note on the ALPHA deploy line above applies here word for word, and
# harder — production has EIGHT regions where the preview has one. Fly's default launches
# a SECOND machine for high availability, and for this server that is not redundancy, it
# is a SPLIT: rooms live in the process's memory and `routeTarget` resolves a room code to
# a REGION, not to a machine, so the proxy is free to put two players sharing one code on
# different machines. Two lobbies, one code, both sides waiting, no error on either
# screen. docs/deploy.md ("Can a region run TWO machines?") is the long form.
# ⚠️ THIS FLAG IS PREVENTIVE ONLY, and it was missing from this line for the life of the
# script. It stops a second machine being CREATED; it cannot remove one Fly already made,
# so the duplicate-region warning below is the half that finds existing damage.
fly deploy --remote-only --ha=false -a "$APP" "$@" || deploy_rc=$?
[ "$deploy_rc" -ne 0 ] && echo "!! fly deploy exited $deploy_rc — re-applying VM sizes anyway, then failing"

echo "==> re-applying per-region VM sizes (satellites: ${SATELLITE_SIZES[*]}, MAX_ROOMS=$SATELLITE_MAX_ROOMS_DEDICATED dedicated / $SATELLITE_MAX_ROOMS shared)"
# ⚠️ THE LISTING IS GUARDED LIKE THE DEPLOY ABOVE AND THE UPDATES BELOW, AND TRIED TWICE. It is a
# pipeline in a command substitution, so under `set -euo pipefail` a non-zero `fly machine list`
# (the same API flake the deploy line is guarded against) ended the script right here with nothing
# printed, after every machine had been rolled to fly.toml's size and MAX_ROOMS 24: the failure
# this wrapper exists to prevent, with the exit code as its only sign.
list_rc=0
satellite_ids() {
  fly machine list -a "$APP" --json | node -e '
  const data = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const want = new Set(process.argv.slice(1));
  // Fly keeps destroyed rows in this JSON after a replace. Drop them BEFORE both uses
  // below: a dead id handed to `fly machine update` fails the deploy, and counting one
  // would print the duplicate warning on every healthy deploy.
  const live = data.filter((m) => m.state !== "destroyed");
  // TWO MACHINES IN ONE REGION IS THE SILENT SPLIT described on the deploy line above,
  // and --ha=false only prevents a NEW one. This deploy ran without that flag until
  // 2026-09-13, so a duplicate may already exist; nothing else in the repo can see it.
  // stderr, NOT stdout: this stdout is captured into `ids` and read line-by-line as
  // "region id" pairs by the loop below, so a warning on stdout would be handed to
  // `fly machine update` as a machine id.
  const byRegion = new Map();
  for (const m of live) byRegion.set(m.region, (byRegion.get(m.region) ?? 0) + 1);
  for (const [r, n] of byRegion)
    if (n > 1) console.error(`!! ${r} has ${n} machines — ONE PER REGION is load-bearing: two players sharing a room code can land in different rooms, silently. Destroy the extra (docs/deploy.md).`);
  for (const m of live) if (want.has(m.region)) console.log(`${m.region} ${m.id}`);
' "${SATELLITES[@]}"
}
if ! ids=$(satellite_ids); then
  echo "!! could not list the machines; trying once more in ${FLY_LIST_RETRY_S:-15}s"
  sleep "${FLY_LIST_RETRY_S:-15}"
  if ! ids=$(satellite_ids); then
    list_rc=1
    ids=""
  fi
fi

while read -r region id; do
  [ -z "$id" ] && continue
  size=""
  memory=""
  for entry in "${SATELLITE_SIZES[@]}"; do
    if [ "${entry%%:*}" = "$region" ]; then
      rest="${entry#*:}"
      size="${rest%%:*}"
      memory="${rest#*:}"
    fi
  done
  if [ -z "$size" ] || [ -z "$memory" ]; then
    echo "!! no size listed for $region ($id), leaving it alone"
    continue
  fi
  case "$size" in
    performance-*) max_rooms="$SATELLITE_MAX_ROOMS_DEDICATED" ;;
    *) max_rooms="$SATELLITE_MAX_ROOMS" ;;
  esac
  # `--env` MERGES into the machine's env (flyctl `maps.Copy` over the machine's existing
  # config): the keys fly.toml's `[env]` set, `SIM_WORKERS` and `LAN_*`, survive, and so do Fly
  # SECRETS (a separate mechanism). Only MAX_ROOMS is added here.
  # ⚠️ TOLERATE A FAILURE HERE, for the same reason the `fly deploy` line above is guarded.
  # `set -euo pipefail` is on (line 21), so an unguarded non-zero exit on the FIRST satellite
  # aborts the script and leaves EVERY remaining satellite on fly.toml's size with MAX_ROOMS 24
  # — which is verbatim the failure observed 2026-07-20 and the whole reason this loop exists.
  # `--env` is the newest flag on this line and the one most likely to be renamed or dropped by
  # a flyctl upgrade; a CLI change must degrade to a loud line, not to a silently half-resized
  # fleet. The mmsmoke check reads this SCRIPT, not the CLI, so it gives no signal here.
  if fly machine update "$id" --vm-size "$size" --vm-memory "$memory" --env MAX_ROOMS="$max_rooms" -a "$APP" -y >/dev/null; then
    echo "   $region ($id) -> $size/${memory}MB, MAX_ROOMS=$max_rooms"
  else
    update_rc=1
    echo "!! $region ($id) UPDATE FAILED — it may still be on fly.toml's size/MAX_ROOMS. Check: fly machine list -a $APP"
  fi
done <<< "$ids"

if [ "$update_rc" -ne 0 ]; then
  echo "!! AT LEAST ONE SATELLITE WAS NOT RE-SHRUNK (see above). A machine left on fly.toml's"
  echo "   [[vm]] is running shared-cpu-4x AND MAX_ROOMS 24 — costly, and oversubscribed."
fi
if [ "$list_rc" -ne 0 ]; then
  echo "!! THE MACHINES COULD NOT BE LISTED, SO NO SATELLITE WAS RE-SHRUNK. Each one is on fly.toml's"
  echo "   [[vm]] with MAX_ROOMS 24 until this script runs again. Check: fly machine list -a $APP"
fi
if [ "$deploy_rc" -ne 0 ]; then
  echo "!! VM sizes re-applied, but 'fly deploy' had exited $deploy_rc — CHECK THE DEPLOY."
  echo "   Often a transient API flake with the rollout actually complete; confirm every"
  echo "   machine shares one IMAGE and is 1/1: fly machine list -a $APP"
  exit "$deploy_rc"
fi
if [ "$list_rc" -ne 0 ]; then
  exit 1
fi

echo "==> done. verify: fly machine list -a $APP"
# A promotion of alpha is the one moment both databases have applied the same migrations, so it
# is when the alpha's copy of production's profiles and records can be refreshed (docs/deploy.md).
# A reminder only: the script refuses on its own while alpha's migrations are still ahead.
echo "    if this deploy promoted alpha: npm run sync:alpha -- --env <file with NEON_API_KEY>  (dry run, then --apply)"
